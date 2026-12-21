// Word documents are pseudonymized in place (see ooxml.ts).
import {
  attr,
  decode,
  fail,
  invalid,
  joined,
  local,
  maxText,
  openPackage,
  prefixes,
  qualified,
  replaceValues,
  rewrite,
  scan,
  textEdit,
  writePackage,
  type Edit,
  type OfficeNow,
  type Segment,
  type Spans,
  type Tag,
} from "./ooxml";
import type { Cell, Grid } from "./tables";
import { tooLong } from "./engine";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";

const bodyPart =
  /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/;
const refused: [RegExp, string][] = [
  [
    /^word\/(?:vbaProject|vbaData)/i,
    "Document Word avec macros : enregistrez-le en .docx sans macros.",
  ],
  [
    /^word\/embeddings\//i,
    "Document Word avec un objet incorporé (graphique, classeur, autre fichier) : il ne peut pas être vérifié. Collez l’objet en image ou retirez-le.",
  ],
  [
    /^word\/activeX\//i,
    "Document Word avec des contrôles ActiveX : retirez-les avant l’import.",
  ],
];
const revisions = new Set([
  "ins",
  "del",
  "delText",
  "delInstrText",
  "moveFrom",
  "moveTo",
  "moveFromRangeStart",
  "moveToRangeStart",
  "rPrChange",
  "pPrChange",
  "sectPrChange",
  "tblPrChange",
  "tblGridChange",
  "trPrChange",
  "tcPrChange",
  "numberingChange",
  "cellIns",
  "cellDel",
  "cellMerge",
]);
const revisionMessage =
  "Le document contient des modifications suivies : acceptez-les ou refusez-les dans Word, puis importez-le à nouveau.";

// Where a paragraph stands in a table; a nested table counts on its own.
type Place = { table: number; row: number; column: number; span: number };
type Paragraph = { segments: Segment[]; hidden: boolean; place?: Place };

// Read a part with paragraphs: visible text, field codes and hidden copies.
function body(xml: string) {
  const ns = prefixes(xml);
  const w = ns.get(W);
  if (w === undefined) return invalid();
  const mc = ns.get(MC);
  const is = (name: string, el: string) => name === qualified(w, el);
  const paragraphs: Paragraph[] = [];
  const fields: Segment[] = [];
  const open: Paragraph[] = [];
  const elements: string[] = [];
  let fallback = 0;
  let tables = 0;
  const inside: Place[] = [];
  let text: Tag | null = null;
  let field: Tag | null = null;
  for (const t of scan(xml)) {
    if (t.kind === "text") {
      const segment = {
        text: decode(xml.slice(t.start, t.end)),
        start: t.start,
        end: t.end,
        editable: true,
      };
      if (field) fields.push({ ...segment, open: field });
      else if (text && open.length)
        open[open.length - 1].segments.push({ ...segment, open: text });
      else if (text) fields.push({ ...segment, open: text });
      continue;
    }
    const prefix = t.name.includes(":") ? t.name.split(":")[0] : "";
    if (prefix === w && revisions.has(local(t.name))) fail(revisionMessage);
    if (is(t.name, "altChunk"))
      fail(
        "Document Word avec un contenu importé (altChunk) : enregistrez-le de nouveau dans Word.",
      );
    if (t.kind === "close") {
      if (elements.pop() !== t.name) invalid();
      if (is(t.name, "p")) open.pop();
      else if (is(t.name, "tbl")) inside.pop();
      else if (is(t.name, "t")) text = null;
      else if (is(t.name, "instrText")) field = null;
      else if (mc !== undefined && t.name === mc + ":Fallback") fallback--;
      continue;
    }
    const place = inside.at(-1);
    if (place && is(t.name, "gridSpan"))
      place.span = Math.max(1, Number(attr(t, qualified(w, "val"))) || 1);
    if (t.kind === "empty") {
      const parent = elements.at(-1) ?? "";
      const sign = is(t.name, "tab")
        ? "\t"
        : is(t.name, "br") || is(t.name, "cr")
          ? "\n"
          : "";
      if (sign && is(parent, "r") && open.length)
        open[open.length - 1].segments.push({
          text: sign,
          start: t.start,
          end: t.start,
          editable: false,
        });
      continue;
    }
    elements.push(t.name);
    if (is(t.name, "p")) {
      const p: Paragraph = {
        segments: [],
        hidden: fallback > 0,
        ...(place && place.column >= 0 && { place: { ...place } }),
      };
      paragraphs.push(p);
      open.push(p);
    } else if (is(t.name, "tbl"))
      inside.push({ table: tables++, row: -1, column: -1, span: 0 });
    else if (place && is(t.name, "tr"))
      Object.assign(place, { row: place.row + 1, column: 0, span: 0 });
    else if (place && is(t.name, "tc"))
      Object.assign(place, { column: place.column + place.span, span: 1 });
    else if (is(t.name, "t")) text = t;
    else if (is(t.name, "instrText")) field = t;
    else if (mc !== undefined && t.name === mc + ":Fallback") fallback++;
  }
  if (elements.length) invalid();
  return { paragraphs, fields };
}

const rank = (name: string) =>
  [
    /document/,
    /header/,
    /footer/,
    /footnotes/,
    /endnotes/,
    /comments/,
  ].findIndex((r) => r.test(name));

export function readDocx(data: Uint8Array): OfficeNow {
  const pkg = openPackage(data, "Document Word", "word/document.xml", refused);
  const order = [...pkg.parts.keys()]
    .filter((n) => bodyPart.test(n))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const read = new Map(order.map((n) => [n, body(pkg.parts.get(n)!)]));

  // The text shown for review and the edits, computed by the same walk.
  function model(spans: Spans) {
    const edits = new Map<string, Edit[]>();
    const shown: string[] = [];
    const rows: Cell[][] = [];
    let at = 0;
    for (const [name, b] of read) {
      const list: Edit[] = [];
      let last = "";
      for (const p of b.paragraphs) {
        const text = rewrite(p.segments, spans(joined(p.segments)), list);
        if (p.hidden) continue;
        shown.push(text);
        if (p.place) {
          const { table, row, column, span } = p.place;
          if (!last.startsWith(table + ":")) rows.push([]);
          if (last !== table + ":" + row) rows.push([]);
          last = table + ":" + row;
          rows.at(-1)!.push({
            start: at,
            end: at + text.length,
            left: column,
            right: column + span,
          });
        }
        at += text.length + 1;
      }
      const xml = pkg.parts.get(name)!;
      for (const f of b.fields) {
        const edit = textEdit(xml, f, (t) => replaceValues(t, spans));
        if (edit) list.push(edit);
      }
      edits.set(name, list);
    }
    const grid: Grid = { rows, aligned: true };
    return { edits, text: shown.join("\n"), grid };
  }
  const { text, grid } = model(() => []);
  if (!text.trim()) fail("Ce document Word ne contient aucun texte.");
  if (text.length > maxText) fail("Document de " + tooLong);
  return {
    format: "docx",
    text,
    grid,
    images: pkg.images,
    notes: [],
    write(spans, protect) {
      const { edits, text } = model(spans);
      const blob = writePackage(pkg, edits, spans, protect, {
        dropped: /^word\/people\.xml$/,
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      return { blob, text };
    },
  };
}

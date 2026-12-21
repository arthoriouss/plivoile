// Excel workbooks are pseudonymized in place (see ooxml.ts): shared and
// inline strings, text results of formulas, text inside formulas, comments
// and every other part that can hold a cell value.
import { tooLong, transform } from "./engine";
import {
  attr,
  attributes,
  decode,
  fail,
  invalid,
  joined,
  local,
  maxText,
  openPackage,
  prefixes,
  qualified,
  relations,
  replaceValues,
  rewrite,
  scan,
  textEdit,
  writePackage,
  type Edit,
  type OfficeNow,
  type Package,
  type Segment,
  type Spans,
  type Tag,
} from "./ooxml";
import type { Grid } from "./tables";

const S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const strict = "http://purl.oclc.org/ooxml/spreadsheetml/main";
const TC =
  "http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments";
const refused: [RegExp, string][] = [
  [
    /^xl\/vbaProject/i,
    "Classeur avec macros : enregistrez-le en .xlsx sans macros.",
  ],
  [
    /^xl\/embeddings\//i,
    "Classeur avec un objet incorporé (document, autre fichier) : il ne peut pas être vérifié. Retirez-le avant l’import.",
  ],
  [
    /^xl\/activeX\//i,
    "Classeur avec des contrôles ActiveX : retirez-les avant l’import.",
  ],
  [
    /^xl\/revisions\//i,
    "Classeur partagé avec historique des modifications : désactivez le partage dans Excel pour effacer l’historique, puis importez-le à nouveau.",
  ],
];
// Parts whose attributes mirror cell values (pivot caches, tables, links).
const mirrored =
  /^xl\/(?:pivotCache|pivotTables|tables|queryTables|externalLinks)\/|^xl\/connections\.xml$/;
const formulaMessage =
  "Une valeur protégée figure dans une formule en dehors d’un texte entre guillemets (nom de feuille, plage nommée, référence) : renommez-la dans Excel, puis importez à nouveau le classeur.";

// Text inside a formula: only the literals between quotes may change.
function formula(text: string, spans: Spans) {
  return text.replace(/"(?:[^"]|"")*"|[^"]+/g, (part) => {
    if (part[0] !== '"') {
      if (spans(part).length) fail(formulaMessage);
      return part;
    }
    const inner = part.slice(1, -1).replaceAll('""', '"');
    return '"' + replaceValues(inner, spans).replaceAll('"', '""') + '"';
  });
}
const formulaElements = new Set([
  "f",
  "formula",
  "formula1",
  "formula2",
  "definedName",
]);

type Cell = {
  open: Tag;
  type: string;
  value?: { start: number; end: number; text: string };
  element?: { start: number; end: number };
  formula: boolean;
  rich: Segment[];
};
type Sheet = {
  name: string;
  part: string;
  rows: Cell[][];
  formulas: { start: number; end: number }[];
  hidden: Segment[];
  others: { start: number; end: number }[];
};

// Walk a worksheet: rows of cells, formulas, phonetic hints and other text
// (headers and footers).
function worksheet(xml: string, name: string, part: string): Sheet {
  const s = prefixes(xml).get(S);
  if (s === undefined) return invalid();
  const is = (tag: string, el: string) => tag === qualified(s, el);
  const sheet: Sheet = {
    name,
    part,
    rows: [],
    formulas: [],
    hidden: [],
    others: [],
  };
  const elements: Tag[] = [];
  let row: Cell[] | null = null;
  let cell: Cell | null = null;
  let valueOpen = -1;
  for (const t of scan(xml)) {
    const top = elements.at(-1);
    if (t.kind === "text") {
      const text = decode(xml.slice(t.start, t.end));
      const parents = elements.map((e) => e.name);
      if (!top) continue;
      if (cell && is(top.name, "v"))
        cell.value = { start: t.start, end: t.end, text };
      else if (formulaElements.has(local(top.name))) sheet.formulas.push(t);
      else if (cell && is(top.name, "t")) {
        const segment = { text, start: t.start, end: t.end, editable: true };
        if (parents.some((p) => is(p, "rPh"))) sheet.hidden.push(segment);
        else cell.rich.push({ ...segment, open: top });
      } else if (text.trim()) sheet.others.push(t);
      continue;
    }
    if (t.kind === "close") {
      if (elements.pop()?.name !== t.name) invalid();
      if (is(t.name, "row") && row) {
        sheet.rows.push(row);
        row = null;
      } else if (is(t.name, "c")) {
        if (cell && row) row.push(cell);
        cell = null;
      } else if (is(t.name, "v") && cell && cell.value)
        cell.element = { start: valueOpen, end: t.end };
      continue;
    }
    if (is(t.name, "c")) {
      const c: Cell = {
        open: t,
        type: attr(t, "t") ?? "n",
        formula: false,
        rich: [],
      };
      if (t.kind === "open") cell = c;
    } else if (cell && is(t.name, "f")) cell.formula = true;
    if (t.kind === "empty") continue;
    elements.push(t);
    if (is(t.name, "row")) row = [];
    else if (is(t.name, "v")) valueOpen = t.start;
  }
  if (elements.length) invalid();
  return sheet;
}

// Shared strings and legacy comments: items made of runs, with phonetic
// hints kept out of the text.
type Items = { items: Segment[][]; hidden: Segment[]; authors: Text[] };
type Text = { start: number; end: number };
function items(xml: string, item: string): Items {
  const s = prefixes(xml).get(S);
  if (s === undefined) return invalid();
  const is = (tag: string, el: string) => tag === qualified(s, el);
  const out: Items = { items: [], hidden: [], authors: [] };
  const elements: Tag[] = [];
  let current: Segment[] | null = null;
  for (const t of scan(xml)) {
    const top = elements.at(-1);
    if (t.kind === "text") {
      if (!top) continue;
      if (is(top.name, "author")) out.authors.push(t);
      else if (is(top.name, "t")) {
        const segment = {
          text: decode(xml.slice(t.start, t.end)),
          start: t.start,
          end: t.end,
          editable: true,
        };
        if (elements.some((e) => is(e.name, "rPh"))) out.hidden.push(segment);
        else if (current) current.push({ ...segment, open: top });
      }
      continue;
    }
    if (t.kind === "close") {
      if (elements.pop()?.name !== t.name) invalid();
      if (is(t.name, item)) current = null;
      continue;
    }
    if (is(t.name, item)) {
      current = [];
      out.items.push(current);
    }
    if (t.kind === "open") elements.push(t);
  }
  if (elements.length) invalid();
  return out;
}

// Threaded comments: plain text, no runs.
function threaded(xml: string) {
  const tc = prefixes(xml).get(TC);
  if (tc === undefined) return invalid();
  const out: Segment[] = [];
  let inText = false;
  for (const t of scan(xml)) {
    if (t.kind === "text") {
      if (inText)
        out.push({
          text: decode(xml.slice(t.start, t.end)),
          start: t.start,
          end: t.end,
          editable: true,
        });
    } else if (t.name === qualified(tc, "text")) inText = t.kind === "open";
  }
  return out;
}

function workbook(pkg: Package) {
  const root = relations(pkg, "");
  const main = [...root.values()].find((r) =>
    r.type.endsWith("/officeDocument"),
  )?.target;
  if (!main || !pkg.parts.has(main)) return invalid();
  const xml = pkg.parts.get(main)!;
  const ns = prefixes(xml);
  if (ns.has(strict))
    fail(
      "Classeur au format « Strict Open XML » : enregistrez-le dans Excel en « Classeur Excel (.xlsx) », puis importez-le à nouveau.",
    );
  const s = ns.get(S);
  if (s === undefined) return invalid();
  const rels = relations(pkg, main);
  const sheets: { name: string; part: string; hidden: boolean }[] = [];
  const names: Text[] = [];
  let shared: string | undefined;
  for (const r of rels.values())
    if (r.type.endsWith("/sharedStrings")) shared = r.target;
  const elements: string[] = [];
  for (const t of scan(xml)) {
    if (t.kind === "text") {
      if (local(elements.at(-1) ?? "") === "definedName") names.push(t);
      continue;
    }
    if (t.kind === "close") {
      elements.pop();
      continue;
    }
    if (t.kind === "open") elements.push(t.name);
    if (t.name !== qualified(s, "sheet")) continue;
    const id = attributes(t).find((a) => local(a.name) === "id")?.value;
    const rel = id ? rels.get(id) : undefined;
    if (!rel || !rel.type.endsWith("/worksheet")) continue;
    if (!pkg.parts.has(rel.target)) invalid();
    sheets.push({
      name: attr(t, "name") ?? "",
      part: rel.target,
      hidden: (attr(t, "state") ?? "visible") !== "visible",
    });
  }
  if (!sheets.length) invalid();
  return { main, sheets, names, shared };
}

// The column of a cell, from a reference such as "AB12".
function columnOf(open: Tag) {
  const letters = /^([A-Z]{1,3})\d+$/.exec(attr(open, "r") ?? "")?.[1];
  if (!letters) return undefined;
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
}
const rowOf = (open: Tag) =>
  Number(/\d+$/.exec(attr(open, "r") ?? "")?.[0]) || undefined;
function gridOf(
  lines: string[],
  placed: { line: number; cells: [number, string][] }[],
): Grid {
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  const rows = placed.map(({ line, cells }) => {
    let start = starts[line];
    return cells.map(([column, text]) => {
      const end = start + text.length;
      const cell = { start, end, left: column, right: column + 1 };
      start = end + 1;
      return cell;
    });
  });
  return { rows, aligned: true };
}

export function readXlsx(data: Uint8Array): OfficeNow {
  const pkg = openPackage(data, "Classeur Excel", "xl/workbook.xml", refused);
  const book = workbook(pkg);
  const sheets = book.sheets.map((s) =>
    worksheet(pkg.parts.get(s.part)!, s.name, s.part),
  );
  const shared = book.shared
    ? items(pkg.parts.get(book.shared) ?? invalid(), "si")
    : { items: [], hidden: [], authors: [] };
  const commentParts = [...pkg.parts.keys()]
    .filter((n) => /^xl\/comments\d*\.xml$/.test(n))
    .sort();
  const comments = commentParts.map((n) => items(pkg.parts.get(n)!, "comment"));
  const threadParts = [...pkg.parts.keys()]
    .filter((n) => /^xl\/threadedComments\/[^/]+\.xml$/.test(n))
    .sort();
  const threads = threadParts.map((n) => threaded(pkg.parts.get(n)!));

  function model(spans: Spans) {
    const edits = new Map<string, Edit[]>();
    const add = (part: string, edit: Edit | null) => {
      if (!edits.has(part)) edits.set(part, []);
      if (edit) edits.get(part)!.push(edit);
    };
    const hide = (part: string, xml: string, list: Segment[]) => {
      for (const h of list)
        add(
          part,
          textEdit(xml, h, (t) => replaceValues(t, spans)),
        );
    };
    // Shared strings first: cells show their new text.
    const strings: string[] = [];
    if (book.shared) {
      const xml = pkg.parts.get(book.shared)!;
      const list: Edit[] = [];
      for (const item of shared.items)
        strings.push(rewrite(item, spans(joined(item)), list));
      edits.set(book.shared, list);
      hide(book.shared, xml, shared.hidden);
    }
    const lines: string[] = [];
    // The true column of each cell shown: empty ones leave no trace in text.
    const placed: { line: number; cells: [number, string][] }[] = [];
    for (const sheet of sheets) {
      if (spans(sheet.name).length)
        fail(
          "Une feuille porte une valeur protégée dans son nom : renommez-la dans Excel, puis importez à nouveau le classeur.",
        );
      const xml = pkg.parts.get(sheet.part)!;
      const list: Edit[] = [];
      edits.set(sheet.part, list);
      const rows: string[] = [];
      const start = lines.length ? lines.length + 1 : 0;
      let last = 0;
      placed.push({ line: -1, cells: [] });
      for (const row of sheet.rows) {
        const shown: string[] = [];
        const cells: [number, string][] = [];
        let column = 0;
        for (const cell of row) {
          column = columnOf(cell.open) ?? column + 1;
          const text = show(cell, xml, strings, spans, list);
          if (text === null || text === "") continue;
          shown.push(text);
          cells.push([column, text]);
        }
        if (!shown.length) continue;
        // A blank row ends a table.
        const number = rowOf(row[0].open) ?? last + 1;
        if (number > last + 1) placed.push({ line: -1, cells: [] });
        last = number;
        placed.push({ line: start + rows.length, cells });
        rows.push(shown.join("\t"));
      }
      if (lines.length && rows.length) lines.push("");
      lines.push(...rows);
      for (const f of sheet.formulas)
        add(
          sheet.part,
          textEdit(xml, f, (t) => formula(t, spans)),
        );
      for (const o of sheet.others)
        add(
          sheet.part,
          textEdit(xml, o, (t) => replaceValues(t, spans)),
        );
      hide(sheet.part, xml, sheet.hidden);
    }
    commentParts.forEach((part, i) => {
      const xml = pkg.parts.get(part)!;
      const list: Edit[] = [];
      edits.set(part, list);
      for (const item of comments[i].items)
        lines.push(rewrite(item, spans(joined(item)), list));
      for (const a of comments[i].authors)
        add(
          part,
          textEdit(xml, a, () => "Auteur"),
        );
      hide(part, xml, comments[i].hidden);
    });
    threadParts.forEach((part, i) => {
      const list: Edit[] = [];
      edits.set(part, list);
      for (const segment of threads[i])
        lines.push(rewrite([segment], spans(segment.text), list));
    });
    // Numbers mirrored in pivot caches and tables cannot become codes.
    for (const [part, xml] of pkg.parts)
      if (mirrored.test(part))
        for (const t of scan(xml))
          if (t.kind !== "text" && t.kind !== "close")
            for (const a of attributes(t))
              if (
                /^-?[\d.]+(?:[eE][+-]?\d+)?$/.test(a.value) &&
                spans(a.value).length
              )
                fail(
                  "Un tableau croisé dynamique ou un tableau contient une valeur protégée sous forme de nombre : convertissez-la en texte dans Excel, puis importez à nouveau le classeur.",
                );
    const xml = pkg.parts.get(book.main)!;
    for (const n of book.names)
      add(
        book.main,
        textEdit(xml, n, (t) => formula(t, spans)),
      );
    return { edits, text: lines.join("\n"), grid: gridOf(lines, placed) };
  }

  const { text, grid } = model(() => []);
  if (!text.trim()) fail("Ce classeur ne contient aucun texte.");
  if (text.length > maxText) fail("Classeur de " + tooLong);
  const hidden = book.sheets.filter((s) => s.hidden).length;
  const notes = hidden
    ? [
        hidden > 1
          ? hidden + " feuilles masquées sont incluses dans la vérification."
          : "Une feuille masquée est incluse dans la vérification.",
      ]
    : [];
  return {
    format: "xlsx",
    text,
    grid,
    images: pkg.images,
    notes,
    write(spans, protect) {
      const { edits, text } = model(spans);
      const blob = writePackage(pkg, edits, spans, protect, {
        allAttributes: mirrored,
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      return { blob, text };
    },
  };
}

// The text of a cell for review, after its edits. Numbers that hold a
// protected value (an identifier typed as a number) become text cells.
function show(
  cell: Cell,
  xml: string,
  strings: string[],
  spans: Spans,
  list: Edit[],
): string | null {
  switch (cell.type) {
    case "s": {
      const index = Number(cell.value?.text);
      if (!Number.isInteger(index) || index < 0 || index >= strings.length)
        return invalid();
      return strings[index];
    }
    case "inlineStr":
      return rewrite(cell.rich, spans(joined(cell.rich)), list);
    case "str": {
      if (!cell.value) return "";
      const edit = textEdit(xml, cell.value, (t) => replaceValues(t, spans));
      if (edit) list.push(edit);
      return replaceValues(cell.value.text, spans);
    }
    case "b":
    case "e":
      return null;
    default: {
      if (!cell.value || !cell.element) return "";
      const found = spans(cell.value.text);
      if (!found.length) return cell.value.text;
      if (cell.formula)
        fail(
          "Une valeur protégée est le résultat d’une formule numérique : remplacez la formule par sa valeur dans Excel, puis importez à nouveau le classeur.",
        );
      const next = transform(cell.value.text, found);
      const type = attributes(cell.open).find((a) => a.name === "t");
      if (type) list.push({ start: type.start - 1, end: type.end, text: "" });
      list.push({
        start: cell.open.attrsAt + cell.open.attrs.length,
        end: cell.open.attrsAt + cell.open.attrs.length,
        text: ' t="inlineStr"',
      });
      list.push({
        start: cell.element.start,
        end: cell.element.end,
        text:
          '<is><t xml:space="preserve">' +
          next
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;") +
          "</t></is>",
      });
      return next;
    }
  }
}

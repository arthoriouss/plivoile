// Word documents are pseudonymized in place: every part of the original
// package is kept byte for byte, except the text runs that change, the
// metadata that names people, and the parts that cannot be checked.
import { strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { transform, type Span } from "./engine";

export const maxOfficeFile = 20_000_000;
const maxUnzipped = 120_000_000;
const maxEntries = 2000;
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";

/** Spans to replace in a piece of text: protection or restoration. */
export type Spans = (text: string) => Span[];
export type Written = { blob: Blob; text: string };
export type Office = {
  text: string;
  images: number;
  write: (spans: Spans, protect: string[]) => Written;
};

const fail = (message: string): never => {
  throw Error(message);
};
const invalid = () => fail("Document Word illisible ou endommagé.");

// ---------------------------------------------------------------------------
// Minimal XML scanner. OOXML parts are plain XML without DTD or CDATA; any of
// those is refused rather than guessed. Offsets let edits keep every other
// byte of the part untouched.
type Tag = {
  kind: "open" | "close" | "empty";
  name: string;
  start: number;
  end: number;
  attrs: string;
  attrsAt: number;
};
type Text = { kind: "text"; start: number; end: number };
type Token = Tag | Text;
const tokenRe =
  /<(\/?)([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<|[^<]+/g;
export function* scan(xml: string): Generator<Token> {
  for (const m of xml.matchAll(tokenRe)) {
    const start = m.index,
      end = start + m[0].length;
    if (m[2]) {
      const kind = m[1] ? "close" : m[4] ? "empty" : "open";
      if (m[1] && (m[3] || m[4])) invalid();
      yield {
        kind,
        name: m[2],
        start,
        end,
        attrs: m[3],
        attrsAt: start + 1 + m[1].length + m[2].length,
      };
    } else if (m[0] === "<") invalid();
    else if (m[0][0] !== "<") yield { kind: "text", start, end };
  }
}
const entityRe =
  /&(?:(lt)|(gt)|(amp)|(quot)|(apos)|#(\d{1,7})|#x([0-9a-fA-F]{1,6}));|&/g;
export function decode(raw: string) {
  return raw.replace(entityRe, (_m, lt, gt, amp, quot, apos, dec, hex) => {
    if (lt) return "<";
    if (gt) return ">";
    if (amp) return "&";
    if (quot) return '"';
    if (apos) return "'";
    const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : -1;
    if (code < 0 || code > 0x10ffff) invalid();
    return String.fromCodePoint(code);
  });
}
export const encode = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const encodeAttr = (s: string) => encode(s).replaceAll('"', "&quot;");
type Attr = { name: string; value: string; start: number; end: number };
function attributes(tag: Tag): Attr[] {
  const out: Attr[] = [];
  for (const m of tag.attrs.matchAll(
    /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
  ))
    out.push({
      name: m[1],
      value: decode(m[2] ?? m[3]),
      start: tag.attrsAt + m.index,
      end: tag.attrsAt + m.index + m[0].length,
    });
  return out;
}
const local = (name: string) => name.slice(name.indexOf(":") + 1);
function prefixes(xml: string) {
  let first: Tag | undefined;
  for (const t of scan(xml))
    if (t.kind !== "text") {
      first = t;
      break;
    }
  const byNs = new Map<string, string>();
  if (first)
    for (const a of attributes(first)) {
      if (a.name === "xmlns") byNs.set(a.value, "");
      else if (a.name.startsWith("xmlns:")) byNs.set(a.value, a.name.slice(6));
    }
  return byNs;
}
type Edit = { start: number; end: number; text: string };
function apply(xml: string, edits: Edit[]) {
  edits.sort((a, b) => b.start - a.start);
  let out = xml;
  let last = Infinity;
  for (const e of edits) {
    if (e.end > last) invalid();
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
    last = e.start;
  }
  return out;
}
const replaceValues = (text: string, spans: Spans) =>
  transform(text, spans(text));

// ---------------------------------------------------------------------------
// Word parts.
const bodyPart =
  /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/;
const dropped =
  /^docProps\/(?:core\.xml|custom\.xml|thumbnail\.[A-Za-z]+)$|^word\/people\.xml$/;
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
  [
    /^_xmlsignatures\//i,
    "Document Word signé numériquement : la signature ne survivrait pas à la copie. Utilisez une version non signée.",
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
const images = /\.(?:png|jpe?g|gif|bmp|tiff?|emf|wmf|svg|webp)$/i;

type Segment = {
  text: string;
  start: number;
  end: number;
  open?: Tag;
  editable: boolean;
};
type Paragraph = { segments: Segment[]; hidden: boolean };

// Read a part with paragraphs: visible text, field codes and hidden copies.
function body(xml: string) {
  const ns = prefixes(xml);
  const w = ns.get(W);
  if (w === undefined) invalid();
  const mc = ns.get(MC);
  const is = (name: string, el: string) => name === (w ? w + ":" + el : el);
  const paragraphs: Paragraph[] = [];
  const fields: Segment[] = [];
  const open: Paragraph[] = [];
  const elements: string[] = [];
  let fallback = 0;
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
      else if (is(t.name, "t")) text = null;
      else if (is(t.name, "instrText")) field = null;
      else if (mc !== undefined && t.name === mc + ":Fallback") fallback--;
      continue;
    }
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
      const p = { segments: [], hidden: fallback > 0 };
      paragraphs.push(p);
      open.push(p);
    } else if (is(t.name, "t")) text = t;
    else if (is(t.name, "instrText")) field = t;
    else if (mc !== undefined && t.name === mc + ":Fallback") fallback++;
  }
  if (elements.length) invalid();
  return { paragraphs, fields };
}

const joined = (p: Paragraph) => p.segments.map((s) => s.text).join("");

// Rewrite a paragraph's runs: a replacement goes in the run where the value
// starts; the runs it crossed lose their share of the value.
function rewrite(p: Paragraph, spans: Span[], edits: Edit[]) {
  let pos = 0,
    i = 0,
    result = "";
  for (const s of p.segments) {
    const begin = pos,
      end = pos + s.text.length;
    let text = "";
    while (pos < end) {
      const span = spans[i];
      if (!span || span.start >= end) {
        text += s.text.slice(pos - begin);
        pos = end;
        break;
      }
      if (!s.editable)
        fail(
          "Une valeur protégée contient une tabulation ou un saut de ligne : sélectionnez-la sans.",
        );
      if (pos <= span.start)
        text +=
          s.text.slice(pos - begin, span.start - begin) + span.entry.token;
      pos = Math.min(end, span.end);
      if (pos === span.end) i++;
    }
    result += text;
    if (s.editable && text !== s.text) {
      edits.push({ start: s.start, end: s.end, text: encode(text) });
      if (s.open && !/\sxml:space\s*=/.test(s.open.attrs))
        edits.push({
          start: s.open.attrsAt,
          end: s.open.attrsAt,
          text: ' xml:space="preserve"',
        });
    }
  }
  return result;
}

// Attributes that carry people or links. Authors become neutral; alternative
// texts are emptied; field instructions and external links are pseudonymized.
function attributeEdits(xml: string, spans: Spans, rels: boolean) {
  const edits: Edit[] = [];
  const opened = new Set<number>();
  for (const t of scan(xml)) {
    if (t.kind === "text" || t.kind === "close" || !t.attrs) continue;
    const attrs = attributes(t);
    const element = local(t.name);
    const external = attrs.some(
      (a) => a.name === "TargetMode" && a.value === "External",
    );
    for (const a of attrs) {
      const name = local(a.name);
      let value: string | null = null;
      if (name === "author") value = "Auteur";
      else if (name === "initials") value = "A";
      else if (name === "userId") value = "";
      else if (
        (name === "descr" || name === "title") &&
        (element === "docPr" || element === "cNvPr")
      )
        value = "";
      else if (name === "instr" || (rels && external && name === "Target"))
        value = replaceValues(a.value, spans);
      if (value !== null && value !== a.value && !opened.has(a.start)) {
        opened.add(a.start);
        edits.push({
          start: a.start,
          end: a.end,
          text: a.name + '="' + encodeAttr(value) + '"',
        });
      }
    }
  }
  return edits;
}

// Any other XML part: text nodes are pseudonymized one by one.
function otherEdits(name: string, xml: string, spans: Spans) {
  const edits: Edit[] = [];
  const elements: string[] = [];
  const cleared = /^(?:Company|Manager|HyperlinkBase)$/;
  for (const t of scan(xml)) {
    if (t.kind === "open") elements.push(t.name);
    else if (t.kind === "close") elements.pop();
    else if (t.kind === "text") {
      const raw = xml.slice(t.start, t.end);
      const text = decode(raw);
      const next =
        name === "docProps/app.xml" &&
        cleared.test(local(elements.at(-1) ?? ""))
          ? ""
          : replaceValues(text, spans);
      if (next !== text)
        edits.push({ start: t.start, end: t.end, text: encode(next) });
    }
  }
  return edits;
}

// Every text and attribute value of a part, to look for leftovers.
function values(xml: string) {
  const out: string[] = [];
  for (const t of scan(xml)) {
    if (t.kind === "text") out.push(decode(xml.slice(t.start, t.end)));
    else if (t.kind !== "close")
      for (const a of attributes(t)) out.push(a.value);
  }
  return out.join("\u0000");
}

// ---------------------------------------------------------------------------
// Image metadata (camera, author, location) goes; pixels stay.
export function stripImage(name: string, data: Uint8Array): Uint8Array {
  if (/\.jpe?g$/i.test(name)) return stripJpeg(data);
  if (/\.png$/i.test(name)) return stripPng(data);
  return data;
}
const badImage = () =>
  fail("Une image du document est illisible : retirez-la ou remplacez-la.");
function stripJpeg(d: Uint8Array) {
  if (d[0] !== 0xff || d[1] !== 0xd8) badImage();
  const keep: Uint8Array[] = [d.subarray(0, 2)];
  let i = 2;
  for (;;) {
    if (i + 4 > d.length || d[i] !== 0xff) badImage();
    const marker = d[i + 1];
    if (marker === 0xda || marker === 0xd9) {
      keep.push(d.subarray(i));
      break;
    }
    const length = (d[i + 2] << 8) | d[i + 3];
    if (length < 2 || i + 2 + length > d.length) badImage();
    // APP1-APP13, APP15 (Exif, XMP, IPTC...) and comments; APP0 and APP14
    // describe the pixels.
    const metadata =
      (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!metadata) keep.push(d.subarray(i, i + 2 + length));
    i += 2 + length;
  }
  return concat(keep);
}
function stripPng(d: Uint8Array) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((b, i) => d[i] === b)) badImage();
  const keep: Uint8Array[] = [d.subarray(0, 8)];
  let i = 8;
  while (i < d.length) {
    if (i + 12 > d.length) badImage();
    const length =
      ((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0;
    const end = i + 12 + length;
    if (end > d.length) badImage();
    const type = String.fromCharCode(...d.subarray(i + 4, i + 8));
    if (!["tEXt", "zTXt", "iTXt", "eXIf"].includes(type))
      keep.push(d.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return concat(keep);
}
function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
const utf8 = (data: Uint8Array) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return invalid();
  }
};
const isXml = (name: string) => /\.(?:xml|rels)$/i.test(name);

export function readDocx(data: Uint8Array): Office {
  if (data.length > maxOfficeFile) fail("Le fichier dépasse 20 Mo.");
  let total = 0,
    count = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter(entry) {
        total += entry.originalSize;
        if (++count > maxEntries || total > maxUnzipped)
          fail("Document Word trop volumineux une fois décompressé.");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof Error && /Word/.test(e.message)) throw e;
    return fail(
      "Document Word illisible : il est peut-être protégé par un mot de passe ou endommagé.",
    );
  }
  if (!files["word/document.xml"] || !files["[Content_Types].xml"]) invalid();
  for (const name of Object.keys(files))
    for (const [re, message] of refused) if (re.test(name)) fail(message);
  const parts = new Map<string, string>();
  for (const [name, bytes] of Object.entries(files))
    if (isXml(name)) parts.set(name, utf8(bytes));
  const order = [...parts.keys()]
    .filter((n) => bodyPart.test(n))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const read = new Map(order.map((n) => [n, body(parts.get(n)!)]));
  const visible = [...read.values()].flatMap((b) =>
    b.paragraphs.filter((p) => !p.hidden).map(joined),
  );
  const text = visible.join("\n");
  if (!text.trim()) fail("Ce document Word ne contient aucun texte.");
  if (text.length > 100000)
    fail("Document de plus de 100 000 caractères : découpez-le.");
  const imageCount = Object.keys(files).filter(
    (n) => n.startsWith("word/") && images.test(n),
  ).length;

  function write(spans: Spans, protect: string[]): Written {
    const out: Zippable = {};
    const shown: string[] = [];
    for (const [name, bytes] of Object.entries(files)) {
      if (dropped.test(name)) continue;
      if (!isXml(name)) {
        out[name] = images.test(name)
          ? [stripImage(name, bytes), { level: 0 }]
          : bytes;
        continue;
      }
      let xml = parts.get(name)!;
      const edits: Edit[] = [];
      if (read.has(name)) {
        const b = read.get(name)!;
        for (const p of b.paragraphs) {
          const text = rewrite(p, spans(joined(p)), edits);
          if (!p.hidden) shown.push(text);
        }
        for (const f of b.fields) {
          const next = replaceValues(f.text, spans);
          if (next !== f.text)
            edits.push({ start: f.start, end: f.end, text: encode(next) });
        }
      } else if (!name.endsWith(".rels") && name !== "[Content_Types].xml")
        edits.push(...otherEdits(name, xml, spans));
      edits.push(...attributeEdits(xml, spans, name.endsWith(".rels")));
      xml = apply(xml, edits);
      if (name === "_rels/.rels" || name === "word/_rels/document.xml.rels")
        xml = xml.replace(
          /<Relationship\b[^>]*\bTarget="\/?(?:docProps\/(?:core\.xml|custom\.xml|thumbnail\.[A-Za-z]+)|people\.xml)"[^>]*\/>/g,
          "",
        );
      if (name === "[Content_Types].xml")
        xml = xml.replace(
          /<Override\b[^>]*\bPartName="\/(?:docProps\/(?:core|custom)\.xml|word\/people\.xml)"[^>]*\/>/g,
          "",
        );
      const left = protect.length ? values(xml) : "";
      for (const value of protect)
        if (value && left.includes(value))
          fail(
            "Une valeur protégée subsiste dans une partie du document (" +
              name +
              ") : export bloqué. Signalez ce cas.",
          );
      out[name] = strToU8(xml);
    }
    return {
      blob: new Blob([new Uint8Array(zipSync(out))], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      text: shown.join("\n"),
    };
  }
  return { text, images: imageCount, write };
}
function rank(name: string) {
  return [
    /document/,
    /header/,
    /footer/,
    /footnotes/,
    /endnotes/,
    /comments/,
  ].findIndex((r) => r.test(name));
}

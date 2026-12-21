// Shared machinery for Office packages (Word, Excel) pseudonymized in place:
// every part is kept byte for byte, except the text that changes, the
// metadata that names people, and the parts that cannot be checked.
import type { Grid } from "./tables";
import type { Preview } from "./pdfPreview";
import { strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { maxText, transform, type Span } from "./engine";
import { residualCheck, uncoded } from "./residuals";
import type { Crop } from "./pdfPixels";

export const maxOfficeFile = 20_000_000;
const maxUnzipped = 120_000_000;
const maxEntries = 4000;
export { maxText };

/** Spans to replace in a piece of text: protection or restoration. */
export type Spans = (text: string) => Span[];
export type Written = {
  blob: Blob;
  text: string;
  /** How the copy was made, when the user should know it. */
  note?: string;
  /** Pixels hidden by the copy's covers, to keep with the project. */
  crops?: Crop[];
};
export type Office = {
  format: "docx" | "xlsx" | "pdf";
  text: string;
  images: number;
  notes: string[];
  /** Its tables, when the file holds or shows any. */
  grid?: Grid;
  /** A PDF with pages read by text recognition. */
  scanned?: boolean;
  /** Lines read too poorly to tell what they hold: masked whole by default. */
  illegible?: string[];
  /** A PDF's pages, to show the marks where the reader sees them. */
  preview?: Preview;
  /** Confirmation asked before export, instead of the image one. */
  check?: string;
  /** `originals`: pixels kept with the project, for a restitution. */
  write: (
    spans: Spans,
    protect: string[],
    originals?: Crop[],
  ) => Written | Promise<Written>;
};
/** Word and Excel copies are written at once. */
export type OfficeNow = Omit<Office, "write"> & {
  write: (spans: Spans, protect: string[]) => Written;
};

export const fail = (message: string): never => {
  throw Error(message);
};
export const invalid = () => fail("Fichier Office illisible ou endommagé.");

// ---------------------------------------------------------------------------
// Minimal XML scanner. OOXML parts are plain XML without DTD or CDATA; any of
// those is refused rather than guessed. Offsets let edits keep every other
// byte of the part untouched.
export type Tag = {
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
export function attributes(tag: Tag): Attr[] {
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
export const attr = (tag: Tag, name: string) =>
  attributes(tag).find((a) => a.name === name)?.value;
export const local = (name: string) => name.slice(name.indexOf(":") + 1);
/** Prefix used for each namespace declared on the root element. */
export function prefixes(xml: string) {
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
export const qualified = (prefix: string, el: string) =>
  prefix ? prefix + ":" + el : el;
export type Edit = { start: number; end: number; text: string };
export function apply(xml: string, edits: Edit[]) {
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = xml;
  let last = Infinity;
  for (const e of edits) {
    if (e.end > last) invalid();
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
    last = e.start;
  }
  return out;
}
export const replaceValues = (text: string, spans: Spans) =>
  transform(text, spans(text));
export const textEdit = (
  xml: string,
  t: { start: number; end: number },
  next: (text: string) => string,
): Edit | null => {
  const text = decode(xml.slice(t.start, t.end));
  const value = next(text);
  return value === text
    ? null
    : { start: t.start, end: t.end, text: encode(value) };
};

// ---------------------------------------------------------------------------
// Runs of text: a value split across runs is written in the run where it
// starts, with that run's formatting; the runs it crossed lose their share.
export type Segment = {
  text: string;
  start: number;
  end: number;
  open?: Tag;
  editable: boolean;
};
export const joined = (segments: Segment[]) =>
  segments.map((s) => s.text).join("");
export function rewrite(segments: Segment[], spans: Span[], edits: Edit[]) {
  let pos = 0,
    i = 0,
    result = "";
  for (const s of segments) {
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

// ---------------------------------------------------------------------------
// Attributes that carry people or links. Authors become neutral; alternative
// texts and local paths are emptied; field instructions, external links and
// the text shown for a hyperlink are pseudonymized. With `all`, every
// attribute value is pseudonymized
// (pivot caches, tables: their values mirror cell contents).
function attributeEdits(
  xml: string,
  spans: Spans,
  rels: boolean,
  all: boolean,
) {
  const edits: Edit[] = [];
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
      if (a.name === "xmlns" || a.name.startsWith("xmlns:")) continue;
      // A table's displayName is its name in formulas: only a person's goes.
      if (
        name === "author" ||
        name === "userName" ||
        (name === "displayName" && element === "person")
      )
        value = "Auteur";
      else if (name === "initials") value = "A";
      else if (name === "userId" || name === "providerId") value = "";
      else if (name === "url" && element === "absPath") value = "";
      else if (
        (name === "descr" || name === "title") &&
        (element === "docPr" || element === "cNvPr")
      )
        value = "";
      else if (
        all ||
        name === "instr" ||
        (rels && external && name === "Target") ||
        (element === "hyperlink" && (name === "display" || name === "tooltip"))
      )
        value = replaceValues(a.value, spans);
      if (value !== null && value !== a.value)
        edits.push({
          start: a.start,
          end: a.end,
          text: a.name + '="' + encodeAttr(value) + '"',
        });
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
      const clear =
        name === "docProps/app.xml" &&
        cleared.test(local(elements.at(-1) ?? ""));
      const edit = textEdit(xml, t, (text) =>
        clear ? "" : replaceValues(text, spans),
      );
      if (edit) edits.push(edit);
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

/**
 * Every text a written package holds, one value per line, for the recheck
 * of the copy: text nodes of all XML parts, attribute values that can hold
 * a word or a number, and external link targets. Namespaces, internal
 * relationships and content types are structure, not text.
 */
export function packageText(data: Uint8Array) {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    return invalid();
  }
  const out: string[] = [];
  for (const [name, bytes] of Object.entries(files)) {
    if (!isXml(name) || name === "[Content_Types].xml") continue;
    const xml = utf8(bytes);
    const rels = name.endsWith(".rels");
    for (const t of scan(xml)) {
      if (t.kind === "text") {
        if (!rels) out.push(decode(xml.slice(t.start, t.end)));
        continue;
      }
      if (t.kind === "close" || !t.attrs) continue;
      const attrs = attributes(t);
      const external = attrs.some(
        (a) => a.name === "TargetMode" && a.value === "External",
      );
      for (const a of attrs) {
        if (a.name === "xmlns" || a.name.startsWith("xmlns:")) continue;
        if (rels ? external && a.name === "Target" : a.value.length >= 6)
          out.push(a.value);
      }
    }
  }
  return [...new Set(out)].join("\n");
}

// ---------------------------------------------------------------------------
// Image metadata (camera, author, location) goes; pixels stay.
export const images = /\.(?:png|jpe?g|gif|bmp|tiff?|emf|wmf|svg|webp)$/i;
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
// Packages.
const utf8 = (data: Uint8Array) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return invalid();
  }
};
const isXml = (name: string) => /\.(?:xml|rels|vml)$/i.test(name);
const signatures: [RegExp, string] = [
  /^_xmlsignatures\//i,
  "Fichier signé numériquement : la signature ne survivrait pas à la copie. Utilisez une version non signée.",
];
// Parts removed from every copy: properties naming people, thumbnails.
const droppedParts =
  /^docProps\/(?:core\.xml|custom\.xml|thumbnail\.[A-Za-z]+)$/;

export type Package = {
  files: Record<string, Uint8Array>;
  parts: Map<string, string>;
  images: number;
};
export function openPackage(
  data: Uint8Array,
  label: string,
  main: string,
  refused: [RegExp, string][],
): Package {
  if (data.length > maxOfficeFile) fail("Le fichier dépasse 20 Mo.");
  let total = 0,
    count = 0;
  let files: Record<string, Uint8Array>;
  const tooBig = label + " trop volumineux une fois décompressé.";
  try {
    files = unzipSync(data, {
      filter(entry) {
        total += entry.originalSize;
        if (++count > maxEntries || total > maxUnzipped) fail(tooBig);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof Error && e.message === tooBig) throw e;
    return fail(
      label +
        " illisible : il est peut-être protégé par un mot de passe ou endommagé.",
    );
  }
  if (!files[main] || !files["[Content_Types].xml"]) invalid();
  for (const name of Object.keys(files))
    for (const [re, message] of [...refused, signatures])
      if (re.test(name)) fail(message);
  const parts = new Map<string, string>();
  for (const [name, bytes] of Object.entries(files))
    if (isXml(name)) parts.set(name, utf8(bytes));
  const imageCount = Object.keys(files).filter(
    (n) => !n.startsWith("docProps/") && images.test(n),
  ).length;
  return { files, parts, images: imageCount };
}

/** Resolve a relationship target against the part that owns the .rels. */
export function resolve(rels: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const base = rels.replace(/_rels\/[^/]*\.rels$/, "").split("/");
  base.pop();
  for (const piece of target.split("/")) {
    if (piece === "..") base.pop();
    else if (piece !== ".") base.push(piece);
  }
  return base.join("/");
}
/** Relationships of a part: id → { target part, type }. */
export function relations(pkg: Package, part: string) {
  const name = part.replace(/([^/]*)$/, "_rels/$1.rels");
  const xml = pkg.parts.get(name);
  const out = new Map<string, { target: string; type: string }>();
  if (xml)
    for (const t of scan(xml))
      if (
        t.kind !== "text" &&
        t.kind !== "close" &&
        local(t.name) === "Relationship"
      ) {
        const id = attr(t, "Id"),
          target = attr(t, "Target");
        if (id && target && attr(t, "TargetMode") !== "External")
          out.set(id, {
            target: resolve(name, target),
            type: attr(t, "Type") ?? "",
          });
      }
  return out;
}

// Drop the relationships and content types of removed parts.
function unlink(name: string, xml: string, dropped: (n: string) => boolean) {
  const edits: Edit[] = [];
  for (const t of scan(xml)) {
    if (t.kind !== "empty") continue;
    const el = local(t.name);
    if (el === "Relationship" && attr(t, "TargetMode") !== "External") {
      const target = attr(t, "Target");
      if (target && dropped(resolve(name, target)))
        edits.push({ start: t.start, end: t.end, text: "" });
    } else if (el === "Override") {
      const part = attr(t, "PartName");
      if (part && dropped(part.replace(/^\//, "")))
        edits.push({ start: t.start, end: t.end, text: "" });
    }
  }
  return edits;
}

/**
 * Write a new package. `edits` holds the edits of the parts a format reads
 * itself; other XML parts are pseudonymized text node by text node. The copy
 * is refused if any protected value remains in any text or attribute.
 */
export function writePackage(
  pkg: Package,
  edits: Map<string, Edit[]>,
  spans: Spans,
  protect: string[],
  options: { dropped?: RegExp; allAttributes?: RegExp; mime: string },
) {
  const dropped = (n: string) =>
    droppedParts.test(n) || !!options.dropped?.test(n);
  const out: Zippable = {};
  for (const [name, bytes] of Object.entries(pkg.files)) {
    if (dropped(name)) continue;
    if (!isXml(name)) {
      out[name] = images.test(name)
        ? [stripImage(name, bytes), { level: 0 }]
        : bytes;
      continue;
    }
    const xml = pkg.parts.get(name)!;
    const rels = name.endsWith(".rels");
    const list = [...(edits.get(name) ?? [])];
    if (!edits.has(name) && !rels && name !== "[Content_Types].xml")
      list.push(...otherEdits(name, xml, spans));
    list.push(
      ...attributeEdits(xml, spans, rels, !!options.allAttributes?.test(name)),
    );
    if (rels || name === "[Content_Types].xml")
      list.push(...unlink(name, xml, dropped));
    const next = apply(xml, list);
    if (protect.length) {
      const left = values(next);
      // Also inside attributes. Codes are skipped: their hexadecimal
      // digits and categories (e.g. LIBRE) are not the document's text.
      const variant = residualCheck(uncoded(left));
      if (protect.some(variant))
        fail(
          "Une valeur protégée ou une variante subsiste dans le document Office. Vérifiez aussi les propriétés et les contenus masqués. Export bloqué.",
        );
    }
    out[name] = strToU8(next);
  }
  return new Blob([new Uint8Array(zipSync(out))], { type: options.mime });
}

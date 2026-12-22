// PDF copies are rebuilt from scratch: each page becomes an image whose
// protected values are covered by a box showing their code, under an
// invisible text layer that already holds the codes, so that an AI reads
// the text. Nothing of the original file is kept: no fonts, no metadata,
// no hidden text, no attachments.
import { zlibSync } from "fflate";
import type { Span } from "./engine";
import { fail } from "./ooxml";

/** A piece of the page text: a text run of the PDF, or a separator. */
export type Piece = { text: string; item?: number };

/**
 * New text of each run once the spans are applied to the joined text. A
 * value split across runs, or wrapped over two lines, is written in the run
 * where it starts; the runs it crossed lose their share.
 */
export function remap(pieces: Piece[], spans: Span[]) {
  const texts = new Map<number, string>();
  /** Per run: which characters change, and into what. */
  const edits = new Map<
    number,
    { start: number; end: number; text: string }[]
  >();
  let pos = 0,
    i = 0,
    result = "";
  for (const piece of pieces) {
    const begin = pos,
      end = pos + piece.text.length;
    let text = "";
    while (pos < end) {
      const span = spans[i];
      if (!span || span.start >= end) {
        text += piece.text.slice(pos - begin);
        pos = end;
        break;
      }
      if (piece.item === undefined) {
        // A line break inside a value wrapped over two lines: it is no run
        // of the page and goes with the value, as transform() drops it.
        if (pos <= span.start)
          fail(
            "Une valeur protégée commence sur un saut de ligne dans le PDF : sélectionnez-la sans.",
          );
        pos = Math.min(end, span.end);
        if (pos === span.end) i++;
        continue;
      }
      const item = piece.item;
      const from = Math.max(pos, span.start) - begin;
      const token = pos <= span.start ? span.entry.token : "";
      if (pos <= span.start)
        text +=
          piece.text.slice(pos - begin, span.start - begin) + span.entry.token;
      pos = Math.min(end, span.end);
      const list = edits.get(item) ?? [];
      list.push({ start: from, end: pos - begin, text: token });
      edits.set(item, list);
      if (pos === span.end) i++;
    }
    result += text;
    if (piece.item !== undefined && text !== piece.text)
      texts.set(piece.item, text);
  }
  return { texts, text: result, edits };
}

// ---------------------------------------------------------------------------
// Page layout of the copy. A run whose text changes is hidden under a box and
// its new text is drawn on it in a standard font, at its natural width when
// the blank space after the run allows it. Otherwise the box takes in the next
// runs of the same line, which are drawn again after it, instead of the new
// text spilling over them; only then is the text narrowed, down to 55 %, or
// further when a kept text of the line leaves less room. A much shorter text
// takes them in as well, so that the line closes up. The invisible layer of a
// redrawn run is written word by word where each word is drawn: reading the
// copy back then gives each code at its place in the
// image, so a restoration covers exactly that code.

/** A text run as pdf.js reads it, in page space. */
export type Run = {
  str: string;
  transform: number[];
  width: number;
  hasEOL: boolean;
  dir?: string;
  /** Font style: 1 bold, 2 italic, 3 both. */
  style?: number;
};
/** A box to paint, in the space of its run's transform (1 unit = 1 em). */
export type Cover = {
  transform: Matrix;
  box: number;
  text: string;
  /** Horizontal factor applied to the text as measured. */
  scale: number;
  style: number;
  /** Width in em of the run as first drawn, before it took in others. */
  reach: number;
  /** Where the next text of the line starts, in em, never short of what the
   * cover must hide: its margin stops there. */
  edge: number;
};
/** Text layer entry, in page space; `width` in units of the transform. */
export type LayerText = {
  transform: Matrix;
  text: string;
  width: number;
  style?: number;
};
const isCode = /\[\[[A-Z]+_[0-9A-Z]+\]\]/;

const narrowest = 0.55;
// A wider gap, in em, is another column or a tab stop.
const columnGap = 1.5;
const near = (a: number, b: number, size: number) =>
  Math.abs(a - b) <= 0.01 * size;
/** The transform with 1 em across as well as up: the copy's invisible text
 * is stretched across, and other PDFs may scale text horizontally. */
function upright(t: number[]): [Matrix, number] {
  const across = Math.hypot(t[0], t[1]);
  const up = Math.hypot(t[2], t[3]) || across || 1;
  const k = up / (across || up);
  return [[t[0] * k, t[1] * k, t[2], t[3], t[4], t[5]], up];
}

/**
 * Covers and text layer of a page. `next(i)` is the new text of run i, or
 * undefined when it is kept; `measure` gives a text width in em in a font
 * style; `room`, the space in em from a run's start to the page edge, which no
 * text crosses; `clear(t, from)`, how far in em from that start the page stays
 * blank after `from`, `from` when unknown.
 */
export function layoutPage(
  runs: Run[],
  next: (i: number) => string | undefined,
  measure: (text: string, style: number) => number,
  room: (transform: Matrix) => number = () => Infinity,
  clear: (transform: Matrix, from: number) => number = (_, from) => from,
) {
  const covers: Cover[] = [];
  const texts: LayerText[] = [];
  const taken = new Set<number>();
  // Start in em of the first text after `from` on the line of run i that
  // stays on the page.
  const neighbour = (i: number, t: Matrix, size: number, from: number) => {
    let found = Infinity;
    runs.forEach((r, k) => {
      if (k === i || taken.has(k) || !(next(k) ?? r.str).trim()) return;
      const start = (r.transform[4] - t[4]) / size;
      if (
        start > from - 0.1 &&
        start < found &&
        Math.abs(r.transform[5] - t[5]) < 0.5 * size
      )
        found = start;
    });
    return Math.max(from, found);
  };
  runs.forEach((run, i) => {
    if (taken.has(i)) return;
    let text = next(i);
    if (text === undefined) {
      const t = run.transform;
      const across = Math.hypot(t[0], t[1]) || 1;
      texts.push({
        transform: t as Matrix,
        text: run.str,
        width: run.width / across,
        style: run.style,
      });
      return;
    }
    const style = run.style ?? 0;
    const width = (s: string) => measure(s, style);
    const [t, size] = upright(run.transform);
    if (run.dir === "ttb")
      fail(
        "Une valeur protégée est écrite verticalement dans le PDF : ce cas n’est pas encore pris en charge.",
      );
    let reach = run.width / size;
    const first = reach;
    const flat = t[1] === 0 && t[2] === 0 && t[0] > 0;
    // Too long, the text takes in the next runs rather than cover them; much
    // shorter, it takes them in too, to close the gap it would leave.
    const long = () => width(text!) > Math.max(reach, clear(t, reach));
    const short = () => reach - width(text!) > 1;
    for (
      let j = i + 1, last = run;
      flat && !last.hasEOL && (long() || short());
      j++
    ) {
      const r = runs[j];
      if (!r) break;
      // Only to close a gap: never redraw another font style for that.
      if (!long() && (r.style ?? 0) !== style) break;
      const [u] = upright(r.transform);
      if (
        u[1] !== 0 ||
        u[2] !== 0 ||
        !near(u[0], t[0], size) ||
        !near(u[3], t[3], size) ||
        !near(u[5], t[5], size)
      )
        break;
      const start = (u[4] - t[4]) / size;
      // Stop at another column. Some PDFs give the gap before it as a run of
      // its own: one space as wide as the gap.
      if (start < reach - 0.5 || start - reach > columnGap) break;
      if (!r.str.trim() && r.width / size > columnGap) break;
      if (r.dir === "ttb") break;
      reach = start + r.width / size;
      text += next(j) ?? r.str;
      taken.add(j);
      last = r;
    }
    // Text as narrow as the run it replaces, when that run is in a narrow
    // font. A code of a copy was narrowed to fit: its value is not.
    const before = width(run.str);
    const drawn =
      run.str.trim() && before > 0 && !isCode.test(run.str)
        ? run.width / size / before
        : 1;
    const natural = width(text);
    const edge = flat ? neighbour(i, t, size, reach) : Infinity;
    let box = Math.max(reach, Math.min(natural, clear(t, reach)));
    // Rather a tighter code than one written over an amount.
    if (natural * narrowest > box)
      box = Math.max(box, Math.min(natural * narrowest, room(t), edge));
    const scale = Math.min(1, Math.max(narrowest, drawn), box / natural || 1);
    covers.push({ transform: t, box, text, scale, style, reach: first, edge });
    for (const word of text.matchAll(/\S+\s*/g)) {
      const offset = width(text.slice(0, word.index)) * scale;
      texts.push({
        transform: [
          t[0],
          t[1],
          t[2],
          t[3],
          t[4] + offset * t[0],
          t[5] + offset * t[1],
        ],
        text: word[0],
        width: width(word[0]) * scale,
        style,
      });
    }
  });
  return { covers, texts };
}

// ---------------------------------------------------------------------------
// The invisible text layer uses Courier with WinAnsi encoding, which covers
// French. Other characters become "?" in the layer only. Courier glyphs are
// all 0.6 em wide, so each run can be fitted exactly into the width of the
// run it replaces: a code longer than its value then never spills past its
// neighbours or the page edge, where readers drop or split it.
const special: Record<string, number> = {
  "€": 0x80,
  "‚": 0x82,
  ƒ: 0x83,
  "„": 0x84,
  "…": 0x85,
  "†": 0x86,
  "‡": 0x87,
  ˆ: 0x88,
  "‰": 0x89,
  Š: 0x8a,
  "‹": 0x8b,
  Œ: 0x8c,
  Ž: 0x8e,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "˜": 0x98,
  "™": 0x99,
  š: 0x9a,
  "›": 0x9b,
  œ: 0x9c,
  ž: 0x9e,
  Ÿ: 0x9f,
};
export function winAnsi(text: string) {
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff))
      out.push(code);
    else if (special[ch]) out.push(special[ch]);
    else if (code < 0x20) out.push(0x20);
    else out.push(0x3f);
  }
  return out;
}
const hex = (bytes: number[]) =>
  "<" + bytes.map((b) => b.toString(16).padStart(2, "0")).join("") + ">";
const num = (n: number) => {
  if (!Number.isFinite(n)) return fail("PDF illisible ou endommagé.");
  const s = n.toFixed(4).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};

export type Matrix = [number, number, number, number, number, number];
export type OutPage = {
  /** Page size in points. */
  width: number;
  height: number;
  /** JPEG of the whole page. */
  jpeg: Uint8Array;
  pixels: [number, number];
  /** Text runs of the invisible layer, in page space (y up). */
  /** `width`: width of the original run in text space units, 0 if unknown;
   * `style`: 1 bold, 2 italic, 3 both, kept for a restoration. */
  texts: { matrix: Matrix; text: string; width: number; style?: number }[];
};
const courier = [
  "Courier",
  "Courier-Bold",
  "Courier-Oblique",
  "Courier-BoldOblique",
];

/** A minimal PDF 1.7: pages, images, the standard Courier fonts, nothing else. */
export function writePdf(pages: OutPage[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const enc = new TextEncoder();
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(id + " 0 obj\n" + body);
    if (stream) {
      push("\nstream\n");
      push(stream);
      push("\nendstream");
    }
    push("\nendobj\n");
  };
  push("%PDF-1.7\n");
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const first = 3 + courier.length;
  const kids = pages.map((_, i) => first + 3 * i + " 0 R").join(" ");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  courier.forEach((name, i) =>
    object(
      3 + i,
      `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`,
    ),
  );
  const fonts = courier.map((_, i) => `/F${i + 1} ${3 + i} 0 R`).join(" ");
  pages.forEach((page, i) => {
    const id = first + 3 * i;
    const w = num(page.width),
      h = num(page.height);
    const lines = [`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`, "BT 3 Tr /F1 1 Tf"];
    let style = 0;
    for (const t of page.texts) {
      const bytes = winAnsi(t.text);
      if (!bytes.length) continue;
      const next = (t.style ?? 0) & 3;
      if (next !== style) lines.push(`/F${next + 1} 1 Tf`);
      style = next;
      const [a, b, c, d, e, f] = t.matrix;
      const fit = t.width > 0 ? t.width / (0.6 * bytes.length) : 1;
      lines.push(
        [a * fit, b * fit, c, d, e, f].map(num).join(" ") +
          " Tm " +
          hex(bytes) +
          " Tj",
      );
    }
    lines.push("ET");
    const content = zlibSync(enc.encode(lines.join("\n")));
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << ${fonts} >> /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`,
    );
    object(
      id + 1,
      `<< /Length ${content.length} /Filter /FlateDecode >>`,
      content,
    );
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${page.pixels[0]} /Height ${page.pixels[1]} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>`,
      page.jpeg,
    );
  });
  const size = first + 3 * pages.length;
  const xref = length;
  push(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let id = 1; id < size; id++)
    push(String(offsets[id]).padStart(10, "0") + " 00000 n \n");
  push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

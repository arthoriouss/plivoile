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
 * value split across runs is written in the run where it starts; the runs it
 * crossed lose their share.
 */
export function remap(pieces: Piece[], spans: Span[]) {
  const texts = new Map<number, string>();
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
      if (piece.item === undefined)
        fail(
          "Une valeur protégée est coupée par un saut de ligne dans le PDF : sélectionnez-la sans.",
        );
      if (pos <= span.start)
        text +=
          piece.text.slice(pos - begin, span.start - begin) + span.entry.token;
      pos = Math.min(end, span.end);
      if (pos === span.end) i++;
    }
    result += text;
    if (piece.item !== undefined && text !== piece.text)
      texts.set(piece.item, text);
  }
  return { texts, text: result };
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
  /** `width`: width of the original run in text space units, 0 if unknown. */
  texts: { matrix: Matrix; text: string; width: number }[];
};

/** A minimal PDF 1.7: pages, images, one standard font, nothing else. */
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
  const first = 4;
  const kids = pages.map((_, i) => first + 3 * i + " 0 R").join(" ");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  object(
    3,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
  );
  pages.forEach((page, i) => {
    const id = first + 3 * i;
    const w = num(page.width),
      h = num(page.height);
    const lines = [`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`, "BT 3 Tr /F1 1 Tf"];
    for (const t of page.texts) {
      const bytes = winAnsi(t.text);
      if (!bytes.length) continue;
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
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 3 0 R >> /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`,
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

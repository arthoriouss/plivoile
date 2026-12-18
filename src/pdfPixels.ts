// Original pixels of the values covered in an image copy of a PDF. When a
// page read by text recognition becomes an image, each protected value is
// hidden under a band showing its code. The pixels under that band are kept
// with the project, sealed on this computer, so that a restitution of that
// very copy can put them back. They are put back only where the copy is
// still exactly as it was written: same page, same size, same code at the
// same place. Never by resemblance.

/** A point on a page, in points, y up. */
export type Point = [number, number];
/** Where a code is written in the invisible text layer: the start and end
 * of its baseline. */
export type Anchor = { token: string; from: Point; to: Point };
export type Crop = {
  /** Page index, from 0. */
  page: number;
  /** Page size in points. */
  size: [number, number];
  /** Pixels per point of the copy's page image. */
  scale: number;
  /** The band, in points, y up: left, bottom, right, top. */
  rect: [number, number, number, number];
  /** The codes written in the band; all must be found again. */
  anchors: Anchor[];
  /** Every code of the page: the page must hold those and no other, which
   * tells this copy from another document with a code at the same place. */
  codes: Anchor[];
  /** The band as it was before it was covered. */
  png: Uint8Array<ArrayBuffer>;
};

// Points of difference allowed: the text layer is written with four
// decimals, and pdf.js reads its matrices back in single precision.
export const tolerance = 0.5;
const code = /\[\[[A-Z]+_[0-9A-Z]+\]\]/g;
// PLIVPIX1 repeated the codes of the page with each crop, which outgrew the
// project's file limit on a long report; PLIVPIX2 writes them once a page.
// Both are read.
const header = new TextEncoder().encode("PLIVPIX2");
const header1 = new TextEncoder().encode("PLIVPIX1");
const maxCrops = 50_000;

/**
 * The codes of a run of the invisible text layer, where they are written.
 * The layer is in Courier at 1 point, each character 0.6 em wide along the
 * run's matrix, which already holds how far the run is stretched: the
 * matrix and string written are read back as such from the page's operators.
 */
export function anchorsOf(matrix: number[], text: string): Anchor[] {
  const at = (k: number): Point => [
    matrix[4] + matrix[0] * 0.6 * k,
    matrix[5] + matrix[1] * 0.6 * k,
  ];
  const out: Anchor[] = [];
  for (const m of text.matchAll(code)) {
    // Characters, not UTF-16 units: the layer writes one byte each.
    const k = [...text.slice(0, m.index)].length;
    out.push({ token: m[0], from: at(k), to: at(k + m[0].length) });
  }
  return out;
}

/**
 * The codes of a run as `writePdf` writes it: stretched so that it spans
 * `width` units of its matrix, or not at all when `width` is 0.
 */
export function layerAnchors(
  matrix: number[],
  text: string,
  width: number,
): Anchor[] {
  const chars = [...text].length;
  if (!chars) return [];
  const fit = width > 0 ? width / (0.6 * chars) : 1;
  return anchorsOf(
    [
      matrix[0] * fit,
      matrix[1] * fit,
      matrix[2],
      matrix[3],
      matrix[4],
      matrix[5],
    ],
    text,
  );
}

const close = (a: number, b: number) => Math.abs(a - b) <= tolerance;
const same = (a: Point, b: Point) => close(a[0], b[0]) && close(a[1], b[1]);
/** The same code at the same place, with the tolerance. */
export const sameAnchor = (a: Anchor, b: Anchor) =>
  a.token === b.token && same(a.from, b.from) && same(a.to, b.to);

/** Whether a point lies in a crop's band, with the tolerance. */
export function inside(rect: Crop["rect"], p: Point) {
  return (
    p[0] >= rect[0] - tolerance &&
    p[0] <= rect[2] + tolerance &&
    p[1] >= rect[1] - tolerance &&
    p[1] <= rect[3] + tolerance
  );
}

/**
 * The crops that may be put back: page index and size identical, the codes
 * of the page all where they were written and no other, and so every code
 * of the band. `pages` gives, per page of the PDF being restored, its size
 * and the codes of its text layer.
 */
export function matching(
  crops: Crop[],
  pages: { size: [number, number]; anchors: Anchor[] }[],
) {
  return crops.filter((c) => {
    const p = pages[c.page];
    return (
      !!p &&
      c.anchors.length > 0 &&
      close(p.size[0], c.size[0]) &&
      close(p.size[1], c.size[1]) &&
      c.codes.length === p.anchors.length &&
      c.codes.every((a) => p.anchors.some((b) => sameAnchor(a, b))) &&
      c.anchors.every((a) => c.codes.some((b) => sameAnchor(a, b)))
    );
  });
}

/** The crops of a copy, in one file to keep with the project. */
export function packCrops(crops: Crop[]): Uint8Array<ArrayBuffer> {
  const lists: Anchor[][] = [];
  const index = new Map<string, number>();
  const meta = crops.map(({ png, codes, ...c }) => {
    const key = JSON.stringify(codes);
    let n = index.get(key);
    if (n === undefined) {
      n = lists.push(codes) - 1;
      index.set(key, n);
    }
    return { ...c, codes: n, length: png.length };
  });
  const json = new TextEncoder().encode(
    JSON.stringify({ codes: lists, crops: meta }),
  );
  const out = new Uint8Array(
    header.length +
      4 +
      json.length +
      crops.reduce((n, c) => n + c.png.length, 0),
  );
  out.set(header);
  new DataView(out.buffer).setUint32(header.length, json.length);
  out.set(json, header.length + 4);
  let at = header.length + 4 + json.length;
  for (const c of crops) {
    out.set(c.png, at);
    at += c.png.length;
  }
  return out;
}

const whole = new RegExp("^" + code.source + "$");
const copyOf = (a: Anchor): Anchor => ({
  token: a.token,
  from: [a.from[0], a.from[1]],
  to: [a.to[0], a.to[1]],
});
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Reads a file of `packCrops`; anything unexpected is refused whole. */
export function unpackCrops(data: Uint8Array): Crop[] {
  const bad = () => {
    throw Error("Images d’origine illisibles.");
  };
  const v2 = header.every((b, i) => data[i] === b);
  if (
    data.length < header.length + 4 ||
    (!v2 && !header1.every((b, i) => data[i] === b))
  )
    return bad();
  const length = new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength,
  ).getUint32(header.length);
  let at = header.length + 4 + length;
  if (at > data.length) return bad();
  let meta: unknown;
  try {
    meta = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        data.subarray(header.length + 4, at),
      ),
    );
  } catch {
    return bad();
  }
  // Version 2: the codes of each page once, and crops pointing to them.
  let lists: unknown[] | undefined;
  if (v2) {
    const m = meta as { codes?: unknown; crops?: unknown } | null;
    if (!m || !Array.isArray(m.codes) || !Array.isArray(m.crops)) return bad();
    if (m.codes.length > maxCrops) return bad();
    lists = m.codes;
    meta = m.crops;
  }
  if (!Array.isArray(meta) || meta.length > maxCrops) return bad();
  const finite = (n: unknown): n is number =>
    typeof n === "number" && Number.isFinite(n);
  const point = (p: unknown) =>
    Array.isArray(p) && p.length === 2 && p.every(finite);
  const crops: Crop[] = [];
  for (const m of meta as Record<string, unknown>[]) {
    const anchors = m?.anchors as Anchor[] | undefined;
    const codes = (
      lists
        ? Number.isInteger(m?.codes)
          ? lists[m.codes as number]
          : undefined
        : m?.codes
    ) as Anchor[] | undefined;
    const valid = (list: Anchor[] | undefined): list is Anchor[] =>
      Array.isArray(list) &&
      list.length > 0 &&
      list.length <= maxCrops &&
      list.every(
        (a) =>
          typeof a?.token === "string" &&
          whole.test(a.token) &&
          point(a.from) &&
          point(a.to),
      );
    const rect = m?.rect as number[];
    const size = m?.size as number[];
    const n = m?.length;
    if (
      !m ||
      !Number.isInteger(m.page) ||
      (m.page as number) < 0 ||
      !Array.isArray(size) ||
      size.length !== 2 ||
      !size.every(finite) ||
      !finite(m.scale) ||
      m.scale <= 0 ||
      !Array.isArray(rect) ||
      rect.length !== 4 ||
      !rect.every(finite) ||
      rect[0] > rect[2] ||
      rect[1] > rect[3] ||
      !valid(anchors) ||
      !valid(codes) ||
      !Number.isInteger(n) ||
      (n as number) < png.length ||
      at + (n as number) > data.length
    )
      return bad();
    const image = data.slice(at, at + (n as number));
    if (!png.every((b, i) => image[i] === b)) return bad();
    at += n as number;
    crops.push({
      page: m.page as number,
      size: [size[0], size[1]],
      scale: m.scale,
      rect: [rect[0], rect[1], rect[2], rect[3]],
      anchors: anchors.map(copyOf),
      codes: codes.map(copyOf),
      png: image,
    });
  }
  if (at !== data.length) return bad();
  return crops;
}

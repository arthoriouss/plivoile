// Pages of a PDF as the reader sees them, with where each run of its text
// lies, to draw the marks of the review over the page itself.

/** A run of the page text: its offsets in the document text, and where it
 * lies on the page, as fractions of the page width and height. */
export type Box = {
  start: number;
  end: number;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type PreviewPage = { width: number; height: number; boxes: Box[] };
export type Preview = {
  pages: PreviewPage[];
  /** Draws page `n` (from 0) at `scale` pixels per point. */
  draw: (n: number, canvas: HTMLCanvasElement, scale: number) => Promise<void>;
  /** Frees the document, for a preview opened on its own. */
  close?: () => void;
};
export type Rect = {
  x: number;
  y: number;
  w: number;
  h: number;
  start: number;
  end: number;
};

/** Where a run lies, from its transform once the viewport is applied: the
 * text grows from its baseline, a font size high. */
export function boxOf(
  m: number[],
  width: number,
  page: { width: number; height: number },
  start: number,
  length: number,
): Box | undefined {
  const size = Math.hypot(m[2], m[3]);
  if (!length || !size || !page.width || !page.height) return;
  const x = m[4],
    y = m[5] - size * 0.85;
  return {
    start,
    end: start + length,
    x: x / page.width,
    y: y / page.height,
    w: Math.max(width, size * 0.3) / page.width,
    h: (size * 1.1) / page.height,
  };
}

/**
 * The parts of the page a passage of the text covers. Within a run, the
 * width is shared by characters: close enough to show a value, not a claim
 * of where each glyph is drawn.
 */
export function rectsOf(boxes: Box[], start: number, end: number): Rect[] {
  const out: Rect[] = [];
  for (const b of boxes) {
    if (b.end <= start || b.start >= end) continue;
    const length = b.end - b.start;
    const from = Math.max(start, b.start) - b.start;
    const to = Math.min(end, b.end) - b.start;
    out.push({
      x: b.x + (b.w * from) / length,
      y: b.y,
      w: (b.w * (to - from)) / length,
      h: b.h,
      start,
      end,
    });
  }
  return out;
}

/** The page holding the start of a passage, or -1. */
export function pageOf(pages: PreviewPage[], start: number, end: number) {
  return pages.findIndex((p) =>
    p.boxes.some((b) => b.start < end && b.end > start),
  );
}

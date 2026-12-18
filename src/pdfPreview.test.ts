import { describe, expect, it } from "vitest";
import { boxOf, glyphEnds, pageOf, rectsOf, type Box } from "./pdfPreview";

const page = { width: 600, height: 800 };

describe("boxOf", () => {
  it("places a run from its baseline, as fractions of the page", () => {
    const box = boxOf([12, 0, 0, 12, 60, 400], 120, page, 5, 10)!;
    expect(box.start).toBe(5);
    expect(box.end).toBe(15);
    expect(box.x).toBeCloseTo(0.1);
    expect(box.w).toBeCloseTo(0.2);
    // Above the baseline, about a font size high.
    expect(box.y).toBeLessThan(400 / 800);
    expect(box.y + box.h).toBeGreaterThan(400 / 800);
  });
  it("skips an empty or sizeless run", () => {
    expect(boxOf([12, 0, 0, 12, 0, 0], 10, page, 0, 0)).toBeUndefined();
    expect(boxOf([0, 0, 0, 0, 0, 0], 10, page, 0, 4)).toBeUndefined();
    expect(
      boxOf([12, 0, 0, 12, 0, 0], 10, { width: 0, height: 0 }, 0, 4),
    ).toBeUndefined();
  });
});

describe("rectsOf", () => {
  const boxes: Box[] = [
    { start: 0, end: 10, x: 0.1, y: 0.1, w: 0.5, h: 0.02 },
    { start: 11, end: 21, x: 0.1, y: 0.2, w: 0.5, h: 0.02 },
  ];
  it("shares the width of a run between its characters", () => {
    const [r] = rectsOf(boxes, 2, 4);
    expect(r.x).toBeCloseTo(0.2);
    expect(r.w).toBeCloseTo(0.1);
    expect(r.y).toBe(0.1);
  });
  it("splits a passage over two runs, keeping its offsets", () => {
    const rects = rectsOf(boxes, 8, 13);
    expect(rects).toHaveLength(2);
    expect(rects.every((r) => r.start === 8 && r.end === 13)).toBe(true);
    expect(rects[1].x).toBeCloseTo(0.1);
  });
  it("gives a wide capital more room than a narrow letter", () => {
    const text = "il MW";
    const box = boxOf(
      [10, 0, 0, 10, 0, 50],
      100,
      { width: 100, height: 100 },
      0,
      text.length,
      text,
    )!;
    const [narrow] = rectsOf([box], 0, 2);
    const [wide] = rectsOf([box], 3, 5);
    expect(wide.w).toBeGreaterThan(narrow.w * 3);
    expect(wide.x + wide.w).toBeCloseTo(box.x + box.w);
  });
  it("ignores widths that do not match the run", () => {
    expect(glyphEnds("")).toBeUndefined();
    const box = boxOf(
      [10, 0, 0, 10, 0, 50],
      100,
      { width: 100, height: 100 },
      0,
      4,
      "abc",
    )!;
    expect(box.ends).toBeUndefined();
    expect(rectsOf([box], 1, 2)[0].w).toBeCloseTo(0.25);
  });
  it("finds nothing outside the runs", () => {
    expect(rectsOf(boxes, 10, 11)).toEqual([]);
    expect(rectsOf(boxes, 30, 40)).toEqual([]);
  });
});

describe("pageOf", () => {
  const pages = [
    { width: 1, height: 1, boxes: [] },
    {
      width: 1,
      height: 1,
      boxes: [{ start: 0, end: 10, x: 0, y: 0, w: 1, h: 1 }],
    },
    {
      width: 1,
      height: 1,
      boxes: [{ start: 11, end: 20, x: 0, y: 0, w: 1, h: 1 }],
    },
  ];
  it("finds the page holding a passage", () => {
    expect(pageOf(pages, 12, 14)).toBe(2);
    expect(pageOf(pages, 0, 3)).toBe(1);
  });
  it("returns -1 for a passage on no page", () => {
    expect(pageOf(pages, 40, 44)).toBe(-1);
  });
});

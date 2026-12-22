import { describe, expect, it } from "vitest";
import { selectedMasks, validateMasks, type Mask } from "./pdfReview";

const pageWidth = 612;
const pageHeight = 792;
const edgeMask: Mask = {
  page: 1,
  x0: 0,
  top: 0,
  x1: pageWidth,
  bottom: pageHeight,
};
const mask: Mask = { page: 1, x0: 2, top: 3, x1: 10, bottom: 15 };

describe("synthetic PDF mask acceptance", () => {
  it("accepts masks touching page edges", () => {
    expect(() =>
      validateMasks([edgeMask], pageWidth, pageHeight),
    ).not.toThrow();
  });

  it("returns independent copies of explicitly selected masks", () => {
    const masks = [mask, { ...mask, x0: 4 }];
    const selected = selectedMasks(masks, [0, 1], 20, 20);
    expect(selected).toEqual(masks);
    expect(selected[0]).not.toBe(masks[0]);
    selected[0].x0 = 5;
    expect(masks[0].x0).toBe(2);
  });

  it.each([
    ["zero width", { ...mask, x1: mask.x0 }],
    ["zero height", { ...mask, bottom: mask.top }],
    ["negative coordinate", { ...mask, x0: -1 }],
    ["out of bounds", { ...mask, bottom: pageHeight + 1 }],
    ["unsupported page", { ...mask, page: 2 }],
    ["non-finite coordinate", { ...mask, top: Number.NaN }],
  ])("refuses a %s mask", (_label, invalidMask) => {
    expect(() => validateMasks([invalidMask], pageWidth, pageHeight)).toThrow();
  });

  it("refuses invalid page dimensions and duplicate or stale selections", () => {
    expect(() => validateMasks([mask], 0, pageHeight)).toThrow();
    expect(() => selectedMasks([mask], [0, 0], 20, 20)).toThrow();
    expect(() => selectedMasks([mask], [1], 20, 20)).toThrow();
  });
});

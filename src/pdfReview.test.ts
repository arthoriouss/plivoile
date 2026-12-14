import { describe, expect, it } from "vitest";
import { selectedMasks, validateMasks } from "./pdfReview";

const mask = { page: 1, x0: 2, top: 3, x1: 10, bottom: 15 };

describe("synthetic PDF review", () => {
  it("preserves explicit selection without changing input", () => {
    const masks = [mask, { ...mask, x0: 4 }];
    expect(selectedMasks(masks, [1], 20, 20)).toEqual([masks[1]]);
    expect(selectedMasks(masks, [], 20, 20)).toEqual([]);
  });

  it("rejects stale indices and out-of-bounds masks", () => {
    expect(() => selectedMasks([mask], [0, 0], 20, 20)).toThrow();
    expect(() => selectedMasks([mask], [1], 20, 20)).toThrow();
    expect(() => validateMasks([{ ...mask, x1: 21 }], 20, 20)).toThrow();
    expect(() =>
      validateMasks([{ ...mask, top: NaN }], 20, 20),
    ).toThrow();
    expect(() => validateMasks([{ ...mask, page: 2 }], 20, 20)).toThrow();
  });
});

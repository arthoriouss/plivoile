import { describe, expect, it } from "vitest";
import { previewWordSelection } from "./wordReviewPilot";

const text = "🧾 Brume / Brume";
const hits = [
  { start: 3, end: 8, kind: "PER", sources: ["fr-rules"] },
  { start: 11, end: 16, kind: "PER", sources: ["fr-rules"] },
  { start: 3, end: 6, kind: "PER", sources: ["gliner-multi-v21"] },
];

describe("Word pilot preview", () => {
  it("uses explicit UTF-16 spans and stable labels", () => {
    expect(previewWordSelection(text, hits, [0, 1])).toBe(
      "🧾 [Valeur 1] / [Valeur 1]",
    );
    expect(previewWordSelection(text, hits, [])).toBe(text);
  });

  it("refuses ambiguous selections", () => {
    expect(() => previewWordSelection(text, hits, [0, 2])).toThrow();
    expect(() => previewWordSelection(text, hits, [0, 0])).toThrow();
    expect(() => previewWordSelection(text, hits, [3])).toThrow();
  });
});

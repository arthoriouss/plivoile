import { describe, expect, it } from "vitest";
import { reviewCandidates } from "./nlpReview";

const hit = {
  start: 2,
  end: 5,
  kind: "PER",
  detector: "fr-rules",
  confidence: null,
};
const response = (detections: unknown[]) => ({
  protocol_version: 1,
  offset_encoding: "utf16",
  detections,
});

describe("NLP review candidates", () => {
  it("preserves evidence and overlapping spans", () => {
    const result = reviewCandidates(
      "🧾ABC",
      response([
        hit,
        { ...hit, detector: "gliner-multi-v21", confidence: 0.8 },
        { ...hit, end: 4, kind: "ORG" },
      ]),
    );
    expect(result).toHaveLength(2);
    expect(result[0].sources).toEqual(["fr-rules", "gliner-multi-v21"]);
  });

  it("rejects split Unicode boundaries and invalid scores", () => {
    expect(() =>
      reviewCandidates("🧾ABC", response([{ ...hit, start: 1 }])),
    ).toThrow();
    expect(() =>
      reviewCandidates("🧾ABC", response([{ ...hit, confidence: 2 }])),
    ).toThrow();
  });
});

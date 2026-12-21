import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { detect } from "../engine";
import { mergeCandidates } from "../hybrid";
import { reviewCandidates } from "../nlpReview";
import { cases, measure, print } from "./measure";

// Each latency group uses nearest ranks, excluding the two warm-up requests.
function timings(values: number[]) {
  if (!values.length || values.some((v) => !Number.isFinite(v) || v < 0))
    throw Error("Invalid latency sample");
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return {
    requests: values.length,
    meanMs: values.reduce((a, b) => a + b, 0) / values.length,
    medianMs:
      sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2,
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
}

it("reports median and nearest-rank p95 without mutating sample order", () => {
  const data = Array.from({ length: 20 }, (_, i) => 20 - i);
  expect(timings(data)).toEqual({
    requests: 20,
    meanMs: 10.5,
    medianMs: 10.5,
    p95Ms: 19,
  });
  expect(data[0]).toBe(20);
  expect(timings([3, 5, 1]).medianMs).toBe(3);
  for (const values of [[], [-1], [NaN], [Infinity]])
    expect(() => timings(values)).toThrow();
});
const path = process.env.PLIVOILE_BENCH_OUTPUT;
type Batch = { coldMs: number; warmUs: number; peakBytes: number };
type Run = {
  corpusHash: string;
  batches: Batch[];
  replies: { response: unknown; us: number }[];
};

it.skipIf(!path)(
  "compares installed worker and rules on identical holdouts",
  () => {
    const { batches, replies, corpusHash }: Run = JSON.parse(
      readFileSync(path!, "utf8"),
    );
    const hash = createHash("sha256")
      .update(readFileSync(new URL("./corpus.json", import.meta.url)))
      .digest("hex");
    expect(corpusHash).toBe(hash);
    const holdout = cases.filter((c) => c.split === "holdout");
    expect(replies.length).toBe(holdout.length);
    expect(batches.length).toBeGreaterThan(0);
    for (const batch of batches)
      expect(batch.peakBytes > 0 && batch.coldMs > 0 && batch.warmUs > 0).toBe(
        true,
      );
    const durations: Record<string, number[]> = { short: [], long: [] };
    let index = 0;
    const hybrid = measure(holdout, (c) => {
      const { response, us } = replies[index++];
      expect(Number.isFinite(us)).toBe(true);
      durations[c.suite === "long-context" ? "long" : "short"].push(us / 1000);
      return mergeCandidates(
        c.text,
        detect(c.text),
        reviewCandidates(c.text, response),
      );
    });
    const rules = measure(holdout);
    expect(hybrid.total.gold).toBe(rules.total.gold);
    print(rules, "RULES HOLDOUT");
    print(hybrid, "LIVE HYBRID HOLDOUT");
    console.table(batches);
    for (const [group, values] of Object.entries(durations)) {
      expect(values.length).toBeGreaterThan(0);
      console.log(group, timings(values));
    }
  },
);

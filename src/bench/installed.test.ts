import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { detect } from "../engine";
import { mergeCandidates } from "../hybrid";
import { reviewCandidates } from "../nlpReview";
import { cases, measure, print } from "./measure";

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
      console.log(group, {
        requests: values.length,
        meanMs: values.reduce((a, b) => a + b, 0) / values.length,
      });
    }
  },
);

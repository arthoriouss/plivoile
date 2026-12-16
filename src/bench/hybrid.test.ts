// Local only: measures the desktop pipeline (rules merged with the hybrid
// engine's candidates) from responses recorded by the staged engine.
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { detect } from "../engine";
import { mergeCandidates } from "../hybrid";
import { reviewCandidates } from "../nlpReview";
import { measure, print, rate, type Case } from "./measure";

const path = process.env.PLIVOILE_HYBRID ?? "";

it.skipIf(!path || !existsSync(path))("hybrid pipeline coverage", () => {
  const responses = JSON.parse(readFileSync(path, "utf8")) as Record<
    string,
    unknown
  >;
  const key = (c: Case) => c.corpus + "|" + c.suite + "|" + c.id;
  const report = measure(undefined, (c) => {
    const merged = mergeCandidates(
      c.text,
      detect(c.text),
      reviewCandidates(c.text, responses[key(c)]),
    );
    return { entries: merged.entries, hints: merged.hints };
  });
  print(report, "HYBRID");
  // Floors measured with the gliner-multi-v21 recording; the model's own
  // guesses without context are hints, not markers.
  expect(rate(report.total)).toBeGreaterThanOrEqual(0.91);
  expect(report.total.falsePositives).toBeLessThanOrEqual(16);
});

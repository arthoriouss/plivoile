import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mergeCandidates } from "../hybrid";
import { reviewCandidates } from "../nlpReview";
import { it, expect } from "vitest";
import { detect, locate, makeEntry, suggest, transform } from "../engine";
import { verifyCopy, word } from "../documents";
import { recheck } from "../recheck";
import { cases, measure, units, covers } from "./measure";

const holdout = cases.filter((c) => c.split === "holdout");
const stage = () => ({
  cases: 0,
  positive: 0,
  complete: 0,
  gold: 0,
  absent: 0,
  partial: 0,
  decisions: 0,
  falsePositives: 0,
});
type Counts = ReturnType<typeof stage>;
type Range = [number, number];

function score(t: Counts, ranges: Range[], gold: Range[], decisions: number) {
  t.cases++;
  t.decisions += decisions;
  t.gold += gold.length;
  const overlaps = ([a, b]: Range, [x, y]: Range) => a < y && b > x;
  t.falsePositives += ranges.filter(
    (r) => !gold.some((g) => overlaps(r, g)),
  ).length;
  if (!gold.length) return;
  t.positive++;
  const missed = gold.filter(([a, b]) => !covers(ranges, a, b));
  if (!missed.length) t.complete++;
  for (const g of missed) {
    if (ranges.some((r) => overlaps(r, g))) t.partial++;
    else t.absent++;
  }
}

it("does not credit a partially replaced annotation or a gap between spans", () => {
  const counts = stage();
  score(
    counts,
    [
      [0, 2],
      [3, 4],
      [5, 7],
      [7, 10],
    ],
    [
      [0, 4],
      [5, 10],
      [12, 16],
    ],
    0,
  );
  expect(counts).toMatchObject({ partial: 1, absent: 1, complete: 0, gold: 3 });
});

// Retain all rule decisions and accept every distinct suggestion. Do not feed
// annotations to the simulated reviewer, serializer or recheck.
async function compare(replies?: { response: unknown }[]) {
  const detections = holdout.map((c, i) => {
    const entries = detect(c.text);
    return replies
      ? mergeCandidates(
          c.text,
          entries,
          reviewCandidates(c.text, replies[i].response),
        )
      : { entries, hints: [] };
  });
  let index = 0;
  const report = measure(holdout, () => detections[index++]);
  const detection = stage(),
    review = stage();
  const formats = ["txt", "docx"] as const;
  const output = () => ({
    readback: stage(),
    refused: 0,
    blocked: 0,
    advisories: 0,
  });
  const results = { txt: output(), docx: output() };
  for (const [i, c] of holdout.entries()) {
    const map = units(c.text);
    const gold = c.expected.map(([a, b]): Range => [map[a], map[b]]);
    const { entries: rules, hints: advised } = detections[i];
    const hints = [...new Set([...advised, ...suggest(c.text, rules)])];
    const entries = [...rules, ...hints.map((v) => makeEntry(v))];
    const automatic = locate(c.text, rules);
    const spans = locate(c.text, entries);
    const ranges = spans.map(({ start, end }): Range => [start, end]);
    score(
      detection,
      automatic.map(({ start, end }) => [start, end]),
      gold,
      0,
    );
    score(review, ranges, gold, hints.length);
    const preview = transform(c.text, spans);
    for (const format of formats) {
      const r = results[format];
      const blob =
        format === "txt" ? new Blob([preview]) : word([[{ text: preview }]]);
      const copy = await verifyCopy(blob, format, preview, entries).catch(
        () => null,
      );
      if (!copy) {
        r.refused++;
        continue;
      }
      // The byte readback is identical to the preview, so original offsets
      // and actual replacement spans remain authoritative for repeated values.
      expect(copy.text === preview).toBe(true);
      const findings = recheck(
        copy,
        entries.map((e) => e.value),
      );
      if (findings.blocking.length) {
        r.blocked++;
        continue;
      }
      r.advisories += findings.review.length;
      score(r.readback, ranges, gold, hints.length);
    }
  }
  if (process.env.PLIVOILE_BENCH || replies) {
    for (const [kind, t] of Object.entries(report.byKind))
      if (t.covered < t.gold)
        console.log("MISSES", kind, t.gold - t.covered, t.suggested);
    console.log(
      replies ? "HYBRID STAGES" : "RULES STAGES",
      JSON.stringify({ detection, review, ...results }),
    );
  }
  expect(detection.absent + detection.partial).toBe(
    report.total.gold - report.total.covered,
  );
  expect(detection.complete).toBe(report.total.completeCases);
  expect(review.absent + review.partial).toBeLessThanOrEqual(
    detection.absent + detection.partial,
  );
  for (const { readback, refused, blocked } of Object.values(results)) {
    expect(readback.cases + refused + blocked).toBe(holdout.length);
    expect(readback.positive).toBeGreaterThan(0);
    // Refusing a case must never improve the complete-case count.
    expect(readback.complete).toBeLessThanOrEqual(review.complete);
    expect(readback.complete).toBeGreaterThanOrEqual(159);
    expect(readback.partial + readback.absent).toBeLessThanOrEqual(90);
  }
}
it(
  "accounts for the entire rules holdout through serialized copy checks",
  () => compare(),
  30000,
);

const path = process.env.PLIVOILE_BENCH_OUTPUT;
it.skipIf(!path)(
  "measures the installed hybrid through serialized copy checks",
  async () => {
    const run = JSON.parse(readFileSync(path!, "utf8"));
    const digest = createHash("sha256")
      .update(readFileSync(new URL("./corpus.json", import.meta.url)))
      .digest("hex");
    expect(
      run.corpusHash === digest &&
        Array.isArray(run.replies) &&
        run.replies.length === holdout.length,
    ).toBe(true);
    await compare(run.replies);
  },
  30000,
);

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detect, locate } from "../engine";
import { mergeCandidates, pieces } from "../hybrid";
import { reviewCandidates } from "../nlpReview";
import { longDocuments, unmark } from "./longDocuments";
import { covers, measure, print, type Analyze } from "./measure";

// Repeated headers weigh heavily in a long document, so also count each
// value once: it is complete only when every occurrence is covered.
function distinct(analyze: Analyze) {
  const byKind: Record<string, { values: number; complete: number }> = {};
  const missed: string[] = [];
  for (const c of longDocuments) {
    const spans = locate(c.text, analyze(c).entries).map(
      (s) => [s.start, s.end] as [number, number],
    );
    // These texts hold no character outside the basic plane.
    const seen = new Map<string, boolean>();
    for (const [start, end, kind] of c.expected) {
      const key = kind + "|" + c.text.slice(start, end);
      seen.set(key, (seen.get(key) ?? true) && covers(spans, start, end));
    }
    for (const [key, ok] of seen) {
      const tally = (byKind[key.split("|")[0]] ??= { values: 0, complete: 0 });
      tally.values++;
      if (ok) tally.complete++;
      else missed.push(c.id + "|" + key);
    }
  }
  return { byKind, missed };
}
const rules: Analyze = (c) => ({ entries: detect(c.text), hints: [] });

function report(title: string, analyze: Analyze) {
  const result = measure(longDocuments, analyze);
  const unique = distinct(analyze);
  if (process.env.PLIVOILE_BENCH === "1") {
    print(result, title);
    console.table(unique.byKind);
    // Synthetic values only; useful to classify errors, never to tune on.
    if (process.env.PLIVOILE_BENCH_VALUES === "1") {
      const wrong: Record<string, number> = {};
      for (const w of result.wrong)
        wrong[w.id + "|" + w.value] = (wrong[w.id + "|" + w.value] ?? 0) + 1;
      console.log("MISSED", JSON.stringify(unique.missed));
      console.log("WRONG", JSON.stringify(wrong));
    }
  }
  return result;
}

describe("long fictional documents", () => {
  it("keeps annotations aligned with the text", () => {
    expect(unmark("Vu par {{Alba Kerbrat|PER}}.")).toEqual({
      text: "Vu par Alba Kerbrat.",
      expected: [[7, 19, "PER"]],
    });
    expect(() => unmark("Vu par {{Alba Kerbrat.")).toThrow();
    for (const c of longDocuments) {
      expect(c.text).not.toMatch(/[{}|]{2}|[\uD800-\uDFFF]/);
      expect(c.text.length).toBeGreaterThan(50_000);
      for (const [start, end] of c.expected)
        expect(c.text.slice(start, end).trim()).toBe(c.text.slice(start, end));
    }
  });

  it("measures the rules", () => {
    const { total } = report("LONG RULES", rules);
    expect(total.gold).toBe(3119);
    // Regression floors measured once tables were read, not targets.
    expect(total.covered).toBeGreaterThanOrEqual(2439);
    expect(total.falsePositives).toBeLessThanOrEqual(1);
  }, 60_000);

  // Local only: responses of the installed engine, one per piece.
  const path = process.env.PLIVOILE_LONG_HYBRID ?? "";
  it.skipIf(!existsSync(path))(
    "measures the hybrid pipeline",
    () => {
      const replies = JSON.parse(readFileSync(path, "utf8")) as Record<
        string,
        unknown[]
      >;
      report("LONG HYBRID", (c) => {
        const cut = pieces(c.text);
        expect(replies[c.id]).toHaveLength(cut.length);
        return mergeCandidates(
          c.text,
          detect(c.text),
          cut.flatMap(([start, end], i) =>
            reviewCandidates(c.text.slice(start, end), replies[c.id][i]).map(
              (found) => ({
                ...found,
                start: found.start + start,
                end: found.end + start,
              }),
            ),
          ),
        );
      });
    },
    60_000,
  );
});

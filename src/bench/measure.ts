// Measures the detection rules against the synthetic benchmark corpora
// exported by the Python engine (engine: benchmark_export). Aggregates only:
// no text from the cases is reported.
import { detect, locate, suggest, type Entry } from "../engine";
import corpus from "./corpus.json";

export type Case = {
  corpus: string;
  suite: string;
  id: string;
  split: string;
  difficulty: string;
  domain: string;
  text: string;
  expected: [number, number, string][];
};
export type Tally = {
  positiveCases: number;
  completeCases: number;
  gold: number;
  covered: number;
  exact: number;
  typed: number;
  suggested: number;
  falsePositives: number;
};
export type Report = {
  cases: number;
  total: Tally;
  byKind: Record<string, Tally>;
  bySuite: Record<string, Tally>;
  bySplit: Record<string, Tally>;
  byCorpus: Record<string, Tally>;
  negativeCasesWithHits: number;
  negativeCases: number;
  missed: { id: string; kind: string }[];
  // Replaced values that overlap no expected one; synthetic text only.
  wrong: { id: string; suite: string; value: string }[];
};

export const cases = corpus as Case[];

// Python counts code points, JavaScript UTF-16 units.
export function units(text: string) {
  const map = [0];
  let at = 0;
  for (const ch of text) map.push((at += ch.length));
  return map;
}

const empty = (): Tally => ({
  positiveCases: 0,
  completeCases: 0,
  gold: 0,
  covered: 0,
  exact: 0,
  typed: 0,
  suggested: 0,
  falsePositives: 0,
});
export const covers = (
  spans: [number, number][],
  start: number,
  end: number,
) => {
  let cursor = start;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    if (b <= cursor) continue;
    if (a > cursor) return false;
    cursor = b;
    if (cursor >= end) return true;
  }
  return false;
};

// The rules alone, or the rules merged with another detector's candidates.
export type Analyze = (c: Case) => { entries: Entry[]; hints: string[] };
const rulesOnly: Analyze = (c) => ({ entries: detect(c.text), hints: [] });

export function measure(
  selected: Case[] = cases,
  analyze: Analyze = rulesOnly,
): Report {
  const report: Report = {
    cases: selected.length,
    total: empty(),
    byKind: {},
    bySuite: {},
    bySplit: {},
    byCorpus: {},
    negativeCasesWithHits: 0,
    negativeCases: 0,
    missed: [],
    wrong: [],
  };
  const tallies = (c: Case, kind?: string) => [
    report.total,
    ...(kind ? [(report.byKind[kind] ??= empty())] : []),
    (report.bySuite[c.suite] ??= empty()),
    (report.bySplit[c.split] ??= empty()),
    (report.byCorpus[c.corpus] ??= empty()),
  ];
  for (const c of selected) {
    const map = units(c.text);
    const { entries, hints: advised } = analyze(c);
    const replacements = locate(c.text, entries);
    const spans = replacements.map((s) => [s.start, s.end] as [number, number]);
    // Suggestions are shown to the reviewer, who confirms each one.
    const hints = [...advised, ...suggest(c.text, entries)].flatMap((value) =>
      locate(c.text, [{ value, token: "", kind: "HINT" }]).map(
        (s) => [s.start, s.end] as [number, number],
      ),
    );
    const gold = c.expected.map(
      ([a, b, kind]) => [map[a], map[b], kind] as const,
    );
    const missedBefore = report.missed.length;
    for (const [start, end, kind] of gold) {
      const exact = replacements.find(
        (s) => s.start === start && s.end === end,
      );
      const ok = covers(spans, start, end);
      const hinted = !ok && covers([...spans, ...hints], start, end);
      for (const t of tallies(c, kind)) {
        t.gold++;
        if (ok) t.covered++;
        if (exact) t.exact++;
        if (exact?.entry.kind === kind) t.typed++;
        if (hinted) t.suggested++;
      }
      if (!ok) report.missed.push({ id: c.id, kind });
    }
    if (gold.length) {
      for (const tally of tallies(c)) {
        tally.positiveCases++;
        if (report.missed.length === missedBefore) tally.completeCases++;
      }
    }
    const wrong = spans.filter(
      ([a, b]) => !gold.some(([s, e]) => a < e && b > s),
    );
    for (const [a, b] of wrong)
      report.wrong.push({
        id: c.id,
        suite: c.suite,
        value: c.text.slice(a, b),
      });
    for (const t of tallies(c)) t.falsePositives += wrong.length;
    if (!gold.length) {
      report.negativeCases++;
      if (spans.length) report.negativeCasesWithHits++;
    }
  }
  return report;
}

export const rate = (t: Tally) => (t.gold ? t.covered / t.gold : 1);

const percent = (n: number) => Math.round(n * 1000) / 10;

/** Aggregate tables for the console: counts only, never case text. */
export function print(report: Report, title: string) {
  const row = (t: Tally, byKind = false) => ({
    gold: t.gold,
    covered: t.covered,
    exact: t.exact,
    typed: t.typed,
    "couvert %": percent(rate(t)),
    "+suggéré %": percent((t.covered + t.suggested) / (t.gold || 1)),
    ...(!byKind && {
      "faux pos.": t.falsePositives,
      complete: t.completeCases,
      positive: t.positiveCases,
    }),
  });
  const table = (group: Record<string, Tally>) =>
    Object.fromEntries(
      Object.entries(group)
        .sort()
        .map(([k, t]) => [k, row(t, group === report.byKind)]),
    );
  console.log(title, report.cases, row(report.total));
  for (const group of [
    report.byKind,
    report.bySplit,
    report.bySuite,
    report.byCorpus,
  ])
    console.table(table(group));
  console.log(
    "negative cases with hits",
    report.negativeCasesWithHits,
    "/",
    report.negativeCases,
  );
}

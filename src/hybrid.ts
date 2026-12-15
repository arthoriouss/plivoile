import { invoke, isTauri } from "@tauri-apps/api/core";
import { makeEntry, type Entry } from "./engine";
import { reviewCandidates, type Candidate } from "./nlpReview";

// rules: the hybrid engine is not part of this build; pending: running;
// complete: its candidates are merged; partial: it failed, rules only;
// cancelled: the user stopped it, rules only.
export type Analysis =
  "rules" | "pending" | "complete" | "partial" | "cancelled";

// The local engine before any document: absent from this build, loading
// its model, ready, or unable to start.
export type Engine = "absent" | "warming" | "ready" | "failed";

// Only the desktop app can host the local engine.
export const hybridPossible = () => isTauri();

let expected: Promise<boolean> | undefined;
/** Whether this build ships a local engine; asked once per session. */
export function engineExpected() {
  expected ??= invoke<boolean>("local_engine_expected").then(
    (value) => value === true,
    // A build that cannot answer may still ship an engine: report a
    // partial analysis rather than quietly fall back to the rules.
    () => true,
  );
  return expected;
}

/** Start and load the local engine, so the first document does not wait. */
export async function warmEngine(): Promise<Engine> {
  if (!(await engineExpected())) return "absent";
  return invoke("warm_local_engine").then(
    () => "ready",
    () => "failed",
  );
}

/** Stop the running analysis; its worker is killed and must warm again. */
export async function cancelHybrid() {
  await invoke("cancel_local_analysis").catch(() => undefined);
}

export async function analyzeHybrid(text: string): Promise<Candidate[]> {
  const response = await invoke<unknown>("analyze_local", { text });
  return reviewCandidates(text, response);
}

// GLiNER places are mostly false positives on accounting documents (45 of
// 50 in the FP32 benchmark): offer them for confirmation instead.
const advisory = (c: Candidate) =>
  c.kind === "LOC" && c.sources.every((s) => s === "gliner-multi-v21");

function occurrences(text: string, value: string) {
  const found: [number, number][] = [];
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1))
    found.push([i, i + value.length]);
  return found;
}

// Two intervals that overlap without one containing the other cannot both be
// replaced; locate() would refuse the whole document.
const crossing = ([a, b]: [number, number], [c, d]: [number, number]) =>
  a < d && c < b && !(a <= c && d <= b) && !(c <= a && b <= d);

export type Merge = { entries: Entry[]; hints: string[]; dropped: number };

/** Add hybrid candidates to the rule entries of one document. */
export function mergeCandidates(
  text: string,
  entries: Entry[],
  candidates: Candidate[],
  mission: Entry[] = [],
  limit = 500,
): Merge {
  const result = [...entries];
  const values = new Set(entries.map((e) => e.value));
  const taken = entries.flatMap((e) => occurrences(text, e.value));
  const hints: string[] = [];
  let dropped = 0;
  // Agreement between detectors first, then the longest span.
  const ordered = [...candidates].sort(
    (x, y) =>
      y.sources.length - x.sources.length ||
      y.end - y.start - (x.end - x.start) ||
      x.start - y.start,
  );
  for (const candidate of ordered) {
    const value = text.slice(candidate.start, candidate.end);
    if (
      !value.trim() ||
      value !== value.trim() ||
      value.includes("\n") ||
      values.has(value)
    )
      continue;
    if (advisory(candidate)) {
      if (!hints.includes(value)) hints.push(value);
      continue;
    }
    const spans = occurrences(text, value);
    if (spans.some((s) => taken.some((t) => crossing(s, t)))) {
      dropped++;
      continue;
    }
    if (result.length >= limit) {
      dropped++;
      continue;
    }
    const known = mission.find((e) => e.value === value);
    result.push(known ?? makeEntry(value, candidate.kind));
    values.add(value);
    taken.push(...spans);
  }
  return {
    entries: result,
    hints: hints.filter((h) => !values.has(h)),
    dropped,
  };
}

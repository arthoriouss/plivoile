import type { Entry, Span } from "./engine";

// The marks of the review sheets: protected spans, values left visible and
// suggestions. Marks never overlap; when two would, the first by priority
// wins, not the first in the text: protected spans, then the suggestion on
// show, so that it can always be found in the document, then the values
// left visible, then the other suggestions.
export type Mark = {
  start: number;
  end: number;
  kind: "prot" | "risk" | "hint";
};
export type Hit = Mark & { entry?: Entry };

export function find(text: string, value: string) {
  const hits: number[] = [];
  if (!value) return hits;
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1))
    hits.push(i);
  return hits;
}

/** Whether a value can be seen somewhere outside the protected spans. */
export function outside(text: string, spans: Span[], value: string) {
  return find(text, value).some(
    (start) =>
      !spans.some((s) => s.start <= start && start + value.length <= s.end),
  );
}

export function marks(
  text: string,
  spans: Span[],
  visible: string[],
  hints: string[],
): Hit[] {
  const taken = new Uint8Array(text.length);
  const kept: Hit[] = [];
  const add = (hit: Hit) => {
    for (let i = hit.start; i < hit.end; i++) if (taken[i]) return;
    taken.fill(1, hit.start, hit.end);
    kept.push(hit);
  };
  for (const s of spans) add({ ...s, kind: "prot" });
  for (const [list, kind] of [
    [hints.slice(0, 1), "hint"],
    [visible, "risk"],
    [hints.slice(1), "hint"],
  ] as const)
    for (const value of list)
      for (const start of find(text, value))
        add({ start, end: start + value.length, kind });
  return kept.sort((a, b) => a.start - b.start);
}

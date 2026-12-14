import type { Candidate } from "./nlpReview";

export function previewWordSelection(
  text: string,
  hits: readonly Candidate[],
  selected: readonly number[],
): string {
  const fail = () => {
    throw Error("Sélection Word invalide.");
  };
  if (
    new Set(selected).size !== selected.length ||
    selected.some((i) => !Number.isInteger(i) || i < 0 || i >= hits.length)
  )
    return fail();
  const boundaries = new Set([0]);
  let cursor = 0;
  for (const char of text) {
    cursor += char.length;
    boundaries.add(cursor);
  }
  const spans = selected
    .map((i) => hits[i])
    .sort((a, b) => a.start - b.start || a.end - b.end);
  cursor = 0;
  let result = "";
  const labels = new Map<string, number>();
  for (const hit of spans) {
    if (
      !boundaries.has(hit.start) ||
      !boundaries.has(hit.end) ||
      hit.start < cursor ||
      hit.start >= hit.end
    )
      return fail();
    const value = text.slice(hit.start, hit.end);
    if (!labels.has(value)) labels.set(value, labels.size + 1);
    result +=
      text.slice(cursor, hit.start) + "[Valeur " + labels.get(value) + "]";
    cursor = hit.end;
  }
  return result + text.slice(cursor);
}

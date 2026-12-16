import { fold, kindName, type Span } from "./engine";

// Count only actual replacements. A longer protected span can cover a shorter
// entry. Never count characters in generated markers as visible content.
export function summarizePrivacy(
  source: string,
  spans: Span[],
  visible: string[],
) {
  const groups = new Map<string, Set<string>>();
  const fragments: string[] = [];
  let pos = 0;
  for (const { start, end, entry } of spans) {
    fragments.push(source.slice(pos, start));
    pos = end;
    const category = kindName(entry.kind);
    const group = groups.get(category) ?? new Set<string>();
    group.add(entry.token);
    groups.set(category, group);
  }
  fragments.push(source.slice(pos));
  const text = fragments.join("\0");
  const categories = [...groups].map(([label, values]) => ({
    label,
    count: values.size,
  }));
  const kept = new Set(
    visible.filter((value) => value && text.includes(value)).map(fold),
  );
  // These are cues for human review, never candidates for automatic masking.
  const amounts = text.match(
    /\b\d+(?:[ \u00a0\u202f.]\d{3}){0,6}(?:[.,]\d+)?\s*(?:€|euros?\b|EUR\b)/giu,
  );
  const dates = text.match(
    /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{1,2}(?:er)?\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)(?:\s+\d{4})?)\b/giu,
  );
  return {
    categories,
    distinct: categories.reduce((total, row) => total + row.count, 0),
    occurrences: spans.length,
    visible: kept.size,
    amounts: amounts?.length ?? 0,
    dates: dates?.length ?? 0,
  };
}

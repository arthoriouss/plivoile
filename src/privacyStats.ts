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
  const retained = visible.filter((value) => value && text.includes(value));
  const kept = new Set(retained.map(fold));
  // These are cues for human review, never candidates for automatic masking.
  const amounts = text.match(
    /\b\d+(?:[ \u00a0\u202f.]\d{3}){0,6}(?:[.,]\d+)?\s*(?:€|euros?\b|EUR\b)/giu,
  );
  const dates = text.match(
    /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{1,2}(?:er)?\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)(?:\s+\d{4})?)\b/giu,
  );
  return {
    cues: {
      visible: [...new Set(retained)],
      amounts: amounts ?? [],
      dates: dates ?? [],
    },
    categories,
    distinct: categories.reduce((total, row) => total + row.count, 0),
    occurrences: spans.length,
    visible: kept.size,
    amounts: amounts?.length ?? 0,
    dates: dates?.length ?? 0,
  };
}

/** Keep offsets in the serialized text. A stale hint must not select a code. */
export function cuePositions(text: string, values: string[]) {
  const plain = text.replace(/\[\[[A-Z]+_[0-9A-F]{12}\]\]/g, (code) =>
    "\0".repeat(code.length),
  );
  const positions: { start: number; end: number }[] = [];
  for (const value of new Set(values)) {
    if (!value) continue;
    for (
      let i = plain.indexOf(value);
      i >= 0;
      i = plain.indexOf(value, i + value.length)
    ) {
      const end = i + value.length;
      if (
        (/^\d/.test(value) && /\d/.test(plain[i - 1] ?? "")) ||
        (/\d$/.test(value) && /\d/.test(plain[end] ?? ""))
      )
        continue;
      positions.push({ start: i, end });
    }
  }
  return positions.sort((a, b) => a.start - b.start);
}

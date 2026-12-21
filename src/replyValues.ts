import type { History, Mission } from "./history";
import { readSource } from "./documents";

type Cue = {
  raw: string;
  key: string;
  kind: "Date" | "Montant";
  start: number;
};
const months =
  "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(
    " ",
  );
const datePattern =
  /\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})([./-])(\d{1,2})\5(\d{4})|(\d{1,2})(?:er)?\s+(\p{L}+)\s+(\d{4}))\b/giu;
const moneyPattern =
  /(?<![\d.,])((?:[+\-−][ \u00a0\u202f]*)?(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:,\d{1,2})?)[ \u00a0\u202f]*(?:€|euros?\b|EUR\b)/giu;

export function cues(text: string) {
  const result: Cue[] = [];
  for (const m of text.matchAll(datePattern)) {
    const d = Number(m[3] ?? m[4] ?? m[8]),
      month = m[9]
        ? months.indexOf(m[9].toLowerCase()) + 1
        : Number(m[2] ?? m[6]),
      year = Number(m[1] ?? m[7] ?? m[10]);
    if (
      !month ||
      year < 1000 ||
      (m[4] && d <= 12 && d !== month) ||
      (m[8] && d !== 1 && /^\d+er/i.test(m[0]))
    )
      continue;
    const date = new Date(Date.UTC(year, month - 1, d));
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== d) continue;
    result.push({
      raw: m[0],
      start: m.index,
      kind: "Date",
      key: "D" + date.toISOString().slice(0, 10),
    });
  }
  for (const m of text.matchAll(moneyPattern)) {
    const raw = m[0].trimStart(),
      start = m.index + m[0].length - raw.length;
    // Do not salvage the tail of malformed groups or an unsigned part of a negative.
    if (
      /[\d(−+-][ \u00a0\u202f]*$/.test(
        text.slice(Math.max(0, start - 16), start),
      )
    )
      continue;
    const [whole, fraction = ""] = m[1]
      .replace(/\s/g, "")
      .replace("−", "-")
      .split(",");
    const cents = whole + fraction.padEnd(2, "0");
    result.push({
      raw,
      start,
      kind: "Montant",
      key: "M" + cents.replace(/^\+/, "").replace(/^(-?)0+(?=\d)/, "$1"),
    });
  }
  return result.sort((a, b) => a.start - b.start);
}

export async function compareReply(
  reply: string,
  project: Mission,
  selected: Set<string>,
  store: Pick<History, "file">,
) {
  const found = cues(reply);
  const missing = new Set(found.map((c) => c.key));
  const files = new Map(
    project.events
      .filter((e) => e.action === "copie" && e.file)
      .map((e) => [e.file, e.format]),
  );
  let read = 0;
  for (const id of selected) {
    const format = files.get(id);
    if (!format) continue;
    try {
      const bytes = await store.file(project.id, id);
      const source = await readSource(new File([bytes], "copie." + format));
      try {
        if (!source.text.trim()) continue;
        for (const cue of cues(source.text)) missing.delete(cue.key);
        read++;
      } finally {
        source.office?.preview?.close?.();
      }
    } catch {
      /* Unavailable copies cannot establish a match. */
    }
  }
  return {
    read,
    total: selected.size,
    detected: found.length,
    unmatched: found.filter((c) => missing.has(c.key)),
  };
}

import type { History, Mission } from "./history";
import { readSource } from "./documents";

export type Cue = {
  raw: string;
  start: number;
  end: number;
  kind: "Date" | "Montant";
  // How many times the reply writes this same value.
  times: number;
  key: string;
};
// Amounts in cents. `step` is the precision of a rounded one ("1,5 M€").
type Amount = { cents: number; negative: boolean; step: number; plain: number };
type Found = Omit<Cue, "times"> & { amount?: Amount };
export type Known = {
  dates: Set<string>;
  amounts: Set<number>;
  negatives: Set<number>;
};

const months = [
  ["janvier", "janv"],
  ["fevrier", "fevr", "fev"],
  ["mars"],
  ["avril", "avr"],
  ["mai"],
  ["juin"],
  ["juillet", "juil"],
  ["aout"],
  ["septembre", "sept"],
  ["octobre", "oct"],
  ["novembre", "nov"],
  ["decembre", "dec"],
];
const periodPattern =
  /(?<![\p{L}\d_./-])(\d{1,2}(?:er)?\s+\p{L}+)\s+(?:au|et)\s+(?:le\s+)?\d{1,2}(?:er)?\s+\p{L}+\.?\s+(\d{4})(?!\d)/giu;
const space = "[ \\u00a0\\u202f]";
const datePattern =
  /(?<![\p{L}\d_./-])(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})([./-])(\d{1,2})\5(\d{4})|(\d{1,2})\/(\d{1,2})\/(\d{2})|(\d{1,2})(?:er)?\s+(\p{L}+)\.?\s+(\d{4}))(?![\p{L}\d_])/giu;
const number = `(?:\\d{1,3}(?:${space}\\d{3})+|\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:[.,]\\d{1,2})?(?![\\d_]|[.,]\\d)`;
const unit = `k€|m€|(?:milliers?|millions?)${space}+d['’](?:euros?|€)|€|euros?|eur`;
const amountPattern = new RegExp(
  `(?<![\\p{L}\\d_.,])(${number})(?:${space}*(${unit})(?![\\p{L}\\d]))?`,
  "giu",
);

// A code is no number: "[[PER_123456789012]]". Offsets do not move.
const withoutCodes = (text: string) =>
  text.replace(/\[\[[^[\]\n]{1,80}\]\]/g, (code) => "#".repeat(code.length));

function dates(text: string): Found[] {
  const found: Found[] = [];
  for (const m of text.matchAll(datePattern)) {
    // French documents write the day first.
    const day = Number(m[3] ?? m[4] ?? m[8] ?? m[11]);
    const word = m[12]?.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const month = word
      ? months.findIndex((names) => names.includes(word)) + 1
      : Number(m[2] ?? m[6] ?? m[9]);
    const short = m[10] && Number(m[10]);
    const year = short
      ? short + (short < 70 ? 2000 : 1900)
      : Number(m[1] ?? m[7] ?? m[13] ?? 2000);
    if (!month || year < 1000) continue;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) continue;
    const key = date.toISOString().slice(0, 10);
    found.push({
      raw: m[0],
      start: m.index,
      end: m.index + m[0].length,
      kind: "Date",
      key,
    });
  }
  return found;
}

const cents = (raw: string) => {
  const [, whole, fraction = ""] = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(raw)!;
  return Number(whole.replace(/\D/g, "") + fraction.padEnd(2, "0"));
};

function* numbers(text: string) {
  for (const m of text.matchAll(amountPattern)) {
    const word = m[2]?.toLowerCase() ?? "";
    const scale = /^(?:k|milliers?)/.test(word)
      ? 1000
      : /^(?:m€|millions?)/.test(word)
        ? 1_000_000
        : 1;
    const plain = cents(m[1]);
    const decimals = /[.,](\d{1,2})$/.exec(m[1])?.[1].length ?? 0;
    yield {
      raw: m[0],
      start: m.index,
      digits: m[1],
      unit: word,
      before: text.slice(Math.max(0, m.index - 3), m.index),
      after: text.slice(m.index + m[0].length, m.index + m[0].length + 2),
      amount: {
        cents: plain * scale,
        plain,
        step: scale > 1 ? (scale * 100) / 10 ** decimals : 0,
      },
    };
  }
}

/** The dates and amounts a reply states, in reading order. */
export function cues(reply: string): Found[] {
  const text = withoutCodes(reply);
  const found = dates(text);
  for (const n of numbers(text)) {
    // Without a unit, only a number written in thousands reads as an amount:
    // the cells of a table whose title holds the unit.
    if (
      !n.unit &&
      (!/\d[ \u00a0\u202f]\d/.test(n.digits) || /^\s?%/.test(n.after))
    )
      continue;
    // "- 12 000 €" is a list item and "10-12 €" a range: neither is a minus.
    const minus = /(?:^|[^\p{L}\d])[-−]$/u.test(n.before);
    found.push({
      raw: (minus ? "−" : "") + n.raw,
      start: n.start - (minus ? 1 : 0),
      end: n.start + n.raw.length,
      kind: "Montant",
      key: [minus ? "-" : "", n.amount.cents, "/", n.amount.step].join(""),
      amount: { ...n.amount, negative: minus },
    });
  }
  return found.sort((a, b) => a.start - b.start);
}

/** Adds every value a source holds, in any reading its layout allows. */
export function learn(known: Known, source: string, format = "txt") {
  const text = withoutCodes(source);
  for (const d of dates(text)) known.dates.add(d.key);
  // "du 1er janvier au 31 décembre 2025" writes the year once.
  for (const m of text.matchAll(periodPattern))
    for (const d of dates(m[1] + " " + m[2])) known.dates.add(d.key);
  for (const n of numbers(text)) {
    const values = [n.amount.cents, n.amount.plain];
    // PDF text can part two columns with one space: "1 200 3 400 500".
    const groups = n.digits.split(/[ \u00a0\u202f]/);
    if (format === "pdf" && groups.length > 2)
      for (let i = 0; i < groups.length; i++)
        for (let j = i + 1; j <= Math.min(groups.length, i + 5); j++)
          values.push(cents(groups.slice(i, j).join(" ")));
    const negative =
      /[-−–]\s?$/.test(n.before) ||
      (/\($/.test(n.before) && /^\)/.test(n.after));
    for (const v of values) {
      known.amounts.add(v);
      if (negative) known.negatives.add(v);
    }
    // A workbook keeps a date as its day number.
    if (format === "xlsx" && /^[2-7]\d{4}$/.test(n.digits))
      known.dates.add(
        new Date(Date.UTC(1899, 11, 30 + Number(n.digits)))
          .toISOString()
          .slice(0, 10),
      );
  }
  // A computed cell can hold more decimals than it shows.
  if (format === "xlsx")
    for (const m of text.matchAll(
      /(?<![\p{L}\d_.,])(-?)(\d+\.\d{3,})(?![\d_])/gu,
    )) {
      const v = Math.round(Number(m[2]) * 100);
      known.amounts.add(v);
      if (m[1]) known.negatives.add(v);
    }
}

function holds(known: Known, cue: Found) {
  if (!cue.amount) return known.dates.has(cue.key);
  const { cents, negative, step, plain } = cue.amount;
  const values = negative ? known.negatives : known.amounts;
  if (values.has(cents)) return true;
  if (!step) return false;
  // A table in thousands already writes "1 486" for "1 486 k€".
  if (values.has(plain)) return true;
  for (const v of values) if (Math.abs(v - cents) <= step / 2) return true;
  return false;
}

export async function compareReply(
  reply: string,
  project: Mission,
  selected: Set<string>,
  store: Pick<History, "file">,
) {
  const found = new Map<string, Cue & Found>();
  for (const cue of cues(reply)) {
    const same = found.get(cue.kind + cue.key);
    if (same) same.times++;
    else found.set(cue.kind + cue.key, { ...cue, times: 1 });
  }
  const files = new Map(
    project.events
      .filter((e) => e.action === "copie" && e.file)
      .map((e) => [e.file, e.format]),
  );
  const known: Known = {
    dates: new Set(),
    amounts: new Set(),
    negatives: new Set(),
  };
  let read = 0;
  for (const id of selected) {
    const format = files.get(id);
    if (!format) continue;
    try {
      const bytes = await store.file(project.id, id);
      const source = await readSource(new File([bytes], "copie." + format));
      try {
        if (!source.text.trim()) continue;
        learn(known, source.text, format);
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
    detected: found.size,
    unmatched: [...found.values()].filter((c) => !holds(known, c)),
  };
}

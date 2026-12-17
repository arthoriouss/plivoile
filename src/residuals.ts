import type { Entry } from "./engine";

// For refusal only. Never use these comparisons to choose a replacement.
function normalize(text: string) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}+/gu, "")
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/gu, "")
    .replace(/[’ʼ]/gu, "'")
    .replace(/[‐‑–]/gu, "-")
    .replace(/\s+/gu, " ")
    .trim();
}

// Match regrouped digits in identifiers without joining unrelated words.
function digits(text: string) {
  return text.replace(/(?<=\d)[ .-]+(?=\d)/gu, "");
}

export function residualCheck(text: string) {
  const plain = normalize(text);
  let compact: string | undefined;
  return (value: string) => {
    if (value && text.includes(value)) return true;
    const term = normalize(value);
    if (!term) return false;
    if (plain.includes(term)) return true;
    const id = digits(term);
    if (!/\d{6}/u.test(id)) return false;
    compact ??= digits(plain);
    return compact.includes(id);
  };
}

/** A generated code is a separator, never part of a name or number. */
function masked(text: string, entries: Entry[]) {
  const tokens = new Set(entries.map((e) => e.token));
  return text.replace(/\[\[[A-Z]+_[0-9A-F]{12}\]\]/g, (code) =>
    tokens.has(code) ? "\0" : code,
  );
}
export function residuals(text: string, entries: Entry[]) {
  const check = residualCheck(masked(text, entries));
  return entries.filter((e) => check(e.value));
}

/** The residual values of a copy, each with the forms that can be
 * protected in its place (see variantsOf). */
export function leftovers(text: string, entries: Entry[]) {
  const left = residuals(text, entries);
  if (!left.length) return [];
  const plain = masked(text, entries);
  return left.map((entry) => ({
    entry,
    variants: variantsOf(plain, entry.value),
  }));
}

const invisible = "[\\p{M}\\u00ad\\u200b-\\u200d\\u2060\\ufeff]*";
let letters: Map<string, string> | undefined;
// Every Latin character a folded letter stands for: "e" covers "é", "È"…
function letterClass(base: string) {
  if (!letters) {
    const groups = new Map<string, string[]>();
    for (let c = 0x41; c <= 0x24f; c++) {
      const ch = String.fromCodePoint(c);
      const folded = normalize(ch);
      if (folded.length === 1 && /\p{L}/u.test(ch))
        groups.set(folded, [...(groups.get(folded) ?? []), ch]);
    }
    letters = new Map([...groups].map(([k, v]) => [k, "[" + v.join("") + "]"]));
  }
  return letters.get(base);
}

/**
 * The exact forms of the document that the refusal check reads as `value`
 * but that differ from it, as whole words: "l’associé unique" for
 * "L'associé unique". Each can be protected as a value of its own, restored
 * as written. A form inside a longer word, or that only the regrouping of
 * digits finds, is not offered.
 */
export function variantsOf(text: string, value: string): string[] {
  const term = normalize(value);
  if (!term) return [];
  const parts: string[] = [];
  for (const ch of term) {
    const letter = /\p{L}/u.test(ch) && letterClass(ch);
    if (letter) parts.push(letter);
    else if (ch === " ") parts.push("\\s+");
    else if (ch === "'") parts.push("['’ʼ]");
    else if (ch === "-") parts.push("[-‐‑–]");
    else if (/[\p{L}\p{N}]/u.test(ch)) parts.push(ch);
    else parts.push(ch.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"));
  }
  const pattern = new RegExp(parts.join(invisible) + "\\p{M}*", "giu");
  const found = new Set<string>();
  for (const m of text.matchAll(pattern)) {
    const before = text.slice(0, m.index).match(/[\p{L}\p{N}]$/u);
    const after = /^[\p{L}\p{N}]/u.test(text.slice(m.index + m[0].length));
    if (before || after || m[0] === value || m[0].includes("\n")) continue;
    found.add(m[0]);
  }
  return [...found];
}

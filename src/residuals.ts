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
export function residuals(text: string, entries: Entry[]) {
  const tokens = new Set(entries.map((e) => e.token));
  const check = residualCheck(
    text.replace(/\[\[[A-Z]+_[0-9A-F]{12}\]\]/g, (code) =>
      tokens.has(code) ? "\0" : code,
    ),
  );
  return entries.filter((e) => check(e.value));
}

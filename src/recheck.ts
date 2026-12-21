// A second, independent reading of the copy as written: the rules run again
// on its final text, to find personal data that no one detected or ticked.
// Only the rules: the local engine is optional and slow. A finding is never
// logged; its value is shown on screen to the person who decides.
import { detect, makeEntry, suggest, type Entry } from "./engine";

/** The text read back from a written copy. */
export type CopyText = {
  /** The text shown for review, with its codes. */
  text: string;
  /** Any other text the file holds: other parts, properties, links. */
  hidden?: string;
};
export type Finding = {
  value: string;
  kind: string;
  /** Occurrences in the text shown for review; 0 when only elsewhere. */
  count: number;
};
export type Recheck = {
  /** Identifiers whose structure is verified: the export stops. */
  blocking: Finding[];
  /** Possible names, places or unverified numbers: shown, not blocking. */
  review: Finding[];
};

// A generated code, even when a reader inserted spaces in it, and any
// leftover bracket pair: never the document's text.
const codes = /\[\s*\[\s*[A-Z]+\s*_\s*(?:[0-9A-F]\s*){12}\]\s*\]/g;
function neutral(text: string) {
  return text.replace(codes, "\0").replace(/\[\[|\]\]/g, "\0");
}

// Case, accents, spacing and separators aside, the same value: a value left
// visible in the review stays a decision in the copy.
export function decisionKey(value: string) {
  // Email punctuation is meaningful: dots and plus tags can distinguish
  // addresses, so preserve the complete normalized address.
  if (value.includes("@"))
    return value.normalize("NFC").replace(/\s+/gu, "").toLowerCase();
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}@]+/gu, "");
}

const digitsOf = (value: string) => value.replace(/\D/g, "");
function luhn(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}
// Remainder of a long decimal string, read in chunks.
function mod97(number: string) {
  let rest = 0;
  for (let i = 0; i < number.length; i += 7)
    rest = Number(String(rest) + number.slice(i, i + 7)) % 97;
  return rest;
}
function ibanValid(value: string) {
  const iban = value.replace(/[\s\u00a0]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(iban)) return false;
  const moved = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) =>
    String(c.charCodeAt(0) - 55),
  );
  return mod97(moved) === 1;
}
function nirValid(value: string) {
  const nir = value.replace(/[\s.-]/g, "").toUpperCase();
  const m = /^([12378]\d{4})(\d{2}|2A|2B)(\d{6})(\d{2})$/.exec(nir);
  if (!m) return false;
  const department = m[2] === "2A" ? "19" : m[2] === "2B" ? "18" : m[2];
  return 97 - mod97(m[1] + department + m[3]) === Number(m[4]);
}
function vatValid(value: string) {
  const m = /^FR(\d{2})(\d{9})$/i.exec(value.replace(/[\s\u00a0]/g, ""));
  return !!m && Number(m[1]) === (12 + 3 * mod97(m[2])) % 97;
}

/**
 * Whether a finding is an identifier whose structure is verified: an e-mail
 * address, a French phone number, or a number whose check digits hold
 * (IBAN, social security number, VAT, SIREN, SIRET). The same shapes with
 * wrong check digits are only to review: amounts and references share them.
 */
export function verified(kind: string, value: string) {
  switch (kind) {
    case "EMAIL":
    case "TEL":
      return true;
    case "IBAN":
      return ibanValid(value);
    case "NIR":
      return nirValid(value);
    case "TVA":
      return vatValid(value);
    case "SIREN":
      return digitsOf(value).length === 9 && luhn(digitsOf(value));
    case "SIRET":
      return digitsOf(value).length === 14 && luhn(digitsOf(value));
    default:
      return false;
  }
}
// Kinds read in the other parts of a file: there, words in styles and
// properties would make names and places mostly noise.
const elsewhere = new Set([
  "EMAIL",
  "TEL",
  "IBAN",
  "NIR",
  "TVA",
  "SIREN",
  "SIRET",
  "PER",
  "ORG",
  "ADR",
  "DOB",
  "EMP",
]);

function occurrences(text: string, value: string) {
  let n = 0;
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1))
    n++;
  return n;
}
// Whether every place of `value` lies inside a value already decided, such
// as a company name left visible that holds a surname.
function within(text: string, value: string, decided: string[]) {
  const larger = decided.filter(
    (d) => d.length > value.length && d.includes(value),
  );
  if (!larger.length) return false;
  const spans: [number, number][] = [];
  for (const d of larger)
    for (let i = text.indexOf(d); i !== -1; i = text.indexOf(d, i + 1))
      spans.push([i, i + d.length]);
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1))
    if (!spans.some(([a, b]) => a <= i && i + value.length <= b)) return false;
  return true;
}

/**
 * Runs the rules again on the copy's final text. `decided` holds every value
 * the review already settled: protected (a residual is refused elsewhere),
 * left visible, or dismissed after an earlier recheck. Codes inserted by
 * Plivoile are never read as data.
 */
export function recheck(copy: CopyText, decided: string[]): Recheck {
  const keys = new Set(decided.map(decisionKey));
  const shown = neutral(copy.text);
  const hidden = copy.hidden ? neutral(copy.hidden) : "";
  const found = new Map<string, Finding & { strong: boolean }>();
  const add = (value: string, kind: string, from: string) => {
    if (!value.trim() || value.includes("\0")) return;
    if (found.has(value) || keys.has(decisionKey(value))) return;
    if (within(from, value, decided)) return;
    found.set(value, {
      value,
      kind,
      count: occurrences(shown, value),
      strong: verified(kind, value),
    });
  };
  for (const e of detect(shown)) add(e.value, e.kind, shown);
  // Capitalised words the rules met: possible names, to review only.
  const settled: Entry[] = decided.map((value) => makeEntry(value));
  for (const value of suggest(shown, settled)) add(value, "LIBRE", shown);
  if (hidden.trim())
    for (const e of detect(hidden))
      if (elsewhere.has(e.kind)) add(e.value, e.kind, hidden);
  // A word of a longer finding is the same finding.
  const longer = [...found.keys()];
  for (const [value, f] of found)
    if (
      f.kind === "LIBRE" &&
      longer.some((o) => o !== value && o.includes(value))
    )
      found.delete(value);
  const all = [...found.values()].map(({ strong, ...f }) => ({ f, strong }));
  return {
    blocking: all.filter((x) => x.strong).map((x) => x.f),
    review: all.filter((x) => !x.strong).map((x) => x.f),
  };
}

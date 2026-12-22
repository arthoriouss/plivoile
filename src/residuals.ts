import { identifier, inWord, type Entry } from "./engine";
import { letterClass, normalize } from "./folding";
import { nameForms, type NameForm } from "./nameForms";

// Match regrouped digits in identifiers without joining unrelated words.
function digits(text: string) {
  return text.replace(/(?<=\d)[ .-]+(?=\d)/gu, "");
}

// The folded text, with the index in `text` of each of its characters.
function fold(text: string) {
  const out: string[] = [];
  const at: number[] = [];
  const cache = new Map<string, string>();
  let space = false;
  for (let i = 0; i < text.length;) {
    const c = String.fromCodePoint(text.codePointAt(i)!);
    i += c.length;
    if (/\s/u.test(c)) {
      if (!space) {
        out.push(" ");
        at.push(i - c.length);
      }
      space = true;
      continue;
    }
    let f = cache.get(c);
    if (f === undefined) cache.set(c, (f = normalize(c)));
    for (const ch of f) {
      out.push(ch);
      at.push(i - c.length);
      space = false;
    }
  }
  return { plain: out.join(""), at };
}

/**
 * Whether a value remains readable in a text: as written, or folded (case,
 * accents, spaces). A form inside a longer word or number is not the value
 * ("elle" in "Rochelle"), except for identifiers of six digits or more,
 * also found with their digits regrouped.
 */
export function residualCheck(text: string) {
  let folded: ReturnType<typeof fold> | undefined;
  let compact: string | undefined;
  let numbers: Set<string> | undefined;
  const any = (
    hay: string,
    term: string,
    span: (i: number) => [number, number] | undefined,
  ) => {
    for (let i = hay.indexOf(term); i !== -1; i = hay.indexOf(term, i + 1)) {
      const s = span(i);
      if (!s || !inWord(text, s[0], s[1])) return true;
    }
    return false;
  };
  return (value: string) => {
    if (!value) return false;
    const id = identifier(value);
    if (
      id ? text.includes(value) : any(text, value, (i) => [i, i + value.length])
    )
      return true;
    const term = normalize(value);
    if (!term) return false;
    folded ??= fold(text);
    const { plain, at } = folded;
    const found = id
      ? plain.includes(term)
      : any(plain, term, (i) => {
          const last = at[i + term.length - 1];
          return [at[i], last + (text.codePointAt(last)! > 0xffff ? 2 : 1)];
        });
    if (found) return true;
    const digitsOnly = digits(term);
    if (!/\d{6}/u.test(digitsOnly)) return false;
    // A short number is not rebuilt from its neighbours: "2025" at the end
    // of a date and the amount "116 000" beside it are not "2025116". Only a
    // whole number of one line counts.
    if (/^\d{6,8}$/u.test(digitsOnly)) {
      numbers ??= new Set(
        Array.from(
          text.matchAll(/(?<![\d/])\d+(?:[ .\-\u00a0\u202f]\d+)*(?![\d/])/gu),
          (m) => m[0].replace(/\D/gu, ""),
        ),
      );
      return numbers.has(digitsOnly);
    }
    compact ??= digits(plain);
    return compact.includes(digitsOnly);
  };
}

const code = /\[\[[A-Z]+_[0-9A-F]{12}\]\]/g;
/** A generated code is a separator, never part of a name or number: a
 * short value such as "14" can be read in its hexadecimal digits. */
export function uncoded(text: string, tokens?: Set<string>) {
  return text.replace(code, (c) => (!tokens || tokens.has(c) ? "\0" : c));
}
function masked(text: string, entries: Entry[]) {
  return uncoded(text, new Set(entries.map((e) => e.token)));
}
export function residuals(text: string, entries: Entry[]) {
  const check = residualCheck(masked(text, entries));
  return entries.filter((e) => check(e.value));
}

/** The residual values of a copy, each with the forms that can be
 * protected in its place (see variantsOf). */
export type Leftover = {
  entry: Entry;
  // The forms to protect as values of their own, restored as written.
  variants: string[];
  // Set when the variants are other forms of a protected person: "M.
  // PELLERIN" for "Gaston Pellerin".
  forms?: NameForm[];
};
/**
 * The protected values still readable in a copy, each with the forms it is
 * written under, then the people still readable under another form: their
 * surname alone, an initial, capitals. `allowed`: the values the user left
 * visible.
 */
export function leftovers(
  text: string,
  entries: Entry[],
  allowed: string[] = [],
): Leftover[] {
  const left = residuals(text, entries);
  const plain = left.length ? masked(text, entries) : text;
  const out: Leftover[] = left.map((entry) => ({
    entry,
    variants: variantsOf(plain, entry.value),
  }));
  const people = new Map<string, Leftover & { forms: NameForm[] }>();
  for (const form of nameForms(text, entries)) {
    if (allowed.includes(form.value)) continue;
    const person = form.persons[0];
    const item = people.get(person.token) ?? {
      entry: person,
      variants: [],
      forms: [],
    };
    item.variants.push(form.value);
    item.forms.push(form);
    people.set(person.token, item);
  }
  return [...out, ...people.values()];
}

const invisible = "[\\p{M}\\u00ad\\u200b-\\u200d\\u2060\\ufeff]*";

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

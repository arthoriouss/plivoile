import {
  family,
  isGivenName,
  isOrdinary,
  makeEntry,
  type Entry,
} from "./engine";
import { letterClass, normalize } from "./folding";

// The other forms a document gives a protected person: "Pellerin",
// "M. PELLERIN", "G. Pellerin", "PELLERIN Gaston", "gaston.pellerin@…".
// Each is offered for protection as a value of its own, as written, in the
// person's family of codes: it is restored exactly, never by similarity.

export type FormType =
  "full" | "initial" | "titled" | "surname" | "given" | "email";
/** Why a form is not ticked by default. */
export type Flag = "common" | "shared" | "given";
export type NameForm = {
  value: string;
  kind: "PER" | "NOM" | "PRENOM" | "EMAIL";
  type: FormType;
  // The protected people it may stand for: one links it to its person.
  persons: Entry[];
  flag?: Flag;
  ticked: boolean;
};
type Range = { start: number; end: number };

const titles =
  /^(?:M\.?|Mme\.?|Mlle\.?|Monsieur|Madame|Mademoiselle|Me|Maître|Dr\.?|Docteur|Pr\.?|Professeur)$/u;
const particle =
  /^(?:de|du|des|le|la|les|van|von|der|den|di|da|del|della|dos|ben|ibn|el)$/iu;
const elided = /^[dD]['’ʼ]\p{L}/u;
const initial = /^\p{Lu}\.(?:-?\p{Lu}\.){0,2}$/u;
const nameWord = /^\p{L}[\p{L}\p{M}'’ʼ-]*$/u;
// A company, not a person: "Orme SAS", "Cabinet Vauclair".
const company =
  /^(?:SA|SAS|SASU|SARL|EURL|SNC|SCI|SCP|SCM|SEL|SELARL|SELAS|GIE|GmbH|Ltd|Inc|SpA|Cabinet|Société|Groupe|Holding|Conseil|Associés)$/u;
const isParticle = (w: string) => particle.test(w);
// A word written in capitals: "PELLERIN", not "G." nor "Le".
const caps = (w: string) =>
  w.replace(/[^\p{L}]/gu, "").length > 1 &&
  w === w.toUpperCase() &&
  w !== w.toLowerCase();

// Surnames that are also common words or first names: alone, they are only
// offered, never ticked. "Martin", "Petit", "Blanc".
const commonSurnames = new Set(
  (
    "martin petit blanc noir roux brun grand gros fort bon beau jeune vieux " +
    "leblanc lenoir lebrun legrand lepetit leroy roy roi prince comte baron " +
    "duc marquis page fontaine riviere lac bois dubois rose fleur lapierre " +
    "pierre chevalier boulanger meunier mercier berger marchand charpentier " +
    "boucher barbier masson clerc pasteur juge loup renard lion faucon " +
    "mouton poirier pommier chene lacroix croix vidal moulin bonnet tour " +
    "laporte porte dupont dumont mont roche laroche vallee chateau marin " +
    "salle martineau vincent simon thomas richard bernard robert laurent " +
    "michel david nicolas francois mathieu"
  ).split(" "),
);
function commonWord(word: string) {
  const plain = normalize(word);
  return (
    plain.replace(/[^\p{L}]/gu, "").length <= 2 ||
    commonSurnames.has(plain) ||
    isGivenName(word) ||
    isOrdinary(word) ||
    isOrdinary(word[0] + word.slice(1).toLowerCase())
  );
}

// Whether the document also writes each word of a name in lower case, as
// a word of its own: "le petit dossier". An address such as
// "gaston.pellerin@…" does not count.
function writtenLower(text: string, value: string) {
  const own = value
    .split(/\s+/u)
    .filter((w) => !isParticle(w) && !elided.test(w));
  return (
    own.length > 0 &&
    own.every((w) => {
      const lower = w.toLocaleLowerCase("fr");
      if (lower === w) return false;
      return new RegExp(
        "(?<![\\p{L}\\p{N}\\p{M}.@_-])" +
          lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
          "(?![\\p{L}\\p{N}\\p{M}@_]|[.-][\\p{L}\\p{N}])",
        "u",
      ).test(text);
    })
  );
}

type Person = {
  entry: Entry;
  given: string[];
  surname: string[];
  // The surname without its leading lower-case particles: "La Tour" for
  // "de La Tour"; empty when the same.
  bare: string[];
};

/** A person's value split into first names and surname, or nothing when it
 * does not read as one: "Jean-Baptiste de La Tour", "PELLERIN Gaston",
 * "Anne Le Goff". */
export function nameParts(value: string) {
  const words = value.trim().split(/\s+/u);
  while (words.length && titles.test(words[0])) words.shift();
  if (words.length < 2 || words.length > 5) return undefined;
  if (words.some((w) => company.test(w))) return undefined;
  if (
    !words.every(
      (w) =>
        initial.test(w) ||
        isParticle(w) ||
        (nameWord.test(w) && /\p{Lu}/u.test(w.replace(/^[dD]['’ʼ]/u, ""))),
    )
  )
    return undefined;
  let given: string[];
  let surname: string[];
  // Surname first, in capitals: "PELLERIN Gaston".
  if (caps(words[0]) && !words.every(caps)) {
    let i = 0;
    while (i < words.length && (caps(words[i]) || isParticle(words[i]))) i++;
    surname = words.slice(0, i);
    given = words.slice(i);
  } else {
    let i = words.findIndex(
      (w, k) => k > 0 && (isParticle(w) || elided.test(w)),
    );
    if (i === -1) i = words.length - 1;
    given = words.slice(0, i);
    surname = words.slice(i);
  }
  if (!given.length || surname.every(isParticle)) return undefined;
  if (given.some(isParticle) || surname.some((w) => initial.test(w)))
    return undefined;
  let k = 0;
  while (k < surname.length - 1 && /^\p{Ll}/u.test(surname[k])) k++;
  return { given, surname, bare: k ? surname.slice(k) : [] };
}

/** Whether a value the user selects reads as a person's full name: a common
 * first name, or a title before it somewhere ("M. Gaston Pellerin"). */
export function personLike(text: string, value: string) {
  const parts = nameParts(value);
  if (!parts || initial.test(parts.given[0])) return false;
  if (isGivenName(parts.given[0].split("-")[0])) return true;
  const titled = new RegExp(
    "(?:^|[^\\p{L}])(?:M\\.|Mme|Mlle|Monsieur|Madame|Mademoiselle|Me|Maître|Dr)\\s+" +
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
      "(?![\\p{L}\\p{N}])",
    "u",
  );
  if (titled.test(text)) return true;
  // The document also writes it as a person: "G. Pellerin", "PELLERIN
  // Gaston", an address.
  const probe = { value, kind: "PER", token: "[[PER_000000000000]]" };
  return nameForms(text, [probe]).some(
    (f) => f.type !== "surname" && f.type !== "given",
  );
}

// Whether two values name the same person: same surname, same first names
// or their initials. "G. Pellerin" and "PELLERIN Gaston" for "Gaston
// Pellerin".
function samePerson(a: Omit<Person, "entry">, b: Omit<Person, "entry">) {
  if (flat(a.surname) !== flat(b.surname)) return false;
  const [x, y] = [a.given, b.given].map((g) => g.join(" "));
  if (initial.test(x) || initial.test(y)) {
    const heads = (g: string) =>
      initial.test(g)
        ? normalize(g).replace(/[^\p{L}]/gu, "")
        : normalize(g)
            .split(/[- ]/u)
            .map((w) => w[0])
            .join("");
    return heads(y).startsWith(heads(x)) || heads(x).startsWith(heads(y));
  }
  return normalize(x) === normalize(y);
}

// The folded letters of a word, as a pattern of every way to write them.
function wordPattern(word: string) {
  let out = "";
  for (const ch of normalize(word)) {
    const letter = /\p{L}/u.test(ch) && letterClass(ch);
    if (letter) out += letter + "\\p{M}*";
    else if (ch === "'") out += "['’ʼ]";
    else if (ch === "-") out += "[-‐‑–]";
    else out += ch.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  }
  return out;
}
// A first name as an initial: "G." for "Gaston", "J.-B." or "J.B." for
// "Jean-Baptiste".
function initialPattern(word: string) {
  if (initial.test(word)) return wordPattern(word);
  const heads = word
    .split(/[-‐‑–]/u)
    .filter(Boolean)
    .slice(0, 3)
    .map((p) => p[0]);
  const one = (c: string) => (letterClass(normalize(c)) ?? c) + "\\.";
  // Prefer the complete sequence, then keep shorter abbreviations for review.
  const variants = heads.map((_, i) =>
    heads
      .slice(0, i + 1)
      .map(one)
      .join("-?"),
  );
  return "(?:" + variants.reverse().join("|") + ")";
}
const space = "[^\\S\\n]+";
const title =
  "(?:M\\.|Mme|Mlle|Me|Dr|Pr|Monsieur|Madame|Mademoiselle|Maître|Docteur|Professeur|MONSIEUR|MADAME|MADEMOISELLE|MAÎTRE)";
const before = "(?<![\\p{L}\\p{N}\\p{M}_@.‐‑–-])";
const after = "(?![\\p{L}\\p{N}\\p{M}_@]|[-‐‑–.][\\p{L}\\p{N}])";

// Whether a word found in the document is written like the model: as is,
// in capitals or with initial capitals. "pellerin" alone is a common word.
function written(found: string, model: string) {
  if (found === model) return true;
  if (initial.test(model)) return /^\p{Lu}/u.test(found);
  const letters = found.replace(/[^\p{L}]/gu, "");
  if (letters === letters.toUpperCase()) return true;
  if (isParticle(model)) return true;
  return found
    .replace(elided, (d) => d.slice(2))
    .split(/[-‐‑–'’ʼ]/u)
    .every(
      (p) =>
        !p ||
        (/^\p{Lu}/u.test(p) && p.slice(1) === p.slice(1).toLocaleLowerCase()),
    );
}

type Template = { type: FormType; words: (string | null)[]; re: RegExp };
function templates(p: Person, common: boolean): Template[] {
  const out: Template[] = [];
  const make = (
    type: FormType,
    words: (string | null)[],
    pattern: string,
  ): Template => ({
    type,
    words,
    re: new RegExp(before + pattern + after, "gu"),
  });
  const seq = (words: string[]) => words.map(wordPattern).join(space);
  const given = p.given;
  const first = given[0];
  for (const surname of [p.surname, p.bare].filter((s) => s.length)) {
    if (!initial.test(first)) {
      out.push(
        make("full", [...given, ...surname], seq(given) + space + seq(surname)),
      );
      out.push(
        make(
          "full",
          [...surname, ...given],
          seq(surname) + ",?" + space + seq(given),
        ),
      );
    }
    out.push(
      make(
        "initial",
        [null, ...surname],
        initialPattern(first) + "[^\\S\\n]*" + seq(surname),
      ),
    );
    // A surname that is also a common word is protected with its title:
    // "M. Martin", not every "martin" of the text.
    if (common)
      out.push(make("titled", ["", ...surname], title + space + seq(surname)));
    out.push(make("surname", surname, seq(surname)));
  }
  if (given.length === 1 && !initial.test(first))
    out.push(make("given", [first], wordPattern(first)));
  return out;
}
// Each word of a found form written like its model.
function fits(found: string, t: Template) {
  if (t.words[0] === "") {
    const m = new RegExp("^" + title + space, "u").exec(found);
    if (!m) return false;
    return fits(found.slice(m[0].length), { ...t, words: t.words.slice(1) });
  }
  if (t.words[0] === null) {
    const m = /^\p{Lu}\.(?:-?\p{Lu}\.){0,2}/u.exec(found);
    if (!m) return false;
    found = found.slice(m[0].length);
  }
  const words = found.replace(/,/g, " ").trim().split(/\s+/u);
  const models = t.words.filter((w): w is string => w !== null);
  return (
    words.length === models.length &&
    words.every((w, i) => written(w, models[i]))
  );
}

const flat = (words: string[]) =>
  normalize(words.join("")).replace(/[^\p{L}]/gu, "");
// Read whole Unicode addresses so the suggested form never starts halfway
// through an accented name or an apostrophe-delimited local part.
const emails =
  /(?<![\p{L}\p{M}\d_.%+-])[\p{L}\p{M}\d_.%+-]+(?:['’][\p{L}\p{M}\d_.%+-]+)*@[\p{L}\p{M}\d_.-]+\.\p{L}[\p{L}\p{M}]+/gu;
// An address whose local part is made of the person's names:
// "gaston.pellerin", "g.pellerin", "pellerin-gaston", "gpellerin".
function emailOf(local: string, p: Person) {
  const plain = normalize(local);
  const joined = plain.replace(/[^\p{L}]/gu, "");
  const g = flat(p.given);
  if (!g || initial.test(p.given[0])) return false;
  const i = g[0];
  for (const words of [p.surname, p.bare].filter((s) => s.length)) {
    const s = flat(words);
    if (s.length < 3) continue;
    if ([g + s, s + g, i + s, s + i].includes(joined)) return true;
    if (s.length >= 4 && plain.split(/[._+-]+/u).includes(s)) return true;
  }
  return false;
}

/**
 * The other forms of the protected people in a text, each with the people
 * it may stand for. Forms inside a protected span, or found only inside a
 * longer form, are left out; so is a form that would cross a protected
 * span. `spans`: the protected spans of the text, sorted.
 */
export function nameForms(
  text: string,
  entries: Entry[],
  spans: Range[] = [],
): NameForm[] {
  // The first person of each family; its own other forms are not people.
  // A person written with an initial, or in another order, that a fuller
  // value already names is that person, not another one.
  const people = new Map<string, Person>();
  const read = entries
    .filter((e) => e.kind === "PER")
    .map((entry) => ({ entry, parts: nameParts(entry.value) }))
    .filter((p) => !!p.parts)
    .sort(
      (a, b) =>
        +initial.test(a.parts!.given[0]) - +initial.test(b.parts!.given[0]),
    );
  for (const { entry, parts } of read) {
    if (people.has(family(entry.token))) continue;
    if ([...people.values()].some((p) => samePerson(p, parts!))) continue;
    people.set(family(entry.token), { entry, ...parts! });
  }
  if (!people.size) return [];
  type Found = Range & { value: string; type: FormType; family: string };
  const found: Found[] = [];
  for (const [id, p] of people) {
    const surname = p.bare.length ? p.bare : p.surname;
    const own = surname.filter((w) => !isParticle(w) && !elided.test(w));
    const common =
      (own.length === 1 && commonWord(own[0])) ||
      writtenLower(text, surname.join(" "));
    for (const t of templates(p, common))
      for (const m of text.matchAll(t.re))
        if (fits(m[0], t))
          found.push({
            start: m.index,
            end: m.index + m[0].length,
            value: m[0],
            type: t.type,
            family: id,
          });
  }
  for (const m of text.matchAll(emails)) {
    const local = m[0].split("@")[0];
    for (const [id, p] of people)
      if (emailOf(local, p))
        found.push({
          start: m.index,
          end: m.index + m[0].length,
          value: m[0],
          type: "email",
          family: id,
        });
  }
  if (!found.length) return [];
  // The longest forms first: a surname inside "PELLERIN Gaston" is covered
  // once that form is protected.
  found.sort(
    (a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start,
  );
  const crossing = (a: Range, b: Range) => a.start < b.end && b.start < a.end;
  const inside = (a: Range, b: Range) => b.start <= a.start && a.end <= b.end;
  const protectedAt = (r: Range) => {
    // Binary search: the first span that ends after r starts.
    let low = 0;
    let high = spans.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (spans[mid].end <= r.start) low = mid + 1;
      else high = mid;
    }
    const hit: Range[] = [];
    for (let i = low; i < spans.length && spans[i].start < r.end; i++)
      hit.push(spans[i]);
    return hit;
  };
  const kept: Found[] = [];
  const blocked = new Set<string>();
  const families = new Map<string, Set<string>>();
  const types = new Map<string, FormType>();
  for (const f of found) {
    const near = protectedAt(f);
    if (near.some((s) => inside(f, s))) continue;
    if (near.length) {
      blocked.add(f.value);
      continue;
    }
    const same = kept.find((k) => k.start === f.start && k.end === f.end);
    if (!same && kept.some((k) => crossing(f, k))) continue;
    if (!same) kept.push(f);
    families.set(f.value, (families.get(f.value) ?? new Set()).add(f.family));
    if (!types.has(f.value)) types.set(f.value, f.type);
  }
  const values = new Set(entries.map((e) => e.value));
  // The words of every name, by family, to tell a shared surname.
  const words = new Map(
    [...people].map(([id, p]) => [
      id,
      new Set(
        [...p.given, ...p.surname, ...p.bare]
          .filter((w) => !isParticle(w) && !initial.test(w))
          .map(normalize),
      ),
    ]),
  );
  const forms: NameForm[] = [];
  for (const [value, ids] of families) {
    if (blocked.has(value) || values.has(value)) continue;
    const type = types.get(value)!;
    let shared = ids.size > 1;
    if (!shared && (type === "surname" || type === "given")) {
      const own = [...ids][0];
      const folded = normalize(value);
      shared = [...words].some(
        ([id, set]) =>
          id !== own &&
          (set.has(folded) ||
            folded.split(" ").some((w) => !isParticle(w) && set.has(w))),
      );
    }
    const alone = value
      .split(/\s+/u)
      .filter((w) => !isParticle(w) && !elided.test(w));
    const common =
      (type === "surname" || type === "given") &&
      ((alone.length === 1 && commonWord(alone[0])) ||
        writtenLower(text, value));
    // A first name alone is offered only when it is rare enough.
    if (type === "given" && (common || normalize(value).length < 4)) continue;
    const persons = [...ids].map((id) => people.get(id)!.entry);
    const flag: Flag | undefined = shared
      ? "shared"
      : type === "given"
        ? "given"
        : common
          ? "common"
          : undefined;
    forms.push({
      value,
      kind:
        type === "surname" || type === "titled"
          ? "NOM"
          : type === "given"
            ? "PRENOM"
            : type === "email"
              ? "EMAIL"
              : "PER",
      type,
      persons,
      ...(flag && { flag }),
      ticked: !flag,
    });
  }
  // In the order of the document.
  const first = new Map<string, number>();
  for (const k of kept)
    first.set(k.value, Math.min(first.get(k.value) ?? k.start, k.start));
  return forms.sort(
    (a, b) => (first.get(a.value) ?? 0) - (first.get(b.value) ?? 0),
  );
}

const hexes = "0123456789ABCDEF";
/**
 * A new value in the family of `base`: same first eight digits, so that
 * the AI reads one person or one value under several forms, and a code of
 * its own, so that each form is restored exactly as written.
 */
export function relatedEntry(
  base: Entry,
  value: string,
  kind: string,
  known: Entry[],
): Entry {
  const head = family(base.token);
  const own = base.token.slice(-6, -2);
  const taken = new Set(known.map((e) => e.token));
  for (;;) {
    const tail = [...crypto.getRandomValues(new Uint8Array(4))]
      .map((b) => hexes[b & 15])
      .join("");
    const token = "[[" + kind + "_" + head + tail + "]]";
    // The person's own last digits stay for its surname alone, as given
    // to "Mme Vasseur" at detection.
    if (tail !== own && !taken.has(token)) return { value, kind, token };
  }
}

/**
 * Entries to add to a project: a value it already holds keeps its entry, and
 * a code already given is drawn again. A vault with either twice is refused.
 */
export function reuseEntries(known: Entry[], added: Entry[]): Entry[] {
  const all = [...known];
  const byValue = new Map(known.map((e) => [e.value, e]));
  const tokens = new Set(known.map((e) => e.token));
  const out: Entry[] = [];
  for (const e of added) {
    let entry = byValue.get(e.value);
    if (!entry) {
      entry = tokens.has(e.token) ? relatedEntry(e, e.value, e.kind, all) : e;
      all.push(entry);
      byValue.set(entry.value, entry);
      tokens.add(entry.token);
    }
    if (!out.includes(entry)) out.push(entry);
  }
  return out;
}

/** The entry protecting a form: in its person's family when it has one,
 * with a code of its own when several people share it. */
export function formEntry(form: NameForm, known: Entry[]): Entry {
  return form.persons.length === 1
    ? relatedEntry(form.persons[0], form.value, form.kind, known)
    : makeEntry(form.value, form.kind);
}

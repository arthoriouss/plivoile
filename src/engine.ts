export type Entry = { value: string; token: string; kind: string };
export type Span = { start: number; end: number; entry: Entry };
const cap = "[A-ZÀ-ÖØ-Þ][\\p{L}'’-]*";
// Small words inside a name: "rue de la Gare", "SCI Les Tilleuls d’Alsace".
const link = "(?:de|du|des|la|le|les|d['’]|l['’]|aux|au|et|sur|en)";
const either = (words: string) =>
  words
    .split("|")
    .map((w) => "[" + w[0].toUpperCase() + w[0] + "]" + w.slice(1))
    .join("|");
const streets = either(
  "rue|avenue|boulevard|bd|place|chemin|allée|impasse|quai|route|cours|square|passage|sentier|résidence|faubourg",
);
// A legal form or a collective name before the name itself.
const forms =
  "SCI|SNC|SCP|SCM|SELARL|SARL|SASU|SAS|EURL|GAEC|Indivision|Association|Cabinet|Société";
// A name alone on the line before a street address: the addressee.
const addressee = new RegExp(
  `(?<=^|\\n)${cap}(?: ${cap}){1,2}(?=\\n\\d{1,4}(?: ?(?:bis|ter))?,? (?:${streets}) )`,
  "gu",
);
const rules: [string, RegExp][] = [
  ["EMAIL", /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/giu],
  ["IBAN", /\bFR\d{2}(?:[ \u00a0]?[A-Z0-9]){23}\b/gi],
  ["TVA", /\bFR[ \u00a0]?[0-9A-Z]{2}(?:[ \u00a0]?\d){9}\b/gi],
  ["SIRET", /\b\d{3} ?\d{3} ?\d{3} ?\d{5}\b/g],
  ["SIREN", /\b\d{3} ?\d{3} ?\d{3}\b/g],
  ["TEL", /(?<!\d)(?:\+33[ .-]?|0)[1-9](?:[ .-]?\d{2}){4}(?!\d)/g],
  // A name before its legal form, small words included: "Brasserie des
  // Tilleuls SAS". `detect` trims a leading common word.
  [
    "ORG",
    new RegExp(
      `\\b${cap}(?: (?:(?:des|du|de la|d['’]|et) ?)?${cap}){0,3} (?:SASU|SARL|SA|SAS|EURL|SCI)\\b`,
      "gu",
    ),
  ],
  [
    "PER",
    /(?<=(?:Mme|M\.|Monsieur|Madame) )[A-ZÀ-ÖØ-Þ][\p{L}'’-]+ [A-ZÀ-ÖØ-Þ][\p{L}'’-]+/gu,
  ], // Below: structures of letters and notices. Each stays on one line.
  ["ORG", new RegExp(`\\b(?:${forms})(?: (?:${link} ?)*${cap}){1,4}`, "gu")],
  [
    "ADR",
    new RegExp(
      `\\b\\d{1,4}(?: ?(?:bis|ter))?,? (?:${streets}) (?:${link} ?)*${cap}(?: (?:${link} ?)*${cap}){0,3}(?:, (?:\\d{5} )?${cap}(?: ${cap}){0,2})?`,
      "gu",
    ),
  ],
  [
    "LOC",
    new RegExp(
      `(?<![\\d.,])\\b\\d{5} (?!EUR\\b|Euros?\\b)${cap}(?: ${cap})?`,
      "gu",
    ),
  ],
  [
    "REF",
    /(?<=\b(?:N°|n°|Réf\.?|[Rr]éférence)[^\S\n]*:?\s*)(?=[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{3,}[A-Z0-9]/gu,
  ],
];
export function makeEntry(value: string, kind = "LIBRE"): Entry {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  return { value, kind, token: "[[" + kind + "_" + id + "]]" };
}
export function detect(text: string, known: Entry[] = []): Entry[] {
  if (text.includes("[[") || text.includes("]]"))
    throw Error("Le texte contient déjà des marqueurs. Utilisez Restituer.");
  const found = new Map(known.map((e) => [e.value, e]));
  for (const [kind, re] of rules)
    for (let [value] of text.matchAll(re)) {
      if (kind === "ORG") value = trimLead(value);
      // Prefer a previously reviewed company name over a longer heuristic match.
      if (
        kind === "ORG" &&
        known.some((e) => e.kind === kind && value.endsWith(" " + e.value))
      )
        continue;
      if (!found.has(value)) found.set(value, makeEntry(value, kind));
      if (found.size > 500)
        throw Error("Plus de 500 valeurs distinctes. Découpez le document.");
    }
  for (const [value] of text.matchAll(addressee))
    if (![...found.keys()].some((v) => v.includes(value)))
      found.set(value, found.get(value) ?? makeEntry(value, "PER"));
  const entries = [...found.values()];
  for (const alias of aliases(text, entries)) entries.push(alias);
  return separate(
    text,
    entries.filter((e) => text.includes(e.value)),
    known,
  );
}
// "Note de Brume SAS": the common word and its link are not the name.
function trimLead(value: string) {
  const words = value.split(" ");
  let i = 0;
  while (i < words.length - 2 && ordinary.has(words[i])) {
    i++;
    while (i < words.length - 2 && /^(?:des|du|de|la|d['’]|et)$/.test(words[i]))
      i++;
  }
  return words.slice(i).join(" ");
}
// Rules may find two values that partly overlap, which no copy can show.
// The values already reviewed win, then the earlier rules.
function separate(text: string, entries: Entry[], known: Entry[]) {
  try {
    locate(text, entries);
    return entries;
  } catch {
    const kept = entries.filter((e) => known.includes(e));
    for (const e of entries)
      if (!kept.includes(e))
        try {
          locate(text, [...kept, e]);
          kept.push(e);
        } catch {
          // Left to the reviewer: the overlapping value stays visible.
        }
    return entries.filter((e) => kept.includes(e));
  }
}

// Titles before a name: kept in the text, outside the protected value.
const titles =
  "M\\.|Mme|Mlle|Monsieur|Madame|Mademoiselle|Me|Maître|Dr|Docteur|Pr";
export const civility = new RegExp("^(?:" + titles + ")\\s+", "u");
// A capitalised surname alone after a title, not followed by another name.
const surnameAfterTitle = new RegExp(
  "(?<=(?:^|[^\\p{L}])(?:" +
    titles +
    ")\\s+)[A-ZÀ-ÖØ-Þ][\\p{L}'’-]+(?![\\p{L}'’-]| [A-ZÀ-ÖØ-Þ])",
  "gu",
);
const lastWord = (value: string) => value.split(/\s+/).at(-1) ?? "";

/** The one full name of the mission whose surname is `word`, if any. */
export function fullNameOf(entries: Entry[], word: string) {
  const names = entries.filter(
    (e) =>
      e.kind === "PER" && e.value.includes(" ") && lastWord(e.value) === word,
  );
  return names.length === 1 ? names[0] : undefined;
}

/**
 * The surname alone, such as "Renard" for "Hugo Renard". Its marker shares
 * the full name's code, so the AI reads one person, and restores exactly.
 */
export function surnameEntry(full: Entry): Entry {
  return {
    value: lastWord(full.value),
    kind: "NOM",
    token: "[[NOM_" + full.token.slice(-14, -2) + "]]",
  };
}

// "Mme Vasseur" after "Léa Vasseur": the surname follows the full name.
export function aliases(text: string, entries: Entry[]) {
  const values = new Set(entries.map((e) => e.value));
  const added: Entry[] = [];
  for (const [word] of text.matchAll(surnameAfterTitle)) {
    const full = fullNameOf(entries, word);
    if (!full || values.has(word)) continue;
    added.push(surnameEntry(full));
    values.add(word);
  }
  return added;
}
export function locate(text: string, entries: Entry[]): Span[] {
  const hits: Span[] = [];
  for (const entry of entries) {
    if (!entry.value) throw Error("Valeur vide");
    let start = text.indexOf(entry.value);
    while (start !== -1) {
      const end = start + entry.value.length;
      hits.push({ start, end, entry });
      if (hits.length > 10000)
        throw Error("Trop d’occurrences. Découpez le texte.");
      start = text.indexOf(entry.value, end);
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const spans: Span[] = [];
  for (const hit of hits) {
    const last = spans.at(-1);
    if (last && hit.start < last.end) {
      if (hit.end > last.end)
        throw Error(
          "Deux sélections se chevauchent. Protégez le passage entier.",
        );
    } else spans.push(hit);
  }
  return spans;
}
export function transform(text: string, spans: Span[]) {
  const parts: string[] = [];
  let pos = 0;
  for (const { start, end, entry } of spans) {
    parts.push(text.slice(pos, start), entry.token);
    pos = end;
  }
  return parts.join("") + text.slice(pos);
}
// A marker whose brackets were dropped or whose code was cut, such as
// "per_a2b2b2f8f7". Only mission kinds count, so ordinary identifiers like
// "export_2024120115" stay valid text.
function damagedMarker(known: Entry[]) {
  const kinds = new Set([...rules.map(([kind]) => kind), "LIBRE"]);
  for (const e of known) if (/^[A-Z]+$/.test(e.kind)) kinds.add(e.kind);
  return new RegExp(
    "(?<![\\p{L}\\d_])(?:" + [...kinds].join("|") + ")_[0-9a-f]{6,}",
    "iu",
  );
}
export function restore(text: string, known: Entry[], required = true) {
  const byToken = new Map(known.map((e) => [e.token, e]));
  const spans: Span[] = [];
  const remaining = text.replace(
    /\[\[[A-Z]+_[0-9A-F]{12}\]\]/g,
    (token: string, start: number) => {
      const entry = byToken.get(token);
      if (!entry) throw Error("Marqueur inconnu ou issu d’une autre mission.");
      spans.push({
        start,
        end: start + token.length,
        entry: { ...entry, token: entry.value },
      });
      return "";
    },
  );
  if (/\[\[|\]\]/.test(remaining) || damagedMarker(known).test(remaining))
    throw Error("Marqueur incomplet ou modifié. Corrigez le livrable.");
  if (required && !spans.length)
    throw Error("Aucun marqueur reconnu dans ce livrable.");
  return spans;
}
const names: Record<string, string> = {
  EMAIL: "E-mail",
  TEL: "Téléphone",
  IBAN: "IBAN",
  TVA: "TVA",
  SIRET: "SIRET",
  SIREN: "SIREN",
  ORG: "Société",
  PER: "Personne",
  LOC: "Lieu",
  ADR: "Adresse",
  DOB: "Date de naissance",
  EMP: "Matricule",
  NIR: "N° de sécurité sociale",
  REF: "Référence",
  NOM: "Nom de famille",
  LIBRE: "Valeur",
};
export const kindName = (kind: string) => names[kind] ?? kind;
// Readable on-screen names such as "Personne 1". Exports keep the tokens.
export function labels(entries: Entry[]) {
  const seen = new Map<string, number>();
  const names = new Map(
    entries
      .filter((e) => e.kind !== "NOM")
      .map((e) => {
        const n = (seen.get(e.kind) ?? 0) + 1;
        seen.set(e.kind, n);
        return [e.token, kindName(e.kind) + " " + n];
      }),
  );
  // A surname takes the name of its person: "Personne 4 (nom)".
  for (const e of entries)
    if (e.kind === "NOM") {
      const person = names.get("[[PER_" + e.token.slice(6));
      names.set(e.token, person ? person + " (nom)" : kindName(e.kind));
    }
  return names;
}
const ordinary = new Set(
  (
    "Le La Les Un Une Des Ce Cet Cette Ces Il Elle Ils Elles Nous Vous Je On " +
    "Au Aux Du De Et Ou Mais Donc Car Pour Par Dans Sur Sous Avec Sans Selon " +
    "Entre Vers Chez Depuis Pendant Après Avant Lors Ainsi Enfin Cependant " +
    "Monsieur Madame Mademoiselle Maître Mme Mlle Objet Note Exercice Article " +
    "Annexe Contact Signé Fait Total Bilan Rapport Société Contrat Client " +
    "Direction Conseil France Paris Euro Euros"
  ).split(" "),
);
// Capitalised words inside a sentence that no rule caught, such as a project
// or client name. Advisory only: the user confirms or dismisses each one.
export function suggest(text: string, entries: Entry[]) {
  const found = new Set<string>();
  const covered: [number, number][] = [];
  for (const e of entries)
    for (
      let i = text.indexOf(e.value);
      i !== -1;
      i = text.indexOf(e.value, i + 1)
    )
      covered.push([i, i + e.value.length]);
  // A word may be compound: "Marchetti-Rousseau", "Jean-Baptiste".
  const word = "[A-ZÀ-ÖØ-Þ][\\p{Ll}'’]{2,}(?:-[A-ZÀ-ÖØ-Þ]?[\\p{Ll}'’]+)*";
  const re = new RegExp(`(?<![\\p{L}\\d'’-])${word}(?: ${word})*`, "gu");
  for (const m of text.matchAll(re)) {
    const before = text.slice(0, m.index);
    let words = m[0].split(" ");
    // A sentence's first word is capitalised anyway: judge only the next ones.
    // After a colon, two capitalised words are rather a name: "Contact :
    // Margaux Villeneuve", unlike a table heading such as "Désignation Montant".
    const colon = /:\s*$/.test(before) && words.length > 1;
    if (
      /(^|[\n.!?:;—–•(«"])\s*$/.test(before) &&
      (!colon || ordinary.has(words[0]))
    )
      words = words.slice(1);
    words = words.filter((w) => !ordinary.has(w));
    if (!words.length) continue;
    const value = words.join(" ");
    const at = m[0].indexOf(value);
    if (at === -1) continue;
    const start = m.index + at;
    const end = start + value.length;
    if (covered.some(([a, b]) => start < b && end > a)) continue;
    found.add(value);
    if (found.size >= 20) break;
  }
  return [...found];
}

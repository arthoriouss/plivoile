export type Entry = { value: string; token: string; kind: string };
export type Span = {
  start: number;
  end: number;
  entry: Entry;
  // Restored from a code that had lost its brackets or gained formatting.
  loose?: boolean;
};
const cap = "[A-ZÀ-ÖØ-Þ][\\p{L}'’-]*";
// Small words inside a name: "rue de la Gare", "SCI Les Tilleuls d’Alsace".
const link = "(?:de|du|des|la|le|les|d['’]|l['’]|aux|au|et|sur|en)";
const either = (words: string) =>
  words
    .split("|")
    .map((w) => "[" + w[0].toUpperCase() + w[0] + "]" + w.slice(1))
    .join("|");
const streets = either(
  "rue|avenue|boulevard|bd|place|chemin|allée|impasse|quai|route|cours|square|passage|sentier|sente|venelle|ruelle|esplanade|promenade|parvis|hameau|lieu-dit|résidence|faubourg",
);
// A legal form or a collective name before the name itself.
const forms =
  "SCI|SNC|SCP|SCM|SELARL|SARL|SASU|SAS|EURL|GAEC|Indivision|Association|Cabinet|Société";
// A name alone on the line before a street address: the addressee.
const addressee = new RegExp(
  `(?<=^|\\n)${cap}(?: ${cap}){1,2}(?=\\n\\d{1,4}(?: ?(?:bis|ter))?,? (?:${streets}) )`,
  "gu",
);
const months =
  "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre";
// A private code shaped like "FAC-X-018" or "PAIE-X-011": capitals, then
// hyphenated parts, with at least one digit. Never a plain word.
const code =
  /(?<![\p{L}\d-])(?=[A-Z0-9-]*\d)[A-Z]{2,}[A-Z0-9]*(?:-[A-Z0-9]+){1,3}(?![\p{L}\d-])/gu;
// A trade or collective noun that opens a business name: "Moulin
// Imaginaire", "Les Jardins du Songe", "COOPÉRATIVE DES NUAGES".
const heads = (
  "Atelier Ateliers Agence Alliance Assurances Banque Boulangerie Brasserie " +
  "Brasseries Bureau Caisse Centre Clinique Compagnie Comptoir Coopérative " +
  "Domaine Éditions Entreprise Établissements Ets Fabrique Fédération " +
  "Fonderie Fondation Garage Groupe Holding Hôtel Imprimerie Institut " +
  "Jardins Laboratoire Laboratoires Librairie Maison Manufacture Menuiserie " +
  "Moulin Mutuelle Papeterie Pharmacie Restaurant Studio Syndicat " +
  "Transports Union Verrières Écritoire"
)
  .split(" ")
  .flatMap((w) => [w, w.toUpperCase()])
  .join("|");
// Common given names: one of them before a capitalised word is a person,
// "Léa Martin", "ANAÏS BEL-ORME". Words that are also common nouns are left
// out so that "Rose des Vents" or "Pierre de taille" stay ordinary text.
const given = (
  "Adam Adèle Adrien Agathe Agnès Alain Albane Alexandre Alexis Alice Aline " +
  "Amandine Amélie Anaïs André Anne Annie Antoine Arnaud Arthur Aurélie " +
  "Aurélien Axel Baptiste Bastien Benjamin Benoît Bernard Bruno Camille " +
  "Capucine Carole Caroline Cécile Céline Charles Charlotte Chloé Christian " +
  "Christine Christophe Claude Clément Coralie Corinne Cyril Damien Daniel " +
  "David Delphine Denis Didier Dominique Dylan Édouard Élise Élodie Éloïse " +
  "Emma Emmanuel Enzo Éric Estelle Étienne Eva Fabien Fabienne Fanny Fatima " +
  "Florence Florian Francis François Françoise Frédéric Gabriel Gaël Gaëlle " +
  "Georges Gérard Gilles Grégoire Guillaume Hélène Henri Hervé Hugo Ilyes " +
  "Inès Isabelle Jacques Jade Jean Jeanne Jérôme Joël Jonathan Joseph Julie " +
  "Julien Juliette Justine Karim Karine Kevin Laëtitia Laura Laure Laurence " +
  "Laurent Léa Léna Léo Léon Lina Lionel Lou Louis Louise Luc Lucas Lucie " +
  "Ludovic Lydie Maëlle Maël Manon Marc Margaux Marie Marion Martine " +
  "Mathieu Mathilde Matthieu Maxime Mehdi Mélanie Michel Michèle Mina " +
  "Mohamed Monique Muriel Nadia Nathalie Nicolas Nils Noah Noémie Nora " +
  "Océane Olivier Pascal Pascale Patrice Patricia Patrick Pauline Philippe " +
  "Quentin Raphaël Rémi Renaud Robert Romain Roxane Sabrina Sacha Samir Samuel " +
  "Sandrine Sarah Sébastien Serge Simon Solène Sophie Stéphane Stéphanie " +
  "Sylvie Théo Thibault Thibaut Thierry Thomas Timothée Valérie Victor Vincent Virginie " +
  "Xavier Yann Yannick Yasmine Yves Zoé"
)
  .split(" ")
  .flatMap((w) => [w, w.toUpperCase()])
  .join("|");
const surname = "[A-ZÀ-ÖØ-Þ][\\p{L}'’]+(?:-[A-ZÀ-ÖØ-Þ][\\p{L}'’]+)?";
const rules: [string, RegExp][] = [
  ["EMAIL", /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/giu],
  // OCR spreads an address out: "lea @ example . invalid".
  [
    "EMAIL",
    /[\w%+-]+(?:\.[\w%+-]+)* ?@ ?[\w-]+(?: ?\. ?[\w-]+)*? ?\. ?[a-z]{2,}\b/giu,
  ],
  ["IBAN", /\bFR\d{2}(?:[ \u00a0]?[A-Z0-9]){23}\b/gi],
  // OCR may glue, split or misread the groups of an IBAN, as when a frame
  // overlaps its line: "FR76 3000 4012 3400 012547853960". Fourteen digits
  // at least, so that a VAT number stays one.
  [
    "IBAN",
    /\bFR\d{2}(?=(?:[ \u00a0]?[\dOIl]){14})(?:[ \u00a0]?[\dOIl]+)+(?![\dOIl])/gu,
  ],
  // Other European IBANs: country, check digits, then groups of four.
  [
    "IBAN",
    /\b(?!FR)[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g,
  ],
  // Social security number, before SIRET which shares its digit count.
  [
    "NIR",
    /(?<!\d)(?<!\d )[0-9] ?\d{2} ?\d{2} ?(?:\d{2}|2[AB]) ?\d{3} ?\d{3}(?: ?\d{2})?(?![\d])/g,
  ],
  // A date after a birth: "née le 04/05/1990", "Date de naissance : 4 mai 1990".
  [
    "DOB",
    new RegExp(
      `(?<=(?<!\\p{L})(?:[Nn]ée?|NÉE?|[Nn]é\\(e\\)|[Nn]aissance|NAISSANCE)(?!\\p{L})[^\\n\\d]{0,25})(?:\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}|\\d{1,2}(?:er)? (?:${months}|${months.toUpperCase()}) \\d{4})`,
      "gu",
    ),
  ],
  ["TVA", /\bFR[ \u00a0]?[0-9A-Z]{2}(?:[ \u00a0]?\d){9}\b/gi],
  ["SIRET", /\b\d{3} ?\d{3} ?\d{3} ?\d{5}\b/g],
  ["SIREN", /\b\d{3} ?\d{3} ?\d{3}\b/g],
  [
    "TEL",
    /(?<!\d ?)(?:\+33[ .-]?(?:\(0\)[ .-]?)?|0)[1-9](?:[ .-]?\d{2}){4}(?!\d)/g,
  ],
  // After a label, OCR may read a digit as O, I or l: "06.00.00.00.0O".
  [
    "TEL",
    /(?<=\b(?:T[ée]l|TÉL)[\w.]*\s*:?\s*)0[1-9](?:[ .-]?[\dOIl]{2}){4}(?![\dOIl])/gu,
  ],
  [
    "SIREN",
    /(?<=\bSI ?REN\s*:?\s*)(?=(?:[ ]?[\dOIl]){9}(?![\dOIl]))(?=(?:\D*\d){6})[\dOIl]{3} ?[\dOIl]{3} ?[\dOIl]{3}/gu,
  ],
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
  ],
  [
    "PER",
    new RegExp(
      `(?<![\\p{L}])(?:${given})(?:-(?:${given}))? (?!(?:${given})\\b)${surname}`,
      "gu",
    ),
  ],
  // An initial before a surname after a signing or receiving word:
  // "préparé par N. Clairval", "Visa de A. Pluiedor".
  [
    "PER",
    new RegExp(
      `(?<=\\b(?:par|de|à|Visa|signée?|[Bb]énéficiaire|[Ss]alariée?|[Nn]om)[ :]{1,3})(?!M\\.)[A-ZÀ-ÖØ-Þ]\\. ${surname}`,
      "gu",
    ),
  ], // Below: structures of letters and notices. Each stays on one line.
  ["ORG", new RegExp(`\\b(?:${forms})(?: (?:${link} ?)*${cap}){1,4}`, "gu")],
  [
    "ORG",
    new RegExp(
      `(?<![\\p{L}])(?:(?:Les|LES) )?(?:${heads})(?: (?:${link} ?|${link.toUpperCase()} ?)*${cap}){1,3}`,
      "gu",
    ),
  ],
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
  // The same shape after a payroll label is an employee number.
  [
    "EMP",
    new RegExp(
      "(?<=\\b(?:[Mm]atricule|[Cc]ode (?:salarié|interne))[^\\n]{0,15})" +
        code.source,
      "gu",
    ),
  ],
  ["REF", code],
];
export function makeEntry(value: string, kind = "LIBRE"): Entry {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  return { value, kind, token: "[[" + kind + "_" + id + "]]" };
}
export function detect(text: string, known: Entry[] = []): Entry[] {
  if (text.includes("[[") || text.includes("]]"))
    throw Error("Le texte contient déjà des marqueurs. Utilisez Restituer.");
  const found = new Map(known.map((e) => [e.value, e]));
  // Accents may be decomposed ("e" then U+0301), as in some PDFs: the rules
  // also read the composed text, and keep the form the document holds.
  const composed = text.normalize("NFC");
  for (const source of composed === text ? [text] : [text, composed]) {
    const held = (value: string) =>
      source === text
        ? value
        : [value, value.normalize("NFD")].find((v) => text.includes(v));
    // Rules read non-breaking spaces as spaces; values keep the original
    // characters, at the same offsets, so the copy replaces them exactly.
    const plain = source.replace(/[\u00a0\u2007\u202f]/g, " ");
    const original = (m: RegExpMatchArray) =>
      source.slice(m.index, m.index! + m[0].length);
    for (const [kind, re] of rules)
      for (const m of plain.matchAll(re)) {
        let value = original(m);
        // The common words trimmed are a prefix: keep the original suffix.
        if (kind === "ORG")
          value = value.slice(m[0].length - trimLead(m[0]).length);
        const kept = held(value);
        if (!kept) continue;
        value = kept;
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
    for (const m of plain.matchAll(addressee)) {
      const value = held(original(m));
      if (!value || [...found.keys()].some((v) => v.includes(value))) continue;
      found.set(value, found.get(value) ?? makeEntry(value, "PER"));
    }
  }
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
// Where a reply cannot be restored, so that the user can find the place.
export class RestoreError extends Error {
  constructor(
    message: string,
    readonly at: number,
  ) {
    super(message);
  }
}
// A code as an AI may hand it back: brackets lost, escaped by Markdown
// ("\\[\\["), wrapped in bold or glued to a word. Only the exact kind and
// twelve-digit identifier of a vault entry restores: never a near match.
function looseMarker(known: Entry[]) {
  const kinds = [...new Set(known.map((e) => e.kind))]
    .filter((k) => /^[A-Z]+$/.test(k))
    .sort((a, b) => b.length - a.length);
  return new RegExp(
    "(?:\\\\?\\[){0,2}(?:" +
      kinds.join("|") +
      ")_[0-9A-F]{12}(?![\\p{L}\\d_])(?:\\\\?\\]){0,2}",
    "gu",
  );
}
export function restore(text: string, known: Entry[], required = true) {
  const byId = new Map(known.map((e) => [e.token.slice(2, -2), e]));
  const spans: Span[] = [];
  // Restored codes become blanks of the same length, so that what is left
  // keeps the positions of the reply.
  const remaining = !byId.size
    ? text
    : text.replace(looseMarker(known), (found: string, start: number) => {
        const entry = byId.get(found.replace(/[\\[\]]/g, ""));
        if (!entry) return found;
        spans.push({
          start,
          end: start + found.length,
          entry: { ...entry, token: entry.value },
          ...(found === entry.token ? {} : { loose: true }),
        });
        return "\u0001".repeat(found.length);
      });
  const unknown = /\[\[[A-Z]+_[0-9A-F]{12}\]\]/.exec(remaining);
  if (unknown)
    throw new RestoreError(
      "Marqueur inconnu ou issu d’une autre mission.",
      unknown.index,
    );
  const broken =
    /\[\[|\]\]/.exec(remaining) ?? damagedMarker(known).exec(remaining);
  if (broken)
    throw new RestoreError(
      "Marqueur incomplet ou modifié. Corrigez le livrable.",
      broken.index,
    );
  if (required && !spans.length)
    throw Error("Aucun marqueur reconnu dans ce livrable.");
  return spans;
}
// The values of the mission that a reply does not mention: an AI may have
// dropped a person or a company.
export function missing(spans: Span[], known: Entry[]) {
  const back = new Set(spans.map((s) => s.entry.value));
  return known.filter((e) => !back.has(e.value));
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

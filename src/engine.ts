export type Entry = { value: string; token: string; kind: string };
export type Span = { start: number; end: number; entry: Entry };
const rules: [string, RegExp][] = [
  ["EMAIL", /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/giu],
  ["IBAN", /\bFR\d{2}(?:[ \u00a0]?[A-Z0-9]){23}\b/gi],
  ["TVA", /\bFR[ \u00a0]?[0-9A-Z]{2}(?:[ \u00a0]?\d){9}\b/gi],
  ["SIRET", /\b\d{3} ?\d{3} ?\d{3} ?\d{5}\b/g],
  ["SIREN", /\b\d{3} ?\d{3} ?\d{3}\b/g],
  ["TEL", /(?<!\d)(?:\+33[ .-]?|0)[1-9](?:[ .-]?\d{2}){4}(?!\d)/g],
  [
    "ORG",
    /\b[A-ZÀ-ÖØ-Þ][\p{L}'’-]*(?: [A-ZÀ-ÖØ-Þ][\p{L}'’-]*){0,2} (?:SASU|SARL|SA|SAS|EURL|SCI)\b/gu,
  ],
  [
    "PER",
    /(?<=(?:Mme|M\.|Monsieur|Madame) )[A-ZÀ-ÖØ-Þ][\p{L}'’-]+ [A-ZÀ-ÖØ-Þ][\p{L}'’-]+/gu,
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
    for (const [value] of text.matchAll(re)) {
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
  return [...found.values()].filter((e) => text.includes(e.value));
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
export function restore(text: string, known: Entry[]) {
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
  if (!spans.length) throw Error("Aucun marqueur reconnu dans ce livrable.");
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
  LIBRE: "Valeur",
};
export const kindName = (kind: string) => names[kind] ?? kind;
// Readable on-screen names such as "Personne 1". Exports keep the tokens.
export function labels(entries: Entry[]) {
  const seen = new Map<string, number>();
  return new Map(
    entries.map((e) => {
      const n = (seen.get(e.kind) ?? 0) + 1;
      seen.set(e.kind, n);
      return [e.token, kindName(e.kind) + " " + n];
    }),
  );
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
  const re =
    /(?<![\p{L}\d'’-])[A-ZÀ-ÖØ-Þ][\p{Ll}'’-]{2,}(?: [A-ZÀ-ÖØ-Þ][\p{Ll}'’-]{2,})*/gu;
  for (const m of text.matchAll(re)) {
    const before = text.slice(0, m.index);
    let words = m[0].split(" ");
    // A sentence's first word is capitalised anyway: judge only the next ones.
    if (/(^|[\n.!?:;—–•(«"])\s*$/.test(before)) words = words.slice(1);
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

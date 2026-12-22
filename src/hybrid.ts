import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  aliases,
  amountsReader,
  civility,
  commonWords,
  endsOnForm,
  movementLead,
  fullNameOf,
  kindOff,
  linkPeople,
  makeEntry,
  maxValues,
  neverMasked,
  noPreferences,
  surnameEntry,
  type Entry,
  type Preferences,
  type Term,
} from "./engine";
import { reviewCandidates, type Candidate } from "./nlpReview";
import { cutter, fields, plausible, tabGrid, type Grid } from "./tables";

// rules: the hybrid engine is not part of this build; pending: running;
// complete: its candidates are merged; partial: it failed, rules only;
// cancelled: the user stopped it, rules only.
export type Analysis =
  "rules" | "pending" | "complete" | "partial" | "cancelled";

// The local engine before any document: absent from this build, loading
// its model, ready, or unable to start.
export type Engine = "absent" | "warming" | "ready" | "failed";

// Only the desktop app can host the local engine.
export const hybridPossible = () => isTauri();

let expected: Promise<boolean> | undefined;
/** Whether this build ships a local engine; asked once per session. */
export function engineExpected() {
  expected ??= invoke<boolean>("local_engine_expected").then(
    (value) => value === true,
    // A build that cannot answer may still ship an engine: report a
    // partial analysis rather than quietly fall back to the rules.
    () => true,
  );
  return expected;
}

/** Start and load the local engine, so the first document does not wait. */
export async function warmEngine(): Promise<Engine> {
  if (!(await engineExpected())) return "absent";
  return invoke("warm_local_engine").then(
    () => "ready",
    () => "failed",
  );
}

/** Stop the running analysis; its worker is killed and must warm again. */
export async function cancelHybrid() {
  await invoke("cancel_local_analysis").catch(() => undefined);
}

// The engine takes at most 100,000 characters a request; smaller pieces
// keep each one well inside its time limit.
const pieceSize = 50_000;

/** Cut a text into pieces of at most `size`, at line ends where possible. */
export function pieces(text: string, size = pieceSize): [number, number][] {
  const out: [number, number][] = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      // A value never spans a line; a line longer than a piece is cut at a
      // space, and never inside a surrogate pair.
      const line = text.lastIndexOf("\n", end - 1);
      const space = text.lastIndexOf(" ", end - 1);
      if (line > start) end = line + 1;
      else if (space > start) end = space + 1;
      else if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    out.push([start, end]);
    start = end;
  }
  return out;
}

/** Candidates of the local engine, one request per piece of the text. */
export async function analyzeHybrid(
  text: string,
  current: () => boolean = () => true,
): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (const [start, end] of pieces(text)) {
    if (!current()) throw Error("Analyse approfondie annulée.");
    const part = text.slice(start, end);
    const response = await invoke<unknown>("analyze_local", { text: part });
    for (const c of reviewCandidates(part, response))
      found.push({ ...c, start: c.start + start, end: c.end + start });
  }
  return found;
}

// GLiNER places are mostly false positives on accounting documents (45 of
// 50 in the FP32 benchmark): offer them for confirmation instead.
const modelOnly = (c: Candidate) =>
  c.sources.every((s) => s === "gliner-multi-v21");

// Generic words of contracts and ledgers: never a name on their own, even
// in capitals ("PRESTATAIRE", "Établissement secondaire").
const generic = new Set(
  (
    "le la les l un une des du de d cabinet client clients fournisseur " +
    "fournisseurs prestataire bénéficiaire salarié salariée individu personne " +
    "responsable établissement secondaire principal siège société entreprise " +
    "crédit débit tva intracommunautaire compte général auxiliaire tiers " +
    "associé associée mandataire signataire destinataire expéditeur " +
    // Pronouns and titles stand for a person but are not one.
    "il elle ils elles lui eux je tu nous vous on moi toi leur celui celle " +
    "ceux celles madame monsieur mademoiselle président présidente " +
    "directeur directrice gérant gérante administrateur administratrice " +
    "commissaire comptable expert experte trésorier trésorière secrétaire " +
    "dirigeant dirigeante actionnaire général générale délégué déléguée " +
    "conseil conseiller conseillère unique seul seule personnel agence " +
    "direction service services équipe collaborateur collaboratrice " +
    "employé employée employés salariés filiale groupe holding bureau " +
    "assemblée associés commissaires comptes aux au et " +
    // The parties a contract names by their role.
    "partie parties contractant contractante contractants cédant cédante " +
    "cédants cédantes cessionnaire cessionnaires bailleur bailleresse " +
    "bailleurs preneur preneuse preneurs locataire locataires acquéreur " +
    "acquéreuse acquéreurs acheteur acheteuse acheteurs vendeur vendeuse " +
    "vendeurs prêteur prêteuse prêteurs emprunteur emprunteuse emprunteurs " +
    "garant garante garants caution cautions bénéficiaires prestataires " +
    "mandant mandante mandants mandataires souscripteur souscripteurs " +
    "apporteur apporteurs franchiseur franchisé concédant concessionnaire " +
    "licencié sous-traitant sous-traitants employeur particulier particuliers"
  ).split(" "),
);
const words = (value: string) =>
  value
    .toLowerCase()
    .split(/[\s'’]+/)
    .filter(Boolean);
const birth = /(?<!\p{L})(?:née?|né\(e\)|naissance)(?!\p{L})[^\n\d]{0,25}$/iu;

// What the model alone proposes is only shown to the reviewer when it is a
// place, a date without a birth context, or a name without any capital.
function advisory(text: string, c: Candidate) {
  if (!modelOnly(c)) return false;
  const value = text.slice(c.start, c.end);
  if (c.kind === "LOC") return true;
  if (c.kind === "DOB") return !birth.test(text.slice(0, c.start));
  return (c.kind === "PER" || c.kind === "ORG") && !/\p{Lu}/u.test(value);
}
// An article alone is never a value, whatever proposed it: "Le" at the start
// of a sentence would otherwise mask every "le" of the document.
const articles = new Set("le la les l un une des du de d".split(" "));
// A name or a place made only of generic words is not a value at all, nor a
// place without any capital ("le", "la direction", "Le", "La Direction").
const genericName = (text: string, c: Candidate) => {
  const value = text.slice(c.start, c.end);
  if (words(value).every((w) => articles.has(w))) return true;
  if (!modelOnly(c)) return false;
  if (c.kind === "LOC")
    return !/\p{Lu}/u.test(value) || words(value).every((w) => generic.has(w));
  return (
    (c.kind === "PER" || c.kind === "ORG") &&
    words(value).every((w) => generic.has(w))
  );
};
function occurrences(text: string, value: string) {
  const found: [number, number][] = [];
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1))
    found.push([i, i + value.length]);
  return found;
}

// Two intervals that overlap without one containing the other cannot both be
// replaced; locate() would refuse the whole document.
const crossing = ([a, b]: [number, number], [c, d]: [number, number]) =>
  a < d && c < b && !(a <= c && d <= b) && !(c <= a && b <= d);

// A field label is not a value: "IBAN" alone, or the "SIREN " before one.
const fieldLabel =
  /^(?:IBAN|BIC|SWIFT|SIRET|SIREN|TVA|RCS|NIR|N°|Tél\.?|Téléphone|E-?mail|Courriel)$/iu;
const leadingLabel =
  /^(?:IBAN|BIC|SIRET|SIREN|TVA|RCS|NIR|N°|Tél\.?|Téléphone)\s*:?\s+/iu;
const numeric = new Set(["IBAN", "SIRET", "SIREN", "TVA", "TEL", "NIR"]);

/** The part of a candidate worth protecting, or null for a bare label. */
export function trimCandidate(text: string, c: Candidate): Candidate | null {
  let start = c.start;
  const value = () => text.slice(start, c.end);
  // Any kind but a person: a reference proposed as "SIREN 848 316 709"
  // would otherwise swallow the SIREN the rules found, label included.
  const label = c.kind === "PER" ? null : leadingLabel;
  const prefix =
    (label && label.exec(value())) ??
    (c.kind === "PER" ? civility.exec(value()) : null);
  if (prefix) start += prefix[0].length;
  // "Règlement Brume SAS" is the payment of Brume SAS: one company, one code.
  if (c.kind === "ORG" || c.kind === "PER") start += movementLead(value());
  const rest = value();
  if (fieldLabel.test(rest)) return null;
  if (numeric.has(c.kind) && (rest.match(/\d/g)?.length ?? 0) < 2) return null;
  const kind = c.kind === "PER" && endsOnForm(rest) ? "ORG" : c.kind;
  return { ...c, start, kind };
}

export type Merge = {
  entries: Entry[];
  hints: string[];
  // The kind the engine gave each hint: a person stays a person.
  hinted: Term[];
  dropped: number;
  // Values of a kind the settings leave out: offered for confirmation.
  withheld: Term[];
};

// The model reads a table as running text, so it may join two cells or take
// a journal code for a name. Keep the parts that still look like the kind,
// and nothing it alone finds under a title such as "Journal" or "Emploi".
function withinCells(text: string, candidates: Candidate[], grid: Grid) {
  const cut = cutter(text, grid);
  const nameless = fields(text, grid).filter((f) => f.kind === null);
  const titled = new Map(nameless.map((f) => [f.start, f.end]));
  const starts = [...titled.keys()].sort((a, b) => a - b);
  const unnamed = (c: Candidate) => {
    let low = 0;
    let high = starts.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= c.start) low = middle + 1;
      else high = middle;
    }
    return low > 0 && c.end <= titled.get(starts[low - 1])!;
  };
  return candidates
    .flatMap((c) => {
      const parts = cut(c.start, c.end);
      if (parts.length < 2) return [c];
      return parts
        .filter(([a, b]) => plausible(c.kind, text.slice(a, b)))
        .map(([start, end]) => ({ ...c, start, end }));
    })
    .filter((c) => !modelOnly(c) || !unnamed(c));
}

/** Add hybrid candidates to the rule entries of one document. */
export function mergeCandidates(
  text: string,
  entries: Entry[],
  candidates: Candidate[],
  mission: Entry[] = [],
  limit = maxValues,
  prefs: Preferences = noPreferences,
  grid: Grid = tabGrid(text),
): Merge {
  let result = [...entries];
  const values = new Set(entries.map((e) => e.value));
  const taken = entries.flatMap((e) => occurrences(text, e.value));
  const hints: string[] = [];
  const hinted: Term[] = [];
  const withheld: Term[] = [];
  let dropped = 0;
  const amounts = amountsReader(text);
  // Agreement between detectors first, then the longest span.
  const ordered = withinCells(text, candidates, grid).sort(
    (x, y) =>
      y.sources.length - x.sources.length ||
      y.end - y.start - (x.end - x.start) ||
      x.start - y.start,
  );
  for (const found of ordered) {
    const candidate = trimCandidate(text, found);
    if (!candidate) continue;
    const value = text.slice(candidate.start, candidate.end);
    if (
      !value.trim() ||
      value !== value.trim() ||
      value.includes("\n") ||
      values.has(value)
    )
      continue;
    if (genericName(text, candidate)) continue;
    if (candidate.kind === "SIREN" && amounts(candidate.start, candidate.end))
      continue;
    const known = mission.find((e) => e.value === value);
    // The settings: a value left visible is dropped, a left-out kind is
    // only offered. The mission's values stay masked whatever they say.
    if (!known && neverMasked(prefs, value)) continue;
    if (!known && kindOff(prefs, candidate.kind)) {
      if (!withheld.some((w) => w.value === value))
        withheld.push({ value, kind: candidate.kind });
      continue;
    }
    if (
      advisory(text, candidate) ||
      (modelOnly(candidate) && commonWords(text, value))
    ) {
      if (!hints.includes(value)) {
        hints.push(value);
        hinted.push({ value, kind: candidate.kind });
      }
      continue;
    }
    const spans = occurrences(text, value);
    if (spans.some((s) => taken.some((t) => crossing(s, t)))) {
      dropped++;
      continue;
    }
    if (result.length >= limit) {
      dropped++;
      continue;
    }
    // A surname alone shares the marker code of its one full name.
    const full =
      candidate.kind === "PER" && !value.includes(" ")
        ? fullNameOf([...mission, ...result], value)
        : undefined;
    result.push(
      known ??
        (full
          ? surnameEntry(full, value, [...mission, ...result])
          : makeEntry(value, candidate.kind)),
    );
    values.add(value);
    taken.push(...spans);
  }
  result = linkPeople(result, [...mission, ...entries]);
  // Full names found by the engine also cover "Mme Vasseur" further on.
  for (const alias of aliases(text, [...mission, ...result])) {
    if (values.has(alias.value) || result.length >= limit) continue;
    const known = mission.find((e) => e.value === alias.value);
    if (!known && neverMasked(prefs, alias.value)) continue;
    const spans = occurrences(text, alias.value);
    if (spans.some((s) => taken.some((t) => crossing(s, t)))) continue;
    result.push(known ?? alias);
    values.add(alias.value);
    taken.push(...spans);
  }
  return {
    entries: result,
    hints: hints.filter((h) => !values.has(h)),
    hinted: hinted.filter((h) => !values.has(h.value)),
    dropped,
    withheld: withheld.filter(
      (w) =>
        !values.has(w.value) &&
        !occurrences(text, w.value).every(([a, b]) =>
          taken.some(([c, d]) => c <= a && b <= d),
        ),
    ),
  };
}

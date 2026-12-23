import {
  columnKind,
  cutter,
  fields,
  plausible,
  tabGrid,
  type Grid,
} from "./tables";
export type Entry = { value: string; token: string; kind: string };
// Bounds that stop a document rather than freeze the computer: far above an
// annual report (about 3,400 characters a page), far below what a crafted
// file could unpack.
/** Largest text of one document, about 800 dense pages. */
export const maxText = 3_000_000;
/** Most values one document, mission or vault may hold. */
export const maxValues = 20_000;
/** Most occurrences of protected values in one text. */
export const maxHits = 300_000;
export const tooLong = "plus de 3 millions de caractères : découpez-le.";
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
// "La SCI du Vieux Moulin": the form opens the name, the article is no name.
const article = "(?:La|LA|Le|LE|Les|LES|Une|UNE|Un|UN|Cette|CETTE)";
// A name alone on the line before a street address: the addressee.
const addressee = new RegExp(
  `(?<=^|\\n)${cap}(?: ${cap}){1,2}(?=\\n\\d{1,4}(?: ?(?:bis|ter))?,? (?:${streets}) )`,
  "gu",
);
const months =
  "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre";
// Words that open a line of accounts or a paragraph, never a surname or a
// town: "A. Charges Externes" is a numbered heading, "Total Actif" a row.
const headings = (
  "Achat Acompte Actif Affaire Amortissement Annexe Article Assurance " +
  "Autre Banque Bénéfice Bilan Brut Budget Caisse Capital Capitaux Charge " +
  "Chiffre Client Compte Comptabilité Contrat Cotisation Créance Date " +
  "Dépréciation Dette Disponibilité Dotation Échéance Emprunt Engagement " +
  "Excédent Exercice Exploitation Externe Facture Financement Fiscalité " +
  "Fonctionnement Fournisseur Frais Gestion Honoraire Immobilisation Impôt " +
  "Investissement Loyer Madame Maître Marge Mme Monsieur Montant Net Note " +
  "Objet Page Passif Perte Personnel Prestation Prime Produit Provision " +
  "Rapport Rémunération Report Réserve Résultat Salaire Service Situation " +
  "Société Solde Sous-Total Stock Structure Subvention Taxe Total " +
  "Trésorerie Valeur Variation Vente"
)
  .split(" ")
  .flatMap((w) => [w, w.toUpperCase()])
  .join("|");
const notHeading = `(?!(?:${headings})[sSxX]?(?![\\p{L}'’-]))`;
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
let givenNames: Set<string> | undefined;
/** Whether a word is one of the common given names above, in any case. */
export function isGivenName(word: string) {
  givenNames ??= new Set(given.split("|").map((w) => w.toLowerCase()));
  return givenNames.has(word.toLowerCase());
}
// A surname may continue through lower-case particles or across a
// single line break immediately after its hyphen.
const surnameSuffix =
  "(?:[-‐‑](?:de|du|des|le|la|les|aux|en|sur|sous|et|DE|DU|DES|LE|LA|LES|AUX|EN|SUR|SOUS|ET))?[-‐‑](?:\\r?\\n" +
  notHeading +
  ")?[A-ZÀ-ÖØ-Þ][\\p{L}'’]+";
const surname = "[A-ZÀ-ÖØ-Þ][\\p{L}'’]+(?:" + surnameSuffix + "){0,3}";
// Field labels are case-insensitive in ordinary, title and uppercase forms.
// Keep the value case-sensitive and stay on one line.
const variants = (list: string) => either(list) + "|" + list.toUpperCase();
const personField = variants(
  "nom|nom et prénom|prénom et nom|salarié|salariée|employé|employée|collaborateur|collaboratrice|signataire|bénéficiaire|mandataire|gérant|gérante|associé|associée|dirigeant|dirigeante",
);
const upper = "[A-ZÀ-ÖØ-Þ]";
const namePart = upper + "[\\p{L}’']+(?:-" + upper + "[\\p{L}’']+)*";
const nameEnding = "(?![\\p{L}\\d’'-])";
const titled =
  "Mme\\.?|Mlle\\.?|M\\.|Monsieur|Madame|Dr\\.?|Maître|MME|MONSIEUR|MADAME";
const missingName =
  "(?:[Nn]on (?:[Rr]enseigné|[Cc]ommuniqué|[Dd]isponible)|NON (?:RENSEIGNÉ|COMMUNIQUÉ|DISPONIBLE))";
const fullName =
  "(?!" +
  missingName +
  ")(?!(?:" +
  titled +
  ") )(?:" +
  upper +
  "\\.|" +
  namePart +
  ") (?:de [lL]a |DE LA |de |du |des |DE |DU |DES )?" +
  surname +
  nameEnding;
// A payroll identifier can start with digits. Keep a plain year or an
// unlabelled sequence out of this rule.
const payrollLabel = variants(
  "matricule|matricule salarié|matricule interne|matricule de paie|matricule de la paie|code salarié|code interne|code personnel|identifiant salarié|identifiant du salarié|identifiant employé|identifiant interne|identifiant RH|matricule RH|code RH",
);
const payrollId =
  /(?=[A-Z0-9-]{3,30}(?![A-Z0-9-]))(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]+(?:-[A-Z0-9]+){0,3}(?![\p{L}\d/-])/gu;
// Address words can contain a single OCR digit between letters. Keep the
// original spelling and require a numbered street before accepting them.
const roadWord = upper + "[\\p{L}’'-]*(?:\\d\\p{L}[\\p{L}’'-]*)?";
const roadLink =
  "(?:(?:de|du|des|la|le|les|aux|au|et|sur|en|DE|DU|DES|LA|LE|LES|AUX|AU|ET|SUR|EN) ){0,3}(?:[dlDL]['’])?";
const roadName = roadLink + roadWord + "(?: " + roadLink + roadWord + "){0,3}";
const postalAddress = new RegExp(
  "\\b\\d{1,4}(?: ?(?:bis|ter|BIS|TER))?,? (?:" +
    streets +
    "|" +
    streets.toUpperCase() +
    ") " +
    roadName +
    "(?:, (?:\\d{5} )?" +
    cap +
    "(?: " +
    cap +
    "){0,2})?",
  "gu",
);
// "av." and "bd" name a street by themselves. "R." is also an initial,
// "ch." charges and "pl." a plan: these need "des", "du"… or a field label.
const clearStreet = variants("av|bd|bld|rte");
const vagueStreet = variants("ch|pl|imp|all|r|sq");
const streetCue =
  "(?<=(?<!\\p{L})(?:[Aa]dresse|ADRESSE|[Ss]iège|SIÈGE|[Dd]omicile|DOMICILE|[Dd]omiciliée?|[Dd]emeurant|[Hh]abite)(?!\\p{L})[^\\n\\d]{0,30})";
const streetLink = "(?:(?:de|du|des|aux|DE|DU|DES|AUX) |[dl]['’])";
const city = "(?:(?:Le|La|Les|LE|LA|LES) )?" + namePart + nameEnding;
const phone =
  /(?<!\d ?)(?:(?:\+|00[ .-]?)33[ .-]?(?:\(0\)[ .-]?)?|0)[1-9](?:[ .-]?\d{2}){4}(?!\d)/g;
const titledPerson = new RegExp(
  "(?<=(?<!\\p{L})(?:(?:" +
    personField +
    ")[ \\t]{0,4}[:=][ \\t]{0,4}|(?:" +
    titled +
    ") ))" +
    fullName,
  "gu",
);
// A payment card: groups of four, 4-6-5 for American Express, or no separator.
// `isCard` then asks for a label or a check digit.
const cardNumber =
  /(?<![\p{L}\d]|\d[-/.,])[2-6]\d{3}(?:[ .-]\d{4}[ .-]\d{4}[ .-]\d{4}|[ .-]\d{6}[ .-]\d{5}|\d{9,15})(?!\d|[.,]\d)/gu;
const cardLabel =
  /(?<!\p{L})(?:carte(?: n[°º])?[ \t:(]{0,4}|(?:cartes? (?:bancaire|bleue|visa|mastercard|de (?:cr[ée]dit|d[ée]bit|paiement))|(?:num[ée]ro|n[°º]) (?:de )?(?:la )?carte|CB|visa|mastercard|maestro|american express|amex)(?!\p{L})(?:(?!vitale|identit[ée]|grise|IBAN|RIB|compte|SIRET|SIREN|NIR|s[ée]curit[ée])[^\d\n]){0,40})$/iu;
/** The number of a common card network, with its check digit. */
export function cardValid(value: string) {
  const digits = value.replace(/\D/g, "");
  return (
    /^(?:(?:4\d|5[1-5]|2[2-7]|35|62|65)\d{14}|6011\d{12}|3[47]\d{13})$/.test(
      digits,
    ) && luhn(digits)
  );
}
// Without a label, a longer row of four-digit groups is an IBAN or a row of
// account codes, whatever its check digit.
function isCard(plain: string, start: number, value: string) {
  const before = plain.slice(Math.max(0, start - 60), start);
  return (
    cardLabel.test(before) ||
    (cardValid(value) &&
      !/(?:^|[^\d/.-])[\p{L}\d]{2}\d{2}[ .-]$/u.test(before) &&
      !/^[ .-]\d{4}(?!\d)/.test(plain.slice(start + value.length)))
  );
}
// A page may wrap these values over two lines: "06 94 12\n05 33",
// "Maître Alba\nFictive", "8 rue\nNeuve". See `rulesOnly`.
const wrapping: [string, RegExp][] = [
  ["TEL", phone],
  ["ADR", postalAddress],
  ["PER", titledPerson],
  ["CARTE", cardNumber],
  ["IBAN", /\bFR\d{2}(?: ?[A-Z0-9]{4}){5} ?[A-Z0-9]{3}(?![A-Z0-9])/g],
  ["TVA", /\bFR ?[0-9A-Z]{2}(?: ?\d{3}){3}(?! ?\d)/g],
  ["SIRET", /(?<!\d ?)\d{3} ?\d{3} ?\d{3} ?\d{5}(?! ?\d)/g],
  ["SIREN", /(?<!\d ?)\d{3} ?\d{3} ?\d{3}(?! ?\d)/g],
];
// Words that end a line before what completes it: "17000 La\nRochelle".
const dangling =
  /(?:^|[ ,'’-])(?:La|Le|Les|LA|LE|LES|Saint|Sainte|SAINT|SAINTE)$/u;
// A number wrapped over two lines is a phone number only near its label.
const phoneCue =
  /(?<!\p{L})(?:t[ée]l|téléphone|phone|portable|mobile|fax|contact|joindre|appel)/iu;
// Wrapped digits alone could be two rows of amounts: these numbers need their
// label just before, on the same line.
const wrapCues: Record<string, RegExp> = {
  CARTE: cardLabel,
  SIRET: /(?<!\p{L})SIRET(?!\p{L})[^\d\n]{0,40}$/iu,
  SIREN:
    /(?<!\p{L})(?:SIREN|R\.?C\.?S\.?|immatriculée?)(?!\p{L})[^\d\n]{0,40}$/iu,
};
/** The check digit of a SIREN or a SIRET. */
export function luhn(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}
// PDF text can part two columns with one space: "1 284 500 413 250 871 250"
// is a row of amounts, not a company number.
const digitRun = /\b\d{1,3}(?: \d{3}){3,}\b/g;
/**
 * The spans of long runs of digit groups, and the company numbers they hold.
 * One without its label must open or close the run and pass its check digit.
 */
function numberRuns(plain: string) {
  return [...plain.matchAll(digitRun)].map((m) => {
    const start = m.index;
    const end = start + m[0].length;
    const sirens = [
      /^\d{3} \d{3} \d{3}(?= )/.test(m[0]) && start,
      end - 11,
    ].filter(
      (at): at is number =>
        at !== false &&
        (luhn(plain.slice(at, at + 11).replace(/ /g, "")) ||
          wrapCues.SIREN.test(plain.slice(Math.max(0, at - 60), at))),
    );
    return { start, end, sirens };
  });
}
/** Tells whether a span read as a SIREN only joins neighbouring amounts. */
export function amountsReader(text: string) {
  const runs = numberRuns(text.replace(/[\u00a0\u2007\u202f]/g, " "));
  return (start: number, end: number) => {
    // Runs are in order: the last one that starts at or before the span.
    let low = 0;
    let high = runs.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (runs[middle].start <= start) low = middle + 1;
      else high = middle;
    }
    const run = runs[low - 1];
    return !!run && end <= run.end && !run.sirens.includes(start);
  };
}
// A line after a name that holds a function, not the rest of the name.
const role =
  /^(?:Directeur|Directrice|Gérant|Gérante|Président|Présidente|Avocat|Avocate|Associé|Associée|Expert|Experte|Comptable|Responsable|Secrétaire|Trésorier|Trésorière|Commissaire|Notaire|Huissier|Assistant|Assistante|Chargé|Chargée|Juriste|Fondateur|Fondatrice|Administrateur|Administratrice|Mandataire|Liquidateur|Salarié|Salariée|Cadre|Chef|Conseiller|Conseillère)$/u;
const unlabelledSiren = /\b\d{3} ?\d{3} ?\d{3}\b/g;
const labelledPhone =
  /(?<=\b(?:mobile|portable|contact|fax|t[ée]l(?:[ée]phone)?|joindre|appel)[^\d\r\n]{0,18})0[1-9](?:[ .-]?[\dOIl]{2}){4}(?![\p{L}\d])/giu;
const rules: [string, RegExp][] = [
  // Match the original Unicode spelling, including combining marks. A suffix
  // match would otherwise leave part of the local name visible in the copy.
  [
    "EMAIL",
    /(?<![\p{L}\p{M}\d_.%+-])[\p{L}\p{M}\d_.%+-]+(?:['’][\p{L}\p{M}\d_.%+-]+)*@[\p{L}\p{M}\d_.-]+\.\p{L}[\p{L}\p{M}]+/gu,
  ],
  // A line break immediately after @ is unambiguous. Keep it in the
  // protected value so that exact restoration preserves the original.
  [
    "EMAIL",
    /(?<![\p{L}\p{M}\d_.%+-])[\p{L}\p{M}\d_.%+-]+(?:['’][\p{L}\p{M}\d_.%+-]+)*@[ \t]{0,4}\r?\n[ \t]{0,4}[\p{L}\p{M}\d_.-]+\.\p{L}[\p{L}\p{M}]+/gu,
  ],
  // OCR spreads an address out: "lea @ example . invalid".
  [
    "EMAIL",
    /(?<![\p{L}\p{M}\d_%+-])[\p{L}\p{M}\d_%+-]+(?:[.'’][\p{L}\p{M}\d_%+-]+)* ?@ ?[\p{L}\p{M}\d_-]+(?: ?\. ?[\p{L}\p{M}\d_-]+)*? ?\. ?\p{L}[\p{L}\p{M}]+(?![\p{L}\p{M}\d_-]|\.[\p{L}\d])/gu,
  ],
  ["IBAN", /\bFR\d{2}(?:[ \u00a0]?[A-Z0-9]){23}\b/gi],
  // An explicitly labelled French IBAN may use its printed six groups of four and a final group of three.
  // Keep the label requirement because hyphens also occur in ordinary text.
  [
    "IBAN",
    /(?<=\bIBAN[ \t]{0,4}:?[ \t]{0,4})FR\d{2}(?:-[A-Z0-9]{4}){5}-[A-Z0-9]{3}(?![A-Z0-9-])/gi,
  ],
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
  // Before the social security number, which a 15-digit card also fits.
  ["CARTE", cardNumber],
  // A compact 0033 number has thirteen digits and also fits the broad NIR rule.
  ["TEL", phone],
  // Social security number, before SIRET which shares its digit count.
  [
    "NIR",
    /(?<!\d)(?<!\d )[0-9] ?\d{2} ?\d{2} ?(?:\d{2}|2[AB]) ?\d{3} ?\d{3}(?: ?\d{2})?(?![\d])/g,
  ],
  [
    "NIR",
    /(?<=(?<![\p{L}\d_])(?:NIR(?:PP)?|s[ée]curit[ée][ \t]+sociale|n[°º][ \t]*(?:de[ \t]+)?(?:s[ée]cu|SS))[ \t]{0,4}:?[ \t]{0,4})[12][ .-]\d{2}[ .-]\d{2}[ .-](?:\d{2}|2[AB])[ .-]\d{3}[ .-]\d{3}(?:[ .-]\d{2})?(?!\d)/giu,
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
  // Punctuation in grouped company identifiers needs an explicit label.
  [
    "TVA",
    /(?<=\bTVA(?:[ \t]+intracommunautaire)?[ \t]{0,4}:?[ \t]{0,4})FR[ .-]?[0-9A-Z]{2}(?:[ .-]\d{3}){3}\b/gi,
  ],
  [
    "SIRET",
    /(?<=\bSIRET[ \t]{0,4}(?:n[°º][ \t]{0,4})?:?[ \t]{0,4})\d{3}[ .-]\d{3}[ .-]\d{3}[ .-]\d{5}\b/gi,
  ],
  [
    "SIREN",
    /(?<=\bSIREN[ \t]{0,4}(?:n[°º][ \t]{0,4})?:?[ \t]{0,4})\d{3}[ .-]\d{3}[ .-]\d{3}\b/gi,
  ],
  ["SIRET", /\b\d{3} ?\d{3} ?\d{3} ?\d{5}\b/g],
  ["SIREN", unlabelledSiren],
  // After a label, OCR may read a digit as O, I or l: "06.00.00.00.0O".
  [
    "TEL",
    /(?<=\b(?:T[ée]l|TÉL)[\w.]*\s*:?\s*)0[1-9](?:[ .-]?[\dOIl]{2}){4}(?![\dOIl])/gu,
  ],
  [
    "SIREN",
    /(?<=\bSI ?REN\s*:?\s*)(?=(?:[ ]?[\dOIl]){9}(?![\dOIl]))(?=(?:\D*\d){6})[\dOIl]{3} ?[\dOIl]{3} ?[\dOIl]{3}/gu,
  ],
  // Only accept one uncertain glyph near a field label. Preserve it verbatim.
  [
    "SIRET",
    /(?<=\bSI[ \t]?RET[^\d\r\n]{0,22})(?:[\dOIlSBZ]{3}[ .-]?){3}[A-Z\d]{5}(?![\p{L}\d])/giu,
  ],
  ["TEL", labelledPhone],
  // A name before its legal form, small words included: "Brasserie des
  // Tilleuls SAS". `detect` trims a leading common word.
  [
    "ORG",
    new RegExp(
      `(?<![\\p{L}\\p{M}\\d_])(?!${article} (?:${forms})\\b)${cap}(?: (?:(?:des|du|de la|d['’]|et) ?)?${cap}){0,3} (?:SASU|SARL|SA|SAS|EURL|SCI)\\b`,
      "gu",
    ),
  ],
  ["PER", titledPerson],
  // Other contact fields take initials only, to avoid ordinary headings.
  [
    "PER",
    new RegExp(
      "(?<=(?<!\\p{L})(?:" +
        variants(
          "responsable|contact|interlocuteur|interlocutrice|auteur|auteure|visa|rédacteur|rédactrice|destinataire|référent|référente|gestionnaire|conseiller|conseillère|expert|experte|comptable|vérificateur|vérificatrice|validateur|validatrice|superviseur|superviseuse|auditeur|auditrice|directeur|directrice|président|présidente|responsable de dossier|chargé de dossier|chargée de dossier",
        ) +
        ")[ \\t]{0,4}:[ \\t]{0,4})(?!M\\.)" +
        upper +
        "\\. " +
        notHeading +
        surname +
        nameEnding,
      "gu",
    ),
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
      `(?<=\\b(?:par|PAR|de|DE|à|À|Visa|VISA|signée?|[Bb]énéficiaire|[Ss]alariée?|[Nn]om)[ :]{1,3})(?!M\\.)[A-ZÀ-ÖØ-Þ]\\. ${surname}`,
      "gu",
    ),
  ], // Below: structures of letters and notices. Each stays on one line.
  // Not the titles of a table, "Société SIREN Capital".
  [
    "ORG",
    new RegExp(
      `\\b(?:${forms})(?! (?:SIREN|SIRET|IBAN)(?!\\p{L}))(?: (?:${link} ?)*${cap}){1,4}`,
      "gu",
    ),
  ],
  [
    "ORG",
    new RegExp(
      `(?<![\\p{L}])(?:(?:Les|LES) )?(?:${heads})(?: (?:${link} ?|${link.toUpperCase()} ?)*${cap}){1,3}`,
      "gu",
    ),
  ],
  // A labelled address may have a damaged street type in a scan.
  // Require a numbered line and a capitalized continuation after a comma.
  [
    "ADR",
    new RegExp(
      "(?<=\\b(?:Adresse|ADRESSE|adresse|Siège|SIÈGE|Domicile|DOMICILE)[^:\\n]{0,18}:[ \\t]{0,4})\\d{1,4} \\p{L}{2,12}(?: [\\p{L}'’-]+){2,5},\\r?\\n" +
        notHeading +
        "\\p{Lu}[\\p{L}'’-]+(?: " +
        notHeading +
        "\\p{Lu}[\\p{L}'’-]+){0,2}(?=[,.;\\n]|$)",
      "gu",
    ),
  ],
  // Common abbreviations still require a street number and a road name.
  ...[
    `\\b\\d{1,4},? (?:(?:${clearStreet})\\. |(?:${vagueStreet})\\. (?=${streetLink}))`,
    `${streetCue}\\d{1,4},? (?:${vagueStreet})\\. `,
  ].map((start): [string, RegExp] => [
    "ADR",
    new RegExp(start + `(?!${roadLink}(?!${notHeading}))` + roadName, "gu"),
  ]),
  // Keep the entire printed address when the comma and line break
  // separate a numbered street from its town. Never cross a blank line, nor
  // take the heading or the row of accounts that follows the street.
  [
    "ADR",
    new RegExp(
      "\\b\\d{1,4}(?: ?(?:bis|ter|BIS|TER))?,? (?:" +
        streets +
        "|" +
        streets.toUpperCase() +
        "|(?:" +
        clearStreet +
        ")\\.?|(?:" +
        vagueStreet +
        ")\\.?(?= " +
        streetLink +
        ")) " +
        roadName +
        "(?: (?:de|du|des|la|le|sur|en|de la|de l['’]))?,[ \\t]{0,4}\\r?\\n[ \\t]{0,4}(?:\\d{5} )?" +
        notHeading +
        city +
        "(?: " +
        notHeading +
        namePart +
        "){0,2}(?=[,.;\\n]|$)",
      "gu",
    ),
  ],
  ["ADR", postalAddress],
  [
    "LOC",
    new RegExp(
      `(?<![\\d.,])\\b\\d{5} (?!EUR\\b|Euros?\\b)${cap}(?: ${cap})?`,
      "gu",
    ),
  ],
  // A postal code in brackets after a town: "L'agence de Vannes (56000)".
  // The town is named after a place word, so an amount in brackets after a
  // heading, "Résultat (12000)", stays visible.
  [
    "LOC",
    new RegExp(
      `(?<=(?:(?<!\\p{L})(?:à|À|de|d['’]|sur|en|lès)[ \\n])${cap}(?:[ -]${cap}){0,3}\\s?\\()(?:0[1-9]|[1-8]\\d|9[0-8])\\d{3}(?=\\))`,
      "gu",
    ),
  ],
  [
    "LOC",
    new RegExp(
      "(?<=(?<!\\p{L})(?:" +
        variants(
          "fait|signé|née|né|naissance|demeurant|domicilié|domiciliée|résidant|siège social",
        ) +
        ") (?:à|À) )" +
        city,
      "gu",
    ),
  ],
  [
    "LOC",
    new RegExp(
      "(?<=(?<!\\p{L})(?:à|À) )" + city + "(?=,? (?:le|LE) \\d{1,2}\\b)",
      "gu",
    ),
  ],
  [
    "EMP",
    new RegExp(
      "(?<=(?<!\\p{L})(?:" +
        payrollLabel +
        ")(?:[ \\t]{0,4}[:=][ \\t]{0,4}|[ \\t]{1,4}))" +
        payrollId.source,
      "gu",
    ),
  ],
  [
    "REF",
    /(?<=\b(?:N°|n°|[Rr]éf\.?|RÉF\.?|[Rr]éférence|RÉFÉRENCE)[^\S\n]*:?\s*)(?=[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{3,}[A-Z0-9]/gu,
  ],
  // A file or voucher reference must contain both letters and digits.
  [
    "REF",
    /(?<=\b(?:[Dd]ossier|DOSSIER|[Pp]ièce|PIÈCE)[ \t]{0,4}:?[ \t]{0,4})(?=[A-Z0-9/-]{4,32}(?![A-Z0-9/-]))(?=[A-Z0-9/-]*[A-Z])(?=[A-Z0-9/-]*\d)[A-Z0-9]+(?:[/-][A-Z0-9]+){1,3}(?![\p{L}\d/-])/gu,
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
/**
 * Adds the lines text recognition could not read, each masked whole: a value
 * misread there is neither found nor hidden. A line already in the mission
 * keeps its code. Never subject to the detection settings.
 */
export function maskLines(lines: string[], entries: Entry[], mission: Entry[]) {
  const added: Entry[] = [];
  for (const value of new Set(lines)) {
    if (!value.trim() || entries.some((e) => e.value === value)) continue;
    added.push(
      mission.find((e) => e.value === value) ?? makeEntry(value, "LIGNE"),
    );
  }
  return [...entries, ...added];
}
// The detection settings: kinds left out, a personal dictionary of values
// always masked with their kind, and values never masked.
export type Term = { value: string; kind: string };
export type Preferences = { off: string[]; always: Term[]; never: string[] };
export const noPreferences: Preferences = { off: [], always: [], never: [] };
// The kinds the rules and the local engine produce, in the order shown.
export const detectedKinds = [
  "PER",
  "ORG",
  "ADR",
  "LOC",
  "EMAIL",
  "TEL",
  "IBAN",
  "CARTE",
  "NIR",
  "DOB",
  "TVA",
  "SIRET",
  "SIREN",
  "EMP",
  "REF",
] as const;
/** Case, accents' encoding and spacing aside, the same value. */
export const fold = (s: string) =>
  s.normalize("NFC").toLocaleLowerCase("fr").replace(/\s+/gu, " ").trim();
/** Whether a kind is left out; a surname or first name alone follows its
 * person. */
export const kindOff = (prefs: Preferences, kind: string) =>
  prefs.off.includes(kind === "NOM" || kind === "PRENOM" ? "PER" : kind);
/** Whether the settings say to leave a value visible. */
export function neverMasked(prefs: Preferences, value: string) {
  if (!prefs.never.length) return false;
  const v = fold(value);
  return prefs.never.some((n) => fold(n) === v);
}
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Every form of the dictionary terms in a text, whatever their case, as
 * whole words: "Projet Horizon" also finds "PROJET HORIZON".
 */
export function dictionaryHits(text: string, terms: Term[]): Term[] {
  const hits = new Map<string, Term>();
  for (const term of terms) {
    const words = term.value.normalize("NFC").trim().split(/\s+/u);
    if (!words[0]) continue;
    const re = new RegExp(
      "(?<![\\p{L}\\p{N}])" +
        words.map(escaped).join("[ \\u00a0]+") +
        "(?![\\p{L}\\p{N}])",
      "giu",
    );
    for (const source of new Set([text, text.normalize("NFC")]))
      for (const [found] of source.matchAll(re))
        if (text.includes(found) && !hits.has(found))
          hits.set(found, { value: found, kind: term.kind });
  }
  return [...hits.values()];
}
// Whether every place of `value` lies inside a value already protected.
function covered(text: string, value: string, entries: Entry[]) {
  const spans = entries.flatMap((e) => {
    const found: [number, number][] = [];
    for (
      let i = text.indexOf(e.value);
      i !== -1;
      i = text.indexOf(e.value, i + 1)
    )
      found.push([i, i + e.value.length]);
    return found;
  });
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1))
    if (!spans.some(([a, b]) => a <= i && i + value.length <= b)) return false;
  return true;
}
export type Detection = {
  entries: Entry[];
  // Found in a kind the settings leave out: not masked, but shown to the
  // reviewer, who protects or leaves visible each one before the export.
  withheld: Term[];
};
export function detect(
  text: string,
  known: Entry[] = [],
  prefs: Preferences = noPreferences,
  grid: Grid = tabGrid(text),
): Entry[] {
  return detectWith(text, known, prefs, grid).entries;
}

// Contextual cues for the accounting and audit presets. A role or a
// shareholding is evidence for review only, never automatic protection.
function businessReview(text: string, prefs: Preferences) {
  const terms: Entry[] = [];
  const seen = new Set<string>();
  if (
    !prefs.off.includes("REF") ||
    !prefs.off.every((k) => k === "LOC" || k === "REF")
  )
    return terms;
  const cues: [string, RegExp][] = [
    [
      "PER",
      new RegExp(
        `(?:[Ss]ignataire|[Mm]andataire|[Dd]irigeante?) +(${cap} ${cap})(?=[,.;:\\n]|$)`,
        "gu",
      ),
    ],
    [
      "ORG",
      new RegExp(
        `(?:[Ss]ociété +|[Dd]irigeante? de +|[Dd]étient +[0-9]{1,3} *% +de +)(${cap} ${cap})(?= détient |[,.;:\\n]|$)`,
        "gu",
      ),
    ],
  ];
  for (const [kind, re] of cues)
    for (const match of text.matchAll(re)) {
      const value = match[1];
      if (
        seen.has(value) ||
        neverMasked(prefs, value) ||
        /^(Non (Désigné|Renseigné)|À Confirmer)$/u.test(value) ||
        // Only filter role suggestions. Existing rules and explicit
        // dictionary decisions still protect these words independently.
        (kind === "PER" &&
          /^(?:Résultat Net|Capitaux Propres|Chiffre d['’]Affaires|Bilan Comptable|Compte Courant)$/iu.test(
            value,
          ))
      )
        continue;
      if (terms.length >= maxValues)
        throw Error("Trop de valeurs à vérifier. Découpez le document.");
      seen.add(value);
      terms.push(makeEntry(value, kind));
    }
  return terms;
}

/**
 * Rules, then the settings. The mission's values stay masked whatever the
 * settings; the dictionary wins over the rules and over the left-out kinds.
 */
export function detectWith(
  text: string,
  known: Entry[] = [],
  prefs: Preferences = noPreferences,
  grid: Grid = tabGrid(text),
): Detection {
  const terms = dictionaryHits(text, prefs.always);
  const termValues = new Set(terms.map((t) => t.value));
  const dictionary = terms.map(
    (t) => known.find((e) => e.value === t.value) ?? makeEntry(t.value, t.kind),
  );
  const ruled = rulesOnly(text, [...known, ...dictionary], grid);
  let kept: Entry[] = [];
  const withheld = businessReview(text, prefs);
  for (const e of ruled)
    if (known.includes(e) || termValues.has(e.value)) kept.push(e);
    else if (neverMasked(prefs, e.value)) continue;
    else if (kindOff(prefs, e.kind)) withheld.push(e);
    else kept.push(e);
  kept = linkPeople(kept, [...known, ...dictionary]);
  const values = new Set(kept.map((e) => e.value));
  for (const alias of aliases(text, kept))
    if (!neverMasked(prefs, alias.value)) {
      kept.push(alias);
      values.add(alias.value);
    }
  for (const alias of aliases(text, [...kept, ...withheld]))
    if (!values.has(alias.value) && !neverMasked(prefs, alias.value))
      withheld.push(alias);
  const entries = separate(
    text,
    kept.filter((e) => present(text, e.value)),
    [...known, ...dictionary],
  );
  const held = new Set(entries.map((e) => e.value));
  return {
    entries,
    withheld: withheld
      .filter(
        (e) =>
          present(text, e.value) &&
          !held.has(e.value) &&
          !covered(text, e.value, entries),
      )
      .filter((e, i, all) => all.findIndex((o) => o.value === e.value) === i)
      .map(({ value, kind }) => ({ value, kind })),
  };
}
// The rules alone: every kind, the mission's values first.
function rulesOnly(text: string, known: Entry[], grid: Grid): Entry[] {
  if (text.includes("[[") || text.includes("]]"))
    throw Error("Le texte contient déjà des marqueurs. Utilisez Restituer.");
  const found = new Map(known.map((e) => [e.value, e]));
  const wrapped = new Set<string>();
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
    const amounts = amountsReader(source);
    for (const { sirens } of numberRuns(plain))
      for (const at of sirens) {
        const value = source.slice(at, at + 11);
        if (!found.has(value)) found.set(value, makeEntry(value, "SIREN"));
      }
    for (const [kind, re] of rules)
      for (const m of plain.matchAll(re)) {
        // A raw match ending inside a decomposed letter can otherwise take
        // precedence over the complete name found on the NFC pass.
        if (
          source !== composed &&
          /\p{M}/u.test(source[m.index! + m[0].length] ?? "")
        )
          continue;
        if (kind === "SIRET" && m[0].replace(/\D/g, "").length < 13) continue;
        if (kind === "CARTE" && !isCard(plain, m.index, m[0])) continue;
        if (re === unlabelledSiren && amounts(m.index, m.index + m[0].length))
          continue;
        if (re === labelledPhone && m[0].replace(/\D/g, "").length < 9)
          continue;
        let value = original(m);
        // Apply both boundaries to the original, including non-breaking spaces.
        if (kind === "ORG") {
          const boundary = m[0].search(nextPerson);
          const company = boundary > 0 ? m[0].slice(0, boundary) : m[0];
          value = value.slice(
            company.length - trimLead(company).length,
            company.length,
          );
        }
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
        if (found.size > maxValues)
          throw Error(
            "Plus de 20 000 valeurs distinctes. Découpez le document.",
          );
      }
    // A value wrapped over two lines: the same rules read single line
    // breaks as spaces, at the same offsets. A match the first pass found
    // on one line stays as it is, unless it ends on "La" the next line
    // completes. The value keeps one space; `locate` finds it over the break.
    const lines = plain.replace(/(?<=[^\n])\n(?=[^\n])/g, " ");
    for (const [kind, re] of wrapping) {
      const single = [...plain.matchAll(re)].map(
        (m) => [m.index!, m.index! + m[0].length] as const,
      );
      const again = new RegExp(re.source, re.flags.replace("g", "") + "y");
      for (const m of lines.matchAll(re)) {
        const start = m.index!;
        let end = start + m[0].length;
        let raw = source.slice(start, end);
        const breaks = raw.split("\n").length - 1;
        if (!breaks) continue;
        // One line break at most: the match is read again up to the next.
        if (breaks > 1) {
          again.lastIndex = start;
          const cut = start + raw.indexOf("\n", raw.indexOf("\n") + 1);
          const shorter = again.exec(lines.slice(0, cut));
          if (!shorter) continue;
          end = start + shorter[0].length;
          raw = source.slice(start, end);
          if (!raw.includes("\n")) continue;
        }
        if (
          kind === "TEL" &&
          !phoneCue.test(plain.slice(Math.max(0, start - 80), start))
        )
          continue;
        const cue = wrapCues[kind];
        if (cue && !cue.test(plain.slice(Math.max(0, start - 60), start)))
          continue;
        const shorter = ([a, b]: readonly [number, number]) =>
          a === start &&
          b < end &&
          plain[b] === "\n" &&
          dangling.test(plain.slice(a, b));
        if (single.some(([a, b]) => a < end && start < b && !shorter([a, b])))
          continue;
        if (kind === "PER") {
          const after = raw.slice(raw.lastIndexOf("\n") + 1);
          if (
            after.split(/[\s'’-]+/).some((w) => role.test(w) || ordinary.has(w))
          )
            continue;
        }
        const value = held(raw.replace(/[^\S\n]*\n[^\S\n]*/g, " "));
        if (!value) continue;
        // Also for a value the project holds, or it would be left out below.
        wrapped.add(value);
        if (!found.has(value)) found.set(value, makeEntry(value, kind));
      }
    }
    for (const m of plain.matchAll(addressee)) {
      const value = held(original(m));
      if (!value || [...found.keys()].some((v) => v.includes(value))) continue;
      found.set(value, found.get(value) ?? makeEntry(value, "PER"));
    }
  }
  // A name or an address never runs from one cell into the next.
  if (grid.rows.some((row) => row.length)) {
    const cut = cutter(text, grid);
    const find = finder(text);
    for (const e of [...found.values()]) {
      if (known.includes(e) || !/^(?:PER|ORG|ADR|LOC)$/.test(e.kind)) continue;
      if (!/\s/.test(e.value) || wrapped.has(e.value)) continue;
      const spans = find(e.value).map((s) => cut(s.start, s.end));
      if (!spans.length || spans.some((parts) => parts.length < 2)) continue;
      found.delete(e.value);
      // An address or a town ends with its cell: what follows is another value.
      const parts = /^(?:ADR|LOC)$/.test(e.kind)
        ? spans[0].slice(0, 1)
        : spans[0];
      for (const [start, end] of parts) {
        const value = text.slice(start, end);
        if (!found.has(value) && plausible(e.kind, value) && !heading(value))
          found.set(value, makeEntry(value, e.kind));
      }
    }
  }
  // Cells under a title such as "Nom" or "Né(e) le".
  for (const { start, end, kind } of fields(text, grid)) {
    const value = text.slice(start, end).replace(civility, "");
    if (!kind || !value || found.has(value)) continue;
    if (kind !== "DOB" && heading(value)) continue;
    found.set(value, makeEntry(value, kind));
    if (found.size > maxValues)
      throw Error("Plus de 20 000 valeurs distinctes. Découpez le document.");
  }
  // A value the project already holds may only appear wrapped over a line
  // break here: it stays protected, unless the break separates two cells.
  let onBreak: ((value: string) => boolean) | undefined;
  const wraps = (value: string) => {
    if (!onBreak) {
      const find = finder(text);
      const cut = cutter(text, grid);
      onBreak = (v) => find(v).some((s) => cut(s.start, s.end).length < 2);
    }
    return /\s/.test(value) && onBreak(value);
  };
  return [...found.values()].filter(
    (e) => text.includes(e.value) || wrapped.has(e.value) || wraps(e.value),
  );
}
/** Whether the text holds the value, maybe wrapped over a line break. */
function present(text: string, value: string) {
  if (text.includes(value)) return true;
  if (!value.includes(" ")) return false;
  return new RegExp(value.split(" ").map(escaped).join("\\s+"), "u").test(text);
}
// An organisation followed by "et" and a full person name must not
// absorb the person into its marker. Leave trade names like "et Fils".
const nextPerson = new RegExp(
  " (?:et|ET) (?=(?:" +
    titled +
    ") |(?:" +
    given +
    ") (?!(?:" +
    given +
    ")\\b)" +
    namePart +
    nameEnding +
    ")",
  "u",
);
const namedGroup = new RegExp("^(?:Les|LES) (?:" + heads + ") ", "u");
// What a line of a ledger or a bank statement says was done, before the name
// of the company: "Règlement Brume SAS", "PRÉLÈVEMENT BRUME SAS".
const movement =
  /^(?:avoir|encaissement|facture|paiement|prélèvement|règlement|remboursement|versement|virement)s?$/iu;
// "Note de Brume SAS": the common word and its link are not the name.
function trimLead(value: string) {
  if (namedGroup.test(value)) return value;
  const words = value.split(" ");
  let i = 0;
  while (
    i < words.length - 2 &&
    (ordinary.has(words[i]) || movement.test(words[i]))
  ) {
    i++;
    while (i < words.length - 2 && /^(?:des|du|de|la|d['’]|et)$/.test(words[i]))
      i++;
  }
  return words.slice(i).join(" ");
}
/** The same for a company found otherwise, only past the kind of movement. */
export const movementLead = (value: string) => {
  const [first] = value.split(" ");
  return movement.test(first) && endsOnForm(value.slice(first.length + 1))
    ? first.length + 1
    : 0;
};
/** Whether a name ends on its legal form: a company, never a person. */
export const endsOnForm = (value: string) =>
  /\p{L}[^\n]* (?:SASU|SARL|SA|SAS|EURL|SCI|SNC|SELARL)$/u.test(value);
// Rules may find two values that partly overlap, which no copy can show.
// The values already reviewed win, then the earlier rules.
function separate(text: string, entries: Entry[], known: Entry[]) {
  try {
    locate(text, entries);
    return entries;
  } catch {
    // A value fits when none of its occurrences partly overlaps one of
    // the values kept so far; one inside or around it is fine.
    const outer = cover();
    const find = finder(text);
    const spansOf = (value: string) =>
      find(value)
        .filter((o) => o.exact)
        .map(({ start, end }) => ({ start, end }));
    const add = (spans: Range[]) => spans.forEach(outer.add);
    const fits = (spans: Range[]) => spans.every(outer.fits);
    const kept = new Set(entries.filter((e) => known.includes(e)));
    for (const e of kept) add(spansOf(e.value));
    for (const e of entries)
      if (!kept.has(e)) {
        const spans = spansOf(e.value);
        // Otherwise left to the reviewer: the overlapping value stays visible.
        if (fits(spans)) {
          add(spans);
          kept.add(e);
        }
      }
    return entries.filter((e) => kept.has(e));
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

const initials = /^(?:\p{Lu}\p{M}*\.[ -]?){1,3}/u;
/**
 * Whether a name with initials may stand for a fuller one with the same
 * surname: "S. Pellerin" for "Solange Pellerin", never for "Gaston".
 */
export function abbreviates(short: string, full: string) {
  const given = initials.exec(short);
  if (!given || initials.test(full)) return false;
  const letters = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[^\p{L}]/gu, "")
      .toLowerCase();
  const heads = full
    .split(/[\s-]+/)
    .slice(0, -1)
    .map((w) => letters(w)[0] ?? "")
    .join("");
  return heads.startsWith(letters(given[0]));
}

/**
 * The one person of the mission whose surname is `word`, if any. The same
 * name in capitals or with an initial is not a second person: "Gaston
 * PELLERIN" and "G. Pellerin" leave "Pellerin" to Gaston Pellerin.
 */
export function fullNameOf(entries: Entry[], word: string) {
  const surname = word.toLowerCase();
  const names = entries.filter(
    (e) =>
      e.kind === "PER" &&
      e.value.includes(" ") &&
      lastWord(e.value).toLowerCase() === surname,
  );
  const people = names.filter(
    (e, i) =>
      !names.some(
        (o, j) =>
          abbreviates(e.value, o.value) ||
          (j < i && fold(o.value) === fold(e.value)),
      ),
  );
  return people.length === 1 ? people[0] : undefined;
}

/**
 * The surname alone, such as "Renard" for "Hugo Renard". Its marker shares
 * the full name's code, so the AI reads one person, and restores exactly.
 * A second spelling of the surname, "RENARD", takes a code of its own in
 * the same family.
 */
export function surnameEntry(full: Entry, value: string, known: Entry[]) {
  const token = "[[NOM_" + full.token.slice(-14, -2) + "]]";
  return known.some((e) => e.token === token && e.value !== value)
    ? relatedEntry(full, value, "NOM", known)
    : { value, kind: "NOM", token };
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

// The words of a name whatever their case and order: "PELLERIN Gaston".
const nameKey = (value: string) => fold(value).split(" ").sort().join(" ");
const surnameKey = (value: string) => fold(lastWord(value));
/**
 * The same entries, in the same order, where the other spellings of one
 * person share a family of codes: "Gaston PELLERIN", "Gaston Pellerin" and
 * "G. Pellerin". An initial that fits two people is linked to neither. The
 * entries of `held` already have their code, which never changes.
 */
export function linkPeople(entries: Entry[], held: Entry[]): Entry[] {
  const person = (e: Entry) => e.kind === "PER" && e.value.includes(" ");
  const old = new Set(held);
  const byKey = new Map<string, Entry>();
  const bySurname = new Map<string, Entry[]>();
  const all = [...held];
  // The full names of the document, one for each person.
  const full = new Map<string, Map<string, string>>();
  for (const e of [...held, ...entries]) {
    if (!person(e) || initials.test(e.value)) continue;
    const names = full.get(surnameKey(e.value)) ?? new Map<string, string>();
    full.set(surnameKey(e.value), names.set(nameKey(e.value), e.value));
  }
  const add = (e: Entry) => {
    if (!byKey.has(nameKey(e.value))) byKey.set(nameKey(e.value), e);
    const surname = surnameKey(e.value);
    bySurname.set(surname, [...(bySurname.get(surname) ?? []), e]);
  };
  const only = (short: string, value: string) =>
    abbreviates(short, value) &&
    [...(full.get(surnameKey(short))?.values() ?? [])].filter((name) =>
      abbreviates(short, name),
    ).length === 1;
  held.filter(person).forEach(add);
  const linked = new Map<Entry, Entry>();
  // Full names first: an initial then finds its person.
  const added = entries
    .filter((e) => person(e) && !old.has(e))
    .sort((a, b) => +initials.test(a.value) - +initials.test(b.value));
  for (const e of added) {
    const base =
      byKey.get(nameKey(e.value)) ??
      bySurname
        .get(surnameKey(e.value))
        ?.find((o) => only(e.value, o.value) || only(o.value, e.value));
    const entry = base ? relatedEntry(base, e.value, e.kind, all) : e;
    linked.set(e, entry);
    all.push(entry);
    add(entry);
  }
  // A surname that shared the code of its full name follows it.
  const moved = new Map(
    [...linked]
      .filter(([from, to]) => from !== to)
      .map(([from, to]) => [from.token.slice(-14), to]),
  );
  return entries.map((e) => {
    const to = e.kind === "NOM" && !old.has(e) && moved.get(e.token.slice(-14));
    if (!to) return linked.get(e) ?? e;
    const surname = surnameEntry(to, e.value, all);
    all.push(surname);
    return surname;
  });
}

// "Mme Vasseur" after "Léa Vasseur": the surname follows the full name.
export function aliases(text: string, entries: Entry[]) {
  const values = new Set(entries.map((e) => e.value));
  const added: Entry[] = [];
  const words = new Set(
    [...text.matchAll(surnameAfterTitle)].map(([word]) => word),
  );
  for (const word of words) {
    if (values.has(word)) continue;
    const full = fullNameOf(entries, word);
    if (!full) continue;
    added.push(surnameEntry(full, word, [...entries, ...added]));
    values.add(word);
  }
  return added;
}
type Range = { start: number; end: number };
// The outermost of nested ranges, sorted and disjoint, as locate() keeps
// them; a range that partly overlaps one of them does not fit.
function cover<T extends Range>() {
  const outer: T[] = [];
  const first = (from: number) => {
    let low = 0;
    let high = outer.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (outer[mid].end <= from) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  return {
    outer,
    fits: ({ start, end }: Range) => {
      for (
        let i = first(start);
        i < outer.length && outer[i].start < end;
        i++
      ) {
        const o = outer[i];
        if (
          !(o.start <= start && end <= o.end) &&
          !(start <= o.start && o.end <= end)
        )
          return false;
      }
      return true;
    },
    add: (range: T) => {
      const i = first(range.start);
      if (
        i < outer.length &&
        outer[i].start <= range.start &&
        range.end <= outer[i].end
      )
        return;
      let j = i;
      while (j < outer.length && outer[j].start < range.end) j++;
      outer.splice(i, j - i, range);
    },
  };
}
// A value matches across any run of spaces or line breaks: a PDF wraps a
// name or a number at the end of a line, and the copy must hide it there
// too. The export would otherwise stop on that residual variant.
export function finder(text: string) {
  const at = new Int32Array(text.length);
  const stop = new Int32Array(text.length);
  const parts: string[] = [];
  let n = 0;
  let last = 0;
  const copy = (to: number) => {
    for (let i = last; i < to; i++, n++) {
      at[n] = i;
      stop[n] = i + 1;
    }
    parts.push(text.slice(last, to));
  };
  for (const m of text.matchAll(/\s+/g)) {
    copy(m.index);
    at[n] = m.index;
    stop[n++] = last = m.index + m[0].length;
    parts.push(" ");
  }
  copy(text.length);
  const flat = parts.join("");
  return (value: string) => {
    const term = value.replace(/\s+/g, " ");
    const found: (Range & { exact: boolean })[] = [];
    if (!term) return found;
    for (
      let i = flat.indexOf(term);
      i !== -1;
      i = flat.indexOf(term, i + term.length)
    ) {
      const start = at[i];
      const end = stop[i + term.length - 1];
      found.push({ start, end, exact: text.slice(start, end) === value });
    }
    return found;
  };
}
// Two characters of one word: lowercase letters, or digits. Capitals are
// not judged: "&LAteliers" in a sheet header, "DUPONTSA" may hide a value.
function joined(a: string | undefined, b: string | undefined) {
  if (!a || !b) return false;
  if (/\p{N}/u.test(a) && /\p{N}/u.test(b)) return true;
  return /\p{Ll}/u.test(a) && /\p{Ll}/u.test(b);
}
/** An identifier of six digits or more is found even inside a longer
 * number: a SIREN inside a VAT number. */
export function identifier(value: string) {
  return /\d{6}/u.test(value.replace(/(?<=\d)[ .-]+(?=\d)/gu, ""));
}
/** Whether text[start, end) is only part of a longer word or number:
 * "elle" in "Rochelle", "14" in "2014". Such a part is not the value. */
export function inWord(text: string, start: number, end: number) {
  return (
    joined(text[start - 1], text[start]) || joined(text[end - 1], text[end])
  );
}
export function locate(text: string, entries: Entry[]): Span[] {
  const hits: Span[] = [];
  const wrapped: Span[] = [];
  const find = finder(text);
  for (const entry of entries) {
    if (!entry.value) throw Error("Valeur vide");
    const whole = !identifier(entry.value);
    for (const { start, end, exact } of find(entry.value)) {
      if (whole && inWord(text, start, end)) continue;
      (exact ? hits : wrapped).push({ start, end, entry });
      if (hits.length + wrapped.length > maxHits)
        throw Error("Trop d’occurrences. Découpez le texte.");
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const spans = cover<Span>();
  for (const hit of hits) {
    const last = spans.outer.at(-1);
    if (last && hit.start < last.end) {
      if (hit.end > last.end)
        throw Error(
          "Deux sélections se chevauchent. Protégez le passage entier.",
        );
    } else spans.outer.push(hit);
  }
  // A wrapped occurrence only adds to the exact ones: one that partly
  // overlaps another value stays visible, as before.
  wrapped.sort((a, b) => b.end - b.start - (a.end - a.start));
  for (const hit of wrapped) if (spans.fits(hit)) spans.add(hit);
  return spans.outer;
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
  // In-memory mappings can reach review before vault validation. Never
  // let their insertion order select the identity restored by a code.
  const byId = new Map<string, Entry>();
  for (const entry of known) {
    const id = entry.token.slice(2, -2);
    const previous = byId.get(id);
    if (
      previous &&
      (previous.value !== entry.value || previous.kind !== entry.kind)
    )
      throw Error(
        "Code ambigu dans le coffre. Vérifiez les correspondances avant de relancer la restitution.",
      );
    byId.set(id, entry);
  }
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
  // A word processor can replace the underscore with whitespace. Refuse
  // a damaged known code, but leave unrelated reference numbers alone.
  for (const match of remaining.matchAll(
    /(?<![\p{L}\d_])([A-Z]+)\s+([0-9A-F]{12})(?![\p{L}\d_])/giu,
  )) {
    if (byId.has((match[1] + "_" + match[2]).toUpperCase()))
      throw new RestoreError(
        "Séparateur de code modifié. Vérifiez le livrable.",
        match.index,
      );
  }
  if (required && !spans.length)
    throw Error("Aucun marqueur reconnu dans ce livrable.");
  return spans;
}
// The values of the mission that a reply does not mention: an AI may have
// dropped a person or a company.
// Values sent to the AI that its reply leaves out, once each. Only the codes
// that left in a copy count: a value never sent cannot be missing.
export function missing(spans: Span[], known: Entry[], sent?: Set<string>) {
  const back = new Set(spans.map((s) => s.entry.value));
  const seen = new Set<string>();
  return known.filter((e) => {
    if (back.has(e.value) || seen.has(e.value)) return false;
    if (sent && !sent.has(e.token)) return false;
    seen.add(e.value);
    return true;
  });
}
const names: Record<string, string> = {
  EMAIL: "E-mail",
  TEL: "Téléphone",
  IBAN: "IBAN",
  CARTE: "Carte bancaire",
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
  PRENOM: "Prénom",
  LIBRE: "Valeur",
  LIGNE: "Ligne illisible",
};
export const kindName = (kind: string) => names[kind] ?? kind;
/** The family of a code: the first eight digits of its identifier. The
 * other forms of a person share it ("[[NOM_1A2B3C4D…]]" for
 * "[[PER_1A2B3C4D…]]"), so that the AI reads one person. */
export const family = (token: string) => token.slice(-14, -6);
const formOf: Record<string, string> = {
  NOM: "nom",
  PRENOM: "prénom",
  EMAIL: "e-mail",
};
// Readable on-screen names such as "Personne 1". Exports keep the tokens.
export function labels(entries: Entry[]) {
  // The first person of each family; its other forms take its name.
  const people = new Map<string, string>();
  for (const e of entries)
    if (e.kind === "PER" && !people.has(family(e.token)))
      people.set(family(e.token), e.token);
  const linked = (e: Entry) => {
    const person = people.get(family(e.token));
    return !!person && person !== e.token;
  };
  const seen = new Map<string, number>();
  const names = new Map(
    entries
      .filter((e) => e.kind !== "NOM" && e.kind !== "PRENOM" && !linked(e))
      .map((e) => {
        const n = (seen.get(e.kind) ?? 0) + 1;
        seen.set(e.kind, n);
        return [e.token, kindName(e.kind) + " " + n];
      }),
  );
  // A surname takes the name of its person: "Personne 4 (nom)".
  for (const e of entries)
    if (e.kind === "NOM" || e.kind === "PRENOM" || linked(e)) {
      const person = names.get(people.get(family(e.token)) ?? "");
      names.set(
        e.token,
        person
          ? person + " (" + (formOf[e.kind] ?? "autre forme") + ")"
          : kindName(e.kind),
      );
    }
  return names;
}
const ordinary = new Set(
  (
    "Le La Les Un Une Des Ce Cet Cette Ces Il Elle Ils Elles Nous Vous Je On " +
    "Au Aux Du De Et Ou Mais Donc Car Pour Par Dans Sur Sous Avec Sans Selon " +
    "Entre Vers Chez Depuis Pendant Après Avant Lors Ainsi Enfin Cependant " +
    "Monsieur Madame Mademoiselle Messieurs Mesdames Maître Mme Mlle Objet Note Exercice Article " +
    "Annexe Contact Signé Fait Total Bilan Rapport Société Contrat Client " +
    "Direction Conseil France Paris Euro Euros " +
    // Headings of accounts and reports.
    "Page Capital Primes Prime Réserve Réserves Report Résultat Résultats " +
    "Provisions Provision Emprunts Dettes Créances Produits Charges Actif " +
    "Passif Immobilisations Stocks Disponibilités Capitaux Exploitation " +
    "Financier Financiers Exceptionnel Exceptionnels Impôts Impôt Président " +
    "Présidente Commissaire Comptes Assemblée Associé Associée Personnel " +
    "Agence Opinion Fondement Justification Vérifications Responsabilités " +
    // Clients a table sums up without naming them.
    "Particulier Particuliers " +
    "Date Dates Montant Montants Brut Net Amortissements Dépréciations Chiffre Affaires"
  ).split(" "),
);
const common = (word: string) =>
  ordinary.has(word) || ordinary.has(word[0] + word.slice(1).toLowerCase());
// A cell of common words only, or itself a column title.
const heading = (value: string) =>
  columnKind(value) !== undefined ||
  value.split(/[\s'’-]+/).every((w) => !/^\p{Lu}/u.test(w) || common(w));
/** Whether a word is a common word of documents: "Objet", "Total". */
export const isOrdinary = (word: string) => ordinary.has(word);
// A capitalised word the document also writes in lower case ("Résultat",
// "résultat") is a common word, not a name: only offered for confirmation.
export function commonWords(text: string, value: string) {
  const own = value
    .split(/[\s'’-]+/)
    .filter((w) => w.length > 1 && /^\p{Lu}/u.test(w));
  return (
    own.length > 0 &&
    own.every((w) => {
      const lower = w.toLowerCase();
      if (lower === w) return false;
      const re = new RegExp(
        "(?<![\\p{L}\\d])" +
          lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
          "(?![\\p{L}\\d])",
        "u",
      );
      return re.test(text);
    })
  );
}
// Headings and column titles of the standard French accounts. Only `suggest`
// leaves them out: detection still reads them as any other word.
const accountHeadings = new Set(
  (
    "Amort Amortissement Augment Augmentation Augmentations Avances Acomptes " +
    "Assurance Assurances Autres Avantages Achats Avoir Avoirs Annuité Annuités Autofinancement Balance Banque " +
    "Base Bâtiment Bâtiments Besoin Biens Caisse Catégorie Cessions Clôture Code Commentaire " +
    "Commentaires Compte Comptabilité Concessions Consolidation Constructions " +
    "Consommations Corporelles Correction Corrections Cotisations Créance " +
    "Crédit Cumul Débit Début Dépôts Désignation Détail Dette Diminution " +
    "Diminutions Dotation Dotations Durée Échéance Échéances Écart Écarts " +
    "Écriture Écritures Effectif Effectifs Emprunt Engagement Engagements " +
    "Entrées Entretien État États Évolution Exceptionnelle Exceptionnelles Export " +
    "Exports Exposé Externes Facture Factures Faits Fin Financement Financière Financières " +
    "Fiscales Fiscalité Formation Fournitures Frais Garantie Garanties Honoraires " +
    "Immobilisation Impayés Import Incorporelles Installations Intérêt " +
    "Intérêts Intérimaires Journal Libellé Libellés Location Locations Loyer Loyers " +
    "Marchandises Marge Matériel Matières Méthode Méthodes Mise Mobilier " +
    "Mode Mouvement Mouvements Nature Nettoyage Nombre Objet Observations Opérations " +
    "Origine Outillage Participations Pertes Pièce Pièces Poste Postes Prestations " +
    "Principes Quantité Rapprochement Rappel Récapitulatif Redevance " +
    "Redevances Refacturation Refacturations Référence Règles Règlement " +
    "Règlements Rémunération Rémunérations Répartition Reprise Reprises " +
    "Responsable Risques Salaires Sociales Solde Soldes Sorties Sous-traitance Subventions " +
    "Synthèse Système Tableau Taux Taxe Taxes Terrains Titres " +
    "Trésorerie Transactions Transferts Travaux Type Unité Valeur Valeurs " +
    "Valorisation Variation Variations Ventes Ventilation Véhicule Véhicules"
  ).split(" "),
);
/** The parties a contract names by their role: "Bailleur", "Cessionnaire". */
export const contractRoles = new Set(
  (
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
// More than a person would review one by one.
const maxSuggested = 200;
// Capitalised words inside a sentence that no rule caught, such as a project
// or client name. Advisory only: the user confirms or dismisses each one.
// A word that only appears inside a value already `proposed` is not offered
// again: "Monge" of "rue Monge".
export function suggest(
  text: string,
  entries: Entry[],
  proposed: string[] = [],
) {
  const found = new Set<string>();
  const covered = new Uint8Array(text.length);
  const find = finder(text);
  for (const e of entries)
    for (const { start, end } of find(e.value)) covered.fill(1, start, end);
  const inside = new Uint8Array(text.length);
  for (const value of proposed)
    for (const { start, end } of find(value)) inside.fill(1, start, end);
  // The words the text also writes in lower case; see `commonWords`.
  const plain = new Set(text.match(/[\p{L}\d]+/gu));
  // A word may be compound: "Marchetti-Rousseau", "Jean-Baptiste".
  const word = "[A-ZÀ-ÖØ-Þ][\\p{Ll}'’]{2,}(?:-[A-ZÀ-ÖØ-Þ]?[\\p{Ll}'’]+)*";
  const re = new RegExp(`(?<![\\p{L}\\d'’-])${word}(?: ${word})*`, "gu");
  for (const m of text.matchAll(re)) {
    // Enough of what precedes to tell the start of a sentence.
    const before = text.slice(Math.max(0, m.index - 40), m.index);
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
    // Nor a column title: "Prénom", "Fournisseur".
    words = words.filter(
      (w) =>
        !ordinary.has(w) &&
        !accountHeadings.has(w) &&
        !movement.test(w) &&
        columnKind(w) === undefined,
    );
    if (!words.length) continue;
    const value = words.join(" ");
    const at = m[0].indexOf(value);
    if (at === -1) continue;
    const start = m.index + at;
    const end = start + value.length;
    if (covered.subarray(start, end).includes(1)) continue;
    if (!inside.subarray(start, end).includes(0)) continue;
    if (words.every((w) => contractRoles.has(w.toLowerCase()))) continue;
    const parts = value.split(/[\s'’-]+/).filter((w) => /^\p{Lu}./u.test(w));
    if (parts.length && parts.every((w) => plain.has(w.toLowerCase())))
      continue;
    found.add(value);
    if (found.size >= maxSuggested) break;
  }
  return [...found];
}

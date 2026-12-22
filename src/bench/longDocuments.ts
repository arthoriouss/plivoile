// Long fictional French documents, written from scratch for measurement only.
// Every sensitive occurrence is marked in the source as {{value|KIND}}.
// Keep this set frozen: never tune a rule on it. Write new documents instead.
// Phone numbers use the ranges reserved for fiction, e-mails use ".example".
import type { Case } from "./measure";

type Gold = Case["expected"];
/** Strip the {{value|KIND}} marks and return the text with its gold spans. */
export function unmark(source: string) {
  const expected: Gold = [];
  let text = "";
  let points = 0;
  const push = (part: string) => {
    text += part;
    points += [...part].length;
  };
  let at = 0;
  for (const m of source.matchAll(/\{\{([^|{}]+)\|([A-Z]+)\}\}/g)) {
    push(source.slice(at, m.index));
    const start = points;
    push(m[1]);
    expected.push([start, points, m[2]]);
    at = m.index + m[0].length;
  }
  push(source.slice(at));
  if (/\{\{|\}\}/.test(text)) throw new Error("Unbalanced annotation mark");
  return { text, expected };
}

// Deterministic values, so that every run measures the same text.
function random(seed: number) {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const int = (min: number, max: number) =>
    min + Math.floor(next() * (max - min + 1));
  return {
    int,
    pick: <T>(list: readonly T[]) => list[int(0, list.length - 1)],
    digits: (n: number) => Array.from({ length: n }, () => int(0, 9)).join(""),
  };
}
type Random = ReturnType<typeof random>;
const money = (n: number) =>
  String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, " ");
const amount = (r: Random) =>
  r.pick(["", "", "", "-"]) + money(r.int(120, 2_400_000));
const two = (n: number) => String(n).padStart(2, "0");
const day = (r: Random, year: number) =>
  `${two(r.int(1, 28))}/${two(r.int(1, 12))}/${year}`;

const accounts = [
  "Frais d'établissement",
  "Concessions, brevets et droits similaires",
  "Fonds commercial",
  "Terrains",
  "Constructions sur sol d'autrui",
  "Installations techniques, matériel et outillage",
  "Matériel de transport",
  "Matériel de bureau et informatique",
  "Avances et acomptes",
  "Participations évaluées par équivalence",
  "Prêts au personnel",
  "Matières premières, approvisionnements",
  "En-cours de production de services",
  "Produits intermédiaires et finis",
  "Clients douteux ou litigieux",
  "Capital souscrit et appelé, non versé",
  "Valeurs mobilières de placement",
  "Charges constatées d'avance",
  "Écarts de conversion actif",
  "Report à nouveau",
  "Provisions réglementées",
  "Emprunts obligataires convertibles",
  "Découverts et concours bancaires courants",
  "Dettes fiscales et sociales",
  "Produits constatés d'avance",
  "Sous-traitance générale",
  "Redevances de crédit-bail",
  "Primes d'assurance",
  "Honoraires et commissions",
  "Voyages, missions et réceptions",
  "Taxe d'apprentissage",
  "Contribution économique territoriale",
  "Cotisations de retraite complémentaire",
  "Dotations aux amortissements",
  "Intérêts et charges assimilées",
  "Reprises sur provisions et transferts",
];
/** Rows of accounts without any personal value: only false positives here. */
const statement = (r: Random, title: string, rows: number) =>
  [
    title,
    "Libellé\tNote\tExercice N\tExercice N-1\tVariation",
    ...Array.from(
      { length: rows },
      (_, i) =>
        `${accounts[i % accounts.length]}\t${r.int(1, 28)}\t${amount(r)}\t${amount(r)}\t${r.int(-45, 80)} %`,
    ),
    `Total ${title.toLowerCase()}\t\t${amount(r)}\t${amount(r)}\t`,
  ].join("\n");

const given =
  "Amandine Bastien Coralie Damien Eloïse Fabrice Gwenaëlle Hervé Ingrid Joël Karim Ludivine Mathis Nadège Ousmane Priscilla Quentin Rachida Stéphane Tiphaine Ulysse Valérie Wassim Yolande".split(
    " ",
  );
const family =
  "Aubertin Bellecombe Charrondier Dieuzeide Escoffard Fontvieille Grandclaude Hautecoeur Isambert Jouvenel Kerouedec Lamarzelle Montcornet Nivoley Ollivault Pontcarré Quesnault Rochebrune Sauvageot Thibaudon Urvoas Vauquelin Wernert Zapparoli".split(
    " ",
  );
const trade = [
  "Papeteries de l'Ombrelle",
  "Transvallée Logistique",
  "Brumaire Conseil",
  "Imprimerie du Grand Hêtre",
  "Solvenn Énergie",
  "Maison Tournebroche",
  "Cartonnages Lissandre",
  "Aciéries du Vallon Bleu",
  "Novaplisse",
  "Les Ateliers Coquelune",
  "Garage de la Butte aux Merles",
  "Optiverre Industrie",
  "Nettoyage Plein Ciel",
  "Hydromeca",
  "Traiteur Vermeillou",
  "Bois et Dérivés du Marsan",
  "Fiduciaire Cassegrain",
  "Télésurveillance Argos Ouest",
];
const roads = [
  "rue des Quatre-Vents",
  "avenue du Maréchal-Ferrant",
  "chemin de la Fontaine aux Ânes",
  "impasse des Coutures",
  "boulevard Jean-Baptiste Corvisier",
  "place de l'Ancien Lavoir",
  "route de Saint-Aubin",
  "allée des Charmilles",
];
const towns = [
  "35200 Rennes",
  "87000 Limoges",
  "21000 Dijon",
  "64100 Bayonne",
  "02100 Saint-Quentin",
  "76600 Le Havre",
  "13090 Aix-en-Provence",
  "59140 Dunkerque Cedex 1",
];
const address = (r: Random) =>
  `${r.int(1, 189)}${r.pick(["", "", "", " bis"])} ${r.pick(roads)}, ${r.pick(towns)}`;
const person = (r: Random): [string, string] => [r.pick(given), r.pick(family)];
const siren = (r: Random) => `${r.int(300, 989)} ${r.digits(3)} ${r.digits(3)}`;
const iban = (r: Random) =>
  `FR${r.int(10, 98)} ${r.digits(4)} ${r.digits(4)} ${r.digits(4)} ${r.digits(4)} ${r.digits(4)} ${r.digits(3)}`;
const list = (n: number, row: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => row(i)).join("\n");
/** A header and a footer printed on each page, as in an exported PDF. */
const paginate = (pages: string[], header: string) =>
  pages
    .map((page, i) => `${header}\n\n${page}\n\nPage ${i + 1} / ${pages.length}`)
    .join("\n\n");

// 1. Annual accounts with their notes, exported by an accounting firm.
function annualAccounts() {
  const r = random(20261);
  const pages = [
    `COMPTES ANNUELS
Exercice clos le 31 décembre 2025

{{VERDELUNE EMBALLAGES|ORG}}
Société par actions simplifiée au capital de 480 000 euros
{{17 rue des Quatre-Vents|ADR}}
{{35200 Rennes|ADR}}
SIREN {{814 207 365|SIREN}} RCS {{Rennes|LOC}}
N° TVA : {{FR 61 814207365|TVA}}

Document établi par {{Fiduciaire Cassegrain|ORG}}, société d'expertise comptable
Dossier suivi par {{Nadège Pontcarré|PER}} - {{02 99 00 14 52|TEL}} - {{n.pontcarre@cassegrain.example|EMAIL}}`,
    `SOMMAIRE
Attestation de présentation des comptes\t3
Bilan actif\t4
Bilan passif\t6
Compte de résultat\t8
Annexe : Règles et méthodes comptables\t11
Notes sur le bilan\t14
Notes sur le compte de résultat\t25
Engagements hors bilan\t29
Détail des comptes\t32
Tableaux fiscaux\t47`,
    `ATTESTATION DE PRÉSENTATION DES COMPTES ANNUELS

Dans le cadre de la mission de présentation des comptes annuels de la société {{Verdelune Emballages|ORG}} relatifs à la période du 1er janvier 2025 au 31 décembre 2025, et conformément aux termes de notre lettre de mission en date du 14 mars 2023, nous avons effectué les diligences prévues par la norme professionnelle du Conseil national de l'Ordre des experts-comptables applicable à la mission de présentation.

À la date de nos travaux, qui ne constituent ni un audit ni un examen limité, nous n'avons pas relevé d'éléments remettant en cause la cohérence et la vraisemblance des comptes annuels pris dans leur ensemble.

Les comptes annuels ci-joints se caractérisent par les données suivantes :
Total du bilan : 6 482 917 euros
Chiffre d'affaires : 11 204 356 euros
Résultat net comptable : 318 442 euros

Fait à {{Rennes|LOC}}, le 27 avril 2026

{{Étienne Cassegrain|PER}}
Expert-comptable associé`,
    statement(r, "BILAN ACTIF", 36),
    statement(r, "BILAN PASSIF", 36),
    statement(r, "COMPTE DE RÉSULTAT", 36),
    `RÈGLES ET MÉTHODES COMPTABLES

Les comptes annuels ont été arrêtés par le président, M. {{Bastien Lamarzelle|PER}}, le 20 avril 2026. Ils ont été établis conformément au règlement ANC n° 2014-03 du 5 juin 2014 relatif au Plan comptable général.

Les conventions générales comptables ont été appliquées, dans le respect du principe de prudence, conformément aux hypothèses de base : continuité de l'exploitation, permanence des méthodes, indépendance des exercices.

Immobilisations corporelles : les amortissements pour dépréciation sont calculés suivant le mode linéaire en fonction de la durée de vie prévue. Constructions : 10 à 50 ans. Agencements et aménagements : 5 à 10 ans. Matériel de transport : 4 ans.

Stocks : les stocks sont évalués suivant la méthode du Premier Entré Premier Sorti. Une dépréciation est constituée lorsque la Valeur Nette de Réalisation est inférieure au Coût d'Acquisition.

Créances : les créances sont valorisées à leur valeur nominale. Une provision est pratiquée lorsque la valeur d'inventaire est inférieure à la valeur comptable.`,
    `FAITS CARACTÉRISTIQUES DE L'EXERCICE

Le 3 février 2025, la société a acquis auprès de Mme {{Coralie Vauquelin|PER}} et de son frère {{Damien Vauquelin|PER}} l'intégralité des parts de la SARL {{Cartonnages Lissandre|ORG}}, dont le siège est situé {{4 bis route de Saint-Aubin, 87000 Limoges|ADR}}. Le prix d'acquisition s'élève à 742 000 euros, dont 90 000 euros payables en janvier 2027.

Un incendie s'est déclaré le 19 juin 2025 dans l'atelier de {{Fougères|LOC}}. L'assureur, {{Mutuelle du Grand Ponant|ORG}}, a versé une indemnité provisionnelle de 210 000 euros (sinistre n° {{SIN-2025-77410|REF}}).

Un litige oppose la société à son ancien directeur commercial, {{Wassim Escoffard|PER}}, licencié le 8 septembre 2025. M. {{Escoffard|PER}} réclame 64 500 euros devant le conseil de prud'hommes de {{Rennes|LOC}} (RG {{25/01874|REF}}). Me {{Yolande Isambert|PER}}, avocate au barreau de {{Rennes|LOC}}, estime le risque à 30 000 euros.`,
    `ÉVÉNEMENTS POSTÉRIEURS À LA CLÔTURE

Le 12 février 2026, {{Verdelune Emballages|ORG}} a signé avec la {{Banque Armoric Union|ORG}} un protocole portant sur un prêt de 500 000 euros remboursable en 84 mensualités, garanti par le nantissement du fonds de commerce et par la caution personnelle de {{Bastien Lamarzelle|PER}} à hauteur de 100 000 euros.

Aucun autre événement significatif n'est intervenu entre la date de clôture et la date d'arrêté des comptes.

CAPITAL SOCIAL
Associé\tNombre d'actions\t% du capital
{{Bastien Lamarzelle|PER}}\t2 640\t55,00 %
{{Ingrid Lamarzelle|PER}}\t960\t20,00 %
{{HOLDING TROIS RIVES|ORG}}\t1 200\t25,00 %
Total\t4 800\t100,00 %`,
    `EMPRUNTS ET DETTES FINANCIÈRES
Établissement\tN° de contrat\tCapital d'origine\tCapital restant dû\tÉchéance
${list(8, () => `{{${r.pick(["Banque Armoric Union", "Crédit Mutualiste du Ponant", "Société Financière Orvault"])}|ORG}}\t{{PRT-${r.int(2018, 2025)}-${r.digits(5)}|REF}}\t${money(r.int(40000, 700000))}\t${money(r.int(5000, 390000))}\t${day(r, r.int(2027, 2033))}`)}

Domiciliation principale : {{Banque Armoric Union|ORG}}, agence de {{Rennes|LOC}} Colombier
IBAN {{${iban(r)}|IBAN}}
BIC {{ARUNFR2RXXX|BIC}}`,
    `CRÉANCES CLIENTS PAR ANCIENNETÉ
Client\tNon échu\tMoins de 60 jours\tPlus de 60 jours\tDépréciation
${list(18, (i) => `{{${trade[i]}|ORG}}\t${amount(r)}\t${amount(r)}\t${amount(r)}\t${amount(r)}`)}
Total clients\t${amount(r)}\t${amount(r)}\t${amount(r)}\t${amount(r)}

La créance sur {{Maison Tournebroche|ORG}}, en redressement judiciaire depuis le 6 mai 2025, est dépréciée à 100 % de son montant hors taxes. {{Novaplisse|ORG}} a réglé son solde en février 2026.`,
    `ENGAGEMENTS HORS BILAN ET CRÉDIT-BAIL

La société loue ses locaux à la SCI {{Les Charmes de Bréval|ORG}}, représentée par {{Ingrid Lamarzelle|PER}}, pour un loyer annuel de 96 000 euros hors taxes. Le bail commercial expire le 30 septembre 2031.

Effectif moyen du personnel : 47 salariés, dont 6 cadres, 11 agents de maîtrise et 30 ouvriers et employés.

Engagements de retraite : l'engagement est estimé à 184 300 euros selon la méthode rétrospective, avec un taux d'actualisation de 3,40 % et une table de mortalité INSEE 2025.

Honoraires du commissaire aux comptes : 14 200 euros, versés au cabinet {{Audit Hermine et Associés|ORG}}.`,
    ...Array.from({ length: 12 }, (_, i) =>
      statement(r, `DÉTAIL DES COMPTES - Classe ${1 + (i % 7)}`, 34),
    ),
    ...Array.from({ length: 5 }, () =>
      [
        "DÉTAIL DES HONORAIRES ET PRESTATIONS",
        "Date\tPièce\tTiers\tLibellé\tMontant",
        list(
          28,
          () =>
            `${day(r, 2025)}\t{{FA${r.int(2500, 2599)}-${r.digits(4)}|REF}}\t{{${r.pick(trade)}|ORG}}\t${r.pick(accounts)}\t${amount(r)}`,
        ),
      ].join("\n"),
    ),
  ];
  return paginate(
    pages,
    "{{VERDELUNE EMBALLAGES|ORG}} - Comptes annuels au 31/12/2025",
  );
}

// 2. Statutory auditor: opinion, regulated agreements, letters, working file.
function auditorReport() {
  const r = random(777);
  const pages = [
    `{{AUDIT HERMINE ET ASSOCIÉS|ORG}}
Société de commissariat aux comptes
Membre de la Compagnie régionale de l'Ouest Atlantique
{{8 place de l'Ancien Lavoir, 76600 Le Havre|ADR}}

RAPPORT DU COMMISSAIRE AUX COMPTES SUR LES COMPTES CONSOLIDÉS
Exercice clos le 30 juin 2026

À l'assemblée générale de la société {{Solvenn Énergie|ORG}},

Opinion

En exécution de la mission qui nous a été confiée par votre assemblée générale, nous avons effectué l'audit des comptes consolidés de la société {{Solvenn Énergie|ORG}} relatifs à l'exercice clos le 30 juin 2026, tels qu'ils sont joints au présent rapport.

Nous certifions que les comptes consolidés sont, au regard des règles et principes comptables français, réguliers et sincères et donnent une image fidèle du résultat des opérations de l'exercice écoulé ainsi que de la situation financière et du patrimoine, à la fin de l'exercice, de l'ensemble constitué par les personnes et entités comprises dans la consolidation.`,
    `Fondement de l'opinion

Référentiel d'audit
Nous avons effectué notre audit selon les Normes d'Exercice Professionnel applicables en France. Nous estimons que les éléments que nous avons collectés sont suffisants et appropriés pour fonder notre opinion.

Indépendance
Nous avons réalisé notre mission d'audit dans le respect des règles d'indépendance prévues par le Code de commerce et par le Code de déontologie de la profession de commissaire aux comptes, sur la période du 1er juillet 2025 à la date d'émission de notre rapport.

Justification des appréciations
En application des dispositions des articles L. 821-53 et R. 821-180 du Code de commerce, nous vous informons que les appréciations les plus importantes ont porté sur l'évaluation des Écarts d'Acquisition, la Reconnaissance du Chiffre d'Affaires et les Provisions pour Risques et Charges.

Écart d'acquisition {{Hydromeca|ORG}}
Le groupe a comptabilisé un écart d'acquisition de 2 310 000 euros lors de la prise de contrôle d'{{Hydromeca|ORG}} en 2022. Nous avons apprécié les hypothèses retenues par la Direction Financière et par le Comité d'Audit.`,
    `Vérifications spécifiques

Nous avons également procédé, conformément aux normes d'exercice professionnel applicables en France, aux vérifications spécifiques prévues par les textes légaux et réglementaires des informations données dans le rapport sur la gestion du groupe.

Responsabilités de la direction et des personnes constituant le gouvernement d'entreprise

Il appartient à la direction d'établir des comptes consolidés présentant une image fidèle conformément aux règles et principes comptables français. Les comptes consolidés ont été arrêtés par le conseil d'administration, présidé par {{Tiphaine Rochebrune|PER}}.

Fait au {{Havre|LOC}}, le 9 octobre 2026
Le commissaire aux comptes
{{AUDIT HERMINE ET ASSOCIÉS|ORG}}
Représentée par

{{Hervé JOUVENEL|PER}}                         {{Rachida Thibaudon|PER}}`,
    `RAPPORT SPÉCIAL SUR LES CONVENTIONS RÉGLEMENTÉES

En notre qualité de commissaire aux comptes de votre société, nous vous présentons notre rapport sur les conventions réglementées.

CONVENTIONS SOUMISES À L'APPROBATION DE L'ASSEMBLÉE GÉNÉRALE

1. Convention de prestations de services avec la société {{Brumaire Conseil|ORG}}
Personne concernée : Madame {{Tiphaine Rochebrune|PER}}, présidente du conseil d'administration et gérante de {{Brumaire Conseil|ORG}}.
Nature et objet : assistance stratégique et administrative.
Modalités : la rémunération s'élève à 12 000 euros hors taxes par mois.

2. Avance en compte courant de M. {{Ulysse Grandclaude|PER}}
Personne concernée : {{Ulysse Grandclaude|PER}}, administrateur.
Modalités : avance de 350 000 euros rémunérée au taux de 3,10 %. Les intérêts dus à M. {{Grandclaude|PER}} au titre de l'exercice s'élèvent à 10 850 euros.

3. Bail consenti par l'indivision {{Rochebrune-Sauvageot|PER}}
Le groupe occupe un entrepôt sis {{112 avenue du Maréchal-Ferrant, 59140 Dunkerque Cedex 1|ADR}}. Le loyer trimestriel est de 18 400 euros.`,
    `PÉRIMÈTRE DE CONSOLIDATION
Société\tSIREN\tSiège\t% de contrôle\t% d'intérêt\tMéthode
${list(18, (i) => `{{${trade[i]}|ORG}}\t{{${siren(r)}|SIREN}}\t{{${r.pick(towns).slice(6).replace(" Cedex 1", "")}|LOC}}\t${r.int(20, 100)} %\t${r.int(20, 100)} %\t${r.pick(["Intégration globale", "Mise en équivalence"])}`)}`,
    `LETTRE D'AFFIRMATION

{{Solvenn Énergie|ORG}}
{{63 boulevard Jean-Baptiste Corvisier|ADR}}
{{76600 LE HAVRE|ADR}}

{{Audit Hermine et Associés|ORG}}
À l'attention de {{Hervé Jouvenel|PER}}

{{Le Havre|LOC}}, le 2 octobre 2026

Messieurs,

Cette lettre d'affirmation vous est adressée en application de vos normes d'exercice professionnel dans le cadre de votre audit des comptes consolidés de {{Solvenn Énergie|ORG}}.

Nous vous confirmons, au mieux de notre connaissance, les affirmations suivantes : nous avons mis à votre disposition l'ensemble des documents, toutes les transactions ont été enregistrées, et nous vous avons informés des fraudes suspectées.

Le contentieux avec {{Garage de la Butte aux Merles|ORG}} est suivi par Maître {{Priscilla Dieuzeide|PER}} ({{p.dieuzeide@dieuzeide-avocats.example|EMAIL}}, tél. {{06 39 98 27 41|TEL}}). Notre directrice juridique, {{Eloïse Wernert|PER}}, reste votre interlocutrice.

{{Tiphaine Rochebrune|PER}}, Présidente
{{Joël Ollivault|PER}}, Directeur Administratif et Financier`,
    `NOTE DE SYNTHÈSE
Client : {{Solvenn Énergie|ORG}}\tExercice : 30/06/2026\tDossier : {{CAC-SOL-2026-014|REF}}
Associé signataire : {{H. Jouvenel|PER}}\tChef de mission : {{R. Thibaudon|PER}}\tAssistant : {{K. Urvoas|PER}}

Seuil de signification : 185 000 euros. Seuil de planification : 130 000 euros.

Points relevés
- Coupure des exercices : trois factures de {{Transvallée Logistique|ORG}} datées de juillet ont été rattachées à tort à juin. Corrigé par {{Joël|PER}}.
- Entretien du 14/09 avec Mme {{Wernert|PER}} : pas de nouveau litige. {{Karim Urvoas|PER}} doit obtenir la réponse de l'avocat.
- Paie : l'augmentation accordée à {{Ludivine Hautecoeur|PER}} (matricule {{SOL-0418|EMP}}) n'est pas justifiée par un avenant signé.
- Trésorerie : écart non significatif de 1 204 euros sur le compte {{${iban(r)}|IBAN}}.`,
    ...Array.from({ length: 14 }, (_, i) =>
      [
        `CIRCULARISATION DES TIERS - Feuille ${i + 1}`,
        "Tiers\tAdresse\tContact\tSolde comptable\tSolde confirmé\tÉcart",
        list(24, () => {
          const [g, f] = person(r);
          const who = r.pick([
            `${g} ${f}`,
            `${f.toUpperCase()} ${g}`,
            `${g[0]}. ${f}`,
          ]);
          return `{{${r.pick(trade)}|ORG}}\t{{${address(r)}|ADR}}\t{{${who}|PER}}\t${amount(r)}\t${amount(r)}\t${amount(r)}`;
        }),
      ].join("\n"),
    ),
    ...Array.from({ length: 12 }, (_, i) =>
      statement(r, `FEUILLE MAÎTRESSE - Cycle ${i + 1}`, 30),
    ),
  ];
  return paginate(
    pages,
    "{{Audit Hermine et Associés|ORG}} | Dossier {{CAC-SOL-2026-014|REF}}",
  );
}

// 3. Law firm: share transfer, warranty and schedules.
function shareTransfer() {
  const r = random(4242);
  const clause = [
    [
      "Déclarations du Cédant",
      "Le Cédant déclare que les Parts Sociales sont libres de tout nantissement, saisie ou empêchement quelconque et que la Société n'est pas en état de cessation des paiements.",
    ],
    [
      "Garantie d'actif et de passif",
      "Le Garant s'engage à indemniser le Bénéficiaire de tout Passif Nouveau ayant une cause antérieure à la Date de Réalisation, dans la limite du Plafond et au-delà de la Franchise.",
    ],
    [
      "Confidentialité",
      "Les Parties conservent strictement confidentielles les Informations échangées, sauf obligation légale ou demande d'une Autorité Compétente.",
    ],
    [
      "Non-concurrence",
      "Le Cédant s'interdit, pendant une durée de trois ans et sur le Territoire, d'exercer directement ou indirectement une Activité Concurrente.",
    ],
    [
      "Notifications",
      "Toute notification est faite par lettre recommandée avec demande d'avis de réception aux adresses figurant en tête des présentes.",
    ],
    [
      "Droit applicable",
      "Le présent Contrat est soumis au droit français. Tout différend relève de la compétence exclusive du Tribunal de commerce du siège de la Société.",
    ],
    [
      "Frais et enregistrement",
      "Les droits d'enregistrement sont supportés par le Cessionnaire. Chaque Partie conserve la charge des honoraires de ses propres Conseils.",
    ],
  ];
  const pages = [
    `ACTE DE CESSION DE PARTS SOCIALES

ENTRE LES SOUSSIGNÉS :

1) Monsieur {{Fabrice Gérard Louis MONTCORNET|PER}}, né le {{17 août 1964|DOB}} à {{Bayonne|LOC}}, de nationalité française, demeurant {{29 allée des Charmilles, 64100 Bayonne|ADR}}, marié sous le régime de la séparation de biens avec Madame {{Valérie BELLECOMBE|PER}},

2) Madame {{Valérie Anne BELLECOMBE|PER}} épouse {{MONTCORNET|PER}}, née le {{2 novembre 1967|DOB}} à {{Dax|LOC}}, demeurant à la même adresse,

Ci-après dénommés ensemble le « Cédant »,

D'UNE PART,

ET :

La société {{HOLDING QUESNAULT PARTICIPATIONS|ORG}}, société à responsabilité limitée au capital de 50 000 euros, ayant son siège social {{6 impasse des Coutures à Dijon (21000)|ADR}}, immatriculée au registre du commerce et des sociétés de {{Dijon|LOC}} sous le numéro {{902 118 547|SIREN}}, représentée par son gérant, Monsieur {{Quentin QUESNAULT|PER}}, dûment habilité,

Ci-après dénommée le « Cessionnaire »,

D'AUTRE PART,

En présence de Maître {{Gwenaëlle Nivoley|PER}}, avocate associée de la SELARL {{Nivoley Aubertin|ORG}}, rédactrice du présent acte.`,
    `IL A PRÉALABLEMENT ÉTÉ EXPOSÉ CE QUI SUIT :

A. La société {{Bois et Dérivés du Marsan|ORG}} (ci-après la « Société ») est une société à responsabilité limitée au capital de 80 000 euros divisé en 800 parts sociales de 100 euros chacune, dont le siège est à {{Bayonne|LOC}} ({{64100|LOC}}), {{145 route de Saint-Aubin|ADR}}, SIRET {{451 902 736 00028|SIRET}}.

B. Le capital est réparti comme suit :
- M. {{Fabrice Montcornet|PER}} : 520 parts, numérotées de 1 à 520 ;
- Mme {{Valérie Montcornet|PER}} : 240 parts, numérotées de 521 à 760 ;
- Mlle {{Amandine Montcornet|PER}} : 40 parts, numérotées de 761 à 800.

C. Par lettre d'intention du 11 mars 2026, M. {{Quesnault|PER}} a manifesté son intérêt pour l'acquisition des Parts Sociales. {{Amandine Montcornet|PER}} a renoncé à son droit de préemption par courrier du 28 mars 2026.

CECI EXPOSÉ, IL A ÉTÉ CONVENU CE QUI SUIT :`,
    `ARTICLE 1 - CESSION
Le Cédant cède au Cessionnaire, qui accepte, 760 Parts Sociales de la Société.

ARTICLE 2 - PRIX
Le prix est fixé à 1 140 000 euros, soit 1 500 euros par Part Sociale. Il est payé comptant par virement sur le compte CARPA ouvert au nom de {{Nivoley Aubertin|ORG}} :
IBAN : {{${iban(r)}|IBAN}}
Référence à rappeler : {{CESS-BDM-2026/118|REF}}

ARTICLE 3 - COMPLÉMENT DE PRIX
Si l'Excédent Brut d'Exploitation de l'exercice 2026 dépasse 310 000 euros, le Cessionnaire verse un complément égal à 20 % de l'excédent. À défaut d'accord, le montant est arrêté par un expert désigné par le Président du Tribunal.

ARTICLE 4 - DIRECTION
M. {{Montcornet|PER}} démissionne de ses fonctions de gérant à la Date de Réalisation. Il assure un accompagnement de six mois, joignable au {{+33 6 39 98 60 12|TEL}} ou à l'adresse {{fabrice.montcornet@marsan-bois.example|EMAIL}}.`,
    ...Array.from({ length: 21 }, (_, i) =>
      [0, 1, 2]
        .map((j) => {
          const [title, body] = clause[(i * 3 + j) % clause.length];
          return `ARTICLE ${5 + i * 3 + j} - ${title.toUpperCase()}\n${body} Un délai de ${r.int(5, 60)} jours calendaires s'applique. Au-delà, la Partie défaillante est redevable d'une indemnité forfaitaire de ${money(r.int(1000, 90000))} euros, sans préjudice de tous Dommages et Intérêts.`;
        })
        .join("\n\n"),
    ),
    ...Array.from({ length: 6 }, (_, i) =>
      [
        `ANNEXE ${i + 1} - LISTE DU PERSONNEL`,
        "Matricule\tNom et prénom\tDate de naissance\tN° de sécurité sociale\tEmploi\tSalaire brut",
        list(22, () => {
          const [g, f] = person(r);
          const born = `${two(r.int(1, 28))}/${two(r.int(1, 12))}/${r.int(1962, 2003)}`;
          return `{{BDM-${r.digits(4)}|EMP}}\t{{${f.toUpperCase()} ${g}|PER}}\t{{${born}|DOB}}\t{{${r.int(1, 2)} ${born.slice(8)} ${born.slice(3, 5)} ${two(r.int(1, 95))} ${r.digits(3)} ${r.digits(3)} ${two(r.int(1, 97))}|NIR}}\t${r.pick(["Menuisier", "Cariste", "Comptable", "Chef d'équipe", "Assistante commerciale"])}\t${money(r.int(1850, 4900))}`;
        }),
      ].join("\n"),
    ),
    ...Array.from({ length: 5 }, (_, i) =>
      [
        `ANNEXE ${i + 7} - CONTRATS EN COURS`,
        list(16, () => {
          const [g, f] = person(r);
          return `Contrat {{CT-${r.digits(3)}-${r.int(19, 26)}|REF}} conclu le ${day(r, r.int(2019, 2026))} avec {{${r.pick(trade)}|ORG}}, représentée par ${r.pick(["M.", "Mme"])} {{${g} ${f}|PER}}, pour un montant annuel de ${money(r.int(2000, 88000))} euros hors taxes, renouvelable par tacite reconduction.`;
        }),
      ].join("\n"),
    ),
    `Fait à {{Bayonne|LOC}}, le 30 avril 2026, en quatre exemplaires originaux.

Le Cédant\t\tLe Cessionnaire
{{Fabrice MONTCORNET|PER}}\t\t{{HOLDING QUESNAULT PARTICIPATIONS|ORG}}
{{Valérie MONTCORNET|PER}}\t\t{{Quentin QUESNAULT|PER}}

Bon pour cession de 760 parts\t\tBon pour acceptation`,
  ];
  return paginate(
    pages,
    "Cession {{Bois et Dérivés du Marsan|ORG}} / {{Quesnault|PER}} - Projet confidentiel",
  );
}

// 4. Accounting export: customer, supplier and expense ledgers.
function ledgers() {
  const r = random(909091);
  const label = () => {
    const [g, f] = person(r);
    const org = r.pick(trade);
    return r.pick([
      `Facture {{${r.pick(["F", "FC", "FAC"])}${r.digits(6)}|REF}} {{${org.toUpperCase()}|ORG}}`,
      `VIR SEPA {{${org.toUpperCase()}|ORG}}`,
      `NDF {{${f.toUpperCase()} ${g}|PER}} déplacement client`,
      `Remb. frais {{${g} ${f}|PER}}`,
      `PRLV URSSAF trimestre ${r.int(1, 4)}`,
      `Loyer entrepôt mois de mars`,
      `Régularisation TVA déductible`,
      `Écart de règlement`,
      `Acompte {{${org}|ORG}}`,
      `Salaire {{${f}|PER}} ${two(r.int(1, 12))}/2025`,
      `CB PEAGE AUTOROUTE ${r.int(3, 48)},${r.digits(2)}`,
      `Abonnement logiciel licence annuelle`,
    ]);
  };
  const pages = [
    `GRAND LIVRE GÉNÉRAL DÉFINITIF
Société : {{TRANSVALLÉE LOGISTIQUE|ORG}}
Période : 01/01/2025 au 31/12/2025
Édité le 16/02/2026 par {{s.zapparoli@transvallee.example|EMAIL}}
Établissement principal : {{33 chemin de la Fontaine aux Ânes, 02100 Saint-Quentin|ADR}}
SIRET : {{538 640 172 00015|SIRET}}   APE : 5229B   TVA : {{FR27538640172|TVA}}`,
    ...Array.from({ length: 38 }, (_, i) =>
      [
        `Compte ${r.pick(["401", "411", "421", "512", "606", "625", "641"])}000 ${r.pick(accounts)}`,
        "Date\tJournal\tPièce\tLibellé\tDébit\tCrédit\tSolde",
        list(
          26,
          () =>
            `${day(r, 2025)}\t${r.pick(["ACH", "VTE", "BQ1", "OD", "PAI"])}\t${r.int(1000, 9999)}\t${label()}\t${money(r.int(10, 24000))},${r.digits(2)}\t\t${money(r.int(10, 240000))},${r.digits(2)}`,
        ),
        `Total compte\t\t\t\t${money(r.int(9000, 900000))},00\t${money(r.int(9000, 900000))},00\t`,
        i % 9 === 4
          ? `Note du réviseur : solde à justifier, voir avec {{Stéphane Zapparoli|PER}} ou son adjointe {{Nadège|PER}} avant le 28/02.`
          : "À reporter",
      ].join("\n"),
    ),
    [
      "COORDONNÉES DES TIERS",
      "Code\tRaison sociale\tAdresse\tTéléphone\tCourriel\tIBAN",
      list(18, (i) => {
        const mail = `compta${i}@tiers-${i}.example`;
        return `${r.pick(["C", "F"])}${two(i)}00\t{{${trade[i]}|ORG}}\t{{${address(r)}|ADR}}\t{{01 99 00 ${r.digits(2)} ${r.digits(2)}|TEL}}\t{{${mail}|EMAIL}}\t{{${iban(r)}|IBAN}}`;
      }),
    ].join("\n"),
  ];
  return paginate(
    pages,
    "{{TRANSVALLÉE LOGISTIQUE|ORG}}   Grand livre   Exercice 2025",
  );
}

const sources: [string, string, string][] = [
  ["annual-accounts", "accounting", annualAccounts()],
  ["auditor-report", "audit", auditorReport()],
  ["share-transfer", "legal", shareTransfer()],
  ["ledgers", "accounting", ledgers()],
];
export const longDocuments: Case[] = sources.map(([id, domain, source]) => ({
  corpus: "long-documents",
  suite: id,
  id,
  split: "holdout",
  difficulty: "realistic-layout",
  domain,
  ...unmark(source),
}));

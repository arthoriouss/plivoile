import { describe, expect, it } from "vitest";
import { measure, print, type Case } from "./measure";

// Independently authored fictional French notes. Gold spans are explicit.
const make = (id: string, text: string, values: [string, string][]): Case => ({
  corpus: "fresh-independent",
  suite: "fresh-holdout",
  split: "holdout",
  difficulty: "ordinary-formatting",
  id,
  domain: "fictional-office",
  text,
  expected: values.map(([value, kind]) => {
    const start = text.indexOf(value);
    if (start < 0) throw new Error("Synthetic annotation mismatch");
    const offset = [...text.slice(0, start)].length;
    return [offset, offset + [...value].length, kind];
  }),
});

const cases: Case[] = [
  make(
    "h01",
    "Rendez-vous avec Mme Camille Delaunay, 14 rue des Tilleuls, 44000 Nantes. camille.delaunay@atelier-luciole.fr",
    [
      ["Camille Delaunay", "PER"],
      ["14 rue des Tilleuls, 44000 Nantes", "ADR"],
      ["camille.delaunay@atelier-luciole.fr", "EMAIL"],
    ],
  ),
  make(
    "h02",
    "M. Hugo Perrin confirme le devis. Écrire à hugo.perrin@menuiserie-bleuet.fr ou appeler 06 42 18 73 59.",
    [
      ["Hugo Perrin", "PER"],
      ["hugo.perrin@menuiserie-bleuet.fr", "EMAIL"],
      ["06 42 18 73 59", "TEL"],
    ],
  ),
  make(
    "h03",
    "Dossier de Léa Martin, 8 avenue Victor-Hugo, 31000 Toulouse ; tél. 07.61.25.84.30",
    [
      ["Léa Martin", "PER"],
      ["8 avenue Victor-Hugo, 31000 Toulouse", "ADR"],
      ["07.61.25.84.30", "TEL"],
    ],
  ),
  make(
    "h04",
    "Société fictive L'Atelier des Brumes — SIRET 732 829 320 00074, 3 place du Marché, 67000 Strasbourg.",
    [
      ["L'Atelier des Brumes", "ORG"],
      ["732 829 320 00074", "SIRET"],
      ["3 place du Marché, 67000 Strasbourg", "ADR"],
    ],
  ),
  make(
    "h05",
    "Pour Inès Robert, merci d'envoyer le bon à ines.robert@papeterie-orion.fr. Nouveau numéro : 06-18-27-36-45.",
    [
      ["Inès Robert", "PER"],
      ["ines.robert@papeterie-orion.fr", "EMAIL"],
      ["06-18-27-36-45", "TEL"],
    ],
  ),
  make(
    "h06",
    "M. Yanis Lopez habite 27 boulevard des Arts, 21000 Dijon. Contact : y.lopez@studio-ardoise.fr",
    [
      ["Yanis Lopez", "PER"],
      ["27 boulevard des Arts, 21000 Dijon", "ADR"],
      ["y.lopez@studio-ardoise.fr", "EMAIL"],
    ],
  ),
  make(
    "h07",
    "La SARL fictive Comptoir des Pins (SIRET: 519 406 287 00031) déménage au 5 rue des Érables, 74000 Annecy.",
    [
      ["Comptoir des Pins", "ORG"],
      ["519 406 287 00031", "SIRET"],
      ["5 rue des Érables, 74000 Annecy", "ADR"],
    ],
  ),
  make("h08", "Appeler Zoé Garnier au 07 88 02 41 63 après 16 h.", [
    ["Zoé Garnier", "PER"],
    ["07 88 02 41 63", "TEL"],
  ]),
  make(
    "h09",
    "Élodie Faure — elodie.faure@grain-de-sel.fr — 19 impasse du Lavoir, 33000 Bordeaux.",
    [
      ["Élodie Faure", "PER"],
      ["elodie.faure@grain-de-sel.fr", "EMAIL"],
      ["19 impasse du Lavoir, 33000 Bordeaux", "ADR"],
    ],
  ),
  make(
    "h10",
    "Atelier fictif Les Cartons Verts, SIRET 843 210 695 00026, standard 05 56 18 29 40.",
    [
      ["Les Cartons Verts", "ORG"],
      ["843 210 695 00026", "SIRET"],
      ["05 56 18 29 40", "TEL"],
    ],
  ),
  make(
    "h11",
    "Courrier pour M. Noé Chevalier, 42 rue des Lilas, 59000 Lille.",
    [
      ["Noé Chevalier", "PER"],
      ["42 rue des Lilas, 59000 Lille", "ADR"],
    ],
  ),
  make(
    "h12",
    "Réponse de Sarah Benali : sarah.benali@librairie-azur.fr ; portable 06 73 14 52 08.",
    [
      ["Sarah Benali", "PER"],
      ["sarah.benali@librairie-azur.fr", "EMAIL"],
      ["06 73 14 52 08", "TEL"],
    ],
  ),
  make(
    "h13",
    "Bureau fictif La Fabrique du Canal, SIRET : 901 234 567 00018, 6 quai des Forges, 59000 Lille.",
    [
      ["La Fabrique du Canal", "ORG"],
      ["901 234 567 00018", "SIRET"],
      ["6 quai des Forges, 59000 Lille", "ADR"],
    ],
  ),
  make(
    "h14",
    "Mina Haddad préfère le courriel mina.haddad@cuisine-tilleul.fr.",
    [
      ["Mina Haddad", "PER"],
      ["mina.haddad@cuisine-tilleul.fr", "EMAIL"],
    ],
  ),
  make(
    "h15",
    "Adresse de M. Paul Renaud : 2 chemin du Moulin, 35000 Rennes ; téléphone 02.99.18.27.36.",
    [
      ["Paul Renaud", "PER"],
      ["2 chemin du Moulin, 35000 Rennes", "ADR"],
      ["02.99.18.27.36", "TEL"],
    ],
  ),
  make(
    "h16",
    "Fictionnel : EURL Le Jardin Minuscule, identifiant SIRET 612 345 678 00049.",
    [
      ["Le Jardin Minuscule", "ORG"],
      ["612 345 678 00049", "SIRET"],
    ],
  ),
  make(
    "h17",
    "Mme Alice Moreau, 11 rue des Acacias, 67000 Strasbourg ; alice.moreau@petit-atelier.fr.",
    [
      ["Alice Moreau", "PER"],
      ["11 rue des Acacias, 67000 Strasbourg", "ADR"],
      ["alice.moreau@petit-atelier.fr", "EMAIL"],
    ],
  ),
  make(
    "h18",
    "Pour le livreur : joindre Sami Diallo au 06 24 35 46 57, de préférence le matin.",
    [
      ["Sami Diallo", "PER"],
      ["06 24 35 46 57", "TEL"],
    ],
  ),
  make(
    "h19",
    "Le siège fictif de Maison des Nuages est au 31 avenue du Parc, 06000 Nice.",
    [
      ["Maison des Nuages", "ORG"],
      ["31 avenue du Parc, 06000 Nice", "ADR"],
    ],
  ),
  make(
    "h20",
    "Mme Claire Vidal, claire.vidal@bureau-mistral.fr, standard 04 91 28 37 46.",
    [
      ["Claire Vidal", "PER"],
      ["claire.vidal@bureau-mistral.fr", "EMAIL"],
      ["04 91 28 37 46", "TEL"],
    ],
  ),
  make(
    "h21",
    "Contrôle financier : facture de 1 248,50 €, TVA 20 %, échéance au 15/09/2026.",
    [],
  ),
  make(
    "h22",
    "Budget prévisionnel de 8 400 € ; acompte réglé 2 100 € ; solde dû 6 300 €.",
    [],
  ),
  make(
    "h23",
    "Remboursement estimé à 37,90 € et remise commerciale de 12 % sur le total.",
    [],
  ),
  make(
    "h24",
    "Le compte de résultat indique 42 650 € de chiffre d'affaires et 3 200 € de charges.",
    [],
  ),
];

describe("fresh independent holdout", () => {
  it("keeps annotations valid and reports aggregates only when requested", () => {
    expect(cases).toHaveLength(24);
    expect(cases.filter((item) => item.expected.length === 0)).toHaveLength(4);
    for (const item of cases) {
      expect(
        item.expected.every(
          ([start, end]) => start >= 0 && end <= [...item.text].length,
        ),
      ).toBe(true);
    }
    const report = measure(cases);
    if (process.env.PLIVOILE_BENCH === "1")
      print(report, "Fresh independent holdout");
    expect(report.cases).toBe(24);
    expect(report.total.positiveCases).toBe(20);
    expect(report.total.gold).toBe(54);
    expect(report.total.covered).toBeGreaterThanOrEqual(49);
    expect(report.total.completeCases).toBeGreaterThanOrEqual(15);
    expect(report.total.falsePositives).toBeLessThanOrEqual(1);
    expect(report.negativeCasesWithHits).toBe(0);
  });
});

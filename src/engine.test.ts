import { describe, it, expect } from "vitest";
import {
  detect,
  labels,
  locate,
  makeEntry,
  maskLines,
  restore,
  RestoreError,
  missing,
  suggest,
  commonWords,
  transform,
} from "./engine";
import { needsPassphrase, seal, sealHere, unlock } from "./vault";
import { residuals } from "./residuals";
describe("Pseudonymisation locale", () => {
  it("protects the entire international email and restores its exact spelling", () => {
    for (const address of [
      "léa.durand@example.org",
      "zoe\u0301@école.example",
      "élise+paie @ école . example",
      "l’oiseau@example.org",
      "contact@exemple.fr.eu",
      "léa.durand @ service.école.fr",
      "noël.o'brien@école.fr",
    ]) {
      const original = "Contact : " + address + ".";
      const entries = detect(original);
      const emails = entries.filter((e) => e.kind === "EMAIL");
      expect(emails.length).toBe(1);
      expect(emails[0].value === address).toBe(true);
      const copy = transform(original, locate(original, entries));
      expect(copy === "Contact : " + emails[0].token + ".").toBe(true);
      expect(transform(copy, restore(copy, entries)) === original).toBe(true);
    }
  });
  it("does not join separate words or incomplete addresses", () => {
    for (const text of [
      "Adresse @ confirmer",
      "@exemple.fr",
      "équipe @ site . 42",
    ]) {
      expect(detect(text).some((e) => e.kind === "EMAIL")).toBe(false);
    }
  });
  it.each([
    ["jean@example.org", "EMAIL"],
    ["+33 6 11 22 33 44", "TEL"],
    ["012 345 678 00001", "SIRET"],
    ["123456789", "SIREN"],
    ["Orme SAS", "ORG"],
    ["M. Jean Martin", "PER"],
    ["FR76 3000 6000 0112 3456 7890 189", "IBAN"],
  ])("signale %s", (text, kind) => {
    expect(detect(text).map((e) => e.kind)).toContain(kind);
  });
  it("réutilise le même jeton dans la mission, indépendamment de la position", () => {
    const s = "Orme SAS, Orme SAS";
    const [a] = detect(s);
    const b = detect("Texte Orme SAS", [a]);
    expect(b).toEqual([a]);
    const copy = transform(s, locate(s, b));
    expect(copy).toBe(a.token + ", " + a.token);
    expect(transform(copy, restore(copy, b))).toBe(s);
    expect(() => restore(copy, detect(s))).toThrow(/inconnu/);
  });
  it("refuse les marqueurs altérés et les faux retours", () => {
    const a = makeEntry("A");
    for (const text of [
      "rien",
      a.token.toLowerCase(),
      a.token + " [[FAUX]]",
      a.token.slice(0, -3) + "]]",
    ])
      expect(() => restore(text, [a])).toThrow();
    expect(() => detect(a.token)).toThrow();
  });
  it("signale un marqueur tronqué et dit où", () => {
    const a = makeEntry("Horizon");
    const bare = a.token.slice(2, -2);
    for (const text of [
      a.token + "\n" + bare.slice(0, -4),
      a.token + "\n" + bare.toLowerCase(),
    ]) {
      expect(() => restore(text, [a])).toThrow(/incomplet/);
      try {
        restore(text, [a]);
      } catch (e) {
        expect(e).toBeInstanceOf(RestoreError);
        expect((e as RestoreError).at).toBe(a.token.length + 1);
      }
    }
  });
  it("restitue un code exact rendu sans crochets, échappé ou en gras", () => {
    const a = makeEntry("Horizon");
    const b = makeEntry("Jeanne Morel", "PER");
    const bare = b.token.slice(2, -2);
    const text =
      "Projet " +
      bare +
      ", **" +
      bare +
      "**, \\[\\[" +
      bare +
      "\\]\\] et " +
      a.token +
      " (" +
      "[" +
      bare +
      "])";
    const spans = restore(text, [a, b]);
    expect(transform(text, spans)).toBe(
      "Projet Jeanne Morel, **Jeanne Morel**, Jeanne Morel et Horizon (Jeanne Morel)",
    );
    expect(spans.filter((s) => s.loose)).toHaveLength(4);
  });
  it("ne restitue jamais un code proche ou d’une autre mission", () => {
    const a = makeEntry("Horizon");
    const other = makeEntry("Ailleurs");
    // One digit changed: no value is restored by similarity.
    const near = a.token.slice(2, -3) + (a.token.at(-3) === "A" ? "B" : "A");
    expect(() => restore("Voir " + near, [a])).toThrow(/incomplet/);
    expect(() => restore("Voir " + other.token, [a])).toThrow(/inconnu/);
    // Glued to a word, an exact code still restores.
    const glued = "Préparé par" + a.token.slice(2, -2) + "]";
    expect(transform(glued, restore(glued, [a]))).toBe("Préparé parHorizon");
  });
  it("liste les valeurs du projet absentes d’une réponse", () => {
    const a = makeEntry("Horizon");
    const b = makeEntry("Jeanne Morel", "PER");
    expect(missing(restore(a.token, [a, b]), [a, b])).toEqual([b]);
  });
  it("ne compte absentes que les valeurs envoyées, une fois chacune", () => {
    const a = makeEntry("Horizon");
    const b = makeEntry("Jeanne Morel", "PER");
    const twin = makeEntry("Jeanne Morel", "ORG");
    const kept = makeEntry("Messieurs");
    const spans = restore(a.token, [a, b, twin, kept]);
    const sent = new Set([a.token, b.token, twin.token]);
    expect(missing(spans, [a, b, twin, kept], sent)).toEqual([b]);
    expect(missing(restore(a.token + b.token, [a, b]), [a, b], sent)).toEqual(
      [],
    );
  });
  it("accepte un identifiant ordinaire proche d’un marqueur", () => {
    const a = makeEntry("Horizon");
    const text = "Le contrat " + a.token + ", voir export_2024120115.csv";
    expect(transform(text, restore(text, [a]))).toBe(
      "Le contrat Horizon, voir export_2024120115.csv",
    );
  });
  it("reconnaît les blocs d’adresse d’un avis ou d’un courrier", () => {
    const text =
      "Cabinet Recette\nPour le compte de SCI Les Tilleuls (démo)\nBérénice Lefèvre\n12 rue des Tilleuls\n68100 Mulhouse\nAvis d’échéance N° 2026-000003\nPour le compte de Indivision Roche\nAntoine Petit\n5 rue d’Alsace, 68000 Colmar\nen indiquant la référence\n2026-000036.";
    expect(detect(text).map((e) => e.kind + " " + e.value)).toEqual([
      "PER Antoine Petit",
      "ORG Cabinet Recette",
      "ORG SCI Les Tilleuls",
      "ORG Indivision Roche",
      "ADR 12 rue des Tilleuls",
      "ADR 5 rue d’Alsace, 68000 Colmar",
      "LOC 68100 Mulhouse",
      "LOC 68000 Colmar",
      "REF 2026-000003",
      "REF 2026-000036",
      "PER Bérénice Lefèvre",
    ]);
  });
  it("laisse visibles les montants, dates et intitulés proches", () => {
    const text =
      "Total : 12000 EUR au 14/12/2026.\nN° SIRET de l’entité.\nRéférence : voir annexe.\nLe Conseil Supérieur\nde l’Ordre.";
    expect(detect(text)).toEqual([]);
  });
  it("écarte une détection qui chevauche une valeur déjà relue", () => {
    const known = makeEntry("Siège : 12", "LIBRE");
    const entries = detect("Siège : 12 rue des Lilas, Ville Fictive.", [known]);
    expect(entries).toEqual([known]);
  });
  it("refuse un chevauchement partiel", () => {
    expect(() => locate("ABCD", [makeEntry("AB"), makeEntry("BCD")])).toThrow();
  });
  it("ne remplace pas un libellé complet par une sous-chaîne", () => {
    const entries = [makeEntry("Jean"), makeEntry("Jean Martin")];
    expect(transform("Jean Martin", locate("Jean Martin", entries))).toBe(
      entries[1].token,
    );
  });
});
it("authentifie la sauvegarde et refuse les données modifiées", async () => {
  const entries = [makeEntry("Horizon")],
    pass = "mot de passe fictif";
  const blob = await seal(entries, pass);
  const raw = new Uint8Array(await blob.arrayBuffer());
  expect(await blob.text()).not.toContain("Horizon");
  expect(await unlock(raw, pass)).toEqual(entries);
  await expect(unlock(raw, pass + "!")).rejects.toThrow();
  raw[raw.length - 1] ^= 1;
  await expect(unlock(raw, pass)).rejects.toThrow();
});
it("ouvre sans phrase un coffre lié à cet ordinateur, et seulement ici", async () => {
  const entries = [makeEntry("Horizon"), makeEntry("Brume", "NOM")];
  const key = () =>
    crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
  const here = await key();
  const blob = await sealHere(entries, here);
  const raw = new Uint8Array(await blob.arrayBuffer());
  expect(await blob.text()).not.toContain("Horizon");
  expect(needsPassphrase(raw)).toBe(false);
  expect(await unlock(raw, "", here)).toEqual(entries);
  // Another computer, or a build without the key, cannot open it.
  await expect(unlock(raw, "", await key())).rejects.toThrow(
    "autre ordinateur",
  );
  await expect(unlock(raw, "mot de passe fictif")).rejects.toThrow(
    "ne s’ouvre que sur l’ordinateur",
  );
  raw[raw.length - 1] ^= 1;
  await expect(unlock(raw, "", here)).rejects.toThrow();
  // A passphrase vault still opens, and still asks for its phrase.
  const old = new Uint8Array(
    await (await seal(entries, "mot de passe fictif")).arrayBuffer(),
  );
  expect(needsPassphrase(old)).toBe(true);
  await expect(unlock(old, "", here)).rejects.toThrow("phrase secrète");
  expect(await unlock(old, "mot de passe fictif", here)).toEqual(entries);
});
describe("Aide à la vérification", () => {
  it("numérote les libellés lisibles par type", () => {
    const entries = [
      makeEntry("Jean Martin", "PER"),
      makeEntry("Orme SAS", "ORG"),
      makeEntry("Léa Brume", "PER"),
    ];
    const names = labels(entries);
    expect(entries.map((e) => names.get(e.token))).toEqual([
      "Personne 1",
      "Société 1",
      "Personne 2",
    ]);
  });
  it("suggère un nom propre non reconnu, hors début de phrase", () => {
    const text =
      "Note — Exercice 2026\nLa société Orme SAS est représentée par M. Jean Martin. Le contrat Horizon est renouvelé.";
    expect(suggest(text, detect(text))).toEqual(["Horizon"]);
  });
  it("protège le nom seul après une civilité et ignore les débuts de paragraphe", () => {
    const text =
      "Entité auditée : Brume SAS.\n\nNotre interlocuteur est M. Hugo Renard.\n\nMonsieur Renard confirme la cession.";
    const entries = detect(text);
    const hugo = entries.find((e) => e.value === "Hugo Renard")!;
    expect(entries.find((e) => e.value === "Renard")).toEqual({
      value: "Renard",
      kind: "NOM",
      token: hugo.token.replace("PER_", "NOM_"),
    });
    expect(suggest(text, entries)).toEqual([]);
  });
  it("signale un nom partiel sans nom complet connu", () => {
    const text =
      "Entité auditée : Brume SAS.\n\nMonsieur Renard confirme la cession.";
    expect(detect(text).map((e) => e.value)).not.toContain("Renard");
    expect(suggest(text, detect(text))).toEqual(["Renard"]);
  });
  it("garde les noms composés et le prénom après deux-points", () => {
    const text =
      "Note — Exercice 2026\nDésignation Montant\nPréparée par Hélène Marchetti-Rousseau, expert-comptable.\nContact comptable : Margaux Villeneuve\nLe dossier Saint-Aubin avance.";
    // A known given name makes the compound name a detection, not a hint.
    expect(detect(text).map((e) => e.value)).toEqual(
      expect.arrayContaining([
        "Hélène Marchetti-Rousseau",
        "Margaux Villeneuve",
      ]),
    );
    // A heading of accounts is never offered ("Désignation Montant").
    expect(suggest(text, detect(text))).toEqual(["Saint-Aubin"]);
  });
  it("ne propose pas un mot que le document écrit aussi en minuscules", () => {
    const text =
      "Le bilan montre un résultat net positif.\nTableau : Résultat Quelvenec\nLa société Quelvenec SAS.";
    expect(suggest(text, [])).toEqual(["Quelvenec"]);
    expect(commonWords(text, "Résultat")).toBe(true);
    expect(commonWords(text, "RÉSULTAT")).toBe(true);
    expect(commonWords(text, "Quelvenec")).toBe(false);
  });
  it("ne garde pas un mot banal en tête de phrase ni un tiret final", () => {
    const text = "Objet : Contrat Orme.\nMonsieur Renard-. Selon Paris, rien.";
    expect(suggest(text, [])).toEqual(["Orme", "Renard"]);
  });
  it("reconnaît une société dont le nom contient des petits mots", () => {
    const text =
      "Note de Brume SAS.\nLe bail de la Brasserie des Tilleuls SAS est signé avec Vins d’Alsace et Fils SARL.";
    const values = detect(text).map((e) => e.value);
    expect(values).toContain("Brume SAS");
    expect(values).toContain("Brasserie des Tilleuls SAS");
    expect(values).toContain("Vins d’Alsace et Fils SARL");
    expect(values).not.toContain("Note de Brume SAS");
  });
  it("propose tous les noms d’un long document, sans les titres de comptes", () => {
    // Fictional names, none of which the rules know.
    const names = Array.from(
      { length: 30 },
      (_, i) =>
        "Quel" + "bcdfglmnprstvz"[i % 14] + "ou" + "aeiou"[i % 5] + "nec",
    );
    const text = names.map((n) => "Vu le dossier " + n + ".").join("\n");
    expect(suggest(text, [])).toEqual(names);
    const titles =
      "Tableau des Dotations Reprises, Taux Échéance et Libellé Débit Crédit Solde du dossier Quelvenec.";
    expect(suggest(titles, [])).toEqual(["Quelvenec"]);
  });
  it("ne suggère rien de déjà protégé ni de banal", () => {
    const h = makeEntry("Horizon");
    expect(suggest("Le contrat Horizon. Selon Paris, rien.", [h])).toEqual([]);
  });
});

describe("Règles sans valeur connue", () => {
  const found = (text: string) =>
    detect(text).map((e) => e.kind + " " + e.value);
  it("tolère le bruit OCR après une étiquette, pas ailleurs", () => {
    expect(found("Contact : lea @ example . invalid")).toEqual([
      "EMAIL lea @ example . invalid",
    ]);
    expect(found("Tél : 06.00.00.00.0O")).toEqual(["TEL 06.00.00.00.0O"]);
    expect(found("SIREN : 000 000 0II")).toEqual(["SIREN 000 000 0II"]);
    expect(found("Tél : +33 (0)1 00 00 00 00")).toEqual([
      "TEL +33 (0)1 00 00 00 00",
    ]);
    expect(found("Domicilié au 8 sente des Nuées")).toEqual([
      "ADR 8 sente des Nuées",
    ]);
    // Without a label, letters among digits are not a number.
    expect(found("Lot 06.00.00.00.0O et code OIOIOIOII.")).toEqual([]);
    expect(found("Rendez-vous @ 10h au bureau.")).toEqual([]);
  });
  it("lit les accents décomposés et garde la forme du document", () => {
    const text =
      "Élise est née le 04/05/1990, signé Élise Brumelune.".normalize("NFD");
    const entries = detect(text);
    expect(entries.map((e) => e.kind + " " + e.value)).toEqual(
      expect.arrayContaining([
        "DOB 04/05/1990",
        "PER " + "Élise Brumelune".normalize("NFD"),
      ]),
    );
    expect(entries.every((e) => text.includes(e.value))).toBe(true);
    // Unrelated decomposed text gives nothing.
    expect(detect("Le café du marché est fermé.".normalize("NFD"))).toEqual([]);
  });
  it("lit les espaces insécables comme des espaces sans changer la valeur", () => {
    const value = "06\u202f12\u202f34\u202f56\u202f78";
    expect(found("Tél\u00a0: " + value)).toEqual(["TEL " + value]);
  });
  it("reconnaît une date de naissance, pas une autre date", () => {
    expect(found("Salariée née le 04/05/1990 à Brumeville.")).toContain(
      "DOB 04/05/1990",
    );
    expect(found("Date de naissance : 3 mars 1985")).toContain(
      "DOB 3 mars 1985",
    );
    expect(found("Facture du 04/05/2026.")).toEqual([]);
  });
  it("reconnaît un NIR et un IBAN étranger", () => {
    expect(found("NIR 2 90 05 75 123 456 78")).toEqual([
      "NIR 2 90 05 75 123 456 78",
    ]);
    expect(found("IBAN DE89 3704 0044 0532 0130 00")).toEqual([
      "IBAN DE89 3704 0044 0532 0130 00",
    ]);
    expect(found("Le montant 1 234 567 est arrêté.")).toEqual([]);
  });
  it("reconnaît un IBAN abîmé par la reconnaissance de texte, pas un numéro de TVA", () => {
    expect(
      found("Le compte FR76 3000 4012 3400 012547853960 VOIS présente"),
    ).toEqual(["IBAN FR76 3000 4012 3400 012547853960"]);
    expect(found("Compte FR76 3OOO 4012 34I0 0123 45")).toEqual([
      "IBAN FR76 3OOO 4012 34I0 0123 45",
    ]);
    expect(found("TVA FR12 345 678 901")).not.toContainEqual(
      expect.stringMatching(/^IBAN/),
    );
  });
  it("reconnaît un code interne, un matricule après son libellé", () => {
    expect(found("Facture FAC-X-018 ; matricule PAIE-X-011")).toEqual([
      "EMP PAIE-X-011",
      "REF FAC-X-018",
    ]);
    // A hyphenated word or an acronym without digit is not a code.
    expect(found("Le PDG de SAINT-ÉMILION et la TVA-UE.")).toEqual([]);
  });
  it("reconnaît une entreprise par son nom de métier", () => {
    expect(found("Virement reçu de Coopérative des Nuages.")).toContain(
      "ORG Coopérative des Nuages",
    );
    expect(found("La fonderie du village ferme.")).toEqual([]);
  });
  it("reconnaît un prénom courant suivi d’un nom, ou une initiale", () => {
    expect(
      found("Rapport signé par Maëlle Duvallon, revu par N. Clairval."),
    ).toEqual(["PER Maëlle Duvallon", "PER N. Clairval"]);
    // A capitalised given name alone, or before a lowercase word, stays.
    expect(found("Hugo a validé. Merci Léa pour tout.")).toEqual([]);
  });
});

describe("Lignes illisibles d’une page reconnue", () => {
  const text = "Objet : relevé\nCompte FR76 VOIS EEE TOES\nFait à Lyon";
  const line = "Compte FR76 VOIS EEE TOES";

  it("masque la ligne entière, même autour d’une valeur détectée", () => {
    const inner = makeEntry("FR76 VOIS", "IBAN");
    const entries = maskLines([line, line, " "], [inner], []);
    expect(entries.map((e) => e.kind)).toEqual(["IBAN", "LIGNE"]);
    const spans = locate(text, entries);
    expect(spans.map((s) => s.entry.kind)).toEqual(["LIGNE"]);
    const copy = transform(text, spans);
    expect(copy).not.toContain("VOIS");
    expect(transform(copy, restore(copy, entries))).toBe(text);
  });

  it("garde le code d’une ligne déjà dans le projet et ne double pas une valeur", () => {
    const known = makeEntry(line, "LIGNE");
    expect(maskLines([line], [], [known])).toEqual([known]);
    const kept = makeEntry(line, "LIBRE");
    expect(maskLines([line], [kept], [])).toEqual([kept]);
  });

  it("refuse une valeur qui ne déborde qu’à moitié sur la ligne masquée", () => {
    const across = makeEntry("TOES\nFait", "LIBRE");
    expect(() => locate(text, maskLines([line], [across], []))).toThrow(
      /chevauchent/,
    );
  });
});

describe("Valeurs coupées par un retour à la ligne", () => {
  const values = (text: string) =>
    detect(text).map((e) => e.kind + ":" + e.value);
  const roundTrip = (text: string) => {
    const entries = detect(text);
    const copy = transform(text, locate(text, entries));
    expect(residuals(copy, entries)).toEqual([]);
    return { entries, copy, back: transform(copy, restore(copy, entries)) };
  };
  it("masks a phone number, a titled name and an address over two lines", () => {
    const text =
      "Contact : lea@exemple.invalid, 06 94 12\n05 33.\n" +
      "Représentée par Maître Alba\nPellerin-Morin, avocate.\n" +
      "Siège : 14 boulevard\nNeuve, 29200 Brest.";
    expect(values(text)).toEqual(
      expect.arrayContaining([
        "TEL:06 94 12 05 33",
        "PER:Alba Pellerin-Morin",
        "ADR:14 boulevard Neuve, 29200 Brest",
      ]),
    );
    const { copy, back } = roundTrip(text);
    expect(copy).not.toMatch(/94 12|05 33|Pellerin|boulevard|Neuve/);
    // The integrity of the rest: only the values change, line breaks kept
    // outside them; a restored value is written on one line.
    expect(copy.split("\n")).toHaveLength(3);
    expect(back).toBe(
      text.replace(/12\n05|Alba\nPel|boulevard\nNeuve/g, (m) =>
        m.replace("\n", " "),
      ),
    );
  });
  it("completes a town cut after its article", () => {
    const text = "Brume SAS 8 rue des Ajoncs, 17000 La\nRochelle\nFR76";
    expect(values(text)).toContain("ADR:8 rue des Ajoncs, 17000 La Rochelle");
    const { copy } = roundTrip(text);
    expect(copy).not.toMatch(/Rochelle/);
    // One line break at most: the next line stays visible.
    expect(copy).toMatch(/\nFR76$/);
  });
  it("leaves a function, a table number and a complete line alone", () => {
    expect(
      values(
        "Madame Alba Kerbrat\nPrésidente\nMonsieur Paul\nDirecteur financier",
      ),
    ).toEqual(["PER:Alba Kerbrat"]);
    expect(values("Tableau\n01 02 03\n04 05")).toEqual([]);
    expect(values("Siège : 3 rue Neuve, 29200 Brest\nTéléphone fixe")).toEqual([
      "ADR:3 rue Neuve, 29200 Brest",
      "LOC:29200 Brest",
    ]);
  });
  it("masks a postal code in brackets after a town", () => {
    const text =
      "L'agence de Vannes (56000), puis celle de La Roche-sur-Yon\n(85000).";
    expect(values(text)).toEqual(["LOC:56000", "LOC:85000"]);
    const { copy, back } = roundTrip(text);
    expect(copy).not.toMatch(/56000|85000/);
    expect(back).toBe(text);
  });
  it("leaves an amount in brackets after a heading visible", () => {
    expect(values("Résultat (12000)\nTotal (35000)\nde Paris (99000)")).toEqual(
      [],
    );
  });
});

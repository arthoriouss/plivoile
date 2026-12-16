import { describe, expect, it } from "vitest";
import {
  detect,
  detectWith,
  locate,
  restore,
  transform,
  makeEntry,
  noPreferences,
} from "./engine";

describe("French business fields", () => {
  it.each([
    ["Signataire : M. ", "Nolan Clairbois", "PER"],
    ["Signataire : Mme ", "Youna de La Brume", "PER"],
    ["NOM ET PRÉNOM : ", "YOUNA DU BOCAGE", "PER"],
    ["Contact : ", "A. Bellécume", "PER"],
    ["Salariée : ", "Ysée Brume-Chardon", "PER"],
    ["Dr ", "Inaya Lune-Rousse", "PER"],
    ["Fait à ", "La Rochelle", "LOC"],
    ["DOMICILIÉE À ", "SAINT-MALO", "LOC"],
    ["Adresse : ", "17 BIS RUE DE LA BRUME, 44000 NANTES", "ADR"],
    ["Siège : ", "8 rue des P0mmes", "ADR"],
    ["siren : ", "000.000.001", "SIREN"],
    ["SIRET : ", "000-000-001-00002", "SIRET"],
    ["NIR : ", "2-91-07-2B-000-001-00", "NIR"],
    ["Identifiant du salarié : ", "037-XY", "EMP"],
    ["MATRICULE DE PAIE : ", "730-AZ", "EMP"],
    ["Matricule RH:", "XT302", "EMP"],
    ["Pièce ", "2031/V/450", "REF"],
    ["Dossier : ", "K-0987", "REF"],
  ])("replaces exactly and restores case %#", (prefix, value, kind) => {
    for (const form of [
      prefix + value,
      (prefix + value).replaceAll(" ", "\u202f").normalize("NFD"),
    ]) {
      const entries = detect(form);
      const spans = locate(form, entries);
      expect(spans).toHaveLength(1);
      expect(spans[0].entry.kind).toBe(kind);
      expect(
        spans[0].entry.value.normalize("NFC").replaceAll("\u202f", " "),
      ).toBe(value);
      const copy = transform(form, spans);
      expect(transform(copy, restore(copy, entries))).toBe(form);
    }
  });
  it("separates the collective name from the following person", () => {
    const text = "Les Ateliers du Givre et Maëlle Clair-Bois";
    const entries = detect(text);
    expect(
      locate(text, entries).map((s) => [s.entry.kind, s.entry.value]),
    ).toEqual([
      ["ORG", "Les Ateliers du Givre"],
      ["PER", "Maëlle Clair-Bois"],
    ]);
    const copy = transform(text, locate(text, entries));
    expect(transform(copy, restore(copy, entries))).toBe(text);
  });
  it("does not override a project mapping or a disabled category", () => {
    const value = "123-ZY";
    const text = "Matricule : " + value;
    const prefs = { ...noPreferences, off: ["EMP"] };
    expect(detectWith(text, [], prefs)).toEqual({
      entries: [],
      withheld: [{ value, kind: "EMP" }],
    });
    const known = makeEntry(value, "LIBRE");
    expect(detectWith(text, [known], prefs).entries).toEqual([known]);
  });
  it.each([
    "Nom : Non Renseigné",
    "NOM : NON DISPONIBLE",
    "Lot 2-91-07-2B-000-001-00",
    "Matricule : 2026",
    "Matricule : non attribué",
    "Lot 312-ZX",
    "Dossier 2026/04/12",
    "Pièce : 2026",
    "Projet : A. Budget",
    "Le règlement est fait à réception.",
    "Le document est destiné à Direction.",
    "Nom :\nBudget Prévisionnel",
    "Total 000.000.123",
    "Contact : Service Client",
    "8 rue",
    "Compte 700-12",
    "Contact : M. Renard",
  ])("leaves ambiguous input for review %#", (text) =>
    expect(detect(text)).toEqual([]),
  );
});

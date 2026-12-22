import { describe, expect, it } from "vitest";
import { locate, makeEntry, restore, transform } from "./engine";
import {
  leftovers,
  residualCheck,
  residuals,
  uncoded,
  variantsOf,
} from "./residuals";
import { verifyCopy, word } from "./documents";

describe("contrôle de la copie produite", () => {
  const name = makeEntry("Éloïse d’Orme", "PER");
  it.each([
    "ELOISE D'ORME",
    "E\u0301loïse\u00a0  d’Orme",
    "élo\u200bïse d’orme",
    "Éloïse\nd’Orme",
  ])("repère une variante typographique %#", (text) => {
    expect(residuals(text, [name])).toEqual([name]);
  });
  it("reconnaît un identifiant regroupé et respecte les chiffres différents", () => {
    const id = makeEntry("123 456 789", "SIREN");
    expect(residuals("123.45-67 89", [id])).toEqual([id]);
    expect(residuals("123456780", [id])).toEqual([]);
  });
  it("ne recompose pas un numéro court avec les nombres voisins", () => {
    const ref = makeEntry("2025116", "REF");
    for (const text of [
      "Fourgon 13/06/2025 116 000 Rennes",
      "Exercice 2025\n116 lignes",
      "Exercice 2025\t116",
    ])
      expect(residuals(text, [ref])).toEqual([]);
    // Written with separators, or inside a longer number, it stays readable.
    for (const text of ["Facture 2025 116.", "Facture 2025-116", "X2025116"])
      expect(residuals(text, [ref])).toEqual([ref]);
    // A long identifier is still found over a line break.
    const siren = makeEntry("123 456 789", "SIREN");
    expect(residuals("123 456\n789", [siren])).toEqual([siren]);
  });
  it("ne rapproche pas les noms par ressemblance et ne cherche pas dans les codes émis", () => {
    const term = makeEntry("libre");
    expect(residuals(term.token, [term])).toEqual([]);
    expect(residuals("Éloïse d’Orne", [name])).toEqual([]);
  });
  it("vérifie aussi une variante restée dans une copie texte", async () => {
    const text = "ELOISE D’ORME";
    await expect(
      verifyCopy(new Blob([text]), "txt", text, [name]),
    ).rejects.toThrow(/subsiste/);
  });
  it("bloque un résidu fractionné entre plusieurs fragments Word", async () => {
    const blob = word([[{ text: "ELOISE " }, { text: "D'ORME", bold: true }]]);
    await expect(
      verifyCopy(blob, "docx", "ELOISE D'ORME", [name]),
    ).rejects.toThrow(/subsiste/);
  });
  it("refuse un fichier illisible ou différent du texte prévu", async () => {
    await expect(
      verifyCopy(new Blob(["x"]), "docx", "x", [name]),
    ).rejects.toThrow(/relire/);
    await expect(
      verifyCopy(new Blob(["autre"]), "txt", name.token, [name]),
    ).rejects.toThrow(/diffère/);
    await expect(
      verifyCopy(new Blob([new Uint8Array([255])]), "txt", "", [name]),
    ).rejects.toThrow(/relire/);
  });
  it("accepte une copie vérifiée sans modifier les correspondances", async () => {
    await expect(
      verifyCopy(word([[{ text: name.token }]]), "docx", name.token, [name]),
    ).resolves.toMatchObject({ text: name.token });
    expect(name.value).toBe("Éloïse d’Orme");
  });
});

describe("une valeur n’est pas un morceau d’un autre mot", () => {
  const she = makeEntry("elle", "PER");
  const dept = makeEntry("14", "NUM");
  it("ne remplace ni ne bloque une forme collée à des minuscules ou des chiffres", () => {
    const text = "La Rochelle, 2014 : elle signe, lot 14.";
    const copy = transform(text, locate(text, [she, dept]));
    expect(copy).toBe(
      "La Rochelle, 2014 : " + she.token + " signe, lot " + dept.token + ".",
    );
    expect(residuals(copy, [she, dept])).toEqual([]);
  });
  it("bloque toujours une forme collée à une majuscule ou isolée", () => {
    const firm = makeEntry("Ateliers Vauclair", "ORG");
    expect(residualCheck("&LAteliers Vauclair")(firm.value)).toBe(true);
    expect(residualCheck("Elle part.")("elle")).toBe(true);
    expect(residualCheck("ELLE")("elle")).toBe(true);
    expect(residualCheck("rochELLE")("elle")).toBe(true);
  });
  it("cherche un identifiant même dans un numéro plus long", () => {
    expect(residualCheck("TVA FR76848316709")("848316709")).toBe(true);
    expect(residualCheck("TVA FR76 848 316 709")("848316709")).toBe(true);
  });
  it("ne lit pas une valeur courte dans les chiffres d’un code émis", () => {
    const code = "[[NUM_14AB00000000]]";
    expect(residualCheck(uncoded("Lot " + code))("14")).toBe(false);
    expect(residualCheck(uncoded("Lot " + code + " 14"))("14")).toBe(true);
  });
});

describe("variantes proposées à la protection", () => {
  const role = makeEntry("L'associé unique", "PER");
  const text =
    "L'associé unique approuve. l’associé unique signe. L’ASSOCIE  UNIQUE date.";
  it("liste chaque forme exacte du document, sans la valeur elle-même", () => {
    expect(variantsOf(text, role.value)).toEqual([
      "l’associé unique",
      "L’ASSOCIE  UNIQUE",
    ]);
  });
  it("ne propose pas une forme collée à un autre mot ni une valeur voisine", () => {
    expect(variantsOf("Xl’associé unique", role.value)).toEqual([]);
    expect(variantsOf("l’associé uniques", role.value)).toEqual([]);
    expect(variantsOf("l’associée unique", role.value)).toEqual([]);
  });
  it("protéger les variantes lève le blocage de la copie", () => {
    const copy = locate(text, [role]);
    const out = transform(text, copy);
    const [left] = leftovers(out, [role]);
    expect(left.entry).toBe(role);
    const added = left.variants.map((v) => makeEntry(v, role.kind));
    const all = [role, ...added];
    const fixed = transform(text, locate(text, all));
    expect(leftovers(fixed, all)).toEqual([]);
    expect(transform(fixed, restore(fixed, all))).toBe(text);
  });
  it("ne cherche pas les variantes dans les codes émis", () => {
    const out = transform(text, locate(text, [role]));
    expect(variantsOf(out, role.value)).not.toContain(role.token);
  });
});

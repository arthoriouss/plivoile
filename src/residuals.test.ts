import { describe, expect, it } from "vitest";
import { makeEntry } from "./engine";
import { residuals } from "./residuals";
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
    ).resolves.toBeUndefined();
    expect(name.value).toBe("Éloïse d’Orme");
  });
});

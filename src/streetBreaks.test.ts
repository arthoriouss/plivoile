import { it, expect } from "vitest";
import { detect, locate, transform, restore } from "./engine";
it("preserves street abbreviations and single town line breaks", () => {
  for (const value of [
    "8 av. des Saules",
    "12 rue des Saules,\nVal Fleuri",
    "7 place du Port,\r\n75000 Paris",
  ]) {
    const text = "Siège : " + value + ".";
    const entries = detect(text);
    const hit = entries.find((e) => e.kind === "ADR" && e.value === value);
    expect(!!hit).toBe(true);
    const copy = transform(text, locate(text, entries));
    expect(copy === "Siège : " + hit?.token + ".").toBe(true);
    expect(transform(copy, restore(copy, entries)) === text).toBe(true);
  }
});
it("avoids separate headings and accounting rows", () => {
  for (const text of [
    "20 EUR Total,\nCompte Courant",
    "3 rue Neuve,\n\nAutre Paragraphe",
    "5 rue Haute\nTotal Mensuel",
  ]) {
    expect(
      detect(text).some((e) => e.kind === "ADR" && e.value.includes("\n")),
    ).toBe(false);
  }
});
it("keeps account rows and initials visible", () => {
  for (const text of [
    "Total 45 ch. Sociales",
    "Note 12 Pl. Comptable révisé",
    "Voir article 3 R. Kerbrat et note 4",
    "Ligne 12 imp. des Sociétés",
    "Ligne 8 ch. de Personnel",
  ])
    expect(detect(text).filter((e) => e.kind === "ADR")).toEqual([]);
  for (const next of ["Total Actif", "TOTAL ACTIF", "Madame Kerbrat", "Objet"])
    expect(
      detect("12 bd Neuf,\n" + next)
        .filter((e) => e.kind === "ADR")
        .map((e) => e.value),
    ).toEqual(["12 bd Neuf"]);
});
it("still reads vague abbreviations with a link or a field label", () => {
  for (const [text, value] of [
    ["Bureau au 12 r. des Tilleuls", "12 r. des Tilleuls"],
    ["Adresse : 4 pl. Neuve", "4 pl. Neuve"],
    ["Alba demeurant 9 R. Haute", "9 R. Haute"],
    ["6 ch. du Moulin", "6 ch. du Moulin"],
  ])
    expect(detect(text).map((e) => e.value)).toContain(value);
});

import { it, expect } from "vitest";
import { detect, locate, transform, restore } from "./engine";
it("keeps all components of a French surname including a line after a hyphen", () => {
  for (const [prefix, value] of [
    ["", "Alice Roche-de-Lune"],
    ["Salariée : ", "Aurore Val-du-\nRuisseau"],
    ["Visa : ", "F. Croix-sur-Mer"],
    ["Mme ", "Irène Bois-Levant-Bleu"],
  ]) {
    const text = prefix + value + ".";
    const entries = detect(text);
    const hit = entries.find((e) => e.kind === "PER" && e.value === value);
    expect(!!hit).toBe(true);
    const copy = transform(text, locate(text, entries));
    expect(copy === prefix + hit?.token + ".").toBe(true);
    expect(transform(copy, restore(copy, entries)) === text).toBe(true);
  }
});
it("avoids a bare initial, currency or separate heading", () => {
  for (const text of [
    "Total : 1. Euros",
    "Visa : F.",
    "Alice Roche\nDirectrice",
  ]) {
    expect(
      detect(text).some((e) => e.kind === "PER" && e.value !== "Alice Roche"),
    ).toBe(false);
  }
});
it("keeps account headings visible after a role", () => {
  for (const text of [
    "Comptable : A. Charges Externes",
    "Expert : B. Bilan Consolidé",
    "Directeur : C. CHIFFRE D'AFFAIRES",
    "Responsable : D. Provisions",
  ])
    expect(detect(text).filter((e) => e.kind === "PER")).toEqual([]);
  // A surname that only starts like a heading stays protected.
  for (const value of ["A. Kerbrat-Pellerin", "B. Chargeval", "C. Bilan-Alba"])
    expect(detect("Comptable : " + value).map((e) => e.value)).toContain(value);
  // Nor may a hyphen at the end of a line pull in the row below.
  expect(
    detect("Mme Alba Kerbrat-\nTotal Actif").some((e) =>
      e.value.includes("Total"),
    ),
  ).toBe(false);
});

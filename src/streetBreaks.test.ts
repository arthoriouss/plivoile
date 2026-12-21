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

import { expect, it } from "vitest";
import { detect, locate, transform, restore } from "./engine";

it("covers a punctuated number and its optional key after a social security label", () => {
  for (const label of [
    "NIR",
    "N° de sécurité sociale",
    "Numéro de sécurité sociale",
    "Nº sécurité sociale",
    "N° de sécu",
    "Sécurité sociale",
    "N° SS",
    "NIRPP",
    "NUMERO DE SECURITE SOCIALE",
  ]) {
    for (const number of ["2-91-07-2B-000-000-00", "1.90.10.00.000.000"]) {
      const prefix = label + "\u00a0: ";
      const text = prefix + number + ".";
      const entries = detect(text);
      const hits = entries.filter((e) => e.kind === "NIR");
      expect(hits.length).toBe(1);
      expect(hits[0].value === number).toBe(true);
      const copy = transform(text, locate(text, entries));
      expect(copy === prefix + hits[0].token + ".").toBe(true);
      expect(transform(copy, restore(copy, entries)) === text).toBe(true);
    }
  }
});

it("does not generalize punctuated NIRs to unrelated or partial labels", () => {
  for (const prefix of [
    "Version",
    "Dossier",
    "avenir",
    "assurance sociale",
    "FauxNIR",
    "N° de commande",
  ]) {
    expect(
      detect(prefix + " : 2-91-07-00-000-000-00").some((e) => e.kind === "NIR"),
    ).toBe(false);
  }
});

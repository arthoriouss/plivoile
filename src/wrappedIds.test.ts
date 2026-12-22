import { describe, expect, it } from "vitest";
import { detect, locate, restore, transform } from "./engine";
import { mergeCandidates } from "./hybrid";

describe("company numbers and labels", () => {
  it("masks a labelled number wrapped over two lines", () => {
    for (const [kind, text, tail] of [
      ["SIREN", "Groupe Alba SAS, SIREN 111\n222 333, a signé.", "222"],
      [
        "SIREN",
        "immatriculée au RCS de Vannes sous le n° 111 222\n333.",
        "333",
      ],
      ["SIRET", "SIRET : 111 222 333\n00012", "00012"],
      ["TVA", "TVA FR 12 111\n222 333", "222"],
      ["IBAN", "IBAN FR76 1111 2222 3333\n4444 5555 666", "4444"],
    ]) {
      const entries = detect(text);
      expect(entries.some((e) => e.kind === kind)).toBe(true);
      const copy = transform(text, locate(text, entries));
      expect(copy.replace(/\[\[.*?\]\]/g, "")).not.toContain(tail);
      expect(transform(copy, restore(copy, entries)).replace(/\s+/g, " ")).toBe(
        text.replace(/\s+/g, " "),
      );
    }
  });

  it("leaves amounts on two lines visible", () => {
    for (const text of [
      "Loyers 120\n450 300",
      "SIREN 111 222 333 Total 120 000\n450",
      "Société SIREN Montant\nLoyers 120 000\n450",
      "Résultat 120 000\n450 300 12345",
    ])
      expect(detect(text).filter((e) => e.value !== "111 222 333")).toEqual([]);
    // The postal code after a SIREN does not make it a SIRET.
    expect(
      detect("SIREN 111 222 333\n12345 unités").some((e) => e.kind === "SIRET"),
    ).toBe(false);
  });

  it("does not take table titles for a company", () => {
    for (const head of [
      "Société SIREN Capital",
      "Société SIREN Nature Montant",
    ])
      expect(
        detect(head + "\nAlba SA 111 222 333 10")
          .map((e) => e.value)
          .sort(),
      ).toEqual(["111 222 333", "Alba SA"]);
    expect(detect("Société Alba Conseil").map((e) => e.kind)).toEqual(["ORG"]);
  });

  it("reads a company from its accented initial, as a company", () => {
    const text = "Contrat avec Étoile Brume SARL.";
    expect(detect(text).map((e) => [e.kind, e.value])).toEqual([
      ["ORG", "Étoile Brume SARL"],
    ]);
    const start = text.indexOf("Étoile");
    const merged = mergeCandidates(
      text,
      [],
      [{ start, end: text.length - 1, kind: "PER", sources: ["fr-rules"] }],
    );
    expect(merged.entries.map((e) => e.kind)).toEqual(["ORG"]);
  });
});

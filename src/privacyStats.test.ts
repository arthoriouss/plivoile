import { it, expect } from "vitest";
import { makeEntry, locate } from "./engine";
import { cuePositions, summarizePrivacy } from "./privacyStats";

it("compte les valeurs effectivement remplacées sans doubler une sélection imbriquée", () => {
  const text =
    "atelier fictif et atelier fictif, 15 mai 2026, 12 300,40 € puis 20 EUR.";
  const spans = locate(text, [
    makeEntry("atelier fictif", "ORG"),
    makeEntry("atelier"),
  ]);
  const result = summarizePrivacy(text, spans, ["atelier", "15 mai", "15 mai"]);
  expect(result).toEqual({
    cues: {
      visible: ["15 mai"],
      amounts: ["12 300,40 €", "20 EUR"],
      dates: ["15 mai 2026"],
    },
    distinct: 1,
    occurrences: 2,
    categories: [{ label: "Société", count: 1 }],
    visible: 1,
    dates: 1,
    amounts: 2,
  });
});
it("ignore les dates et montants masqués et ne reconstitue pas de date autour d’un code", () => {
  const text = "12/05/2026, 25 euros, 02/secret06/2026 et 2026-03-04";
  const spans = locate(
    text,
    ["12/05/2026", "25 euros", "secret"].map((v) => makeEntry(v)),
  );
  expect(summarizePrivacy(text, spans, ["secret"])).toMatchObject({
    distinct: 3,
    visible: 0,
    amounts: 0,
    dates: 1,
  });
});

it("retrouve une valeur coupée par un retour à la ligne", () => {
  const text = "Siège : 14 boulevard\nNeuve, Brest";
  const [found] = cuePositions(text, ["14 boulevard Neuve"]);
  expect(text.slice(found.start, found.end)).toBe("14 boulevard\nNeuve");
  expect(cuePositions(text, ["14 boulevard Vieux"])).toEqual([]);
});

it("cycles exact repeated cues without jumping into a code or another amount", () => {
  const text = "120 EUR 20 EUR 20 EUR [[PER_0123456789AB]]";
  expect(
    cuePositions(text, ["20 EUR", "20 EUR", "PER", "absent"]).map(
      (p) => p.start,
    ),
  ).toEqual([8, 15]);
  expect(cuePositions(text, [])).toEqual([]);
});

import { it, expect } from "vitest";
import { makeEntry, locate } from "./engine";
import { summarizePrivacy } from "./privacyStats";

it("compte les valeurs effectivement remplacées sans doubler une sélection imbriquée", () => {
  const text =
    "atelier fictif et atelier fictif, 15 mai 2026, 12 300,40 € puis 20 EUR.";
  const spans = locate(text, [
    makeEntry("atelier fictif", "ORG"),
    makeEntry("atelier"),
  ]);
  const result = summarizePrivacy(text, spans, ["atelier", "15 mai", "15 mai"]);
  expect(result).toEqual({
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

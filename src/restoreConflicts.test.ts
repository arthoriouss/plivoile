import { expect, it } from "vitest";
import { makeEntry, restore, transform } from "./engine";

it("refuses conflicting in-memory mappings in either order, even for optional fragments", () => {
  const a = makeEntry("Agence Boréale", "ORG");
  for (const other of [
    { ...a, value: "Atelier Astral" },
    { ...a, kind: "PER" },
  ]) {
    for (const known of [
      [a, other],
      [other, a],
    ]) {
      for (const required of [true, false]) {
        expect(() => restore(a.token, known, required)).toThrow(/ambigu/);
      }
      expect(() => restore("", known, false)).toThrow(/ambigu/);
    }
  }
});

it("restores repeated exact identifiers in edited text and isolates other missions", () => {
  const a = makeEntry("Agence Boréale", "ORG");
  const b = makeEntry(a.value, a.kind);
  const edited = "Ajout : " + a.token + " et **" + a.token.slice(2, -2) + "**.";
  const spans = restore(edited, [a, { ...a }]);
  expect(spans.length).toBe(2);
  expect(
    transform(edited, spans) ===
      "Ajout : " + a.value + " et **" + a.value + "**.",
  ).toBe(true);
  const changed =
    a.token.slice(0, -3) + (a.token.at(-3) === "A" ? "B" : "A") + "]]";
  for (const required of [true, false]) {
    expect(() => restore(edited, [b], required)).toThrow();
    expect(() => restore(a.token + " " + changed, [a], required)).toThrow();
  }
});

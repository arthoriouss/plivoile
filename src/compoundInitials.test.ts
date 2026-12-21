import { it, expect } from "vitest";
import { makeEntry, locate, transform, restore } from "./engine";
import { nameForms, formEntry } from "./nameForms";
it("preserves full and abbreviated initials for three-part given names", () => {
  const p = makeEntry("Jean-Pierre-Louis Martin", "PER");
  for (const v of [
    "J.-P.-L. Martin",
    "J.P.L. Martin",
    "J.-P. Martin",
    "J. Martin",
  ]) {
    const form = nameForms(v, [p]).find((f) => f.value === v);
    expect(form?.type === "initial" && form.persons[0] === p).toBe(true);
    const entries = [p, formEntry(form!, [p])];
    const copy = transform(v, locate(v, entries));
    expect(copy === entries[1].token).toBe(true);
    expect(transform(copy, restore(copy, entries)) === v).toBe(true);
  }
});
it("keeps shared initials ambiguous and tolerates repeated hyphens", () => {
  const people = ["Jean-Pierre-Louis Martin", "Jules-Paul-Léo Martin"].map(
    (n) => makeEntry(n, "PER"),
  );
  const match = nameForms("J.P.L. Martin", people).find(
    (f) => f.type === "initial",
  );
  expect(match?.flag === "shared" && !match.ticked).toBe(true);
  expect(() =>
    nameForms("J.P. Martin", [makeEntry("Jean--Pierre Martin", "PER")]),
  ).not.toThrow();
});

import { it, expect } from "vitest";
import { makeEntry, locate, transform, restore } from "./engine";
import { nameForms } from "./nameForms";
import { leftovers } from "./residuals";
it("offers the whole international email belonging to a protected person", () => {
  const person = makeEntry("Léa D’Arvène", "PER");
  for (const email of [
    "léa.d’arvène@école.example",
    "le\u0301a.d'arve\u0300ne@example.org",
  ]) {
    const forms = nameForms(email, [person]);
    expect(forms.some((f) => f.type === "email" && f.value === email)).toBe(
      true,
    );
    expect(leftovers(email, [person]).length).toBe(1);
    const entry = makeEntry(email, "EMAIL");
    const spans = locate(email, [entry]);
    expect(nameForms(email, [person], spans).length).toBe(0);
    const copy = transform(email, spans);
    expect(transform(copy, restore(copy, [entry])) === email).toBe(true);
  }
});
it("keeps shared addresses ambiguous and ignores unrelated local parts", () => {
  const people = ["Léa Arvène", "Lise Arvène"].map((n) => makeEntry(n, "PER"));
  const match = nameForms("l.arvène@école.example", people).find(
    (f) => f.type === "email",
  );
  expect(match?.flag === "shared" && !match.ticked).toBe(true);
  expect(nameForms("autre@école.example", people).length).toBe(0);
});

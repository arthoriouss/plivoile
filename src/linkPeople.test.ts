// Fictional people and documents, written for these tests: no real client.
import { describe, expect, it } from "vitest";
import {
  abbreviates,
  aliases,
  detect,
  family,
  labels,
  linkPeople,
  locate,
  makeEntry,
  restore,
  transform,
  type Entry,
} from "./engine";
import { mergeCandidates } from "./hybrid";
import type { Candidate } from "./nlpReview";

const person = (value: string) => makeEntry(value, "PER");
const families = (entries: Entry[]) =>
  new Set(entries.map((e) => family(e.token)));
const copyOf = (text: string, entries: Entry[]) =>
  transform(text, locate(text, entries));

const back = (copy: string, entries: Entry[]) =>
  transform(copy, restore(copy, entries));

describe("a surname alone", () => {
  it.each([
    ["Gaston Pellerin", "G. Pellerin"],
    ["Gaston Pellerin", "Gaston PELLERIN"],
    ["Gaston PELLERIN"],
    ["G. Pellerin"],
    ["Jean-Baptiste Pellerin", "J.-B. Pellerin", "J. Pellerin"],
    ["Élodie Pellerin", "E. Pellerin"],
  ])("is masked when one person has it: %s %s %s", (...names) => {
    const found = aliases("M. Pellerin signe.", names.map(person));
    expect(found.map((e) => e.value)).toEqual(["Pellerin"]);
  });

  it.each([
    [["Gaston Pellerin", "Solange Pellerin"]],
    [["Gaston Pellerin", "S. Pellerin"]],
    [["Gaston Pellerin", "Georges Pellerin", "G. Pellerin"]],
    [["Jean Pellerin", "J.-B. Pellerin"]],
  ])("is left to the reviewer when two people may have it: %s", (names) => {
    expect(aliases("M. Pellerin signe.", names.map(person))).toEqual([]);
  });

  it("is masked everywhere in a lease that also writes an initial", () => {
    const text =
      "Madame Solange KERBRAT, bailleresse, loue à Monsieur Gaston Pellerin.\n" +
      "Mme S. Kerbrat remet les clés à M. G. Pellerin.\n" +
      "Mme Kerbrat encaisse le loyer de 1 250 €. Kerbrat garde un double.\n" +
      "M. Pellerin assure le local.";
    const entries = detect(text);
    const copy = copyOf(text, entries);
    expect(copy).not.toMatch(/kerbrat|pellerin/i);
    expect(copy).toContain("1 250 €");
    expect(back(copy, entries)).toBe(text);
    // Two people, two families of codes.
    expect(
      families(entries.filter((e) => /^(PER|NOM)$/.test(e.kind))).size,
    ).toBe(2);
  });

  it("gives two spellings of a surname a code each", () => {
    const text = "Mme Kerbrat signe. Mme KERBRAT paraphe.";
    const all = [person("Solange Kerbrat")];
    const found = [...all, ...aliases(text, all)];
    expect(new Set(found.map((e) => e.token)).size).toBe(3);
    expect(families(found).size).toBe(1);
    expect(back(copyOf(text, found), found)).toBe(text);
  });
});

describe("linkPeople", () => {
  it("gives the spellings of one person one family, each its own code", () => {
    const entries = [
      "G. Pellerin",
      "Gaston PELLERIN",
      "Gaston Pellerin",
      "PELLERIN Gaston",
    ].map(person);
    const out = linkPeople(entries, []);
    expect(out.map((e) => e.value)).toEqual(entries.map((e) => e.value));
    expect(families(out).size).toBe(1);
    expect(new Set(out.map((e) => e.token)).size).toBe(4);
    expect(
      [...labels(out).values()].filter((n) => /^Personne 1/.test(n)),
    ).toHaveLength(4);
  });

  it("links an initial that fits two people to neither", () => {
    const names = ["Gaston Pellerin", "Georges Pellerin", "G. Pellerin"];
    expect(families(linkPeople(names.map(person), [])).size).toBe(3);
    // Nor when the project already holds the initial.
    const held = person("G. Pellerin");
    const out = linkPeople(names.slice(0, 2).map(person), [held]);
    expect(families([held, ...out]).size).toBe(3);
  });

  it("keeps the people of different names apart", () => {
    const names = ["Gaston Pellerin", "Solange Pellerin", "Gaston Kerbrat"];
    expect(families(linkPeople(names.map(person), [])).size).toBe(3);
  });

  it("never changes a code the project already holds", () => {
    const held = [person("Gaston Pellerin"), person("G. Pellerin")];
    const before = held.map((e) => e.token);
    const [a, b, added] = linkPeople(
      [...held, person("Gaston PELLERIN")],
      held,
    );
    expect([a, b]).toEqual(held);
    expect([a.token, b.token]).toEqual(before);
    expect(family(added.token)).toBe(family(held[0].token));
  });
});

it("reads initials against first names only", () => {
  expect(abbreviates("J.-B. Pellerin", "Jean-Baptiste Pellerin")).toBe(true);
  expect(abbreviates("J. P. Pellerin", "Jean Pellerin")).toBe(false);
  expect(abbreviates("Gaston Pellerin", "Gaston Pellerin")).toBe(false);
});

describe("the engine's candidates in a contract", () => {
  const at = (text: string, value: string, kind: string) => {
    const start = text.indexOf(value);
    return {
      start,
      end: start + value.length,
      kind,
      sources: ["gliner-multi-v21"],
    } as Candidate;
  };

  it("joins the people the engine finds to those of the rules", () => {
    const text =
      "Bail signé par Quentin ALBARET. Clés remises par Quentin Albaret. " +
      "Albaret paraphe.";
    const held = [person("Quentin ALBARET")];
    const { entries } = mergeCandidates(
      text,
      held,
      [
        at(text, "Quentin Albaret", "PER"),
        { ...at(text, "Albaret paraphe", "PER"), end: text.length - 9 },
      ],
      held,
    );
    expect(entries.map((e) => e.value)).toContain("Albaret");
    expect(families(entries).size).toBe(1);
    expect(new Set(entries.map((e) => e.token)).size).toBe(entries.length);
    expect(entries[0]).toBe(held[0]);
    expect(back(copyOf(text, entries), entries)).toBe(text);
  });

  it("leaves the parties named by their role readable", () => {
    const text =
      "Le Bailleur loue au Preneur. Les Vendeurs cèdent à l’Acquéreur. " +
      "Le Sous-traitant informe Garant Brume.";
    const roles = ["Bailleur", "Le Bailleur", "Preneur", "Les Vendeurs"];
    const { entries, hints } = mergeCandidates(
      text,
      [],
      [
        ...roles.map((r) => at(text, r, "ORG")),
        at(text, "l’Acquéreur", "PER"),
        at(text, "Sous-traitant", "ORG"),
        at(text, "Garant Brume", "ORG"),
      ],
    );
    // A name that only starts with such a word is still a name.
    expect(entries.map((e) => e.value)).toEqual(["Garant Brume"]);
    expect(hints).toEqual([]);
  });
});

describe("names around a legal form and in a client table", () => {
  it.each([
    ["La SCI du Vieux Moulin loue.", "SCI du Vieux Moulin"],
    ["La SCI de la Tour Brume loue.", "SCI de la Tour Brume"],
    ["LA SARL Brumeval paie.", "SARL Brumeval"],
    ["Une SAS Brumeval paie.", "SAS Brumeval"],
    ["La Tour Brume SARL paie.", "Tour Brume SARL"],
  ])("keeps the whole company name: %s", (text, name) => {
    expect(detect(text).map((e) => e.value)).toContain(name);
    expect(copyOf(text, detect(text))).not.toMatch(/Moulin|Brume/);
  });

  it("leaves clients that are not named readable", () => {
    const text = "Client\tCA\nOrme SAS\t1 200\nParticuliers\t3 400";
    const values = detect(text).map((e) => e.value);
    expect(values).toContain("Orme SAS");
    expect(values).not.toContain("Particuliers");
  });
});

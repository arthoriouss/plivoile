import { describe, expect, it } from "vitest";
import { suggest } from "./engine";
import { recheck } from "./recheck";

describe("words inside a longer suggestion", () => {
  const text =
    "Le dépôt de la rue Quelvec, dans la commune de Brumeval, ferme.";

  it("are not offered a second time", () => {
    expect(suggest(text, [])).toEqual(["Quelvec", "Brumeval"]);
    expect(suggest(text, [], ["rue Quelvec", "commune de Brumeval"])).toEqual(
      [],
    );
  });

  it("are offered when they also stand alone", () => {
    const more = text + " Le dossier Quelvec avance.";
    expect(suggest(more, [], ["rue Quelvec", "commune de Brumeval"])).toEqual([
      "Quelvec",
    ]);
  });

  it("are offered when the name goes on after the suggestion", () => {
    expect(suggest("Vu à Brumeval Kerbrat hier.", [], ["Brumeval"])).toEqual([
      "Brumeval Kerbrat",
    ]);
  });

  it("follow an apostrophe inside the longer one", () => {
    const place = "Le transport vers la Côte-d’Orme est payé.";
    expect(suggest(place, [], ["Côte-d’Orme"])).toEqual([]);
  });

  it("stay settled at export once the longer one is left visible", () => {
    const { blocking, review } = recheck({ text }, [
      "rue Quelvec",
      "commune de Brumeval",
    ]);
    expect([...blocking, ...review]).toEqual([]);
  });
});

describe("roles of a contract", () => {
  it("are not offered as names", () => {
    const text =
      "Ici les Cédants vendent au Cessionnaire et le Bailleur signe.";
    expect(suggest(text, [])).toEqual([]);
    expect(recheck({ text }, []).review).toEqual([]);
  });

  it("do not hide a name next to them", () => {
    expect(suggest("Vu par le Bailleur Quelvec hier.", [])).toEqual([
      "Quelvec",
    ]);
    expect(suggest("Vu par le Cessionnaire Quelvec hier.", [])).toEqual([
      "Cessionnaire Quelvec",
    ]);
  });
});

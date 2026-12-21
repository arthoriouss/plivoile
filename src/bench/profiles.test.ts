import { describe, expect, it } from "vitest";
import { makeEntry, detectWith, type Preferences } from "../engine";
import { profiles } from "../detection";

const prefs = (id: "accounting" | "audit"): Preferences => ({
  off: [...profiles.find((p) => p.id === id)!.signalled],
  always: [],
  never: [],
});

type Case = { text: string; expected: string[]; negative: string[] };
const holdouts: Record<"accounting" | "audit", Case[]> = {
  accounting: [
    {
      text: "Pièce FAC-Q-731 rapprochée au compte 401000, tiers Atelier des Nuages.",
      expected: ["FAC-Q-731", "Atelier des Nuages"],
      negative: ["401000"],
    },
    {
      text: "La société Lanterne Bleue détient 40 % de Verger Minéral.",
      expected: ["Lanterne Bleue", "Verger Minéral"],
      negative: ["40 %"],
    },
    {
      text: "La société détient 20 % de son capital. Signataire à confirmer.",
      expected: [],
      negative: ["son capital", "20 %"],
    },
  ],
  audit: [
    {
      text: "Dossier AUD-Z-284 : signataire Claire Brume, dirigeant de Cuivre Inventé.",
      expected: ["AUD-Z-284", "Claire Brume", "Cuivre Inventé"],
      negative: [],
    },
    {
      text: "Le seuil de revue est de 45 000 EUR ; rôle de référent à confirmer.",
      expected: [],
      negative: ["45 000 EUR"],
    },
  ],
};

describe("holdouts synthétiques des profils comptable et audit", () => {
  it("checks unseen roles and preserves manual dictionary choices", () => {
    const settings = prefs("audit");
    const text = "Mandataire Iris Floréal, dirigeante de Nacre Boréale.";
    const values = detectWith(text, [], settings).withheld.map((t) => t.value);
    expect(
      ["Iris Floréal", "Nacre Boréale"].every((v) => values.includes(v)),
    ).toBe(true);
    settings.always = [{ kind: "ORG", value: "Nacre Boréale" }];
    expect(
      detectWith(text, [], settings).entries.some(
        (e) => e.value === "Nacre Boréale",
      ),
    ).toBe(true);
    expect(
      detectWith("Signataire Non Désigné.", [], settings).withheld.length,
    ).toBe(0);
  });
  it("respecte les exceptions et les décisions du dossier", () => {
    const value = "Claire Brume";
    const text = "Signataire Claire Brume.";
    const settings = prefs("audit");
    settings.never = [value];
    expect(
      detectWith(text, [], settings).withheld.some((e) => e.value === value),
    ).toBe(false);
    const known = makeEntry(value, "PER");
    expect(
      detectWith(text, [known], settings).entries.some(
        (e) => e.token === known.token,
      ),
    ).toBe(true);
  });
  it("mesure rappel, faux positifs et effort de revue sur les deux profils", () => {
    const totals = {
      accounting: { hit: 0, miss: 0, fp: 0, review: 0 },
      audit: { hit: 0, miss: 0, fp: 0, review: 0 },
    };
    for (const profile of ["accounting", "audit"] as const) {
      for (const c of holdouts[profile]) {
        const { entries, withheld } = detectWith(c.text, [], prefs(profile));
        const found = [...entries, ...withheld].map((e) => e.value);
        for (const value of c.expected)
          totals[profile][found.includes(value) ? "hit" : "miss"]++;
        totals[profile].fp += c.negative.filter((v) =>
          found.includes(v),
        ).length;
        totals[profile].review += withheld.length;
      }
    }
    if (process.env.PLIVOILE_BENCH) console.log(totals);
    expect(totals).toEqual({
      accounting: { hit: 4, miss: 0, fp: 0, review: 3 },
      audit: { hit: 3, miss: 0, fp: 0, review: 3 },
    });
  });
});

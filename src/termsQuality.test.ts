import { it, expect } from "vitest";
import { detectWith, type Preferences } from "./engine";
import { profiles } from "./detection";
it("omits accounting headings from contextual role suggestions only", () => {
  for (const profile of profiles.filter(
    (p) => p.id === "audit" || p.id === "accounting",
  )) {
    const prefs: Preferences = {
      off: [...profile.signalled],
      always: [],
      never: [],
    };
    for (const value of [
      "Résultat Net",
      "CAPITAUX PROPRES",
      "Chiffre d’Affaires",
      "Bilan Comptable",
      "Compte Courant",
    ]) {
      const text = "Signataire " + value + ".";
      expect(
        detectWith(text, [], prefs).withheld.some((e) => e.value === value),
      ).toBe(false);
      const explicit = detectWith(text, [], {
        ...prefs,
        always: [{ kind: "ORG", value }],
      });
      expect(explicit.entries.some((e) => e.value === value)).toBe(true);
    }
    const real = "Aurore Boréale";
    expect(
      detectWith("Signataire " + real + ".", [], prefs).withheld.some(
        (e) => e.value === real,
      ),
    ).toBe(true);
  }
});

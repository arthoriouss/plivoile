import { it, expect } from "vitest";
import { makeEntry, restore, RestoreError, transform } from "./engine";
it("blocks an edited separator beside an intact code in a reply or fragment", () => {
  const a = makeEntry("Groupe Aurore", "ORG");
  const prefix = a.token + " corrigé : ";
  for (const sep of [" ", "\u00a0", "\t", " \n "]) {
    const changed = a.token.slice(2, -2).replace("_", sep);
    for (const required of [false, true]) {
      let at = -1;
      try {
        restore(prefix + changed, [a], required);
      } catch (error) {
        if (error instanceof RestoreError) at = error.at;
      }
      expect(at).toBe(prefix.length);
    }
  }
});
it("keeps ordinary edited references and restores exact repeated codes", () => {
  const a = makeEntry("Atelier Astral", "ORG");
  const edit = "REF 123456789012. ORG 123456789012. ";
  const text = edit + a.token + " et " + a.token.slice(2, -2);
  expect(
    transform(text, restore(text, [a])) === edit + a.value + " et " + a.value,
  ).toBe(true);
});

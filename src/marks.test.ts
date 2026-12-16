import { describe, expect, it } from "vitest";
import { locate, makeEntry } from "./engine";
import { marks, outside } from "./marks";

const text = "Cabinet Brume Lyon, 4 rue Haute, 69002 Lyon. Brume Lyon signe.";

describe("repères de la relecture", () => {
  it("la suggestion affichée garde ses repères face à une plus longue", () => {
    // The deeper analysis puts "Lyon" first, inside a longer suggestion.
    const hits = marks(text, [], [], ["Lyon", "Brume Lyon"]);
    const shown = hits.filter(
      (h) => h.kind === "hint" && text.slice(h.start, h.end) === "Lyon",
    );
    expect(shown).toHaveLength(3);
    // The other suggestion keeps what is left; nothing overlaps.
    for (let i = 1; i < hits.length; i++)
      expect(hits[i].start).toBeGreaterThanOrEqual(hits[i - 1].end);
  });

  it("une valeur protégée reste prioritaire sur toute suggestion", () => {
    const spans = locate(text, [makeEntry("Cabinet Brume Lyon", "ORG")]);
    const hits = marks(text, spans, [], ["Brume"]);
    expect(hits[0]).toMatchObject({ start: 0, kind: "prot" });
    expect(hits.filter((h) => h.kind === "hint").map((h) => h.start)).toEqual([
      text.lastIndexOf("Brume"),
    ]);
  });

  it("une suggestion entièrement couverte n’est plus proposée", () => {
    const spans = locate(text, [
      makeEntry("Cabinet Brume Lyon", "ORG"),
      makeEntry("Brume Lyon", "ORG"),
    ]);
    expect(outside(text, spans, "Brume")).toBe(false);
    expect(outside(text, spans, "Lyon")).toBe(true);
    expect(outside(text, spans, "absent")).toBe(false);
  });
});

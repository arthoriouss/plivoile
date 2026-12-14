import { describe, expect, it } from "vitest";
import { detect, locate, makeEntry } from "./engine";
import { mergeCandidates } from "./hybrid";
import type { Candidate } from "./nlpReview";

const text =
  "Mme Élodie Brume dirige Orme SAS à Lyon. Brume signe. Matricule RH-42.";
const at = (value: string, kind: string, sources = ["gliner-multi-v21"]) => {
  const start = text.indexOf(value);
  return { start, end: start + value.length, kind, sources } as Candidate;
};

describe("hybrid candidates", () => {
  it("adds engine values next to rule entries, places as suggestions", () => {
    const rules = detect(text);
    const merged = mergeCandidates(text, rules, [
      at("Brume", "PER"),
      at("RH-42", "EMP", ["presidio-business-fr"]),
      at("Lyon", "LOC"),
    ]);
    const values = merged.entries.map((e) => e.value);
    expect(values).toEqual(
      expect.arrayContaining(["Élodie Brume", "Brume", "RH-42"]),
    );
    expect(merged.entries.find((e) => e.value === "RH-42")?.kind).toBe("EMP");
    expect(values).not.toContain("Lyon");
    expect(merged.hints).toEqual(["Lyon"]);
    expect(merged.dropped).toBe(0);
    // Nested values stay replaceable: the longest occurrence wins.
    expect(() => locate(text, merged.entries)).not.toThrow();
  });

  it("drops a candidate that crosses a protected value and counts it", () => {
    const rules = detect(text);
    const merged = mergeCandidates(text, rules, [at("Brume dirige", "PER")]);
    expect(merged.entries).toEqual(rules);
    expect(merged.dropped).toBe(1);
  });

  it("reuses the mission token and respects the mission limit", () => {
    const known = makeEntry("RH-42", "EMP");
    const merged = mergeCandidates(
      text,
      [],
      [at("RH-42", "EMP"), at("Orme", "ORG"), at("Lyon", "LOC", ["fr-rules"])],
      [known],
      2,
    );
    expect(merged.entries[0]).toBe(known);
    expect(merged.entries).toHaveLength(2);
    expect(merged.dropped).toBe(1);
  });

  it("ignores blank, padded and multi-line spans", () => {
    const sample = "A  B\nC";
    const merged = mergeCandidates(
      sample,
      [],
      [
        { start: 1, end: 3, kind: "PER", sources: ["fr-rules"] },
        { start: 0, end: 2, kind: "PER", sources: ["fr-rules"] },
        { start: 3, end: 6, kind: "PER", sources: ["fr-rules"] },
      ],
    );
    expect(merged.entries).toEqual([]);
  });
});

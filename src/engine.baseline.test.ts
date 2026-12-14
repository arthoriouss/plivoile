import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detect } from "./engine";

type Entity = { value: string; kind: string };
type Case = { id: string; text: string; expected: Entity[] };
const cases: Case[] = JSON.parse(
  readFileSync(
    new URL("../tests/corpus/fr-detection.json", import.meta.url),
    "utf8",
  ),
);
const key = (entry: Entity) => JSON.stringify([entry.kind, entry.value]);

describe("French synthetic detection baseline", () => {
  it("does not regress below the v0.1 baseline on this small corpus", () => {
    let truePositives = 0;
    let falsePositives = 0;
    for (const sample of cases) {
      const expected = new Set(sample.expected.map(key));
      const actual = new Set(detect(sample.text).map(key));
      for (const entity of actual) {
        if (expected.has(entity)) truePositives++;
        else falsePositives++;
      }
    }
    expect(cases).toHaveLength(12);
    expect(truePositives).toBeGreaterThanOrEqual(7);
    expect(falsePositives).toBeLessThanOrEqual(2);
  });
});

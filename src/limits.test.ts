import { describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

import { plain } from "./documents";
import {
  detect,
  locate,
  makeEntry,
  maxText,
  maxValues,
  transform,
} from "./engine";
import { analyzeHybrid, pieces } from "./hybrid";
import { maxVaultBytes, seal, unlock, validEntries } from "./vault";

// Fictional values only, generated here.
const mails = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => `Contact ${i} : agent${i}@cabinet-fictif.test`,
  ).join("\n");

describe("Long documents", () => {
  it("accepts a text longer than the former 100,000 characters", () => {
    const text = "Ligne de bilan fictive sans donnée.\n".repeat(5_000);
    expect(text.length).toBeGreaterThan(100_000);
    expect(plain(text).text).toBe(text);
  });
  it("refuses a text above the cap", () => {
    expect(() => plain("x".repeat(maxText + 1))).toThrow(/3 millions/);
  });
  it("protects more than the former 500 values", () => {
    const text = mails(1_200);
    const entries = detect(text);
    expect(entries).toHaveLength(1_200);
    const copy = transform(text, locate(text, entries));
    expect(copy).not.toMatch(/@cabinet-fictif/);
  });
  it("hides a value wrapped across a line break, keeping other text", () => {
    const text =
      "Signé par Mme Alba Fictive.\nPrésidente : Mme Alba\nFictive, puis Alba\u00a0 Fictive.";
    const entry = makeEntry("Alba Fictive", "PER");
    const copy = transform(text, locate(text, [entry]));
    expect(copy).toBe(
      `Signé par Mme ${entry.token}.\nPrésidente : Mme ${entry.token}, puis ${entry.token}.`,
    );
    expect(locate("Alba, Fictive\nAlbaFictive", [entry])).toEqual([]);
  });
  it("keeps hiding wrapped values when the same document comes back", () => {
    const text =
      "Contact : Maître Alba\nPellerin-Morin, tél. 06 94 12\n05 33.\nSiège : 14 boulevard\nNeuve, 29200 Brest.";
    const first = detect(text);
    const again = detect(text, first);
    expect(new Set(again)).toEqual(new Set(first));
    expect(transform(text, locate(text, again))).not.toMatch(
      /Pellerin|05 33|boulevard/,
    );
    // Also a value the rules would not find by themselves.
    const known = [makeEntry("Brume Fictive", "ORG")];
    expect(detect("Selon Brume\nFictive, rien.", known)).toEqual(known);
    // Two cells side by side are two values.
    expect(detect("Brume\tFictive", known)).toEqual([]);
  });
  it("keeps a wrapped occurrence out when it partly overlaps a value", () => {
    const text = "12 rue Neuve, 17000 La\nVille. 17000 La Ville.";
    const street = makeEntry("12 rue Neuve, 17000 La", "ADR");
    const city = makeEntry("17000 La Ville", "LOC");
    expect(transform(text, locate(text, [street, city]))).toBe(
      `${street.token}\nVille. ${city.token}.`,
    );
  });
  it("stops a document above the value cap", () => {
    expect(() => detect(mails(maxValues + 1))).toThrow(/20 000/);
  });
});

describe("Deep analysis pieces", () => {
  it("covers the text exactly, cutting at line ends", () => {
    const text = "Une ligne.\n".repeat(30) + "fin";
    const parts = pieces(text, 50);
    expect(parts[0][0]).toBe(0);
    expect(parts.at(-1)![1]).toBe(text.length);
    for (let i = 1; i < parts.length; i++)
      expect(parts[i][0]).toBe(parts[i - 1][1]);
    for (const [, end] of parts.slice(0, -1)) expect(text[end - 1]).toBe("\n");
    expect(parts.every(([s, e]) => e - s <= 50)).toBe(true);
  });
  it("cuts a long line at a space, never inside a surrogate pair", () => {
    expect(pieces("aaaa bbbb cccc", 7)).toEqual([
      [0, 5],
      [5, 10],
      [10, 14],
    ]);
    const emoji = "🧾".repeat(6);
    for (const [start, end] of pieces(emoji, 5)) {
      expect(emoji.codePointAt(start)).toBe(0x1f9fe);
      expect(end % 2).toBe(0);
    }
  });
  it("puts each piece's detections back at their document offsets", async () => {
    const line = "Mme Alba Fictive signe.\n";
    const text = line.repeat(5_000);
    invoke.mockReset();
    invoke.mockImplementation(async (_: string, { text: part }) => ({
      protocol_version: 1,
      offset_encoding: "utf16",
      detections: [
        {
          start: part.indexOf("Alba"),
          end: part.indexOf("Alba") + 12,
          kind: "PER",
          detector: "gliner-multi-v21",
          confidence: 0.9,
        },
      ],
    }));
    const found = await analyzeHybrid(text);
    expect(invoke.mock.calls.length).toBeGreaterThan(1);
    expect(invoke.mock.calls.every(([, a]) => a.text.length <= 50_000)).toBe(
      true,
    );
    for (const c of found)
      expect(text.slice(c.start, c.end)).toBe("Alba Fictive");
  });
  it("stops between pieces once the analysis is cancelled", async () => {
    invoke.mockReset();
    invoke.mockResolvedValue({
      protocol_version: 1,
      offset_encoding: "utf16",
      detections: [],
    });
    let calls = 0;
    await expect(
      analyzeHybrid("a\n".repeat(60_000), () => calls++ < 1),
    ).rejects.toThrow(/annulée/);
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});

describe("Vault caps", () => {
  it("restores a vault of more than 500 values", async () => {
    const entries = Array.from({ length: 1_500 }, (_, i) =>
      makeEntry(`Valeur fictive ${i}`),
    );
    const sealed = new Uint8Array(
      await (await seal(entries, "phrase de passe fictive")).arrayBuffer(),
    );
    expect(await unlock(sealed, "phrase de passe fictive")).toEqual(entries);
  });
  it("refuses more values or bytes than the caps", async () => {
    const entries = Array.from({ length: maxValues + 1 }, (_, i) =>
      makeEntry(`Valeur ${i}`),
    );
    expect(() => validEntries(entries)).toThrow();
    await expect(
      unlock(new Uint8Array(maxVaultBytes + 1), "phrase"),
    ).rejects.toThrow(/invalide/);
  });
});

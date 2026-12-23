import { describe, expect, it } from "vitest";
import { cardValid, detect, locate, restore, transform } from "./engine";
import { recheck, verified } from "./recheck";

// Invented numbers. 4970 1000 0000 0154 and 3782 822463 10005 pass their
// check digit; 4970 1000 0000 0155 does not.
const cards = (text: string) =>
  detect(text)
    .filter((e) => e.kind === "CARTE")
    .map((e) => e.value);

describe("payment cards", () => {
  it.each([
    ["Règlement 4970 1000 0000 0154", "4970 1000 0000 0154"],
    ["Règlement 4970\u00a01000\u00a00000\u00a00154.", "4970 1000 0000 0154"],
    ["Règlement 4970-1000-0000-0154", "4970-1000-0000-0154"],
    ["Règlement 4970100000000154", "4970100000000154"],
    ["Le 12/02/2026 4970 1000 0000 0154 12/27", "4970 1000 0000 0154"],
    ["Règlement 3782 822463 10005", "3782 822463 10005"],
    // A wrong check digit needs a label.
    ["Carte bancaire : 4970 1000 0000 0155", "4970 1000 0000 0155"],
    ["CARTE DE CRÉDIT N° 4970100000000155", "4970100000000155"],
    ["Payé par CB 4970 1000 0000 0155", "4970 1000 0000 0155"],
    ["Numéro de carte : 6304100000000000155", "6304100000000000155"],
    ["Payé par carte 4970 1000 0000 0155 hier", "4970 1000 0000 0155"],
    ["CARTE : 4970100000000155", "4970100000000155"],
    ["Carte bleue 497010000000015", "497010000000015"],
  ])("are masked and restored: %s", (text, number) => {
    expect(cards(text).map((v) => v.replace(/\u00a0/g, " "))).toEqual([number]);
    const entries = detect(text);
    const copy = transform(text, locate(text, entries));
    expect(copy.replace(/\u00a0/g, " ")).not.toContain(number);
    expect(transform(copy, restore(copy, entries))).toBe(text);
  });

  it("are found over a line break after their label only", () => {
    const text = "Carte bancaire 4970 1000\n0000 0155";
    const copy = transform(text, locate(text, detect(text)));
    expect(copy).not.toMatch(/4970|0155/);
    expect(cards("Comptes 4970 1000\n0000 0155")).toEqual([]);
  });

  it.each([
    "Règlement 4970 1000 0000 0155",
    // A row of account codes that passes the check digit by chance.
    "Comptes 4970 1000 0000 0154 6060",
    "Comptes 1010 4970 1000 0000 0154",
    "Exercices 2023 2024 2025 2026",
    "IBAN FR76 3000 6000 0112 3456 7890 189",
    "IBAN DE89 3704 0044 0532 0130 00",
    "Carte Vitale 2 90 05 49 588 157 80",
    "Carte grise 4970100000000155",
    "Carte du parc 4970100000000155",
    "Carte bancaire, SIRET 73282932000074",
    "Commissions sur carte bancaire 1 284 500 413 250",
    "Commissions CB 1 284,50",
  ])("are not read in: %s", (text) => {
    expect(cards(text)).toEqual([]);
  });

  it("follow the detection settings", () => {
    const off = { off: ["CARTE"], always: [], never: [] };
    expect(detect("CB 4970 1000 0000 0154", [], off)).toEqual([]);
  });

  it("block the export when one with its check digit stays in the copy", () => {
    expect(cardValid("4970 1000 0000 0154")).toBe(true);
    expect(verified("CARTE", "4970 1000 0000 0155")).toBe(false);
    const { blocking } = recheck({ text: "CB 4970 1000 0000 0154" }, []);
    expect(blocking.map((f) => f.kind)).toEqual(["CARTE"]);
  });
});

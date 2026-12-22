import { describe, expect, it } from "vitest";
import { detect, locate, restore, transform } from "./engine";
import { mergeCandidates } from "./hybrid";

const values = (text: string) => detect(text).map((e) => e.value);

describe("amounts of neighbouring columns parted by one space", () => {
  it.each([
    "Immobilisations 1 284 500 413 250 871 250",
    "Stocks 284 500 413 250 871 250",
    "Stocks 284 500 250 100",
    "Stocks 1\u202f284\u202f500 413\u202f250 871\u202f250",
    "Stocks 1\u00a0284\u00a0500\u00a0413\u00a0250",
  ])("stay readable: %s", (text) => {
    expect(values(text)).toEqual([]);
  });

  it("does not let the local engine mask them either", () => {
    const text = "Immobilisations 1 284 500 413 250 871 250";
    const start = text.indexOf("284");
    const merged = mergeCandidates(
      text,
      [],
      [
        {
          start,
          end: start + 11,
          kind: "SIREN",
          sources: ["rules"],
        } as never,
      ],
    );
    expect(merged.entries).toEqual([]);
  });
});

describe("company numbers near amounts", () => {
  // 732 829 320 passes its check digit; 732 829 321 does not.
  it.each([
    ["Orme 732 829 320 318 400", "732 829 320"],
    ["Orme 318 400 732 829 320", "732 829 320"],
    ["Capital 60 000 732 829 320", "732 829 320"],
    ["Orme 732829320 318 400", "732829320"],
    ["SIREN 732 829 321 318 400", "732 829 321"],
    ["RCS Angers 732 829 321 318 400", "732 829 321"],
    ["Orme 732 829 321", "732 829 321"],
    ["Orme 732 829 321\t318 400", "732 829 321"],
    ["Orme 732 829 320 00012", "732 829 320 00012"],
  ])("stay masked: %s", (text, number) => {
    expect(values(text)).toContain(number);
    const entries = detect(text);
    const copy = transform(text, locate(text, entries));
    expect(copy).not.toContain(number);
    expect(transform(copy, restore(copy, entries))).toBe(text);
  });

  it("masks a number everywhere once it stands alone somewhere", () => {
    const text = "Orme 732 829 321\n\nTotal 1 732 829 321 000";
    const copy = transform(text, locate(text, detect(text)));
    expect(copy).not.toContain("732 829 321");
  });
});

it("stays fast on a long table", () => {
  const rows = Array.from(
    { length: 20_000 },
    (_, i) => `Compte ${1000 + (i % 9000)} 284 500 413 250 871 250`,
  );
  expect(values(rows.join("\n"))).toEqual([]);
}, 5000);

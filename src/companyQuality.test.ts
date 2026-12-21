import { it, expect } from "vitest";
import { detect, locate, transform, restore } from "./engine";
import { verified, recheck } from "./recheck";
it("preserves grouped company identifiers after explicit labels", () => {
  for (const [kind, label, value] of [
    ["SIRET", "SIRET n° : ", "000-000-000-00000"],
    ["SIREN", "SIREN nº ", "000.000.000"],
    ["TVA", "N° TVA intracommunautaire : ", "FR-12-000-000-000"],
    ["TVA", "TVA : ", "FR12.000.000.000"],
  ]) {
    const source = label + value + ".";
    const entries = detect(source);
    const hit = entries.find((e) => e.kind === kind);
    expect(hit?.value === value).toBe(true);
    const copy = transform(source, locate(source, entries));
    expect(copy === label + hit?.token + ".").toBe(true);
    expect(transform(copy, restore(copy, entries)) === source).toBe(true);
  }
});
it("checks the VAT key and ignores unrelated series", () => {
  expect(verified("TVA", "FR-12-000-000-000")).toBe(true);
  expect(verified("TVA", "FR-13-000-000-000")).toBe(false);
  expect(
    recheck({ text: "", hidden: "TVA : FR-12-000-000-000" }, []).blocking.some(
      (f) => f.kind === "TVA",
    ),
  ).toBe(true);
  expect(
    detect("Version 000-000-000-00000").some((e) => e.kind.startsWith("SIRE")),
  ).toBe(false);
});

import { describe, expect, it } from "vitest";
import { detect, locate, restore, transform } from "./engine";
import { recheck } from "./recheck";

describe("French grouped IBANs", () => {
  const valid = "FR76-3000-6000-0112-3456-7890-189";
  it("masks a labelled grouped value as one entry and restores it exactly", () => {
    const source = `IBAN : ${valid}`;
    const entries = detect(source);
    expect(
      entries.some((entry) => entry.kind === "IBAN" && entry.value === valid),
    ).toBe(true);
    const spans = locate(source, entries);
    expect(
      spans.some((span) => span.start === 7 && span.end === source.length),
    ).toBe(true);
    const copy = transform(source, spans);
    expect(transform(copy, restore(copy, entries)) === source).toBe(true);
    expect(detect(source + "A").some((e) => e.kind === "IBAN")).toBe(false);
  });
  it("classifies a valid checksum as blocking and an altered checksum as review", () => {
    const validResult = recheck({ text: `IBAN : ${valid}` }, []);
    expect(
      validResult.blocking.some(
        (finding) => finding.kind === "IBAN" && finding.value === valid,
      ),
    ).toBe(true);
    const invalid = "FR77-3000-6000-0112-3456-7890-189";
    const invalidResult = recheck({ text: `IBAN : ${invalid}` }, []);
    expect(
      invalidResult.review.some(
        (finding) => finding.kind === "IBAN" && finding.value === invalid,
      ),
    ).toBe(true);
  });
  it("does not detect an unlabelled hyphenated number", () => {
    expect(detect(valid).some((entry) => entry.kind === "IBAN")).toBe(false);
  });
});

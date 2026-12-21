import { it, expect } from "vitest";
import { detect, locate, transform, restore } from "./engine";
it("replaces a complete wrapped email and labelled OCR identifiers without guessing digits", () => {
  for (const [prefix, value, kind] of [
    ["Courriel : ", "élise-dupré@\natelier.invalid", "EMAIL"],
    ["Contact : ", "lou@\r\nservice.exemple.invalid", "EMAIL"],
    ["SIRET : ", "000 000 000 00B00", "SIRET"],
    ["SIRET ", "000000000000O0", "SIRET"],
    ["SIRET établissement : ", "000 000 000 00X00", "SIRET"],
    ["Mobile pro : ", "06 00 0O 00 00", "TEL"],
    ["Mobile : ", "06 00 0O 00 00", "TEL"],
  ]) {
    const original = prefix + value + ".";
    const entries = detect(original);
    const match = entries.find((e) => e.kind === kind && e.value === value);
    expect(!!match).toBe(true);
    const copy = transform(original, locate(original, entries));
    expect(copy === prefix + match?.token + ".").toBe(true);
    expect(transform(copy, restore(copy, entries)) === original).toBe(true);
  }
});
it("does not join paragraphs or call an arbitrary reference a phone or SIRET", () => {
  for (const text of [
    "Contact : note@\n\nservice.invalid",
    "Lot 000 000 000 00B00",
    "Lot 06 00 0O 00 00",
    "SIRET : 000 000 000 AAAAA",
  ]) {
    expect(
      detect(text).some((e) => ["EMAIL", "SIRET", "TEL"].includes(e.kind)),
    ).toBe(false);
  }
});

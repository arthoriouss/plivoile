import { describe, expect, it } from "vitest";
import { detect, locate, restore, transform } from "./engine";

describe("international French phone numbers", () => {
  it.each([
    "+33 6 00 00 00 00",
    "06 00 00 00 00",
    "0033600000000",
    "00\u202f33 (0)6 00 00 00 00",
    "0033 6 12 34 56 78",
    "00 33 6 12 34 56 78",
    "0033 (0)6 12 34 56 78",
  ])("masks and restores a fictional international number", (phone) => {
    const source = `Contact ${phone}`;
    const entries = detect(source);
    const number = entries.find((entry) => entry.kind === "TEL");
    expect(number?.value === phone).toBe(true);
    const masked = transform(source, locate(source, entries));
    expect(masked === "Contact " + number?.token).toBe(true);
    expect(transform(masked, restore(masked, entries)) === source).toBe(true);
  });

  it.each([
    "1 0033 6 12 34 56 78",
    "1 06 00 00 00 00",
    "0033 6 12 34 56 789",
    "10033 6 12 34 56 78",
    "0033 6 12 34 56",
  ])("rejects an invalid or embedded number", (phone) => {
    const source = `Contact ${phone}`;
    expect(detect(source).some((entry) => entry.kind === "TEL")).toBe(false);
  });
});

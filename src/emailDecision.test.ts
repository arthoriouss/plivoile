import { it, expect } from "vitest";
import { recheck } from "./recheck";
it("keeps punctuation distinct in visible and hidden email decisions", () => {
  const approved = "aurore.bleue+paie@example.invalid";
  for (const other of [
    "aurorebleue+paie@example.invalid",
    "aurore.bleuepaie@example.invalid",
    "aurore.bleue+paie@exam.ple.invalid",
  ]) {
    for (const hidden of [true, false]) {
      const result = recheck(
        hidden ? { text: "", hidden: other } : { text: other },
        [approved],
      );
      expect(
        result.blocking.some(
          (f) => f.value === other && f.count === (hidden ? 0 : 1),
        ),
      ).toBe(true);
    }
  }
});
it("keeps reviewed addresses settled across case and OCR spacing", () => {
  const approved = "aurore.bleue@example.invalid";
  for (const text of [
    approved,
    approved.toUpperCase(),
    "aurore.bleue @ example . invalid",
  ]) {
    expect(recheck({ text }, [approved]).blocking.length).toBe(0);
  }
});

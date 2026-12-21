import { it, expect } from "vitest";
import { advance, beginBatch } from "./ImportQueue";
it("limits the queue before any file is opened", () => {
  const file = new File([""], "test.txt");
  expect(() => beginBatch(Array(21).fill(file), "a")).toThrow("20 fichiers");
  Object.defineProperty(file, "size", { value: 50_000_001 });
  expect(() => beginBatch([file, file], "a")).toThrow("100 Mo");
});
it("keeps outcomes separate from the next review", () => {
  const file = new File([""], "test.txt");
  const start = beginBatch([file, file], "a");
  const next = advance({ ...start, saved: true });
  expect(next.saved).toBe(false);
  expect(advance(next).outcomes).toEqual(["Enregistré", "Ignoré"]);
});

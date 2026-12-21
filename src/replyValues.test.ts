import { it, expect } from "vitest";
import { cues, compareReply } from "./replyValues";
import type { Mission } from "./history";

it("normalizes French decimal amounts and real dates without rounding", () => {
  const keys = (s: string) => cues(s).map((c) => c.key);
  expect(keys("1 200,50 € et 17 février 2024")).toEqual(
    keys("1200,5 EUR et 2024-02-17"),
  );
  expect(keys("−25 euros")).toEqual(keys("-25,00 €"));
  expect(keys("1er août 2025")).toEqual(keys("2025-08-01"));
  expect(keys("12/03/2025 ou 31/02/2025, 1.234,56 EUR ou 15,007 €")).toEqual(
    [],
  );
  expect(keys("29/02/2024")).toEqual(keys("2024-02-29"));
});
it("flags a changed date and a legitimate calculated total even with missing sources", async () => {
  const event = {
    at: 1,
    action: "copie" as const,
    format: "txt",
    values: 1,
    name: "",
  };
  const project: Mission = {
    id: "current",
    entries: [],
    created: 0,
    updated: 0,
    events: [
      { ...event, file: "a" },
      { ...event, file: "b" },
      { ...event, file: "private", action: "restitution" },
    ],
  };
  const calls: string[] = [];
  const store = {
    file: async (id: string, f: string) => {
      calls.push(id + "/" + f);
      if (f !== "a") throw Error();
      return new TextEncoder().encode("10 euros et 5 euros le 20 mars 2026");
    },
  };
  const r = await compareReply(
    "10,00 € et 15 € le 21/03/2026",
    project,
    new Set(["a", "b", "private", "other"]),
    store,
  );
  expect(calls).toEqual(["current/a", "current/b"]);
  expect([r.read, r.total, r.detected]).toEqual([1, 4, 3]);
  expect(r.unmatched.map((c) => c.kind)).toEqual(["Montant", "Date"]);
  expect(
    (await compareReply("10 €", project, new Set(["b"]), store)).unmatched
      .length,
  ).toBe(1);
});

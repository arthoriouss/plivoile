import { describe, expect, it } from "vitest";
import type { Mission } from "./history";
import { compareReply, cues, learn, type Known } from "./replyValues";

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
const run = async (source: string, reply: string) =>
  (
    await compareReply(reply, project, new Set(["a"]), {
      file: async () => new TextEncoder().encode(source),
    })
  ).unmatched.map((c) => c.raw);

describe("values of a reply", () => {
  it.each([
    ["Prix (€)\t588 000,00", "Prix : 588 000 €"],
    ["Capitaux propres\t412680", "412 680,00 euros"],
    ["Capitaux propres\t412.680,50", "412 680,5 EUR"],
    ["Résultat\t26940.5", "| Résultat | 26 940,50 |"],
    ["Résultat\t(12 000)", "une perte de 12 000 €, soit −12 000 €"],
    ["Résultat\t- 12 000", "Résultat : -12 000 €"],
    ["Ventes 1 486 300", "1,49 M€, 1,5 million d’euros ou 1 486 k€"],
    ["En k€\t1 486", "1 486 k€"],
    ["10 000 €\n12 000 €", "10-12 k€\n- 12 000 €"],
    ["Clos le 31/12/2025", "31 décembre 2025, 2025-12-31 et 31/12/25"],
    ["Le 1er août 2025", "01/08/2025 et 1 aout 2025"],
    ["Le 5 février 2026", "5 févr. 2026"],
    ["Du 1er janvier au 31 décembre 2025", "01/01/2025 au 31/12/2025"],
  ])("finds %j in the source of %j", async (source, reply) => {
    expect(cues(reply).length).toBeGreaterThan(0);
    expect(await run(source, reply)).toEqual([]);
  });

  it.each([
    ["Prix\t588 000,00", "Prix : 583 000 €", ["583 000 €"]],
    ["Prix\t588 000,00", "Prix : 58 800 €", ["58 800 €"]],
    ["Prix\t588 000,00", "Prix : 588 000,10 €", ["588 000,10 €"]],
    ["Bénéfice\t12 000", "Résultat : -12 000 €", ["−12 000 €"]],
    ["Ventes\t1 486 300", "1,6 M€", ["1,6 M€"]],
    ["Le 12/03/2025", "Le 3 décembre 2025", ["3 décembre 2025"]],
    ["Prix\t100\t200", "Total : 300 €", ["300 €"]],
    ["1 486 300", "486 300 €", ["486 300 €"]],
    ["[[PER_123456789012]]", "123 456 789 012 €", ["123 456 789 012 €"]],
  ])("flags against %j the reply %j", async (source, reply, expected) => {
    expect(await run(source, reply)).toEqual(expected);
  });

  it("reads no amount in codes, rates, impossible dates or plain counts", () => {
    expect(
      cues(
        "[[SIREN_123456789012]], 1 200 %, 4,10 %, 31/02/2025, 12 salariés, article 1304-6",
      ),
    ).toEqual([]);
  });

  it("gives one line to a value written twice, at its first place", async () => {
    const reply = "Prix 30 € puis 30,00 €";
    const { unmatched } = await compareReply(reply, project, new Set(["a"]), {
      file: async () => new TextEncoder().encode("rien"),
    });
    expect(unmatched).toHaveLength(1);
    expect(unmatched[0].times).toBe(2);
    expect(reply.slice(unmatched[0].start, unmatched[0].end)).toBe("30 €");
  });

  it("stays fast on a long reply", () => {
    expect(cues("1 234 ".repeat(200_000)).length).toBeGreaterThan(0);
  }, 5000);
});

it("reads only the chosen copies of the project and counts the unreadable", async () => {
  const calls: string[] = [];
  const r = await compareReply(
    "10,00 € et 15 € le 21/03/2026",
    project,
    new Set(["a", "b", "private", "other"]),
    {
      file: async (id, f) => {
        calls.push(id + "/" + f);
        if (f !== "a") throw Error();
        return new TextEncoder().encode("10 euros et 5 euros le 20 mars 2026");
      },
    },
  );
  expect(calls).toEqual(["current/a", "current/b"]);
  expect([r.read, r.total, r.detected]).toEqual([1, 4, 3]);
  expect(r.unmatched.map((c) => c.kind)).toEqual(["Montant", "Date"]);
});

describe("values a file format writes its own way", () => {
  const learned = (source: string, format: string) => {
    const known: Known = {
      dates: new Set(),
      amounts: new Set(),
      negatives: new Set(),
    };
    learn(known, source, format);
    return known;
  };

  it("reads the day numbers and long decimals of a workbook", () => {
    const known = learned("Clôture\t46022\t-1234.5678901", "xlsx");
    expect(known.dates).toContain("2025-12-31");
    expect(known.negatives).toContain(123457);
    expect(learned("46022", "docx").dates.size).toBe(0);
  });

  it("reads both columns when PDF text parts them with one space", () => {
    const amounts = learned("Ventes 588 000 252 000", "pdf").amounts;
    expect(amounts).toContain(58800000);
    expect(amounts).toContain(25200000);
    expect(learned("588 000 252 000", "docx").amounts).not.toContain(25200000);
  });
});

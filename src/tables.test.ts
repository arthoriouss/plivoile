// Fictional tables, built in memory.
import { describe, expect, it } from "vitest";
import {
  detect,
  locate,
  noPreferences,
  restore,
  suggest,
  transform,
} from "./engine";
import { mergeCandidates } from "./hybrid";
import type { Candidate } from "./nlpReview";
import { asExcel, asPdf, asText, asWord } from "./bench/tableFormats";
import { columnKind, cutter, fields, holds, pageRows, tabGrid } from "./tables";

const staff = [
  ["Nom", "Prénom", "Né(e) le", "Fonction", "Entrée le"],
  ["Kerbrat", "Alba", "14/03/1988", "Comptable", "02/01/2020"],
  ["Pellerin", null, "02/11/1994", "Gérant", "03/01/2020"],
];
const kindsOf = ({ text, grid }: ReturnType<typeof asText>) =>
  detect(text, [], noPreferences, grid).map((e) => e.kind + ":" + e.value);

describe("column titles", () => {
  it("reads titles whatever their case, accents and plural", () => {
    expect(columnKind("DATE DE NAISSANCE :")).toBe("DOB");
    expect(columnKind("Né(e) le")).toBe("DOB");
    expect(columnKind("Salariés")).toBe("PER");
    expect(columnKind("Raison  sociale")).toBe("ORG");
    expect(columnKind("Journal")).toBeNull();
    expect(columnKind("Date de facture")).toBeUndefined();
    expect(columnKind("Le client a payé")).toBeUndefined();
  });
  it("refuses cells that cannot hold what the title says", () => {
    expect(holds("DOB", "14 mars 1988")).toBe(true);
    expect(holds("DOB", "812,00")).toBe(false);
    expect(holds("DOB", "32215")).toBe(false);
    expect(holds("DOB", "32215", true)).toBe(true);
    for (const v of ["Total", "Sous-total", "néant", "N/A", "12,50", ""])
      expect(holds("PER", v), v).toBe(false);
    // Fillers are whole words.
    expect(holds("PER", "Diverset")).toBe(true);
  });
  it("labels its cells in Word, Excel and PDF, past empty ones", async () => {
    for (const read of [
      asWord([staff]),
      asExcel([staff]),
      await asPdf([staff]),
    ]) {
      const found = kindsOf(read);
      expect(found).toEqual(
        expect.arrayContaining([
          "PER:Kerbrat",
          "PER:Alba",
          "PER:Pellerin",
          "DOB:14/03/1988",
          "DOB:02/11/1994",
        ]),
      );
      expect(found.join()).not.toMatch(/Comptable|Gérant|2020/);
    }
  });
  it("does not guess when pasted text lost its empty cells", () => {
    const text = "Nom\tFonction\tVille\nPellerin\tNantes";
    expect(fields(text, tabGrid(text))).toEqual([]);
  });
  it("ends a table at a blank Excel row and between Word tables", () => {
    const first = [
      ["Nom", "Prénom"],
      ["Kerbrat", "Alba"],
    ];
    const next = [
      ["Rubrique", "Base"],
      ["Prévoyance", "Plafond"],
    ];
    expect(kindsOf(asWord([first, next])).join()).not.toMatch(/Prévoyance/);
    const blank = [[null, null]];
    expect(kindsOf(asExcel([first, blank, next])).join()).not.toMatch(
      /Prévoyance/,
    );
  });
  it("reads a birth date Excel keeps as a number, never an amount", () => {
    const text = "Nom\tDate de naissance\tBrut\nKerbrat\t32215\t41250";
    const grid = { ...tabGrid(text), aligned: true };
    expect(kindsOf({ text, grid })).toEqual(["PER:Kerbrat", "DOB:32215"]);
  });
  it("never takes the next PDF cell for the end of a town", async () => {
    const read = await asPdf([
      [
        ["Adresse", "Contact"],
        ["5 quai Kléber, 56100 Lorient", "Rozenn Kerbrat"],
      ],
    ]);
    const found = kindsOf(read);
    expect(found).toContain("PER:Rozenn Kerbrat");
    expect(found).toContain("LOC:56100 Lorient");
    expect(found.filter((e) => /^(?:LOC|ADR).*Rozenn/.test(e))).toEqual([]);
  });
  it("does not suggest column titles, only names", () => {
    expect(suggest("Suivi du Prénom Date et du Fournisseur", [])).toEqual([]);
    expect(suggest("Suivi du dossier Kerbrat", [])).toEqual(["Kerbrat"]);
  });
  it("leaves tables without a known title to the other rules", () => {
    const text = "Compte\tLibellé\n606300\tPetit équipement";
    expect(fields(text, tabGrid(text))).toEqual([]);
    expect(detect(text)).toEqual([]);
  });
  it("restores a protected table exactly", () => {
    const { text, grid } = asExcel([staff]);
    const entries = detect(text, [], noPreferences, grid);
    const copy = transform(text, locate(text, entries));
    // Codes are random: one may hold "1988" by chance.
    expect(copy.replace(/\[\[.*?\]\]/g, "")).not.toMatch(
      /Kerbrat|Alba|Pellerin|1988|1994/,
    );
    expect(transform(copy, restore(copy, entries, false))).toBe(text);
  });
});

describe("cells", () => {
  const at = (text: string, value: string, kind: string): Candidate => {
    const start = text.indexOf(value);
    return {
      start,
      end: start + value.length,
      kind,
      sources: ["gliner-multi-v21"],
    } as Candidate;
  };
  it("cuts a span at the edges it crosses", () => {
    const text = "Alba Kerbrat\tNantes";
    const cut = cutter(text, tabGrid(text));
    expect(cut(0, text.length)).toEqual([
      [0, 12],
      [13, 19],
    ]);
    expect(cut(0, 12)).toEqual([[0, 12]]);
    expect(cut(5, 12)).toEqual([[5, 12]]);
  });
  it("keeps the part of a model value that fits its kind", () => {
    const text = "Lieu\tSuivi\n4 rue des Tilleuls, 44000 Nantes\tKERBRAT Alba";
    const { entries } = mergeCandidates(
      text,
      [],
      [
        at(text, "4 rue des Tilleuls, 44000 Nantes\tKERBRAT Alba", "ADR"),
        at(text, "KERBRAT Alba", "PER"),
      ],
    );
    expect(entries.map((e) => e.value).sort()).toEqual([
      "4 rue des Tilleuls, 44000 Nantes",
      "KERBRAT Alba",
    ]);
  });
  it("ignores a journal code the model alone takes for a name", () => {
    const text = "Journal\tPièce\nACH\t8844";
    const { entries } = mergeCandidates(text, [], [at(text, "ACH", "ORG")]);
    expect(entries).toEqual([]);
    const plain = "Le groupe ACH a signé.";
    expect(
      mergeCandidates(plain, [], [at(plain, "ACH", "ORG")]).entries,
    ).toHaveLength(1);
  });
  it("parts a PDF line only at a gap wider than a space", () => {
    const run = (str: string, x: number, hasEOL = false, y = 700) => ({
      str,
      transform: [10, 0, 0, 10, x, y],
      width: str.length * 5,
      hasEOL,
    });
    const starts = [0, 5, 13];
    const rows = pageRows(
      [run("Alba ", 40), run("Kerbrat ", 65), run("Nantes", 200, true)],
      (i) => starts[i],
    );
    expect(rows[0].map((c) => [c.start, c.end])).toEqual([
      [0, 13],
      [13, 19],
    ]);
    expect(pageRows([run("Une phrase.", 40, true)], () => 0)[0]).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { makeEntry } from "./engine";
import type { Mission } from "./history";
import {
  buildJournal,
  journalCsv,
  logActivity,
  noteVersion,
  readActivities,
} from "./journal";

const id = "0123456789abcdef0123456789abcdef";
function storage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}
function mission(): Mission {
  return {
    id,
    created: 1,
    updated: 30,
    name: "Clôture 2026",
    entries: [makeEntry("Jean Martin"), makeEntry("Orme SAS")],
    events: [
      {
        at: 10,
        action: "copie",
        name: "bilan Orme SAS.pdf",
        format: "pdf",
        values: 2,
      },
      {
        at: 20,
        action: "restitution",
        name: "réponse Jean Martin.docx",
        format: "docx",
        values: 3,
      },
    ],
  };
}
const title = (m: Mission) => m.name ?? "Projet sans nom";

describe("journal", () => {
  it("lists copies and restitutions with counts, most recent first", () => {
    const rows = buildJournal([mission()], [], title);
    expect(rows).toEqual([
      {
        at: 20,
        action: "Réponse restituée",
        project: "Clôture 2026",
        format: "Word",
        masked: null,
        restored: 3,
      },
      {
        at: 10,
        action: "Copie exportée",
        project: "Clôture 2026",
        format: "PDF",
        masked: 2,
        restored: null,
      },
    ]);
  });

  it("never carries a file name or a vault value", () => {
    const s = storage();
    logActivity({ at: 25, action: "coffre-export", project: id, values: 2 }, s);
    const csv = journalCsv(buildJournal([mission()], readActivities(s), title));
    for (const secret of ["Jean Martin", "Orme SAS", "bilan", "réponse"])
      expect(csv).not.toContain(secret);
    expect(csv).toContain("Coffre exporté;Clôture 2026;;2;");
  });

  it("keeps outside activities by project identifier only", () => {
    const s = storage();
    logActivity({ at: 5, action: "ia-connectee", project: id }, s);
    logActivity({ at: 6, action: "coffre-ouvert", values: 4 }, s);
    expect(s.getItem("journal")).not.toContain("Clôture");
    const rows = buildJournal([], readActivities(s), title);
    expect(rows.map((r) => [r.action, r.project])).toEqual([
      ["Coffre ouvert", ""],
      ["Projet connecté à l’IA", "Projet non disponible"],
    ]);
  });

  it("rejects malformed activities and unknown formats", () => {
    const s = storage();
    // A project field that is not an identifier, e.g. a title, is refused.
    logActivity({ action: "ia-connectee", project: "Clôture 2026" }, s);
    expect(readActivities(s)).toEqual([]);
    s.setItem("journal", "{not json");
    expect(readActivities(s)).toEqual([]);
    s.setItem("journal", JSON.stringify({ v: 99, items: [] }));
    expect(readActivities(s)).toEqual([]);
    s.setItem(
      "journal",
      JSON.stringify({
        v: 1,
        items: [
          { at: 1, action: "coffre-export", values: 3 },
          { at: 2, action: "inconnue" },
          { at: "x", action: "coffre-ouvert" },
        ],
      }),
    );
    expect(readActivities(s)).toEqual([
      { at: 1, action: "coffre-export", values: 3 },
    ]);
  });

  it("records an update once, never at the first launch", () => {
    const s = storage();
    noteVersion("0.3.0", s);
    expect(readActivities(s)).toEqual([]);
    noteVersion("0.3.0", s);
    noteVersion("0.4.0", s);
    noteVersion("0.4.0", s);
    const rows = buildJournal([], readActivities(s), title);
    expect(rows.map((r) => r.action)).toEqual([
      "Mise à jour installée (v0.4.0)",
    ]);
  });

  it("exports CSV that a spreadsheet cannot run as a formula", () => {
    const m = { ...mission(), name: '=HYPERLINK("x";"y")' };
    const csv = journalCsv(buildJournal([m], [], (x) => x.name ?? ""));
    expect(csv.startsWith("﻿Date;Action;Projet;Format;")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"";""y"")"`);
    expect(csv.split("\r\n")).toHaveLength(4);
  });
});

import { describe, expect, it } from "vitest";
import {
  detect,
  labels,
  locate,
  makeEntry,
  restore,
  transform,
} from "./engine";
import { mergeCandidates } from "./hybrid";
import type { Candidate } from "./nlpReview";

const text =
  "Mme Élodie Brume dirige Orme SAS à Lyon. Brume signe. Matricule RH-42.";
const at = (value: string, kind: string, sources = ["gliner-multi-v21"]) => {
  const start = text.indexOf(value);
  return { start, end: start + value.length, kind, sources } as Candidate;
};

describe("hybrid candidates", () => {
  it("adds engine values next to rule entries, places as suggestions", () => {
    const rules = detect(text);
    const merged = mergeCandidates(text, rules, [
      at("Brume", "PER"),
      at("RH-42", "EMP", ["presidio-business-fr"]),
      at("Lyon", "LOC"),
    ]);
    const values = merged.entries.map((e) => e.value);
    expect(values).toEqual(
      expect.arrayContaining(["Élodie Brume", "Brume", "RH-42"]),
    );
    expect(merged.entries.find((e) => e.value === "RH-42")?.kind).toBe("EMP");
    expect(values).not.toContain("Lyon");
    expect(merged.hints).toEqual(["Lyon"]);
    expect(merged.dropped).toBe(0);
    // Nested values stay replaceable: the longest occurrence wins.
    expect(() => locate(text, merged.entries)).not.toThrow();
  });

  it("drops a candidate that crosses a protected value and counts it", () => {
    const rules = detect(text);
    const merged = mergeCandidates(text, rules, [at("Brume dirige", "PER")]);
    expect(merged.entries).toEqual(rules);
    expect(merged.dropped).toBe(1);
  });

  it("reuses the mission token and respects the mission limit", () => {
    const known = makeEntry("RH-42", "EMP");
    const merged = mergeCandidates(
      text,
      [],
      [at("RH-42", "EMP"), at("Orme", "ORG"), at("Lyon", "LOC", ["fr-rules"])],
      [known],
      2,
    );
    expect(merged.entries[0]).toBe(known);
    expect(merged.entries).toHaveLength(2);
    expect(merged.dropped).toBe(1);
  });

  it("ignores blank, padded and multi-line spans", () => {
    const sample = "A  B\nC";
    const merged = mergeCandidates(
      sample,
      [],
      [
        { start: 1, end: 3, kind: "PER", sources: ["fr-rules"] },
        { start: 0, end: 2, kind: "PER", sources: ["fr-rules"] },
        { start: 3, end: 6, kind: "PER", sources: ["fr-rules"] },
      ],
    );
    expect(merged.entries).toEqual([]);
  });

  it("ignores a bare field label and keeps the label out of a value", () => {
    const note =
      "Banque : IBAN FR76 3000 6000 0112 3456 7890 189. SIREN 999 777 666.";
    const pos = (value: string, kind: string) => {
      const start = note.indexOf(value);
      return {
        start,
        end: start + value.length,
        kind,
        sources: ["gliner-multi-v21"],
      } as Candidate;
    };
    const rules = detect(note);
    const merged = mergeCandidates(note, rules, [
      pos("IBAN", "IBAN"),
      pos("SIREN 999 777 666", "SIREN"),
      pos("Banque", "TEL"),
    ]);
    const values = merged.entries.map((e) => e.value);
    expect(values).not.toContain("IBAN");
    expect(values).not.toContain("SIREN 999 777 666");
    expect(values).not.toContain("Banque");
    expect(values).toEqual(
      expect.arrayContaining([
        "FR76 3000 6000 0112 3456 7890 189",
        "999 777 666",
      ]),
    );
    expect(merged.dropped).toBe(0);
  });

  it("gives one person one marker code, with titles left in the text", () => {
    const note =
      "Mme Léa Vasseur et M. Hugo Renard signent. Monsieur Renard confirme. Relancer Mme Vasseur. Hugo Renard viendra.";
    const pos = (value: string, from = 0) => {
      const start = note.indexOf(value, from);
      return {
        start,
        end: start + value.length,
        kind: "PER",
        sources: ["gliner-multi-v21"],
      } as Candidate;
    };
    const rules = detect(note);
    const merged = mergeCandidates(note, rules, [
      pos("Monsieur Renard"),
      pos("Mme Vasseur", 30),
      pos("Hugo Renard", 80),
    ]);
    const by = (value: string) =>
      merged.entries.find((e) => e.value === value)!;
    const hugo = by("Hugo Renard");
    const lea = by("Léa Vasseur");
    expect(by("Renard").token).toBe(hugo.token.replace("PER_", "NOM_"));
    expect(by("Vasseur").token).toBe(lea.token.replace("PER_", "NOM_"));
    expect(merged.entries.map((e) => e.value)).not.toContain("Monsieur Renard");
    const copy = transform(note, locate(note, merged.entries));
    expect(copy).toContain("Monsieur " + by("Renard").token + " confirme");
    expect(copy).toContain("Mme " + by("Vasseur").token + ".");
    expect(copy).not.toMatch(/Renard|Vasseur|Hugo|Léa/);
    // Exact restoration, and readable names tied to the person.
    const back = restore(copy, merged.entries);
    expect(transform(copy, back)).toBe(note);
    const names = labels(merged.entries);
    expect(names.get(by("Renard").token)).toBe(
      names.get(hugo.token) + " (nom)",
    );
  });

  it("keeps a surname shared by two people as a separate person", () => {
    const note = "M. Hugo Renard et Mme Claire Renard. Renard signe.";
    const start = note.lastIndexOf("Renard");
    const merged = mergeCandidates(note, detect(note), [
      { start, end: start + 6, kind: "PER", sources: ["gliner-multi-v21"] },
    ]);
    const renard = merged.entries.find((e) => e.value === "Renard")!;
    expect(renard.kind).toBe("PER");
    expect(renard.token).toMatch(/^\[\[PER_/);
  });

  it("shows the model's unsupported guesses as hints, not markers", () => {
    const page =
      "Le PRESTATAIRE et le cabinet règlent le 31/03/2026. Établissement " +
      "secondaire. Paul Renard, né le 12/02/1988, voit dubois.";
    const span = (value: string, kind: string): Candidate => {
      const start = page.indexOf(value);
      return {
        start,
        end: start + value.length,
        kind,
        sources: ["gliner-multi-v21"],
      };
    };
    const merged = mergeCandidates(
      page,
      [],
      [
        span("PRESTATAIRE", "PER"),
        span("cabinet", "ORG"),
        span("31/03/2026", "DOB"),
        span("Établissement secondaire", "ORG"),
        span("dubois", "PER"),
        span("Paul Renard", "PER"),
        span("12/02/1988", "DOB"),
      ],
    );
    expect(merged.entries.map((e) => e.kind + " " + e.value)).toEqual([
      "PER Paul Renard",
      "DOB 12/02/1988",
    ]);
    // A date without a birth context and a lowercase name stay visible.
    expect(merged.hints).toEqual(["31/03/2026", "dubois"]);
  });

  it("drops pronouns and titles the model takes for people", () => {
    const page =
      "Le Président signe ; elle approuve. Directeur Général : Paul Renard.";
    const span = (value: string): Candidate => {
      const start = page.indexOf(value);
      return {
        start,
        end: start + value.length,
        kind: "PER",
        sources: ["gliner-multi-v21"],
      };
    };
    const merged = mergeCandidates(
      page,
      [],
      [
        span("Président"),
        span("elle"),
        span("Directeur Général"),
        span("Paul Renard"),
      ],
    );
    expect(merged.entries.map((e) => e.value)).toEqual(["Paul Renard"]);
    expect(merged.hints).toEqual([]);
  });

  it("keeps a name that only starts with a generic word", () => {
    const page = "Signé : Cabinet Orme.";
    const start = page.indexOf("Cabinet Orme");
    const merged = mergeCandidates(
      page,
      [],
      [{ start, end: start + 12, kind: "ORG", sources: ["gliner-multi-v21"] }],
    );
    expect(merged.entries.map((e) => e.value)).toEqual(["Cabinet Orme"]);
  });

  it("keeps common words of an annual report out of the markers", () => {
    const page =
      "Clos le 31 décembre. L'associé unique approuve. Agence de Brest. " +
      "Le personnel et le résultat. Rapport du commissaire aux comptes. " +
      "Résultat de l'exercice. Signé : Yannick Kerbrat.";
    const span = (value: string, kind: string): Candidate => {
      const start = page.indexOf(value);
      return {
        start,
        end: start + value.length,
        kind,
        sources: ["gliner-multi-v21"],
      };
    };
    const merged = mergeCandidates(
      page,
      [],
      [
        span("le", "LOC"),
        span("L'associé unique", "PER"),
        span("Agence", "ORG"),
        span("commissaire aux comptes", "LOC"),
        span("Résultat", "ORG"),
        span("Brest", "LOC"),
        span("Yannick Kerbrat", "PER"),
      ],
    );
    expect(merged.entries.map((e) => e.value)).toEqual(["Yannick Kerbrat"]);
    // A capitalised common word is only offered, never masked on its own.
    expect(merged.hints).toEqual(["Résultat", "Brest"]);
    // Each hint keeps the kind the engine gave it.
    expect(merged.hinted).toEqual([
      { value: "Résultat", kind: "ORG" },
      { value: "Brest", kind: "LOC" },
    ]);
  });

  it("keeps a labelled registry number under its own kind", () => {
    const page =
      "Orme Transports SAS — SIREN 848 316 709 — SIRET 84831670992095. " +
      "Dossier : REF-2025-114.";
    const span = (value: string, kind: string) => {
      const start = page.indexOf(value);
      return {
        start,
        end: start + value.length,
        kind,
        sources: ["presidio-business-fr"],
      } as Candidate;
    };
    const merged = mergeCandidates(page, detect(page), [
      span("SIREN 848 316 709", "REF"),
      span("REF-2025-114", "REF"),
    ]);
    const kinds = Object.fromEntries(
      merged.entries.map((e) => [e.value, e.kind]),
    );
    expect(kinds["848 316 709"]).toBe("SIREN");
    expect(kinds["REF-2025-114"]).toBe("REF");
    expect(merged.entries.map((e) => e.value)).not.toContain(
      "SIREN 848 316 709",
    );
    const out = transform(page, locate(page, merged.entries));
    expect(out).toMatch(/SIREN \[\[SIREN_[0-9A-F]{12}\]\]/);
  });

  it("never protects an article, even capitalised at a sentence start", () => {
    const page =
      "Le chiffre d'affaires progresse. Le résultat suit. " +
      "La Direction se réunit à La Rochelle, chez le client. " +
      "Signé : Yannick Kerbrat.";
    const span = (value: string, kind: string, sources: string[]) => {
      const start = page.indexOf(value);
      return { start, end: start + value.length, kind, sources } as Candidate;
    };
    const merged = mergeCandidates(
      page,
      [],
      [
        span("Le", "LOC", ["gliner-multi-v21"]),
        // Two detectors agreeing on an article is still not a value.
        span("La", "ORG", ["gliner-multi-v21", "fr-rules"]),
        span("La Direction", "LOC", ["gliner-multi-v21"]),
        span("La Rochelle", "LOC", ["gliner-multi-v21"]),
        span("Yannick Kerbrat", "PER", ["gliner-multi-v21"]),
      ],
    );
    expect(merged.entries.map((e) => e.value)).toEqual(["Yannick Kerbrat"]);
    // A real place keeps being offered; generic words are not.
    expect(merged.hints).toEqual(["La Rochelle"]);
    const out = transform(page, locate(page, merged.entries));
    expect(out).toContain("Le chiffre d'affaires");
    expect(out).toContain("chez le client");
  });

  it("still masks a detector's value that is also a common word", () => {
    const page = "Signé : Martin Blanc. Un mur blanc.";
    const start = page.indexOf("Martin Blanc");
    const merged = mergeCandidates(
      page,
      [],
      [
        {
          start,
          end: start + 12,
          kind: "PER",
          sources: ["presidio-business-fr"],
        },
      ],
    );
    expect(merged.entries.map((e) => e.value)).toEqual(["Martin Blanc"]);
  });
});

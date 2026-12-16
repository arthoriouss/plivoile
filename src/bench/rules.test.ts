import { describe, expect, it } from "vitest";
import { cases, measure, print, rate } from "./measure";

describe("synthetic benchmark of the detection rules", () => {
  const report = measure();

  it("reads every exported case with valid offsets", () => {
    expect(cases.length).toBeGreaterThan(400);
    for (const c of cases)
      for (const [a, b] of c.expected)
        expect(0 <= a && a < b && b <= [...c.text].length).toBe(true);
  });

  it("prints aggregate coverage when asked", () => {
    if (process.env.PLIVOILE_BENCH) print(report, "RULES");
  });

  // Coverage includes larger spans. Track boundaries and category separately.
  it("keeps the measured coverage and exact matches", () => {
    expect(rate(report.total)).toBeGreaterThanOrEqual(838 / 989);
    expect(rate(report.bySplit.holdout)).toBeGreaterThanOrEqual(392 / 503);
    expect(report.total.exact).toBeGreaterThanOrEqual(832);
    expect(report.total.typed).toBeGreaterThanOrEqual(824);
    expect(report.bySplit.holdout.typed).toBeGreaterThanOrEqual(387);
    expect(report.total.completeCases).toBeGreaterThanOrEqual(329);
    expect(report.bySplit.holdout.completeCases).toBeGreaterThanOrEqual(141);
    expect(report.total.falsePositives).toBeLessThanOrEqual(16);
    expect(report.negativeCasesWithHits).toBeLessThanOrEqual(16);
  });

  it("preserves the gains in the targeted categories", () => {
    for (const [kind, count] of Object.entries({
      PER: 155,
      ORG: 155,
      ADR: 53,
      EMP: 37,
      REF: 165,
    }))
      expect(report.byKind[kind].typed).toBeGreaterThanOrEqual(count);
  });
});

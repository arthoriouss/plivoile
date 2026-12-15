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

  // Floors only rise: a rule change that loses coverage fails here.
  // The holdout split was never used to write the rules: it is the honest
  // figure. Measured: 75.5 % overall, 72 % holdout, 16 false positives.
  it("keeps the measured coverage", () => {
    expect(rate(report.total)).toBeGreaterThanOrEqual(0.75);
    expect(rate(report.bySplit.holdout)).toBeGreaterThanOrEqual(0.71);
    expect(report.total.falsePositives).toBeLessThanOrEqual(16);
  });
});

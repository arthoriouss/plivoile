import { describe, expect, it } from "vitest";
import {
  checkPage,
  confidenceOf,
  ocrRuns,
  unturn,
  type OcrLine,
} from "./pdfOcr";

// A page of 842 points rendered at 2 pixels per point: y goes up in the PDF.
const scale = 2;
const toPdf = (x: number, y: number) => [x / scale, 842 - y / scale];
const word = (text: string, x0: number, x1: number, confidence = 95) => ({
  text,
  confidence,
  bbox: { x0, y0: 100, x1, y1: 130 },
});
const line = (words: OcrLine["words"], baseline = 124): OcrLine => ({
  words,
  bbox: { x0: words[0]?.bbox.x0 ?? 0, y0: 100, x1: 600, y1: 130 },
  baseline: { x0: 0, y0: baseline, x1: 1000, y1: baseline },
  rowAttributes: { row_height: 22, descenders: -6 },
});

describe("ocrRuns", () => {
  it("places each word on its baseline, in points", () => {
    const runs = ocrRuns(
      [line([word("Contact", 100, 220), word(":", 240, 250)])],
      toPdf,
      scale,
    );
    expect(runs.map((r) => r.str)).toEqual(["Contact ", ":"]);
    expect(runs.map((r) => r.hasEOL)).toEqual([false, true]);
    // 28 pixels of type, 14 points; level, starting at x = 50 points.
    expect(runs[0].transform).toEqual([14, 0, 0, 14, 50, 842 - 62]);
    // Up to the next word, so that the space is covered too.
    expect(runs[0].width).toBe(70);
    expect(runs[1].width).toBe(5);
  });

  it("skips empty words and keeps the text of a line in order", () => {
    const runs = ocrRuns(
      [
        line([word("jean@exemple.fr", 100, 300), word(" ", 310, 320)]),
        line([]),
        line([word("Fin", 100, 140)]),
      ],
      toPdf,
      scale,
    );
    expect(runs.map((r) => r.str).join("|")).toBe("jean@exemple.fr|Fin");
    expect(runs.every((r) => r.hasEOL)).toBe(true);
  });

  it("writes a skewed line along its baseline", () => {
    const skewed: OcrLine = {
      ...line([word("Total", 100, 200)]),
      baseline: { x0: 0, y0: 100, x1: 1000, y1: 200 },
    };
    const [run] = ocrRuns([skewed], toPdf, scale);
    // y down in pixels, so the line goes down to the right on the page.
    expect(run.transform[1]).toBeLessThan(0);
    expect(run.transform[0]).toBeGreaterThan(0);
  });
});

describe("confidence", () => {
  it("weighs words by their length and counts the uncertain ones", () => {
    const c = confidenceOf([
      line([word("abcd", 0, 10, 90), word("e", 20, 30, 40)]),
    ]);
    expect(c.mean).toBe(80);
    expect(c.chars).toBe(5);
    expect(c.uncertain).toBe(1);
  });

  it("maps a turned page back", () => {
    // A page 100 wide and 200 high, turned, is 200 wide and 100 high.
    expect(unturn(1, 100, 200)(10, 20)).toEqual([20, 190]);
    expect(unturn(3, 100, 200)(10, 20)).toEqual([80, 10]);
    expect(unturn(0, 100, 200)(10, 20)).toEqual([10, 20]);
  });

  it("leaves dot leaders out", () => {
    const c = confidenceOf([
      line([
        word("Contexte", 0, 10, 94),
        word("mission..........", 20, 90, 5),
        word("…………3", 100, 120, 3),
      ]),
    ]);
    expect(c.mean).toBe(94);
    expect(c.uncertain).toBe(0);
  });

  it("refuses a page read too poorly", () => {
    expect(() =>
      checkPage(3, [line([word("x1lI", 0, 10, 30), word("ok", 20, 30, 70)])]),
    ).toThrow(/Page 3 : texte reconnu trop incertain \(43 %/);
    expect(checkPage(1, [line([word("Bien", 0, 10, 92)])]).uncertain).toBe(0);
    // Nothing read is not uncertain: the page stays as it is, an image.
    expect(checkPage(2, []).chars).toBe(0);
  });
});

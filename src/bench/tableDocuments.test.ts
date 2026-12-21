import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detect, locate, noPreferences, type Entry } from "../engine";
import { mergeCandidates } from "../hybrid";
import { reviewCandidates } from "../nlpReview";
import { covers } from "./measure";
import { tableDocuments } from "./tableDocuments";
import { asExcel, asPdf, asText, asWord, gold } from "./tableFormats";

const formats = { text: asText, word: asWord, excel: asExcel, pdf: asPdf };
const path = process.env.PLIVOILE_TABLE_HYBRID ?? "";
const replies: Record<string, unknown> = existsSync(path)
  ? JSON.parse(readFileSync(path, "utf8"))
  : {};

// `plain`: ignore the tables, to compare with the previous behavior.
async function score(format: keyof typeof formats, plain = false) {
  const total = { gold: 0, covered: 0, wrong: 0, missed: "", masked: "" };
  for (const { id, blocks } of tableDocuments) {
    const read = await formats[format](blocks);
    const grid = plain ? { rows: [], aligned: true } : read.grid;
    let entries: Entry[] = detect(read.text, [], noPreferences, grid);
    const reply = replies[id + "|" + format];
    if (reply)
      entries = mergeCandidates(
        read.text,
        entries,
        reviewCandidates(read.text, reply),
        [],
        undefined,
        noPreferences,
        grid,
      ).entries;
    const expected = gold(blocks, read.text);
    const spans = locate(read.text, entries).map(
      (s) => [s.start, s.end] as [number, number],
    );
    total.gold += expected.length;
    for (const [a, b, kind] of expected)
      if (covers(spans, a, b)) total.covered++;
      else total.missed += ` ${kind}:${read.text.slice(a, b)};`;
    for (const [a, b] of spans)
      if (!expected.some(([s, e]) => a < e && b > s)) {
        total.wrong++;
        total.masked += ` ${read.text.slice(a, b)};`;
      }
  }
  return total;
}

describe("tables in each format", () => {
  for (const format of Object.keys(formats) as (keyof typeof formats)[])
    it(`reads column titles in ${format}`, async () => {
      const before = await score(format, true);
      const after = await score(format);
      if (process.env.PLIVOILE_BENCH === "1")
        console.log(format, JSON.stringify({ before, after }, null, 1));
      expect(after.gold).toBe(before.gold);
      // Regression floors measured on the first run, not targets.
      expect(after.covered).toBeGreaterThanOrEqual(47);
      expect(after.wrong).toBeLessThanOrEqual(6);
    });

  it.skipIf(!process.env.PLIVOILE_TABLE_TEXTS)("writes the texts", async () => {
    const out = [];
    for (const { id, blocks } of tableDocuments)
      for (const [format, write] of Object.entries(formats)) {
        const { text } = await write(blocks);
        out.push({ id: id + "|" + format, text, pieces: [[0, text.length]] });
      }
    writeFileSync(process.env.PLIVOILE_TABLE_TEXTS!, JSON.stringify(out));
  });
});

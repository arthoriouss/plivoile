// Writes the table documents as Word, Excel, PDF and pasted text, in memory,
// and reads them back the way the application does.
import { strToU8, zipSync } from "fflate";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readDocx } from "../docx";
import { readXlsx } from "../xlsx";
import { pageRows, tabGrid, type Cell, type Grid } from "../tables";
import { unmark } from "./longDocuments";
import type { Block } from "./tableDocuments";

type Read = { text: string; grid: Grid };
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const bare = (cell: string) => unmark(cell).text;
const main = "http://schemas.openxmlformats.org";
const package_ = (target: string, files: Record<string, string>) =>
  zipSync(
    Object.fromEntries(
      Object.entries({
        "[Content_Types].xml": `<Types xmlns="${main}/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
        "_rels/.rels": `<Relationships xmlns="${main}/package/2006/relationships"><Relationship Id="rId1" Type="${main}/officeDocument/2006/relationships/officeDocument" Target="${target}"/></Relationships>`,
        ...files,
      }).map(([name, xml]) => [name, strToU8(xml)]),
    ),
  );

export function asText(blocks: Block[]): Read {
  const text = blocks
    .map((b) =>
      typeof b === "string"
        ? bare(b)
        : b.map((r) => r.map((c) => bare(c ?? "")).join("\t")).join("\n"),
    )
    .join("\n");
  return { text, grid: tabGrid(text) };
}

export function asWord(blocks: Block[]): Read {
  const p = (text: string) =>
    `<w:p><w:r><w:t xml:space="preserve">${escape(text)}</w:t></w:r></w:p>`;
  const body = blocks
    .map((b) =>
      typeof b === "string"
        ? p(bare(b))
        : `<w:tbl>${b
            .map(
              (r) =>
                `<w:tr>${r.map((c) => `<w:tc>${p(bare(c ?? ""))}</w:tc>`).join("")}</w:tr>`,
            )
            .join("")}</w:tbl>`,
    )
    .join("");
  const { text, grid } = readDocx(
    package_("word/document.xml", {
      "word/document.xml": `<w:document xmlns:w="${main}/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    }),
  );
  return { text, grid: grid! };
}

export function asExcel(blocks: Block[]): Read {
  const rows = blocks.flatMap((b) => (typeof b === "string" ? [[b]] : b));
  const data = rows
    .map(
      (r, i) =>
        `<row r="${i + 1}">${r
          .map((c, j) =>
            c === null
              ? ""
              : `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${escape(bare(c))}</t></is></c>`,
          )
          .join("")}</row>`,
    )
    .join("");
  const { text, grid } = readXlsx(
    package_("xl/workbook.xml", {
      "xl/workbook.xml": `<workbook xmlns="${main}/spreadsheetml/2006/main" xmlns:r="${main}/officeDocument/2006/relationships"><sheets><sheet name="Feuille" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${main}/package/2006/relationships"><Relationship Id="rId1" Type="${main}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
      "xl/worksheets/sheet1.xml": `<worksheet xmlns="${main}/spreadsheetml/2006/main"><sheetData>${data}</sheetData></worksheet>`,
    }),
  );
  return { text, grid: grid! };
}

/** One page, 9 pt Helvetica; the last columns aligned right, as amounts are. */
export async function asPdf(blocks: Block[]): Promise<Read> {
  let y = 1180;
  const show = (x: number, text: string) =>
    `BT /F1 9 Tf ${x} ${y} Td (${text
      .replaceAll("’", "'")
      .replace(/[\\()]/g, "\\$&")}) Tj ET`;
  const lines: string[] = [];
  for (const block of blocks) {
    y -= 10;
    if (typeof block === "string") lines.push(show(40, bare(block)));
    else
      for (const row of block) {
        row.forEach((cell, i) => {
          if (cell === null) return;
          const value = bare(cell);
          const step = 780 / row.length;
          const right = /^-?[\d ]+(?:,\d+)?$/.test(value);
          lines.push(
            show(
              40 + step * i + (right ? step - 20 - value.length * 5 : 0),
              value,
            ),
          );
        });
        y -= 16;
      }
    y -= 16;
  }
  const content = lines.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 1191] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const at of offsets) out += String(at).padStart(10, "0") + " 00000 n \n";
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const data = Uint8Array.from(out, (c) => c.charCodeAt(0));
  const doc = await getDocument({ data, verbosity: 0 }).promise;
  const { items } = await (await doc.getPage(1)).getTextContent();
  const runs = items.flatMap((i) => ("str" in i ? [i] : []));
  // Runs are joined as the import joins them.
  const starts: number[] = [];
  let text = "";
  for (const run of runs) {
    starts.push(text.length);
    text += run.str + (run.hasEOL ? "\n" : "");
  }
  const rows: Cell[][] = pageRows(runs, (i) => starts[i]);
  return { text, grid: { rows, aligned: false } };
}

/** Marked values in reading order, found again in the text of a format. */
export function gold(blocks: Block[], text: string) {
  const found: [number, number, string][] = [];
  let at = 0;
  for (const part of blocks.flat(2)) {
    if (part === null) continue;
    const { text: value, expected } = unmark(part);
    const start = text.indexOf(value, at);
    if (start < 0) throw new Error("A cell is missing from the text");
    for (const [a, b, kind] of expected)
      found.push([start + a, start + b, kind]);
    at = start + value.length;
  }
  return found;
}

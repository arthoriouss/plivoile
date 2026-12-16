import { strToU8, zipSync } from "fflate";
import { readDocx } from "./docx";
import { readXlsx } from "./xlsx";
import { maxOfficeFile, type Office } from "./ooxml";
const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export type Run = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
};
export type Source = { text: string; office?: Office };
export function plain(text: string): Source {
  if (!text.trim() || text.length > 100000 || text.includes("\0"))
    throw Error("Texte vide, invalide ou supérieur à 100 000 caractères.");
  return { text: text.replace(/\r\n?/g, "\n") };
}
export async function readSource(
  file: File,
  progress?: (message: string) => void,
): Promise<Source> {
  if (/\.txt$/i.test(file.name)) {
    if (file.size > 5_000_000) throw Error("Le fichier dépasse 5 Mo.");
    return plain(
      new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      ),
    );
  }
  const office = /\.docx$/i.test(file.name)
    ? readDocx
    : /\.xlsx$/i.test(file.name)
      ? readXlsx
      : null;
  if (office) {
    if (file.size > maxOfficeFile) throw Error("Le fichier dépasse 20 Mo.");
    const read = office(new Uint8Array(await file.arrayBuffer()));
    return { text: read.text, office: read };
  }
  if (/\.pdf$/i.test(file.name)) {
    if (file.size > maxOfficeFile) throw Error("Le fichier dépasse 20 Mo.");
    const { readPdf } = await import("./pdfRead");
    const read = await readPdf(
      new Uint8Array(await file.arrayBuffer()),
      progress,
    );
    return { text: read.text, office: read };
  }
  throw Error(
    "Formats pris en charge : PDF, Word (.docx), Excel (.xlsx) et texte (.txt).",
  );
}

// Minimal Word documents, generated in memory for samples and tests.
const escapeText = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function word(paragraphs: Run[][]) {
  const xml = paragraphs
    .map(
      (p) =>
        "<w:p>" +
        p
          .map(
            (r) =>
              "<w:r><w:rPr>" +
              (r.bold ? "<w:b/>" : "") +
              (r.italic ? "<w:i/>" : "") +
              (r.underline ? '<w:u w:val="single"/>' : "") +
              '</w:rPr><w:t xml:space="preserve">' +
              escapeText(r.text) +
              "</w:t></w:r>",
          )
          .join("") +
        "</w:p>",
    )
    .join("");
  const bytes = zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    "word/document.xml": strToU8(
      '<w:document xmlns:w="' +
        ns +
        '"><w:body>' +
        xml +
        "</w:body></w:document>",
    ),
  });
  return new Blob([new Uint8Array(bytes)], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

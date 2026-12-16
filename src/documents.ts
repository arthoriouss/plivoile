import { strToU8, zipSync } from "fflate";
import { readDocx } from "./docx";
import { readXlsx } from "./xlsx";
import { fail, maxOfficeFile, type Office, type Written } from "./ooxml";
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
  return new Blob([new Uint8Array(wordBytes(paragraphs))], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
function wordBytes(paragraphs: Run[][]) {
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
  return zipSync({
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
}

/**
 * The pseudonymised text of a document as a plain Word file, one paragraph
 * per line: the main copy of a scanned PDF, whose page images cannot hold
 * the codes cleanly. It is read back before use.
 */
export function textCopy(text: string, protect: string[]): Written {
  const control = [...text].some((c) => {
    const code = c.charCodeAt(0);
    return (code < 32 && c !== "\t" && c !== "\n") || code >= 0xfffe;
  });
  if (control)
    fail("Caractère de contrôle dans le texte : copie texte impossible.");
  const bytes = wordBytes(
    text.split("\n").map((line) => (line ? [{ text: line }] : [])),
  );
  const back = readDocx(bytes).text;
  if (back !== text)
    fail("Écart entre le texte et la copie Word. Export bloqué.");
  for (const value of protect)
    if (value && back.includes(value))
      fail("Une valeur protégée subsiste dans la copie texte : export bloqué.");
  return {
    blob: new Blob([new Uint8Array(bytes)], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
    text,
    note: "Copie texte : le texte lu dans le PDF, sans les images des pages.",
  };
}

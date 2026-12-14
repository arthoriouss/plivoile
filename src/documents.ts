import { strToU8, unzipSync, zipSync } from "fflate";
import type { Span } from "./engine";

export type Run = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
};
export type Source = { text: string; paragraphs?: Run[][] };
const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const unsupported =
  "Document Word complexe. Utilisez un extrait de texte ou un DOCX de paragraphes simples.";
const bad = () => {
  throw Error(unsupported);
};
export function plain(text: string): Source {
  if (!text.trim() || text.length > 100000 || text.includes("\0"))
    throw Error("Texte vide, invalide ou supérieur à 100 000 caractères.");
  return { text: text.replace(/\r\n?/g, "\n") };
}
export async function readSource(file: File): Promise<Source> {
  if (file.size > 5_000_000) throw Error("Le fichier dépasse 5 Mo.");
  if (/\.txt$/i.test(file.name))
    return plain(
      new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      ),
    );
  if (!/\.docx$/i.test(file.name))
    throw Error("Seuls les fichiers TXT et DOCX simples sont pris en charge.");
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      if (
        /^(word\/(media\/|embeddings\/|header|footer|comments|endnotes|footnotes|vbaProject|activeX\/))/i.test(
          entry.name,
        )
      )
        bad();
      if (entry.name !== "word/document.xml") return false;
      if (entry.originalSize > 4_000_000) bad();
      return true;
    },
  });
  const body = entries["word/document.xml"];
  if (!body) return bad();
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(body);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return bad();
  const tree = new DOMParser().parseFromString(xml, "application/xml");
  const root = tree.getElementsByTagNameNS(ns, "body")[0];
  if (!root || tree.querySelector("parsererror")) return bad();
  const paragraphs: Run[][] = [];
  // Read only plain body paragraphs. Never carry the source ZIP into an export.
  for (const p of root.children) {
    if (p.namespaceURI !== ns) bad();
    if (p.localName === "sectPr") continue;
    if (p.localName !== "p") bad();
    const runs: Run[] = [];
    for (const r of p.children) {
      if (r.namespaceURI !== ns) bad();
      if (
        ["pPr", "proofErr", "bookmarkStart", "bookmarkEnd"].includes(
          r.localName,
        )
      )
        continue;
      if (r.localName !== "r") bad();
      const prop = (key: string) => {
        const el = r.getElementsByTagNameNS(ns, key)[0];
        return (
          !!el &&
          !["false", "0", "none", "off"].includes(
            el.getAttributeNS(ns, "val") ?? "",
          )
        );
      };
      if (prop("vanish") || prop("webHidden")) bad();
      for (const t of r.children) {
        if (t.namespaceURI !== ns) bad();
        if (t.localName === "rPr") continue;
        if (t.localName !== "t") bad();
        runs.push({
          text: t.textContent ?? "",
          bold: prop("b"),
          italic: prop("i"),
          underline: prop("u"),
        });
      }
    }
    paragraphs.push(runs);
  }
  return {
    ...plain(paragraphs.map((p) => p.map((r) => r.text).join("")).join("\n")),
    paragraphs,
  };
}

export function rewrite(paragraphs: Run[][], spans: Span[]): Run[][] {
  let pos = 0,
    i = 0;
  return paragraphs.map((para) => {
    const result = para.map((run) => {
      const begin = pos,
        end = pos + run.text.length;
      let text = "";
      while (pos < end) {
        const s = spans[i];
        if (!s || s.start >= end) {
          text += run.text.slice(pos - begin);
          pos = end;
          break;
        }
        if (pos <= s.start)
          text += run.text.slice(pos - begin, s.start - begin) + s.entry.token;
        pos = Math.min(end, s.end);
        if (pos === s.end) i++;
      }
      return { ...run, text };
    });
    if (spans[i] && spans[i].start <= pos)
      throw Error("Une sélection traverse deux paragraphes.");
    pos++;
    return result;
  });
}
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

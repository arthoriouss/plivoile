// Fictional Word packages, generated in memory: no file from a real client.
import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { verifyCopy } from "./documents";
import { readDocx } from "./docx";
import { decode, stripImage } from "./ooxml";
import { locate, makeEntry, restore, transform } from "./engine";

const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const MCNS =
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const doc = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W} ${MCNS} xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`;
const p = (...runs: string[]) => `<w:p>${runs.join("")}</w:p>`;
const r = (text: string, props = "") =>
  `<w:r>${props ? "<w:rPr>" + props + "</w:rPr>" : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const types = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
const rootRels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;

function pack(files: Record<string, string | Uint8Array>) {
  const all: Record<string, string | Uint8Array> = {
    "[Content_Types].xml": types,
    "_rels/.rels": rootRels,
    ...files,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(all).map(([k, v]) => [
        k,
        typeof v === "string" ? strToU8(v) : v,
      ]),
    ),
  );
}
async function open(blob: Blob) {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()));
}
const text = (files: Record<string, Uint8Array>, name: string) =>
  strFromU8(files[name]);

const person = makeEntry("Camille Bérard", "NOM");
const firm = makeEntry("Ateliers Vauclair", "ORG");
const mail = makeEntry("c.berard@vauclair.example", "EMAIL");

function protect(data: Uint8Array, entries = [person, firm, mail]) {
  const office = readDocx(data);
  const out = office.write(
    (t) => locate(t, entries),
    entries.map((e) => e.value),
  );
  expect(out.text).toBe(transform(office.text, locate(office.text, entries)));
  return { office, out };
}

const rich = pack({
  "word/document.xml": doc(
    p(
      r("Dossier "),
      r("Camille ", "<w:b/>"),
      r("Bérard", "<w:b/>"),
      r(" — mandat", "<w:i/>"),
    ) +
      `<w:tbl><w:tr><w:tc>${p(r("Ateliers Vauclair"))}</w:tc><w:tc>${p(r("12 000 €"))}</w:tc></w:tr></w:tbl>` +
      p(
        r("Contact :"),
        "<w:r><w:tab/></w:r>",
        r("c.berard@vauclair.example"),
        "<w:r><w:br/></w:r>",
        r("ligne suivante"),
      ) +
      p(
        '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK "mailto:c.berard@vauclair.example" </w:instrText></w:r>',
        r("écrire"),
      ) +
      p(
        `<mc:AlternateContent><mc:Choice Requires="wps"><w:r><w:drawing><w:txbxContent>${p(r("Encadré Ateliers Vauclair"))}</w:txbxContent></w:drawing></w:r></mc:Choice><mc:Fallback><w:r><w:pict><w:txbxContent>${p(r("Encadré Ateliers Vauclair"))}</w:txbxContent></w:pict></w:r></mc:Fallback></mc:AlternateContent>`,
      ) +
      p(r("R&amp;D &lt;interne&gt;")) +
      `<w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="Image 1" descr="Signature de Camille Bérard"/></wp:inline></w:drawing></w:r></w:p>`,
  ),
  "word/header1.xml": `<w:hdr ${W}>${p(r("Ateliers Vauclair — confidentiel"))}</w:hdr>`,
  "word/footer1.xml": `<w:ftr ${W}>${p(r("Page 1"))}</w:ftr>`,
  "word/comments.xml": `<w:comments ${W}><w:comment w:id="0" w:author="Camille Bérard" w:initials="CB">${p(r("À valider par Camille Bérard"))}</w:comment></w:comments>`,
  "word/styles.xml": `<w:styles ${W}><w:style w:styleId="Normal"/></w:styles>`,
  "word/_rels/document.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="mailto:c.berard@vauclair.example" TargetMode="External"/></Relationships>`,
  "docProps/core.xml": `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Camille Bérard</dc:creator></cp:coreProperties>`,
  "docProps/app.xml": `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Company>Ateliers Vauclair</Company><Pages>1</Pages></Properties>`,
});

describe("Word modifié en place", () => {
  it("exporte une valeur courte que les chiffres d’un code contiennent", async () => {
    const lot = { value: "14", kind: "NUM", token: "[[NUM_14AB00000000]]" };
    const data = pack({
      "word/document.xml": doc(p(r("Ateliers Vauclair, lot 14, 2014"))),
    });
    const { out } = protect(data, [firm, lot]);
    expect(out.text).toBe(firm.token + ", lot " + lot.token + ", 2014");
  });
  it("lit le corps, les tableaux, en-têtes, pieds de page, commentaires et zones de texte, sans doublon", () => {
    const office = readDocx(rich);
    expect(office.text.split("\n")).toEqual([
      "Dossier Camille Bérard — mandat",
      "Ateliers Vauclair",
      "12 000 €",
      "Contact :\tc.berard@vauclair.example",
      "ligne suivante",
      "écrire",
      "",
      "Encadré Ateliers Vauclair",
      "R&D <interne>",
      "",
      "Ateliers Vauclair — confidentiel",
      "Page 1",
      "À valider par Camille Bérard",
    ]);
  });

  it("remplace les valeurs dans toutes les parties et ne laisse aucun résidu", async () => {
    const { out } = protect(rich);
    const files = await open(out.blob);
    const everything = Object.entries(files)
      .map(([, v]) => strFromU8(v))
      .join("\n");
    for (const e of [person, firm, mail]) {
      expect(everything).not.toContain(e.value);
      expect(decode(everything)).not.toContain(e.value);
    }
    const body = text(files, "word/document.xml");
    // A value split across runs goes into the first run, with its style.
    expect(body).toContain(
      `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${person.token}</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve"></w:t></w:r>`,
    );
    expect(body).toContain("<w:i/>");
    expect(body).toContain('<w:pgSz w:w="11906" w:h="16838"/>');
    expect(body).toContain("<w:tab/>");
    expect(body).toContain("R&amp;D &lt;interne&gt;");
    expect(body).toContain(`HYPERLINK "mailto:${mail.token}"`);
    expect(body).toContain('descr=""');
    expect(text(files, "word/comments.xml")).toContain('w:author="Auteur"');
    expect(text(files, "word/_rels/document.xml.rels")).toContain(
      "mailto:" + mail.token,
    );
    expect(files["docProps/core.xml"]).toBeUndefined();
    expect(text(files, "_rels/.rels")).not.toContain("core.xml");
    expect(text(files, "[Content_Types].xml")).not.toContain("core.xml");
    expect(text(files, "docProps/app.xml")).toContain("<Company></Company>");
    expect(text(files, "word/styles.xml")).toBe(
      `<w:styles ${W}><w:style w:styleId="Normal"/></w:styles>`,
    );
  });

  it("restitue exactement le document d’origine après un aller-retour", async () => {
    const entries = [person, firm, mail];
    const { out } = protect(rich);
    const sent = new Uint8Array(await out.blob.arrayBuffer());
    const back = readDocx(sent);
    const restored = back.write((t) => restore(t, entries, false), []);
    expect(restored.text).toBe(readDocx(rich).text);
    const files = await open(restored.blob);
    const original = unzipSync(rich);
    expect(text(files, "word/header1.xml")).toBe(
      strFromU8(original["word/header1.xml"]),
    );
    expect(text(files, "word/document.xml")).toContain(
      '<w:t xml:space="preserve">Camille Bérard</w:t>',
    );
  });

  it("checks a split header after editing and refuses a foreign vault or a residual", async () => {
    const data = pack({
      "word/document.xml": doc(p(r("Sans identité"))),
      "word/header1.xml": `<w:hdr ${W}>${p(r("Camille "), r("Bérard"))}</w:hdr>`,
    });
    const office = readDocx(data);
    const stale = office.write(() => [], []);
    await expect(
      verifyCopy(stale.blob, "docx", stale.text, [person]),
    ).rejects.toThrow(/subsiste/);
    const out = office.write((t) => locate(t, [person]), [person.value]);
    const files = await open(out.blob);
    expect(text(files, "word/header1.xml").includes(person.token)).toBe(true);
    files["word/document.xml"] = strToU8(doc(p(r("Révision terminée"))));
    const edited = readDocx(zipSync(files));
    expect(() => edited.write((t) => restore(t, [firm], false), [])).toThrow();
    const restored = edited.write((t) => restore(t, [person], false), []);
    const check = readDocx(new Uint8Array(await restored.blob.arrayBuffer()));
    expect(
      check.text.includes(person.value) &&
        check.text.includes("Révision terminée"),
    ).toBe(true);
  });

  it("refuse un marqueur abîmé lors de la restitution", () => {
    const data = pack({
      "word/document.xml": doc(p(r("Voir [[NOM_ZZZZZZ]] demain"))),
    });
    const office = readDocx(data);
    expect(() =>
      office.write((t) => restore(t, [person], false), []),
    ).toThrow();
  });

  it("bloque une valeur coupée par une tabulation", () => {
    const tab = makeEntry("Camille\tBérard");
    const data = pack({
      "word/document.xml": doc(
        p(r("Camille"), "<w:r><w:tab/></w:r>", r("Bérard")),
      ),
    });
    expect(() => protect(data, [tab])).toThrow(/tabulation/);
  });

  it.each(["Ateliers Vauclair", "ATELIERS\u00a0VAUCLAIR"])(
    "bloque un résidu hors du texte Word %#",
    (variant) => {
      const data = pack({
        "word/document.xml": doc(p(r("Ateliers Vauclair"))),
        "word/settings.xml": `<w:settings ${W}><w:docVar w:name="client" w:val="${variant}"/></w:settings>`,
      });
      expect(() => protect(data, [firm])).toThrow(/subsiste/);
    },
  );

  it.each([
    [
      "modifications suivies",
      doc(`<w:ins w:id="1" w:author="X">${r("ajout")}</w:ins>`),
      {},
      /modifications suivies/,
    ],
    [
      "macros",
      doc(p(r("a"))),
      { "word/vbaProject.bin": new Uint8Array([1]) },
      /macros/,
    ],
    [
      "objet incorporé",
      doc(p(r("a"))),
      { "word/embeddings/oleObject1.bin": new Uint8Array([1]) },
      /objet incorporé/,
    ],
    ["document vide", doc(p(r(" "))), {}, /aucun texte/],
    ["XML tronqué", doc(p(r("a"))).replace("</w:body>", ""), {}, /illisible/],
    ["DTD", '<!DOCTYPE x [<!ENTITY a "b">]>' + doc(p(r("a"))), {}, /illisible/],
  ])("refuse : %s", (_, body, extra, message) => {
    expect(() =>
      readDocx(pack({ "word/document.xml": body as string, ...extra })),
    ).toThrow(message as RegExp);
  });

  it("refuse un fichier qui n’est pas une archive Word", () => {
    expect(() => readDocx(strToU8("pas un zip"))).toThrow(/illisible/);
    expect(() => readDocx(pack({ "word/other.xml": "<a/>" }))).toThrow(
      /illisible/,
    );
  });

  it("compte les images et retire leurs métadonnées", async () => {
    const png = new Uint8Array([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]),
      ...chunk("tEXt", [...strToU8("Author\0Camille Bérard")]),
      ...chunk("IEND", []),
    ]);
    const jpeg = new Uint8Array([
      0xff,
      0xd8,
      0xff,
      0xe0,
      0,
      4,
      1,
      2,
      0xff,
      0xe1,
      0,
      8,
      ...strToU8("Exif\0\0"),
      0xff,
      0xfe,
      0,
      5,
      ...strToU8("CB!"),
      0xff,
      0xda,
      0,
      2,
      9,
      9,
      0xff,
      0xd9,
    ]);
    const data = pack({
      "word/document.xml": doc(p(r("Ateliers Vauclair"))),
      "word/media/image1.png": png,
      "word/media/image2.jpeg": jpeg,
    });
    const { office, out } = protect(data, [firm]);
    expect(office.images).toBe(2);
    const files = await open(out.blob);
    expect(strFromU8(files["word/media/image1.png"])).not.toContain("Author");
    expect(files["word/media/image1.png"].length).toBe(8 + 25 + 12);
    expect([...files["word/media/image2.jpeg"]]).toEqual([
      0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xda, 0, 2, 9, 9, 0xff, 0xd9,
    ]);
    expect(() => stripImage("x.png", strToU8("faux"))).toThrow(/image/);
  });
  // The structures Word writes for a long note: sections with their own
  // headers, footnotes and endnotes, content controls, hyperlinks, simple
  // fields, numbered lists and the glossary of a content control.
  const notes = (kind: "footnote" | "endnote", text: string) =>
    `<w:${kind}s ${W}><w:${kind} w:type="separator" w:id="-1">${p("<w:r><w:separator/></w:r>")}</w:${kind}><w:${kind} w:id="1">${p(`<w:r><w:${kind}Ref/></w:r>`, r(text))}</w:${kind}></w:${kind}s>`;
  const long = pack({
    "word/document.xml": doc(
      p(
        r("Mission menée pour Ateliers Vauclair"),
        '<w:r><w:footnoteReference w:id="1"/></w:r>',
      ) +
        `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${r("Point soulevé par Camille Bérard")}<w:r><w:endnoteReference w:id="1"/></w:r></w:p>` +
        `<w:sdt><w:sdtPr><w:alias w:val="Signataire"/><w:text/></w:sdtPr><w:sdtContent>${p(r("Camille "), r("Bérard", "<w:i/>"))}</w:sdtContent></w:sdt>` +
        p(
          '<w:hyperlink r:id="rId9" w:history="1">',
          r("c.berard@vauclair.example", '<w:rStyle w:val="Lien"/>'),
          "</w:hyperlink>",
        ) +
        p(
          `<w:fldSimple w:instr=" AUTHOR \\* MERGEFORMAT ">${r("Camille Bérard")}</w:fldSimple>`,
        ) +
        `<w:p><w:pPr><w:sectPr><w:headerReference w:type="first" r:id="rId2"/><w:titlePg/></w:sectPr></w:pPr>${r("Fin de la première section")}</w:p>` +
        p(r("Annexe paysage")),
    ).replace(
      "<w:document ",
      '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ',
    ),
    "word/header1.xml": `<w:hdr ${W}>${p(r("Ateliers Vauclair – confidentiel"))}</w:hdr>`,
    "word/header2.xml": `<w:hdr ${W}>${p(r("Note de Camille Bérard"))}</w:hdr>`,
    "word/footnotes.xml": notes("footnote", "Selon Camille Bérard, gérante."),
    "word/endnotes.xml": notes("endnote", "Chiffres d’Ateliers Vauclair."),
    "word/numbering.xml": `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    "word/glossary/document.xml": `<w:glossaryDocument ${W}><w:docParts><w:docPart>${p(r("Ateliers Vauclair"))}</w:docPart></w:docParts></w:glossaryDocument>`,
    "word/_rels/document.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="mailto:c.berard@vauclair.example" TargetMode="External"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/></Relationships>`,
  });

  it("traite un document long : sections, notes, contrôles de contenu, liens et champs", async () => {
    const office = readDocx(long);
    expect(office.text.split("\n")).toEqual([
      "Mission menée pour Ateliers Vauclair",
      "Point soulevé par Camille Bérard",
      "Camille Bérard",
      "c.berard@vauclair.example",
      "Camille Bérard",
      "Fin de la première section",
      "Annexe paysage",
      "Ateliers Vauclair – confidentiel",
      "Note de Camille Bérard",
      "",
      "Selon Camille Bérard, gérante.",
      "",
      "Chiffres d’Ateliers Vauclair.",
    ]);
    const entries = [person, firm, mail];
    const { out } = protect(long);
    const files = await open(out.blob);
    for (const [name, bytes] of Object.entries(files))
      for (const e of entries)
        expect(strFromU8(bytes), name).not.toContain(e.value);
    const body = text(files, "word/document.xml");
    expect(body).toContain('w:instr=" AUTHOR \\* MERGEFORMAT "');
    expect(body).toContain('<w:hyperlink r:id="rId9" w:history="1">');
    expect(body).toContain('<w:numId w:val="1"/>');
    expect(body).toContain('<w:headerReference w:type="first" r:id="rId2"/>');
    expect(text(files, "word/glossary/document.xml")).toContain(firm.token);
    expect(text(files, "word/footnotes.xml")).toContain(
      '<w:footnote w:type="separator" w:id="-1">',
    );

    const back = readDocx(new Uint8Array(await out.blob.arrayBuffer()));
    const restored = back.write((t) => restore(t, entries, false), []);
    expect(restored.text).toBe(office.text);
    const again = await open(restored.blob);
    const original = unzipSync(long);
    for (const name of [
      "word/header1.xml",
      "word/header2.xml",
      "word/footnotes.xml",
      "word/endnotes.xml",
      "word/glossary/document.xml",
      "word/_rels/document.xml.rels",
    ])
      expect(text(again, name), name).toBe(strFromU8(original[name]));
  });
});

function chunk(type: string, data: number[]) {
  const n = data.length;
  return [
    n >>> 24,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
    ...strToU8(type),
    ...data,
    0,
    0,
    0,
    0,
  ];
}

describe("copie texte d’un PDF", () => {
  it("garde chaque ligne, les lignes vides et se restitue", async () => {
    const { textCopy } = await import("./documents");
    const e = makeEntry("Jean Martin");
    const text = "Lettre\n\n\tMandataire : " + e.token + " & <associés>\nFin ";
    const copy = textCopy(text, ["Jean Martin"]);
    const bytes = new Uint8Array(await copy.blob.arrayBuffer());
    const read = readDocx(bytes);
    expect(read.text).toBe(text);
    const back = read.write((part) => restore(part, [e], false), []);
    expect(back.text).toBe(text.replace(e.token, "Jean Martin"));
  });
  it("refuse une valeur protégée restante ou un caractère de contrôle", async () => {
    const { textCopy } = await import("./documents");
    expect(() => textCopy("M. Jean Martin", ["Jean Martin"])).toThrow(
      /subsiste/,
    );
    expect(() => textCopy("A\u0001B", [])).toThrow(/contrôle/);
  });
});

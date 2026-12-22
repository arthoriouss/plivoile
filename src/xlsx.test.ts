// Fictional Excel workbooks, generated in memory: no file from a real client.
import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { verifyCopy } from "./documents";
import { readXlsx } from "./xlsx";
import { locate, makeEntry, restore, transform } from "./engine";

const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const R =
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const rels = (...items: [string, string, string][]) =>
  head +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  items
    .map(
      ([id, type, target]) =>
        `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`,
    )
    .join("") +
  "</Relationships>";
const types =
  head +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
const book = (sheets: string, extra = "") =>
  head + `<workbook ${S} ${R}><sheets>${sheets}</sheets>${extra}</workbook>`;
const sheet = (rows: string, extra = "") =>
  head +
  `<worksheet ${S} ${R}><sheetData>${rows}</sheetData>${extra}</worksheet>`;
const strings = (...items: string[]) =>
  head +
  `<sst ${S} count="${items.length}" uniqueCount="${items.length}">${items.map((i) => "<si>" + i + "</si>").join("")}</sst>`;
const t = (text: string) => `<t xml:space="preserve">${text}</t>`;
const run = (text: string, bold = false) =>
  `<r>${bold ? "<rPr><b/></rPr>" : ""}${t(text)}</r>`;

function pack(files: Record<string, string | Uint8Array>) {
  const sheetRels: [string, string, string][] = [
    ["rId1", "worksheet", "worksheets/sheet1.xml"],
    ["rId9", "sharedStrings", "sharedStrings.xml"],
  ];
  if (files["xl/worksheets/sheet2.xml"])
    sheetRels.push(["rId2", "worksheet", "worksheets/sheet2.xml"]);
  const all: Record<string, string | Uint8Array> = {
    "[Content_Types].xml": types,
    "_rels/.rels": rels(
      ["rId1", "officeDocument", "xl/workbook.xml"],
      ["rId2", "metadata/core-properties", "../docProps/core.xml"],
    ),
    "docProps/core.xml":
      head +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Camille Bérard</dc:creator></cp:coreProperties>',
    "xl/_rels/workbook.xml.rels": rels(...sheetRels),
    "xl/workbook.xml": book('<sheet name="Synthèse" sheetId="1" r:id="rId1"/>'),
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

const person = makeEntry("Camille Bérard", "NOM");
const firm = makeEntry("Ateliers Vauclair", "ORG");
const siren = makeEntry("512345678", "SIREN");
const all = [person, firm, siren];

function protect(data: Uint8Array, entries = all) {
  const office = readXlsx(data);
  const out = office.write(
    (text) => locate(text, entries),
    entries.map((e) => e.value),
  );
  expect(out.text).toBe(transform(office.text, locate(office.text, entries)));
  return { office, out };
}

const rich = pack({
  "xl/sharedStrings.xml": strings(
    t("Client"),
    run("Camille ", true) + run("Bérard"),
    t("Ateliers Vauclair") +
      '<rPh sb="0" eb="1">' +
      t("Camille Bérard") +
      "</rPh>",
  ),
  "xl/worksheets/sheet1.xml": sheet(
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="3"><v>512345678</v></c><c r="C2"><v>1200.5</v></c></row>' +
      '<row r="3"><c r="A3" t="inlineStr"><is>' +
      t("Contact : Camille Bérard") +
      '</is></c><c r="B3" t="str"><f>CONCATENATE("Ateliers Vauclair"," SAS")</f><v>Ateliers Vauclair SAS</v></c></row>',
    '<hyperlinks><hyperlink ref="A3" r:id="rId5" display="Contact : Camille Bérard" tooltip="Écrire à Camille Bérard"/></hyperlinks>' +
      "<headerFooter><oddHeader>&amp;LAteliers Vauclair</oddHeader></headerFooter>",
  ),
  "xl/comments1.xml":
    head +
    `<comments ${S}><authors><author>Camille Bérard</author></authors><commentList><comment ref="A1" authorId="0"><text>${run("Voir Ateliers Vauclair")}</text></comment></commentList></comments>`,
  "xl/persons/person.xml":
    head +
    `<personList ${S}><person displayName="Camille Bérard" id="{0D7E2C1A-0000-4000-8000-000000000001}" userId="c.berard@vauclair.example" providerId="AD"/></personList>`,
  "xl/tables/table1.xml":
    head +
    `<table ${S} id="1" name="Ventes" displayName="Ventes" ref="A1:B2"><tableColumns count="2"><tableColumn id="1" name="Client"/><tableColumn id="2" name="Camille Bérard"/></tableColumns></table>`,
});

describe("Excel modifié en place", () => {
  it("lit les feuilles ligne par ligne puis les commentaires", () => {
    expect(readXlsx(rich).text.split("\n")).toEqual([
      "Client\tCamille Bérard",
      "Ateliers Vauclair\t512345678\t1200.5",
      "Contact : Camille Bérard\tAteliers Vauclair SAS",
      "Voir Ateliers Vauclair",
    ]);
  });

  it("remplace les valeurs partout et ne laisse aucun résidu", async () => {
    const { out } = protect(rich);
    const files = await open(out.blob);
    expect(files["docProps/core.xml"]).toBeUndefined();
    const sheet1 = strFromU8(files["xl/worksheets/sheet1.xml"]);
    // The number holding a protected value becomes a text cell; formatting
    // and other numbers stay.
    expect(sheet1).toContain(
      `<c r="B2" s="3" t="inlineStr"><is><t xml:space="preserve">${siren.token}</t></is></c>`,
    );
    expect(sheet1).toContain('<c r="C2"><v>1200.5</v></c>');
    expect(sheet1).toContain(`CONCATENATE("${firm.token}"," SAS")`);
    expect(sheet1).toContain(`&amp;L${firm.token}`);
    const shared = strFromU8(files["xl/sharedStrings.xml"]);
    expect(shared).toContain(
      `<rPr><b/></rPr><t xml:space="preserve">${person.token}</t>`,
    );
    expect(strFromU8(files["xl/comments1.xml"])).toContain(
      "<author>Auteur</author>",
    );
    const table = strFromU8(files["xl/tables/table1.xml"]);
    expect(table).toContain(`name="${person.token}"`);
    // The table's name is used by formulas: it stays.
    expect(table).toContain('displayName="Ventes"');
    expect(sheet1).toContain(
      `display="Contact : ${person.token}" tooltip="Écrire à ${person.token}"`,
    );
    expect(strFromU8(files["xl/persons/person.xml"])).toContain(
      '<person displayName="Auteur" id="{0D7E2C1A-0000-4000-8000-000000000001}" userId="" providerId=""/>',
    );
    for (const [name, bytes] of Object.entries(files)) {
      const content = strFromU8(bytes);
      for (const e of all) expect(content, name).not.toContain(e.value);
    }
  });

  it("restitue les textes du classeur après un aller-retour", async () => {
    const { out } = protect(rich);
    const copy = readXlsx(new Uint8Array(await out.blob.arrayBuffer()));
    const back = copy.write((text) => restore(text, all, false), []);
    const original = readXlsx(rich).text;
    expect(back.text).toBe(original);
    const files = await open(back.blob);
    const sheet1 = strFromU8(files["xl/worksheets/sheet1.xml"]);
    expect(sheet1).toContain('CONCATENATE("Ateliers Vauclair"," SAS")');
    expect(sheet1).toContain(
      'display="Contact : Camille Bérard" tooltip="Écrire à Camille Bérard"',
    );
  });

  it("refuse un marqueur abîmé lors de la restitution", () => {
    const damaged = pack({
      "xl/sharedStrings.xml": strings(t("Voir [[NOM_" + "0".repeat(11) + "]]")),
      "xl/worksheets/sheet1.xml": sheet(
        '<row r="1"><c r="A1" t="s"><v>0</v></c></row>',
      ),
    });
    expect(() =>
      readXlsx(damaged).write((text) => restore(text, all, false), []),
    ).toThrow();
  });

  it("bloque une valeur protégée hors des guillemets d’une formule", () => {
    const data = pack({
      "xl/sharedStrings.xml": strings(t("Ateliers Vauclair")),
      "xl/worksheets/sheet1.xml": sheet(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><f>Ateliers_Vauclair+1</f><v>2</v></c></row>',
      ),
    });
    expect(() =>
      protect(data, [makeEntry("Ateliers_Vauclair", "ORG"), firm]),
    ).toThrow(/formule/);
  });

  it("bloque un nombre protégé issu d’une formule", () => {
    const data = pack({
      "xl/sharedStrings.xml": strings(t("Total")),
      "xl/worksheets/sheet1.xml": sheet(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><f>512345000+678</f><v>512345678</v></c></row>',
      ),
    });
    expect(() => protect(data)).toThrow(/formule numérique/);
  });

  it("bloque une feuille dont le nom est protégé", () => {
    const data = pack({
      "xl/workbook.xml": book(
        '<sheet name="Camille Bérard" sheetId="1" r:id="rId1"/>',
      ),
      "xl/sharedStrings.xml": strings(t("Camille Bérard")),
      "xl/worksheets/sheet1.xml": sheet(
        '<row r="1"><c r="A1" t="s"><v>0</v></c></row>',
      ),
    });
    expect(() => protect(data)).toThrow(/nom/);
  });

  it.each(["Camille Bérard", "CAMILLE BERARD"])(
    "bloque un résidu hors du texte Excel %#",
    (variant) => {
      const data = pack({
        "xl/sharedStrings.xml": strings(t("Camille Bérard")),
        "xl/worksheets/sheet1.xml": sheet(
          '<row r="1"><c r="A1" t="s"><v>0</v></c></row>',
        ),
        "xl/styles.xml":
          head +
          `<styleSheet ${S}><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;${variant}&quot;"/></numFmts></styleSheet>`,
      });
      expect(() => protect(data)).toThrow(/subsiste/);
    },
  );

  it("inclut les feuilles masquées et le signale", () => {
    const data = pack({
      "xl/workbook.xml": book(
        '<sheet name="A" sheetId="1" r:id="rId1"/><sheet name="B" sheetId="2" state="hidden" r:id="rId2"/>',
      ),
      "xl/sharedStrings.xml": strings(t("Visible"), t("Camille Bérard")),
      "xl/worksheets/sheet1.xml": sheet(
        '<row r="1"><c r="A1" t="s"><v>0</v></c></row>',
      ),
      "xl/worksheets/sheet2.xml": sheet(
        '<row r="1"><c r="A1" t="s"><v>1</v></c></row>',
      ),
    });
    const office = readXlsx(data);
    expect(office.text).toBe("Visible\n\nCamille Bérard");
    expect(office.notes).toEqual([
      "Une feuille masquée est incluse dans la vérification.",
    ]);
  });

  const one = {
    "xl/sharedStrings.xml": strings(t("Ateliers Vauclair")),
    "xl/worksheets/sheet1.xml": sheet(
      '<row r="1"><c r="A1" t="s"><v>0</v></c></row>',
    ),
  };
  it.each([
    ["macros", { ...one, "xl/vbaProject.bin": "x" }, /macros/],
    ["objet incorporé", { ...one, "xl/embeddings/a.docx": "x" }, /incorporé/],
    [
      "historique partagé",
      { ...one, "xl/revisions/revisionHeaders.xml": head + "<headers/>" },
      /partage/,
    ],
    [
      "signature",
      { ...one, "_xmlsignatures/sig1.xml": head + "<s/>" },
      /signé/,
    ],
    [
      "classeur vide",
      { ...one, "xl/sharedStrings.xml": strings(t(" ")) },
      /aucun texte/,
    ],
    [
      "XML tronqué",
      { ...one, "xl/worksheets/sheet1.xml": sheet("<row><c><v>1</v></row>") },
      /illisible/,
    ],
    [
      "DTD",
      {
        ...one,
        "xl/worksheets/sheet1.xml":
          '<!DOCTYPE x [<!ENTITY a "b">]>' + sheet(""),
      },
      /illisible/,
    ],
    [
      "index de texte partagé invalide",
      {
        ...one,
        "xl/worksheets/sheet1.xml": sheet(
          '<row r="1"><c r="A1" t="s"><v>7</v></c></row>',
        ),
      },
      /illisible/,
    ],
  ])("refuse : %s", (_name, files, message) => {
    expect(() => protect(pack(files))).toThrow(message);
  });

  it("refuse un fichier qui n’est pas un classeur", () => {
    expect(() => readXlsx(strToU8("bonjour"))).toThrow(/illisible/);
  });
});

it("checks serialized shared strings and refuses an unrelated vault", async () => {
  const { office, out } = protect(rich);
  const checked = await verifyCopy(out.blob, "xlsx", out.text, all);
  expect(() => restore(checked.text, [makeEntry("Autre", "PER")])).toThrow();
  const saved = readXlsx(new Uint8Array(await out.blob.arrayBuffer()));
  const back = saved.write((text) => restore(text, all, false), []);
  expect(back.text === office.text).toBe(true);
});

it("checks a hidden shared string after a visible edit and refuses an unrelated vault", async () => {
  const source = pack({
    "xl/workbook.xml": book(
      '<sheet name="Vue" sheetId="1" r:id="rId1"/><sheet name="Annexe" sheetId="2" state="hidden" r:id="rId2"/>',
    ),
    "xl/sharedStrings.xml": strings(run("Camille ") + run("Bérard", true)),
    "xl/worksheets/sheet1.xml": sheet(
      '<row r="1"><c r="A1"><v>27</v></c></row>',
    ),
    "xl/worksheets/sheet2.xml": sheet(
      '<row r="1"><c r="A1" t="s"><v>0</v></c></row>',
    ),
  });
  const office = readXlsx(source);
  const stale = office.write(() => [], []);
  await expect(
    verifyCopy(stale.blob, "xlsx", stale.text, [person]),
  ).rejects.toThrow(/subsiste/);
  const out = office.write((t) => locate(t, [person]), [person.value]);
  const checked = await verifyCopy(out.blob, "xlsx", out.text, [person]);
  expect(
    checked.text.includes(person.token) &&
      !checked.hidden?.includes(person.value),
  ).toBe(true);
  const parts = unzipSync(new Uint8Array(await out.blob.arrayBuffer()));
  parts["xl/worksheets/sheet1.xml"] = strToU8(
    sheet('<row r="1"><c r="A1"><v>28</v></c></row>'),
  );
  const edited = readXlsx(zipSync(parts));
  expect(() => edited.write((t) => restore(t, [firm], false), [])).toThrow();
  const restored = edited.write((t) => restore(t, [person], false), []);
  const bytes = new Uint8Array(await restored.blob.arrayBuffer());
  expect(readXlsx(bytes).text.includes(person.value)).toBe(true);
  const files = unzipSync(bytes);
  expect(strFromU8(files["xl/workbook.xml"]).includes('state="hidden"')).toBe(
    true,
  );
  expect(
    strFromU8(files["xl/worksheets/sheet1.xml"]).includes("<v>28</v>"),
  ).toBe(true);
});

// Fictional people and documents, written for these tests: no real client.
import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  family,
  labels,
  locate,
  makeEntry,
  relatedEntry,
  restore,
  transform,
  type Entry,
} from "./engine";
import {
  formEntry,
  nameForms,
  nameParts,
  personLike,
  reuseEntries,
  type NameForm,
} from "./nameForms";
import { leftovers } from "./residuals";
import { textCopy, verifyCopy, word } from "./documents";
import { readDocx } from "./docx";
import { readXlsx } from "./xlsx";
import { remap, type Piece } from "./pdf";
import { seal, unlock } from "./vault";

const gaston = makeEntry("Gaston Pellerin", "PER");
describe("reuseEntries", () => {
  it("keeps the code of a value the project already holds", () => {
    const again = makeEntry(gaston.value, "PER");
    const brume = makeEntry("Brume SAS", "ORG");
    expect(reuseEntries([gaston], [again, brume, brume])).toEqual([
      gaston,
      brume,
    ]);
  });
  it("never gives one code to two values", () => {
    const clash = { ...gaston, value: "Alba Kerbrat" };
    const [entry] = reuseEntries([gaston], [clash]);
    expect(entry.value).toBe("Alba Kerbrat");
    expect(entry.token).not.toBe(gaston.token);
  });
});
const spansOf = (text: string, entries: Entry[]) =>
  locate(
    text,
    entries.filter((e) => text.includes(e.value)),
  ).map(({ start, end }) => ({ start, end }));
const formsIn = (text: string, entries: Entry[]) =>
  nameForms(text, entries, spansOf(text, entries));
const byValue = (forms: NameForm[]) =>
  Object.fromEntries(forms.map((f) => [f.value, f]));
// Protect every ticked form, as the review list does.
function protectTicked(text: string, entries: Entry[]) {
  const added: Entry[] = [];
  for (const f of formsIn(text, entries))
    if (f.ticked) added.push(formEntry(f, [...entries, ...added]));
  return [...entries, ...added];
}

describe("nameParts", () => {
  it.each([
    ["Gaston Pellerin", ["Gaston"], ["Pellerin"], []],
    ["M. Gaston Pellerin", ["Gaston"], ["Pellerin"], []],
    ["PELLERIN Gaston", ["Gaston"], ["PELLERIN"], []],
    [
      "Jean-Baptiste de La Tour",
      ["Jean-Baptiste"],
      ["de", "La", "Tour"],
      ["La", "Tour"],
    ],
    ["Anne Le Goff", ["Anne"], ["Le", "Goff"], []],
    ["Odile d'Arvieux", ["Odile"], ["d'Arvieux"], []],
    ["Marie-Claire Pellerin-Roche", ["Marie-Claire"], ["Pellerin-Roche"], []],
  ])("lit %s", (value, given, surname, bare) => {
    expect(nameParts(value)).toEqual({ given, surname, bare });
  });
  it.each(["Pellerin", "Orme SAS", "le dossier client", "M. Pellerin"])(
    "ne lit pas %s comme une personne",
    (value) => expect(nameParts(value)).toBeUndefined(),
  );
});

describe("autres formes d’une personne protégée", () => {
  it("retrouve nom seul, majuscules, ordre inversé, initiale et adresses", () => {
    const text =
      "Rapport de Gaston Pellerin. M. Pellerin a signé ; Monsieur PELLERIN confirme. " +
      "PELLERIN Gaston, Pellerin, Gaston et G. Pellerin. " +
      "Écrire à gaston.pellerin@cabinet-fictif.example ou g.pellerin@cabinet-fictif.example.";
    const forms = byValue(formsIn(text, [gaston]));
    expect(Object.keys(forms)).toEqual([
      "Pellerin",
      "PELLERIN",
      "PELLERIN Gaston",
      "Pellerin, Gaston",
      "G. Pellerin",
      "gaston.pellerin@cabinet-fictif.example",
      "g.pellerin@cabinet-fictif.example",
    ]);
    expect(forms["Pellerin"]).toMatchObject({ kind: "NOM", ticked: true });
    expect(forms["PELLERIN Gaston"]).toMatchObject({
      kind: "PER",
      ticked: true,
    });
    expect(forms["G. Pellerin"]).toMatchObject({ kind: "PER", ticked: true });
    expect(forms["g.pellerin@cabinet-fictif.example"]).toMatchObject({
      kind: "EMAIL",
      ticked: true,
    });
    for (const f of Object.values(forms)) expect(f.persons).toEqual([gaston]);
  });

  it("ignore le nom dans un mot plus long, une adresse ou un code", () => {
    const text =
      "Gaston Pellerin. Le pèlerinage, les Pellerinards, Pellerins, pellerin-x, " +
      "Saint-Pellerin, Pellerin2 et www.pellerin.example ne sont pas la personne.";
    expect(formsIn(text, [gaston])).toEqual([]);
  });

  it("n’offre pas le nom en minuscules, qui est un mot", () => {
    const sophie = makeEntry("Sophie Lebrun", "PER");
    expect(
      formsIn("Sophie Lebrun. Une lebrun et du lebrun.", [sophie]),
    ).toEqual([]);
  });

  it("retrouve un nom sans tenir compte des accents", () => {
    const helene = makeEntry("Hélène Bérard", "PER");
    const forms = byValue(
      formsIn("Hélène Bérard. Mme BERARD et Mme Berard signent.", [helene]),
    );
    expect(Object.keys(forms)).toEqual(["BERARD", "Berard"]);
  });

  it("décoche un nom de famille qui est aussi un mot ou un prénom courant", () => {
    for (const [name, surname] of [
      ["Jean Martin", "Martin"],
      ["Lucie Petit", "Petit"],
      ["Paul Blanc", "Blanc"],
    ]) {
      const person = makeEntry(name, "PER");
      const forms = byValue(
        formsIn(name + ". Plus tard, " + surname + " répond.", [person]),
      );
      expect(forms[surname], name).toMatchObject({
        kind: "NOM",
        ticked: false,
        flag: "common",
      });
    }
  });

  it("coche le nom courant précédé d’une civilité, avec elle", () => {
    const jean = makeEntry("Jean Martin", "PER");
    const forms = byValue(
      formsIn("Jean Martin. M. Martin signe. Martin répond.", [jean]),
    );
    expect(forms["M. Martin"]).toMatchObject({ kind: "NOM", ticked: true });
    expect(forms["Martin"]).toMatchObject({ ticked: false, flag: "common" });
  });

  it("décoche un nom que deux personnes protégées partagent, sans le lier", () => {
    const paul = makeEntry("Paul Garnier", "PER");
    const claire = makeEntry("Claire Garnier", "PER");
    const text = "Paul Garnier et Claire Garnier. Garnier signe. GARNIER Paul.";
    const forms = byValue(formsIn(text, [paul, claire]));
    expect(forms["Garnier"]).toMatchObject({ ticked: false, flag: "shared" });
    expect(forms["Garnier"].persons).toEqual([paul, claire]);
    // The full reversed form is only Paul's.
    expect(forms["GARNIER Paul"]).toMatchObject({ ticked: true });
    expect(forms["GARNIER Paul"].persons).toEqual([paul]);
    // A shared form gets a code of its own, outside both families.
    const entry = formEntry(forms["Garnier"], [paul, claire]);
    expect(family(entry.token)).not.toBe(family(paul.token));
    expect(family(entry.token)).not.toBe(family(claire.token));
  });

  it("décoche le nom de l’un qui est le prénom de l’autre", () => {
    const robert = makeEntry("Robert Vasseur", "PER");
    const anne = makeEntry("Anne Rolland", "PER");
    const other = makeEntry("Rolland Vasseur", "PER");
    const forms = byValue(
      formsIn("Robert Vasseur, Anne Rolland, Rolland Vasseur. Rolland.", [
        robert,
        anne,
        other,
      ]),
    );
    expect(forms["Rolland"]).toMatchObject({ ticked: false, flag: "shared" });
  });

  it("gère particules, noms composés et prénoms composés", () => {
    const jb = makeEntry("Jean-Baptiste de La Tour", "PER");
    const anne = makeEntry("Anne Le Goff", "PER");
    const marie = makeEntry("Marie-Claire Pellerin-Roche", "PER");
    const text =
      "Jean-Baptiste de La Tour, Anne Le Goff et Marie-Claire Pellerin-Roche. " +
      "J.-B. de La Tour, M. de La Tour et Mme Le Goff. LE GOFF Anne. " +
      "Mme Pellerin-Roche et M.-C. Pellerin-Roche. Roche n’est pas Pellerin-Roche.";
    const forms = byValue(formsIn(text, [jb, anne, marie]));
    expect(forms["J.-B. de La Tour"]).toMatchObject({ ticked: true });
    // "Tour" is also a word: the surname is taken with its title.
    expect(forms["M. de La Tour"]).toMatchObject({ kind: "NOM", ticked: true });
    expect(forms["Le Goff"]).toMatchObject({ kind: "NOM", ticked: true });
    expect(forms["LE GOFF Anne"]).toMatchObject({ kind: "PER", ticked: true });
    expect(forms["Pellerin-Roche"]).toMatchObject({ ticked: true });
    expect(forms["M.-C. Pellerin-Roche"]).toMatchObject({ ticked: true });
    // Part of a compound surname is not the person.
    expect(forms["Roche"]).toBeUndefined();
    expect(forms["Pellerin"]).toBeUndefined();
  });

  it("propose un prénom rare sans le cocher, jamais un prénom courant", () => {
    const text = "Gaston Pellerin et Jean Fabre. Gaston et Jean arrivent.";
    const jean = makeEntry("Jean Fabre", "PER");
    const forms = byValue(formsIn(text, [gaston, jean]));
    expect(forms["Gaston"]).toMatchObject({
      kind: "PRENOM",
      ticked: false,
      flag: "given",
    });
    expect(forms["Jean"]).toBeUndefined();
  });

  it("laisse de côté ce que la protection couvre déjà", () => {
    const surname = makeEntry("Pellerin", "NOM");
    const text = "Gaston Pellerin. M. Pellerin. PELLERIN Gaston.";
    const forms = byValue(formsIn(text, [gaston, surname]));
    expect(forms["Pellerin"]).toBeUndefined();
    expect(forms["PELLERIN Gaston"]).toBeDefined();
    // The surname inside a protected reversed form is not offered alone.
    const reversed = makeEntry("PELLERIN Gaston", "PER");
    expect(
      formsIn("Gaston Pellerin. PELLERIN Gaston.", [gaston, reversed]),
    ).toEqual([]);
  });

  it("ne propose rien pour une personne en un seul mot", () => {
    const single = makeEntry("Pellerin", "PER");
    expect(formsIn("Pellerin. M. Pellerin.", [single])).toEqual([]);
  });

  it("reconnaît une sélection manuelle qui est une personne", () => {
    expect(personLike("Rapport de Gaston Pellerin.", "Gaston Pellerin")).toBe(
      false,
    );
    expect(personLike("M. Gaston Pellerin signe.", "Gaston Pellerin")).toBe(
      true,
    );
    expect(personLike("Pour Marie Vautrin.", "Marie Vautrin")).toBe(true);
    expect(personLike("Pour Orme Conseil.", "Orme Conseil")).toBe(false);
    expect(
      personLike(
        "Note de Gaston Pellerin. Visa : PELLERIN Gaston.",
        "Gaston Pellerin",
      ),
    ).toBe(true);
  });
});

describe("codes liés à la personne", () => {
  it("donne aux autres formes la famille de la personne et leur propre code", () => {
    const text = "Gaston Pellerin. M. PELLERIN. G. Pellerin.";
    const all = protectTicked(text, [gaston]);
    expect(all.map((e) => e.kind)).toEqual(["PER", "NOM", "PER"]);
    expect(new Set(all.map((e) => e.token)).size).toBe(3);
    for (const e of all) {
      expect(e.token).toMatch(/^\[\[[A-Z]+_[0-9A-F]{12}\]\]$/);
      expect(family(e.token)).toBe(family(gaston.token));
    }
    const names = labels(all);
    expect(names.get(all[0].token)).toBe("Personne 1");
    expect(names.get(all[1].token)).toBe("Personne 1 (nom)");
    expect(names.get(all[2].token)).toBe("Personne 1 (autre forme)");
  });

  it("restitue chaque forme exactement comme elle est écrite", () => {
    const text =
      "Gaston Pellerin signe | M. PELLERIN, Monsieur Pellerin | PELLERIN Gaston et G. Pellerin.";
    const all = protectTicked(text, [gaston]);
    const copy = transform(text, locate(text, all));
    expect(copy).not.toMatch(/pellerin/i);
    expect(leftovers(copy, all)).toEqual([]);
    // The AI answers with the codes, in another order.
    const reply = copy.split(" | ").reverse().join(" | ");
    expect(transform(reply, restore(reply, all))).toBe(
      text.split(" | ").reverse().join(" | "),
    );
  });

  it("garde le nom seul d’une personne déjà lié par la détection", () => {
    // Codes of a vault written before this change: the surname shares the
    // person's twelve digits.
    const person = { ...gaston, token: "[[PER_0123456789AB]]" };
    const surname = {
      value: "Pellerin",
      kind: "NOM",
      token: "[[NOM_0123456789AB]]",
    };
    const names = labels([person, surname]);
    expect(names.get(surname.token)).toBe("Personne 1 (nom)");
    // A new form never takes the person's own last digits.
    for (let i = 0; i < 50; i++)
      expect(relatedEntry(person, "G. Pellerin", "PER", []).token).not.toBe(
        "[[PER_0123456789AB]]",
      );
  });

  it("numérote à part deux personnes distinctes", () => {
    const paul = makeEntry("Paul Garnier", "PER");
    const names = labels([gaston, paul]);
    expect(names.get(gaston.token)).toBe("Personne 1");
    expect(names.get(paul.token)).toBe("Personne 2");
  });

  it("garde les codes liés dans un coffre, et lit les anciens", async () => {
    const all = protectTicked("Gaston Pellerin. M. PELLERIN.", [gaston]);
    const withFirst = [...all, relatedEntry(gaston, "Gaston", "PRENOM", all)];
    const blob = await seal(withFirst, "phrase fictive de test");
    const raw = new Uint8Array(await blob.arrayBuffer());
    expect(await unlock(raw, "phrase fictive de test")).toEqual(withFirst);
    const names = labels(withFirst);
    expect(names.get(withFirst[2].token)).toBe("Personne 1 (prénom)");
  });
});

describe("contrôle à l’export", () => {
  const text = "Gaston Pellerin. M. PELLERIN confirme. Martin et G. Pellerin.";

  it("signale une autre forme non protégée d’une personne protégée", () => {
    const copy = transform(text, locate(text, [gaston]));
    const left = leftovers(copy, [gaston]);
    expect(left).toHaveLength(1);
    expect(left[0].entry).toBe(gaston);
    expect(left[0].variants).toEqual(["PELLERIN", "G. Pellerin"]);
    expect(left[0].forms?.map((f) => f.kind)).toEqual(["NOM", "PER"]);
  });

  it("laisse passer les formes que l’utilisateur a laissées visibles", () => {
    const copy = transform(text, locate(text, [gaston]));
    expect(leftovers(copy, [gaston], ["PELLERIN", "G. Pellerin"])).toEqual([]);
  });

  it("ne signale rien quand les formes sont protégées", () => {
    const all = protectTicked(text, [gaston]);
    expect(leftovers(transform(text, locate(text, all)), all)).toEqual([]);
  });

  it("vérifie la copie texte d’un PDF et la refuse si une forme reste", async () => {
    const all = protectTicked(text, [gaston]);
    const copy = transform(text, locate(text, all));
    const written = textCopy(
      copy,
      all.map((e) => e.value),
    );
    await expect(
      verifyCopy(written.blob, "docx", copy, all),
    ).resolves.toMatchObject({ text: copy });
    const half = transform(text, locate(text, [gaston]));
    expect(leftovers(half, [gaston])).not.toEqual([]);
  });
});

describe("aller-retour des autres formes", () => {
  const people = [gaston, makeEntry("Anne Le Goff", "PER")];

  it("Word : protège puis restitue nom seul, majuscules et initiale", async () => {
    const source = await word([
      [{ text: "Mission de Gaston Pellerin et Anne Le Goff." }],
      [{ text: "M. " }, { text: "PELLERIN", bold: true }, { text: " signe." }],
      [{ text: "Copie à Mme Le Goff et à G. Pellerin." }],
    ]).arrayBuffer();
    const office = readDocx(new Uint8Array(source));
    const all = protectTicked(office.text, people);
    expect(all.map((e) => e.value)).toEqual([
      "Gaston Pellerin",
      "Anne Le Goff",
      "PELLERIN",
      "Le Goff",
      "G. Pellerin",
    ]);
    const out = office.write(
      (t) => locate(t, all),
      all.map((e) => e.value),
    );
    const files = unzipSync(new Uint8Array(await out.blob.arrayBuffer()));
    for (const [name, bytes] of Object.entries(files))
      expect(strFromU8(bytes), name).not.toMatch(/pellerin|goff/i);
    await verifyCopy(out.blob, "docx", out.text, all);
    const copy = readDocx(new Uint8Array(await out.blob.arrayBuffer()));
    const back = copy.write((t) => restore(t, all, false), []);
    expect(back.text).toBe(office.text);
  });

  it("Excel : protège puis restitue les formes de chaque cellule", async () => {
    const book = await xlsxOf([
      ["Associé", "Gaston Pellerin"],
      ["Signataire", "PELLERIN Gaston"],
      ["Visa", "G. Pellerin"],
    ]);
    const office = readXlsx(book);
    const all = protectTicked(office.text, [gaston]);
    expect(all.map((e) => e.value)).toEqual([
      "Gaston Pellerin",
      "PELLERIN Gaston",
      "G. Pellerin",
    ]);
    const out = office.write(
      (t) => locate(t, all),
      all.map((e) => e.value),
    );
    const files = unzipSync(new Uint8Array(await out.blob.arrayBuffer()));
    for (const [name, bytes] of Object.entries(files))
      expect(strFromU8(bytes), name).not.toMatch(/pellerin/i);
    const copy = readXlsx(new Uint8Array(await out.blob.arrayBuffer()));
    const back = copy.write((t) => restore(t, all, false), []);
    expect(back.text).toBe(office.text);
  });

  it("PDF texte : protège puis restitue chaque forme dans son fragment", () => {
    const pieces: Piece[] = [
      { text: "Rapport de Gaston ", item: 0 },
      { text: "Pellerin.", item: 1 },
      { text: "\n" },
      { text: "Visa : G. Pellerin ; M. PELLERIN.", item: 2 },
    ];
    const text = pieces.map((p) => p.text).join("");
    const all = protectTicked(text, [gaston]);
    const out = remap(pieces, locate(text, all));
    expect(out.text).not.toMatch(/pellerin/i);
    // The copy as a reader of the PDF gets it back.
    const copied = pieces.map((p) =>
      p.item === undefined
        ? p
        : { ...p, text: out.texts.get(p.item) ?? p.text },
    );
    expect(copied.map((p) => p.text).join("")).toBe(out.text);
    const back = remap(copied, restore(out.text, all, false));
    expect(back.text).toBe(text);
  });
});

// A minimal workbook with inline strings, built in memory.
async function xlsxOf(rows: string[][]) {
  const { zipSync, strToU8 } = await import("fflate");
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const R =
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const REL =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const cell = (col: number, row: number, text: string) =>
    `<c r="${"AB"[col]}${row}" t="inlineStr"><is><t>${text}</t></is></c>`;
  const data = rows
    .map(
      (r, i) =>
        `<row r="${i + 1}">${r.map((t, c) => cell(c, i + 1, t)).join("")}</row>`,
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": strToU8(
      head +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      head +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      head +
        `<workbook ${S} ${R}><sheets><sheet name="Feuille" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      head +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      head + `<worksheet ${S} ${R}><sheetData>${data}</sheetData></worksheet>`,
    ),
  });
}

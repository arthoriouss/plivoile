// Fictional values and documents, generated in memory: no client file.
import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { locate, makeEntry, transform, type Entry } from "./engine";
import { verifyCopy } from "./documents";
import { readDocx } from "./docx";
import { readXlsx } from "./xlsx";
import { packageText } from "./ooxml";
import { decisionKey, recheck, verified } from "./recheck";

const email = "jeanne.morel@exemple.invalid";
const iban = "FR76 3000 6000 0112 3456 7890 189";
const person = makeEntry("Jeanne Morel", "PER");

describe("revérification de la copie", () => {
  it("bloque un e-mail et un IBAN jamais détectés", () => {
    const { blocking } = recheck(
      { text: `Écrire à ${email}.\nRèglement sur ${iban}.` },
      [],
    );
    expect(blocking.map((f) => [f.kind, f.value, f.count])).toEqual([
      ["EMAIL", email, 1],
      ["IBAN", iban, 1],
    ]);
  });

  it("ne lit jamais les codes de Plivoile comme des données", () => {
    const text = transform(
      `${person.value} : ${email}`,
      locate(`${person.value} : ${email}`, [person, makeEntry(email, "EMAIL")]),
    );
    expect(text).toMatch(/^\[\[PER_[0-9A-F]{12}\]\] : \[\[EMAIL_/);
    expect(recheck({ text }, [])).toEqual({ blocking: [], review: [] });
    // As a PDF reader returns them: spaces and a line break inside a code.
    const spaced =
      "Contact [[ PER_0A1B 2C3D\n4E5F ]] et [[EMAIL_0A1B2C3D4E5F]].";
    expect(recheck({ text: spaced }, [])).toEqual({ blocking: [], review: [] });
  });

  it("ne bloque plus une valeur laissée visible, quelle que soit sa forme", () => {
    const text = `IBAN : ${iban.replace(/ /g, "")} et ${email.toUpperCase()}.`;
    expect(recheck({ text }, []).blocking).toHaveLength(2);
    expect(recheck({ text }, [iban, email]).blocking).toEqual([]);
    expect(decisionKey("Éloïse  d’Orme")).toBe(decisionKey("ELOISE D'ORME"));
  });

  it("ne bloque qu’un identifiant dont la clé de contrôle est juste", () => {
    expect(verified("IBAN", iban)).toBe(true);
    expect(verified("IBAN", iban.replace(/189$/, "188"))).toBe(false);
    expect(verified("NIR", "2 84 07 99 123 456 38")).toBe(true);
    expect(verified("NIR", "2 84 07 99 123 456 39")).toBe(false);
    expect(verified("NIR", "1 85 05 2A 006 084 38")).toBe(false);
    expect(verified("SIREN", "402135784")).toBe(true);
    expect(verified("SIREN", "402135785")).toBe(false);
    expect(verified("SIRET", "40213578400013")).toBe(true);
    expect(verified("TVA", "FR31402135784")).toBe(true);
    expect(verified("TVA", "FR32402135784")).toBe(false);
    expect(verified("PER", "Jeanne Morel")).toBe(false);
    // A wrong key is only to review: amounts and references look alike.
    const { blocking, review } = recheck(
      { text: "Compte FR76 3000 6000 0112 3456 7890 188 à vérifier." },
      [],
    );
    expect(blocking).toEqual([]);
    expect(review.map((f) => f.kind)).toContain("IBAN");
  });

  it("signale les noms possibles sans bloquer, une seule fois", () => {
    const { blocking, review } = recheck(
      {
        text: "Madame Jeanne Morel habite 12 rue des Tilleuls à Lyon.",
      },
      [],
    );
    expect(blocking).toEqual([]);
    expect(review.map((f) => f.value)).toEqual([
      "Jeanne Morel",
      "12 rue des Tilleuls",
      "Lyon",
    ]);
    // A word inside a company name left visible is decided with it.
    expect(
      recheck({ text: "Les Ateliers Morel livrent." }, ["Les Ateliers Morel"])
        .review,
    ).toEqual([]);
  });

  it("lit aussi les autres parties d’un fichier, sans compter le texte", () => {
    const { blocking, review } = recheck(
      { text: "Sans donnée.", hidden: `mailto:${email}\nTitre1\nLyon` },
      [],
    );
    expect(blocking).toEqual([{ value: email, kind: "EMAIL", count: 0 }]);
    // Capitalised words of styles and properties are not reported.
    expect(review).toEqual([]);
  });
});

// A Word file whose hyperlink shows a neutral text and points to an e-mail
// address: the address is only in the relationships of the document.
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
function linkedWord(target: string) {
  return zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
    "word/_rels/document.xml.rels": strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Type="${REL}/hyperlink" Target="${target}" TargetMode="External"/></Relationships>`,
    ),
    "word/document.xml": strToU8(
      `<w:document xmlns:w="${W}" xmlns:r="${REL}"><w:body><w:p><w:r><w:t xml:space="preserve">Dossier de Jeanne Morel : </w:t></w:r><w:hyperlink r:id="rId7"><w:r><w:t>écrire au cabinet</w:t></w:r></w:hyperlink></w:p></w:body></w:document>`,
    ),
  });
}

async function written(
  read: typeof readDocx,
  data: Uint8Array,
  format: "docx" | "xlsx",
  entries: Entry[],
) {
  const office = read(data);
  const out = office.write(
    (text) => locate(text, entries),
    entries.map((e) => e.value),
  );
  return verifyCopy(out.blob, format, out.text, entries);
}

describe("revérification d’une copie Word ou Excel écrite", () => {
  it("Word : bloque l’e-mail d’un lien, puis passe une fois protégé", async () => {
    const data = linkedWord("mailto:" + email);
    expect(readDocx(data).text).not.toContain(email);
    const copy = await written(readDocx, data, "docx", [person]);
    expect(copy.text).not.toContain(person.value);
    expect(recheck(copy, [person.value]).blocking).toEqual([
      { value: email, kind: "EMAIL", count: 0 },
    ]);
    // Left visible: the decision holds for this project.
    expect(recheck(copy, [person.value, email]).blocking).toEqual([]);
    // Protected: the link holds a code, and the copy passes.
    const protectedCopy = await written(readDocx, data, "docx", [
      person,
      makeEntry(email, "EMAIL"),
    ]);
    expect(protectedCopy.hidden).not.toContain(email);
    expect(recheck(protectedCopy, [person.value, email])).toEqual({
      blocking: [],
      review: [],
    });
  });

  it("Excel : bloque un IBAN resté dans une cellule", async () => {
    const S =
      'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const R = `xmlns:r="${REL}"`;
    const rels = (items: string) =>
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
    const data = zipSync({
      "[Content_Types].xml": strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>',
      ),
      "_rels/.rels": strToU8(
        rels(
          `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>`,
        ),
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        rels(
          `<Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/>`,
        ),
      ),
      "xl/workbook.xml": strToU8(
        `<workbook ${S} ${R}><sheets><sheet name="Tiers" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
      "xl/worksheets/sheet1.xml": strToU8(
        `<worksheet ${S} ${R}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Jeanne Morel</t></is></c><c r="B1" t="inlineStr"><is><t>${iban}</t></is></c></row></sheetData></worksheet>`,
      ),
    });
    const copy = await written(readXlsx, data, "xlsx", [person]);
    expect(copy.text).toContain(iban);
    const { blocking } = recheck(copy, [person.value]);
    expect(blocking).toEqual([{ value: iban, kind: "IBAN", count: 1 }]);
    expect(recheck(copy, [person.value, iban]).blocking).toEqual([]);
  });

  it("relit les liens externes et ignore les espaces de noms", () => {
    const text = packageText(linkedWord("mailto:" + email));
    expect(text).toContain("mailto:" + email);
    expect(text).not.toContain("schemas.openxmlformats.org");
  });

  it("copie texte : passe sans rien signaler quand tout est décidé", async () => {
    const source = `${person.value} écrit depuis Lyon.`;
    const text = transform(source, locate(source, [person]));
    const copy = await verifyCopy(new Blob([text]), "txt", text, [person]);
    expect(recheck(copy, [person.value, "Lyon"])).toEqual({
      blocking: [],
      review: [],
    });
  });
});

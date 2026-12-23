import { test, expect, type Page } from "@playwright/test";
import { zipSync, strToU8, unzipSync, unzlibSync, strFromU8 } from "fflate";
import { readFile } from "node:fs/promises";
import { word } from "../src/documents";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const secret = "douze lettres de test";
async function download(page: Page, name: string, count = 1) {
  const files: Promise<Buffer>[] = [];
  const done = new Promise<void>((resolve) => {
    const take = (d: import("@playwright/test").Download) => {
      files.push(d.path().then((p) => readFile(p)));
      if (files.length === count) {
        page.off("download", take);
        resolve();
      }
    };
    page.on("download", take);
  });
  await button(page, name).click();
  if (name === "Exporter la copie")
    await button(page, "Enregistrer la copie").click();
  await done;
  return Promise.all(files);
}
// Outside the desktop app a vault export always takes a passphrase.
async function exportVault(page: Page) {
  await page.getByRole("button", { name: /^Coffre \d+$/ }).click();
  await expect(
    page.getByLabel("Protéger par une phrase secrète"),
  ).toBeChecked();
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  const [vault] = await download(page, "Sauvegarder le coffre");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return vault;
}
test.beforeEach(async ({ page }) => {
  await page.goto("/");
});
test("un aller-retour avec ajout manuel, copie et coffre, puis réouverture", async ({
  page,
}) => {
  const requests: string[] = [];
  const origin = new URL(page.url()).origin;
  page.on("request", (req) => {
    if (new URL(req.url()).origin !== origin || req.method() !== "GET")
      requests.push(req.url());
  });
  await button(page, "Essayer un exemple").click();
  const original = await page.getByLabel("Texte", { exact: true }).inputValue();
  await button(page, "Analyser").click();
  const exportButton = button(page, "Exporter la copie");
  await expect(exportButton).toBeDisabled();
  await page.getByLabel("Valeur à protéger").fill("Horizon");
  await button(page, "Ajouter").click();
  await expect(exportButton).toBeEnabled();
  if (process.env.PLIVOILE_CAPTURE === "1")
    await page.screenshot({
      path: "docs/revision.png",
      animations: "disabled",
    });
  const [copyFile] = await download(page, "Exporter la copie");
  const copy = copyFile.toString();
  expect(copy).not.toMatch(/Jean Martin|Horizon|example\.org|Orme SAS/);
  expect(copy).toMatch(/\[\[PER_[0-9A-F]{12}\]\]/);
  expect(copy).not.toContain("Personne 1");
  // The mission is in the history right away, until the window closes.
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  await expect(
    page.getByText("1 copie · 0 restitution · 4 valeurs au coffre"),
  ).toBeVisible();
  await button(page, "Restituer : Texte collé").click();
  await page.getByLabel("Texte", { exact: true }).fill(copy);
  await button(page, "Lancer le décodage").click();
  const [fromHistory] = await download(page, "Enregistrer la restitution");
  expect(fromHistory.toString()).toBe(original);
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  await expect(page.locator(".missions")).toContainText(
    "1 copie · 1 restitution",
  );
  const vault = await exportVault(page);
  expect(vault.toString("latin1")).toMatch(/^PLIVOILE1/);
  await page.reload();
  await button(page, "Décoder").click();
  await page.locator('input[accept=".plivoile"]').setInputFiles({
    name: "mission.plivoile",
    mimeType: "application/octet-stream",
    buffer: vault,
  });
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  await page
    .getByLabel("Texte", { exact: true })
    .fill(copy + "\nConclusion proposée.");
  await button(page, "Lancer le décodage").click();
  const [restored] = await download(page, "Enregistrer la restitution");
  expect(restored.toString()).toBe(original + "\nConclusion proposée.");
  expect(requests).toEqual([]);
});
test("une suggestion non tranchée bloque l’export, une phrase courte le coffre", async ({
  page,
}) => {
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  const exportButton = button(page, "Exporter la copie");
  await expect(
    page.getByText("« Horizon » est peut-être sensible"),
  ).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByLabel("Protéger « Horizon »")).toBeFocused();
  await expect(exportButton).toBeDisabled();
  await button(page, "Laisser visible").click();
  await expect(page.getByText("1 en clair")).toBeVisible();
  await expect(exportButton).toBeEnabled();
  await page.getByRole("button", { name: /^Coffre \d+$/ }).click();
  const save = button(page, "Sauvegarder le coffre");
  await page.getByLabel("Phrase secrète", { exact: true }).fill("trop court");
  await expect(save).toBeDisabled();
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  await expect(save).toBeEnabled();
});
test("toutes les suggestions se valident en une fois, au clavier", async ({
  page,
}) => {
  await page
    .getByLabel("Texte", { exact: true })
    .fill(
      "Le contrat Horizon lie le projet Calypso au fonds Mistral. Contact : jean.martin@example.org",
    );
  await button(page, "Analyser").click();
  const list = page.locator(".checklist");
  await expect(list).toContainText("Toutes les suggestions (3)");
  const exportButton = button(page, "Exporter la copie");
  await expect(exportButton).toBeDisabled();
  // Ctrl+Entrée leads to the one button that settles them all.
  await page.locator(".review").focus();
  await page.keyboard.press("Control+Enter");
  await expect(list.locator("button.apply")).toBeFocused();
  // Capitalised words the rules met are often headings: none is ticked.
  await expect(list.getByLabel(/^Noms propres/)).not.toBeChecked();
  await expect(list.locator("button.apply")).toHaveText(
    "Appliquer : protéger 0, laisser 3 visibles",
  );
  await list.getByLabel("Horizon").check();
  await list.getByLabel("Calypso").check();
  const partial = button(page, "Appliquer : protéger 2, laisser 1 visible");
  await partial.focus();
  await page.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  await expect(page.locator(".suggestion")).toHaveCount(0);
  await expect(page.getByText("1 en clair")).toBeVisible();
  const [copy] = await download(page, "Exporter la copie");
  expect(copy.toString()).toContain("fonds Mistral");
  expect(copy.toString()).not.toMatch(/Horizon|Calypso/);
});
test("une suggestion se montre dans les deux feuilles, Entrée passe à la suivante", async ({
  page,
}) => {
  const filler = "Le chiffre d’affaires progresse cette année.\n\n".repeat(80);
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "note.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      filler +
        "Le contrat Horizon a été renouvelé.\n\n" +
        filler +
        "Le contrat Horizon reste ouvert.\n\nContact : jean.martin@example.org",
    ),
  });
  await expect(
    page.getByText("« Horizon » est peut-être sensible"),
  ).toBeVisible();
  const shown = () =>
    page.evaluate(() =>
      [...(CSS.highlights.get("plivoile-sync") ?? [])].map(String),
    );
  const top = () =>
    page
      .locator(".sheet")
      .first()
      .evaluate((s) => s.scrollTop);
  const locate = page.locator(".suggestion .locate");
  await expect(locate).toHaveText("Voir dans le document");
  await page.locator(".review").focus();
  await page.keyboard.press("Enter");
  await expect.poll(shown).toEqual(["Horizon", "Horizon"]);
  await expect(locate).toContainText("Occurrence suivante1 sur 2");
  const first = await top();
  expect(first).toBeGreaterThan(0);
  await page.keyboard.press("Enter");
  await expect(locate).toContainText("2 sur 2");
  await expect.poll(top).toBeGreaterThan(first);
  await expect.poll(shown).toEqual(["Horizon", "Horizon"]);
  // Settled, the suggestion leaves nothing highlighted behind it.
  await button(page, "Laisser visible").click();
  await expect(page.locator(".suggestion")).toHaveCount(0);
  await expect.poll(shown).toEqual([]);
});
test("Word modifié en place, images confirmées, puis restitué dans le même document", async ({
  page,
}) => {
  const data = await word([
    [
      { text: "M. " },
      { text: "Jean ", bold: true },
      { text: "Martin", bold: true },
      { text: " — mandat", italic: true },
    ],
  ]).arrayBuffer();
  const parts = unzipSync(new Uint8Array(data));
  parts["docProps/core.xml"] = strToU8(
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"><dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">Jean Martin</dc:creator></cp:coreProperties>',
  );
  parts["word/media/image1.png"] = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 0, 0, 0, 0,
  ]);
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "original.docx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(zipSync(parts)),
  });
  const exportButton = button(page, "Exporter la copie");
  await expect(exportButton).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("#export-blockers")).toContainText("Images");
  await page.getByLabel(/J’ai vérifié l’image du document/).check();
  const [docx] = await download(page, "Exporter la copie");
  const vault = await exportVault(page);
  const out = unzipSync(docx);
  const xml = strFromU8(out["word/document.xml"]);
  expect(xml).toMatch(/\[\[PER_[0-9A-F]{12}\]\]/);
  expect(xml).not.toMatch(/Jean|Martin/);
  expect(xml).toContain("<w:b/>");
  expect(xml).toContain("<w:i/>");
  expect(out["docProps/core.xml"]).toBeUndefined();
  expect(out["word/media/image1.png"]).toBeDefined();
  await page.reload();
  await button(page, "Décoder").click();
  await page.locator('input[accept=".plivoile"]').setInputFiles({
    name: "mission.plivoile",
    mimeType: "application/octet-stream",
    buffer: vault,
  });
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  await input.setInputFiles({
    name: "reponse.docx",
    mimeType: "application/octet-stream",
    buffer: docx,
  });
  await button(page, "Lancer le décodage").click();
  const [restored] = await download(page, "Enregistrer la restitution");
  const back = strFromU8(unzipSync(restored)["word/document.xml"]);
  expect(back).toContain(
    '<w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Jean Martin</w:t>',
  );
  expect(back).not.toContain("[[");
});
test("un Word avec modifications suivies est refusé avec une explication", async ({
  page,
}) => {
  const parts = unzipSync(
    new Uint8Array(await word([[{ text: "Texte" }]]).arrayBuffer()),
  );
  parts["word/document.xml"] = strToU8(
    strFromU8(parts["word/document.xml"]).replace(
      "<w:r>",
      '<w:ins w:id="1" w:author="Relecteur"><w:r><w:t>ajout</w:t></w:r></w:ins><w:r>',
    ),
  );
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "suivi.docx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(zipSync(parts)),
  });
  await expect(page.getByText(/modifications suivies/)).toBeVisible();
});
test("Excel modifié en place puis restitué dans le même classeur", async ({
  page,
}) => {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const R =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const rel = (id: string, type: string, target: string) =>
    `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`;
  const rels = (...items: string[]) =>
    head +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    items.join("") +
    "</Relationships>";
  const parts = {
    "[Content_Types].xml":
      head +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>',
    "_rels/.rels": rels(rel("rId1", "officeDocument", "xl/workbook.xml")),
    "xl/_rels/workbook.xml.rels": rels(
      rel("rId1", "worksheet", "worksheets/sheet1.xml"),
      rel("rId2", "sharedStrings", "sharedStrings.xml"),
    ),
    "xl/workbook.xml":
      head +
      `<workbook ${S} xmlns:r="${R}"><sheets><sheet name="Mandats" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/sharedStrings.xml":
      head +
      `<sst ${S} count="2" uniqueCount="2"><si><t>Mandataire</t></si><si><r><rPr><b/></rPr><t xml:space="preserve">M. Jean Martin</t></r></si></sst>`,
    "xl/worksheets/sheet1.xml":
      head +
      `<worksheet ${S}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1"><f>SUM(1,2)</f><v>3</v></c></row></sheetData></worksheet>`,
  };
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "classeur.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(
      zipSync(
        Object.fromEntries(
          Object.entries(parts).map(([k, v]) => [k, strToU8(v)]),
        ),
      ),
    ),
  });
  const [xlsx] = await download(page, "Exporter la copie");
  const vault = await exportVault(page);
  const out = unzipSync(xlsx);
  const shared = strFromU8(out["xl/sharedStrings.xml"]);
  expect(shared).toMatch(/\[\[PER_[0-9A-F]{12}\]\]/);
  expect(shared).not.toMatch(/Jean|Martin/);
  expect(strFromU8(out["xl/worksheets/sheet1.xml"])).toContain(
    "<f>SUM(1,2)</f><v>3</v>",
  );
  await page.reload();
  await button(page, "Décoder").click();
  await page.locator('input[accept=".plivoile"]').setInputFiles({
    name: "mission.plivoile",
    mimeType: "application/octet-stream",
    buffer: vault,
  });
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  await input.setInputFiles({
    name: "reponse.xlsx",
    mimeType: "application/octet-stream",
    buffer: xlsx,
  });
  await button(page, "Lancer le décodage").click();
  const [restored] = await download(page, "Enregistrer la restitution");
  expect(strFromU8(unzipSync(restored)["xl/sharedStrings.xml"])).toContain(
    '<rPr><b/></rPr><t xml:space="preserve">M. Jean Martin</t>',
  );
});
// Fictional PDF written by hand: lines of Helvetica text, the same on each page.
function simplePdf(lines: string[], drawn = "", pages = 1) {
  const content =
    drawn ||
    lines
      .map((l, i) => `BT /F1 14 Tf 72 ${760 - 24 * i} Td (${l}) Tj ET`)
      .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${i ? i + 5 : 3} 0 R`).join(" ")}] /Count ${pages} >>`,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  // Object 3 is the first page; the others, from object 6, share its content.
  for (let i = 1; i < pages; i++) objects.push(objects[2]);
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
  return Buffer.from(out, "latin1");
}
// Text of a copy: inflate each content stream, decode its strings in order.
// Enough for the one-byte fonts of these fictional files.
function layer(pdf: Buffer) {
  const raw = pdf.toString("latin1");
  let text = "";
  for (const m of raw.matchAll(/\/FlateDecode >>\nstream\n/g)) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("\nendstream", start);
    const content = strFromU8(unzlibSync(pdf.subarray(start, end)));
    // Readers may cut a line into several runs: join them as they do.
    for (const s of content.matchAll(/<([0-9a-fA-F]*)>|\(((?:\\.|[^\\)])*)\)/g))
      text +=
        s[1] !== undefined
          ? Buffer.from(s[1], "hex").toString("latin1")
          : s[2].replace(/\\(.)/g, "$1");
  }
  return text;
}
test("PDF : copie avec codes puis restitution", async ({ page }) => {
  test.setTimeout(120000);
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "lettre.pdf",
    mimeType: "application/pdf",
    buffer: simplePdf([
      "Mandataire : M. Jean Martin",
      "Objet : revue annuelle",
      "Paiement par virement pour M. Jean Martin, en indiquant la reference",
    ]),
  });
  // The dev server serves pdf.js slowly on first use.
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator("#export-blockers")).toContainText(
    "vérification du PDF",
  );
  await page.locator("#images-ok").check();
  const [pdf] = await download(page, "Exporter la copie");
  // A plain page is edited in place, not turned into an image.
  await expect(page.getByRole("status")).toContainText(
    "Pages d’origine gardées",
  );
  const vault = await exportVault(page);
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.toString("latin1")).not.toMatch(/Jean|Martin/);
  const copy = layer(pdf);
  expect(copy).toMatch(/\[\[PER_[0-9A-F]{12}\]\]/);
  expect(copy).toContain("revue annuelle");
  expect(copy).not.toMatch(/Jean|Martin/);
  await page.reload();
  await button(page, "Décoder").click();
  await page.locator('input[accept=".plivoile"]').setInputFiles({
    name: "mission.plivoile",
    mimeType: "application/octet-stream",
    buffer: vault,
  });
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  await input.setInputFiles({
    name: "reponse.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await button(page, "Lancer le décodage").click();
  // A PDF reply opens on its pages too, the original value over its code.
  await expect(button(page, "Pages")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".pdf-mark.cover").first()).toContainText(
    "Jean Martin",
  );
  const [restored] = await download(page, "Enregistrer la restitution");
  // The value comes back in the line, and the words after it whole.
  expect(layer(restored)).toContain(
    "Paiement par virement pour M. Jean Martin, en indiquant la reference",
  );
});
test("PDF : la lecture s’affiche, et « Voir » montre le passage dans la copie", async ({
  page,
}) => {
  test.setTimeout(60000);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/src\/pdfRead/, async (route) => {
    await held;
    await route.continue();
  });
  const drop = page.locator(".drop");
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "lettre.pdf",
    mimeType: "application/pdf",
    buffer: simplePdf(["Mandataire : M. Jean Martin", "Fait le 12/05/2026"]),
  });
  await expect(drop).toContainText("Lecture du document…");
  await expect(drop).toContainText("lettre.pdf");
  await expect(drop.locator(".spinner")).toBeVisible();
  await expect(drop).toBeDisabled();
  release();
  await page.locator("#images-ok").check({ timeout: 30000 });
  await button(page, "Exporter la copie").click();
  await button(page, "Dates · Voir dans la copie").click();
  const preview = page.locator(".export-preview");
  await expect(preview).toContainText("Page 1 · Occurrence 1 sur 1");
  await expect(preview.locator(".pdf-mark.risk")).toBeInViewport();
});
test("PDF illisible : la zone de dépôt redevient disponible", async ({
  page,
}) => {
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "abime.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 rien"),
  });
  await expect(page.getByRole("status")).toContainText("PDF illisible", {
    timeout: 30000,
  });
  await expect(page.locator(".drop")).toBeEnabled();
  await expect(page.locator(".drop")).toContainText("Déposez un fichier");
});
test("les catégories se replient, et J saute celles qui sont repliées", async ({
  page,
}) => {
  await page
    .getByLabel("Texte", { exact: true })
    .fill("Contact : alba@exemple.invalid pour la société Brume SAS.");
  await button(page, "Analyser").click();
  const group = page.locator("details", {
    has: page.locator("summary.group", { hasText: "E-mail" }),
  });
  const box = group.getByRole("checkbox");
  await expect(box).toBeVisible();
  await expect(group.locator("summary .times")).toHaveText("1");
  await group.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(box).toBeHidden();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("j");
    await expect(page.locator(".row input:focus")).toBeVisible();
  }
  await group.locator("summary").click();
  await expect(box).toBeVisible();
});
test("PDF : pages rendues, aperçu masqué et écran d’export", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "lettre.pdf",
    mimeType: "application/pdf",
    buffer: simplePdf(
      ["Mandataire : M. Jean Martin", "Objet : revue annuelle"],
      "",
      3,
    ),
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 30000,
  });
  // A PDF opens on its pages, drawn, with the values marked over them.
  await expect(button(page, "Pages")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Page 1 sur 3")).toBeVisible();
  await expect(page.locator(".pdf-page canvas.drawn").first()).toBeVisible({
    timeout: 30000,
  });
  // Side by side, the copy pane hides each value under its label.
  await expect(page.locator(".pdf-mark.cover").first()).toBeVisible();
  await expect(page.locator(".pdf-mark.cover").first()).not.toContainText(
    "Martin",
  );
  // A page keeps its proportions, whatever the width of the pane.
  const size = await page.locator(".pdf-page").first().boundingBox();
  expect(size!.height / size!.width).toBeCloseTo(842 / 595, 1);
  // Text selected on the page itself can be protected.
  await page
    .locator(".pdf-text span", { hasText: "revue annuelle" })
    .first()
    .evaluate((s) => {
      const text = s.firstChild!;
      const at = text.textContent!.indexOf("revue annuelle");
      const range = document.createRange();
      range.setStart(text, at);
      range.setEnd(text, at + "revue annuelle".length);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      s.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
  await expect(page.getByText("« revue annuelle »")).toBeVisible();
  await button(page, "Agrandir").click();
  await expect(button(page, "Zoom 125 %, ajuster à la largeur")).toBeVisible();
  await button(page, "Page suivante").click();
  await expect(page.getByText("Page 2 sur 3")).toBeVisible();
  // The text stays one click away.
  await button(page, "Texte").click();
  await expect(page.locator(".pdf-page")).toHaveCount(0);
  await expect(page.getByText("Objet : revue annuelle").first()).toBeVisible();
  await button(page, "Pages").click();
  await page.locator("#images-ok").check();
  // The export screen shows the file as written, beside the summary.
  await button(page, "Exporter la copie").click();
  const screen = page.getByRole("dialog", {
    name: "Récapitulatif de confidentialité",
  });
  await expect(screen).toContainText("Copie qui sera enregistrée");
  await expect(screen).toContainText("3 pages");
  await expect(screen.locator(".pdf-page")).toHaveCount(3);
  await expect(screen.locator(".pdf-page canvas.drawn").first()).toBeVisible({
    timeout: 30000,
  });
  await page.keyboard.press("Escape");
  await expect(screen).toBeHidden();
  await expect(button(page, "Exporter la copie")).toBeFocused();
});
test("PDF : plus de 50 pages acceptées", async ({ page }) => {
  test.setTimeout(180000);
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "registre.pdf",
    mimeType: "application/pdf",
    buffer: simplePdf(
      ["Mandataire : M. Jean Martin", "Objet : revue annuelle"],
      "",
      60,
    ),
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 60000,
  });
  await page.locator("#images-ok").check();
  const [pdf] = await download(page, "Exporter la copie");
  const copy = layer(pdf);
  expect(copy.match(/\[\[PER_[0-9A-F]{12}\]\]/g)).toHaveLength(60);
  expect(copy).not.toMatch(/Jean|Martin/);
});
test("PDF : copie texte Word puis restitution", async ({ page }) => {
  test.setTimeout(120000);
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "lettre.pdf",
    mimeType: "application/pdf",
    buffer: simplePdf([
      "Mandataire : M. Jean Martin",
      "Objet : revue annuelle",
    ]),
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 30000,
  });
  // A PDF with its own text keeps its pages by default.
  await expect(button(page, "PDF")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Texte Word").click();
  // No page image in a text copy: nothing to check in it.
  await expect(page.locator("#images-ok")).toHaveCount(0);
  const [docx] = await download(page, "Exporter la copie");
  await expect(page.getByRole("status")).toContainText("Copie texte");
  const xml = strFromU8(unzipSync(new Uint8Array(docx))["word/document.xml"]);
  expect(xml).toMatch(/\[\[PER_[0-9A-F]{12}\]\]/);
  expect(xml).toContain("revue annuelle");
  expect(xml).not.toMatch(/Jean|Martin/);
  await button(page, "Retour").click();
  await button(page, "Décoder").click();
  await input.setInputFiles({
    name: "reponse.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: docx,
  });
  await button(page, "Lancer le décodage").click();
  const [restored] = await download(page, "Enregistrer la restitution");
  expect(
    strFromU8(unzipSync(new Uint8Array(restored))["word/document.xml"]),
  ).toContain("Mandataire : M. Jean Martin");
});
test("PDF protégé ou numérisé : refus explicite", async ({ page }) => {
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "abime.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\nrien\n%%EOF\n"),
  });
  // The dev server serves pdf.js slowly on first use.
  await expect(page.getByRole("status")).toContainText("PDF illisible", {
    timeout: 30000,
  });
});
test("les messages s’affichent en notification : une erreur reste, une information part", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await page.reload();
  // Two files dropped at once.
  const files = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    for (const name of ["a.txt", "b.txt"])
      dt.items.add(new File([name], name, { type: "text/plain" }));
    return dt;
  });
  await page
    .getByText("Déposez un fichier")
    .dispatchEvent("drop", { dataTransfer: files });
  const toast = page.locator(".toasts .toast");
  await expect(toast).toHaveText("Sélectionnez un seul fichier à la fois.");
  await expect(toast).toHaveClass(/error/);
  await page.clock.runFor(20_000);
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "Fermer" }).click();
  await expect(toast).toHaveCount(0);

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  await button(page, "Copier la consigne pour l’IA").click();
  await expect(toast).toContainText("Consigne copiée");
  // Pointing at it keeps it; leaving it lets it go.
  await toast.hover();
  await page.clock.runFor(10_000);
  await expect(toast).toBeVisible();
  await page.mouse.move(0, 0);
  await page.clock.runFor(10_000);
  await expect(toast).toHaveCount(0);
});
// A scan: one JPEG per page, no text layer. The page is drawn in the
// browser from fictional lines, at 150 dpi.
// A scanned page: an image of `lines`, scribbled over when `noise`, printed
// sideways when `sideways`.
async function scanPdf(
  page: Page,
  lines: string[],
  { noise = false, sideways = false } = {},
) {
  const jpeg = await page.evaluate(
    ([lines, noise, sideways]) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1240;
      canvas.height = 1754;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#222";
      ctx.font = "34px Arial";
      if (sideways) {
        ctx.translate(0, canvas.height);
        ctx.rotate(-Math.PI / 2);
      }
      (lines as string[]).forEach((l, i) => ctx.fillText(l, 150, 220 + 60 * i));
      // Scribbles in place of text: nothing a reader could make out.
      if (noise) {
        let seed = 7;
        const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        ctx.lineWidth = 3;
        for (let i = 0; i < 400; i++) {
          ctx.beginPath();
          ctx.moveTo(150 + next() * 900, 200 + next() * 500);
          ctx.lineTo(150 + next() * 900, 200 + next() * 500);
          ctx.stroke();
        }
      }
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    },
    [lines, noise, sideways] as const,
  );
  const image = Buffer.from(jpeg, "base64");
  const content = "q 595 0 0 842 0 0 cm /Im1 Do Q";
  const parts: (string | Buffer)[] = [];
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>",
    [
      `<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n`,
      image,
      "\nendstream",
    ],
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let size = 0;
  const push = (p: string | Buffer) => {
    parts.push(p);
    size += typeof p === "string" ? Buffer.byteLength(p, "latin1") : p.length;
  };
  push("%PDF-1.4\n");
  const offsets = objects.map((body, i) => {
    const at = size;
    push(`${i + 1} 0 obj\n`);
    for (const p of [body].flat()) push(p);
    push("\nendobj\n");
    return at;
  });
  const xref = size;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const at of offsets) push(String(at).padStart(10, "0") + " 00000 n \n");
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  return Buffer.concat(
    parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : p)),
  );
}
test("PDF numérisé : texte reconnu, valeur masquée dans la copie", async ({
  page,
}) => {
  test.setTimeout(180000);
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "scan.pdf",
    mimeType: "application/pdf",
    buffer: await scanPdf(page, [
      "Compte rendu de la revue annuelle",
      "Contact : paul.durand@exemple.fr",
      "Prochaine visite en septembre",
      "Sommaire ........................................ 2",
    ]),
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 120000,
  });
  await expect(
    page.getByText("Page 1 lue par reconnaissance de texte"),
  ).toBeVisible();
  // A scanned PDF gives its text as a Word file first.
  await expect(button(page, "Texte Word")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const [docx] = await download(page, "Exporter la copie");
  const xml = strFromU8(unzipSync(new Uint8Array(docx))["word/document.xml"]);
  expect(xml).toMatch(/\[\[EMAIL_[0-9A-F]{12}\]\]/);
  expect(xml).toContain("revue annuelle");
  expect(xml).not.toContain("paul.durand");
  await button(page, "PDF").click();
  await expect(
    page.locator("label.check", { has: page.locator("#images-ok") }),
  ).toContainText("pages lues par reconnaissance de texte");
  await page.locator("#images-ok").check();
  const [pdf] = await download(page, "Exporter la copie");
  await expect(page.getByRole("status")).toContainText(
    "texte reconnu pour l’IA",
  );
  const copy = layer(pdf);
  expect(copy).toMatch(/\[\[EMAIL_[0-9A-F]{12}\]\]/);
  expect(copy).toContain("revue annuelle");
  expect(copy).not.toContain("paul.durand");
  expect(pdf.toString("latin1")).not.toContain("paul.durand");
});
test("PDF numérisé : IBAN aux groupes mal découpés masqué", async ({
  page,
}) => {
  test.setTimeout(180000);
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "rib.pdf",
    mimeType: "application/pdf",
    buffer: await scanPdf(page, [
      "Relevé d'identité bancaire du cabinet",
      "Compte FR76 3000 4012 3400 0125478539 60",
      "Règlement à trente jours",
    ]),
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 120000,
  });
  await button(page, "PDF").click();
  await page.locator("#images-ok").check();
  const [pdf] = await download(page, "Exporter la copie");
  const copy = layer(pdf);
  expect(copy).toMatch(/\[\[IBAN_[0-9A-F]{12}\]\]/);
  expect(copy).toContain("trente jours");
  expect(copy).not.toMatch(/4012|0125478539/);
});
test("PDF numérisé de travers : page lue une fois tournée", async ({
  page,
}) => {
  test.setTimeout(180000);
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "paysage.pdf",
    mimeType: "application/pdf",
    buffer: await scanPdf(
      page,
      ["Compte rendu de la revue annuelle", "Contact : paul.durand@exemple.fr"],
      { sideways: true },
    ),
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 120000,
  });
  await button(page, "PDF").click();
  await page.locator("#images-ok").check();
  const [pdf] = await download(page, "Exporter la copie");
  const copy = layer(pdf);
  expect(copy).toMatch(/\[\[EMAIL_[0-9A-F]{12}\]\]/);
  expect(copy).toContain("revue annuelle");
  expect(copy).not.toContain("paul.durand");
});
// The page image of a one-page PDF written by Plivoile, or of a scan.
function pageJpeg(pdf: Buffer) {
  const raw = pdf.toString("latin1");
  const m = /\/DCTDecode \/Length (\d+) >>\nstream\n/.exec(raw)!;
  return pdf.subarray(m.index + m[0].length, m.index + m[0].length + +m[1]);
}
// The largest mean difference between two page images over blocks of
// 12 pixels, both drawn at the size of the first: a code drawn over a value
// stands out, JPEG noise does not.
async function farthest(
  page: Page,
  a: Buffer,
  b: Buffer,
  band?: [number, number],
) {
  return page.evaluate(
    async ([a, b, band]) => {
      const load = async (data: string) => {
        const img = new Image();
        img.src = "data:image/jpeg;base64," + data;
        await img.decode();
        return img;
      };
      const [first, second] = await Promise.all([load(a), load(b)]);
      const w = first.naturalWidth,
        h = first.naturalHeight;
      const pixels = (img: HTMLImageElement) => {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h).data;
      };
      const x = pixels(first),
        y = pixels(second);
      const size = 12;
      let most = 0;
      for (
        let top = band?.[0] ?? 0;
        top + size <= (band?.[1] ?? h);
        top += size
      )
        for (let left = 0; left + size <= w; left += size) {
          let sum = 0;
          for (let j = top; j < top + size; j++)
            for (let i = left; i < left + size; i++) {
              const k = (j * w + i) * 4;
              sum +=
                Math.abs(x[k] - y[k]) +
                Math.abs(x[k + 1] - y[k + 1]) +
                Math.abs(x[k + 2] - y[k + 2]);
            }
          most = Math.max(most, sum / (3 * size * size));
        }
      return most;
    },
    [a.toString("base64"), b.toString("base64"), band] as const,
  );
}
// The columns of a page image, in points, that hold ink between two heights.
async function inked(page: Page, image: Buffer, bands: [number, number][]) {
  return page.evaluate(
    async ([data, bands]) => {
      const img = new Image();
      img.src = "data:image/jpeg;base64," + data;
      await img.decode();
      const canvas = document.createElement("canvas");
      const w = (canvas.width = img.naturalWidth);
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const k = w / 595;
      return bands.map(([top, bottom]) => {
        const y = Math.round(top * k),
          h = Math.round((bottom - top) * k);
        const d = ctx.getImageData(0, y, w, h).data;
        const columns = Array.from({ length: 595 }, () => 0);
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++)
            if (d[(j * w + i) * 4] < 128)
              columns[Math.min(594, Math.floor(i / k))]++;
        return columns;
      });
    },
    [image.toString("base64"), bands] as const,
  );
}
test("PDF en image : les montants d’un tableau restent entiers et en place", async ({
  page,
}) => {
  test.setTimeout(120000);
  // The same amounts on each row: the first, untouched, tells how they look.
  const long = "service.comptabilite.fournisseurs.ouest@exemple.fr";
  const rows = ["Fournitures de bureau", `Facture ${long}`, "a@exemple.fr"];
  const at = (i: number) => 760 - 30 * i;
  // A blank image behind the text: such a page is copied as an image.
  const drawn =
    `q 500 0 0 100 60 690 cm BI /W 1 /H 1 /CS /G /BPC 8 ID \xff EI Q\n` +
    rows
      .map(
        (label, i) =>
          `BT /F1 10 Tf 72 ${at(i)} Td (${label}) Tj ET\n` +
          `BT /F1 10 Tf 400 ${at(i)} Td (13 627,00) Tj ET\n` +
          `BT /F1 10 Tf 500 ${at(i)} Td (48 951,20) Tj ET`,
      )
      .join("\n");
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "tableau.pdf",
    mimeType: "application/pdf",
    buffer: simplePdf([], drawn),
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 30000,
  });
  await page.locator("#images-ok").check();
  const [copy] = await download(page, "Exporter la copie");
  expect(copy.toString("latin1")).toContain("/DCTDecode");
  expect(layer(copy).match(/\[\[EMAIL_[0-9A-F]{12}\]\]/g)).toHaveLength(2);
  expect(layer(copy)).not.toContain("exemple.fr");
  const columns = await inked(
    page,
    pageJpeg(copy),
    rows.map((_, i) => [842 - at(i) - 9, 842 - at(i) + 3]),
  );
  const amounts = (row: number[]) => row.slice(395, 560);
  const total = (row: number[]) => row.reduce((a, b) => a + b, 0);
  expect(total(amounts(columns[0]))).toBeGreaterThan(200);
  for (const row of columns.slice(1)) {
    const off = amounts(row).map((n, i) =>
      Math.abs(n - amounts(columns[0])[i]),
    );
    expect(Math.max(...off)).toBeLessThanOrEqual(3);
  }
  // The end of the long address, past its code, is hidden too.
  expect(total(columns[1].slice(250, 395))).toBe(0);
});
const scanned = [
  "Compte rendu de la revue annuelle",
  "Contact : paul.durand@exemple.fr",
  "Prochaine visite en septembre",
];
async function scannedCopy(page: Page) {
  const scan = await scanPdf(page, scanned);
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "scan.pdf",
    mimeType: "application/pdf",
    buffer: scan,
  });
  await expect(button(page, "Exporter la copie")).toBeVisible({
    timeout: 120000,
  });
  await button(page, "PDF").click();
  await page.locator("#images-ok").check();
  const [copy] = await download(page, "Exporter la copie");
  expect(layer(copy)).toMatch(/\[\[EMAIL_[0-9A-F]{12}\]\]/);
  return { scan: pageJpeg(scan), copy };
}
test("PDF numérisé : la restitution de la copie replace les pixels d’origine", async ({
  page,
}) => {
  test.setTimeout(240000);
  const { scan, copy } = await scannedCopy(page);
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  await button(page, "Restituer : scan.pdf").click();
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "reponse.pdf",
    mimeType: "application/pdf",
    buffer: copy,
  });
  await button(page, "Lancer le décodage").click();
  const [restored] = await download(page, "Enregistrer la restitution", 1);
  await expect(page.getByRole("status")).toContainText(
    "Pixels d’origine replacés sous chaque valeur",
  );
  expect(layer(restored)).toContain("paul.durand@exemple.fr");
  expect(layer(restored)).not.toMatch(/\[\[EMAIL_/);
  // The copy shows a code where the scan shows the address; the
  // restitution shows the scan again.
  // The synthetic scan has three text baselines at y=220, 280 and 340.
  // A change elsewhere must not pass as protection of the middle line.
  const rendered = pageJpeg(copy);
  expect(await farthest(page, scan, rendered, [244, 292])).toBeGreaterThan(40);
  for (const band of [
    [184, 232],
    [304, 352],
  ] as [number, number][]) {
    expect(await farthest(page, scan, rendered, band)).toBeLessThan(20);
  }
  expect(await farthest(page, scan, pageJpeg(restored))).toBeLessThan(20);
});
test("PDF numérisé : sans pixels d’origine, la restitution le dit et redessine la valeur", async ({
  page,
}) => {
  test.setTimeout(240000);
  const { scan, copy } = await scannedCopy(page);
  // A vault exported with a passphrase holds no pixels.
  const vault = await exportVault(page);
  await page.reload();
  await button(page, "Décoder").click();
  await page.locator('input[accept=".plivoile"]').setInputFiles({
    name: "mission.plivoile",
    mimeType: "application/octet-stream",
    buffer: vault,
  });
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "reponse.pdf",
    mimeType: "application/pdf",
    buffer: copy,
  });
  await button(page, "Lancer le décodage").click();
  const [restored] = await download(page, "Enregistrer la restitution");
  await expect(page.getByRole("status")).toContainText(
    "1 valeur redessinée sans les pixels d’origine (« paul.durand@exemple.fr »)",
  );
  expect(layer(restored)).toContain("paul.durand@exemple.fr");
  expect(layer(restored)).not.toMatch(/\[\[EMAIL_/);
  // The value is drawn again over the code: the image is neither the copy
  // nor the scan.
  expect(
    await farthest(page, pageJpeg(copy), pageJpeg(restored)),
  ).toBeGreaterThan(40);
  expect(await farthest(page, scan, pageJpeg(restored))).toBeGreaterThan(20);
});
test("PDF au texte illisible : refus explicite après reconnaissance", async ({
  page,
}) => {
  test.setTimeout(180000);
  const input = page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]');
  await input.setInputFiles({
    name: "brouillon.pdf",
    mimeType: "application/pdf",
    buffer: await scanPdf(page, [], { noise: true }),
  });
  await expect(page.getByRole("status")).toContainText("texte reconnu", {
    timeout: 120000,
  });
  await expect(button(page, "Exporter la copie")).toHaveCount(0);
});
test("un marqueur inconnu bloque la restitution", async ({ page }) => {
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Retour").click();
  await button(page, "Décoder").click();
  await page.getByLabel("Texte", { exact: true }).fill("[[PER_000000000000]]");
  await button(page, "Lancer le décodage").click();
  await expect(page.getByRole("alert")).toContainText("inconnu");
  await expect(button(page, "Enregistrer la restitution")).toBeDisabled();
});
test("Décoder : la réponse, puis le coffre ; une mauvaise phrase n’ouvre rien", async ({
  page,
}) => {
  await button(page, "Essayer un exemple").click();
  const original = await page.getByLabel("Texte", { exact: true }).inputValue();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  const [copyFile] = await download(page, "Exporter la copie");
  const vault = await exportVault(page);
  await page.reload();
  await button(page, "Décoder").click();
  await expect(page.getByRole("heading", { name: "Décoder" })).toBeVisible();
  const decode = button(page, "Lancer le décodage");
  await expect(decode).toBeDisabled();
  await page.getByLabel("Texte", { exact: true }).fill(copyFile.toString());
  await page.getByRole("radio", { name: /Coffre exporté/ }).check();
  await expect(decode).toBeDisabled();
  await page.locator('input[accept=".plivoile"]').setInputFiles({
    name: "mission.plivoile",
    mimeType: "application/octet-stream",
    buffer: vault,
  });
  await expect(
    page.getByRole("radio", { name: /Coffre exporté/ }),
  ).toBeChecked();
  const phrase = page.getByLabel("Phrase secrète", { exact: true });
  await phrase.fill("une autre phrase fausse");
  await decode.click();
  await expect(page.getByRole("status")).toContainText(
    "Mot de passe incorrect",
  );
  await expect(button(page, "Enregistrer la restitution")).toHaveCount(0);
  await phrase.fill(secret);
  await decode.click();
  const [restored] = await download(page, "Enregistrer la restitution");
  expect(restored.toString()).toBe(original);
});
test("navigation au clavier, projets récents et réglages", async ({ page }) => {
  // The sidebar comes first in the tab order, its search field first.
  await page.keyboard.press("Tab");
  await expect(button(page, "Rechercher")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Accueil")).toBeFocused();
  await expect(button(page, "Accueil")).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Tab");
  await expect(button(page, "Documents")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Projets")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Journal")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Décoder")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Décoder" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(button(page, "Guides et aide")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Réglages")).toBeFocused();
  await page.keyboard.press("Enter");
  const theme = page.getByRole("group", { name: "Thème" });
  await expect(theme.getByRole("button", { name: "Clair" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await theme.getByRole("button", { name: "Sombre" }).click();
  await expect(page.locator(".app")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator(".app")).toHaveClass(/dark/);
  // An exported copy shows in the home page's recent projects.
  await expect(page.getByText("Aucun projet pour le moment")).toBeVisible();
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  await download(page, "Exporter la copie");
  await button(page, "Retour").click();
  const recent = button(page, "Ouvrir le projet : Texte collé");
  await expect(recent).toBeVisible();
  await recent.click();
  await expect(recent).toHaveAttribute("aria-current", "true");
});
test("le journal liste l’export sans aucune valeur du document", async ({
  page,
}) => {
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  await download(page, "Exporter la copie");
  await button(page, "Retour").click();
  await exportVault(page);
  await button(page, "Journal").click();
  await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();
  const rows = page.locator(".journal tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Coffre exporté");
  await expect(rows.nth(1)).toContainText("Copie exportée");
  await expect(rows.nth(1)).toContainText("Texte");
  await expect(rows.nth(1).locator("td").nth(4)).toHaveText(/^[1-9]\d*$/);
  const secrets = /Jean Martin|Horizon|example\.org|Orme SAS|2\s500\s000/;
  await expect(page.locator(".journal")).not.toContainText(secrets);
  const [csv] = await download(page, "Exporter en CSV");
  const text = csv.toString("utf8");
  expect(text).toMatch(/^\uFEFFDate;Action;Projet;Format;/);
  expect(text).toContain(";Copie exportée;Texte collé;Texte;");
  expect(text).toContain(";Coffre exporté;Texte collé;;");
  expect(text).not.toMatch(secrets);
});
test("un journal vide le dit et n’exporte rien", async ({ page }) => {
  await button(page, "Journal").click();
  await expect(page.getByText("Aucune activité pour l’instant.")).toBeVisible();
  await expect(button(page, "Exporter en CSV")).toBeDisabled();
  await expect(page.locator(".journal table")).toHaveCount(0);
});
test("les guides s’ouvrent au clavier, sans réseau", async ({ page }) => {
  const requests: string[] = [];
  const origin = new URL(page.url()).origin;
  page.on("request", (req) => {
    if (new URL(req.url()).origin !== origin) requests.push(req.url());
  });
  await button(page, "Guides et aide").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Guides et aide" }),
  ).toBeVisible();
  await expect(button(page, "Guides et aide")).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The guides follow the header buttons in the tab order.
  const first = page.locator(".guides summary").first();
  for (
    let i = 0;
    i < 12 && !(await first.evaluate((e) => e === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await expect(first).toHaveText("Premier projet");
  const body = page.locator("#guide-premier-projet .guide-body");
  await expect(body).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(body).toBeVisible();
  await page.keyboard.press("Tab");
  const second = page.locator(".guides summary").nth(1);
  await expect(second).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("#guide-envoyer .guide-body")).toContainText(
    "Copier la consigne pour l’IA",
  );
  await page.keyboard.press("Enter");
  await expect(page.locator("#guide-envoyer .guide-body")).toBeHidden();
  await expect(page.locator(".guides summary")).toHaveText([
    "Premier projet",
    "Envoyer une copie à l’IA avec la consigne",
    "Restituer une réponse et lire le rapport",
    "PDF numérisés : copie texte ou copie PDF",
    "Le connecteur MCP",
    "Sauvegarder le coffre",
  ]);
  const keys = page.getByRole("table");
  await expect(keys).toContainText(
    "Pendant la révision : ouvrir le récapitulatif avant export",
  );
  await expect(page.locator(".help a")).toHaveCount(0);
  expect(requests).toEqual([]);
});
test("Ctrl+K ouvre la recherche, filtre, navigue et rend le focus", async ({
  page,
}) => {
  const search = page.getByRole("dialog", { name: "Recherche" });
  const field = search.getByRole("combobox", { name: "Rechercher" });
  // From the keyboard: the search field takes the focus.
  await button(page, "Essayer un exemple").focus();
  await page.keyboard.press("Control+k");
  await expect(search).toBeVisible();
  await expect(field).toBeFocused();
  await expect(search.getByRole("option")).not.toHaveCount(0);
  // Accents and case ignored; arrows move, Enter opens.
  await field.fill("regl");
  const options = search.getByRole("option");
  await expect(options).toHaveCount(1);
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await field.fill("pro");
  await expect(search.getByRole("option", { name: "Projets" })).toBeVisible();
  await field.fill("Décoder");
  await page.keyboard.press("ArrowDown");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await field.fill("réglages");
  await page.keyboard.press("Enter");
  await expect(search).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Réglages" })).toBeVisible();
  await expect(button(page, "Réglages")).toHaveAttribute(
    "aria-current",
    "page",
  );
  // Tab stays in the dialog; Escape closes it and gives the focus back.
  await button(page, "Rechercher").click();
  await expect(field).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(field).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(button(page, "Rechercher")).toBeFocused();
  // A command can switch the theme.
  await page.keyboard.press("Control+k");
  await field.fill("thème sombre");
  await page.keyboard.press("Enter");
  await expect(page.locator(".app")).toHaveClass(/dark/);
});
test("une recherche sans résultat le dit, sans rien ouvrir", async ({
  page,
}) => {
  const home = page.getByRole("heading", { name: "Protéger un document" });
  await expect(home).toBeVisible();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Recherche" });
  await search.getByRole("combobox").fill("zzz introuvable");
  await expect(search.getByRole("option")).toHaveCount(0);
  await expect(search.getByRole("status")).toContainText("Aucun résultat");
  // Enter with nothing selected changes nothing.
  await page.keyboard.press("Enter");
  await expect(search).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(home).toBeVisible();
});
test("Documents liste les copies de tous les projets, triables, et la recherche les trouve", async ({
  page,
}) => {
  const documents = page.getByRole("button", { name: /^Documents/ });
  await documents.click();
  await expect(page.getByText("Aucun document pour l’instant")).toBeVisible();
  await button(page, "Accueil").click();
  // A copy from a named project, then one from pasted text.
  await button(page, "Projets").click();
  await page.getByLabel("Nom du nouveau projet").fill("Clôture Orme 2026");
  await button(page, "Nouveau projet").click();
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  await download(page, "Exporter la copie");
  await button(page, "Retour").click();
  await expect(documents).toHaveText(/^Documents\s*1$/);
  await documents.click();
  const rows = page.locator(".doc-table tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Texte collé");
  await expect(rows.first()).toContainText("Copie IA");
  await expect(rows.first()).toContainText("Clôture Orme 2026");
  await expect(rows.first()).toContainText("TXT");
  // A second project; the newest document comes first.
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Recherche" });
  await search.getByRole("combobox").fill("nouveau projet");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Nom du nouveau projet")).toBeFocused();
  await page.getByLabel("Nom du nouveau projet").fill("Audit Aulne");
  await page.keyboard.press("Enter");
  await page
    .getByLabel("Texte", { exact: true })
    .fill("Contact : a@example.org");
  await button(page, "Analyser").click();
  await download(page, "Exporter la copie");
  await button(page, "Retour").click();
  await expect(documents).toHaveText(/^Documents\s*2$/);
  await documents.click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Audit Aulne");
  const date = page.getByRole("columnheader", { name: "Date" });
  await expect(date).toHaveAttribute("aria-sort", "descending");
  // Sorted by project, A to Z then Z to A.
  const project = page.getByRole("columnheader", { name: "Projet" });
  await project.getByRole("button").click();
  await expect(project).toHaveAttribute("aria-sort", "ascending");
  await expect(date).toHaveAttribute("aria-sort", "none");
  await expect(rows.nth(0)).toContainText("Audit Aulne");
  await project.getByRole("button").click();
  await expect(project).toHaveAttribute("aria-sort", "descending");
  await expect(rows.nth(0)).toContainText("Clôture Orme 2026");
  // A kept copy downloads again from the list.
  const again = page.waitForEvent("download");
  await rows
    .nth(1)
    .getByRole("button", { name: "Télécharger la copie IA : Texte collé" })
    .click();
  const copy = await readFile(await (await again).path());
  expect(copy.toString()).toMatch(/^Contact : \[\[EMAIL_[0-9A-F]{12}\]\]$/);
  // The search finds a project by its title, accents ignored, and opens it.
  await page.keyboard.press("Control+k");
  await search.getByRole("combobox").fill("cloture");
  await expect(
    search.getByRole("option", { name: /Clôture Orme 2026/ }),
  ).toHaveCount(2);
  await search.getByRole("option", { name: /^Clôture Orme 2026/ }).click();
  await expect(page.getByText("Projet : Clôture Orme 2026")).toBeVisible();
});
test("une réponse d’IA aux codes reformulés est restituée avec un rapport", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  await button(page, "Copier la consigne pour l’IA").click();
  await expect(page.getByRole("status")).toContainText("Consigne copiée");
  const brief = await page.evaluate(() => navigator.clipboard.readText());
  expect(brief).toContain("à l’identique");
  expect(brief).not.toMatch(/\[\[[A-Z]+_[0-9A-F]{12}\]\]/);
  const [copyFile] = await download(page, "Exporter la copie");
  const codes = copyFile.toString().match(/\[\[[A-Z]+_[0-9A-F]{12}\]\]/g)!;
  const person = codes.find((c) => c.startsWith("[[PER_"))!;
  // The AI writes a new document: one code in bold without its brackets.
  const reply =
    "Synthèse pour **" + person.slice(2, -2) + "** : rendez-vous confirmé.";
  await button(page, "Retour").click();
  await button(page, "Décoder").click();
  await page.getByLabel("Texte", { exact: true }).fill(reply);
  await button(page, "Lancer le décodage").click();
  await expect(page.locator(".report")).toContainText(
    "1 code replacé par sa valeur d’origine, dont 1 que l’IA avait reformulé",
  );
  await expect(
    page.locator(".report summary").filter({ hasText: "valeurs envoyées" }),
  ).toContainText("n’apparaissent pas dans cette réponse");
  const [restored] = await download(page, "Enregistrer la restitution");
  expect(restored.toString()).toBe(
    "Synthèse pour **Jean Martin** : rendez-vous confirmé.",
  );
  // One digit changed: blocked, with the line to correct.
  await button(page, "Retour").click();
  await button(page, "Décoder").click();
  const near = person.slice(0, -3) + (person.at(-3) === "A" ? "B" : "A") + "]]";
  await page.getByLabel("Texte", { exact: true }).fill("Bonjour\n" + near);
  await button(page, "Lancer le décodage").click();
  await expect(page.getByRole("alert")).toContainText("Ligne 2");
  await expect(button(page, "Enregistrer la restitution")).toBeDisabled();
});
// Stand-in for the local hybrid worker: no Python, no model, no network.
// slow: never answers until cancelled.
type Engine = "ok" | "fails" | "absent" | "slow";
async function fakeEngine(page: Page, engine: Engine, device = false) {
  await page.addInitScript(
    ([engine, device]) => {
      const hit = (text: string, value: string, kind: string) => {
        const start = text.indexOf(value);
        return {
          start,
          end: start + value.length,
          kind,
          detector: "gliner-multi-v21",
          confidence: 0.9,
        };
      };
      const calls: string[] = [];
      const saved: Record<string, number[]> = {};
      let cancel = () => {};
      Object.assign(globalThis, {
        isTauri: true,
        engineCalls: calls,
        savedFiles: saved,
        __TAURI_INTERNALS__: {
          invoke: async (
            cmd: string,
            args: {
              text: string;
              name: string;
              bytes: number[];
              id: string;
              file: string;
              copies: string[];
            },
            options?: { headers: Record<string, string> },
          ) => {
            calls.push(cmd);
            // A file goes as raw bytes, what names it in the headers.
            if (args instanceof Uint8Array) {
              const { headers } = options!;
              const bytes = Array.from(args);
              args = {
                bytes,
                name: decodeURIComponent(headers["x-name"] ?? ""),
                id: headers["x-mission"],
                file: headers["x-file"],
              } as unknown as typeof args;
            }
            if (cmd === "device_vault_key") {
              if (!device) throw Error("indisponible");
              return Array.from({ length: 32 }, (_, i) => i * 7);
            }
            if (cmd === "save_copy") {
              const { saveGate } = globalThis as unknown as {
                saveGate?: () => Promise<boolean>;
              };
              if (saveGate && !(await saveGate())) return false;
              saved[args.name] = args.bytes;
              return true;
            }
            // Stand-in for the app data folder: survives a reload.
            const store = JSON.parse(
              localStorage.getItem("missions") ?? "{}",
            ) as Record<string, number[]>;
            const keep = () =>
              localStorage.setItem("missions", JSON.stringify(store));
            if (cmd === "missions_list")
              return Object.entries(store).filter(([k]) => !k.includes("/"));
            if (cmd === "mission_save") {
              store[args.id] = args.bytes;
              return keep();
            }
            if (cmd === "mission_delete") {
              delete store[args.id];
              for (const k of Object.keys(store))
                if (k.startsWith(args.id + "/")) delete store[k];
              return keep();
            }
            if (cmd === "mission_file_save") {
              store[args.id + "/" + args.file] = args.bytes;
              return keep();
            }
            if (cmd === "mission_file_read") {
              const kept = store[args.id + "/" + args.file];
              if (!kept) throw Error("Fichier introuvable.");
              return kept;
            }
            // Stand-in for the connector folder the MCP server reads.
            const linked = JSON.parse(
              localStorage.getItem("connector") ?? "{}",
            ) as Record<string, { copies: string[]; replies: string[] }>;
            const link = () =>
              localStorage.setItem("connector", JSON.stringify(linked));
            if (cmd === "connector_projects") return Object.keys(linked);
            if (cmd === "connector_server") return "C:\\Plivoile\\plivoile.exe";
            if (cmd === "connector_publish") {
              const replies = linked[args.id]?.replies ?? [];
              linked[args.id] = { copies: args.copies, replies };
              return link();
            }
            if (cmd === "connector_revoke") {
              delete linked[args.id];
              return link();
            }
            if (cmd === "connector_replies") {
              if (!linked[args.id]) throw Error("Projet non connecté.");
              return linked[args.id].replies.map((r, i) => [
                "reponse-" + (i + 1) + ".txt",
                r,
              ]);
            }
            if (cmd === "local_engine_expected") return engine !== "absent";
            if (cmd === "warm_local_engine") {
              if (engine === "fails") throw Error("indisponible");
              return null;
            }
            if (cmd === "cancel_local_analysis") return cancel();
            if (cmd !== "analyze_local") throw Error("indisponible");
            await new Promise((r) => {
              cancel = () => r(null);
              if (engine !== "slow") setTimeout(r, 400);
            });
            if (engine === "slow") throw Error("Analyse approfondie annulée.");
            if (engine !== "ok")
              throw Error("Le moteur NLP local est indisponible.");
            return {
              protocol_version: 1,
              offset_encoding: "utf16",
              detections: [hit(args.text, "Horizon", "ORG")],
            };
          },
        },
      });
    },
    [engine, device] as const,
  );
  await page.goto("/");
}
test("le moteur local complète les règles avant l’export", async ({ page }) => {
  await fakeEngine(page, "ok");
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await expect(page.getByRole("status")).toHaveText(
    "Analyse approfondie en cours…",
  );
  await expect(page.locator("#export-blockers")).toContainText(
    "Analyse approfondie en cours",
  );
  await expect(page.getByRole("status")).toHaveText(
    "Analyse approfondie terminée",
  );
  await expect(
    page.locator(".row .value", { hasText: "Horizon" }),
  ).toBeVisible();
  await expect(page.locator(".suggestion")).toHaveCount(0);
  await expect(button(page, "Exporter la copie")).toBeEnabled();
});
test("un moteur local indisponible exige une relecture confirmée", async ({
  page,
}) => {
  await fakeEngine(page, "fails");
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await expect(page.getByRole("status")).toContainText("Analyse partielle");
  await button(page, "Laisser visible").click();
  const exportButton = button(page, "Exporter la copie");
  await expect(exportButton).toBeDisabled();
  await page.getByLabel(/J’ai relu tout le document/).check();
  await expect(exportButton).toBeEnabled();
});
const calls = (page: Page) =>
  page.evaluate(
    () => (globalThis as unknown as { engineCalls: string[] }).engineCalls,
  );
test("le moteur local se prépare dès le lancement", async ({ page }) => {
  await fakeEngine(page, "ok");
  await expect.poll(() => calls(page)).toContain("warm_local_engine");
  await expect(page.getByText("Préparation du moteur local")).toHaveCount(0);
  await expect(page.getByText("Moteur local indisponible")).toHaveCount(0);
});
test("un moteur qui ne démarre pas est signalé avant l’import", async ({
  page,
}) => {
  await fakeEngine(page, "fails");
  await expect(page.getByRole("status")).toHaveText(
    "Moteur local indisponible : l’analyse se limitera aux règles, avec une relecture confirmée.",
  );
});
test("annuler l’analyse approfondie garde les règles et exige une relecture", async ({
  page,
}) => {
  await fakeEngine(page, "slow");
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await expect(page.getByRole("status")).toHaveText(
    "Analyse approfondie en cours…",
  );
  const cancel = button(page, "Annuler l’analyse");
  await cancel.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText(
    "Analyse partielle : analyse approfondie annulée, règles seules",
  );
  await expect(cancel).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await calls(page)).filter((c) => c === "warm_local_engine").length,
    )
    .toBe(2);
  expect(await calls(page)).toContain("cancel_local_analysis");
  await button(page, "Laisser visible").click();
  const exportButton = button(page, "Exporter la copie");
  await expect(exportButton).toBeDisabled();
  await page.getByLabel(/J’ai relu tout le document/).check();
  await expect(exportButton).toBeEnabled();
});
test("une version sans moteur local garde les règles seules", async ({
  page,
}) => {
  await fakeEngine(page, "absent");
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  await expect(button(page, "Exporter la copie")).toBeEnabled();
  await expect(page.getByRole("status")).toHaveCount(0);
  expect(await calls(page)).not.toContain("warm_local_engine");
});
test("l’enregistrement se voit, s’annule sans silence, et un second import s’enregistre", async ({
  page,
}) => {
  await fakeEngine(page, "ok", true);
  const text =
    "Le contrat Horizon est suivi par M. Jean Martin, téléphone 06 94 63\n06 61.";
  const open = async () => {
    await page.getByLabel("Texte", { exact: true }).fill(text);
    await button(page, "Analyser").click();
    await expect(page.getByRole("status")).toHaveText(
      "Analyse approfondie terminée",
    );
    await button(page, "Exporter la copie").click();
  };
  await open();
  await page.evaluate(() => {
    const scope = globalThis as unknown as {
      saveGate?: () => Promise<boolean>;
      answer: (saved: boolean) => void;
    };
    scope.saveGate = () =>
      new Promise<boolean>((resolve) => (scope.answer = resolve));
  });
  const answer = (saved: boolean) =>
    page.evaluate(
      (saved) =>
        (globalThis as unknown as { answer: (saved: boolean) => void }).answer(
          saved,
        ),
      saved,
    );
  await button(page, "Enregistrer la copie").click();
  const saving = button(page, "Enregistrement…");
  await expect(saving).toBeVisible();
  await expect(saving).toBeDisabled();
  await expect.poll(() => calls(page)).toContain("save_copy");
  await answer(false);
  await expect(page.getByText("Enregistrement annulé")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => {
    delete (globalThis as { saveGate?: unknown }).saveGate;
  });
  // The project now holds the wrapped number: it is hidden again, and the
  // vault is saved without any value twice.
  page.on("dialog", (d) => void d.accept());
  await button(page, "Retour").click();
  await open();
  await button(page, "Enregistrer la copie").click();
  await expect(page.getByText("Copie IA enregistrée")).toBeVisible();
  const files = await page.evaluate(
    () =>
      (globalThis as unknown as { savedFiles: Record<string, number[]> })
        .savedFiles,
  );
  expect(Buffer.from(files["copie.txt"]).toString()).not.toMatch(/06 94|06 61/);
});
test("sur cet ordinateur, la mission et son coffre restent dans l’historique", async ({
  page,
}) => {
  await fakeEngine(page, "ok", true);
  await button(page, "Essayer un exemple").click();
  const original = await page.getByLabel("Texte", { exact: true }).inputValue();
  await button(page, "Analyser").click();
  await expect(page.getByRole("status")).toHaveText(
    "Analyse approfondie terminée",
  );
  await expect(page.getByLabel(/Phrase secrète/)).toHaveCount(0);
  await button(page, "Exporter la copie").click();
  await button(page, "Enregistrer la copie").click();
  await expect(page.getByText("Copie IA enregistrée")).toBeVisible();
  const files = () =>
    page.evaluate(
      () =>
        (globalThis as unknown as { savedFiles: Record<string, number[]> })
          .savedFiles,
    );
  const copy = Buffer.from((await files())["copie.txt"]).toString();
  const stored = await page.evaluate(() => localStorage.getItem("missions"));
  expect(stored).not.toMatch(/Jean Martin|Orme SAS|Texte coll/);
  // Kept across a restart of the app, then restored from the history.
  await page.reload();
  await button(page, "Projets").click();
  await expect(
    page.getByText("ne quittent pas cet ordinateur", { exact: false }),
  ).toBeVisible();
  await button(page, "Restituer : Texte collé").click();
  await page.getByLabel("Texte", { exact: true }).fill(copy);
  await button(page, "Lancer le décodage").click();
  // The only copy of the project is already chosen for the comparison.
  await page.getByText("Comparer les montants et les dates").click();
  await expect(page.getByRole("checkbox", { name: /Copie 1 ·/ })).toBeChecked();
  await button(page, "Comparer la sélection").click();
  await expect(page.locator(".reply-comparison")).toContainText(
    "Copies lues : 1 sur 1.",
  );
  await expect(page.locator(".reply-comparison")).not.toContainText(
    "À vérifier",
  );
  await button(page, "Enregistrer la restitution").click();
  await expect(page.getByText("Restitution enregistrée")).toBeVisible();
  expect(Buffer.from((await files())["restitution.txt"]).toString()).toBe(
    original,
  );
  // An exported vault needs no phrase on this computer unless asked.
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  const exportVault = button(page, "Exporter le coffre : Texte collé");
  await exportVault.click();
  const protect = page.getByLabel("Protéger par une phrase secrète");
  await expect(protect).not.toBeChecked();
  await expect(page.getByLabel("Phrase secrète", { exact: true })).toHaveCount(
    0,
  );
  await button(page, "Sauvegarder le coffre").click();
  await expect(
    page.getByText("Coffre enregistré pour cet ordinateur"),
  ).toBeVisible();
  const vault = Buffer.from((await files())["mission.plivoile"]);
  expect(vault.toString("latin1")).toMatch(/^PLIVOILE2/);
  expect(vault.toString("latin1")).not.toContain("Jean Martin");
  await exportVault.click();
  await protect.check();
  const save = button(page, "Sauvegarder le coffre");
  await expect(save).toBeDisabled();
  await page.getByLabel("Phrase secrète", { exact: true }).fill(secret);
  await save.click();
  await expect(page.getByText("chiffré par la phrase secrète")).toBeVisible();
  expect(
    Buffer.from((await files())["mission.plivoile"]).toString("latin1"),
  ).toMatch(/^PLIVOILE1/);
  // A deleted mission is gone after a restart.
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /^Supprimer/ }).click();
  await page.reload();
  await button(page, "Projets").click();
  await expect(page.getByText("Aucun projet", { exact: false })).toBeVisible();
});
test("un projet garde ses documents, leurs fichiers et son statut", async ({
  page,
}) => {
  await fakeEngine(page, "ok", true);
  const files = () =>
    page.evaluate(
      () =>
        (globalThis as unknown as { savedFiles: Record<string, number[]> })
          .savedFiles,
    );
  async function protect() {
    await button(page, "Essayer un exemple").click();
    await button(page, "Analyser").click();
    await expect(page.getByRole("status")).toHaveText(
      "Analyse approfondie terminée",
    );
    await button(page, "Exporter la copie").click();
    await button(page, "Enregistrer la copie").click();
    await expect(page.getByText("Copie IA enregistrée")).toBeVisible();
    const copy = Buffer.from((await files())["copie.txt"]).toString();
    await button(page, "Retour").click();
    return copy;
  }
  await button(page, "Projets").click();
  await page.getByLabel("Nom du nouveau projet").fill("Clôture Orme 2026");
  await button(page, "Nouveau projet").click();
  await expect(page.getByText("Projet : Clôture Orme 2026")).toBeVisible();
  const first = await protect();
  // A second document shares the project's vault: same value, same code.
  await button(page, "Projets").click();
  await button(page, "Ajouter un document : Clôture Orme 2026").click();
  expect(await protect()).toBe(first);
  await button(page, "Projets").click();
  await expect(page.locator(".missions > li")).toHaveCount(1);
  await expect(page.locator(".missions")).toContainText(
    "2 copies · 0 restitution",
  );
  const stored = await page.evaluate(() => localStorage.getItem("missions"));
  expect(stored).not.toMatch(/Jean Martin|Orme|Texte coll/);
  // After a restart, a kept copy downloads again, identical.
  await page.reload();
  await button(page, "Projets").click();
  await page
    .getByRole("button", { name: "Télécharger la copie IA : Texte collé" })
    .first()
    .click();
  await expect
    .poll(async () =>
      Buffer.from((await files())["copie.txt"] ?? []).toString(),
    )
    .toBe(first);
  await button(page, "Renommer : Clôture Orme 2026").click();
  await page.getByLabel("Nouveau nom : Clôture Orme 2026").fill("Clôture 2026");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: /Clôture 2026/ }),
  ).toBeVisible();
  await button(page, "Marquer terminé : Clôture 2026").click();
  await expect(page.locator(".missions .state")).toHaveText("Terminé");
  await expect(button(page, "Ajouter un document : Clôture 2026")).toHaveCount(
    0,
  );
  // An altered file is refused, never handed out.
  await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("missions")!) as Record<
      string,
      number[]
    >;
    for (const k of Object.keys(store))
      if (k.includes("/")) store[k][store[k].length - 1] ^= 1;
    localStorage.setItem("missions", JSON.stringify(store));
  });
  await page
    .getByRole("button", { name: "Télécharger la copie IA : Texte collé" })
    .first()
    .click();
  await expect(page.getByRole("alert")).toContainText("endommagé");
});
test("un projet connecté expose ses seules copies et restitue la réponse de l’IA", async ({
  page,
}) => {
  await fakeEngine(page, "ok", true);
  page.on("dialog", (d) => void d.accept());
  await button(page, "Projets").click();
  await page.getByLabel("Nom du nouveau projet").fill("Bilan Orme");
  await button(page, "Nouveau projet").click();
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await expect(page.getByRole("status")).toHaveText(
    "Analyse approfondie terminée",
  );
  await button(page, "Exporter la copie").click();
  await button(page, "Enregistrer la copie").click();
  await expect(page.getByText("Copie IA enregistrée")).toBeVisible();
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  await button(page, "Connecter à une IA : Bilan Orme").click();
  await expect(button(page, "Partager la sélection")).toBeDisabled();
  await page.getByText("Vérifier le texte de la copie 1").click();
  await expect(page.locator(".connector pre")).toContainText("[[");
  await page.getByLabel("Partager la copie 1").check();
  await button(page, "Partager la sélection").click();
  await expect(page.locator(".connector")).toContainText("Connecté");
  await expect(page.locator(".connector pre")).toContainText("--mcp");
  const published = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("connector")!) as Record<
        string,
        { copies: string[] }
      >,
  );
  const [copies] = Object.values(published).map((p) => p.copies);
  expect(copies).toHaveLength(1);
  expect(copies[0]).toMatch(/\[\[PER_[0-9A-F]{12}\]\]/);
  expect(copies[0]).not.toMatch(/Jean Martin|Orme|Bilan|Texte coll/);
  // A second copy must not be published just by opening the summary.
  await button(page, "Ajouter un document : Bilan Orme").click();
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await expect(page.getByRole("status")).toHaveText(
    "Analyse approfondie terminée",
  );
  await button(page, "Exporter la copie").click();
  await expect(page.getByRole("dialog")).toContainText("Projet connecté.");
  await button(page, "Enregistrer la copie").click();
  await expect(page.getByText("Copie IA enregistrée")).toBeVisible();
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("connector")!)),
  ).toEqual(published);
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  await expect(page.locator(".missions")).toContainText(
    "2 copies · 0 restitution",
  );
  // The AI deposits a reply that keeps the codes; the app restores it.
  const code = copies[0].match(/\[\[PER_[0-9A-F]{12}\]\]/)![0];
  await page.evaluate(
    (reply) => {
      const all = JSON.parse(localStorage.getItem("connector")!) as Record<
        string,
        { replies: string[] }
      >;
      for (const p of Object.values(all)) p.replies.push(reply);
      localStorage.setItem("connector", JSON.stringify(all));
    },
    "Bilan signé par " + code + ". Total : 987,65 €.",
  );
  await page.reload();
  await button(page, "Projets").click();
  await button(page, "Restituer la réponse reponse-1.txt : Bilan Orme").click();
  await expect(
    page.getByText("Bilan signé par Jean Martin. Total : 987,65 €."),
  ).toBeVisible();
  const compare = page.getByText("Comparer les montants et les dates", {
    exact: true,
  });
  await compare.focus();
  await page.keyboard.press("Enter");
  // Two copies: nothing is chosen for the reader.
  await expect(button(page, "Comparer la sélection")).toBeDisabled();
  const firstCopy = page.getByRole("checkbox", { name: /Copie 1 ·/ });
  await firstCopy.focus();
  await page.keyboard.press("Space");
  await button(page, "Comparer la sélection").click();
  await expect(page.locator(".reply-comparison [role=status]")).toContainText(
    "Montant · 987,65 €",
  );
  const see = button(page, "Voir « 987,65 € » dans la réponse");
  await see.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => CSS.highlights.size))
    .toBeGreaterThan(0);
  await expect(page.getByRole("region", { name: "Livrable" })).toContainText(
    "987,65 €",
  );
  await firstCopy.uncheck();
  await expect(page.locator(".reply-comparison [role=status]")).toHaveCount(0);
  // Disconnecting removes everything published for the project.
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  await button(page, "Déconnecter de l’IA : Bilan Orme").click();
  await expect(page.locator(".connector")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("connector"))).toBe(
    "{}",
  );
});
test("le bouton de choix du coffre garde son icône sur la même ligne", async ({
  page,
}) => {
  await button(page, "Coffre 0").click();
  const pick = page.locator(".filebutton");
  const box = await pick.boundingBox();
  expect(box?.height).toBeLessThanOrEqual(34);
});
// Long enough to scroll; each address shows as a shorter label in the copy.
const longNote = Array.from(
  { length: 90 },
  (_, i) =>
    `Paragraphe ${i + 1} : écrire à contact.dossier${i + 1}@cabinet-fictif.fr pour la revue du dossier annuel, puis classer la réponse.`,
).join("\n\n");
// Source offset of the text at the top of a sheet.
const topOffset = (sheet: import("@playwright/test").Locator) =>
  sheet.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const x = box.left + parseFloat(getComputedStyle(el).paddingLeft) + 2;
    const caret = document.caretRangeFromPoint(x, box.top + 2);
    const segment = caret?.startContainer.parentElement?.closest("[data-at]");
    if (!caret || !segment || !el.contains(segment)) return -1;
    const at = Number(segment.getAttribute("data-at"));
    return segment.hasAttribute("data-plain") ? at + caret.startOffset : at;
  });
const synced = (page: Page) =>
  page.evaluate(() => {
    const h = CSS.highlights.get("plivoile-sync");
    return h ? [...h].map((r) => r.toString()).join("") : "";
  });
test("côte à côte, défilement et sélection suivent dans les deux volets", async ({
  page,
}) => {
  await page.getByLabel("Texte", { exact: true }).fill(longNote);
  await button(page, "Analyser").click();
  const [left, right] = [
    page.locator(".sheet").first(),
    page.locator(".sheet").nth(1),
  ];
  await expect(right.locator(".pill").first()).toBeVisible();
  // Scrolling one sheet brings the same passage to the top of the other,
  // although the labels are shorter than the addresses they replace.
  for (const [from, to] of [
    [left, right],
    [right, left],
  ]) {
    await from.evaluate((el) => {
      el.scrollTop = el.scrollHeight * 0.55;
    });
    await expect
      .poll(async () =>
        Math.abs((await topOffset(from)) - (await topOffset(to))),
      )
      .toBeLessThan(120);
  }
  expect(await right.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  // A word selected in the original is highlighted in the copy.
  await left.evaluate((el) => {
    const segment = [...el.querySelectorAll("[data-plain]")].find((s) =>
      s.textContent!.includes("Paragraphe 40 "),
    )!;
    const text = segment.firstChild!;
    const start = text.textContent!.indexOf("revue");
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, start + "revue".length);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  await expect.poll(() => synced(page)).toBe("revue");
  // A selection across an address shows its label whole in the copy.
  await left.evaluate((el) => {
    const mark = el.querySelector("mark.prot")!;
    const range = document.createRange();
    range.setStart(mark.firstChild!, 3);
    range.setEnd(mark.firstChild!, 8);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  });
  await expect.poll(() => synced(page)).toMatch(/^E-mail/);
  // A click on a label in the copy shows the address in the original.
  await page.evaluate(() => getSelection()!.removeAllRanges());
  const pill = right.locator(".pill").nth(5);
  await pill.scrollIntoViewIfNeeded();
  await pill.click();
  await expect
    .poll(() => synced(page))
    .toBe("contact.dossier6@cabinet-fictif.fr");
  // Elsewhere, a click clears it; one view alone has nothing to link.
  await page.locator(".sheet").first().locator("[data-plain]").first().click();
  await expect.poll(() => synced(page)).toBe("");
  await button(page, "Original").click();
  await expect(page.locator(".sheet")).toHaveCount(1);
});
// Presses Tab (or Maj+Tab) until the element has the focus.
async function tabTo(
  page: Page,
  target: import("@playwright/test").Locator,
  back = false,
) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
  }
  await expect(target).toBeFocused();
}
test("réglages de détection au clavier : catégories et dictionnaire", async ({
  page,
}) => {
  await tabTo(page, button(page, "Réglages"));
  await page.keyboard.press("Enter");
  await tabTo(page, button(page, "Général"));
  await expect(button(page, "Général")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Tab");
  await expect(button(page, "Détection")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "Détection")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.getByText("Réversible")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Catégories pseudonymisées 15/15" }),
  ).toBeVisible();
  // E-mails left out: signalled at the review, not masked.
  const emails = page.getByRole("checkbox", { name: /^E-mails/ });
  await tabTo(page, emails);
  await page.keyboard.press("Space");
  await expect(emails).not.toBeChecked();
  await expect(
    page.getByRole("heading", { name: "Catégories pseudonymisées 14/15" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(
    "E-mails : signalées seulement.",
  );
  // A dictionary value, then the same one again: refused.
  const always = page.getByLabel("Valeur à toujours masquer");
  await tabTo(page, always);
  await page.keyboard.type("Horizon");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("list", { name: "Valeurs toujours masquées" }),
  ).toContainText("Horizon");
  await page.keyboard.type("HORIZON");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "Cette valeur est déjà toujours masquée.",
  );
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  const never = page.getByLabel("Valeur à laisser visible");
  await tabTo(page, never);
  await page.keyboard.type("Orme SAS");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("list", { name: "Valeurs jamais masquées" }),
  ).toContainText("Orme SAS");
  await expect(page.getByRole("alert")).toHaveCount(0);
  // The analysis follows the settings.
  await tabTo(page, button(page, "Accueil"), true);
  await page.keyboard.press("Enter");
  await tabTo(page, button(page, "Essayer un exemple"));
  await page.keyboard.press("Enter");
  await tabTo(page, button(page, "Analyser"));
  await page.keyboard.press("Enter");
  await expect(page.getByText("2 protégées")).toBeVisible();
  await expect(
    page.locator(".row .value", { hasText: "Horizon" }),
  ).toBeVisible();
  await expect(page.locator(".row .value", { hasText: "Orme" })).toHaveCount(0);
  await expect(
    page.getByText("« jean.martin@example.org » est peut-être sensible"),
  ).toBeVisible();
  await expect(page.locator(".suggestion")).toContainText(
    "Catégorie « E-mail »",
  );
  await expect(button(page, "Exporter la copie")).toBeDisabled();
  await page.keyboard.press("Control+Enter");
  const protect = page.getByLabel("Protéger « jean.martin@example.org »");
  await expect(protect).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("3 protégées")).toBeVisible();
  await expect(page.locator(".suggestion")).toHaveCount(0);
  await expect(button(page, "Exporter la copie")).toBeEnabled();
});

test("profils métier au clavier : un profil règle les catégories", async ({
  page,
}) => {
  await tabTo(page, button(page, "Réglages"));
  await page.keyboard.press("Enter");
  await tabTo(page, button(page, "Détection"));
  await page.keyboard.press("Enter");
  const strict = page.getByRole("radio", { name: /^Protection renforcée/ });
  const custom = page.getByRole("radio", { name: /^Personnalisé/ });
  await expect(strict).toBeChecked();
  await expect(custom).toBeDisabled();
  // The arrow keys move through the profiles, as in any radio group.
  await tabTo(page, strict);
  await page.keyboard.press("ArrowDown");
  const accounting = page.getByRole("radio", { name: /^Expertise comptable/ });
  await expect(accounting).toBeChecked();
  await expect(page.getByRole("status")).toHaveText(
    "Profil « Expertise comptable » appliqué.",
  );
  await expect(
    page.getByRole("heading", { name: "Catégories pseudonymisées 13/15" }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /^Références/ }),
  ).not.toBeChecked();
  // A category changed by hand: the choice becomes custom.
  const emails = page.getByRole("checkbox", { name: /^E-mails/ });
  await tabTo(page, emails);
  await page.keyboard.press("Space");
  await expect(custom).toBeChecked();
  await expect(accounting).not.toBeChecked();
  await tabTo(page, button(page, "Tout pseudonymiser"));
  await page.keyboard.press("Enter");
  await expect(strict).toBeChecked();
});

test("sans clé Windows, un dictionnaire existant bloque l’analyse sans être effacé", async ({
  page,
}) => {
  await page.evaluate(() =>
    localStorage.setItem("detection-dictionary", "sealed"),
  );
  await page.reload();
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await expect(page.getByText(/Clé Windows indisponible/)).toBeVisible();
  await expect(button(page, "Exporter la copie")).toHaveCount(0);
  await button(page, "Réglages").click();
  await button(page, "Détection").click();
  await expect(page.getByRole("checkbox", { name: /^E-mails/ })).toBeDisabled();
  await expect(page.getByLabel("Valeur à toujours masquer")).toBeDisabled();
  await expect(button(page, "Vider le dictionnaire")).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("detection-dictionary")),
  ).toBe("sealed");
});

test("une variante résiduelle est protégée d’office avant l’export", async ({
  page,
}) => {
  await page
    .getByLabel("Texte", { exact: true })
    .fill("référence boréaliste puis borealiste");
  await button(page, "Analyser").click();
  await page.getByLabel("Valeur à protéger").fill("boréaliste");
  await button(page, "Ajouter").click();
  // One click: the variant is protected, then the export goes on.
  const [copy] = await download(page, "Exporter la copie");
  expect(copy.toString()).not.toMatch(/bor[ée]aliste/);
});

test("une valeur dans un mot plus long n’est ni remplacée ni bloquante", async ({
  page,
}) => {
  await page
    .getByLabel("Texte", { exact: true })
    .fill("Le Boréal arrive à Quiberon. boréales en vue.");
  await button(page, "Analyser").click();
  for (const value of ["Quiberon", "Boréal"]) {
    await page.getByLabel("Valeur à protéger").fill(value);
    await button(page, "Ajouter").click();
  }
  const [copy] = await download(page, "Exporter la copie");
  expect(copy.toString()).toContain("boréales en vue");
  expect(copy.toString()).not.toMatch(/Boréal |Quiberon/);
});

test("une valeur lisible collée à une majuscule bloque toujours l’export", async ({
  page,
}) => {
  let downloads = 0;
  page.on("download", () => downloads++);
  await page
    .getByLabel("Texte", { exact: true })
    .fill("Le Boréal arrive à Quiberon. Voir BORÉALES.");
  await button(page, "Analyser").click();
  for (const value of ["Quiberon", "Boréal"]) {
    await page.getByLabel("Valeur à protéger").fill(value);
    await button(page, "Ajouter").click();
  }
  await button(page, "Exporter la copie").click();
  const alert = page.locator(".export-failure");
  await expect(alert).toBeFocused();
  await expect(alert).toContainText("lisible dans un mot ou un passage voisin");
  await alert.getByRole("button", { name: "Laisser visible" }).click();
  await expect(alert).toHaveCount(0);
  const [copy] = await download(page, "Exporter la copie");
  expect(copy.toString()).toContain("Le Boréal arrive");
  expect(downloads).toBe(1);
});

test("les variantes exactes sont protégées même si une autre valeur bloque", async ({
  page,
}) => {
  await page
    .getByLabel("Texte", { exact: true })
    .fill("Le Boréal arrive à Quiberon. Voir BORÉALES. Retour à quiberon.");
  await button(page, "Analyser").click();
  for (const value of ["Quiberon", "Boréal"]) {
    await page.getByLabel("Valeur à protéger").fill(value);
    await button(page, "Ajouter").click();
  }
  await button(page, "Exporter la copie").click();
  // The variant is protected on its own; only the value inside a longer
  // word is left to the user.
  const alert = page.locator(".export-failure");
  await expect(alert).toBeFocused();
  await expect(alert).toContainText("Une valeur protégée reste lisible");
  await expect(alert.getByRole("listitem")).toHaveCount(1);
  await expect(alert).toContainText("« Boréal »");
  await alert.getByRole("button", { name: "Laisser visible" }).click();
  const [copy] = await download(page, "Exporter la copie");
  expect(copy.toString()).not.toMatch(/quiberon/i);
});

test("le récapitulatif attend la confirmation et recalcule les choix au clavier", async ({
  page,
}) => {
  let downloads = 0;
  page.on("download", () => downloads++);
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "Laisser visible").click();
  const start = button(page, "Exporter la copie");
  await start.focus();
  await page.keyboard.press("Control+Enter");
  const modal = page.getByRole("dialog", {
    name: "Récapitulatif de confidentialité",
  });
  await expect(modal.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(modal.getByText("Analyse par règles seules")).toBeVisible();
  await expect(modal.locator("dd")).toHaveText(["1", "1", "1"]);
  const jump = modal.getByRole("button", {
    name: "Valeurs en clair · Voir dans la copie",
  });
  await jump.focus();
  await page.keyboard.press("Enter");
  await expect(modal.locator("mark")).toHaveText("Horizon");
  const back = modal.getByRole("button", { name: "Retour au récapitulatif" });
  await expect(back).toBeFocused();
  await back.click();
  await expect(jump).toBeFocused();
  // The summary names no value; the copy beside it shows what leaves.
  await expect(modal.locator(".export-side")).not.toContainText("Horizon");
  await expect(modal.locator(".export-preview")).toContainText(
    "Le contrat Horizon a été renouvelé",
  );
  await page.keyboard.press("Control+k");
  await page.keyboard.press("Control+Enter");
  await expect(modal).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(start).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(downloads).toBe(0);
  await page.getByLabel("Valeur à protéger").fill("Horizon");
  await button(page, "Ajouter").click();
  await start.click();
  await expect(modal.locator("dd").first()).toHaveText("0");
  await button(page, "Revenir à la révision").click();
  await expect(start).toBeFocused();
  expect(downloads).toBe(0);
  await start.click();
  await expect(modal.getByRole("heading", { level: 2 })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Montants · Voir dans la copie")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Dates · Voir dans la copie")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Revenir à la révision")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(button(page, "Enregistrer la copie")).toBeFocused();
  const file = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  await file;
  expect(downloads).toBe(1);
});

test("les autres formes d’une personne protégée sont proposées, liées et restituées telles quelles", async ({
  page,
}) => {
  const original =
    "Rapport de mission pour M. Gaston Pellerin et M. Paul Martin.\n" +
    "Le dossier est suivi par PELLERIN Gaston et visé par G. Pellerin.\n" +
    "Copie : Pellerin. Martin relira, en martin-pêcheur.";
  await page.getByLabel("Texte", { exact: true }).fill(original);
  await button(page, "Analyser").click();
  const list = page.locator(".checklist");
  const group = list.getByRole("group", {
    name: /Autres formes des personnes protégées/,
  });
  await expect(group).toBeVisible();
  const box = (value: string) =>
    group
      .getByRole("listitem")
      .filter({ hasText: value })
      .getByRole("checkbox");
  // Unambiguous forms are ticked; a surname that is also a word is not.
  for (const value of ["PELLERIN Gaston", "Pellerin"])
    await expect(box(value).first()).toBeChecked();
  const martin = group.getByRole("listitem").filter({ hasText: /^Martin/ });
  await expect(martin.getByRole("checkbox")).not.toBeChecked();
  await expect(martin).toContainText("aussi un mot ou un prénom courant");
  await expect(group).toContainText("Autre forme de Personne 1");
  await list.getByRole("button", { name: /^Appliquer/ }).click();
  await expect(list).toHaveCount(0);
  const [copyFile] = await download(page, "Exporter la copie");
  const copy = copyFile.toString();
  expect(copy).not.toMatch(/pellerin/i);
  // The forms of one person share the family of its code.
  const family = (line: string) =>
    line.match(/\[\[[A-Z]+_([0-9A-F]{8})[0-9A-F]{4}\]\]/)![1];
  const [first, second, third] = copy.split("\n");
  expect(family(second)).toBe(family(first));
  expect(family(third)).toBe(family(first));
  expect(copy).toContain("Martin relira");
  await button(page, "Retour").click();
  await button(page, "Projets").click();
  await button(page, "Restituer : Texte collé").click();
  await page.getByLabel("Texte", { exact: true }).fill(copy);
  await button(page, "Lancer le décodage").click();
  const [back] = await download(page, "Enregistrer la restitution");
  expect(back.toString()).toBe(original);
});

test("un nom partagé par plusieurs personnes reste lisible dans la liste", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 900 });
  await page
    .getByLabel("Texte", { exact: true })
    .fill(
      "Présents : M. Gaston Pellerin, M. Yannick Kerbrat, Mme Soizic Kerbrat et M. Loïc Kerbrat.\n" +
        "Le dossier KERBRAT est clos. Visa : Pellerin.",
    );
  await button(page, "Analyser").click();
  const group = page.locator(".checklist").getByRole("group", {
    name: /Autres formes des personnes protégées/,
  });
  const item = group.getByRole("listitem").filter({ hasText: /^KERBRAT/ });
  await expect(item).toContainText(
    "Commun à 3 personnes protégées : Personne 2, Personne 3 et 1 autre",
  );
  await expect(item).not.toContainText(" ou de ");
  // The note sits under the value: the name keeps its width.
  const value = await item.locator(".value").boundingBox();
  const note = await item.locator(".note").boundingBox();
  expect(value!.height).toBeLessThan(30);
  expect(note!.y).toBeGreaterThan(value!.y);
});

test("une autre forme laissée de côté reste visible si l’utilisateur le choisit", async ({
  page,
}) => {
  await page
    .getByLabel("Texte", { exact: true })
    .fill("Note de Gaston Pellerin.\nVisa : PELLERIN Gaston.");
  await button(page, "Analyser").click();
  await page.getByLabel("Valeur à protéger").fill("Gaston Pellerin");
  await button(page, "Ajouter").click();
  const card = page.locator(".suggestion");
  await expect(card).toContainText(
    "« PELLERIN Gaston » est peut-être sensible",
  );
  await expect(card).toContainText("Autre forme de Personne 1");
  await card.getByRole("button", { name: "Laisser visible" }).click();
  // The first name the rules met is settled the same way.
  await expect(card).toContainText("« Gaston » est peut-être sensible");
  await card.getByRole("button", { name: "Laisser visible" }).click();
  const [copy] = await download(page, "Exporter la copie");
  expect(copy.toString()).toContain("Visa : PELLERIN Gaston.");
  expect(copy.toString()).not.toContain("Gaston Pellerin");
});

// A Word file whose link shows a neutral text and points to an e-mail
// address that the review never shows: only the recheck of the copy sees it.
async function linkedWord() {
  const parts = unzipSync(
    new Uint8Array(
      await word([
        [{ text: "M. Jean Martin, " }, { text: "écrire au cabinet" }],
      ]).arrayBuffer(),
    ),
  );
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  parts["word/document.xml"] = strToU8(
    strFromU8(parts["word/document.xml"])
      .replace("<w:document ", `<w:document xmlns:r="${rel}" `)
      .replace(
        /(<w:r><w:rPr><\/w:rPr><w:t xml:space="preserve">écrire au cabinet<\/w:t><\/w:r>)/,
        '<w:hyperlink r:id="rId7">$1</w:hyperlink>',
      ),
  );
  parts["word/_rels/document.xml.rels"] = strToU8(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Type="${rel}/hyperlink" Target="mailto:contact@cabinet-exemple.invalid" TargetMode="External"/></Relationships>`,
  );
  return Buffer.from(zipSync(parts));
}

test("la revérification bloque un e-mail caché dans un lien, puis le protège", async ({
  page,
}) => {
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "lien.docx",
    mimeType: "application/octet-stream",
    buffer: await linkedWord(),
  });
  await button(page, "Exporter la copie").click();
  const alert = page.locator(".export-failure");
  await expect(alert).toBeFocused();
  await expect(alert).toContainText(
    "Revérification de la copie : les règles retrouvent 1 adresse e-mail en clair",
  );
  await expect(alert).toContainText("« contact@cabinet-exemple.invalid »");
  await expect(alert).toContainText("hors du texte affiché");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Protected, the export starts again by itself.
  const saved = page.waitForEvent("download");
  await alert.getByRole("button", { name: "Protéger", exact: true }).click();
  await expect(page.locator(".privacy-check").last()).toContainText(
    "Copie revérifiée",
  );
  await button(page, "Enregistrer la copie").click();
  const docx = await readFile(await (await saved).path());
  const out = unzipSync(docx);
  const rels = strFromU8(out["word/_rels/document.xml.rels"]);
  expect(rels).toMatch(/mailto:\[\[EMAIL_[0-9A-F]{12}\]\]/);
  expect(strFromU8(out["word/document.xml"])).not.toMatch(/Jean|Martin/);
});

test("la revérification accepte un faux positif laissé visible", async ({
  page,
}) => {
  await page.locator('input[accept=".txt,.docx,.xlsx,.pdf"]').setInputFiles({
    name: "lien.docx",
    mimeType: "application/octet-stream",
    buffer: await linkedWord(),
  });
  await button(page, "Exporter la copie").click();
  const alert = page.locator(".export-failure");
  await expect(alert).toBeFocused();
  await alert.getByRole("button", { name: "Laisser visible" }).click();
  await expect(alert).toContainText("Relancez l’export");
  const [docx] = await download(page, "Exporter la copie");
  const rels = strFromU8(unzipSync(docx)["word/_rels/document.xml.rels"]);
  expect(rels).toContain("mailto:contact@cabinet-exemple.invalid");
});

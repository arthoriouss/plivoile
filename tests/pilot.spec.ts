import { test, expect, type Page } from "@playwright/test";
import { zipSync, strToU8, unzipSync, strFromU8 } from "fflate";
import { readFile } from "node:fs/promises";
import { word } from "../src/documents";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function download(page: Page, name: string) {
  const downloading = page.waitForEvent("download");
  await button(page, name).click();
  return readFile(await (await downloading).path());
}
test.beforeEach(async ({ page }) => {
  await page.goto("/");
});
test("un aller-retour avec ajout manuel, sauvegarde puis réouverture", async ({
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
  await expect(button(page, "Enregistrer la copie")).toBeDisabled();
  await page.getByLabel("Valeur à protéger").fill("Horizon");
  await button(page, "Ajouter").click();
  await button(page, "Copie IA").click();
  if (process.env.PLIVOILE_CAPTURE === "1")
    await page.screenshot({
      path: "docs/revision.png",
      animations: "disabled",
    });
  await page.getByLabel(/J’ai vérifié/).check();
  const copy = (await download(page, "Enregistrer la copie")).toString();
  expect(copy).not.toMatch(/Jean Martin|Horizon|example\.org|Orme SAS/);
  await page.getByRole("button", { name: /Coffre/ }).click();
  await page.getByLabel(/Mot de passe/).fill("douze lettres de test");
  const vault = await download(page, "Sauvegarder le coffre");
  await page.reload();
  await button(page, "Restituer").click();
  await button(page, "Ouvrir un coffre").click();
  await page.locator('input[accept=".plivoile"]').setInputFiles({
    name: "mission.plivoile",
    mimeType: "application/octet-stream",
    buffer: vault,
  });
  await page.getByLabel(/Mot de passe/).fill("douze lettres de test");
  await button(page, "Déverrouiller").click();
  await page
    .getByLabel("Texte", { exact: true })
    .fill(copy + "\nConclusion proposée.");
  await button(page, "Vérifier").click();
  await button(page, "Restitution").click();
  await page.getByLabel(/J’ai vérifié/).check();
  expect((await download(page, "Enregistrer la restitution")).toString()).toBe(
    original + "\nConclusion proposée.",
  );
  expect(requests).toEqual([]);
});
test("Word multi-fragments, métadonnées écartées et styles voisins conservés", async ({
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
  parts["docProps/core.xml"] = strToU8("Jean Martin");
  const load = async () =>
    page.locator('input[accept=".txt,.docx"]').setInputFiles({
      name: "original.docx",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(zipSync(parts)),
    });
  await load();
  await button(page, "Copie IA").click();
  await page.getByLabel(/J’ai vérifié/).check();
  const out = unzipSync(await download(page, "Enregistrer la copie"));
  const xml = strFromU8(out["word/document.xml"]);
  expect(xml).toContain("[[PER_");
  expect(xml).not.toMatch(/Jean|Martin/);
  expect(xml).toContain("<w:i/>");
  expect(out["docProps/core.xml"]).toBeUndefined();
  await button(page, "← Retour").click();
  parts["word/media/image.png"] = new Uint8Array([0]);
  await load();
  await expect(page.getByRole("status")).toContainText("complexe");
});
test("un marqueur inconnu bloque la restitution", async ({ page }) => {
  await button(page, "Essayer un exemple").click();
  await button(page, "Analyser").click();
  await button(page, "← Retour").click();
  await button(page, "Restituer").click();
  await page.getByLabel("Texte", { exact: true }).fill("[[PER_000000000000]]");
  await button(page, "Vérifier").click();
  await expect(page.getByRole("alert")).toContainText("inconnu");
  await expect(button(page, "Enregistrer la restitution")).toBeDisabled();
});

import { it, expect } from "vitest";
import { strToU8, unzipSync, zipSync } from "fflate";
import { verifyCopy, word } from "./documents";
import { makeEntry } from "./engine";

async function refusesResidual(check: Promise<unknown>) {
  return check.then(
    () => false,
    (e: unknown) => e instanceof Error && /subsiste/.test(e.message),
  );
}
it("rejects active values in secondary XML even when the preview matches", async () => {
  const entry = makeEntry("Groupe Alvéole", "LIBRE");
  const original = word([[{ text: entry.token }]]);
  const files = unzipSync(new Uint8Array(await original.arrayBuffer()));
  for (const value of [entry.value, "GROUPE ALVEOLE"]) {
    files["docProps/custom.xml"] = strToU8(
      "<properties><property>" + value + "</property></properties>",
    );
    const stale = new Blob([new Uint8Array(zipSync(files))]);
    expect(
      await refusesResidual(verifyCopy(stale, "docx", entry.token, [entry])),
    ).toBe(true);
  }
  const clean = await verifyCopy(original, "docx", entry.token, [entry]);
  expect(clean.text === entry.token).toBe(true);
});
it("checks external targets and excludes XML namespace declarations", async () => {
  const entry = makeEntry("origan-bleu", "LIBRE");
  const files = unzipSync(
    new Uint8Array(await word([[{ text: entry.token }]]).arrayBuffer()),
  );
  const build = (part: string) => {
    files["word/_rels/document.xml.rels"] = strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships" xmlns:custom="urn:origan-bleu"><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.invalid/' +
        part +
        '" TargetMode="External"/></Relationships>',
    );
    return new Blob([new Uint8Array(zipSync(files))]);
  };
  expect(
    await refusesResidual(
      verifyCopy(build(entry.value), "docx", entry.token, [entry]),
    ),
  ).toBe(true);
  const clean = await verifyCopy(build("public"), "docx", entry.token, [entry]);
  expect(clean.text === entry.token).toBe(true);
});

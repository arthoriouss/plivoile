import { describe, expect, it } from "vitest";
import { makeEntry, restore } from "./engine";
import { word, verifyCopy } from "./documents";
import { readDocx } from "./docx";

const person = makeEntry("Élodie Martin", "PER");
const code = person.token;

describe("synthetic saved-copy acceptance", () => {
  it("reads and restores an edited Word copy; rejects a wrong vault code", async () => {
    // Simulate an Office edit by splitting the token over formatted runs.
    const split = Math.floor(code.length / 2);
    const copy = word([
      [
        { text: "Contact : " },
        { text: code.slice(0, split), bold: true },
        { text: code.slice(split), italic: true },
      ],
    ]);
    const checked = await verifyCopy(copy, "docx", `Contact : ${code}`, [
      person,
    ]);
    expect(checked.text).toBe(`Contact : ${code}`);
    const back = readDocx(new Uint8Array(await copy.arrayBuffer())).write(
      (text) => restore(text, [person]),
      [],
    );
    expect(back.text).toBe("Contact : Élodie Martin");
    expect(() =>
      restore(checked.text, [makeEntry("Autre personne", "PER")]),
    ).toThrow();
  });

  it("blocks an edited Office copy with a protected residual", async () => {
    const edited = word([[{ text: `Contact : ${code} (Élodie Martin)` }]]);
    await expect(
      verifyCopy(edited, "docx", `Contact : ${code} (Élodie Martin)`, [person]),
    ).rejects.toThrow(/subsiste/);
  });
});

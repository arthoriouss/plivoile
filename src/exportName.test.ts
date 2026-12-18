import { describe, expect, it } from "vitest";
import { baseName, exportName } from "./exportName";

describe("exportName", () => {
  it("names the copy and the restitution after the document", () => {
    expect(exportName("bilan 2025.pdf", "pdf", false, ["Kerbrat"])).toBe(
      "bilan 2025 - anonymisé.pdf",
    );
    expect(exportName("bilan 2025.docx", "docx", true, ["Kerbrat"])).toBe(
      "bilan 2025 - restitué.docx",
    );
  });
  it("gives the copy a neutral name when its name holds a protected value", () => {
    for (const name of [
      "Bilan KERBRAT 2025.pdf",
      "bilan_kerbrat_2025.pdf",
      "Bilan Kérbrat.pdf",
      "Kerbrat.pdf",
    ])
      expect(exportName(name, "pdf", false, ["Kerbrat"])).toBe(
        "document - anonymisé.pdf",
      );
    expect(
      exportName("Quelvenec-SAS.xlsx", "xlsx", false, ["Quelvenec SAS"]),
    ).toBe("document - anonymisé.xlsx");
  });
  it("keeps the plain names for pasted text", () => {
    expect(exportName("Texte collé", "txt", false, [])).toBe("copie.txt");
    expect(exportName("Réponse", "txt", true, [])).toBe("restitution.txt");
  });
  it("keeps only what Windows accepts in a file name", () => {
    expect(baseName('a<b>:c"d|e?f*g.pdf')).toBe("a b c d e f g");
    expect(baseName("..\\..\\secret.pdf")).toBe("secret");
    expect(baseName(".pdf")).toBe("");
    expect(baseName("x".repeat(300) + ".pdf")).toHaveLength(120);
  });
});

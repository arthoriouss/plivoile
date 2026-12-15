import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { unzlibSync } from "fflate";
import { locate, restore, type Entry } from "./engine";
import { remap, winAnsi, writePdf, type Piece } from "./pdf";

const entries: Entry[] = [
  { value: "Jean Martin", kind: "PER", token: "[[PER_0123456789AB]]" },
  { value: "Lyon", kind: "LOC", token: "[[LOC_0123456789AC]]" },
];
const pieces = (...parts: (string | null)[]): Piece[] =>
  parts.map((text, i) => (text === null ? { text: "\n" } : { text, item: i }));
const join = (p: Piece[]) => p.map((x) => x.text).join("");

async function textOf(bytes: Uint8Array) {
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    // Runs are joined as the import joins them.
    out.push(content.items.map((i) => ("str" in i ? i.str : "")).join(""));
  }
  return out;
}
// Smallest baseline JPEG (1x1 white), enough for the PDF structure.
const jpeg = Uint8Array.from(
  atob(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=",
  ),
  (c) => c.charCodeAt(0),
);

describe("remap", () => {
  it("writes each code in the run where the value starts", () => {
    const p = pieces("Client : Jean ", "Martin", null, "à Lyon.");
    const { texts, text } = remap(p, locate(join(p), entries));
    expect(text).toBe("Client : [[PER_0123456789AB]]\nà [[LOC_0123456789AC]].");
    expect(texts).toEqual(
      new Map([
        [0, "Client : [[PER_0123456789AB]]"],
        [1, ""],
        [3, "à [[LOC_0123456789AC]]."],
      ]),
    );
  });
  it("keeps untouched runs out of the result", () => {
    const p = pieces("Rien", null, "ici");
    expect(remap(p, []).texts.size).toBe(0);
  });
  it("refuses a value split by a line break", () => {
    const p = pieces("Jean", null, "Martin");
    const spans = [{ start: 0, end: 11, entry: entries[0] }] as ReturnType<
      typeof locate
    >;
    expect(() => remap(p, spans)).toThrow(/saut de ligne/);
  });
  it("restores codes the same way", () => {
    const p = pieces("Réponse : [[PER_0123", "456789AB]] confirmé.");
    const { text } = remap(p, restore(join(p), entries, false));
    expect(text).toBe("Réponse : Jean Martin confirmé.");
  });
});

describe("winAnsi", () => {
  it("encodes French and typographic characters", () => {
    expect(winAnsi("é€’…")).toEqual([0xe9, 0x80, 0x92, 0x85]);
  });
  it("replaces what Helvetica cannot show", () => {
    expect(winAnsi("Ω\t")).toEqual([0x3f, 0x20]);
  });
});

describe("writePdf", () => {
  it("writes a PDF that pdf.js reads back, with its text layer", async () => {
    const bytes = writePdf([
      {
        width: 595,
        height: 842,
        jpeg,
        pixels: [1, 1],
        texts: [
          {
            matrix: [12, 0, 0, 12, 50, 800],
            text: "Client : [[PER_0123456789AB]]",
            width: 0,
          },
          {
            matrix: [12, 0, 0, 12, 50, 780],
            text: "Montant : 1 250 €",
            width: 9,
          },
        ],
      },
      { width: 595, height: 842, jpeg, pixels: [1, 1], texts: [] },
    ]);
    const raw = new TextDecoder("latin1").decode(bytes);
    expect(raw).not.toMatch(/\/Info|\/Producer|\/Author|\/Metadata/);
    expect(raw).toMatch(/%%EOF\n$/);
    const xref = Number(raw.match(/startxref\n(\d+)/)![1]);
    expect(raw.slice(xref, xref + 4)).toBe("xref");
    for (const m of raw.matchAll(/^(\d{10}) 00000 n $/gm)) {
      const at = Number(m[1]);
      expect(raw.slice(at)).toMatch(/^\d+ 0 obj/);
    }
    const pages = await textOf(bytes);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("Client : [[PER_0123456789AB]]");
    expect(pages[0]).toContain("Montant : 1 250 €");
  });
  it("compresses the text layer and keeps no clear text", () => {
    const bytes = writePdf([
      {
        width: 100,
        height: 100,
        jpeg,
        pixels: [1, 1],
        texts: [{ matrix: [1, 0, 0, 1, 0, 0], text: "secret", width: 0 }],
      },
    ]);
    const raw = new TextDecoder("latin1").decode(bytes);
    expect(raw).not.toContain("secret");
    const start = raw.indexOf("stream\n") + 7;
    const content = unzlibSync(bytes.slice(start, raw.indexOf("\nendstream")));
    expect(new TextDecoder().decode(content)).toContain("<736563726574> Tj");
  });
  it("fits a long code into its short value, even at the page edge", async () => {
    // "Montant", 12 pt, ends 5 pt before the right edge: unfitted, its
    // code would run 100 pt past the page and lose its end.
    const bytes = writePdf([
      {
        width: 595,
        height: 842,
        jpeg,
        pixels: [1, 1],
        texts: [
          { matrix: [12, 0, 0, 12, 40, 700], text: "Désignation", width: 5.7 },
          {
            matrix: [12, 0, 0, 12, 540, 700],
            text: "[[LIBRE_D480BE6BEC4A]]",
            width: 4.2,
          },
        ],
      },
    ]);
    const [page] = await textOf(bytes);
    expect(page).toContain("[[LIBRE_D480BE6BEC4A]]");
    const raw = new TextDecoder("latin1").decode(bytes);
    const start = raw.indexOf("stream\n") + 7;
    const content = unzlibSync(bytes.slice(start, raw.indexOf("\nendstream")));
    // 12 × 4.2 / (0.6 × 22 glyphs)
    expect(new TextDecoder().decode(content)).toContain(
      "3.8182 0 0 12 540 700 Tm",
    );
  });
  it("refuses a broken geometry", () => {
    expect(() =>
      writePdf([{ width: NaN, height: 1, jpeg, pixels: [1, 1], texts: [] }]),
    ).toThrow(/PDF/);
  });
});

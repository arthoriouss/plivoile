import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { unzlibSync } from "fflate";
import { locate, restore, type Entry } from "./engine";
import {
  layoutPage,
  remap,
  winAnsi,
  writePdf,
  type Piece,
  type Run,
} from "./pdf";

const entries: Entry[] = [
  { value: "Jean Martin", kind: "PER", token: "[[PER_0123456789AB]]" },
  { value: "Lyon", kind: "LOC", token: "[[LOC_0123456789AC]]" },
];
const pieces = (...parts: (string | null)[]): Piece[] =>
  parts.map((text, i) => (text === null ? { text: "\n" } : { text, item: i }));
const join = (p: Piece[]) => p.map((x) => x.text).join("");

async function runsOf(bytes: Uint8Array): Promise<Run[]> {
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const content = await (await doc.getPage(1)).getTextContent();
  return content.items.filter((i) => "str" in i) as Run[];
}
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
  it("writes a value wrapped over two lines in its first run", () => {
    const p = pieces("Signé : Jean", null, "Martin, gérant.");
    const { texts, text, edits } = remap(p, locate(join(p), entries));
    expect(text).toBe("Signé : [[PER_0123456789AB]], gérant.");
    expect(texts).toEqual(
      new Map([
        [0, "Signé : [[PER_0123456789AB]]"],
        [2, ", gérant."],
      ]),
    );
    expect(edits.get(2)).toEqual([{ start: 0, end: 6, text: "" }]);
  });
  it("refuses a value that starts on a line break", () => {
    const p = pieces("Jean", null, "Martin");
    const spans = [{ start: 4, end: 11, entry: entries[0] }] as ReturnType<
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

describe("layoutPage", () => {
  // Every glyph is half an em wide; text is 10 pt.
  const measure = (s: string) => s.length / 2;
  const run = (str: string, x: number, hasEOL = false): Run => ({
    str,
    transform: [10, 0, 0, 10, x, 700],
    width: str.length * 5,
    hasEOL,
  });
  const value = "Bérénice Lefèvre-Duplantier de la Roche-Vauclair";
  const code = "[[PER_0123456789AB]]";
  const line = (v: string) =>
    "Virement de " + v + ", en indiquant la référence";
  const page = (texts: ReturnType<typeof layoutPage>["texts"]) =>
    writePdf([
      {
        width: 595,
        height: 842,
        jpeg,
        pixels: [1, 1],
        texts: texts.map((t) => ({ ...t, matrix: t.transform })),
      },
    ]);

  it("puts each word of a redrawn run where it is drawn", () => {
    const { covers, texts } = layoutPage(
      [run(line(value), 50, true)],
      () => line(code),
      measure,
    );
    expect(covers).toHaveLength(1);
    expect(covers[0]).toMatchObject({ text: line(code), scale: 1 });
    const word = texts.find((t) => t.text.startsWith(code))!;
    // "Virement de " is 12 glyphs: 6 em, 60 pt.
    expect(word.transform[4]).toBe(110);
    // The code, its comma and the space: 22 glyphs.
    expect(word.width).toBe(11);
    expect(texts.map((t) => t.text).join("")).toBe(line(code));
  });

  it("restores a code from the copy exactly where the copy drew it", async () => {
    const copy = layoutPage(
      [run(line(value), 50, true)],
      () => line(code),
      measure,
    );
    const drawn = copy.texts.find((t) => t.text.startsWith(code))!;
    const runs = await runsOf(page(copy.texts));
    const back = layoutPage(
      runs,
      (i) =>
        runs[i].str.includes(code)
          ? runs[i].str.replace(code, value)
          : undefined,
      measure,
    );
    expect(back.covers).toHaveLength(1);
    const cover = back.covers[0];
    // Same start, in em of the text height, whatever the stretched Courier.
    expect(cover.transform[4]).toBeCloseTo(drawn.transform[4], 2);
    expect(cover.transform[0]).toBeCloseTo(10, 2);
    // The longer value takes in the words after it instead of covering them
    // half: the restored line reads whole.
    expect(cover.text.startsWith(value + ", ")).toBe(true);
    expect(cover.box).toBeGreaterThanOrEqual(drawn.width);
    expect(back.texts.map((t) => t.text).join("")).toBe(line(value));
  });

  it("stops at a wide gap and at the end of the line", () => {
    const runs = [
      run("[[PER_0123456789AB]]", 50),
      run("Total", 400, true),
      run("Suite", 50),
    ];
    const { covers, texts } = layoutPage(
      runs,
      (i) => (i === 0 ? "Bérénice Lefèvre-Duplantier de la Roche" : undefined),
      measure,
    );
    expect(covers).toHaveLength(1);
    expect(covers[0].text).toBe("Bérénice Lefèvre-Duplantier de la Roche");
    expect(texts.map((t) => t.text)).toContain("Total");
    expect(texts.map((t) => t.text)).toContain("Suite");
  });

  // Some PDFs give the gap before a column as one space as wide as the gap.
  const row = (label: string, amountAt: number): Run[] => {
    const end = 50 + label.length * 5;
    return [
      run(label, 50),
      { ...run(" ", end), width: amountAt - end },
      run("13 627,00", amountAt, true),
    ];
  };

  it("leaves the next column alone when the gap is a run of its own", () => {
    const label = "Versement " + value;
    for (const amountAt of [365, 440]) {
      const { covers, texts } = layoutPage(
        row(label, amountAt),
        (i) => (i === 0 ? "Versement " + code : undefined),
        measure,
      );
      // The code is much shorter: the cover still hides the whole value, and
      // its margin ends where the amount starts.
      const reach = label.length / 2;
      expect(covers).toHaveLength(1);
      expect(covers[0]).toMatchObject({ text: "Versement " + code, reach });
      expect(covers[0].box).toBe(reach);
      expect(covers[0].edge).toBe((amountAt - 50) / 10);
      expect(texts.find((t) => t.text === "13 627,00")?.transform[4]).toBe(
        amountAt,
      );
    }
  });

  it("tightens a code rather than writing it over the next column", () => {
    const { covers, texts } = layoutPage(
      row("Lyon", 90),
      (i) => (i === 0 ? "[[LOC_0123456789AC]]" : undefined),
      measure,
    );
    expect(covers[0].box).toBe(4);
    expect(covers[0].scale).toBeCloseTo(0.4);
    expect(texts.find((t) => t.text === "13 627,00")?.transform[4]).toBe(90);
  });

  it("still closes the line up over an ordinary space", () => {
    const { covers } = layoutPage(
      [
        run(value, 50),
        run(" ", 50 + value.length * 5),
        run("signe", 295, true),
      ],
      (i) => (i === 0 ? code : undefined),
      measure,
    );
    expect(covers[0].text).toBe(code + " signe");
  });

  it("narrows the text rather than crossing the page edge", () => {
    const { covers } = layoutPage(
      [run("Lyon", 540, true)],
      () => "[[LOC_0123456789AC]]",
      measure,
      (t) => (595 - t[4]) / 10,
    );
    expect(covers[0].box).toBeCloseTo(5.5);
    expect(covers[0].scale).toBeCloseTo(5.5 / 10);
  });

  it("draws a code at full width over the blank space after its run", () => {
    // "Lyon" is 2 em; the page is blank for 20 em after it.
    const { covers } = layoutPage(
      [run("Lyon", 50, true)],
      () => "[[LOC_0123456789AC]]",
      measure,
      () => Infinity,
      () => 22,
    );
    expect(covers[0]).toMatchObject({ box: 10, scale: 1 });
  });

  it("narrows a code when text follows closely, never below 55 %", () => {
    const { covers } = layoutPage(
      [run("Lyon", 50, true)],
      () => "[[LOC_0123456789AC]]",
      measure,
      () => Infinity,
      () => 4,
    );
    expect(covers[0].box).toBeCloseTo(5.5);
    expect(covers[0].scale).toBeCloseTo(0.55);
  });

  it("restores a value at its natural width, not that of its code", () => {
    // A copy narrowed the code to the 6 em of the value it replaced.
    const code12 = { ...run("[[REF_0123456789AB]].", 50, true), width: 60 };
    const { covers } = layoutPage([code12], () => "2026-000003.", measure);
    expect(covers[0].scale).toBe(1);
  });

  it("closes the gap a shorter value leaves, within one font style", () => {
    const runs = [run("[[ORG_0123456789AB]] ", 50), run("(démo)", 155, true)];
    const back = layoutPage(
      runs,
      (i) => (i === 0 ? "SCI Orme " : undefined),
      measure,
    );
    expect(back.covers[0].text).toBe("SCI Orme (démo)");
    const bold = layoutPage(
      [runs[0], { ...runs[1], style: 1 }],
      (i) => (i === 0 ? "SCI Orme " : undefined),
      measure,
    );
    expect(bold.covers[0].text).toBe("SCI Orme ");
    expect(bold.texts.find((t) => t.text === "(démo)")?.style).toBe(1);
  });

  it("keeps bold and italic in the invisible layer", async () => {
    const pdf = writePdf([
      {
        width: 595,
        height: 842,
        jpeg,
        pixels: [1, 1],
        texts: [
          { matrix: [10, 0, 0, 10, 50, 700], text: "Gras", width: 0, style: 1 },
          { matrix: [10, 0, 0, 10, 50, 680], text: "Droit", width: 0 },
        ],
      },
    ]);
    const raw = new TextDecoder("latin1").decode(pdf);
    expect(raw).toContain("/BaseFont /Courier-Bold");
    expect(raw).toContain("/BaseFont /Courier-BoldOblique");
    const read = (await runsOf(pdf)).map((r) => r.str).filter(Boolean);
    expect(read).toEqual(["Gras", "Droit"]);
  });

  it("refuses vertical text", () => {
    expect(() =>
      layoutPage([{ ...run("Lyon", 50), dir: "ttb" }], () => "x", measure),
    ).toThrow(/verticalement/);
  });
});

it("restores only the known code after reading the generated PDF layer", async () => {
  const code = entries[0].token;
  const pdf = writePdf([
    {
      width: 595,
      height: 842,
      jpeg,
      pixels: [1, 1],
      texts: [{ matrix: [12, 0, 0, 12, 50, 800], text: code, width: 0 }],
    },
  ]);
  const [text] = await textOf(pdf);
  expect(text === code).toBe(true);
  expect(restore(text, entries)[0].entry.token === entries[0].value).toBe(true);
  expect(() => restore(text, [entries[1]])).toThrow();
  expect(() => restore(text.replace("AB]]", "AE]]"), entries)).toThrow();
});

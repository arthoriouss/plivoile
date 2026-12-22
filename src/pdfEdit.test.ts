import { describe, expect, it } from "vitest";
import { strFromU8, zlibSync } from "fflate";
import {
  ascii85,
  asciiHex,
  Doc,
  editPdf,
  pagesOf,
  parseContent,
  PStream,
  Unsupported,
  walk,
  type Edit,
} from "./pdfEdit";

// Fictional PDFs written by hand. Every glyph is half an em wide.
const measure = (text: string) => [...text].length * 0.5;
const widths = `/FirstChar 32 /LastChar 255 /Widths [${Array(224).fill(500).join(" ")}]`;
const simpleFont = `<< /Type /Font /Subtype /TrueType /BaseFont /ABCDEF+Fictive-Regular /Encoding /WinAnsiEncoding ${widths} >>`;

type Body = string | { dict: string; data: Uint8Array };
function build(objects: Body[], trailer = "") {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [enc.encode("%PDF-1.7\n")];
  let length = parts[0].length;
  const offsets: number[] = [];
  const push = (b: Uint8Array) => {
    parts.push(b);
    length += b.length;
  };
  objects.forEach((o, i) => {
    offsets.push(length);
    push(enc.encode(`${i + 1} 0 obj\n`));
    if (typeof o === "string") push(enc.encode(o));
    else {
      push(
        enc.encode(
          `${o.dict.replace(">>", ` /Length ${o.data.length} >>`)}\nstream\n`,
        ),
      );
      push(o.data);
      push(enc.encode("\nendstream"));
    }
    push(enc.encode("\nendobj\n"));
  });
  const xref = length;
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const at of offsets)
    table += String(at).padStart(10, "0") + " 00000 n \n";
  table += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer}>>\nstartxref\n${xref}\n%%EOF\n`;
  push(enc.encode(table));
  const out = new Uint8Array(length);
  let k = 0;
  for (const p of parts) {
    out.set(p, k);
    k += p.length;
  }
  return out;
}
const flate = (s: string) => ({
  dict: "<< /Filter /FlateDecode >>",
  data: zlibSync(new TextEncoder().encode(s)),
});
/** One page, font F1, the given content. */
function page(
  content: string,
  extra: Body[] = [],
  resources = "",
  trailer = "",
) {
  return build(
    [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
      `<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> ${resources}>> /Contents 5 0 R >>`,
      simpleFont,
      flate(content),
      ...extra,
    ],
    trailer,
  );
}

/** Glyphs of each page of a PDF, as the module reads them. */
function glyphsOf(bytes: Uint8Array) {
  const doc = new Doc(bytes);
  return pagesOf(doc).map((p) => {
    const contents = doc.get(p.dict.get("Contents"));
    if (!(contents instanceof PStream)) throw Error("contents");
    const ops = parseContent(doc.decode(contents));
    return walk(doc, ops, doc.dict(p.inherited.get("Resources")), measure)
      .glyphs;
  });
}
const textOf = (bytes: Uint8Array) =>
  glyphsOf(bytes).map((g) => g.map((x) => x.unicode).join(""));
const contentOf = (bytes: Uint8Array) => {
  const doc = new Doc(bytes);
  const c = doc.get(pagesOf(doc)[0].dict.get("Contents"));
  return strFromU8((c as PStream) && doc.decode(c as PStream));
};
const edit = (
  item: number,
  text: string,
  value: string,
  into: string,
): Edit => ({
  item,
  start: text.indexOf(value),
  end: text.indexOf(value) + value.length,
  text: into,
});

const line = "Mandataire : M. Jean Martin, gerant";
const code = "[[PER_0A1B2C3D4E5F]]";

/** ASCII base-85 encoding, as some generators wrap their streams. */
function toAscii85(bytes: Uint8Array) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 4) {
    const n = Math.min(4, bytes.length - i);
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (bytes[i + k] ?? 0);
    if (n === 4 && v === 0) {
      out += "z";
      continue;
    }
    const digits: string[] = [];
    for (let k = 0; k < 5; k++) {
      digits.unshift(String.fromCharCode(33 + (v % 85)));
      v = Math.floor(v / 85);
    }
    out += digits.slice(0, n + 1).join("") + (i % 64 === 60 ? "\n" : "");
  }
  return out + "~>";
}
const bytesOf = (s: string) => new TextEncoder().encode(s);

describe("ASCII stream filters", () => {
  it("decodes base-85 data, zero groups and a short last group", () => {
    const data = Uint8Array.from([0, 0, 0, 0, 1, 2, 3, 4, 250, 251, 5]);
    expect(ascii85(bytesOf(toAscii85(data)))).toEqual(data);
    expect(ascii85(bytesOf("87cURD_*#TDfTZ)~>"))).toEqual(
      bytesOf("Hello, world"),
    );
  });
  it("decodes hexadecimal data with spaces and an odd last digit", () => {
    expect(asciiHex(bytesOf("48 65 6c\n6C 6f 7>"))).toEqual(
      Uint8Array.from([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x70]),
    );
  });
  it("refuses malformed or unterminated data", () => {
    expect(() => ascii85(bytesOf("87cUR{~>"))).toThrow(Unsupported);
    expect(() => ascii85(bytesOf("87cUR"))).toThrow(Unsupported);
    expect(() => ascii85(bytesOf('s8W-"~>'))).toThrow(Unsupported);
    expect(() => asciiHex(bytesOf("4G>"))).toThrow(Unsupported);
    expect(() => asciiHex(bytesOf("48"))).toThrow(Unsupported);
  });
  it("edits a page whose content is wrapped in ASCII85 over Flate", () => {
    const content = `BT /F1 12 Tf 72 700 Td (${line}) Tj ET`;
    const pdf = build([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
      "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      simpleFont,
      {
        dict: "<< /Filter [/ASCII85Decode /FlateDecode] >>",
        data: bytesOf(toAscii85(zlibSync(bytesOf(content)))),
      },
    ]);
    expect(textOf(pdf)).toEqual([line]);
    const out = editPdf(
      pdf,
      [[line]],
      [[edit(0, line, "Jean Martin", code)]],
      measure,
    );
    expect(textOf(out)).toEqual([`Mandataire : M. ${code}, gerant`]);
    expect(strFromU8(out, true)).not.toMatch(/Jean|Martin/);
  });
});

describe("faithful PDF copy", () => {
  it("replaces the glyphs of a value with its code, in place", () => {
    const pdf = page(`BT /F1 12 Tf 72 700 Td (${line}) Tj ET`);
    const out = editPdf(
      pdf,
      [[line]],
      [[edit(0, line, "Jean Martin", code)]],
      measure,
    );
    const [text] = textOf(out);
    expect(text).toBe(`Mandataire : M. ${code}, gerant`);
    expect(contentOf(out)).not.toMatch(/Jean|Martin/);
    // Nothing of the value is left anywhere in the file, even compressed.
    expect(strFromU8(out, true)).not.toMatch(/Jean|Martin/);
    // The code is written in the standard font chosen for codes.
    expect(contentOf(out)).toMatch(/\/PvCode0 12 Tf/);
  });

  it("keeps the place of the text after the line", () => {
    const pdf = page(
      `BT /F1 12 Tf 72 700 Td (${line}) Tj ET BT /F1 12 Tf 400 700 Td (Suite) Tj ET`,
    );
    const out = editPdf(
      pdf,
      [[line, "Suite"]],
      [[edit(0, line, "Jean Martin", code)]],
      measure,
    );
    const before = glyphsOf(pdf)[0].find((g) => g.unicode === "S")!;
    const after = glyphsOf(out)[0].find((g) => g.unicode === "S")!;
    expect(after.m[4]).toBeCloseTo(before.m[4]);
    expect(after.m[5]).toBeCloseTo(before.m[5]);
    // The code is narrowed to end before "Suite", never below 55 %.
    const tz = /([\d.]+) Tz\n<5b5b/.exec(contentOf(out))!;
    expect(Number(tz[1])).toBeGreaterThanOrEqual(55);
    expect(Number(tz[1])).toBeLessThanOrEqual(100);
  });

  it.each([
    ["narrower", "12 rue des Tilleuls, 29000 Quimper", 230],
    ["smaller too", "12 rue des Tilleuls, 29000 Quimper", 150],
  ])(
    "keeps a long restored value clear of the next column, %s",
    (_, value, x) => {
      const short = "[[ADR_X]]";
      const pdf = page(
        `BT /F1 12 Tf 72 700 Td (${short}) Tj ET BT /F1 12 Tf ${x} 700 Td (-46 493) Tj ET`,
      );
      const out = editPdf(
        pdf,
        [[short, "-46 493"]],
        [[edit(0, short, short, value)]],
        measure,
      );
      expect(textOf(out)[0]).toBe(value + "-46 493");
      const g = glyphsOf(out)[0];
      const last = g[value.length - 1];
      const minus = g[value.length];
      expect(minus.m[4]).toBeCloseTo(x);
      // Half an em stays blank, so that the sign is not read as a hyphen.
      expect(last.m[4] + last.tx).toBeLessThanOrEqual(x - 6 + 0.01);
      expect(minus.state.size).toBe(12);
    },
  );

  it("does not narrow a value for the text that touches it", () => {
    // The comma is placed on its own, right after the value.
    const pdf = page(
      "BT /F1 12 Tf 72 700 Td (Jean Martin) Tj ET BT /F1 12 Tf 138 700 Td (, gerant) Tj ET",
    );
    const out = editPdf(
      pdf,
      [["Jean Martin", ", gerant"]],
      [[edit(0, "Jean Martin", "Jean Martin", "Paul Kerbra")]],
      measure,
    );
    expect(contentOf(out)).toMatch(/ 100 Tz\n<5061756c/);
  });

  it("closes up the line after a value cut across operators", () => {
    const pdf = page(
      "BT /F1 12 Tf 72 700 Td (Client : Jean ) Tj [(Mar) -120 (tin)] TJ ( SA) Tj ET",
    );
    const items = ["Client : Jean Martin SA"];
    const out = editPdf(
      pdf,
      [items],
      [[edit(0, items[0], "Jean Martin", "[[PER_X]]")]],
      measure,
    );
    expect(textOf(out)[0]).toBe("Client : [[PER_X]] SA");
    // The text placed after the value follows the code, without a gap.
    const g = glyphsOf(out)[0];
    const end = g.findLastIndex((o) => o.unicode === "]");
    expect(g[end + 1].unicode).toBe(" ");
    expect(g[end + 1].m[4]).toBeCloseTo(g[end].m[4] + g[end].tx);
    expect(g[end].m[4] + g[end].tx).toBeLessThanOrEqual(
      glyphsOf(pdf)[0].find((o) => o.unicode === "A")!.m[4] + 0.01,
    );
  });

  it("restores a value in the original font when it has every letter", () => {
    const pdf = page(`BT /F1 12 Tf 72 700 Td (${line}) Tj ET`);
    const copy = editPdf(
      pdf,
      [[line]],
      [[edit(0, line, "Jean Martin", code)]],
      measure,
    );
    const copied = textOf(copy)[0];
    const back = editPdf(
      copy,
      [[copied]],
      [[edit(0, copied, code, "Jean Martin")]],
      measure,
    );
    expect(textOf(back)[0]).toBe(line);
    const content = contentOf(back);
    expect(content).toMatch(
      /\/F1 12 Tf 0 Tc 0 Tw 100 Tz\n<4a65616e204d617274696e> Tj/,
    );
    expect(content).not.toMatch(/<5b5b/);
  });

  it("restores in the standard font when an embedded font may lack letters", () => {
    // The program of F1 is in the file: once the copy no longer shows
    // "J", its glyph may be missing from it.
    const pdf = build([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
      "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      simpleFont.replace(">>", "/FontDescriptor 6 0 R >>"),
      flate(`BT /F1 12 Tf 72 700 Td (${line}) Tj ET`),
      "<< /Type /FontDescriptor /FontName /ABCDEF+Fictive-Regular /Flags 32 /FontFile2 7 0 R >>",
      flate("not a real font program"),
    ]);
    const copy = editPdf(
      pdf,
      [[line]],
      [[edit(0, line, "Jean Martin", code)]],
      measure,
    );
    const copied = textOf(copy)[0];
    const back = editPdf(
      copy,
      [[copied]],
      [[edit(0, copied, code, "Jean Martin")]],
      measure,
    );
    expect(textOf(back)[0]).toBe(line);
    expect(contentOf(back)).toMatch(/\/PvCode0 12 Tf[^\n]*\n<4a65616e/);
  });

  it("writes a letter the font lacks in the standard font", () => {
    const pdf = page(`BT /F1 12 Tf 72 700 Td (Nom : X) Tj ET`);
    const items = ["Nom : X"];
    const out = editPdf(
      pdf,
      [items],
      [[edit(0, items[0], "X", "Œuvre")]],
      measure,
    );
    expect(textOf(out)[0]).toBe("Nom : Œuvre");
  });

  it("edits a CID font with ToUnicode", () => {
    const glyphs = "ACEJMNRTaeilnrt :";
    const hex = (s: string) =>
      "<" +
      [...s]
        .map((c) => (glyphs.indexOf(c) + 1).toString(16).padStart(4, "0"))
        .join("") +
      ">";
    const cmap =
      "/CIDInit /ProcSet findresource begin 12 dict begin begincmap " +
      `${glyphs.length} beginbfchar ` +
      [...glyphs]
        .map(
          (c, i) =>
            `<${(i + 1).toString(16).padStart(4, "0")}> <${c.charCodeAt(0).toString(16).padStart(4, "0")}>`,
        )
        .join(" ") +
      " endbfchar endcmap CMapName currentdict /CMap defineresource pop end end";
    const text = "Client : Jean Martin";
    const pdf = build([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F2 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+Fictive /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R >>",
      flate(`BT /F2 10 Tf 50 600 Td ${hex(text)} Tj ET`),
      "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ABCDEF+Fictive /DW 600 /W [1 [700 650]] >>",
      flate(cmap),
    ]);
    const out = editPdf(
      pdf,
      [[text]],
      [[edit(0, text, "Jean Martin", "[[PER_X]]")]],
      measure,
    );
    expect(textOf(out)[0]).toBe("Client : [[PER_X]]");
    const copied = textOf(out)[0];
    const back = editPdf(
      out,
      [[copied]],
      [[edit(0, copied, "[[PER_X]]", "Jean Martin")]],
      measure,
    );
    expect(textOf(back)[0]).toBe(text);
    // Restored in the CID font itself.
    expect(contentOf(back)).toContain(hex("Jean Martin") + " Tj");
  });

  it("drops metadata, document information and alternate texts", () => {
    const pdf = page(
      `/Span << /ActualText (Jean Martin) >> BDC BT /F1 12 Tf 72 700 Td (${line}) Tj ET EMC`,
      [
        "<< /Author (Jean Martin) /Title (Dossier Martin) >>",
        {
          dict: "<< /Type /Metadata /Subtype /XML >>",
          data: new TextEncoder().encode("<x>Jean Martin</x>"),
        },
      ],
      "",
      "/Info 6 0 R",
    );
    const out = editPdf(
      pdf,
      [[line]],
      [[edit(0, line, "Jean Martin", code)]],
      measure,
    );
    const raw = strFromU8(out, true);
    expect(raw).not.toMatch(/Jean|Martin|Author|Metadata/);
    expect(contentOf(out)).toMatch(/\/Span BMC/);
  });

  it("copies pages without a value as they are", () => {
    const pdf = page(`BT /F1 12 Tf 72 700 Td (Rien a proteger) Tj ET`);
    const out = editPdf(pdf, [["Rien a proteger"]], [[]], measure);
    expect(textOf(out)[0]).toBe("Rien a proteger");
  });
});

describe("faithful PDF copy refuses what it cannot prove", () => {
  const value = [[edit(0, line, "Jean Martin", code)]];
  it("an encrypted file", () => {
    const pdf = page(
      `BT /F1 12 Tf 72 700 Td (${line}) Tj ET`,
      ["<< /Filter /Standard >>"],
      "",
      "/Encrypt 6 0 R",
    );
    expect(() => editPdf(pdf, [[line]], value, measure)).toThrow(Unsupported);
  });
  it("a text that differs from the one read", () => {
    const pdf = page(`BT /F1 12 Tf 72 700 Td (${line}) Tj ET`);
    expect(() => editPdf(pdf, [["Autre texte"]], [[]], measure)).toThrow(
      Unsupported,
    );
  });
  it("a value drawn over a picture", () => {
    const pdf = page(
      `q 300 0 0 40 60 690 cm /Im1 Do Q BT /F1 12 Tf 72 700 Td (${line}) Tj ET`,
      [
        {
          dict: "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 >>",
          data: Uint8Array.of(255),
        },
      ],
      "/XObject << /Im1 6 0 R >>",
    );
    expect(() => editPdf(pdf, [[line]], value, measure)).toThrow(Unsupported);
  });
  it("a value inside a form", () => {
    const pdf = page(
      "/Fm1 Do",
      [
        {
          dict: "<< /Type /XObject /Subtype /Form /BBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> >>",
          data: new TextEncoder().encode(
            `BT /F1 12 Tf 72 700 Td (${line}) Tj ET`,
          ),
        },
      ],
      "/XObject << /Fm1 6 0 R >>",
    );
    expect(() => editPdf(pdf, [[line]], value, measure)).toThrow(Unsupported);
  });
  it("an unknown stream filter", () => {
    const pdf = build([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
      "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      simpleFont,
      { dict: "<< /Filter /LZWDecode >>", data: Uint8Array.of(1, 2, 3) },
    ]);
    expect(() => editPdf(pdf, [[line]], value, measure)).toThrow(Unsupported);
  });
  it("a font of drawn glyphs", () => {
    const pdf = build([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
      "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type3 /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << >> /Encoding /WinAnsiEncoding >>",
      flate(`BT /F1 12 Tf 72 700 Td (${line}) Tj ET`),
    ]);
    expect(() => editPdf(pdf, [[line]], value, measure)).toThrow(Unsupported);
  });
});

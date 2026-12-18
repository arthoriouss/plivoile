import { describe, expect, it } from "vitest";
import {
  anchorsOf,
  layerAnchors,
  matching,
  packCrops,
  unpackCrops,
  type Anchor,
  type Crop,
} from "./pdfPixels";

const token = "[[EMAIL_0123456789AB]]";
const other = "[[TEL_BA9876543210]]";
// A minimal PNG signature followed by fictional bytes: only the signature
// is checked here, the image is decoded when it is put back.
const png = (n: number) =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n, n + 1]);
const at = (t: string, x: number, y = 700): Anchor => ({
  token: t,
  from: [x, y],
  to: [x + 100, y],
});
function crop(over: Partial<Crop> = {}): Crop {
  return {
    page: 0,
    size: [595, 842],
    scale: 3,
    rect: [90, 690, 210, 715],
    anchors: [at(token, 100)],
    codes: [at(token, 100), at(other, 100, 600)],
    png: png(1),
    ...over,
  };
}
const page = (anchors: Anchor[], size: [number, number] = [595, 842]) => ({
  size,
  anchors,
});

describe("pixels d’origine d’une copie image", () => {
  it("situe chaque code le long de la matrice, caractère par caractère", () => {
    const [a] = anchorsOf([2, 0, 0, 10, 50, 700], "Contact : " + token);
    expect(a.token).toBe(token);
    expect(a.from[0]).toBeCloseTo(50 + 2 * 0.6 * 10);
    expect(a.to[0]).toBeCloseTo(50 + 2 * 0.6 * (10 + token.length));
    expect(a.from[1]).toBe(700);
    // Accents count as one character, as the layer writes one byte each.
    const [b] = anchorsOf([1, 0, 0, 1, 0, 0], "é " + token);
    expect(b.from[0]).toBeCloseTo(0.6 * 2);
    expect(anchorsOf([1, 0, 0, 1, 0, 0], "aucun code")).toEqual([]);
  });

  it("étire le calque comme writePdf, et le relit au même endroit", () => {
    const text = "à " + token;
    const width = 120;
    const fit = width / (0.6 * [...text].length);
    expect(layerAnchors([1, 0, 0, 12, 40, 500], text, width)).toEqual(
      anchorsOf([fit, 0, 0, 12, 40, 500], text),
    );
    expect(layerAnchors([1, 0, 0, 12, 40, 500], "", width)).toEqual([]);
  });

  it("ne replace un bandeau que sur la même page, au même endroit", () => {
    const here = [at(token, 100), at(other, 100, 600)];
    expect(matching([crop()], [page(here)])).toHaveLength(1);
    // Within the tolerance of a few hundredths of a point.
    expect(
      matching([crop()], [page([at(token, 100.2), at(other, 100, 600.1)])]),
    ).toHaveLength(1);
  });

  it("refuse un bandeau dont le code a bougé ou dont la page a changé", () => {
    const here = [at(token, 100), at(other, 100, 600)];
    // The code moved by a point.
    expect(
      matching([crop()], [page([at(token, 101), at(other, 100, 600)])]),
    ).toEqual([]);
    // Another page, or another page size.
    expect(matching([crop({ page: 1 })], [page(here)])).toEqual([]);
    expect(matching([crop()], [page(here, [612, 792])])).toEqual([]);
    // A code of the page is missing, or the page holds another one.
    expect(matching([crop()], [page([at(token, 100)])])).toEqual([]);
    expect(
      matching([crop()], [page([...here, at("[[PER_000000000001]]", 20)])]),
    ).toEqual([]);
    // Another code at the same place: another document.
    expect(
      matching(
        [crop()],
        [page([at("[[EMAIL_FFFFFFFFFFFF]]", 100), at(other, 100, 600)])],
      ),
    ).toEqual([]);
    // A band without code is never put back.
    expect(matching([crop({ anchors: [] })], [page(here)])).toEqual([]);
  });

  it("garde les bandeaux dans un seul fichier et les relit à l’identique", () => {
    const crops = [crop(), crop({ page: 2, png: png(7), rect: [1, 2, 3, 4] })];
    expect(unpackCrops(packCrops(crops))).toEqual(crops);
    expect(unpackCrops(packCrops([]))).toEqual([]);
  });

  it("écrit les codes d’une page une seule fois, même pour un long rapport", () => {
    const codes = Array.from({ length: 80 }, (_, i) =>
      at("[[ORG_" + i.toString(16).padStart(12, "0").toUpperCase() + "]]", i),
    );
    const crops = codes.map((a) => crop({ anchors: [a], codes, png: png(3) }));
    const data = packCrops(crops);
    expect(new TextDecoder().decode(data.subarray(0, 8))).toBe("PLIVPIX2");
    expect(unpackCrops(data)).toEqual(crops);
    // The page's 80 codes are written once, not 80 times.
    expect(data.length).toBeLessThan(JSON.stringify(codes).length * 10);
  });

  it("refuse un renvoi vers des codes de page absents", () => {
    const { png: image, ...meta } = crop();
    const json = new TextEncoder().encode(
      JSON.stringify({
        codes: [meta.codes],
        crops: [{ ...meta, codes: 1, length: image.length }],
      }),
    );
    const out = new Uint8Array(12 + json.length + image.length);
    out.set(new TextEncoder().encode("PLIVPIX2"));
    new DataView(out.buffer).setUint32(8, json.length);
    out.set(json, 12);
    out.set(image, 12 + json.length);
    expect(() => unpackCrops(out)).toThrow(/illisibles/);
  });

  it("refuse un fichier de bandeaux altéré ou tronqué", () => {
    const data = packCrops([crop()]);
    const refused = (bytes: Uint8Array) =>
      expect(() => unpackCrops(bytes)).toThrow(/illisibles/);
    refused(data.slice(0, data.length - 1));
    refused(new Uint8Array([...data, 0]));
    const header = data.slice();
    header[0] ^= 1;
    refused(header);
    const image = data.slice();
    image[data.length - 10] ^= 1;
    refused(image);
    const pack = (meta: unknown, tail: Uint8Array = png(1)) => {
      const json = new TextEncoder().encode(JSON.stringify(meta));
      const out = new Uint8Array(12 + json.length + tail.length);
      out.set(new TextEncoder().encode("PLIVPIX1"));
      new DataView(out.buffer).setUint32(8, json.length);
      out.set(json, 12);
      out.set(tail, 12 + json.length);
      return out;
    };
    const { png: _png, ...meta } = crop();
    void _png;
    expect(unpackCrops(pack([{ ...meta, length: 10 }]))).toHaveLength(1);
    refused(pack([{ ...meta, length: 10, page: -1 }]));
    refused(pack([{ ...meta, length: 10, scale: 0 }]));
    refused(pack([{ ...meta, length: 10, rect: [5, 0, 1, 1] }]));
    refused(
      pack([
        { ...meta, length: 10, anchors: [{ ...at(token, 1), token: "x" }] },
      ]),
    );
    refused(pack([{ ...meta, length: 10, codes: [] }]));
    refused(pack({ ...meta, length: 10 }));
  });
});

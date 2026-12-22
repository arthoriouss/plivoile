// Reads a PDF with pdf.js (loaded only when a PDF is imported) and builds
// the copy described in pdf.ts. Runs in the browser: rendering needs a
// canvas.
import * as pdfjs from "pdfjs-dist";
import type { PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { boxOf, type Box, type Preview } from "./pdfPreview";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { tooLong } from "./engine";
import { fail, maxText, type Office } from "./ooxml";
import { residualCheck, uncoded } from "./residuals";
import { pageRows, type Grid } from "./tables";
import {
  layoutPage,
  remap,
  writePdf,
  type Matrix,
  type OutPage,
  type Piece,
} from "./pdf";
import { editPdf, strip, Unsupported, type Edit, type Family } from "./pdfEdit";
import {
  anchorsOf,
  inside,
  layerAnchors,
  matching,
  sameAnchor,
  type Anchor,
  type Crop,
} from "./pdfPixels";
import {
  checkPage,
  confidenceOf,
  eraseLeaders,
  ocrRuns,
  recognizer,
  refused,
  turn,
  unturn,
} from "./pdfOcr";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const maxCopy = 24_000_000;
const maxPixels = 16_000_000;
// 216 dpi keeps small figures sharp; long documents stay at 144 dpi so that
// the copy fits under its size limit, and go lower, down to 72 dpi, when it
// still does not.
// Paths on a textless page from which it is taken for drawn text.
const outlined = 40;
const sharp = 3,
  plain = 2,
  lowest = 1,
  longDoc = 15;
// Pages without text are read at 300 dpi, the resolution OCR expects.
const ocrScale = 300 / 72;

/** `ocr`: the runs were read by text recognition, not from the PDF.
 * `copy`: the page looks like one of an image copy written by Plivoile, with
 * where each code is written in its invisible text. */
type Page = {
  page: PDFPageProxy;
  items: TextItem[];
  first: number;
  ocr?: boolean;
  copy?: Anchor[];
};

const imageOps = new Set([
  pdfjs.OPS.paintImageXObject,
  pdfjs.OPS.paintInlineImageXObject,
  pdfjs.OPS.paintImageMaskXObject,
  pdfjs.OPS.paintImageXObjectRepeat,
  pdfjs.OPS.paintInlineImageXObjectGroup,
  pdfjs.OPS.paintImageMaskXObjectGroup,
  pdfjs.OPS.paintImageMaskXObjectRepeat,
]);

/** `progress` tells which page is being read when that takes a while. */
export async function readPdf(
  data: Uint8Array,
  progress: (message: string) => void = () => undefined,
): Promise<Office> {
  let doc: pdfjs.PDFDocumentProxy;
  try {
    doc = await pdfjs.getDocument({
      data: data.slice(),
      useSystemFonts: true,
      enableXfa: false,
      stopAtErrors: true,
      verbosity: 0,
    }).promise;
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException")
      return fail(
        "PDF protégé par un mot de passe : retirez la protection, puis importez-le à nouveau.",
      );
    return fail("PDF illisible ou endommagé.");
  }
  const pages: Page[] = [];
  let images = 0,
    count = 0;
  const ocr = recognizer();
  const read: number[] = [];
  let uncertain = 0;
  const illegible: string[] = [];
  const illegiblePages: number[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const annotations = await page.getAnnotations();
      if (annotations.some((a) => a.subtype !== "Link"))
        fail(
          "PDF avec annotations, commentaires ou champs de formulaire (page " +
            n +
            ") : imprimez-le en PDF pour les aplatir, puis importez-le à nouveau.",
        );
      const content = await page.getTextContent();
      let items = content.items.filter((i): i is TextItem => "str" in i);
      const ops = await page.getOperatorList({
        annotationMode: pdfjs.AnnotationMode.DISABLE,
      });
      const pictures = ops.fnArray.filter((f) => imageOps.has(f)).length;
      // Text drawn as outlines, as "Microsoft Print to PDF" may do, has no
      // text layer either: many paths and no text are as unreadable as a scan.
      const paths = ops.fnArray.filter(
        (f) => f === pdfjs.OPS.constructPath,
      ).length;
      // Such a page is read by text recognition: a scan, or text printed as
      // drawings.
      const scanned =
        !items.some((i) => i.str.trim()) && (pictures > 0 || paths >= outlined);
      if (scanned) {
        progress(
          "Reconnaissance du texte, page " + n + " sur " + doc.numPages + "…",
        );
        const { canvas, ctx, viewport } = await paint(page, ocrScale);
        eraseLeaders(ctx, viewport.scale);
        let lines = await ocr.lines(canvas);
        let back = unturn(0, canvas.width, canvas.height);
        // A page printed sideways reads poorly: it is read again turned a
        // quarter each way, and the best reading kept.
        let best = confidenceOf(lines);
        if (!best.chars || best.mean < refused)
          for (const quarter of [1, 3] as const) {
            const turned = turn(canvas, quarter);
            const other = await ocr.lines(turned);
            turned.width = turned.height = 0;
            const c = confidenceOf(other);
            if (c.chars && (!best.chars || c.mean > best.mean)) {
              lines = other;
              best = c;
              back = unturn(quarter, canvas.width, canvas.height);
            }
          }
        canvas.width = canvas.height = 0;
        const checked = checkPage(n, lines);
        uncertain += checked.uncertain;
        if (checked.illegible.length) {
          illegible.push(...checked.illegible);
          illegiblePages.push(n);
        }
        items = ocrRuns(
          lines,
          (x, y) => viewport.convertToPdfPoint(...back(x, y)) as number[],
          viewport.scale,
        ) as TextItem[];
        read.push(n);
      }
      // A page of an image copy: one picture, no drawing, and text that is
      // only ever written invisible.
      const modes = ops.fnArray.flatMap((f, i) =>
        f === pdfjs.OPS.setTextRenderingMode
          ? [(ops.argsArray[i] as number[] | null)?.[0]]
          : [],
      );
      const copy =
        !scanned &&
        pictures === 1 &&
        ops.fnArray.includes(pdfjs.OPS.paintImageXObject) &&
        paths === 0 &&
        page.rotate === 0 &&
        modes.length > 0 &&
        modes.every((m) => m === 3)
          ? written(ops)
          : undefined;
      images += pictures;
      pages.push({ page, items, first: count, ocr: scanned, copy });
      count += items.length;
    }
  } finally {
    await ocr.close();
  }

  // Page text: runs, line breaks after runs that end a line, a blank line
  // between pages.
  const pieces: Piece[] = [];
  pages.forEach((p, n) => {
    if (n) pieces.push({ text: "\n\n" });
    p.items.forEach((item, i) => {
      pieces.push({ text: item.str, item: p.first + i });
      if (item.hasEOL) pieces.push({ text: "\n" });
    });
  });
  const text = pieces.map((p) => p.text).join("");
  if (!text.trim())
    fail(
      read.length
        ? "Aucun texte reconnu dans ce PDF, même par reconnaissance de texte : il est peut-être vide, flou ou manuscrit."
        : "Ce PDF ne contient aucun texte.",
    );
  if (text.length > maxText) fail("Document de " + tooLong);
  // Where each run starts in the text, to draw the marks over the pages.
  const offsets: number[] = [];
  let offset = 0;
  for (const p of pieces) {
    if (p.item !== undefined) offsets[p.item] = offset;
    offset += p.text.length;
  }
  const grid: Grid = {
    rows: pages.flatMap((p) => [
      ...pageRows(p.items, (i) => offsets[p.first + i]),
      [],
    ]),
    aligned: false,
  };
  const preview: Preview = {
    pages: pages.map((p) => {
      const viewport = p.page.getViewport({ scale: 1 });
      return {
        width: viewport.width,
        height: viewport.height,
        boxes: p.items.flatMap((item, i) => {
          const box = boxOf(
            pdfjs.Util.transform(viewport.transform, item.transform),
            item.width,
            viewport,
            offsets[p.first + i],
            item.str.length,
            item.str,
          );
          return box ? [box] : [];
        }),
      };
    }),
    draw: (n, canvas, scale) => drawPage(pages[n].page, canvas, scale),
  };

  return {
    format: "pdf",
    text,
    grid,
    preview,
    images,
    scanned: read.length > 0,
    notes: read.length
      ? [
          (read.length > 1
            ? "Pages " + read.join(", ") + " lues"
            : "Page " + read[0] + " lue") +
            " par reconnaissance de texte" +
            (uncertain
              ? ", dont " +
                uncertain +
                (uncertain > 1 ? " mots incertains" : " mot incertain")
              : "") +
            ". Relisez le texte extrait : une valeur mal lue n’est pas détectée et resterait visible dans l’image de la copie.",
          ...(illegible.length
            ? [
                (illegible.length > 1
                  ? illegible.length + " lignes illisibles"
                  : "Une ligne illisible") +
                  " (page" +
                  (illegiblePages.length > 1 ? "s " : " ") +
                  illegiblePages.join(", ") +
                  ") " +
                  (illegible.length > 1 ? "sont masquées" : "est masquée") +
                  " en entier dans la copie, par exemple sous un cadre qui chevauche le texte. Ne laissez une ligne visible qu’après l’avoir vérifiée dans l’original.",
              ]
            : []),
        ]
      : [],
    ...(illegible.length && { illegible: [...new Set(illegible)] }),
    check: read.length
      ? "J’ai comparé chaque page de la copie à l’original : aucune donnée à protéger n’y reste visible, y compris dans les pages lues par reconnaissance de texte."
      : "J’ai vérifié " +
        (doc.numPages > 1 ? "les " + doc.numPages + " pages" : "la page") +
        " du PDF : aucune donnée à protéger n’y figure en image, en signature ou en dessin.",
    async write(spans, protect, originals = []) {
      const found = spans(text);
      const { texts, text: next, edits } = remap(pieces, found);
      // The runs, joined as a reader joins them: a run cut inside a word is
      // judged with its neighbours.
      const left = residualCheck(uncoded(next));
      if (protect.some(left))
        fail(
          "Une valeur protégée subsiste dans le texte du PDF : export bloqué. Signalez ce cas.",
        );
      // Runs read by recognition are not in the PDF: it cannot be edited.
      const kept = read.length
        ? undefined
        : await faithful(data, pages, texts, edits, protect);
      const most = pages.length > longDoc ? plain : sharp;
      // An image copy shows its codes in its pictures: the pixels they
      // hide come back only from this very copy, kept with the project.
      const images =
        !read.length && pages.length && pages.every((p) => p.copy)
          ? await pixelsBack(
              pages,
              found.map((s) => ({
                code: text.slice(s.start, s.end),
                value: s.entry.value,
              })),
              texts,
              originals,
              protect,
              most,
            )
          : undefined;
      // How many values lack their pixels, with a few of them: a long
      // report can miss hundreds.
      const missing = images?.missing ?? [];
      const few =
        missing
          .slice(0, 3)
          .map((v) => "« " + v + " »")
          .join(", ") + (missing.length > 3 ? "…" : "");
      const lacking = (one: string, many: string) =>
        (missing.length > 1
          ? missing.length + " valeurs " + many
          : "1 valeur " + one) +
        " (" +
        few +
        ") : cette copie n’est pas gardée dans le projet ouvert, ou a été modifiée depuis.";
      const partly = images?.restored
        ? "Pixels d’origine replacés pour " +
          images.restored +
          " valeur" +
          (images.restored > 1 ? "s" : "") +
          ". "
        : "";
      if (images?.bytes)
        return {
          blob: new Blob([new Uint8Array(images.bytes)], {
            type: "application/pdf",
          }),
          text: next,
          note: missing.length
            ? partly +
              lacking(
                "garde son code sur l’image",
                "gardent leur code sur l’image",
              ) +
              " Le texte, lui, est restitué."
            : "Pixels d’origine replacés sous chaque valeur, depuis ceux gardés avec la copie dans le projet.",
        };
      if (kept)
        return {
          blob: new Blob([new Uint8Array(kept)], { type: "application/pdf" }),
          text: next,
          note: missing.length
            ? lacking(
                "garde son code sur l’image",
                "gardent leur code sur l’image",
              ) + " Le texte, lui, est restitué."
            : "Pages d’origine gardées : seul le texte des valeurs a changé.",
        };
      const draw = async (scale: number) => {
        const out: OutPage[] = [];
        const crops: Crop[] = [];
        for (const [n, p] of pages.entries()) {
          const r = await render(p, texts, scale, n);
          out.push(r.page);
          crops.push(...r.crops);
        }
        return { bytes: writePdf(out), crops };
      };
      let scale = most;
      let { bytes, crops } = await draw(scale);
      // A long document drawn again at a resolution that fits, down to
      // 72 dpi, rather than refused. The size of a page of text grows about
      // as its resolution: the edges of the letters weigh most.
      for (let tries = 0; bytes.length > maxCopy && tries < 2; tries++) {
        scale = Math.max(lowest, (scale * 0.9 * maxCopy) / bytes.length);
        ({ bytes, crops } = await draw(scale));
        if (scale === lowest) break;
      }
      if (bytes.length > maxCopy)
        fail("Copie PDF de plus de 24 Mo : découpez le PDF.");
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
        text: next,
        ...(crops.length && { crops }),
        note: missing.length
          ? lacking(
              "redessinée sans les pixels d’origine",
              "redessinées sans les pixels d’origine",
            ) + " Vérifiez chaque page avant de la partager."
          : read.length
            ? "Pages devenues des images, avec le texte reconnu pour l’IA : vérifiez chaque page avant de la partager."
            : "Ce PDF ne se modifie pas directement : ses pages sont devenues des images.",
      };
    },
  };
}

/**
 * The copy that keeps the pages of the original, or undefined when this PDF
 * cannot be edited in place. It is read back before use: its text must be the
 * expected one, and no protected value may remain.
 */
async function faithful(
  data: Uint8Array,
  pages: Page[],
  texts: Map<number, string>,
  edits: Map<number, { start: number; end: number; text: string }[]>,
  protect: string[],
): Promise<Uint8Array | undefined> {
  let bytes: Uint8Array;
  try {
    bytes = editPdf(
      data,
      pages.map((p) => p.items.map((i) => i.str)),
      pages.map((p) =>
        p.items.flatMap((_, i): Edit[] =>
          (edits.get(p.first + i) ?? []).map((e) => ({ item: i, ...e })),
        ),
      ),
      measurer(),
    );
  } catch (e) {
    if (e instanceof Unsupported) return undefined;
    throw e;
  }
  if (bytes.length > maxCopy) return undefined;
  return (await readsBack(bytes, pages, texts, protect)) ? bytes : undefined;
}

// Reopen only the generated text layer. Do not start a second OCR or rendering pass.
export async function copyPageTexts(bytes: Uint8Array) {
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    enableXfa: false,
    stopAtErrors: true,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const result: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      result.push(
        content.items
          .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : ""))
          .join(""),
      );
    }
    return result;
  } finally {
    await task.destroy();
  }
}

/** Whether a written PDF reads back with the expected text of each page,
 * and without any protected value. */
async function readsBack(
  bytes: Uint8Array,
  pages: Page[],
  texts: Map<number, string>,
  protect: string[],
) {
  try {
    const actual = await copyPageTexts(bytes);
    if (actual.length !== pages.length) return false;
    for (const [n, p] of pages.entries()) {
      const read = strip(actual[n]);
      const expected = p.items
        .map((item, i) => texts.get(p.first + i) ?? item.str)
        .join("");
      if (read !== strip(expected)) return false;
      for (const value of protect)
        if (strip(value) && read.includes(strip(value))) return false;
    }
  } catch {
    return false;
  }
  return true;
}

/**
 * The restitution of an image copy with the original pixels of its values
 * put back, from the crops kept when that copy was written. A crop is put
 * back only when its page, the page size and each code it covered are found
 * again exactly where they were written, and its image has the expected
 * size. Missing are the values whose pixels could not be put back.
 */
async function pixelsBack(
  pages: Page[],
  found: { code: string; value: string }[],
  texts: Map<number, string>,
  originals: Crop[],
  protect: string[],
  most: number,
): Promise<
  { bytes?: Uint8Array; missing: string[]; restored: number } | undefined
> {
  // Only a restitution writes values in place of codes.
  const values = new Map(
    found
      .filter((s) => /^\[\[[A-Z]+_[0-9A-Z]+\]\]$/.test(s.code))
      .map((s) => [s.code, s.value]),
  );
  if (!values.size) return undefined;
  const read = pages.map((p) => {
    const v = p.page.getViewport({ scale: 1 });
    return {
      size: [v.width, v.height] as [number, number],
      anchors: p.copy ?? [],
    };
  });
  const candidates = matching(originals, read);
  let pasted: Crop[] = [];
  let bytes: Uint8Array | undefined;
  if (candidates.length) {
    const out: OutPage[] = [];
    for (const [n, p] of pages.entries()) {
      const mine = candidates.filter((c) => c.page === n);
      const { canvas, ctx, viewport } = await paint(
        p.page,
        mine[0]?.scale ?? most,
      );
      for (const c of mine) {
        if (Math.abs(viewport.scale - c.scale) > 1e-9) continue;
        const [x0, y0] = viewport.convertToViewportPoint(c.rect[0], c.rect[3]);
        const [x1, y1] = viewport.convertToViewportPoint(c.rect[2], c.rect[1]);
        const bitmap = await createImageBitmap(
          new Blob([c.png], { type: "image/png" }),
        ).catch(() => undefined);
        if (!bitmap) continue;
        if (
          bitmap.width === Math.round(x1 - x0) &&
          bitmap.height === Math.round(y1 - y0)
        ) {
          ctx.drawImage(bitmap, Math.round(x0), Math.round(y0));
          pasted.push(c);
        }
        bitmap.close();
      }
      const base = p.page.getViewport({ scale: 1 });
      out.push({
        width: base.width,
        height: base.height,
        jpeg: await jpegOf(canvas),
        pixels: [canvas.width, canvas.height],
        texts: p.items.map((item, i) => ({
          matrix: item.transform as Matrix,
          text: texts.get(p.first + i) ?? item.str,
          width:
            item.width /
            (Math.hypot(item.transform[0], item.transform[1]) || 1),
          style: styleOf(p.page, item.fontName),
        })),
      });
      canvas.width = canvas.height = 0;
    }
    if (pasted.length) {
      bytes = writePdf(out);
      if (
        bytes.length > maxCopy ||
        !(await readsBack(bytes, pages, texts, protect))
      ) {
        bytes = undefined;
        pasted = [];
      }
    }
  }
  // A value gets its pixels back when every place its code is written was
  // under a crop put back.
  const missing: string[] = [];
  for (const [token, value] of values) {
    const spans = found.filter((s) => s.code === token).length;
    const places = read.flatMap((p, n) =>
      p.anchors.filter((a) => a.token === token).map((a) => ({ n, a })),
    );
    const back =
      places.length === spans &&
      places.every(({ n, a }) =>
        pasted.some(
          (c) => c.page === n && c.anchors.some((b) => sameAnchor(a, b)),
        ),
      );
    if (!back) missing.push(value);
  }
  return { bytes, missing, restored: values.size - missing.length };
}

/**
 * Where each code is written in the text of a page, from its own text
 * matrices and strings: the text pdf.js extracts merges neighbouring runs.
 */
function written(ops: { fnArray: number[]; argsArray: unknown[] }) {
  const anchors: Anchor[] = [];
  let matrix: number[] | undefined;
  for (const [i, f] of ops.fnArray.entries()) {
    const args = ops.argsArray[i] as unknown[] | null;
    if (f === pdfjs.OPS.setTextMatrix) {
      const m = Array.from((args?.[0] ?? []) as ArrayLike<number>);
      matrix = m.length === 6 && m.every(Number.isFinite) ? m : undefined;
    } else if (f === pdfjs.OPS.showText && matrix) {
      const glyphs = (args?.[0] ?? []) as unknown[];
      const text = glyphs
        .map((g) =>
          g && typeof g === "object" && "unicode" in g
            ? String((g as { unicode: unknown }).unicode)
            : "",
        )
        .join("");
      anchors.push(...anchorsOf(matrix as Matrix, text));
      // A string shown after another, without a matrix of its own, starts
      // where the last one ended: not written by Plivoile.
      matrix = undefined;
    }
  }
  return anchors;
}

async function jpegOf(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) return fail("Rendu du PDF impossible sur ce poste.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** A band of a canvas as a PNG, lossless. */
async function pngOf(data: ImageData) {
  const canvas = document.createElement("canvas");
  canvas.width = data.width;
  canvas.height = data.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return fail("Rendu du PDF impossible sur ce poste.");
  ctx.putImageData(data, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  canvas.width = canvas.height = 0;
  if (!blob) return fail("Rendu du PDF impossible sur ce poste.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Widths in em, with the fonts that share the metrics of the PDF ones. */
function measurer() {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return fail("Rendu du PDF impossible sur ce poste.");
  const families: Record<Family, string> = {
    sans: "Arial, Helvetica, sans-serif",
    serif: '"Times New Roman", Times, serif',
    mono: '"Courier New", Courier, monospace',
  };
  return (text: string, style: number, family: Family) => {
    ctx.font =
      (style & 2 ? "italic " : "") +
      (style & 1 ? "bold " : "") +
      "100px " +
      families[family];
    return ctx.measureText(text).width / 100;
  };
}

/** The page as an image, and on a page read by text recognition, the pixels
 * each cover hides. */
async function render(
  p: Page,
  texts: Map<number, string>,
  most: number,
  index: number,
): Promise<{ page: OutPage; crops: Crop[] }> {
  const base = p.page.getViewport({ scale: 1 });
  const { canvas, ctx, viewport } = await paint(p.page, most);

  // Covers: the changed runs are hidden under the colour of the page around
  // them, then their new text is written in the colour and weight of the
  // text it replaces. All the covers come first, so that none hides the
  // descenders of a line written just above it.
  const font = 100;
  const fontOf = (style: number) =>
    (style & 2 ? "italic " : "") +
    (style & 1 ? "bold " : "") +
    font +
    "px Arial, Helvetica, sans-serif";
  const runs = p.items.map((item) => ({
    ...item,
    style: styleOf(p.page, item.fontName),
  }));
  const margin = p.ocr ? recognized : printed;
  const pixels = new Pixels(ctx, viewport.transform, margin);
  const { covers, texts: layer } = layoutPage(
    runs,
    (i) => texts.get(p.first + i),
    (text, style) => {
      ctx.font = fontOf(style);
      return ctx.measureText(text).width / font;
    },
    (t) => {
      // Pixels to the right edge, over the pixels of one em across.
      const m = pdfjs.Util.transform(viewport.transform, t);
      const em = Math.hypot(m[0], m[1]);
      return m[1] === 0 && m[0] > 0 ? (canvas.width - m[4]) / em : Infinity;
    },
    (t, from) => pixels.clear(t, from),
  );
  const painted = covers.map((c) => {
    const back = pixels.background(c.transform, c.box);
    return { c, back, ink: pixels.ink(c.transform, c.reach, back) };
  });
  // What each cover will hide, as the page shows it before any cover.
  const hidden = p.ocr
    ? painted.map(({ c }) => {
        const b = pixels.bounds(
          c.transform,
          -margin.pad,
          c.box + margin.pad + margin.tail,
          low,
          high,
        );
        return b.w > 0 && b.h > 0
          ? { b, data: ctx.getImageData(b.left, b.top, b.w, b.h) }
          : undefined;
      })
    : [];
  for (const { c, back } of painted) {
    const m = pdfjs.Util.transform(viewport.transform, c.transform);
    ctx.save();
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.fillStyle = rgb(back);
    ctx.fillRect(
      -margin.pad,
      low,
      margin.pad +
        Math.max(c.box, Math.min(c.box + margin.pad + margin.tail, c.edge)),
      high - low,
    );
    ctx.restore();
  }
  for (const { c, ink } of painted) {
    const m = pdfjs.Util.transform(viewport.transform, c.transform);
    ctx.save();
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.font = fontOf(c.style);
    ctx.fillStyle = rgb(ink);
    ctx.scale(c.scale / font, -1 / font);
    ctx.fillText(c.text, 0, 0);
    ctx.restore();
  }

  const jpeg = await jpegOf(canvas);
  canvas.width = canvas.height = 0;

  // Text layer in the space of the new page (points, y up).
  const flip = pdfjs.Util.transform(
    [1, 0, 0, -1, 0, base.height],
    base.transform,
  );
  const out: OutPage = {
    width: base.width,
    height: base.height,
    jpeg,
    pixels: [Math.ceil(viewport.width), Math.ceil(viewport.height)],
    texts: layer.map((t) => ({
      matrix: pdfjs.Util.transform(flip, t.transform) as Matrix,
      text: t.text,
      width: t.width,
      style: t.style,
    })),
  };
  // Each crop holds the codes written in its band. A cover that only hides
  // the end of a value split across runs holds no code: it goes with the
  // cover before it, where that value starts.
  const anchors = out.texts.flatMap((t) =>
    layerAnchors(t.matrix, t.text, t.width),
  );
  const crops: Crop[] = [];
  let previous: Anchor[] = [];
  for (const h of hidden) {
    if (!h) continue;
    const [x0, y0] = viewport.convertToPdfPoint(h.b.left, h.b.top);
    const [x1, y1] = viewport.convertToPdfPoint(
      h.b.left + h.b.w,
      h.b.top + h.b.h,
    );
    const rect: Crop["rect"] = [
      Math.min(x0, x1),
      Math.min(y0, y1),
      Math.max(x0, x1),
      Math.max(y0, y1),
    ];
    const own = anchors.filter(
      (a) => inside(rect, a.from) && inside(rect, a.to),
    );
    const held = own.length ? own : previous;
    previous = held;
    if (!held.length) continue;
    crops.push({
      page: index,
      size: [base.width, base.height],
      scale: viewport.scale,
      rect,
      anchors: held,
      codes: anchors,
      png: await pngOf(h.data),
    });
  }
  return { page: out, crops };
}

/** Page `page` drawn for the reader, at `scale` pixels per point. */
// The drawing under way on each canvas: a new one cancels it, as pdf.js
// draws only once at a time on a canvas.
const drawing = new WeakMap<HTMLCanvasElement, { cancel: () => void }>();

async function drawPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
) {
  drawing.get(canvas)?.cancel();
  const viewport = page.getViewport({ scale });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const task = page.render({
    canvas,
    canvasContext: ctx,
    viewport,
    annotationMode: pdfjs.AnnotationMode.DISABLE,
  });
  drawing.set(canvas, task);
  try {
    await task.promise;
  } finally {
    if (drawing.get(canvas) === task) drawing.delete(canvas);
  }
}

/** The pages of a written PDF, such as the copy about to be saved. */
export async function previewPdf(data: Uint8Array): Promise<Preview> {
  const task = pdfjs.getDocument({
    data: data.slice(),
    useSystemFonts: true,
    enableXfa: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  const pages: PDFPageProxy[] = [];
  const placed: Preview["pages"] = [];
  // Offsets in the text `copyPageTexts` reads, its pages joined by "\n\n".
  let at = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { width, height, transform } = page.getViewport({ scale: 1 });
    const boxes: Box[] = [];
    for (const i of (await page.getTextContent()).items) {
      if (!("str" in i)) continue;
      const box = boxOf(
        pdfjs.Util.transform(transform, i.transform),
        i.width,
        { width, height },
        at,
        i.str.length,
        i.str,
      );
      if (box) boxes.push(box);
      at += i.str.length + (i.hasEOL ? 1 : 0);
    }
    at += 2;
    pages.push(page);
    placed.push({ width, height, boxes });
  }
  return {
    pages: placed,
    draw: (n, canvas, scale) => drawPage(pages[n], canvas, scale),
    close: () => void task.destroy(),
  };
}

/** The page on a white canvas, at `most` pixels per point or fewer. */
async function paint(page: PDFPageProxy, most: number) {
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(
    most,
    Math.sqrt(maxPixels / (base.width * base.height)),
  );
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return fail("Rendu du PDF impossible sur ce poste.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
    annotationMode: pdfjs.AnnotationMode.DISABLE,
  }).promise;
  return { canvas, ctx, viewport };
}

// Bold or italic, as the PDF's font says: 1 bold, 2 italic.
function styleOf(page: PDFPageProxy, name: string) {
  try {
    if (!page.commonObjs.has(name)) return 0;
    const f = page.commonObjs.get(name) as {
      name?: string;
      bold?: boolean;
      black?: boolean;
      italic?: boolean;
    };
    const n = f.name ?? "";
    return (
      (f.bold || f.black || /bold|black|heavy|semibold|demi/i.test(n) ? 1 : 0) |
      (f.italic || /italic|oblique/i.test(n) ? 2 : 0)
    );
  } catch {
    return 0;
  }
}

// A cover, in em of its run: a little wider than the run, from below the
// descenders to above the accents, short of the lines above and below.
const low = -0.25,
  high = 0.95;
/** Room a cover takes beyond its run: `pad` each side, `tail` after it. */
type Margin = { pad: number; tail: number };
// The width of a run of the PDF is that of its font, which the last glyph
// may pass.
const printed: Margin = { pad: 0.15, tail: 0.3 };
// A run read by text recognition ends where its ink ends, and the next word
// may start a quarter of an em later: a wider cover would eat into it.
const recognized: Margin = { pad: 0.06, tail: 0 };
type Rgb = [number, number, number];
const rgb = (c: Rgb) => `rgb(${c.map(Math.round).join(",")})`;
const far = (c: Rgb, d: Uint8ClampedArray, i: number) =>
  Math.max(
    Math.abs(d[i] - c[0]),
    Math.abs(d[i + 1] - c[1]),
    Math.abs(d[i + 2] - c[2]),
  );
const white: Rgb = [255, 255, 255];

/** The page as rendered, before any cover. */
class Pixels {
  private ctx: CanvasRenderingContext2D;
  private view: number[];
  private margin: Margin;
  constructor(ctx: CanvasRenderingContext2D, view: number[], margin: Margin) {
    this.ctx = ctx;
    this.view = view;
    this.margin = margin;
  }
  /** Pixel bounds of a rectangle in em of a run, clamped to the canvas. */
  bounds(t: Matrix, x0: number, x1: number, y0: number, y1: number) {
    const m = pdfjs.Util.transform(this.view, t);
    const xs: number[] = [],
      ys: number[] = [];
    for (const [x, y] of [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ]) {
      xs.push(m[0] * x + m[2] * y + m[4]);
      ys.push(m[1] * x + m[3] * y + m[5]);
    }
    const { width, height } = this.ctx.canvas;
    const left = Math.max(0, Math.floor(Math.min(...xs)));
    const top = Math.max(0, Math.floor(Math.min(...ys)));
    const right = Math.min(width, Math.ceil(Math.max(...xs)));
    const bottom = Math.min(height, Math.ceil(Math.max(...ys)));
    return { left, top, w: right - left, h: bottom - top, m };
  }
  /** Most frequent colour just around a cover: the page behind the text. */
  background(t: Matrix, box: number): Rgb {
    const { pad, tail } = this.margin;
    const b = this.bounds(t, -pad, box + pad + tail, low, high);
    const ring = 3;
    const left = Math.max(0, b.left - ring),
      top = Math.max(0, b.top - ring);
    const w = Math.min(this.ctx.canvas.width, b.left + b.w + ring) - left;
    const h = Math.min(this.ctx.canvas.height, b.top + b.h + ring) - top;
    if (w <= 0 || h <= 0) return white;
    const d = this.ctx.getImageData(left, top, w, h).data;
    // The most frequent shade, then its most frequent exact colour: an
    // average would tint a white page with the noise of a JPEG.
    const shades = new Map<number, number>();
    const exact = new Map<number, number>();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const px = left + x,
          py = top + y;
        if (
          px >= b.left &&
          px < b.left + b.w &&
          py >= b.top &&
          py < b.top + b.h
        )
          continue;
        const i = (y * w + x) * 4;
        const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
        exact.set(key, (exact.get(key) ?? 0) + 1);
        const shade = key & 0xf8f8f8;
        shades.set(shade, (shades.get(shade) ?? 0) + 1);
      }
    let shade = -1;
    for (const [k, n] of shades)
      if (shade < 0 || n > shades.get(shade)!) shade = k;
    let best = -1;
    for (const [k, n] of exact)
      if ((k & 0xf8f8f8) === shade && (best < 0 || n > exact.get(best)!))
        best = k;
    return best < 0 ? white : [best >> 16, (best >> 8) & 255, best & 255];
  }
  /** Colour of the text a cover replaces: its strongest pixels. */
  ink(t: Matrix, reach: number, back: Rgb): Rgb {
    const fallback: Rgb =
      back[0] + back[1] + back[2] > 384 ? [29, 39, 51] : white;
    const b = this.bounds(t, 0, reach, -0.2, 0.75);
    if (b.w <= 0 || b.h <= 0) return fallback;
    const d = this.ctx.getImageData(b.left, b.top, b.w, b.h).data;
    let most = 0;
    for (let i = 0; i < d.length; i += 4)
      most = Math.max(most, far(back, d, i));
    if (most < 64) return fallback;
    const sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < d.length; i += 4)
      if (far(back, d, i) >= most * 0.85) {
        sum[0] += d[i];
        sum[1] += d[i + 1];
        sum[2] += d[i + 2];
        n++;
      }
    return [sum[0] / n, sum[1] / n, sum[2] / n];
  }
  /** How far in em the line stays blank after `from`, short of the next
   * text by a cover's margin. Only for text written left to right. */
  clear(t: Matrix, from: number) {
    const m = pdfjs.Util.transform(this.view, t);
    if (m[1] !== 0 || m[2] !== 0 || m[0] <= 0 || m[3] >= 0) return from;
    const back = this.background(t, from);
    const { pad, tail } = this.margin;
    // Past the run's own last glyph, which may reach a little beyond it.
    const b = this.bounds(t, from + pad + tail, 1e6, low, high);
    if (b.w <= 0 || b.h <= 0) return from;
    const d = this.ctx.getImageData(b.left, b.top, b.w, b.h).data;
    let end = b.w;
    for (let x = 0; x < b.w && end === b.w; x++)
      for (let y = 0; y < b.h; y++)
        if (far(back, d, (y * b.w + x) * 4) > 48) {
          end = x;
          break;
        }
    const limit = (b.left + end - m[4]) / m[0] - pad - tail - 0.1;
    return Math.max(from, limit);
  }
}

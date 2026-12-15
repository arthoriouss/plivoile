// Reads a PDF with pdf.js (loaded only when a PDF is imported) and builds
// the copy described in pdf.ts. Runs in the browser: rendering needs a
// canvas.
import * as pdfjs from "pdfjs-dist";
import type { PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { fail, maxText, type Office } from "./ooxml";
import { remap, writePdf, type Matrix, type OutPage, type Piece } from "./pdf";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const maxPages = 50;
const maxCopy = 24_000_000;
const maxPixels = 16_000_000;

type Page = { page: PDFPageProxy; items: TextItem[]; first: number };

const imageOps = new Set([
  pdfjs.OPS.paintImageXObject,
  pdfjs.OPS.paintInlineImageXObject,
  pdfjs.OPS.paintImageMaskXObject,
  pdfjs.OPS.paintImageXObjectRepeat,
  pdfjs.OPS.paintInlineImageXObjectGroup,
  pdfjs.OPS.paintImageMaskXObjectGroup,
  pdfjs.OPS.paintImageMaskXObjectRepeat,
]);

export async function readPdf(data: Uint8Array): Promise<Office> {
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
  if (doc.numPages > maxPages)
    fail("PDF de plus de " + maxPages + " pages : découpez-le.");
  const pages: Page[] = [];
  let images = 0,
    count = 0;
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
    const items = content.items.filter((i): i is TextItem => "str" in i);
    const ops = await page.getOperatorList({
      annotationMode: pdfjs.AnnotationMode.DISABLE,
    });
    const pictures = ops.fnArray.filter((f) => imageOps.has(f)).length;
    if (!items.some((i) => i.str.trim()) && pictures)
      fail(
        "Page " +
          n +
          " sans texte lisible : PDF numérisé. La reconnaissance de texte n’est pas encore prise en charge.",
      );
    images += pictures;
    pages.push({ page, items, first: count });
    count += items.length;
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
  if (!text.trim()) fail("Ce PDF ne contient aucun texte.");
  if (text.length > maxText)
    fail("Document de plus de 100 000 caractères : découpez-le.");

  return {
    format: "pdf",
    text,
    images,
    notes: [],
    check:
      "J’ai vérifié " +
      (doc.numPages > 1 ? "les " + doc.numPages + " pages" : "la page") +
      " du PDF : aucune donnée à protéger n’y figure en image, en signature ou en dessin.",
    async write(spans, protect) {
      const { texts, text: next } = remap(pieces, spans(text));
      for (const value of protect)
        for (const t of [...texts.values(), next])
          if (value && t.includes(value))
            fail(
              "Une valeur protégée subsiste dans le texte du PDF : export bloqué. Signalez ce cas.",
            );
      const out: OutPage[] = [];
      for (const p of pages) out.push(await render(p, texts));
      const bytes = writePdf(out);
      if (bytes.length > maxCopy)
        fail("Copie PDF de plus de 24 Mo : découpez le PDF.");
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
        text: next,
      };
    },
  };
}

async function render(p: Page, texts: Map<number, string>): Promise<OutPage> {
  const base = p.page.getViewport({ scale: 1 });
  const scale = Math.min(2, Math.sqrt(maxPixels / (base.width * base.height)));
  const viewport = p.page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return fail("Rendu du PDF impossible sur ce poste.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await p.page.render({
    canvas,
    canvasContext: ctx,
    viewport,
    annotationMode: pdfjs.AnnotationMode.DISABLE,
  }).promise;

  // Covers: the whole run is hidden, then its new text is written on it.
  p.items.forEach((item, i) => {
    const next = texts.get(p.first + i);
    if (next === undefined) return;
    if (item.dir === "ttb")
      fail(
        "Une valeur protégée est écrite verticalement dans le PDF : ce cas n’est pas encore pris en charge.",
      );
    const m = pdfjs.Util.transform(viewport.transform, item.transform);
    const size = Math.hypot(item.transform[0], item.transform[1]) || 1;
    const width = item.width / size;
    const font = 100;
    ctx.save();
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.font = font + "px Arial, Helvetica, sans-serif";
    const needed = (ctx.measureText(next).width / font) * 0.55;
    const box = Math.max(width, needed);
    ctx.fillStyle = "#eceff3";
    ctx.fillRect(-0.15, -0.35, box + 0.3, 1.5);
    ctx.fillStyle = "#1d2733";
    ctx.scale(1 / font, -1 / font);
    ctx.fillText(next, 0, 0, box * font);
    ctx.restore();
  });

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob) return fail("Rendu du PDF impossible sur ce poste.");
  const jpeg = new Uint8Array(await blob.arrayBuffer());
  canvas.width = canvas.height = 0;

  // Text layer in the space of the new page (points, y up).
  const flip = pdfjs.Util.transform(
    [1, 0, 0, -1, 0, base.height],
    base.transform,
  );
  return {
    width: base.width,
    height: base.height,
    jpeg,
    pixels: [Math.ceil(viewport.width), Math.ceil(viewport.height)],
    texts: p.items.map((item, i) => ({
      matrix: pdfjs.Util.transform(flip, item.transform) as Matrix,
      text: texts.get(p.first + i) ?? item.str,
      width:
        item.width / (Math.hypot(item.transform[0], item.transform[1]) || 1),
    })),
  };
}

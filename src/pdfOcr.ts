// Text recognition for PDF pages that have no text layer: scans, and text
// printed as drawings. The words found become runs placed where they are on
// the page, so that the copy is built as for any PDF that is rendered.
// Everything runs here, from files served by the app: nothing is sent.
import { fail } from "./ooxml";

/** A box in pixels of the rendered page, y down. */
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type OcrWord = { text: string; confidence: number; bbox: Box };
export type OcrLine = {
  words: OcrWord[];
  bbox: Box;
  baseline?: Box;
  rowAttributes?: { row_height?: number; descenders?: number };
};
/** The fields of a pdf.js TextItem that the copy uses. */
export type OcrRun = {
  str: string;
  dir: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
};

/** Below this confidence, in %, a word is counted as uncertain. */
export const unsure = 60;
/** Below this mean confidence, in %, a page is refused. */
export const refused = 65;

/**
 * Runs of the words of each line, in the space of the PDF page: one run per
 * word, ending with the space that follows it, so that the text reads as
 * the page. `toPdf` turns a pixel into a point of the page, `scale` is the
 * number of pixels per point.
 */
export function ocrRuns(
  lines: OcrLine[],
  toPdf: (x: number, y: number) => number[],
  scale: number,
): OcrRun[] {
  const runs: OcrRun[] = [];
  for (const line of lines) {
    const words = line.words.filter((w) => w.text.trim());
    if (!words.length) continue;
    // Row height runs from the baseline to the top of the capitals; with
    // the descenders, it is about the size of the font.
    const row = line.rowAttributes;
    const size = Math.max(
      1,
      row?.row_height
        ? row.row_height + Math.abs(row.descenders ?? 0)
        : line.bbox.y1 - line.bbox.y0,
    );
    const b =
      line.baseline && line.baseline.x1 > line.baseline.x0
        ? line.baseline
        : undefined;
    const baseAt = (x: number) =>
      b
        ? b.y0 + ((b.y1 - b.y0) * (x - b.x0)) / (b.x1 - b.x0)
        : line.bbox.y1 - size * 0.2;
    // A line a little askew is written level: a scan is rarely straight,
    // and the copy handles level lines best.
    let angle = b ? Math.atan2(b.y1 - b.y0, b.x1 - b.x0) : 0;
    if (Math.abs(angle) < 0.02) angle = 0;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    words.forEach((word, i) => {
      const last = i === words.length - 1;
      const x = word.bbox.x0;
      const y = baseAt(x);
      // To the middle of the space after it: the cover of a changed word
      // then never reaches the next one.
      const end = last
        ? word.bbox.x1
        : (word.bbox.x1 + words[i + 1].bbox.x0) / 2;
      const a = toPdf(x, y);
      const right = toPdf(x + size * cos, y + size * sin);
      const up = toPdf(x + size * sin, y - size * cos);
      runs.push({
        str: word.text.trim() + (last ? "" : " "),
        dir: "ltr",
        transform: [
          right[0] - a[0],
          right[1] - a[1],
          up[0] - a[0],
          up[1] - a[1],
          a[0],
          a[1],
        ],
        width: Math.max(0, end - x) / scale,
        height: size / scale,
        fontName: "",
        hasEOL: last,
      });
    });
  }
  return runs;
}

// Dot leaders, as in a table of contents: read as words, poorly, though
// there is nothing to read in them.
const leader = /[.·…_]{4,}/u;

/**
 * Mean confidence of a page, weighted by the length of each word. Words
 * that hold dot leaders are left out of it.
 */
export function confidenceOf(lines: OcrLine[]) {
  let sum = 0,
    chars = 0,
    uncertain = 0;
  for (const line of lines)
    for (const w of line.words) {
      const n = w.text.trim().length;
      if (!n || leader.test(w.text)) continue;
      sum += w.confidence * n;
      chars += n;
      if (w.confidence < unsure) uncertain++;
    }
  return { mean: chars ? sum / chars : 100, chars, uncertain };
}

const legible = /[\p{L}\p{N}]/u;

/** Whether a line was read too poorly to tell what it holds. */
function unreadable(line: OcrLine) {
  const words = line.words.filter(
    (w) => legible.test(w.text) && !leader.test(w.text),
  );
  const doubtful = words.filter(
    (w) => w.confidence < unsure && w.text.trim().length > 1,
  ).length;
  return doubtful >= 2 && confidenceOf([{ ...line, words }]).mean < refused;
}

/**
 * The first line read too poorly, counted from 1, or 0. A page may read well
 * on the whole and hold one line that could not be read, as where a frame
 * overlaps the text: a value there is neither found nor hidden. Words without
 * a letter or a digit are left out: lines and specks read as "|" or "—".
 */
export function illegibleLine(lines: OcrLine[]) {
  return lines.findIndex(unreadable) + 1;
}

/** The text of a line as the copy reads it: words split by one space. */
export const lineText = (line: OcrLine) =>
  line.words
    .map((w) => w.text.trim())
    .filter(Boolean)
    .join(" ");

/**
 * Refuses a page read too poorly to protect what it holds. A page that reads
 * well may still hold lines that could not be read: their text is returned,
 * to be masked whole unless a person checks them against the original.
 */
export function checkPage(n: number, lines: OcrLine[]) {
  const c = confidenceOf(lines);
  const illegible =
    c.chars && c.mean >= refused
      ? lines.filter(unreadable).map(lineText).filter(Boolean)
      : [];
  if (c.chars && c.mean < refused)
    fail(
      "Page " +
        n +
        " : texte reconnu trop incertain (" +
        Math.round(c.mean) +
        " % de confiance). Une valeur mal lue resterait visible dans la copie : export impossible. Utilisez un scan plus net (300 dpi, page droite) ou le PDF d’origine.",
    );
  return { ...c, illegible };
}

/**
 * Maps a point of a page turned `quarter` quarter turns clockwise back to the
 * page as painted, `width` by `height` pixels.
 */
export function unturn(quarter: 0 | 1 | 3, width: number, height: number) {
  type Point = [number, number];
  if (quarter === 1) return (x: number, y: number): Point => [y, height - x];
  if (quarter === 3) return (x: number, y: number): Point => [width - y, x];
  return (x: number, y: number): Point => [x, y];
}

/** A copy of a canvas turned `quarter` quarter turns clockwise. */
export function turn(canvas: HTMLCanvasElement, quarter: 1 | 3) {
  const { width, height } = canvas;
  const out = document.createElement("canvas");
  out.width = height;
  out.height = width;
  const ctx = out.getContext("2d");
  if (!ctx) return fail("Rendu du PDF impossible sur ce poste.");
  if (quarter === 1) ctx.translate(height, 0);
  else ctx.translate(0, width);
  ctx.rotate(((quarter === 1 ? 1 : -1) * Math.PI) / 2);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

/**
 * Erases dot leaders and dotted lines from a page before it is read: chains
 * of five dots or more, level and evenly spaced. Text recognition reads them
 * as words and makes up letters. `scale` is the number of pixels per point.
 */
export function eraseLeaders(ctx: CanvasRenderingContext2D, scale: number) {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  const k = scale / (300 / 72);
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) {
    const j = i * 4;
    dark[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2] < 160 ? 1 : 0;
  }
  // Connected dark shapes small and square enough to be dots.
  type Dot = { x0: number; y0: number; x1: number; y1: number };
  const dots: Dot[] = [];
  const small = 12 * k;
  const stack: number[] = [];
  for (let start = 0; start < dark.length; start++) {
    if (dark[start] !== 1) continue;
    dark[start] = 2;
    stack.push(start);
    let x0 = width,
      y0 = height,
      x1 = 0,
      y1 = 0,
      area = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width,
        y = (i - x) / width;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const next = [
        x > 0 ? i - 1 : -1,
        x < width - 1 ? i + 1 : -1,
        y > 0 ? i - width : -1,
        y < height - 1 ? i + width : -1,
      ];
      for (const j of next)
        if (j >= 0 && dark[j] === 1) {
          dark[j] = 2;
          stack.push(j);
        }
    }
    const w = x1 - x0 + 1,
      h = y1 - y0 + 1;
    if (
      w <= small &&
      h <= small &&
      Math.abs(w - h) <= 4 * k &&
      area >= 0.5 * w * h
    )
      dots.push({ x0, y0, x1, y1 });
  }
  // Chains: on one level, each dot close after the one before.
  dots.sort((a, b) => a.y1 - b.y1 || a.x0 - b.x0);
  const used = new Set<Dot>();
  let erased = 0;
  for (const first of dots) {
    if (used.has(first)) continue;
    const chain = [first];
    let last = first;
    for (const next of dots) {
      if (next.y1 - last.y1 > 3 * k) break;
      if (used.has(next) || next === last || next.x0 <= last.x1) continue;
      if (Math.abs(next.y1 - last.y1) <= 3 * k && next.x0 - last.x1 <= 20 * k) {
        chain.push(next);
        last = next;
      }
    }
    if (chain.length < 5) continue;
    for (const dot of chain) {
      used.add(dot);
      for (let y = dot.y0; y <= dot.y1; y++)
        for (let x = dot.x0; x <= dot.x1; x++) {
          const j = (y * width + x) * 4;
          d[j] = d[j + 1] = d[j + 2] = 255;
        }
    }
    erased++;
  }
  if (erased) ctx.putImageData(image, 0, 0);
  return erased;
}

type Recognizer = {
  recognize: (
    image: HTMLCanvasElement,
    options: object,
    output: { blocks: boolean; text: boolean },
  ) => Promise<{
    data: {
      blocks: { paragraphs: { lines: OcrLine[] }[] }[] | null;
    };
  }>;
  terminate: () => Promise<unknown>;
};

/** One recognizer for the pages of a document, made on first use. */
export function recognizer() {
  let made: Promise<Recognizer> | undefined;
  const make = async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    const at = (path: string) => new URL(path, document.baseURI).href;
    return (await createWorker("fra", OEM.LSTM_ONLY, {
      workerPath: at("ocr/worker.min.js"),
      corePath: at("ocr/core.wasm.js"),
      langPath: at("ocr").replace(/\/$/, ""),
      workerBlobURL: false,
      gzip: true,
      // Nothing kept between sessions, nothing fetched from elsewhere.
      cacheMethod: "none",
    })) as unknown as Recognizer;
  };
  return {
    async lines(canvas: HTMLCanvasElement): Promise<OcrLine[]> {
      made ??= make();
      let worker: Recognizer;
      try {
        worker = await made;
      } catch {
        return fail(
          "Reconnaissance de texte indisponible sur ce poste : le PDF ne peut pas être lu.",
        );
      }
      const { data } = await worker.recognize(
        canvas,
        {},
        { blocks: true, text: false },
      );
      return (data.blocks ?? []).flatMap((b) =>
        b.paragraphs.flatMap((p) => p.lines),
      );
    },
    async close() {
      if (made) await made.then((w) => w.terminate()).catch(() => undefined);
    },
  };
}

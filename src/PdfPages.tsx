import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  pageOf,
  rectsOf,
  type Box,
  type Preview,
  type Rect,
} from "./pdfPreview";

export type PageMark = {
  start: number;
  end: number;
  kind: "prot" | "risk" | "hint";
  /** Shown over the value when the page shows the copy. */
  label?: string;
};
type Placed = Rect & { kind: PageMark["kind"]; label?: string };

// Pixels a page canvas may hold: enough for a sharp A4 at 300 %.
const maxPixels = 24_000_000;
// Pages drawn ahead of the reader, above and below the visible ones.
const ahead = "800px 0px";

/** The marks of each page, from the document offsets. */
function placed(preview: Preview, marks: PageMark[]) {
  const pages: Placed[][] = preview.pages.map(() => []);
  const bounds = preview.pages.map((p) =>
    p.boxes.length
      ? [p.boxes[0].start, p.boxes[p.boxes.length - 1].end]
      : [0, 0],
  );
  for (const m of marks)
    bounds.forEach(([from, to], n) => {
      if (m.end <= from || m.start >= to) return;
      for (const r of rectsOf(preview.pages[n].boxes, m.start, m.end))
        pages[n].push({ ...r, kind: m.kind, label: m.label });
    });
  return pages;
}

function PageCanvas({
  preview,
  n,
  scale,
  near,
}: {
  preview: Preview;
  n: number;
  scale: number;
  near: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    if (!near) {
      // A page far from the reader gives its memory back.
      c.width = c.height = 0;
      setDrawn(false);
      return;
    }
    const { width, height } = preview.pages[n];
    const ratio = window.devicePixelRatio || 1;
    const pixels = Math.min(
      scale * ratio,
      Math.sqrt(maxPixels / (width * height)),
    );
    let live = true;
    preview
      .draw(n, c, pixels)
      .then(() => live && setDrawn(true))
      .catch(() => live && setDrawn(false));
    return () => {
      live = false;
    };
  }, [preview, n, scale, near]);
  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className={drawn ? "drawn" : undefined}
    />
  );
}

/**
 * The text of a page, invisible over its runs, so that the reader selects
 * words where they see them. Each run is squeezed to its width on the page.
 */
function TextLayer({
  boxes,
  text,
  high,
}: {
  boxes: Box[];
  text: string;
  high: number;
}) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    layer.current?.querySelectorAll<HTMLElement>("span").forEach((s) => {
      const want = s.parentElement!.clientWidth * Number(s.dataset.w);
      const has = s.scrollWidth;
      s.style.transform = has && want ? "scaleX(" + want / has + ")" : "";
    });
  }, [boxes, text, high]);
  return (
    <div className="pdf-text" ref={layer} aria-hidden="true">
      {boxes.map((b, i) => (
        <span
          key={i}
          data-w={b.w}
          style={{
            left: b.x * 100 + "%",
            top: b.y * 100 + "%",
            height: b.h * 100 + "%",
            fontSize: (b.h * high) / 1.15,
          }}
        >
          {text.slice(b.start, b.end)}
        </span>
      ))}
    </div>
  );
}

/**
 * The pages of a PDF, drawn as they come into view, with the review marks
 * over them. `cover` shows each protected value hidden under its label, as
 * a preview of the copy.
 */
export function PdfPages({
  preview,
  marks,
  cover,
  zoom,
  scroller,
  onScroll,
  onPage,
  onPick,
  text,
  onSelect,
}: {
  preview: Preview;
  marks: PageMark[];
  cover: boolean;
  /** Times the width that fits the pane. */
  zoom: number;
  scroller: RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  onPage?: (n: number) => void;
  /** A click on a value left readable. */
  onPick?: (start: number, end: number) => void;
  /** The document text: laid over the pages, it can be selected. */
  text?: string;
  /** The mouse let go over the pages, after a selection perhaps. */
  onSelect?: () => void;
}) {
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState<Set<number>>(() => new Set([0]));
  const pages = useMemo(() => placed(preview, marks), [preview, marks]);
  const widest = Math.max(...preview.pages.map((p) => p.width), 1);
  // Points to pixels: the widest page fills the pane at 100 %.
  const scale = (Math.max(width - 32, 120) / widest) * zoom;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const sized = new ResizeObserver(() => setWidth(el.clientWidth));
    sized.observe(el);
    setWidth(el.clientWidth);
    const seen = new IntersectionObserver(
      (entries) =>
        setNear((before) => {
          const next = new Set(before);
          for (const e of entries) {
            const n = Number((e.target as HTMLElement).dataset.page);
            if (e.isIntersecting) next.add(n);
            else next.delete(n);
          }
          return next;
        }),
      { root: el, rootMargin: ahead },
    );
    el.querySelectorAll(".pdf-page").forEach((p) => seen.observe(p));
    return () => {
      sized.disconnect();
      seen.disconnect();
    };
  }, [scroller, preview]);
  function scrolled() {
    onScroll?.();
    const el = scroller.current;
    if (!el || !onPage) return;
    // The page across the upper third of the pane is the current one.
    const line = el.getBoundingClientRect().top + el.clientHeight / 3;
    let n = 0;
    el.querySelectorAll<HTMLElement>(".pdf-page").forEach((p, i) => {
      if (p.getBoundingClientRect().top <= line) n = i;
    });
    // At the bottom, the last page is current even when it cannot reach the
    // top of the pane.
    const end = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
    onPage(end && el.scrollTop > 0 ? preview.pages.length - 1 : n);
  }
  return (
    <div
      className="sheet pdf-pages"
      ref={scroller}
      tabIndex={0}
      onScroll={scrolled}
      onMouseUp={onSelect}
    >
      {preview.pages.map((p, n) => (
        <div
          key={n}
          className="pdf-page"
          data-page={n}
          role="img"
          aria-label={"Page " + (n + 1) + " sur " + preview.pages.length}
          style={{ width: p.width * scale, height: p.height * scale }}
        >
          <PageCanvas
            preview={preview}
            n={n}
            scale={scale}
            near={near.has(n)}
          />
          {text && near.has(n) && (
            <TextLayer boxes={p.boxes} text={text} high={p.height * scale} />
          )}
          {pages[n].map((r, i) => {
            const covered = cover && r.kind === "prot";
            const high = r.h * p.height * scale;
            // A label fits the value it hides: smaller type first, down to
            // a readable size, then the label widens past it.
            const room = r.w * p.width * scale - 4;
            const fit =
              covered && r.label
                ? Math.max(room / (r.label.length * 0.6), 7)
                : high;
            const style = {
              left: r.x * 100 + "%",
              top: r.y * 100 + "%",
              width: r.w * 100 + "%",
              height: r.h * 100 + "%",
              fontSize: Math.max(Math.min(high * 0.72, fit), 5),
            };
            const pickable = !!onPick && r.kind !== "prot";
            return (
              <span
                key={i}
                className={
                  "pdf-mark " +
                  r.kind +
                  (covered ? " cover" : "") +
                  (pickable ? " pickable" : "")
                }
                data-start={r.start}
                data-end={r.end}
                style={style}
                onClick={pickable ? () => onPick?.(r.start, r.end) : undefined}
              >
                {covered && r.label}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Brings a passage into view and makes it blink, in each pane given. */
export function revealPage(
  panes: (HTMLElement | null)[],
  preview: Preview,
  start: number,
  end: number,
) {
  const n = pageOf(preview.pages, start, end);
  if (n < 0) return false;
  for (const pane of panes) {
    if (!pane) continue;
    const mark = pane.querySelector<HTMLElement>(
      '.pdf-mark[data-start="' + start + '"]',
    );
    const page = pane.querySelector<HTMLElement>(
      '.pdf-page[data-page="' + n + '"]',
    );
    const target = mark ?? page;
    if (!target) continue;
    target.scrollIntoView({ block: "center", inline: "nearest" });
    pane
      .querySelectorAll(".pdf-mark.spot")
      .forEach((m) => m.classList.remove("spot"));
    pane
      .querySelectorAll<HTMLElement>('.pdf-mark[data-start="' + start + '"]')
      .forEach((m) => m.classList.add("spot"));
  }
  return true;
}

/** Shows page `n` (from 0) at the top of each pane. */
export function goToPage(panes: (HTMLElement | null)[], n: number) {
  for (const pane of panes)
    pane
      ?.querySelector<HTMLElement>('.pdf-page[data-page="' + n + '"]')
      ?.scrollIntoView({ block: "start" });
}

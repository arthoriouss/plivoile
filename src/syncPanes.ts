// Links the two sheets of the review: the same passage at the top of both,
// and a selection in one highlighted in the other. Each segment of a sheet
// carries the source offsets it shows (`data-at`, `data-end`): plain text
// shows them as is, a hit may show a label of another length.

const HIGHLIGHT = "plivoile-sync";

const segmentsOf = (sheet: HTMLElement) => [
  ...sheet.querySelectorAll<HTMLElement>("[data-at]"),
];
const startOf = (el: HTMLElement) => Number(el.dataset.at);
const endOf = (el: HTMLElement) => Number(el.dataset.end);
const plain = (el: HTMLElement) => el.dataset.plain !== undefined;

/** Source offset of a DOM point inside a sheet, or undefined elsewhere. */
export function offsetOf(
  node: Node,
  offset: number,
  edge: "start" | "end",
): number | undefined {
  const parent = node instanceof Element ? node : node.parentElement;
  const segment = parent?.closest<HTMLElement>("[data-at]");
  if (segment) {
    if (plain(segment) && node.nodeType === Node.TEXT_NODE)
      return startOf(segment) + offset;
    if (plain(segment) && node === segment)
      return offset ? endOf(segment) : startOf(segment);
    return edge === "start" ? startOf(segment) : endOf(segment);
  }
  // Between segments: the point is a child index of their container.
  if (!(node instanceof Element)) return;
  const after = node.childNodes[offset];
  if (after instanceof HTMLElement && after.dataset.at) return startOf(after);
  const before = node.childNodes[offset - 1];
  if (before instanceof HTMLElement && before.dataset.at) return endOf(before);
}

/** The segment showing `offset`, by binary search over source order. */
function segmentAt(segments: HTMLElement[], offset: number) {
  let low = 0,
    high = segments.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (startOf(segments[mid]) <= offset) low = mid;
    else high = mid - 1;
  }
  return segments[low];
}

function place(
  range: Range,
  segments: HTMLElement[],
  offset: number,
  edge: "start" | "end",
) {
  // An end sits after the character before it, never in the next segment.
  const segment = segmentAt(
    segments,
    edge === "end" ? Math.max(offset - 1, 0) : offset,
  );
  const text = segment.firstChild;
  const set = edge === "start" ? "setStart" : "setEnd";
  if (plain(segment) && text?.nodeType === Node.TEXT_NODE) {
    const inside = Math.min(
      Math.max(offset - startOf(segment), 0),
      text.textContent?.length ?? 0,
    );
    range[set](text, inside);
  } else if (edge === "start" && offset < endOf(segment))
    range.setStartBefore(segment);
  else range[edge === "start" ? "setStartAfter" : "setEndAfter"](segment);
}

/** The range of a sheet that shows the source offsets [start, end). */
export function rangeOf(sheet: HTMLElement, start: number, end: number) {
  const segments = segmentsOf(sheet);
  if (!segments.length) return;
  const range = document.createRange();
  place(range, segments, start, "start");
  if (end > start) place(range, segments, end, "end");
  else range.collapse(true);
  return range;
}

// Scrolls a pane itself caused, so its own scroll event is not echoed back.
const driven = new WeakMap<HTMLElement, number>();

function scrollTo(pane: HTMLElement, top: number) {
  const max = pane.scrollHeight - pane.clientHeight;
  const next = Math.round(Math.min(Math.max(top, 0), max));
  if (Math.abs(pane.scrollTop - next) < 1) return;
  driven.set(pane, next);
  pane.scrollTop = next;
}

/** Whether this scroll event came from a sync rather than the reader. */
export function echoed(pane: HTMLElement) {
  const expected = driven.get(pane);
  if (expected === undefined) return false;
  driven.delete(pane);
  return Math.abs(pane.scrollTop - expected) <= 1;
}

// The first line visible in a pane, as a source offset.
function topLine(pane: HTMLElement) {
  const box = pane.getBoundingClientRect();
  const style = getComputedStyle(pane);
  const x = box.left + parseFloat(style.paddingLeft) + 2;
  for (const y of [box.top + 2, box.top + 12, box.top + 24]) {
    const caret = document.caretRangeFromPoint?.(x, y);
    if (!caret || !pane.contains(caret.startContainer)) continue;
    const offset = offsetOf(caret.startContainer, caret.startOffset, "start");
    if (offset !== undefined) return offset;
  }
}

// Top of the line showing `offset`: its character, or the label in its place.
function lineTop(sheet: HTMLElement, offset: number) {
  const segments = segmentsOf(sheet);
  if (!segments.length) return;
  const segment = segmentAt(segments, offset);
  const text = segment.firstChild;
  if (plain(segment) && text?.nodeType === Node.TEXT_NODE) {
    const length = text.textContent?.length ?? 0;
    const at = Math.min(Math.max(offset - startOf(segment), 0), length - 1);
    const range = document.createRange();
    range.setStart(text, Math.max(at, 0));
    range.setEnd(text, Math.min(Math.max(at, 0) + 1, length));
    const rect = range.getClientRects()[0];
    if (rect) return rect.top;
  }
  return segment.getClientRects()[0]?.top;
}

/** Bring the passage at the top of `from` to the top of `to`. */
export function follow(from: HTMLElement, to: HTMLElement) {
  if (from.scrollTop <= 0) return scrollTo(to, 0);
  if (from.scrollTop + from.clientHeight >= from.scrollHeight - 1)
    return scrollTo(to, to.scrollHeight);
  const offset = topLine(from);
  const here = offset === undefined ? undefined : lineTop(from, offset);
  const there = offset === undefined ? undefined : lineTop(to, offset);
  if (here === undefined || there === undefined) {
    // No text under the top edge: keep the same share of the document.
    const share = from.scrollTop / (from.scrollHeight - from.clientHeight);
    return scrollTo(to, share * (to.scrollHeight - to.clientHeight));
  }
  const shift = here - from.getBoundingClientRect().top;
  const gap = there - to.getBoundingClientRect().top;
  scrollTo(to, to.scrollTop + gap - shift);
}

const highlights = () =>
  typeof Highlight !== "undefined" && typeof CSS !== "undefined"
    ? CSS.highlights
    : undefined;

// Brings `range` into view in `sheet` if it is hidden, a third down.
function reveal(sheet: HTMLElement, range: Range) {
  const pane = sheet.getBoundingClientRect();
  const box = range.getBoundingClientRect();
  if (box.top < pane.top || box.bottom > pane.bottom)
    scrollTo(
      sheet,
      sheet.scrollTop + box.top - pane.top - (pane.height - box.height) / 3,
    );
}

/** Highlight [start, end) in `sheet`, bringing it into view if hidden. */
export function mirror(sheet: HTMLElement, start: number, end: number) {
  clearMirror();
  const range = end > start ? rangeOf(sheet, start, end) : undefined;
  if (!range || !highlights()) return;
  highlights()!.set(HIGHLIGHT, new Highlight(range));
  reveal(sheet, range);
}

/**
 * Show [start, end) in every sheet given: in view, and highlighted where the
 * browser can. Each sheet shows the source offsets, whatever it prints.
 */
export function spotlight(
  sheets: (HTMLElement | null)[],
  start: number,
  end: number,
) {
  clearMirror();
  const ranges: Range[] = [];
  for (const sheet of sheets) {
    const range = sheet && end > start ? rangeOf(sheet, start, end) : undefined;
    if (!sheet || !range) continue;
    reveal(sheet, range);
    ranges.push(range);
  }
  if (ranges.length) highlights()?.set(HIGHLIGHT, new Highlight(...ranges));
}

export function clearMirror() {
  highlights()?.delete(HIGHLIGHT);
}

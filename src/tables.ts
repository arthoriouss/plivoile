// Tables of a document: which cells sit under which column title. The title
// is the label of its cells, as "Né le :" is in a sentence, and no value
// runs from one cell into the next.

/** A cell in the document text, and where it stands across the page. */
export type Cell = { start: number; end: number; left: number; right: number };
/**
 * Rows of cells; an empty row ends a table. `aligned`: cells hold the true
 * column of a Word or Excel table. Otherwise positions are read from a PDF
 * page or counted in tabbed text, and only clear alignments are used.
 */
export type Grid = { rows: Cell[][]; aligned: boolean };
/** A cell under a title that says what it holds; null: never a name. */
export type Field = { start: number; end: number; kind: string | null };

const titles: [string | null, string][] = [
  ["DOB", "date de naissance|date naissance|ne le|nee le|ne(e) le|naissance"],
  [
    "PER",
    "nom|prenom|prenoms|nom et prenom|nom et prenoms|nom prenom|prenom nom|" +
      "prenom et nom|noms et prenoms|nom complet|nom de famille|" +
      "nom de naissance|nom d'usage|nom du salarie|salarie|salariee|" +
      "salarie(e)|collaborateur|contact|interlocuteur|representant|" +
      "representant legal|signataire|dirigeant|gerant|president|associe|" +
      "actionnaire|beneficiaire|titulaire|conjoint|locataire",
  ],
  [
    "ORG",
    "societe|raison sociale|denomination|denomination sociale|entreprise|" +
      "client|fournisseur|tiers|filiale|entite|employeur|banque|assureur|" +
      "bailleur|creancier|debiteur|nom du client|nom du fournisseur",
  ],
  ["ADR", "adresse|adresse postale|siege|siege social|domicile"],
  ["LOC", "ville|commune|localite|lieu de naissance"],
  [
    null,
    "journal|code journal|emploi|fonction|poste|qualite|qualification|metier|" +
      "profession|statut|methode|methode de consolidation|unite|devise|lien",
  ],
];
const kinds = new Map(
  titles.flatMap(([kind, names]) =>
    names.split("|").map((name) => [name, kind] as const),
  ),
);
/** What a column holds by its title, undefined when it does not say. */
export function columnKind(title: string) {
  const name = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[\s*]+|[\s*:.]+$/g, "");
  return kinds.get(name) ?? kinds.get(name.replace(/s$/, ""));
}

// Fillers and sums stand in any column.
const filler =
  /^(?:(?:sous[- ])?total|totaux|n[ée]ant|idem|divers|autres?|vacant|aucune?|n\/?[acd]|[àa] d[ée]finir|non (?:communiqu|renseign)[ée]e?s?)(?!\p{L})/iu;
const months =
  "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre";
const date = new RegExp(
  "^(?:\\d{1,2}([/.-])\\d{1,2}\\1(?:\\d{4}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|" +
    `\\d{1,2}(?:er)? (?:${months}) \\d{4})$`,
  "iu",
);
// Excel keeps a date as a number of days: 1910 to 2036.
const serial = /^(?:[4-9]\d{3}|[1-4]\d{4})$/;
/** Whether a cell can hold what its title announces. */
export function holds(kind: string, value: string, aligned = false) {
  if (!value || value.length > 120 || filler.test(value)) return false;
  if (kind === "DOB")
    return date.test(value) || (aligned && serial.test(value));
  const letters = value.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 2 || !/\p{Lu}/u.test(value)) return false;
  if (kind === "PER") return !/[\d@%€]/.test(value) && words(value) <= 6;
  if (kind === "ORG" || kind === "LOC") return words(value) <= 10;
  return true;
}
const words = (value: string) => value.split(/\s+/).length;

/** The cells of tabbed text, for a table pasted from a spreadsheet. */
export function tabGrid(text: string): Grid {
  const rows: Cell[][] = [];
  let at = 0;
  for (const line of text.split("\n")) {
    const row: Cell[] = [];
    if (line.includes("\t")) {
      let start = at;
      line.split("\t").forEach((value, i) => {
        row.push({ start, end: start + value.length, left: i, right: i + 1 });
        start += value.length + 1;
      });
    }
    rows.push(row);
    at += line.length + 1;
  }
  return { rows, aligned: false };
}

type Run = {
  str: string;
  transform: number[];
  width: number;
  hasEOL: boolean;
};
/**
 * The cells of one PDF page: runs of a line parted by more than a space.
 * `at(i)` is where run i starts in the document text.
 */
export function pageRows(runs: Run[], at: (i: number) => number): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let line: number[] | undefined;
  const close = () => {
    rows.push(row.length > 1 ? row : []);
    row = [];
    line = undefined;
  };
  runs.forEach((run, i) => {
    const t = run.transform;
    if (run.str.trim()) {
      const size = Math.hypot(t[2], t[3]) || 1;
      if (t[1] || t[2] || t[0] <= 0) {
        // Turned text has no row to read.
        row = [];
        line = undefined;
      } else {
        if (line && Math.abs(line[5] - t[5]) > size / 2) close();
        const last = row.at(-1);
        const cell = {
          start: at(i),
          end: at(i) + run.str.length,
          left: t[4],
          right: t[4] + run.width,
        };
        if (last && cell.left >= last.left && cell.left - last.right < size)
          Object.assign(last, { end: cell.end, right: cell.right });
        else row.push(cell);
        line = t;
      }
    }
    if (run.hasEOL) close();
  });
  close();
  return rows;
}

const trimmed = (text: string, cell: Cell): Cell => {
  const value = text.slice(cell.start, cell.end);
  const start = cell.start + value.length - value.trimStart().length;
  return {
    ...cell,
    start,
    end: Math.max(start, cell.end - value.length + value.trimEnd().length),
  };
};

/** Cells whose column title says what they hold, or that they hold no name. */
export function fields(text: string, grid: Grid): Field[] {
  const found: Field[] = [];
  let head: { cell: Cell; kind: string | null | undefined }[] = [];
  for (const raw of grid.rows) {
    const row = raw.map((cell) => trimmed(text, cell));
    const value = (cell: Cell) => text.slice(cell.start, cell.end);
    if (!grid.aligned && row.filter((c) => c.end > c.start).length < 2)
      head = [];
    if (!row.length) {
      head = [];
      continue;
    }
    const under = (cell: Cell) =>
      head.filter((h) => h.cell.left < cell.right && cell.left < h.cell.right);
    // "Conjoint" or "Gérant" under "Lien" or "Fonction" is a value.
    const own = row.map((cell) => ({
      cell,
      kind: under(cell).some((h) => h.kind === null)
        ? undefined
        : columnKind(value(cell)),
    }));
    // A row of titles names a column and holds no figure but a year.
    if (
      row.length > 1 &&
      own.some((c) => c.kind !== undefined) &&
      !row.some((c) =>
        /\d{3}|\d[/.-]\d/.test(
          value(c).replace(/(?<![\d/.-])(?:19|20)\d\d\b/g, ""),
        ),
      )
    ) {
      head = own;
      continue;
    }
    if (!head.length) continue;
    const paired = !grid.aligned && row.length === head.length;
    // Tabbed text that lost its empty cells cannot be aligned again.
    if (!grid.aligned && !paired && Number.isInteger(head[0].cell.right))
      continue;
    row.forEach((cell, i) => {
      const over = paired ? [head[i]] : under(cell);
      const kind = over.length === 1 ? over[0].kind : undefined;
      if (kind === undefined || cell.end <= cell.start) return;
      if (kind === null || holds(kind, value(cell), grid.aligned))
        found.push({ start: cell.start, end: cell.end, kind });
    });
  }
  return found;
}

/** Cut a span at the edges of the cells it crosses. */
export function cutter(text: string, grid: Grid) {
  const edges = new Set<number>();
  for (const row of grid.rows)
    for (const cell of row) edges.add(cell.start).add(cell.end);
  for (let i = text.indexOf("\t"); i !== -1; i = text.indexOf("\t", i + 1))
    edges.add(i).add(i + 1);
  const sorted = [...edges].sort((a, b) => a - b);
  return (start: number, end: number): [number, number][] => {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle] <= start) low = middle + 1;
      else high = middle;
    }
    const parts: [number, number][] = [];
    let from = start;
    for (; low < sorted.length && sorted[low] < end; low++) {
      parts.push([from, sorted[low]]);
      from = sorted[low];
    }
    parts.push([from, end]);
    return parts.flatMap(([a, b]): [number, number][] => {
      const cell = trimmed(text, { start: a, end: b, left: 0, right: 0 });
      return cell.end > cell.start ? [[cell.start, cell.end]] : [];
    });
  };
}

/** Whether a part cut out of a value still looks like its kind. */
export function plausible(kind: string, part: string) {
  const digits = part.match(/\d/g)?.length ?? 0;
  if (kind === "PER") return !digits && /\p{Lu}\p{L}/u.test(part);
  if (kind === "ORG" || kind === "LOC") return /\p{Lu}\p{L}/u.test(part);
  if (kind === "ADR") return digits > 0 && /\p{L}{3}/u.test(part);
  return digits >= 5;
}

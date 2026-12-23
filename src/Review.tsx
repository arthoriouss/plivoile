import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  FileText,
  Info,
  Minus,
  Plus,
  Search,
  ShieldCheck,
} from "lucide-react";
import { exportName } from "./exportName";
import { goToPage, PdfPages, revealPage, type PageMark } from "./PdfPages";
import {
  kindName,
  labels,
  locate,
  missing,
  restore,
  RestoreError,
  suggest,
  transform,
  makeEntry,
  relatedEntry,
  fold,
  dictionaryHits,
  type Entry,
  type Span,
  type Term,
} from "./engine";
import { painted } from "./painted";
import type { Preview } from "./pdfPreview";
import { textCopy, verifyCopy, type Source } from "./documents";
import { leftovers, type Leftover } from "./residuals";
import { recheck, type Finding } from "./recheck";
import { formEntry, nameForms, personLike, type NameForm } from "./nameForms";

// Why the other form of a person is left unticked, for the list.
const flags: Record<NonNullable<NameForm["flag"]>, string> = {
  common: "aussi un mot ou un prénom courant",
  shared: "commun à plusieurs personnes protégées",
  given: "prénom seul",
};
import { connector } from "./connector";
import { PrivacySummary, type Confirmation } from "./PrivacySummary";
import { summarizePrivacy } from "./privacyStats";
import { save } from "./storage";
import { find, marks, outside, type Hit } from "./marks";

// To paste before the documents in the AI tool, so that the codes come back
// intact. Holds no value of the document.
export const aiBrief =
  "Ces documents sont pseudonymisés. Chaque code entre doubles crochets, comme [[PER_…]] ou [[ORG_…]], remplace une donnée confidentielle : personne, société, adresse, IBAN, numéro. Dans toutes tes réponses et dans tout document que tu produis :\n" +
  "1. Recopie chaque code à l’identique, crochets compris, sans espace ni mise en forme à l’intérieur.\n" +
  "2. Ne traduis pas, n’abrège pas, n’accorde pas et ne fusionne jamais deux codes ; n’en invente aucun.\n" +
  "3. Pour désigner une personne, une société ou un lieu, réutilise son code plutôt qu’un pronom ou une description.\n" +
  "Des codes dont l’identifiant commence par les mêmes huit caractères, comme [[PER_1A2B3C4D…]] et [[NOM_1A2B3C4D…]], désignent la même personne ou la même donnée écrite autrement (nom seul, initiale, majuscules) : garde chaque code tel quel.\n" +
  "4. Ne cherche pas à deviner la valeur d’origine d’un code.\n" +
  "Les montants ne sont pas masqués : tu peux calculer avec.";
// The entries protecting the forms a copy left readable, each restored as
// written: in the family of the value or person it belongs to.
function variantEntries(left: Leftover[], known: Entry[]) {
  const out: Entry[] = [];
  const seen = new Set(known.map((e) => e.value));
  for (const { entry, variants, forms } of left)
    for (const value of variants) {
      if (seen.has(value)) continue;
      seen.add(value);
      const form = forms?.find((f) => f.value === value);
      out.push(
        form
          ? formEntry(form, [...known, ...out])
          : relatedEntry(entry, value, entry.kind, [...known, ...out]),
      );
    }
  return out;
}
// Where a reply breaks, as a line and an excerpt the user can search for.
function located(text: string, e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  if (!(e instanceof RestoreError)) return message;
  const line = text.slice(0, e.at).split("\n").length;
  const excerpt = text
    .slice(e.at, e.at + 40)
    .split("\n")[0]
    .trim();
  return (
    message + " Ligne " + line + (excerpt ? " : « " + excerpt + " »." : ".")
  );
}
import { ReplyComparison } from "./ReplyComparison";
import type { Mission, MissionEvent } from "./history";
import type { Crop } from "./pdfPixels";
import type { Analysis } from "./hybrid";
import {
  clearMirror,
  echoed,
  follow,
  mirror,
  offsetOf,
  spotlight,
} from "./syncPanes";

export type Job = {
  project?: Mission;
  source: Source;
  name: string;
  back: boolean;
  entries: Entry[];
  analysis: Analysis;
  // Engine candidates offered for confirmation, such as places.
  hints?: string[];
  // Their kind, as the engine gave it; a hint without one is a place.
  hinted?: Term[];
  // Values of a kind the settings leave out, offered for confirmation.
  withheld?: Term[];
  // Values the settings leave visible: never suggested.
  visible?: string[];
  // Engine candidates that crossed another protected value.
  dropped?: number;
  // For a restitution: original pixels kept with the project's PDF copies.
  originals?: Crop[];
  // For a restitution: the codes that left in the project's copies; unknown
  // for a vault file or a project older than this list.
  sent?: string[];
};
type Props = {
  job: Job;
  mission: Entry[];
  missionId: string | null;
  // Saves the mission to its project, with the export once it is written;
  // the written file is kept with the project, to download it again.
  record: (
    event?: Omit<MissionEvent, "at" | "file" | "originals">,
    written?: Blob,
    crops?: Crop[],
    sent?: string[],
  ) => Promise<{ originalsLost: boolean }>;
  // False when the history only lasts for this session.
  kept: boolean;
  // Values a recheck of a copy found and the user left visible, in this
  // project: no longer findings.
  cleared: string[];
  onClear: (value: string) => void;
  onExit: () => void;
  onAdd: (...added: Entry[]) => void;
  onMessage: (m: string) => void;
  onCancel: () => void;
};
type View = "original" | "split" | "copy";
// Zoom steps of the pages, as times the width that fits the pane.
const zooms = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

const count = (n: number, word: string) => n + " " + word + (n > 1 ? "s" : "");
// Kinds and numbers only: the values are listed below the message.
const foundNames: Record<string, [string, string]> = {
  EMAIL: ["adresse e-mail", "adresses e-mail"],
  TEL: ["numéro de téléphone", "numéros de téléphone"],
  IBAN: ["IBAN", "IBAN"],
  CARTE: ["numéro de carte bancaire", "numéros de carte bancaire"],
  NIR: ["numéro de sécurité sociale", "numéros de sécurité sociale"],
  TVA: ["numéro de TVA", "numéros de TVA"],
  SIREN: ["SIREN", "SIREN"],
  SIRET: ["SIRET", "SIRET"],
};
function recheckMessage(found: Finding[]) {
  const kinds = new Map<string, number>();
  for (const f of found) kinds.set(f.kind, (kinds.get(f.kind) ?? 0) + 1);
  const parts = [...kinds].map(([kind, n]) => {
    const [one, many] = foundNames[kind] ?? [kindName(kind), kindName(kind)];
    return n + " " + (n > 1 ? many : one);
  });
  const list =
    parts.length > 1
      ? parts.slice(0, -1).join(", ") + " et " + parts.at(-1)
      : parts[0];
  return (
    "Revérification de la copie : les règles retrouvent " +
    list +
    " en clair, sans décision de votre part. Protégez chaque valeur, ou laissez-la visible s’il s’agit d’une donnée sans risque. Export bloqué."
  );
}
type Failure = {
  // The protection the export was refused for: a change makes it stale.
  for: Span[];
  message: string;
  left?: ReturnType<typeof leftovers>;
  // Identifiers the recheck of the written copy found, never decided.
  found?: Finding[];
};

function Sheet({
  text,
  hits,
  render,
}: {
  text: string;
  hits: Hit[];
  render: (hit: Hit, raw: string) => ReactNode;
}) {
  // Each segment carries the source offsets it shows, to link both sheets.
  const plain = (from: number, to: number) =>
    to > from && (
      <span key={"t" + from} data-at={from} data-end={to} data-plain="">
        {text.slice(from, to)}
      </span>
    );
  let pos = 0;
  const parts = hits.flatMap((h) => {
    const before = plain(pos, h.start);
    pos = h.end;
    return [
      before,
      <span key={h.start} data-at={h.start} data-end={h.end}>
        {render(h, text.slice(h.start, h.end))}
      </span>,
    ];
  });
  return (
    <div>
      {parts}
      {plain(pos, text.length)}
    </div>
  );
}

export function Review({
  job,
  mission,
  missionId,
  record,
  kept,
  cleared,
  onClear,
  onExit,
  onAdd,
  onMessage,
  onCancel,
}: Props) {
  const { source, entries, back, analysis } = job;
  // Without the engine, the rules alone need a confirmed full reading.
  const partial = analysis === "partial" || analysis === "cancelled";
  const [view, setView] = useState<View>("split");
  const [ignored, setIgnored] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  // Suggestions whose box the user changed from its default.
  const [flipped, setFlipped] = useState<string[]>([]);
  const [manual, setManual] = useState("");
  const [picked, setPicked] = useState("");
  const privacy = useRef<HTMLDialogElement>(null);
  const [summary, setSummary] = useState<Confirmation>();
  const [busy, setBusy] = useState(false);
  // The copy is confirmed: its screen stays until the file is written.
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const failed = useRef<HTMLDivElement>(null);
  const [partialOk, setPartialOk] = useState(false);
  const [imagesOk, setImagesOk] = useState(false);
  // A PDF copy can also be its text alone, as a Word file: the main one
  // for a scanned PDF, whose page images cannot hold the codes cleanly.
  const pdf = !back && source.office?.format === "pdf";
  const [asText, setAsText] = useState(!!source.office?.scanned);
  const textOut = pdf && asText;
  const check = back || textOut ? undefined : source.office?.check;
  const images = back || textOut ? 0 : check ? 1 : (source.office?.images ?? 0);
  const list = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);
  // Side by side, both sheets show the same passage and a selection in one
  // is highlighted in the other.
  const sheetLeft = useRef<HTMLDivElement>(null);
  const sheetRight = useRef<HTMLDivElement>(null);
  const linked = view === "split";
  // A PDF is shown as its pages; its text stays one click away, to select.
  // A PDF reply is shown as its pages too, with the original values over
  // the codes.
  const preview = source.office?.preview;
  const [layout, setLayout] = useState<"pages" | "text">(
    preview ? "pages" : "text",
  );
  const paged = !!preview && layout === "pages";
  const [zoom, setZoom] = useState(1);
  const [pageAt, setPageAt] = useState(0);
  const pagesLeft = useRef<HTMLDivElement>(null);
  const pagesRight = useRef<HTMLDivElement>(null);
  const echo = useRef<HTMLElement | null>(null);
  // Side by side, both panes show the same place of the same page.
  function pagesScrolled(from: HTMLElement | null, to: HTMLElement | null) {
    if (!linked || !from || !to) return;
    if (echo.current === from) {
      echo.current = null;
      return;
    }
    if (to.scrollTop === from.scrollTop && to.scrollLeft === from.scrollLeft)
      return;
    echo.current = to;
    to.scrollTop = from.scrollTop;
    to.scrollLeft = from.scrollLeft;
  }
  const panes = () => [pagesLeft.current, pagesRight.current];
  function turnTo(n: number) {
    setPageAt(n);
    goToPage(panes(), n);
  }
  const frame = useRef(0);
  function scrolled(from: HTMLDivElement | null, to: HTMLDivElement | null) {
    if (!linked || !from || !to || echoed(from)) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => follow(from, to));
  }
  useEffect(() => {
    if (!linked) return clearMirror();
    function selected() {
      const selection = document.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      const [left, right] = [sheetLeft.current, sheetRight.current];
      const from = [left, right].find(
        (s) => s && range && s.contains(range.commonAncestorContainer),
      );
      // A click inside a sheet decides for itself; elsewhere it clears.
      if (!range || !from) return range && clearMirror();
      if (range.collapsed) return;
      const start = offsetOf(range.startContainer, range.startOffset, "start");
      const end = offsetOf(range.endContainer, range.endOffset, "end");
      if (start === undefined || end === undefined) return;
      mirror(from === left ? right! : left!, start, end);
    }
    document.addEventListener("selectionchange", selected);
    return () => {
      document.removeEventListener("selectionchange", selected);
      cancelAnimationFrame(frame.current);
      clearMirror();
    };
  }, [linked]);
  // A click on a value shows the same value in the other sheet.
  function clicked(e: MouseEvent, other: HTMLDivElement | null) {
    if (!linked || !other || !document.getSelection()?.isCollapsed) return;
    const segment = (e.target as Element).closest<HTMLElement>("[data-at]");
    if (!segment || segment.dataset.plain !== undefined) return clearMirror();
    mirror(other, Number(segment.dataset.at), Number(segment.dataset.end));
  }
  const names = useMemo(() => labels(mission), [mission]);
  // Recompute the document only when what is protected changes, never on
  // each keystroke in the passphrase or manual field (100k-char documents).
  const {
    active,
    visible,
    hints,
    spans,
    problem,
    hits,
    counts,
    left: exceptions,
    forms,
  } = useMemo(() => {
    const text = source.text;
    const active = entries.filter((e) => !ignored.includes(e.token));
    const visible = entries.filter((e) => ignored.includes(e.token));
    const values = new Set(entries.map((e) => e.value));
    // Values the settings leave visible, as the document writes them:
    // no suggestion inside them either ("Orme" of "Orme SAS").
    const left = dictionaryHits(
      text,
      (job.visible ?? []).map((value) => ({ value, kind: "LIBRE" })),
    ).map((t) => ({ ...t, token: "" }));
    const leftFolded = new Set(left.map((t) => fold(t.value)));
    const hints = back
      ? []
      : [
          ...new Set([
            ...(job.withheld ?? []).map((w) => w.value),
            ...(job.hints ?? []),
            // Also when the longer one was dismissed: it is settled.
            ...suggest(
              text,
              [...entries, ...left],
              [
                ...(job.withheld ?? []).map((w) => w.value),
                ...(job.hints ?? []),
              ],
            ),
          ]),
        ].filter(
          (s) =>
            !dismissed.includes(s) &&
            !values.has(s) &&
            (!leftFolded.has(fold(s)) ||
              job.withheld?.some((w) => w.value === s)),
        );
    let spans: Span[] = [];
    let problem = "";
    try {
      spans = back ? restore(text, entries) : locate(text, active);
      if (!spans.length)
        problem = "Sélectionnez au moins une valeur à protéger.";
    } catch (e) {
      problem = located(text, e);
    }
    // The other forms of the protected people come first: "M. PELLERIN"
    // for "Gaston Pellerin".
    const found = back
      ? []
      : nameForms(text, active, spans).filter(
          (f) =>
            !dismissed.includes(f.value) &&
            // A category the settings only signal stays theirs to settle.
            !job.withheld?.some((w) => w.value === f.value) &&
            !leftFolded.has(fold(f.value)) &&
            !visible.some((e) => e.value === f.value),
        );
    const forms = new Map(found.map((f) => [f.value, f]));
    // A suggestion already hidden wherever it appears has nothing to decide.
    const offered = [...new Set([...forms.keys(), ...hints])].filter((h) =>
      outside(text, spans, h),
    );
    const hits: Hit[] = back
      ? spans.map((s) => ({ ...s, kind: "prot" as const }))
      : marks(
          text,
          spans,
          [...visible.map((e) => e.value), ...dismissed],
          offered,
        );
    const counts = new Map(
      [...entries.map((e) => e.value), ...offered.slice(0, 1)].map((v) => [
        v,
        find(text, v).length,
      ]),
    );
    return {
      active,
      visible,
      hints: offered,
      spans,
      problem,
      hits,
      counts,
      left,
      forms,
    };
  }, [
    source.text,
    entries,
    ignored,
    dismissed,
    back,
    job.hints,
    job.withheld,
    job.visible,
  ]);
  const label = (e: Entry) => names.get(e.token) ?? kindName(e.kind);
  const pageMarks = useMemo<PageMark[]>(
    () =>
      hits.map((h) => ({
        start: h.start,
        end: h.end,
        kind: h.kind,
        label:
          h.entry &&
          (back
            ? h.entry.value
            : (names.get(h.entry.token) ?? kindName(h.entry.kind))),
      })),
    [hits, names, back],
  );
  // Why the last export stopped, next to the button that started it.
  const refused = failure?.for === spans ? failure : undefined;
  useEffect(() => {
    if (refused) failed.current?.focus();
  }, [refused]);
  const variants = [
    ...new Map(
      (refused?.left ?? []).flatMap(({ entry, variants }) =>
        variants.map((v) => [v, entry.kind] as const),
      ),
    ),
  ].filter(([v]) => !entries.some((e) => e.value === v));
  function protectVariants() {
    onAdd(...variantEntries(refused?.left ?? [], entries));
  }
  // What the recheck still holds against the copy: a value left visible
  // since is settled.
  const found = (refused?.found ?? []).filter(
    (f) => !cleared.includes(f.value),
  );
  // A value found again is protected like any other, then the export
  // starts again on the new protection.
  function protectFound(f: Finding) {
    again.current = true;
    resume.current = true;
    onAdd(makeEntry(f.value, f.kind));
  }
  function showFound(value: string) {
    const at = find(source.text, value)[0];
    if (at === undefined) return;
    showAt(at, at + value.length);
  }
  function showAt(at: number, end: number) {
    if (!paged || !revealPage(panes(), preview, at, end))
      spotlight([sheetLeft.current, sheetRight.current], at, end);
  }
  // What a reply leaves out, and the codes the AI had reshaped.
  const absent = useMemo(
    () =>
      back && !problem && job.sent
        ? missing(spans, entries, new Set(job.sent))
        : [],
    [back, problem, spans, entries, job.sent],
  );
  const loose = spans.filter((s) => s.loose).length;
  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(aiBrief);
      onMessage(
        "Consigne copiée. Collez-la dans l’IA avant vos documents pour qu’elle garde les codes intacts.",
      );
    } catch {
      onMessage(
        "Le presse-papiers n’est pas accessible : consigne non copiée.",
      );
    }
  }

  // The places of the suggestion on show, and the one last shown, so that
  // Entrée walks through them in both sheets.
  const hint = hints[0];
  // A value of a kind left out in the settings, and that kind.
  const heldKind = job.withheld?.find((w) => w.value === hint)?.kind;
  const places = useMemo(
    () =>
      hint === undefined
        ? []
        : hits.filter(
            (h) =>
              h.kind === "hint" && source.text.slice(h.start, h.end) === hint,
          ),
    [hits, hint, source.text],
  );
  const [shown, setShown] = useState({ hint: "", at: -1 });
  const at = shown.hint === hint ? shown.at : -1;
  function showNext() {
    if (hint === undefined || !places.length) return;
    const i = (at + 1) % places.length;
    if (!paged || !revealPage(panes(), preview, places[i].start, places[i].end))
      spotlight(
        [sheetLeft.current, sheetRight.current],
        places[i].start,
        places[i].end,
      );
    setShown({ hint, at: i });
  }
  // Once the reader walks the suggestions, the next one is shown as soon as
  // the last is settled.
  const walking = useRef(false);
  useEffect(() => {
    if (!walking.current) return;
    if (hint === undefined) return clearMirror();
    showNext();
    // Only a new suggestion moves the sheets, never a new render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hint]);
  function settle(action: () => void) {
    walking.current = true;
    action();
  }

  function protect(value: string, kind?: string) {
    value = value.trim();
    if (!value || !source.text.includes(value) || value.includes("\n"))
      return onMessage(
        "Saisissez une valeur exacte du document, sur une ligne.",
      );
    if (entries.some((e) => e.value === value))
      return onMessage("Cette valeur figure déjà dans la liste.");
    const form = forms.get(value);
    onAdd(
      form
        ? formEntry(form, entries)
        : makeEntry(
            value,
            kind ?? (personLike(source.text, value) ? "PER" : undefined),
          ),
    );
    setPicked("");
    window.getSelection()?.removeAllRanges();
  }
  // The kind the engine gave a suggestion it alone proposed.
  const hintKind = (value: string) =>
    job.hints?.includes(value)
      ? (job.hinted?.find((t) => t.value === value)?.kind ?? "LOC")
      : undefined;
  // The kind a suggestion is protected as.
  const kindOf = (value: string) =>
    forms.get(value)?.kind ??
    job.withheld?.find((w) => w.value === value)?.kind ??
    hintKind(value);
  // The suggestions by group, in the order of the list.
  const sorted = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const h of hints) {
      const kind = job.withheld?.find((w) => w.value === h)?.kind;
      const model = hintKind(h);
      const name = forms.has(h)
        ? "Autres formes des personnes protégées"
        : kind
          ? kindName(kind)
          : model
            ? kindName(model) + " · analyse approfondie"
            : "Noms propres repérés par les règles";
      by.set(name, [...(by.get(name) ?? []), h]);
    }
    return [...by];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hints, forms, job.withheld, job.hints, job.hinted]);
  /** Settle every suggestion at once: ticked ones protected, the others
   * left visible. */
  // A person or company the engine found stays ticked. A place it alone
  // proposes, or a capitalised word the rules met, is mostly a table heading
  // or a common word on accounting documents: unticked until the user ticks
  // it.
  // The other form of a person is ticked when it can only be that person:
  // not a common word, not a name two people share.
  const offByDefault = (h: string) => {
    const form = forms.get(h);
    if (form) return !form.ticked;
    if (job.withheld?.some((w) => w.value === h)) return false;
    const model = hintKind(h);
    return model !== "PER" && model !== "ORG";
  };
  const unticked = (h: string) => flipped.includes(h) !== offByDefault(h);
  const leaving = hints.filter(unticked).length;
  const plural = (n: number, word: string) => word + (n > 1 ? "s" : "");
  // "Autre forme de Personne 1 · aussi un mot courant". A surname many
  // protected people share names two of them and counts the rest.
  const formNote = (form: NameForm) => {
    const people = form.persons.map((p) => label(p));
    if (people.length > 2)
      return (
        "Commun à " +
        people.length +
        " personnes protégées : " +
        people.slice(0, 2).join(", ") +
        " et " +
        plural(people.length - 2, people.length - 2 + " autre") +
        (form.flag && form.flag !== "shared" ? " · " + flags[form.flag] : "")
      );
    return (
      "Autre forme de " +
      people.join(" ou de ") +
      (form.flag ? " · " + flags[form.flag] : "")
    );
  };
  function applyAll() {
    const keep = hints.filter((h) => !unticked(h));
    const leave = hints.filter(unticked);
    if (keep.length) {
      const added: Entry[] = [];
      for (const h of keep) {
        const form = forms.get(h);
        added.push(
          form
            ? formEntry(form, [...entries, ...added])
            : makeEntry(h, kindOf(h)),
        );
      }
      onAdd(...added);
    }
    if (leave.length) setDismissed([...dismissed, ...leave]);
    setFlipped([]);
    onMessage(
      [
        keep.length &&
          count(keep.length, "suggestion") +
            " " +
            plural(keep.length, "protégée"),
        leave.length &&
          leave.length +
            " " +
            plural(leave.length, "laissée") +
            " " +
            plural(leave.length, "visible"),
      ]
        .filter(Boolean)
        .join(", ") + ".",
    );
  }
  const tick = (values: string[], on: boolean) => {
    // A box differs from its default when ticked yet off by default, or
    // unticked yet on by default.
    const change = values.filter((v) => offByDefault(v) === on);
    const keep = values.filter((v) => offByDefault(v) !== on);
    setFlipped([
      ...new Set([...flipped.filter((v) => !keep.includes(v)), ...change]),
    ]);
  };
  function pick() {
    const text = window.getSelection()?.toString().trim() ?? "";
    setPicked(text && text.length <= 200 && !text.includes("\n") ? text : "");
  }

  const reasons = [
    analysis === "pending" &&
      "Analyse approfondie en cours : patientez avant d’exporter.",
    partial &&
      !partialOk &&
      "Analyse partielle : confirmez votre relecture complète du document.",
    images > 0 &&
      !imagesOk &&
      (check
        ? "Pages non analysées en image : confirmez votre vérification du PDF."
        : "Images non analysées : confirmez qu’elles ne contiennent aucune donnée à protéger."),
    hints.length === 1 &&
      "Protégez ou laissez visible la suggestion « " + hints[0] + " ».",
    hints.length > 1 &&
      "Validez les " +
        hints.length +
        " suggestions de la liste : les cochées seront protégées.",
  ].filter((r): r is string => !!r);
  const blocked = !!problem || reasons.length > 0;

  function showBlocker() {
    if (partial && !partialOk)
      root.current?.querySelector<HTMLElement>("#partial-ok")?.focus();
    else if (images > 0 && !imagesOk)
      root.current?.querySelector<HTMLElement>("#images-ok")?.focus();
    else if (hints.length)
      list.current
        ?.querySelector<HTMLElement>(
          hints.length > 1
            ? ".checklist .apply"
            : ".suggestion .actions button",
        )
        ?.focus();
  }
  // Set when variants were just protected: the export resumes once the
  // protection includes them, and never loops.
  const again = useRef(false);
  const resume = useRef(false);
  useEffect(() => {
    if (!resume.current) return;
    resume.current = false;
    void exportCopy();
    // Only a new protection resumes the export.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spans]);
  // The export screen opens once the copy is written and checked.
  useLayoutEffect(() => {
    const dialog = privacy.current;
    if (!summary || !dialog || dialog.open) return;
    dialog.showModal();
    document.getElementById("privacy-title")?.focus();
  }, [summary]);
  async function exportCopy() {
    if (busy) return;
    const retried = again.current;
    again.current = false;
    if (blocked) return showBlocker();
    setFailure(undefined);
    setBusy(true);
    const dialog = privacy.current;
    let preview: Preview | undefined;
    try {
      await painted();
      const text = transform(source.text, spans);
      if (!back) {
        const left = leftovers(text, active, [
          ...dismissed,
          ...(job.visible ?? []),
        ]);
        // The other forms of a person are never protected behind the
        // user's back: the user decides, as for a suggestion.
        const same = left.filter((l) => !l.forms);
        // Whole-word variants are protected as values of their own, once:
        // the export then starts again on the new protection, and stops
        // only on what is left.
        const forms = [
          ...new Map(
            same.flatMap(({ entry, variants }) =>
              variants.map((v) => [v, entry.kind] as const),
            ),
          ),
        ].filter(([v]) => !entries.some((e) => e.value === v));
        if (left.length && !retried && forms.length) {
          again.current = true;
          resume.current = true;
          onAdd(...variantEntries(same, entries));
          onMessage(
            count(forms.length, "variante") +
              " " +
              plural(forms.length, "protégée") +
              " automatiquement : " +
              forms
                .slice(0, 5)
                .map(([v]) => "« " + v + " »")
                .join(", ") +
              (forms.length > 5
                ? " et " + (forms.length - 5) + " autres"
                : "") +
              ".",
          );
          return;
        }
        if (left.length) {
          const inside = left.every((l) => !l.variants.length);
          return setFailure({
            for: spans,
            message: !same.length
              ? (left.length > 1
                  ? left.length + " personnes protégées restent lisibles"
                  : "Une personne protégée reste lisible") +
                " sous une autre forme dans la copie (nom seul, initiale, majuscules). Protégez ces formes ou laissez-les visibles. Export bloqué."
              : (left.length > 1
                  ? left.length + " valeurs protégées restent lisibles"
                  : "Une valeur protégée reste lisible") +
                (inside
                  ? " dans un mot ou un nombre voisin de la copie. Laissez-la visible si ce n’est pas une donnée à protéger, ou protégez le passage entier. Export bloqué."
                  : " sous une autre forme dans la copie (casse, accents ou espaces). Protégez ces variantes ou laissez la valeur visible. Export bloqué."),
            // The values without a variant first: only the user can settle them.
            left: [...left].sort(
              (a, b) => +!!a.variants.length - +!!b.variants.length,
            ),
          });
        }
      }
      const office = source.office;
      const written = textOut
        ? textCopy(
            text,
            active.map((e) => e.value),
          )
        : await office?.write(
            (part) =>
              back ? restore(part, entries, false) : locate(part, active),
            back ? [] : active.map((e) => e.value),
            back ? job.originals : undefined,
          );
      if (written && written.text !== text)
        throw Error("Écart entre le texte et le document. Export bloqué.");
      const blob =
        written?.blob ?? new Blob([text], { type: "text/plain;charset=utf-8" });
      const format = textOut ? "docx" : (office?.format ?? "txt");
      if (!back) {
        const read = await verifyCopy(blob, format, text, active);
        // A second reading of the copy as written, by the rules: what no
        // one detected nor decided. Verified identifiers stop the export.
        const { blocking, review } = recheck(read, [
          ...entries.map((e) => e.value),
          ...dismissed,
          ...hints,
          ...(job.visible ?? []),
          ...(job.withheld?.map((w) => w.value) ?? []),
          ...exceptions.map((e) => e.value),
          ...cleared,
        ]);
        if (blocking.length)
          return setFailure({
            for: spans,
            message: recheckMessage(blocking),
            found: blocking,
          });
        const stats = summarizePrivacy(source.text, spans, [
          ...visible.map((e) => e.value),
          ...dismissed,
          ...exceptions.map((e) => e.value),
        ]);
        const link = missionId && connector();
        const connected =
          link && missionId
            ? await link
                .projects()
                .then((ids) => ids.includes(missionId))
                .catch(() => null)
            : false;
        // The written file itself, for a PDF: what will leave, page by page.
        const pdf =
          format === "pdf"
            ? await import("./pdfRead")
                .then(async ({ previewPdf }) =>
                  previewPdf(new Uint8Array(await blob.arrayBuffer())),
                )
                .catch(() => undefined)
            : undefined;
        preview = pdf;
        // The confirmation applies to the very bytes checked above.
        const confirmed = await new Promise<boolean>((decide) => {
          setSummary({
            copy: { pdf, text: read.text },
            stats,
            format,
            review,
            connection:
              connected === null
                ? "unknown"
                : connected
                  ? "connected"
                  : "local",
            decide,
          });
        });
        if (!confirmed) return;
        setSaving(true);
        await painted();
      }
      // The mappings are kept before the copy leaves: never a copy whose
      // codes cannot be restored.
      await record();
      // Every value met in the document, kept or not: none may leave in the
      // copy's file name.
      const named = exportName(job.name, format, back, [
        ...entries.map((e) => e.value),
        ...hints,
        ...(job.withheld?.map((w) => w.value) ?? []),
      ]);
      if (!(await save(blob, named)))
        return onMessage(
          "Enregistrement annulé : aucun fichier n’a été écrit.",
        );
      const action = back ? "restitution" : "copie";
      let noted = true;
      let lost = false;
      try {
        ({ originalsLost: lost } = await record(
          { action, name: job.name, format, values: spans.length },
          blob,
          written?.crops,
          back ? undefined : spans.map((s) => s.entry.token),
        ));
      } catch {
        noted = false;
      }
      const after = noted
        ? ""
        : " Le projet n’a pas pu noter ce fichier ; son coffre est bien enregistré.";
      const how =
        (written?.note ? " " + written.note : "") +
        (lost
          ? " Les pixels d’origine n’ont pas pu être gardés : à la restitution, les valeurs seront redessinées sur l’image."
          : "");
      if (back)
        return onMessage(
          "Restitution enregistrée. Conservez-la hors de l’espace IA." +
            how +
            after,
        );
      onMessage(
        (kept
          ? "Copie IA enregistrée. Elle est gardée avec son coffre dans le projet, sur cet ordinateur : restituez depuis l’onglet Projets."
          : "Copie IA enregistrée. Hors application de bureau, les projets ne durent que cette session : exportez le coffre avant de fermer.") +
          how +
          after,
      );
    } catch (err) {
      setFailure({
        for: spans,
        message:
          (err instanceof Error ? err.message : String(err)) ||
          "Échec de l’export, sans autre précision : aucun fichier n’a été écrit.",
      });
    } finally {
      dialog?.close();
      setSummary(undefined);
      setSaving(false);
      preview?.close?.();
      setBusy(false);
    }
  }

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const typing = (e.target as HTMLElement).matches(
      "input:not([type=checkbox]), textarea",
    );
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void exportCopy();
    } else if (
      e.key === "Enter" &&
      !e.shiftKey &&
      !e.altKey &&
      hint !== undefined &&
      !(e.target as HTMLElement).closest(
        "button, a, input, select, textarea, summary, label",
      )
    ) {
      e.preventDefault();
      walking.current = true;
      showNext();
    } else if (!typing && (e.key === "j" || e.key === "k")) {
      const boxes = [
        ...(list.current?.querySelectorAll<HTMLElement>(
          ".suggestion .actions button, input[type=checkbox]",
        ) ?? []),
      ].filter((box) => !box.closest("details:not([open])"));
      if (!boxes.length) return;
      const i = boxes.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "j" ? i + 1 : i <= 0 ? boxes.length - 1 : i - 1;
      boxes[next % boxes.length].focus();
      e.preventDefault();
    } else if (!typing && e.key === "p" && picked) {
      e.preventDefault();
      protect(picked);
    }
  }

  const working = back ? "Restitution en cours…" : "Préparation de la copie…";
  const groups = new Map<string, Entry[]>();
  for (const e of entries)
    groups.set(kindName(e.kind), [...(groups.get(kindName(e.kind)) ?? []), e]);
  const views: [View, string][] = [
    ["original", back ? "Livrable" : "Original"],
    ["split", "Côte à côte"],
    ["copy", back ? "Restitution" : "Copie IA"],
  ];
  const left = (
    <section className="doc" aria-label={views[0][1]}>
      <header>
        <strong>{views[0][1]}</strong>
        <span>
          {back
            ? paged
              ? "Pages de la réponse · codes surlignés"
              : "Réponse de l’IA"
            : paged
              ? "Pages du PDF · sélectionnez ou cliquez une valeur pour la protéger"
              : "Lecture seule · sélectionnez pour protéger"}
        </span>
      </header>
      {paged ? (
        <PdfPages
          preview={preview}
          marks={pageMarks}
          cover={false}
          zoom={zoom}
          scroller={pagesLeft}
          onScroll={() => pagesScrolled(pagesLeft.current, pagesRight.current)}
          onPage={setPageAt}
          {...(!back && {
            onPick: (start: number, end: number) =>
              setPicked(source.text.slice(start, end)),
            text: source.text,
            onSelect: pick,
          })}
        />
      ) : (
        <div
          className="sheet"
          ref={sheetLeft}
          onMouseUp={back ? undefined : pick}
          onScroll={() => scrolled(sheetLeft.current, sheetRight.current)}
          onClick={(e) => clicked(e, sheetRight.current)}
        >
          <Sheet
            text={source.text}
            hits={hits}
            render={(h, raw) =>
              back && h.entry ? (
                <span className="pill" title={raw}>
                  {label(h.entry)}
                </span>
              ) : (
                <mark className={h.kind}>{raw}</mark>
              )
            }
          />
        </div>
      )}
    </section>
  );
  const right = (
    <section className="doc" aria-label={views[2][1]}>
      <header>
        <strong>{views[2][1]}</strong>
        <span>
          {back
            ? paged
              ? "Aperçu sur les pages · valeurs d’origine sur les codes"
              : "Valeurs d’origine replacées"
            : paged
              ? "Aperçu sur les pages d’origine · la copie porte les codes"
              : "Ce que l’IA recevra"}
        </span>
      </header>
      {paged && !problem ? (
        <PdfPages
          preview={preview}
          marks={pageMarks}
          cover
          zoom={zoom}
          scroller={pagesRight}
          onScroll={() => pagesScrolled(pagesRight.current, pagesLeft.current)}
          onPage={setPageAt}
        />
      ) : (
        <div
          className="sheet"
          ref={sheetRight}
          onScroll={() => scrolled(sheetRight.current, sheetLeft.current)}
          onClick={(e) => clicked(e, sheetLeft.current)}
        >
          {problem && !back ? (
            <p className="sub">{problem}</p>
          ) : (
            <Sheet
              text={source.text}
              hits={problem ? [] : hits}
              render={(h, raw) =>
                h.kind === "prot" && h.entry ? (
                  back ? (
                    <mark className="prot">{h.entry.value}</mark>
                  ) : (
                    <span className="pill" title={h.entry.token}>
                      {label(h.entry)}
                    </span>
                  )
                ) : (
                  <mark className={h.kind}>{raw}</mark>
                )
              }
            />
          )}
        </div>
      )}
    </section>
  );
  const pageCount = preview?.pages.length ?? 0;
  const viewSwitch = (
    <div className="segmented" role="group" aria-label="Affichage">
      {views.map(([id, name]) => (
        <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>
          {name}
        </button>
      ))}
    </div>
  );
  const zoomAt = zooms.indexOf(zoom);

  return (
    <div className="review" ref={root} tabIndex={-1} onKeyDown={keys}>
      <h1 className="sr-only">
        {(back ? "Restitution" : "Vérification") + " · " + job.name}
      </h1>
      <div className="work">
        <div className="toolbar">
          <button className="secondary" onClick={onExit}>
            <ArrowLeft />
            Retour
          </button>
          <span className="name">
            <FileText />
            <span>{job.name}</span>
          </span>
          {busy && (
            <span className="progress-pill" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              {working}
            </span>
          )}
          {!preview && viewSwitch}
        </div>
        <div className="stage">
          <div className="sheets">
            {view !== "copy" && left}
            {view !== "original" && right}
          </div>
          {preview && (
            <div className="pagebar" role="group" aria-label="Lecture du PDF">
              {viewSwitch}
              <div className="segmented" role="group" aria-label="Présentation">
                <button
                  aria-pressed={layout === "pages"}
                  onClick={() => setLayout("pages")}
                >
                  Pages
                </button>
                <button
                  aria-pressed={layout === "text"}
                  onClick={() => setLayout("text")}
                >
                  Texte
                </button>
              </div>
              {paged && (
                <>
                  <div className="pager" role="group" aria-label="Pages">
                    <button
                      className="icon-button"
                      aria-label="Page précédente"
                      disabled={pageAt <= 0}
                      onClick={() => turnTo(pageAt - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    <span aria-live="polite">
                      Page {pageAt + 1} sur {pageCount}
                    </span>
                    <button
                      className="icon-button"
                      aria-label="Page suivante"
                      disabled={pageAt >= pageCount - 1}
                      onClick={() => turnTo(pageAt + 1)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                  <div className="pager" role="group" aria-label="Zoom">
                    <button
                      className="icon-button"
                      aria-label="Réduire"
                      disabled={zoomAt <= 0}
                      onClick={() => setZoom(zooms[zoomAt - 1])}
                    >
                      <Minus />
                    </button>
                    <button
                      className="zoom"
                      title="Ajuster à la largeur"
                      aria-label={
                        "Zoom " +
                        Math.round(zoom * 100) +
                        " %, ajuster à la largeur"
                      }
                      onClick={() => setZoom(1)}
                    >
                      {Math.round(zoom * 100)} %
                    </button>
                    <button
                      className="icon-button"
                      aria-label="Agrandir"
                      disabled={zoomAt >= zooms.length - 1}
                      onClick={() => setZoom(zooms[zoomAt + 1])}
                    >
                      <Plus />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        {picked ? (
          <div className="selection">
            <span>« {picked} »</span>
            <button className="primary" onClick={() => protect(picked)}>
              Protéger la sélection <kbd>P</kbd>
            </button>
            <button onClick={() => setPicked("")}>Annuler</button>
          </div>
        ) : (
          <div className="keys" aria-label="Raccourcis clavier">
            {!back && (
              <>
                {hint !== undefined && (
                  <span>
                    <kbd>Entrée</kbd> suggestion
                  </span>
                )}
                <span>
                  <kbd>J</kbd>
                  <kbd>K</kbd> valeur suivante
                </span>
                <span>
                  <kbd>Espace</kbd> protéger ou laisser
                </span>
                <span>
                  Sélection + <kbd>P</kbd> protéger
                </span>
              </>
            )}
            <span>
              <kbd>Ctrl</kbd>
              <kbd>Entrée</kbd>{" "}
              {back ? "enregistrer la restitution" : "exporter"}
            </span>
          </div>
        )}
      </div>

      <aside className="inspector" aria-label="Vérification">
        <header>
          <h2>{back ? "Restitution" : "Vérification"}</h2>
          <div className="chips">
            {back ? (
              <>
                <span className="chip prot">
                  {count(spans.length, "marqueur")} replacé
                  {spans.length > 1 ? "s" : ""}
                </span>
                {!!absent.length && (
                  <span className="chip todo">
                    {absent.length} absent{absent.length > 1 ? "s" : ""}
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="chip prot">
                  {count(active.length, "protégée")}
                </span>
                <span className="chip risk">
                  {visible.length + dismissed.length} en clair
                </span>
                {!!hints.length && (
                  <span className="chip todo">{hints.length} à confirmer</span>
                )}
              </>
            )}
          </div>
          {!back && analysis !== "rules" && (
            <div className="analysis-line">
              <p className={"analysis " + analysis} role="status">
                {analysis === "pending"
                  ? "Analyse approfondie en cours…"
                  : analysis === "complete"
                    ? "Analyse approfondie terminée"
                    : analysis === "cancelled"
                      ? "Analyse partielle : analyse approfondie annulée, règles seules"
                      : "Analyse partielle : moteur local indisponible, règles seules"}
              </p>
              {analysis === "pending" && (
                <button onClick={onCancel}>Annuler l’analyse</button>
              )}
            </div>
          )}
        </header>
        <div className="scroll" ref={list}>
          {!!hints.length && (
            <div className="suggestion">
              <strong>« {hints[0]} » est peut-être sensible</strong>
              {forms.has(hints[0]) ? (
                <p>
                  {formNote(forms.get(hints[0])!)} (
                  {count(counts.get(hints[0]) ?? 0, "occurrence")}). Protégée,
                  elle reçoit un code de la même famille et revient telle
                  qu’écrite.
                </p>
              ) : heldKind ? (
                <p>
                  Catégorie « {kindName(heldKind)} » (
                  {count(counts.get(hints[0]) ?? 0, "occurrence")}), non
                  pseudonymisée d’office dans vos réglages. Protégez cette
                  valeur pour ce document ou laissez-la visible.
                </p>
              ) : hintKind(hints[0]) === "PER" ||
                hintKind(hints[0]) === "ORG" ? (
                <p>
                  {kindName(hintKind(hints[0])!)} repérée par l’analyse
                  approfondie ({count(counts.get(hints[0]) ?? 0, "occurrence")}
                  ). Certains de ses mots sont aussi des mots courants :
                  vérifiez avant de protéger.
                </p>
              ) : hintKind(hints[0]) ? (
                <p>
                  Lieu repéré par l’analyse approfondie (
                  {count(counts.get(hints[0]) ?? 0, "occurrence")}). Adresse
                  d’un client ou simple mention de ville ?
                </p>
              ) : (
                <p>
                  Nom propre que les règles n’ont pas reconnu (
                  {count(counts.get(hints[0]) ?? 0, "occurrence")}). Client,
                  projet ou personne ?
                </p>
              )}
              {!!places.length && (
                <button
                  className="locate"
                  onClick={() => {
                    walking.current = true;
                    showNext();
                  }}
                >
                  <Search aria-hidden />
                  {at < 0
                    ? "Voir dans le document"
                    : places.length > 1
                      ? "Occurrence suivante"
                      : "Revoir dans le document"}
                  <span className="where" aria-live="polite">
                    {at >= 0 && at + 1 + " sur " + places.length}
                  </span>
                </button>
              )}
              <div className="actions">
                <button
                  className="primary"
                  aria-label={"Protéger « " + hints[0] + " »"}
                  onClick={() =>
                    settle(() =>
                      protect(hints[0], heldKind ?? hintKind(hints[0])),
                    )
                  }
                >
                  Protéger
                </button>
                <button
                  className="secondary"
                  onClick={() =>
                    settle(() => setDismissed([...dismissed, hints[0]]))
                  }
                >
                  Laisser visible
                </button>
              </div>
            </div>
          )}
          {hints.length > 1 && (
            <section className="checklist" aria-labelledby="checklist-title">
              <h3 id="checklist-title">
                Toutes les suggestions ({hints.length})
              </h3>
              <p>
                Cochées : protégées. Les personnes et sociétés repérées par
                l’analyse sont cochées, comme les autres formes d’une personne
                protégée sauf si elles sont aussi un mot courant ou communes à
                plusieurs personnes. Les lieux du seul modèle et les noms
                propres repérés par les règles sont décochés : ce sont souvent
                des titres de tableau ou des mots courants. Vérifiez, puis
                appliquez en une fois.
              </p>
              {sorted.map(([name, values]) => {
                const on = values.filter((v) => !unticked(v)).length;
                return (
                  <fieldset key={name}>
                    <legend>
                      <label>
                        <input
                          type="checkbox"
                          checked={on === values.length}
                          ref={(box) => {
                            if (box)
                              box.indeterminate = on > 0 && on < values.length;
                          }}
                          onChange={(e) => tick(values, e.target.checked)}
                        />
                        {name} ({values.length})
                      </label>
                    </legend>
                    <ul>
                      {values.map((v) => (
                        <li key={v}>
                          <label>
                            <input
                              type="checkbox"
                              checked={!unticked(v)}
                              onChange={(e) => tick([v], e.target.checked)}
                            />
                            <span className="value">{v}</span>
                            {forms.has(v) && (
                              <span className="note">
                                {formNote(forms.get(v)!)}
                              </span>
                            )}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                );
              })}
              <div className="actions">
                <button className="primary apply" onClick={applyAll}>
                  {leaving
                    ? "Appliquer : protéger " +
                      (hints.length - leaving) +
                      ", laisser " +
                      leaving +
                      " " +
                      plural(leaving, "visible")
                    : "Protéger les " + hints.length + " suggestions"}
                </button>
                <button
                  className="secondary"
                  onClick={() => setDismissed([...dismissed, ...hints])}
                >
                  Laisser les {hints.length} suggestions visibles
                </button>
              </div>
            </section>
          )}
          {back && !problem && (
            <div className="report">
              <p>
                {spans.length
                  ? count(spans.length, "code") +
                    " replacé" +
                    (spans.length > 1 ? "s" : "") +
                    " par sa valeur d’origine"
                  : "Aucun code replacé"}
                {loose
                  ? ", dont " +
                    loose +
                    " que l’IA avait reformulé" +
                    (loose > 1 ? "s" : "") +
                    " (crochets perdus ou mise en forme) : leur identifiant est exact."
                  : "."}
              </p>
              <ReplyComparison
                project={job.project}
                reply={source.text}
                onShow={showAt}
              />
              {absent.length ? (
                <details>
                  <summary>
                    {absent.length > 1
                      ? absent.length +
                        " valeurs envoyées à l’IA n’apparaissent pas dans cette réponse"
                      : "Une valeur envoyée à l’IA n’apparaît pas dans cette réponse"}
                  </summary>
                  <p>
                    Normal si la réponse ne parle pas de tout. Sinon, l’IA a
                    peut-être omis ou remplacé un code.
                  </p>
                  <ul>
                    {absent.map((e) => (
                      <li key={e.token}>
                        <span className="pill">{label(e)}</span> {e.value}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : job.sent ? (
                <p>Toutes les valeurs envoyées à l’IA sont présentes.</p>
              ) : (
                <p>
                  Coffre sans la liste des valeurs envoyées : les valeurs
                  absentes de la réponse ne peuvent pas être comptées.
                </p>
              )}
            </div>
          )}
          {back
            ? spans.map((s) => (
                <div className="row restored" key={s.start}>
                  <span className="value">{s.entry.value}</span>
                  <span
                    className="pill"
                    title={source.text.slice(s.start, s.end)}
                  >
                    {label(s.entry)}
                  </span>
                </div>
              ))
            : [...groups].map(([group, items]) => (
                <details key={group} open>
                  <summary className="group">
                    <ChevronRight aria-hidden="true" />
                    {group}
                    <span className="times">{items.length}</span>
                  </summary>
                  {items.map((e) => {
                    const on = !ignored.includes(e.token);
                    return (
                      <label className="row" key={e.token}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            setIgnored(
                              on
                                ? [...ignored, e.token]
                                : ignored.filter((t) => t !== e.token),
                            )
                          }
                        />
                        <span className="value">{e.value}</span>
                        {on ? (
                          <span className="pill">{label(e)}</span>
                        ) : (
                          <span className="clear">En clair</span>
                        )}
                        <span className="times">×{counts.get(e.value)}</span>
                      </label>
                    );
                  })}
                </details>
              ))}
          {!back && (
            <form
              className="add"
              onSubmit={(e) => {
                e.preventDefault();
                protect(manual);
                setManual("");
              }}
            >
              <input
                aria-label="Valeur à protéger"
                placeholder="Ajouter une valeur exacte"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
              <button className="secondary icon-button" aria-label="Ajouter">
                <Plus />
              </button>
            </form>
          )}
        </div>
        <footer>
          {problem && <div role="alert">{problem}</div>}
          {!back &&
            source.office?.notes.map((note) => (
              <small key={note}>
                <Info />
                {note}
              </small>
            ))}
          {(source.office || !back) && (
            <details className="notes">
              <summary>
                <Info />
                {back
                  ? "À savoir sur la restitution"
                  : "À savoir sur cette copie"}
              </summary>
              {source.office && (
                <small>
                  <Info />
                  {source.office.format === "pdf"
                    ? back
                      ? "Restitution dans le PDF renvoyé : chaque code est remplacé par sa valeur d’origine."
                      : textOut
                        ? "Copie texte Word : le texte du PDF, chaque valeur protégée remplacée par son code, sans aucune image de page. L’IA la lit sans erreur de reconnaissance ; elle se restitue comme un document Word."
                        : "Les pages d’origine sont gardées et chaque valeur protégée est remplacée par son code dans le texte. Si le PDF ne s’y prête pas, chaque page devient une image avec une couche de texte pour l’IA. Ouvrez la copie et vérifiez chaque page avant de la partager."
                    : source.office.format === "xlsx"
                      ? back
                        ? "Restitution dans le classeur renvoyé : formules, mises en forme et feuilles sont conservées. Un nombre protégé revient sous forme de texte."
                        : "Formules, mises en forme et feuilles conservées ; seuls les textes entre guillemets des formules changent. Auteurs, propriétés et métadonnées des images sont retirés."
                      : back
                        ? "Restitution dans le document Word renvoyé : sa mise en page est conservée."
                        : "Mise en page, tableaux, en-têtes et pieds de page conservés. Auteurs, propriétés et métadonnées des images sont retirés."}
                </small>
              )}
              {!back && (
                <small>
                  <ShieldCheck />
                  {kept
                    ? "Le coffre est gardé dans le projet, chiffré pour votre session Windows. Pour restituer sur un autre poste, exportez-le depuis l’onglet Projets."
                    : "Hors application de bureau, le coffre n’est gardé que pendant cette session : exportez-le depuis le bouton Coffre."}
                </small>
              )}
              {!back && (
                <small>
                  <ClipboardCopy />
                  Dans le fichier exporté, chaque libellé devient un marqueur
                  [[…]] que Plivoile sait restituer. Collez la consigne dans
                  l’IA pour qu’elle les recopie à l’identique.
                </small>
              )}
            </details>
          )}
          {!back && !!job.dropped && (
            <small>
              <Info />
              {job.dropped > 1
                ? job.dropped + " détections du moteur chevauchaient"
                : "Une détection du moteur chevauchait"}{" "}
              une valeur déjà protégée et n’a pas été reprise : relisez ces
              passages.
            </small>
          )}
          {!back && partial && (
            <label className="check">
              <input
                id="partial-ok"
                type="checkbox"
                checked={partialOk}
                onChange={(e) => setPartialOk(e.target.checked)}
              />
              J’ai relu tout le document : seules les règles ont pu l’analyser.
            </label>
          )}
          {images > 0 && (
            <label className="check">
              <input
                id="images-ok"
                type="checkbox"
                checked={imagesOk}
                onChange={(e) => setImagesOk(e.target.checked)}
              />
              {check ??
                (images > 1
                  ? "J’ai vérifié les " + images + " images du document"
                  : "J’ai vérifié l’image du document") +
                  " : aucune ne montre de donnée à protéger (signature, logo client, capture)."}
            </label>
          )}
          {refused && (
            <div
              className="export-failure"
              role="alert"
              tabIndex={-1}
              ref={failed}
            >
              <p>{refused.message}</p>
              {!!refused.left?.length && (
                <ul>
                  {refused.left
                    .slice(0, 5)
                    .map(({ entry, variants, forms: other }) => (
                      <li key={entry.token + (other ? "-forms" : "")}>
                        <span>
                          « {entry.value} » ({label(entry)})
                          {other
                            ? " : écrit aussi, sans protection, " +
                              variants.map((v) => "« " + v + " »").join(", ")
                            : variants.length
                              ? " : écrit aussi " +
                                variants.map((v) => "« " + v + " »").join(", ")
                              : " : lisible dans un mot ou un passage voisin"}
                        </span>
                        <button
                          className="secondary"
                          aria-label={
                            other
                              ? "Laisser visibles les autres formes de « " +
                                entry.value +
                                " »"
                              : undefined
                          }
                          onClick={() =>
                            other
                              ? setDismissed([...dismissed, ...variants])
                              : setIgnored([...ignored, entry.token])
                          }
                        >
                          Laisser visible
                        </button>
                      </li>
                    ))}
                  {refused.left.length > 5 && (
                    <li>Et {refused.left.length - 5} autres.</li>
                  )}
                </ul>
              )}
              {!!found.length && (
                <ul aria-label="Données retrouvées dans la copie">
                  {found.slice(0, 5).map((f) => (
                    <li key={f.value}>
                      <span>
                        « {f.value} » ({kindName(f.kind)})
                        {f.count
                          ? f.count > 1
                            ? " : " + f.count + " fois dans le texte"
                            : ""
                          : " : hors du texte affiché (lien, propriété ou partie annexe)"}
                      </span>
                      <span className="found-actions">
                        {f.count > 0 &&
                          find(source.text, f.value).length > 0 && (
                            <button
                              className="secondary"
                              onClick={() => showFound(f.value)}
                            >
                              Afficher
                            </button>
                          )}
                        <button
                          className="secondary"
                          onClick={() => protectFound(f)}
                        >
                          Protéger
                        </button>
                        <button
                          className="secondary"
                          onClick={() => onClear(f.value)}
                        >
                          Laisser visible
                        </button>
                      </span>
                    </li>
                  ))}
                  {found.length > 5 && <li>Et {found.length - 5} autres.</li>}
                </ul>
              )}
              {!!refused.found?.length && !found.length && (
                <p>
                  Valeurs laissées visibles pour ce projet. Relancez l’export.
                </p>
              )}
              {!!variants.length && (
                <button className="secondary full" onClick={protectVariants}>
                  {variants.length > 1
                    ? "Protéger les " + variants.length + " variantes"
                    : "Protéger la variante"}
                </button>
              )}
            </div>
          )}
          {!!reasons.length && !problem && (
            <ul className="blockers" id="export-blockers">
              {reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {pdf && (
            <div className="format">
              <span id="copy-format">Copie à exporter</span>
              <div
                className="segmented"
                role="group"
                aria-labelledby="copy-format"
              >
                <button aria-pressed={asText} onClick={() => setAsText(true)}>
                  Texte Word
                </button>
                <button aria-pressed={!asText} onClick={() => setAsText(false)}>
                  PDF
                </button>
              </div>
            </div>
          )}
          <button
            className="primary full"
            aria-disabled={blocked || busy}
            aria-describedby={reasons.length ? "export-blockers" : undefined}
            onClick={exportCopy}
          >
            {busy ? (
              <span className="spinner" aria-hidden="true" />
            ) : (
              <ArrowDownToLine />
            )}
            {busy
              ? working
              : back
                ? "Enregistrer la restitution"
                : "Exporter la copie"}
          </button>
          {!back && (
            <button className="secondary full" onClick={copyBrief}>
              <ClipboardCopy />
              Copier la consigne pour l’IA
            </button>
          )}
        </footer>
      </aside>
      {!back && (
        <dialog
          ref={privacy}
          className="privacy-dialog export-screen"
          aria-labelledby={summary ? "privacy-title" : undefined}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey))
              event.preventDefault();
          }}
          onCancel={(event) => {
            event.preventDefault();
            summary?.decide(false);
          }}
        >
          {summary ? (
            <PrivacySummary
              summary={summary}
              analysis={analysis}
              images={images > 0}
              dropped={job.dropped ?? 0}
              kept={kept}
              saving={saving}
            />
          ) : null}
        </dialog>
      )}
    </div>
  );
}

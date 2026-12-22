import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Check,
  ChevronRight,
  FileDown,
  FileText,
  FileUp,
  Files,
  FolderLock,
  FolderOpen,
  Briefcase as HistoryIcon,
  House,
  KeyRound,
  LifeBuoy,
  ListChecks,
  LockKeyhole,
  Moon,
  MoreHorizontal,
  Plus,
  ScanSearch,
  Search,
  Settings,
  Shield,
  Sun,
  X,
} from "lucide-react";
import {
  detectWith,
  maskLines,
  maxValues,
  type Entry,
  type Preferences,
} from "./engine";
import { detectionPreferences, loadDetection } from "./detection";
import {
  analyzeHybrid,
  cancelHybrid,
  engineExpected,
  hybridPossible,
  warmEngine,
  type Engine,
  mergeCandidates,
} from "./hybrid";
import { advance, beginBatch, ImportQueue, type Batch } from "./ImportQueue";
import { plain, readSource, type Source } from "./documents";
import { deviceKey, needsPassphrase, seal, sealHere, unlock } from "./vault";
import { save } from "./storage";
import {
  history,
  newMissionId,
  type History,
  type Mission,
  type MissionEvent,
  MAX_KEPT,
} from "./history";
import { HistoryView, projectTitle } from "./HistoryView";
import { packCrops, unpackCrops, type Crop } from "./pdfPixels";
import { connector, type Reply } from "./connector";
import { Review, type Job } from "./Review";
import { DecodeView, type DecodeVault } from "./DecodeView";
import { SettingsView, type VaultDefault } from "./SettingsView";
import { useMissions } from "./useMissions";
import { WorkspaceVaultDialog } from "./WorkspaceVaultDialog";
import { NlpReviewPilot } from "./NlpReviewPilot";
import { PdfReviewPilot } from "./PdfReviewPilot";
import { JournalView } from "./JournalView";
import { HelpView } from "./HelpView";
import { Toast, type Tone } from "./Toast";
import { logActivity, noteVersion } from "./journal";
import pkg from "../package.json";
import { CommandPalette, type Command } from "./CommandPalette";
import { DocumentsView, documentRows, downloadKept } from "./DocumentsView";
import "./app.css";
type Page =
  "home" | "decode" | "history" | "documents" | "journal" | "help" | "settings";
const updated = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });
const sample =
  "Note de synthèse — Exercice 2026\n\nLa société Orme SAS est représentée par M. Jean Martin. Le contrat Horizon a été renouvelé le 6 mai.\n\nLe chiffre d’affaires atteint 2\u00a0500\u00a0000\u00a0€.\n\nContact : jean.martin@example.org";
function App() {
  const [dark, setDark] = useState(
    () => localStorage.getItem("theme") === "dark",
  );
  const [page, setPage] = useState<Page>("home");
  // Restitution: the decode screen and the review it opens.
  const back = page === "decode";
  // The mission as last saved to the history; null until its first export.
  const mission = useRef<Mission | null>(null);
  const [missionId, setMissionId] = useState<string | null>(null);
  const [store, setStore] = useState<History | null>(null);
  const [saves, setSaves] = useState(0);
  // Vault export: a passphrase only when asked for, or off this computer.
  const [vaultDefault, setVaultDefault] = useState<VaultDefault>(() =>
    localStorage.getItem("vault-default") === "phrase" ? "phrase" : "device",
  );
  const [protect, setProtect] = useState(vaultDefault === "phrase");
  const [exportOf, setExportOf] = useState<Mission | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [known, setKnown] = useState<Entry[]>([]);
  // Values a recheck found and a person left visible, kept with the project.
  const [cleared, setCleared] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [notice, setNoticeText] = useState("");
  const [noticeTone, setNoticeTone] = useState<Tone>("info");
  // An error stays on screen until closed; see Toast.
  const setNotice = (text: string, tone: Tone = "info") => {
    setNoticeText(text);
    setNoticeTone(tone);
  };
  const [password, setPassword] = useState("");
  const [vault, setVault] = useState(false);
  const [workspace, setWorkspace] = useState(false);
  const [nlpPilot, setNlpPilot] = useState(false);
  const [pdfPilot, setPdfPilot] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  // Whether the chosen vault was sealed with a passphrase; null while read.
  const [fileNeedsPhrase, setFileNeedsPhrase] = useState<boolean | null>(null);
  // This computer's vault key: no passphrase needed on this Windows session.
  const [here, setHere] = useState<CryptoKey | null>(null);
  const [pending, setPending] = useState(false);
  const [engine, setEngine] = useState<Engine>("absent");
  const [drag, setDrag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // Latest values for the hybrid analysis that resolves after a render.
  const run = useRef(0);
  const latest = useRef({ job, known, cleared });
  useEffect(() => {
    latest.current = { job, known, cleared };
  });
  // Load the local engine at launch: its model takes about half a minute.
  const warming = useRef<Promise<void> | undefined>(undefined);
  function warm() {
    warming.current ??= (async () => {
      if (!(await engineExpected())) return;
      setEngine("warming");
      setEngine(await warmEngine());
      warming.current = undefined;
    })();
  }
  useEffect(() => {
    if (hybridPossible()) warm();
    void deviceKey().then(setHere);
    void loadDetection();
    void history().then(setStore);
    noteVersion(pkg.version);
  }, []);
  const [batch, setBatch] = useState<Batch>();
  const reading = useRef(0);
  const writing = useRef(false);
  function stopBatch() {
    if (!batch) return;
    reading.current++;
    if (job) {
      cancelDeep();
      setKnown(mission.current?.entries ?? []);
      setCleared(mission.current?.cleared ?? []);
    }
    setBatch(undefined);
    setNotice("");
  }
  function leaveBatch() {
    if (!batch) return true;
    if (writing.current) return false;
    if (
      batch.index < batch.files.length &&
      !confirm(
        "Quitter cette file ? Les fichiers restants ne seront pas traités. Les copies enregistrées seront conservées.",
      )
    )
      return false;
    stopBatch();
    return true;
  }
  function finishItem() {
    if (batch) {
      if (
        !batch.saved &&
        !confirm("Ignorer ce document sans enregistrer sa copie ?")
      )
        return;
      cancelDeep();
      setKnown(mission.current?.entries ?? []);
      setCleared(mission.current?.cleared ?? []);
      setBatch(advance(batch));
    }
    setJob(null);
    setNotice("");
  }
  function reviewItem() {
    if (!batch || batch.project !== mission.current?.id || pending) return;
    const file = batch.files[batch.index];
    const ticket = ++reading.current;
    void attempt(async () => {
      try {
        const source = await readSource(file, (message) => {
          if (ticket === reading.current) setNotice(message);
        });
        if (
          ticket !== reading.current ||
          batch.project !== mission.current?.id
        ) {
          source.office?.preview?.close?.();
          return;
        }
        setNotice("");
        start(source, file.name, mission.current.entries, { restoring: false });
      } catch (error) {
        if (ticket !== reading.current) return;
        setBatch({ ...batch, failed: true });
        throw error;
      }
    });
  }
  function go(next: Page) {
    if (!leaveBatch()) return false;
    if (
      !batch &&
      job &&
      !confirm(
        "Quitter la révision en cours ? Les correspondances restent en mémoire.",
      )
    )
      return false;
    setJob(null);
    setPage(next);
    setNotice("");
    setDraft("");
    return true;
  }
  // Something to do once the page a command opened has rendered.
  const [after, setAfter] = useState<{ run: () => void } | null>(null);
  useEffect(() => {
    if (!after) return;
    setAfter(null);
    after.run();
  }, [after]);
  const [palette, setPalette] = useState(false);
  const missions = useMissions(store, saves);
  // Mappings not yet in the history: lost if the mission is closed.
  const unsaved = known.length !== (mission.current?.entries.length ?? 0);
  async function record(
    event?: Omit<MissionEvent, "at" | "file" | "originals">,
    written?: Blob,
    crops?: Crop[],
    sent?: string[],
    approved?: Entry[],
  ): Promise<{ originalsLost: boolean }> {
    const store = await history();
    const now = Date.now();
    const base = mission.current ?? {
      id: newMissionId(),
      created: now,
      updated: now,
      entries: [],
      events: [],
    };
    // A file that cannot be kept only loses its download from the project.
    let file: string | undefined;
    if (event && written && written.size <= MAX_KEPT)
      file = await store
        .keep(base.id, new Uint8Array(await written.arrayBuffer()))
        .catch(() => undefined);
    // Pixels that cannot be kept only stay covered at the restitution, which
    // then says so.
    let originals: string | undefined;
    const packed = event && crops?.length ? packCrops(crops) : undefined;
    if (packed && packed.length <= MAX_KEPT)
      originals = await store.keep(base.id, packed).catch(() => undefined);
    const allowed =
      approved && new Set([...base.entries, ...approved].map((e) => e.token));
    const next: Mission = {
      ...base,
      updated: now,
      entries: allowed
        ? latest.current.known.filter((e) => allowed.has(e.token))
        : latest.current.known,
      ...((base.cleared || latest.current.cleared.length) && {
        cleared: latest.current.cleared,
      }),
      ...((base.sent || sent?.length) && {
        sent: [...new Set([...(base.sent ?? []), ...(sent ?? [])])],
      }),
      events: event
        ? [
            ...base.events,
            {
              ...event,
              at: now,
              ...(file && { file }),
              ...(originals && { originals }),
            },
          ]
        : base.events,
    };
    await store.save(next);
    mission.current = next;
    setMissionId(next.id);
    setSaves((n) => n + 1);
    return { originalsLost: !!crops?.length && !originals };
  }
  // Restitution, or new documents that share the project's vault.
  function openMission(m: Mission, restoring = true) {
    if (
      !batch &&
      (job || (unsaved && mission.current?.id !== m.id)) &&
      !confirm(
        "Ouvrir ce projet ? La révision en cours et les correspondances non enregistrées seront fermées.",
      )
    )
      return false;
    if (!leaveBatch()) return false;
    // The open project may hold mappings newer than the list.
    const open = mission.current?.id === m.id ? mission.current : m;
    mission.current = open;
    setMissionId(open.id);
    setKnown(open.entries);
    setCleared(open.cleared ?? []);
    setJob(null);
    setDraft("");
    setPage(restoring ? "decode" : "home");
    setNotice(
      restoring
        ? "Projet ouvert. Ajoutez la réponse de l’IA à décoder."
        : "Projet ouvert. Les documents importés partagent son coffre : une même valeur garde le même code.",
    );
    return true;
  }
  async function createProject(name: string) {
    const now = Date.now();
    const m: Mission = {
      id: newMissionId(),
      created: now,
      updated: now,
      entries: [],
      events: [],
      name,
    };
    if (!openMission(m, false)) return;
    await (await history()).save(m);
    setSaves((n) => n + 1);
  }
  // Name and status; the open project keeps its newer mappings.
  async function updateProject(m: Mission, patch: Partial<Mission>) {
    const base = mission.current?.id === m.id ? mission.current : m;
    const next = { ...base, ...patch, updated: Date.now() };
    await (await history()).save(next);
    if (mission.current?.id === m.id) mission.current = next;
    setSaves((n) => n + 1);
  }
  // The original pixels kept with the open project's PDF copies; a file
  // that cannot be opened only leaves its values covered.
  async function originals(source: Source) {
    const m = mission.current;
    if (!m || source.office?.format !== "pdf") return undefined;
    const store = await history();
    const crops: Crop[] = [];
    for (const e of m.events)
      if (e.originals)
        try {
          crops.push(...unpackCrops(await store.file(m.id, e.originals)));
        } catch {
          // Missing or altered: those pixels are not put back.
        }
    return crops;
  }
  // `vault`: the mappings to decode with, or to extend; those in memory
  // unless the decode screen has just opened another vault. A restitution
  // started off the decode screen says so itself, before the page changes.
  function start(
    source: Source,
    name: string,
    vault = known,
    { restoring = back, kept }: { restoring?: boolean; kept?: Crop[] } = {},
  ) {
    const back = restoring;
    if (back && !vault.length)
      throw Error("Ouvrez le coffre de la mission avant de restaurer.");
    // The detection settings apply to a new copy, never to a restitution.
    const prefs = back ? undefined : detectionPreferences();
    const detected = prefs
      ? detectWith(source.text, vault, prefs, source.office?.grid)
      : { entries: vault, withheld: [] };
    const { withheld } = detected;
    // Lines text recognition could not read are masked whole, whatever the
    // settings: only a person who checked the original may leave one visible.
    const entries = back
      ? detected.entries
      : maskLines(source.office?.illegible ?? [], detected.entries, vault);
    const next = [...vault, ...entries.filter((e) => !vault.includes(e))];
    if (next.length > maxValues)
      throw Error("Limite de 20 000 valeurs par mission atteinte.");
    setKnown(next);
    const deep = !back && hybridPossible();
    const id = ++run.current;
    setJob({
      source,
      name,
      entries,
      back,
      analysis: deep ? "pending" : "rules",
      ...(kept && { originals: kept }),
      ...(back && mission.current?.sent && { sent: mission.current.sent }),
      ...(prefs && { withheld, visible: prefs.never }),
    });
    setDraft("");
    if (deep && prefs) void deepen(id, source.text, prefs);
  }
  // Rules show at once; the local hybrid engine adds its candidates later.
  // A failure leaves the rules in place and says so: never a silent fallback.
  async function deepen(id: number, text: string, prefs: Preferences) {
    const shipped = await engineExpected();
    const candidates = shipped
      ? await analyzeHybrid(text, () => run.current === id).catch(() => null)
      : null;
    const { job, known } = latest.current;
    if (run.current !== id || !job || job.source.text !== text) return;
    if (!shipped) return setJob({ ...job, analysis: "rules" });
    if (!candidates) return setJob({ ...job, analysis: "partial" });
    const merged = mergeCandidates(
      text,
      job.entries,
      candidates,
      known,
      job.entries.length + maxValues - known.length,
      prefs,
      job.source.office?.grid,
    );
    const added = merged.entries.filter((e) => !known.includes(e));
    setKnown([...known, ...added]);
    const withheld = [...(job.withheld ?? [])];
    for (const w of merged.withheld)
      if (!withheld.some((o) => o.value === w.value)) withheld.push(w);
    setJob({ ...job, ...merged, withheld, analysis: "complete" });
  }
  // The rules stay; the worker is killed, then loaded again for later.
  function cancelDeep() {
    const { job } = latest.current;
    if (!job || job.analysis !== "pending") return;
    run.current++;
    setJob({ ...job, analysis: "cancelled" });
    void cancelHybrid().then(warm);
  }
  async function attempt(action: () => void | Promise<void>) {
    if (pending) return;
    setPending(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    } finally {
      setPending(false);
    }
  }
  function read(files: FileList) {
    if (pending || batch || !files.length) return;
    if (files.length > 1) {
      try {
        const id = mission.current?.id ?? newMissionId();
        const next = beginBatch(files, id);
        if (
          unsaved &&
          !confirm(
            "Seules les correspondances déjà enregistrées seront reprises. Abandonner les modifications en mémoire ?",
          )
        )
          return;
        if (!mission.current) {
          const now = Date.now();
          mission.current = {
            id,
            created: now,
            updated: now,
            entries: [],
            events: [],
          };
          setMissionId(id);
        }
        setKnown(mission.current.entries);
        setCleared(mission.current.cleared ?? []);
        setBatch(next);
        setDraft("");
        setNotice("");
      } catch (error) {
        setNotice((error as Error).message, "error");
      }
      return;
    }
    const selected = files[0];
    void attempt(async () => {
      const source = await readSource(selected, setNotice);
      setNotice("");
      start(source, selected.name);
    });
  }
  // The decode screen hands over the reply with the vault it chose.
  async function decode(source: Source, name: string, from: DecodeVault) {
    if (from.from === "memory")
      return start(source, name, known, { kept: await originals(source) });
    if (from.from === "project") {
      if (!openMission(from.mission)) return;
      setNotice("");
      return start(source, name, from.mission.entries, {
        kept: await originals(source),
      });
    }
    if (
      unsaved &&
      !confirm(
        "Remplacer les correspondances en mémoire par ce coffre ? Celles non enregistrées seront perdues.",
      )
    )
      return;
    // A new mission in the history, from its first restitution.
    mission.current = null;
    setMissionId(null);
    logActivity({ action: "coffre-ouvert", values: from.entries.length });
    start(source, name, from.entries);
  }
  function closeVault() {
    setVault(false);
    setPassword("");
    setProtect(vaultDefault === "phrase");
    setExportOf(null);
    choose(null);
  }
  function choose(next: File | null) {
    setFile(next);
    setFileNeedsPhrase(null);
    if (next)
      void next
        .slice(0, 9)
        .arrayBuffer()
        .then((head) =>
          setFileNeedsPhrase(needsPassphrase(new Uint8Array(head))),
        );
  }
  // A passphrase is asked only for a vault sealed with one, or to save a
  // vault that must open on another computer.
  const withPhrase = protect || !here;
  const sealing = exportOf?.entries ?? known;
  const vaultReady = file
    ? fileNeedsPhrase === false || password.length >= 12
    : !withPhrase || password.length >= 12;
  async function reset() {
    if (writing.current) return;
    if (
      !confirm(
        unsaved
          ? "Effacer la mission en mémoire ? Les correspondances non enregistrées seront perdues."
          : "Fermer le projet ? Il reste disponible dans l’onglet Projets.",
      )
    )
      return;
    const link = connector();
    const id = mission.current?.id;
    if (link && id) {
      try {
        if ((await link.projects()).includes(id)) {
          if (
            !confirm(
              "La fermeture déconnectera l’IA et supprimera les réponses non restituées. Continuer ?",
            )
          )
            return;
          await link.revoke(id);
        }
      } catch {
        setNotice(
          "Impossible de déconnecter l’IA. Projet conservé ouvert.",
          "error",
        );
        return;
      }
    }
    stopBatch();
    mission.current = null;
    setMissionId(null);
    setKnown([]);
    setCleared([]);
    setJob(null);
    setDraft("");
    setPage("home");
    setNotice("");
    closeVault();
  }
  async function handleVault() {
    if (file) {
      if (file.size > 5000000) throw Error("Coffre trop volumineux.");
      const next = await unlock(
        new Uint8Array(await file.arrayBuffer()),
        password,
        here,
      );
      if (
        known.length &&
        !confirm(
          "Remplacer les correspondances en mémoire par ce coffre et quitter la révision ?",
        )
      )
        return;
      // A new mission in the history, from its first restitution.
      mission.current = null;
      setMissionId(null);
      setKnown(next);
      setCleared([]);
      logActivity({ action: "coffre-ouvert", values: next.length });
      setJob(null);
      setDraft("");
      setPage("decode");
      setNotice("Coffre ouvert. Ajoutez la réponse de l’IA à décoder.");
    } else {
      if (!sealing.length) throw Error("Sélectionnez un coffre existant.");
      const sealed =
        withPhrase || !here
          ? await seal(sealing, password)
          : await sealHere(sealing, here);
      if (!(await save(sealed, "mission.plivoile"))) return;
      const project = exportOf?.id ?? mission.current?.id;
      logActivity({
        action: "coffre-export",
        values: sealing.length,
        ...(project && { project }),
      });
      setSaves((n) => n + 1);
      setNotice(
        withPhrase
          ? "Coffre chiffré par la phrase secrète enregistré : elle sera demandée pour l’ouvrir. Conservez-le à part de la copie IA."
          : "Coffre enregistré pour cet ordinateur, sans phrase secrète. Conservez-le à part de la copie IA.",
      );
    }
    closeVault();
  }
  const steps = back
    ? ["Décoder", "Vérifier", "Enregistrer"]
    : ["Importer", "Vérifier", "Exporter"];
  const current = job ? 1 : 0;
  const menu = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => menu.current?.removeAttribute("open");
  useEffect(() => {
    // The "…" menu closes on Escape and on any click outside it.
    const close = (e: Event) => {
      const m = menu.current;
      if (!m?.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        m.open = false;
        m.querySelector("summary")?.focus();
      } else if (!m.contains(e.target as Node)) m.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const vaultButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (vault) dialog.current?.querySelector<HTMLElement>("input")?.focus();
    else if (opened.current) vaultButton.current?.focus();
    opened.current = vault;
  }, [vault]);
  const openForm = (
    <>
      <div className="field">
        Fichier de coffre
        <div className="filepick">
          <label className="secondary filebutton">
            <FolderOpen />
            Choisir le coffre…
            <input
              type="file"
              accept=".plivoile"
              aria-label="Fichier de coffre"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
          </label>
          <span className="sub">
            {file ? file.name : "Aucun fichier choisi"}
          </span>
        </div>
      </div>
      {file && fileNeedsPhrase !== false && (
        <label className="field">
          Phrase secrète
          <input
            autoComplete="off"
            type="password"
            placeholder="Celle saisie à l’export du coffre"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      )}
      {file && fileNeedsPhrase === false && (
        <small>Coffre lié à cet ordinateur : aucune phrase secrète.</small>
      )}
      {file && fileNeedsPhrase && (
        <small>
          Coffre chiffré par une phrase secrète : saisissez celle de l’export.
        </small>
      )}
    </>
  );
  const saveForm = (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={withPhrase}
          disabled={!here}
          onChange={(e) => {
            setProtect(e.target.checked);
            if (!e.target.checked) setPassword("");
          }}
        />
        Protéger par une phrase secrète
      </label>
      {withPhrase && (
        <label className="field">
          Phrase secrète
          <input
            autoComplete="new-password"
            type="password"
            placeholder="12 caractères minimum"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      )}
      <small>
        {withPhrase
          ? (here
              ? ""
              : "Hors application de bureau, une phrase secrète est obligatoire. ") +
            "Le coffre s’ouvrira sur n’importe quel poste avec cette phrase. Sans elle, aucune récupération possible."
          : "Sans phrase secrète, le coffre ne s’ouvre que sur cet ordinateur, avec votre session Windows."}
      </small>
    </>
  );
  const toggleTheme = (next: boolean) => {
    setDark(next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };
  // Only work that would be lost blocks an update: a saved project reopens
  // after the restart.
  const busy =
    !!batch ||
    !!job ||
    unsaved ||
    !!draft ||
    vault ||
    workspace ||
    nlpPilot ||
    pending;
  const link = (
    target: Page,
    label: string,
    icon: ReactNode,
    count?: number,
  ) => (
    <li>
      <button
        aria-current={
          page === target && !(target === "home" && job) ? "page" : undefined
        }
        title={label}
        onClick={() => go(target)}
      >
        {icon}
        <span className="label">{label}</span>
        {count !== undefined && <span className="badge">{count}</span>}
      </button>
    </li>
  );
  const documents = documentRows(missions);
  const searchButton = useRef<HTMLButtonElement>(null);
  // Ctrl+K opens the search, except over another dialog.
  const modal = vault || workspace || nlpPilot || pdfPilot;
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        e.key.toLowerCase() !== "k"
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (!modal && !document.querySelector("dialog[open]")) setPalette(true);
    };
    window.addEventListener("keydown", open, true);
    return () => window.removeEventListener("keydown", open, true);
  }, [modal]);
  // Titles and file names only, in memory: no content, no vault value.
  const commands: Command[] = [
    ...(
      [
        ["home", "Accueil", <House />],
        ["decode", "Décoder", <KeyRound />],
        ["history", "Projets", <HistoryIcon />],
        ["documents", "Documents", <Files />],
        ["journal", "Journal", <ListChecks />],
        ["help", "Guides et aide", <LifeBuoy />],
        ["settings", "Réglages", <Settings />],
      ] as [Page, string, ReactNode][]
    ).map(([target, label, icon]): Command => ({
      id: "page-" + target,
      group: "Navigation",
      label,
      icon,
      run: () => void go(target),
    })),
    {
      id: "new-project",
      group: "Actions",
      label: "Nouveau projet",
      icon: <Plus />,
      run: () => {
        if (go("history"))
          setAfter({
            run: () =>
              document
                .querySelector<HTMLInputElement>(
                  'input[aria-label="Nom du nouveau projet"]',
                )
                ?.focus(),
          });
      },
    },
    {
      id: "open-file",
      group: "Actions",
      label: "Ouvrir un fichier",
      detail: "PDF, Word, Excel ou texte",
      icon: <FileUp />,
      run: () => {
        if (go("home")) setAfter({ run: () => picker.current?.click() });
      },
    },
    {
      id: "theme",
      group: "Actions",
      label: dark ? "Passer au thème clair" : "Passer au thème sombre",
      icon: dark ? <Sun /> : <Moon />,
      run: () => toggleTheme(!dark),
    },
    ...(missions ?? []).map((m): Command => ({
      id: "project-" + m.id,
      group: "Projets",
      label: projectTitle(m),
      detail:
        (m.done ? "Terminé" : "En cours") +
        " · " +
        m.events.length +
        " document" +
        (m.events.length > 1 ? "s" : ""),
      icon: <HistoryIcon />,
      run: () => void openMission(m, false),
    })),
    ...documents.map(({ mission: m, event: e, key }): Command => ({
      id: "doc-" + key,
      group: "Documents",
      label: e.name,
      detail:
        (e.action === "copie" ? "Copie IA" : "Restitution") +
        " · " +
        e.format.toUpperCase() +
        " · " +
        projectTitle(m) +
        (e.file ? " · télécharger" : ""),
      icon: e.action === "copie" ? <FileUp /> : <FileDown />,
      run: () => {
        if (!e.file || !store) return void go("documents");
        void attempt(() => downloadKept(store, m, e));
      },
    })),
  ];
  const recent = (missions ?? []).slice(0, 4);
  return (
    <div className={dark ? "app dark" : "app"}>
      <nav className="side" aria-label="Navigation principale">
        <div className="brand">
          <img src="/plivoile.svg" alt="" />
          <span className="label">Plivoile</span>
        </div>
        <button
          ref={searchButton}
          className="search"
          aria-keyshortcuts="Control+K"
          title="Rechercher (Ctrl+K)"
          onClick={() => setPalette(true)}
        >
          <Search />
          <span className="label">Rechercher</span>
          <span className="label keys" aria-hidden="true">
            <kbd>Ctrl</kbd>
            <kbd>K</kbd>
          </span>
        </button>
        <h2 id="nav-space">Espace</h2>
        <ul aria-labelledby="nav-space">
          {link("home", "Accueil", <House />)}
          {link(
            "documents",
            "Documents",
            <Files />,
            documents.length || undefined,
          )}
          {link("history", "Projets", <HistoryIcon />)}
          {link("journal", "Journal", <ListChecks />)}
        </ul>
        <h2 id="nav-tools">Outils</h2>
        <ul aria-labelledby="nav-tools">
          {link("decode", "Décoder", <KeyRound />)}
        </ul>
        <ul className="end">
          {link("help", "Guides et aide", <LifeBuoy />)}
          {link("settings", "Réglages", <Settings />)}
        </ul>
        <span className="safe" title="Aucun document ne quitte cet ordinateur">
          <LockKeyhole />
          <span className="label">Traitement local</span>
        </span>
      </nav>
      <header className="top">
        <ol
          className="steps"
          aria-label="Étapes"
          hidden={page !== "home" && page !== "decode"}
        >
          {steps.map((step, i) => (
            <li
              key={step}
              className={i < current ? "done" : undefined}
              aria-current={i === current ? "step" : undefined}
            >
              <span className="n">{i < current ? <Check /> : i + 1}</span>
              <span className="label">{step}</span>
            </li>
          ))}
        </ol>
        <div className="right">
          <button
            ref={vaultButton}
            disabled={!!batch}
            className="secondary"
            onClick={() => {
              setVault(true);
              setNotice("");
            }}
          >
            <FolderLock />
            Coffre <span className="count">{known.length}</span>
          </button>
          <button
            className="icon-button"
            aria-label={dark ? "Thème clair" : "Thème sombre"}
            onClick={() => toggleTheme(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <details className="menu" ref={menu}>
            <summary aria-label="Plus d’options">
              <MoreHorizontal />
            </summary>
            <div className="menu-list">
              <button
                disabled={pending || !(job || known.length || draft)}
                onClick={() => {
                  closeMenu();
                  reset();
                }}
              >
                <X />
                Fermer le projet
              </button>
              <button
                disabled={pending}
                onClick={() => {
                  closeMenu();
                  setWorkspace(true);
                }}
              >
                <LockKeyhole />
                Espace chiffré (pilote)
              </button>
              {import.meta.env.DEV && (
                <>
                  <button
                    disabled={pending}
                    onClick={() => {
                      closeMenu();
                      setNlpPilot(true);
                    }}
                  >
                    <ScanSearch />
                    Révision NLP (pilote)
                  </button>
                  <button
                    disabled={pending}
                    onClick={() => {
                      closeMenu();
                      setPdfPilot(true);
                    }}
                  >
                    <ScanSearch />
                    Révision PDF (pilote)
                  </button>
                </>
              )}
            </div>
          </details>
        </div>
      </header>
      <main>
        {!vault && notice && (
          <Toast
            message={notice}
            tone={noticeTone}
            role="status"
            onClose={() => setNotice("")}
          />
        )}
        {page === "history" ? (
          <HistoryView
            store={store}
            current={missionId}
            version={saves}
            onRestore={(m) => openMission(m)}
            onAdd={(m) => openMission(m, false)}
            onCreate={createProject}
            onUpdate={updateProject}
            onExport={(m) => {
              setExportOf(m);
              setVault(true);
              setNotice("");
            }}
            connector={connector()}
            onReply={(m: Mission, r: Reply) => {
              if (!openMission(m)) return;
              void attempt(() =>
                start(
                  plain(r.text),
                  "Réponse de l’IA",
                  mission.current?.entries ?? m.entries,
                  { restoring: true },
                ),
              );
            }}
            onDeleted={(id) => {
              if (mission.current?.id !== id) return;
              mission.current = null;
              setMissionId(null);
            }}
          />
        ) : page === "journal" ? (
          <JournalView store={store} version={saves} />
        ) : page === "help" ? (
          <HelpView />
        ) : page === "documents" ? (
          <DocumentsView store={store} missions={missions} />
        ) : page === "settings" ? (
          <SettingsView
            dark={dark}
            onDark={toggleTheme}
            vaultDefault={vaultDefault}
            onVaultDefault={(next) => {
              setVaultDefault(next);
              setProtect(next === "phrase");
              localStorage.setItem("vault-default", next);
            }}
            device={!!here}
            engine={engine}
            persistent={store?.persistent}
            busy={busy}
          />
        ) : job ? (
          <Review
            job={job}
            mission={known}
            cleared={cleared}
            onClear={(value) =>
              setCleared((all) =>
                all.includes(value) ? all : [...all, value].slice(-maxValues),
              )
            }
            missionId={missionId}
            record={record}
            kept={store?.persistent !== false}
            onExit={finishItem}
            batch={
              batch
                ? {
                    index: batch.index,
                    total: batch.files.length,
                    saved: batch.saved,
                    onBusy: (value: boolean) => {
                      writing.current = value;
                    },
                    onSaved: () => setBatch({ ...batch, saved: true }),
                  }
                : undefined
            }
            onMessage={setNotice}
            onCancel={cancelDeep}
            onAdd={(...added) => {
              if (known.length + added.length > maxValues)
                return setNotice("Limite de la mission atteinte.", "error");
              setKnown([...known, ...added]);
              setJob({ ...job, entries: [...job.entries, ...added] });
              setNotice("");
            }}
          />
        ) : back ? (
          <DecodeView
            known={known}
            projectName={
              missionId ? mission.current?.name || undefined : undefined
            }
            missions={missions}
            here={here}
            pending={pending}
            attempt={(action) => void attempt(action)}
            onNotice={setNotice}
            onDecode={decode}
          />
        ) : batch ? (
          <div className="page home">
            <h1>Import dans le projet actif</h1>
            {mission.current?.name && (
              <p>
                Projet : <strong>{mission.current.name}</strong>
              </p>
            )}
            <ImportQueue
              batch={batch}
              pending={pending}
              onRead={reviewItem}
              onSkip={() => setBatch(advance(batch))}
              onCancel={stopBatch}
            />
          </div>
        ) : (
          <div className="page home">
            <header>
              <h1>Protéger un document</h1>
              <p>
                Plivoile repère les données sensibles, vous montre ce que l’IA
                verra, puis enregistre la copie et son coffre.
              </p>
              {missionId && mission.current?.name && (
                <p className="project">
                  <HistoryIcon />
                  Projet : <strong>{mission.current.name}</strong>
                </p>
              )}
              {(engine === "warming" || engine === "failed") && (
                <p
                  className={
                    "analysis " + (engine === "warming" ? "pending" : "partial")
                  }
                  role="status"
                >
                  {engine === "warming"
                    ? "Préparation du moteur local…"
                    : "Moteur local indisponible : l’analyse se limitera aux règles, avec une relecture confirmée."}
                </p>
              )}
            </header>
            <div className="start">
              <button
                className={"drop " + (drag ? "drag" : "")}
                disabled={pending}
                onClick={() => picker.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  read(e.dataTransfer.files);
                }}
              >
                <span className="glyph">
                  <FileUp />
                </span>
                <strong>Déposez un fichier</strong>
                <span>
                  ou sélectionnez jusqu’à 20 documents (100 Mo au total)
                </span>
                <small>
                  {
                    "PDF · Word (.docx) · Excel (.xlsx) · 20\u00a0Mo · Texte UTF-8\u00a0(.txt) · 5\u00a0Mo"
                  }
                </small>
              </button>
              <input
                ref={picker}
                multiple
                type="file"
                aria-label="Document"
                hidden
                accept=".txt,.docx,.xlsx,.pdf"
                onChange={(e) => {
                  if (e.target.files?.length) read(e.target.files);
                  e.target.value = "";
                }}
              />
              <div className="paste">
                <textarea
                  placeholder="Ou collez un texte à protéger…"
                  value={draft}
                  aria-label="Texte"
                  maxLength={100001}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <footer>
                  <button onClick={() => setDraft(sample)}>
                    <FileText />
                    Essayer un exemple
                  </button>
                  <button
                    className="primary"
                    disabled={!draft.trim() || pending}
                    onClick={() =>
                      attempt(() => start(plain(draft), "Texte collé"))
                    }
                  >
                    Analyser
                    <ArrowRight />
                  </button>
                </footer>
              </div>
            </div>
            <section className="how" aria-labelledby="how-title">
              <h2 id="how-title">Comment ça marche</h2>
              <ol>
                <li>
                  <span className="num">1</span>
                  <strong>Déposez</strong>
                  <p>
                    Un PDF, un Word, un Excel ou un texte collé. Rien ne quitte
                    cet ordinateur.
                  </p>
                </li>
                <li>
                  <span className="num">2</span>
                  <strong>Vérifiez</strong>
                  <p>
                    Plivoile surligne les données sensibles. Vous décidez de ce
                    que l’IA verra.
                  </p>
                </li>
                <li>
                  <span className="num">3</span>
                  <strong>Exportez</strong>
                  <p>
                    La copie part vers l’IA, le coffre reste ici pour décoder sa
                    réponse.
                  </p>
                </li>
              </ol>
            </section>
            <section className="recent" aria-labelledby="recent-title">
              <div className="line">
                <h2 id="recent-title">Projets récents</h2>
                {recent.length > 0 && (
                  <button className="ghost" onClick={() => go("history")}>
                    Tous les projets
                    <ChevronRight />
                  </button>
                )}
              </div>
              {recent.length ? (
                <ul>
                  {recent.map((m) => (
                    <li key={m.id}>
                      <button
                        aria-label={"Ouvrir le projet : " + projectTitle(m)}
                        aria-current={m.id === missionId || undefined}
                        onClick={() => openMission(m, false)}
                      >
                        <HistoryIcon />
                        <span>
                          <strong>{projectTitle(m)}</strong>
                          <small>
                            {m.events.length} document
                            {m.events.length > 1 ? "s" : ""} ·{" "}
                            {m.entries.length} valeur
                            {m.entries.length > 1 ? "s" : ""} ·{" "}
                            {updated.format(m.updated)}
                          </small>
                        </span>
                        <span className={m.done ? "state ok" : "state"}>
                          {m.done ? "Terminé" : "En cours"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sub">
                  Aucun projet pour le moment. Chaque copie exportée en crée un,
                  avec son coffre.
                </p>
              )}
            </section>
            <p className="info">
              <Shield />
              Pilote sur données fictives. La détection est partielle : relisez
              toujours la copie.
            </p>
          </div>
        )}
      </main>
      {palette && (
        <CommandPalette commands={commands} onClose={() => setPalette(false)} />
      )}
      {nlpPilot && <NlpReviewPilot onClose={() => setNlpPilot(false)} />}
      {pdfPilot && <PdfReviewPilot onClose={() => setPdfPilot(false)} />}
      {workspace && (
        <WorkspaceVaultDialog onClose={() => setWorkspace(false)} />
      )}
      {vault && (
        <div
          className="overlay"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) closeVault();
            if (e.key !== "Tab" || !dialog.current) return;
            // Keep focus inside the modal dialog.
            const items = [
              ...dialog.current.querySelectorAll<HTMLElement>(
                "button:not(:disabled), input:not(:disabled)",
              ),
            ];
            const first = items[0];
            const last = items.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }}
        >
          <div
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-label={exportOf ? "Exporter le coffre" : "Coffre de mission"}
            className="modal"
          >
            <div className="line">
              <h2>{exportOf ? "Exporter le coffre" : "Coffre de mission"}</h2>
              <button
                className="icon-button"
                aria-label="Annuler"
                disabled={pending}
                onClick={closeVault}
              >
                <X />
              </button>
            </div>
            <p>
              {sealing.length} valeur{sealing.length > 1 ? "s" : ""}{" "}
              {exportOf ? "dans le coffre de cette mission" : "en mémoire"}. Le
              coffre contient la table complète des correspondances. Ne le
              transmettez jamais à l’IA.
            </p>
            {!exportOf && openForm}
            {!file && !!sealing.length && saveForm}
            {notice && <div role="alert">{notice}</div>}
            <button
              className="primary full"
              disabled={pending || !vaultReady || (!file && !sealing.length)}
              onClick={() => attempt(handleVault)}
            >
              {file ? "Déverrouiller" : "Sauvegarder le coffre"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
// A drop outside the import area must never navigate away from this window.
window.addEventListener("dragover", (event) => event.preventDefault());
window.addEventListener("drop", (event) => event.preventDefault());
createRoot(document.getElementById("root")!).render(<App />);

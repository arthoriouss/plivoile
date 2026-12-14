import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  FileUp,
  FileText,
  Shield,
  Undo2,
  LockKeyhole,
  ArrowRight,
  Monitor,
  Sun,
  Moon,
  FolderLock,
  KeyRound,
  X,
} from "lucide-react";
import { detect, type Entry } from "./engine";
import { plain, readSource, type Source } from "./documents";
import { seal, unlock } from "./vault";
import { save } from "./storage";
import { Review, type Job } from "./Review";
import { Updater } from "./Updater";
import { WorkspaceVaultDialog } from "./WorkspaceVaultDialog";
import { NlpReviewPilot } from "./NlpReviewPilot";
import { PdfReviewPilot } from "./PdfReviewPilot";
import "./app.css";
const sample =
  "Note de synthèse — Exercice 2026\n\nLa société Orme SAS est représentée par M. Jean Martin. Le contrat Horizon a été renouvelé le 6 mai.\n\nLe chiffre d’affaires atteint 2 500 000 €.\n\nContact : jean.martin@example.org";
function App() {
  const [dark, setDark] = useState(
    () => localStorage.getItem("theme") === "dark",
  );
  const [back, setBack] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [known, setKnown] = useState<Entry[]>([]);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [password, setPassword] = useState("");
  const [vault, setVault] = useState(false);
  const [workspace, setWorkspace] = useState(false);
  const [nlpPilot, setNlpPilot] = useState(false);
  const [pdfPilot, setPdfPilot] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [drag, setDrag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  function nav(mode: boolean) {
    if (
      job &&
      !confirm(
        "Quitter la révision en cours ? Les correspondances restent en mémoire.",
      )
    )
      return;
    setJob(null);
    setBack(mode);
    setNotice("");
    setDraft("");
  }
  function start(source: Source, name: string) {
    if (back && !known.length)
      throw Error("Ouvrez le coffre de la mission avant de restaurer.");
    const entries = back ? known : detect(source.text, known);
    const next = [...known, ...entries.filter((e) => !known.includes(e))];
    if (next.length > 500)
      throw Error("Limite de 500 valeurs par mission atteinte.");
    setKnown(next);
    setJob({ source, name, entries, back });
    setDraft("");
  }
  async function attempt(action: () => void | Promise<void>) {
    if (pending) return;
    setPending(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
  }
  function read(files: FileList) {
    if (files.length !== 1)
      return setNotice("Sélectionnez un seul fichier à la fois.");
    const selected = files[0];
    void attempt(async () => start(await readSource(selected), selected.name));
  }
  function closeVault() {
    setVault(false);
    setPassword("");
    setFile(null);
  }
  function reset() {
    if (
      !confirm(
        "Effacer la mission en mémoire ? Les correspondances non sauvegardées seront perdues.",
      )
    )
      return;
    setKnown([]);
    setJob(null);
    setDraft("");
    setBack(false);
    setNotice("");
    closeVault();
  }
  async function handleVault() {
    if (file) {
      if (file.size > 5000000) throw Error("Coffre trop volumineux.");
      const next = await unlock(
        new Uint8Array(await file.arrayBuffer()),
        password,
      );
      if (
        known.length &&
        !confirm(
          "Remplacer les correspondances en mémoire par ce coffre et quitter la révision ?",
        )
      )
        return;
      setKnown(next);
      setJob(null);
      setDraft("");
      setBack(true);
      setNotice("Coffre ouvert. Importez le livrable à restaurer.");
    } else {
      if (!known.length) throw Error("Sélectionnez un coffre existant.");
      if (!(await save(await seal(known, password), "mission.plivoile")))
        return;
      setNotice(
        "Coffre chiffré enregistré. Conservez-le à part de la copie IA.",
      );
    }
    closeVault();
  }
  return (
    <div className={dark ? "app dark" : "app"}>
      <nav>
        <div className="logo">
          <img src="/plivoile.svg" alt="" />
          Plivoile
        </div>
        <div className="menu">
          <h4>Documents</h4>
          <button className={!back ? "current" : ""} onClick={() => nav(false)}>
            <Shield />
            Protéger
          </button>
          <button className={back ? "current" : ""} onClick={() => nav(true)}>
            <Undo2 />
            Restituer
          </button>
          {import.meta.env.DEV && (
            <button disabled={pending} onClick={() => setNlpPilot(true)}>
              <Shield />
              Révision NLP (pilote)
            </button>
          )}
          {import.meta.env.DEV && (
            <button disabled={pending} onClick={() => setPdfPilot(true)}>
              <Shield />
              Révision PDF (pilote)
            </button>
          )}
          <h4>Mission locale</h4>
          <button
            onClick={() => {
              setVault(true);
              setNotice("");
            }}
          >
            <FolderLock />
            Coffre <span className="count">{known.length}</span>
          </button>
          <button disabled={pending} onClick={() => setWorkspace(true)}>
            <LockKeyhole />
            Espace chiffré (pilote)
          </button>
          <button
            disabled={pending || !(job || known.length || draft)}
            onClick={reset}
          >
            <X />
            Fermer la mission
          </button>
        </div>
        <Updater
          busy={
            !!job ||
            !!known.length ||
            !!draft ||
            vault ||
            workspace ||
            nlpPilot ||
            pending
          }
        />
      </nav>
      <main>
        <header>
          <span>
            <Monitor />
            Cet ordinateur <b>/</b> {back ? "Restituer" : "Protéger"}
          </span>
          <div>
            <span className="safe">
              <LockKeyhole />
              Traitement local
            </span>
            <button
              aria-label="Changer le thème"
              onClick={() => {
                setDark(!dark);
                localStorage.setItem("theme", dark ? "light" : "dark");
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </div>
        </header>
        {!vault && notice && (
          <div className="notice" role="status">
            {notice}
            <button onClick={() => setNotice("")} aria-label="Fermer">
              <X />
            </button>
          </div>
        )}
        {job ? (
          <Review
            job={job}
            onExit={() => {
              setJob(null);
              setNotice("");
            }}
            onMessage={setNotice}
            onAdd={(e) => {
              if (known.length >= 500)
                return setNotice("Limite de la mission atteinte.");
              setKnown([...known, e]);
              setJob({ ...job, entries: [...job.entries, e] });
              setNotice("");
            }}
          />
        ) : (
          <div className="home">
            <div className="intro">
              <span className="kicker">
                {back ? "Retour de l’IA" : "Préparation pour l’IA"}
              </span>
              <h1>{back ? "Restituer les valeurs" : "Protéger un document"}</h1>
              <p>
                {back
                  ? "Utilisez les correspondances de la mission pour retrouver les valeurs originales."
                  : "Préparez une copie pseudonymisée et vérifiez ce qui reste visible."}
              </p>
            </div>
            {back && !known.length ? (
              <button className="primary" onClick={() => setVault(true)}>
                <KeyRound />
                Ouvrir un coffre
              </button>
            ) : (
              <>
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
                  <span className="icon">
                    <FileUp />
                  </span>
                  <strong>Déposez un fichier ici</strong>
                  <span>
                    ou <u>parcourez cet ordinateur</u>
                  </span>
                  <small>
                    Word simple (.docx) · Texte UTF-8 (.txt) · 5 Mo max.
                  </small>
                </button>
                <input
                  ref={picker}
                  type="file"
                  aria-label="Document"
                  hidden
                  accept=".txt,.docx"
                  onChange={(e) => {
                    if (e.target.files?.length) read(e.target.files);
                    e.target.value = "";
                  }}
                />
                <div className="divider">ou</div>
                <div className="editor">
                  <textarea
                    placeholder={
                      back
                        ? "Collez la réponse de votre assistant…"
                        : "Collez un texte à protéger…"
                    }
                    value={draft}
                    aria-label="Texte"
                    maxLength={100001}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <div>
                    {back ? (
                      <small>Marqueurs exacts uniquement</small>
                    ) : (
                      <button onClick={() => setDraft(sample)}>
                        <FileText />
                        Essayer un exemple
                      </button>
                    )}
                    <button
                      className="primary"
                      disabled={!draft.trim() || pending}
                      onClick={() =>
                        attempt(() => start(plain(draft), "Texte collé"))
                      }
                    >
                      {back ? "Vérifier" : "Analyser"}
                      <ArrowRight />
                    </button>
                  </div>
                </div>
              </>
            )}
            <p className="info">
              <Shield />
              Pilote sur données fictives. Détection partielle, relecture
              indispensable. Les correspondances sont perdues à la fermeture
              sans sauvegarde du coffre.
            </p>
          </div>
        )}
      </main>
      {nlpPilot && <NlpReviewPilot onClose={() => setNlpPilot(false)} />}
      {pdfPilot && <PdfReviewPilot onClose={() => setPdfPilot(false)} />}
      {workspace && (
        <WorkspaceVaultDialog onClose={() => setWorkspace(false)} />
      )}
      {vault && (
        <div className="overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Coffre de mission"
            className="modal"
          >
            <div className="line">
              <h2>Coffre de mission</h2>
              <button
                aria-label="Annuler"
                disabled={pending}
                onClick={closeVault}
              >
                <X />
              </button>
            </div>
            <p>
              {known.length} valeur(s) en mémoire. Le coffre contient la table
              complète des correspondances. Ne le transmettez jamais à l’IA.
            </p>
            <label>
              Ouvrir un coffre existant
              <input
                type="file"
                accept=".plivoile"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <label>
              Mot de passe · 12 caractères minimum
              <input
                autoComplete="off"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <small>Sans ce mot de passe, aucune récupération possible.</small>
            {notice && <div role="alert">{notice}</div>}
            <button
              className="primary full"
              disabled={
                pending || password.length < 12 || (!file && !known.length)
              }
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

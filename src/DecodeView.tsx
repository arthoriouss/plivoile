import { useRef, useState } from "react";
import { ArrowRight, FileText, FileUp, FolderOpen, X } from "lucide-react";
import type { Entry } from "./engine";
import { plain, readSource, type Source } from "./documents";
import type { Mission } from "./history";
import { projectTitle } from "./HistoryView";
import { maxVaultBytes, needsPassphrase, unlock } from "./vault";

// Where the mappings to decode with come from.
export type DecodeVault =
  | { from: "memory" }
  | { from: "project"; mission: Mission }
  | { from: "file"; entries: Entry[] };
type From = DecodeVault["from"];

type Props = {
  // Mappings in memory: the open project, or a vault already unlocked.
  known: Entry[];
  projectName?: string;
  missions: Mission[] | null;
  here: CryptoKey | null;
  pending: boolean;
  attempt: (action: () => void | Promise<void>) => void;
  onNotice: (message: string) => void;
  onDecode: (
    source: Source,
    name: string,
    vault: DecodeVault,
  ) => void | Promise<void>;
};

const plural = (n: number, word: string) => n + " " + word + (n > 1 ? "s" : "");

// The AI reply first, then the vault it was made with, then the report.
export function DecodeView({
  known,
  projectName,
  missions,
  here,
  pending,
  attempt,
  onNotice,
  onDecode,
}: Props) {
  const [reply, setReply] = useState<File | null>(null);
  const [draft, setDraft] = useState("");
  const [drag, setDrag] = useState(false);
  const [from, setFrom] = useState<From | null>(null);
  const [pick, setPick] = useState("");
  const [file, setFile] = useState<File | null>(null);
  // Whether the chosen vault was sealed with a passphrase; null while read.
  const [phrase, setPhrase] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const projects = (missions ?? []).filter((m) => m.entries.length);
  // A choice no longer offered falls back to the first one available.
  const offered = (f: From | null) =>
    f === "file" || (f === "memory" && known.length > 0)
      ? true
      : f === "project" && projects.length > 0;
  const chosen: From = offered(from)
    ? from!
    : known.length
      ? "memory"
      : projects.length
        ? "project"
        : "file";
  const project = projects.find((m) => m.id === pick) ?? projects[0];
  const vaultReady =
    chosen === "memory"
      ? known.length > 0
      : chosen === "project"
        ? !!project
        : !!file && (phrase === false || password.length >= 12);
  const replyReady = !!reply || !!draft.trim();

  function take(files: FileList) {
    if (files.length !== 1)
      return onNotice("Sélectionnez un seul fichier à la fois.");
    setReply(files[0]);
    onNotice("");
  }
  function chooseVault(next: File | null) {
    setFile(next);
    setPhrase(null);
    setPassword("");
    if (!next) return;
    setFrom("file");
    void next
      .slice(0, 9)
      .arrayBuffer()
      .then((head) => setPhrase(needsPassphrase(new Uint8Array(head))));
  }
  function decode() {
    attempt(async () => {
      let vault: DecodeVault;
      if (chosen === "memory") vault = { from: "memory" };
      else if (chosen === "project") {
        if (!project) throw Error("Choisissez un projet.");
        vault = { from: "project", mission: project };
      } else {
        if (!file) throw Error("Choisissez le fichier du coffre.");
        if (file.size > maxVaultBytes) throw Error("Coffre trop volumineux.");
        const entries = await unlock(
          new Uint8Array(await file.arrayBuffer()),
          password,
          here,
        );
        vault = { from: "file", entries };
      }
      const source = reply ? await readSource(reply, onNotice) : plain(draft);
      onNotice("");
      await onDecode(source, reply ? reply.name : "Texte collé", vault);
    });
  }

  return (
    <div className="page decode">
      <header>
        <h1>Décoder une réponse d’IA</h1>
        <p>
          Plivoile remplace chaque marqueur connu par sa valeur d’origine, puis
          vous montre le rapport avant d’enregistrer la restitution.
        </p>
      </header>
      <section className="stage" aria-labelledby="decode-reply">
        <h2 id="decode-reply">
          <span className="num">1</span>
          Réponse de l’IA
        </h2>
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
              take(e.dataTransfer.files);
            }}
          >
            <span className="glyph">
              <FileUp />
            </span>
            <strong>
              {reply ? "Remplacer le fichier" : "Déposez la réponse"}
            </strong>
            <span>ou parcourez cet ordinateur</span>
            <small>PDF · Word (.docx) · Excel (.xlsx) · Texte (.txt)</small>
          </button>
          <input
            ref={picker}
            type="file"
            aria-label="Fichier de réponse"
            hidden
            accept=".txt,.docx,.xlsx,.pdf"
            onChange={(e) => {
              if (e.target.files?.length) take(e.target.files);
              e.target.value = "";
            }}
          />
          {reply ? (
            <div className="chosen">
              <span className="glyph">
                <FileText />
              </span>
              <div>
                <strong>{reply.name}</strong>
                <small>Fichier choisi : il sera décodé dans son format.</small>
              </div>
              <button
                className="secondary"
                aria-label="Retirer le fichier"
                onClick={() => setReply(null)}
              >
                <X />
                Retirer
              </button>
            </div>
          ) : (
            <div className="paste">
              <textarea
                placeholder="Ou collez la réponse de votre assistant…"
                value={draft}
                aria-label="Texte"
                maxLength={100001}
                onChange={(e) => setDraft(e.target.value)}
              />
              <footer>
                <small>Seuls les marqueurs exacts sont restitués.</small>
              </footer>
            </div>
          )}
        </div>
      </section>
      <section className="stage" aria-labelledby="decode-vault">
        <h2 id="decode-vault">
          <span className="num">2</span>
          Coffre de la mission
        </h2>
        <fieldset className="sources">
          <legend className="sr-only">Origine du coffre</legend>
          {known.length > 0 && (
            <div className={"source" + (chosen === "memory" ? " on" : "")}>
              <label>
                <input
                  type="radio"
                  name="vault-from"
                  checked={chosen === "memory"}
                  onChange={() => setFrom("memory")}
                />
                <span>
                  <strong>Coffre en mémoire</strong>
                  <small>
                    {plural(known.length, "valeur")}
                    {projectName ? " · " + projectName : ""}
                  </small>
                </span>
              </label>
            </div>
          )}
          <div className={"source" + (chosen === "project" ? " on" : "")}>
            <label>
              <input
                type="radio"
                name="vault-from"
                disabled={!projects.length}
                checked={chosen === "project"}
                onChange={() => setFrom("project")}
              />
              <span>
                <strong>Projet enregistré</strong>
                <small>
                  {projects.length
                    ? "Le coffre gardé avec le projet, sur cet ordinateur."
                    : "Aucun projet avec un coffre pour l’instant."}
                </small>
              </span>
            </label>
            {projects.length > 0 && (
              <select
                aria-label="Projet"
                value={project?.id ?? ""}
                onChange={(e) => {
                  setPick(e.target.value);
                  setFrom("project");
                }}
              >
                {projects.map((m) => (
                  <option key={m.id} value={m.id}>
                    {projectTitle(m)} · {plural(m.entries.length, "valeur")}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className={"source" + (chosen === "file" ? " on" : "")}>
            <label>
              <input
                type="radio"
                name="vault-from"
                checked={chosen === "file"}
                onChange={() => setFrom("file")}
              />
              <span>
                <strong>Coffre exporté (.plivoile)</strong>
                <small>
                  Un coffre enregistré à part, sur ce poste ou un autre.
                </small>
              </span>
            </label>
            <div className="filepick">
              <label className="secondary filebutton">
                <FolderOpen />
                Choisir le coffre…
                <input
                  type="file"
                  accept=".plivoile"
                  aria-label="Fichier de coffre"
                  onChange={(e) => chooseVault(e.target.files?.[0] ?? null)}
                />
              </label>
              <span className="sub">
                {file ? file.name : "Aucun fichier choisi"}
              </span>
            </div>
            {file && phrase !== false && (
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
            {file && phrase === false && (
              <small>
                Coffre lié à cet ordinateur : aucune phrase secrète.
              </small>
            )}
          </div>
        </fieldset>
      </section>
      <footer className="go">
        <button
          className="primary"
          disabled={pending || !replyReady || !vaultReady}
          onClick={decode}
        >
          Décoder
          <ArrowRight />
        </button>
        <small>
          {!replyReady
            ? "Ajoutez la réponse de l’IA."
            : !vaultReady
              ? "Choisissez le coffre de la mission."
              : "Le rapport s’affiche avant tout enregistrement."}
        </small>
      </footer>
    </div>
  );
}

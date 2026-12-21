import { useEffect, useState } from "react";
import {
  CircleCheck,
  Download,
  FileDown,
  FilePlus,
  FileUp,
  KeyRound,
  MessageSquareReply,
  Pencil,
  Plug,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  Unplug,
} from "lucide-react";
import type { History, Mission, MissionEvent } from "./history";
import { save } from "./storage";
import {
  checkedCopies,
  claudeConfig,
  connect,
  type ConnectorBackend,
  type Reply,
} from "./connector";
import { logActivity } from "./journal";
import { Toast } from "./Toast";

type Props = {
  store: History | null;
  current: string | null;
  // Changes whenever a mission was saved, to read the list again.
  version: number;
  onRestore: (mission: Mission) => void;
  // Opens the project to protect more documents with its vault.
  onAdd: (mission: Mission) => void;
  onCreate: (name: string) => Promise<void>;
  onUpdate: (mission: Mission, patch: Partial<Mission>) => Promise<void>;
  onExport: (mission: Mission) => void;
  onDeleted: (id: string) => void;
  // The local MCP connector; null outside the desktop app.
  connector: ConnectorBackend | null;
  // Opens the project and starts restoring an AI reply.
  onReply: (mission: Mission, reply: Reply) => void;
};
const when = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});
const plural = (n: number, word: string) => n + " " + word + (n > 1 ? "s" : "");
const MAX_NAME = 200;
export function projectTitle(m: Mission) {
  const first = m.events.find((e) => e.action === "copie");
  return m.name || (first ?? m.events[0])?.name || "Projet sans nom";
}

export function HistoryView({
  store,
  current,
  version,
  onRestore,
  onAdd,
  onCreate,
  onUpdate,
  onExport,
  onDeleted,
  connector,
  onReply,
}: Props) {
  const [missions, setMissions] = useState<Mission[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  // The project being renamed, and its new name.
  const [renaming, setRenaming] = useState<string | null>(null);
  const [rename, setRename] = useState("");
  // Connected projects and the replies an AI deposited in each.
  const [linked, setLinked] = useState<Map<string, Reply[]>>(new Map());
  const [selection, setSelection] = useState<{
    id: string;
    copies: string[];
    approved: Map<number, string>;
  }>();
  useEffect(() => {
    if (!linked.size) return;
    const timer = window.setInterval(() => setRefresh((n) => n + 1), 30000);
    return () => window.clearInterval(timer);
  }, [linked]);
  const [config, setConfig] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!connector) return;
    let live = true;
    void (async () => {
      const ids = await connector.projects();
      const all = new Map<string, Reply[]>();
      for (const id of ids)
        all.set(id, await connector.replies(id).catch(() => []));
      if (live) setLinked(all);
      if (live && ids.length) setConfig(await claudeConfig());
    })().catch(() => live && setError("Lecture du connecteur IA impossible."));
    return () => {
      live = false;
    };
  }, [connector, version, refresh]);
  useEffect(() => {
    if (!store) return;
    let live = true;
    store
      .list()
      .then((r) => {
        if (!live) return;
        setMissions(r.missions);
        setUnreadable(r.unreadable);
        setError("");
      })
      .catch(() => live && setError("Lecture des projets impossible."));
    return () => {
      live = false;
    };
  }, [store, version]);

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  function remove(m: Mission) {
    if (
      !store ||
      !confirm(
        "Supprimer définitivement ce projet de cet ordinateur, avec ses fichiers gardés ? Ses copies IA ne pourront plus être restituées, sauf avec un coffre exporté.",
      )
    )
      return;
    void act(async () => {
      await connector?.revoke(m.id);
      await store.remove(m.id);
      setMissions((all) => all?.filter((x) => x.id !== m.id) ?? null);
      onDeleted(m.id);
    });
  }
  function download(m: Mission, e: MissionEvent) {
    if (!store || !e.file) return;
    const file = e.file;
    void act(async () => {
      const data = await store.file(m.id, file);
      const stem = e.action === "copie" ? "copie" : "restitution";
      await save(new Blob([data]), stem + "." + e.format);
    });
  }
  function link(m: Mission) {
    if (!store || !connector) return;
    if (linked.has(m.id)) {
      if (
        !confirm(
          "Déconnecter ce projet de l’IA ? Ses copies ne lui seront plus accessibles et les réponses non restituées seront supprimées.",
        )
      )
        return;
      return void act(async () => {
        await connector.revoke(m.id);
        logActivity({ action: "ia-deconnectee", project: m.id });
        setRefresh((n) => n + 1);
      });
    }
    void act(async () => {
      const copies = await checkedCopies(m, (file) => store.file(m.id, file));
      setSelection({ id: m.id, copies, approved: new Map() });
    });
  }
  function publish(m: Mission) {
    if (!selection || selection.id !== m.id || !store || !connector) return;
    void act(async () => {
      await connect(m, store, connector, selection.approved);
      setSelection(undefined);
      logActivity({ action: "ia-connectee", project: m.id });
      setRefresh((n) => n + 1);
    });
  }
  // Ongoing projects first, each group by last change.
  const shown = missions && [
    ...missions.filter((m) => !m.done),
    ...missions.filter((m) => m.done),
  ];

  return (
    <div className="home history">
      <header>
        <h1>Projets</h1>
        <p>
          Un projet par mission : ses documents, leurs copies IA et
          restitutions, et le coffre qu’ils partagent.{" "}
          {store?.persistent === false
            ? "Hors application de bureau, les projets ne durent que le temps de cette session : exportez le coffre pour le garder."
            : "Les projets et leurs fichiers sont chiffrés pour votre session Windows et ne quittent pas cet ordinateur. Si ce compte Windows change, ils ne pourront plus être ouverts : exportez le coffre avec une phrase secrète pour le garder."}
        </p>
      </header>
      <form
        className="new-project"
        onSubmit={(e) => {
          e.preventDefault();
          const name = draft.trim();
          if (!name) return;
          void act(async () => {
            await onCreate(name);
            setDraft("");
          });
        }}
      >
        <input
          aria-label="Nom du nouveau projet"
          placeholder="Nom du projet, par exemple « Clôture 2026 »"
          maxLength={MAX_NAME}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button className="primary" disabled={busy || !store || !draft.trim()}>
          <Plus />
          Nouveau projet
        </button>
      </form>
      {error && (
        <Toast message={error} tone="error" onClose={() => setError("")} />
      )}
      {!!unreadable && (
        <p className="info" role="status">
          {unreadable > 1
            ? unreadable +
              " projets ne peuvent pas être lus : ils ont été créés par une autre session Windows ou sont endommagés. Ils sont conservés."
            : "Un projet ne peut pas être lu : il a été créé par une autre session Windows ou est endommagé. Il est conservé."}
        </p>
      )}
      {shown === null ? (
        !error && <p className="info">Lecture des projets…</p>
      ) : shown.length === 0 ? (
        <p className="empty">
          Aucun projet pour l’instant. Créez-en un, ou exportez une copie IA :
          elle ouvre un projet à son nom.
        </p>
      ) : (
        <ul className="missions">
          {shown.map((m) => {
            const title = projectTitle(m);
            const copies = m.events.filter((e) => e.action === "copie").length;
            const returns = m.events.length - copies;
            const replies = linked.get(m.id);
            return (
              <li
                key={m.id}
                aria-current={m.id === current || undefined}
                className={m.done ? "done" : undefined}
              >
                <header>
                  {renaming === m.id ? (
                    <form
                      className="rename"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = rename.trim();
                        void act(async () => {
                          await onUpdate(m, { name: name || undefined });
                          setRenaming(null);
                        });
                      }}
                    >
                      <input
                        aria-label={"Nouveau nom : " + title}
                        maxLength={MAX_NAME}
                        value={rename}
                        autoFocus
                        onChange={(e) => setRename(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setRenaming(null);
                        }}
                      />
                      <button className="primary" disabled={busy}>
                        Enregistrer
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setRenaming(null)}
                      >
                        Annuler
                      </button>
                    </form>
                  ) : (
                    <div>
                      <h2>
                        <span className="title">{title}</span>
                        <span className={m.done ? "state ok" : "state"}>
                          {m.done ? "Terminé" : "En cours"}
                        </span>
                      </h2>
                      <span className="sub">
                        Créé le {when.format(m.created)} ·{" "}
                        {plural(copies, "copie")} ·{" "}
                        {plural(returns, "restitution")} ·{" "}
                        {plural(m.entries.length, "valeur")} au coffre
                        {m.id === current && " · projet ouvert"}
                      </span>
                    </div>
                  )}
                  <div className="actions">
                    {!m.done && (
                      <button
                        className="secondary"
                        disabled={busy}
                        aria-label={"Ajouter un document : " + title}
                        onClick={() => onAdd(m)}
                      >
                        <FilePlus />
                        Ajouter un document
                      </button>
                    )}
                    <button
                      className="primary"
                      disabled={!m.entries.length}
                      aria-label={"Restituer : " + title}
                      onClick={() => onRestore(m)}
                    >
                      <Undo2 />
                      Restituer
                    </button>
                    {connector && (
                      <button
                        className="secondary"
                        disabled={busy || (!replies && !m.entries.length)}
                        aria-pressed={!!replies}
                        aria-label={
                          (replies
                            ? "Déconnecter de l’IA : "
                            : "Connecter à une IA : ") + title
                        }
                        onClick={() => link(m)}
                      >
                        {replies ? <Unplug /> : <Plug />}
                        {replies ? "Déconnecter l’IA" : "Connecter une IA"}
                      </button>
                    )}
                    <button
                      className="secondary"
                      disabled={!m.entries.length}
                      aria-label={"Exporter le coffre : " + title}
                      onClick={() => onExport(m)}
                    >
                      <KeyRound />
                      Exporter le coffre
                    </button>
                    <button
                      className="icon-button"
                      disabled={busy}
                      aria-label={"Renommer : " + title}
                      title="Renommer le projet"
                      onClick={() => {
                        setRename(m.name ?? "");
                        setRenaming(m.id);
                      }}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icon-button"
                      disabled={busy}
                      aria-label={
                        (m.done ? "Rouvrir : " : "Marquer terminé : ") + title
                      }
                      title={m.done ? "Rouvrir le projet" : "Marquer terminé"}
                      onClick={() =>
                        void act(() => onUpdate(m, { done: !m.done }))
                      }
                    >
                      {m.done ? <RotateCcw /> : <CircleCheck />}
                    </button>
                    <button
                      className="icon-button"
                      disabled={busy}
                      aria-label={"Supprimer : " + title}
                      title="Supprimer le projet"
                      onClick={() => remove(m)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </header>
                {selection?.id === m.id && !replies && (
                  <section className="connector" aria-label="Copies à partager">
                    <h3>Choisir les copies à partager</h3>
                    <p>
                      Accès pendant 30 minutes. Le client IA peut transmettre le
                      texte à un service distant. La déconnexion ne peut pas
                      rappeler un texte déjà lu.
                    </p>
                    {selection.copies.map((text, i) => (
                      <div key={i}>
                        <label>
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={selection.approved.has(i)}
                            onChange={(e) => {
                              const approved = new Map(selection.approved);
                              if (e.target.checked) approved.set(i, text);
                              else approved.delete(i);
                              setSelection({ ...selection, approved });
                            }}
                          />
                          Partager la copie {i + 1}
                        </label>
                        <details>
                          <summary>
                            Vérifier le texte de la copie {i + 1}
                          </summary>
                          <pre tabIndex={0}>{text}</pre>
                        </details>
                      </div>
                    ))}
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => setSelection(undefined)}
                    >
                      Annuler le partage
                    </button>
                    <button
                      className="primary"
                      disabled={busy || !selection.approved.size}
                      onClick={() => publish(m)}
                    >
                      Partager la sélection
                    </button>
                  </section>
                )}
                {replies && (
                  <section
                    className="connector"
                    aria-label={"Connecteur IA : " + title}
                  >
                    <p className="sub">
                      Connecté : une IA de cet ordinateur peut lire la sélection
                      pendant 30 minutes. Les nouveaux exports restent privés.
                      Projet, identifiant <code>{m.id}</code>.
                    </p>
                    {config && (
                      <details>
                        <summary>Configurer Claude Desktop</summary>
                        <p className="sub">
                          Ajoutez ce serveur au fichier
                          claude_desktop_config.json, puis redémarrez Claude
                          Desktop.
                        </p>
                        <pre>{config}</pre>
                      </details>
                    )}
                    {replies.length > 0 && (
                      <ul>
                        {replies.map((r) => (
                          <li key={r.name}>
                            <MessageSquareReply />
                            <span className="what">Réponse de l’IA</span>
                            <span className="name">{r.name}</span>
                            <button
                              className="primary"
                              disabled={busy || !m.entries.length}
                              aria-label={
                                "Restituer la réponse " + r.name + " : " + title
                              }
                              onClick={() => onReply(m, r)}
                            >
                              <Undo2 />
                              Restituer
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}
                {m.events.length > 0 && (
                  <ol>
                    {m.events.map((e, i) => (
                      <li key={i}>
                        {e.action === "copie" ? <FileUp /> : <FileDown />}
                        <span className="what">
                          {e.action === "copie" ? "Copie IA" : "Restitution"}
                        </span>
                        <span className="name">{e.name}</span>
                        <span className="sub">
                          {e.format.toUpperCase()} ·{" "}
                          {e.action === "copie"
                            ? plural(e.values, "valeur") + " protégée"
                            : plural(e.values, "marqueur") + " remplacé"}
                          {e.values > 1 ? "s" : ""} · {when.format(e.at)}
                        </span>
                        {e.file ? (
                          <button
                            className="icon-button"
                            disabled={busy}
                            aria-label={
                              (e.action === "copie"
                                ? "Télécharger la copie IA : "
                                : "Télécharger la restitution : ") + e.name
                            }
                            title="Télécharger à nouveau"
                            onClick={() => download(m, e)}
                          >
                            <Download />
                          </button>
                        ) : (
                          <span
                            className="sub kept"
                            title="Fichier non gardé : exporté avant les projets, ou trop volumineux."
                          >
                            Non gardé
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

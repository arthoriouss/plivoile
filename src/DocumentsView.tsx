import { useState } from "react";
import { ArrowDown, ArrowUp, Download, FileDown, FileUp } from "lucide-react";
import type { History, Mission, MissionEvent } from "./history";
import { projectTitle } from "./HistoryView";
import { save } from "./storage";
import { Toast } from "./Toast";

export type DocumentRow = {
  mission: Mission;
  event: MissionEvent;
  key: string;
};
type Column = "name" | "action" | "project" | "format" | "at";
type Props = {
  store: History | null;
  // Null while the projects are read, or when they cannot be.
  missions: Mission[] | null;
};
const when = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});
const collator = new Intl.Collator("fr", {
  sensitivity: "base",
  numeric: true,
});
export const kindLabel = (e: MissionEvent) =>
  e.action === "copie" ? "Copie IA" : "Restitution";

// Every copy and restitution recorded across projects, newest first.
export function documentRows(missions: Mission[] | null): DocumentRow[] {
  return (missions ?? [])
    .flatMap((mission) =>
      mission.events.map((event, i) => ({
        mission,
        event,
        key: mission.id + "/" + i,
      })),
    )
    .sort((a, b) => b.event.at - a.event.at);
}

// Writes a kept copy or restitution again; fails with a French message.
export async function downloadKept(
  store: History,
  mission: Mission,
  event: MissionEvent,
) {
  if (!event.file)
    throw Error(
      "Fichier non gardé : exporté avant les projets, ou trop volumineux.",
    );
  const data = await store.file(mission.id, event.file);
  const stem = event.action === "copie" ? "copie" : "restitution";
  await save(new Blob([data]), stem + "." + event.format);
}

const columns: [Column, string][] = [
  ["name", "Document"],
  ["action", "Type"],
  ["project", "Projet"],
  ["format", "Format"],
  ["at", "Date"],
];
function value(row: DocumentRow, by: Column) {
  if (by === "project") return projectTitle(row.mission);
  if (by === "action") return kindLabel(row.event);
  if (by === "at") return row.event.at;
  return row.event[by];
}

export function DocumentsView({ store, missions }: Props) {
  const [sort, setSort] = useState<{ by: Column; desc: boolean }>({
    by: "at",
    desc: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = documentRows(missions).sort((a, b) => {
    const x = value(a, sort.by);
    const y = value(b, sort.by);
    const order =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : collator.compare(String(x), String(y));
    return (sort.desc ? -order : order) || b.event.at - a.event.at;
  });
  async function download(row: DocumentRow) {
    if (!store || busy) return;
    setBusy(true);
    setError("");
    try {
      await downloadKept(store, row.mission, row.event);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="home history documents">
      <header>
        <h1>Documents</h1>
        <p>
          Toutes les copies IA et restitutions de vos projets, au même endroit.
          Les fichiers gardés se téléchargent à nouveau ; ils restent chiffrés
          sur cet ordinateur.
        </p>
      </header>
      {error && (
        <Toast message={error} tone="error" onClose={() => setError("")} />
      )}
      {missions === null ? (
        <p className="info">Lecture des documents…</p>
      ) : rows.length === 0 ? (
        <p className="empty">
          Aucun document pour l’instant. Chaque copie IA exportée et chaque
          restitution enregistrée apparaît ici.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="doc-table">
            <caption className="sr-only">
              {rows.length} document{rows.length > 1 ? "s" : ""}, triés par{" "}
              {columns.find(([c]) => c === sort.by)?.[1].toLowerCase()}
              {sort.desc ? ", ordre décroissant" : ", ordre croissant"}
            </caption>
            <thead>
              <tr>
                {columns.map(([column, label]) => {
                  const on = sort.by === column;
                  return (
                    <th
                      key={column}
                      scope="col"
                      aria-sort={
                        on ? (sort.desc ? "descending" : "ascending") : "none"
                      }
                    >
                      <button
                        className="sort"
                        onClick={() =>
                          setSort({
                            by: column,
                            desc: on ? !sort.desc : column === "at",
                          })
                        }
                      >
                        {label}
                        {on && (sort.desc ? <ArrowDown /> : <ArrowUp />)}
                      </button>
                    </th>
                  );
                })}
                <th scope="col">
                  <span className="sr-only">Télécharger</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const { event: e, mission: m } = row;
                return (
                  <tr key={row.key}>
                    <th scope="row" className="doc-name">
                      <span>
                        {e.action === "copie" ? <FileUp /> : <FileDown />}
                        <span title={e.name}>{e.name}</span>
                      </span>
                    </th>
                    <td>
                      <span
                        className={
                          e.action === "copie" ? "state" : "state restored"
                        }
                      >
                        {kindLabel(e)}
                      </span>
                    </td>
                    <td className="doc-project">
                      <span title={projectTitle(m)}>{projectTitle(m)}</span>
                    </td>
                    <td>{e.format.toUpperCase()}</td>
                    <td className="sub">{when.format(e.at)}</td>
                    <td className="doc-action">
                      {e.file ? (
                        <button
                          className="icon-button"
                          disabled={busy || !store}
                          aria-label={
                            (e.action === "copie"
                              ? "Télécharger la copie IA : "
                              : "Télécharger la restitution : ") + e.name
                          }
                          title="Télécharger à nouveau"
                          onClick={() => void download(row)}
                        >
                          <Download />
                        </button>
                      ) : (
                        <span
                          className="sub"
                          title="Fichier non gardé : exporté avant les projets, ou trop volumineux."
                        >
                          Non gardé
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

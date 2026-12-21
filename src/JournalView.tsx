import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import type { History, Mission } from "./history";
import { projectTitle } from "./HistoryView";
import { buildJournal, journalCsv, readActivities } from "./journal";
import { save } from "./storage";
import { Toast } from "./Toast";

const when = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});

type Props = {
  store: History | null;
  // Read again whenever it changes.
  version: number;
};

/** Read-only audit trail: actions and counts, never document content. */
export function JournalView({ store, version }: Props) {
  const [missions, setMissions] = useState<Mission[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!store) return;
    let live = true;
    store
      .list()
      .then((r) => {
        if (!live) return;
        setMissions(r.missions);
        setUnreadable(r.unreadable);
      })
      .catch(() => live && setError("Lecture des projets impossible."));
    return () => {
      live = false;
    };
  }, [store, version]);
  const rows =
    missions && buildJournal(missions, readActivities(), projectTitle);
  async function exportCsv() {
    if (!rows || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const saved = await save(
        new Blob([journalCsv(rows)], { type: "text/csv;charset=utf-8" }),
        "journal.csv",
      );
      if (saved) setNotice("Journal exporté au format CSV.");
    } catch (err) {
      setNotice(
        "Export du journal impossible : " +
          (err instanceof Error ? err.message : String(err)),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page journal">
      <header className="line">
        <div>
          <h1>Journal</h1>
          <p>
            Ce qui a été fait sur cet ordinateur, pour votre piste d’audit :
            dates, actions, projets, formats et nombres. Jamais le contenu des
            documents, leurs valeurs ni le coffre.
          </p>
        </div>
        <button
          className="secondary"
          disabled={busy || !rows?.length}
          onClick={() => void exportCsv()}
        >
          <Download />
          Exporter en CSV
        </button>
      </header>
      {error && (
        <Toast message={error} tone="error" onClose={() => setError("")} />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice("")} />}
      {!!unreadable && (
        <p className="info" role="status">
          {unreadable > 1
            ? unreadable + " projets illisibles ne figurent pas au journal."
            : "Un projet illisible ne figure pas au journal."}
        </p>
      )}
      {rows === null ? (
        !error && <p className="info">Lecture du journal…</p>
      ) : rows.length === 0 ? (
        <p className="empty">
          Aucune activité pour l’instant. Chaque copie exportée, réponse
          restituée ou coffre sauvegardé y sera inscrit.
        </p>
      ) : (
        <div
          className="table-wrap"
          tabIndex={0}
          aria-label="Journal d’activité"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Action</th>
                <th scope="col">Projet</th>
                <th scope="col">Format</th>
                <th scope="col" className="num-col">
                  Valeurs masquées
                </th>
                <th scope="col" className="num-col">
                  Codes restitués
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    <time dateTime={new Date(r.at).toISOString()}>
                      {when.format(r.at)}
                    </time>
                  </td>
                  <td>{r.action}</td>
                  <td className="project-cell">{r.project || "—"}</td>
                  <td>{r.format || "—"}</td>
                  <td className="num-col">{r.masked ?? "—"}</td>
                  <td className="num-col">{r.restored ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="sub">
        Le journal reste sur cet ordinateur. Supprimer un projet retire aussi
        ses copies et restitutions du journal.
      </p>
    </div>
  );
}

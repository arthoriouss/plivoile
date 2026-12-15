import { useEffect, useState } from "react";
import { FileDown, FileUp, KeyRound, Trash2, Undo2 } from "lucide-react";
import type { History, Mission } from "./history";

type Props = {
  store: History | null;
  current: string | null;
  // Changes whenever a mission was saved, to read the list again.
  version: number;
  onRestore: (mission: Mission) => void;
  onExport: (mission: Mission) => void;
  onDeleted: (id: string) => void;
};
const when = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});
const plural = (n: number, word: string) => n + " " + word + (n > 1 ? "s" : "");

export function HistoryView({
  store,
  current,
  version,
  onRestore,
  onExport,
  onDeleted,
}: Props) {
  const [missions, setMissions] = useState<Mission[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [error, setError] = useState("");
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
      .catch(() => live && setError("Lecture de l’historique impossible."));
    return () => {
      live = false;
    };
  }, [store, version]);

  async function remove(m: Mission) {
    if (
      !store ||
      !confirm(
        "Supprimer définitivement cette mission de cet ordinateur ? Ses copies IA ne pourront plus être restituées, sauf avec un coffre exporté.",
      )
    )
      return;
    try {
      await store.remove(m.id);
      setMissions((all) => all?.filter((x) => x.id !== m.id) ?? null);
      onDeleted(m.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="home history">
      <header>
        <h1>Historique des missions</h1>
        <p>
          Chaque copie exportée et chaque restitution sont notées ici, avec le
          coffre de la mission.{" "}
          {store?.persistent === false
            ? "Hors application de bureau, l’historique ne dure que le temps de cette session : exportez le coffre pour le garder."
            : "Les missions sont chiffrées pour votre session Windows et ne quittent pas cet ordinateur."}
        </p>
      </header>
      {error && <div role="alert">{error}</div>}
      {!!unreadable && (
        <p className="info" role="status">
          {unreadable > 1
            ? unreadable +
              " missions ne peuvent pas être lues : elles ont été créées par une autre session Windows ou sont endommagées. Elles sont conservées."
            : "Une mission ne peut pas être lue : elle a été créée par une autre session Windows ou est endommagée. Elle est conservée."}
        </p>
      )}
      {missions === null ? (
        !error && <p className="info">Lecture de l’historique…</p>
      ) : missions.length === 0 ? (
        <p className="empty">
          Aucune mission pour l’instant. Une mission apparaît ici dès sa
          première copie IA exportée.
        </p>
      ) : (
        <ul className="missions">
          {missions.map((m) => {
            const first = m.events.find((e) => e.action === "copie");
            const title = (first ?? m.events[0])?.name ?? "Mission";
            return (
              <li key={m.id} aria-current={m.id === current || undefined}>
                <header>
                  <div>
                    <h2>{title}</h2>
                    <span className="sub">
                      {when.format(m.created)} ·{" "}
                      {plural(m.events.length, "fichier")} ·{" "}
                      {plural(m.entries.length, "valeur")} au coffre
                      {m.id === current && " · mission en cours"}
                    </span>
                  </div>
                  <div className="actions">
                    <button
                      className="primary"
                      disabled={!m.entries.length}
                      aria-label={"Restituer : " + title}
                      onClick={() => onRestore(m)}
                    >
                      <Undo2 />
                      Restituer
                    </button>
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
                      aria-label={"Supprimer : " + title}
                      title="Supprimer la mission"
                      onClick={() => void remove(m)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </header>
                <ol>
                  {m.events.map((e) => (
                    <li key={e.at + e.name}>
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
                    </li>
                  ))}
                </ol>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

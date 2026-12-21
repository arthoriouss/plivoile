import { useState } from "react";
import { history, type Mission } from "./history";
import { compareReply } from "./replyValues";

export function ReplyComparison({
  project,
  reply,
}: {
  project?: Mission;
  reply: string;
}) {
  const copies =
    project?.events.filter((e) => e.action === "copie" && e.file) ?? [];
  const [selected, setSelected] = useState(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [report, setReport] =
    useState<Awaited<ReturnType<typeof compareReply>>>();
  async function compare() {
    if (!project || busy || !selected.size) return;
    setBusy(true);
    setFailed(false);
    setReport(undefined);
    try {
      setReport(await compareReply(reply, project, selected, await history()));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="reply-comparison">
      <summary>Comparer les montants et les dates</summary>
      <p>
        Vérification locale du texte des copies choisies. Les dates ambiguës et
        les montants sans unité en euros sont ignorés. Un total calculé peut
        être légitime.
      </p>
      {copies.length ? (
        <>
          <fieldset disabled={busy}>
            <legend>Copies de ce projet</legend>
            {copies.map((e, i) => (
              <label key={e.file}>
                <input
                  type="checkbox"
                  checked={selected.has(e.file!)}
                  onChange={(event) => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(e.file!);
                    else next.delete(e.file!);
                    setSelected(next);
                    setReport(undefined);
                    setFailed(false);
                  }}
                />
                Copie {i + 1} · {e.name} ·{" "}
                {new Date(e.at).toLocaleString("fr-FR")}
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="secondary"
            disabled={!selected.size || busy}
            onClick={compare}
          >
            {busy ? "Comparaison en cours…" : "Comparer la sélection"}
          </button>
        </>
      ) : (
        <p>
          Aucune copie conservée dans ce projet. Vérifiez la réponse
          manuellement.
        </p>
      )}
      {failed && (
        <p role="alert">
          Comparaison indisponible. Vérifiez la réponse manuellement.
        </p>
      )}
      {report && (
        <div role="status">
          <p>
            Copies lues : {report.read} sur {report.total}.
          </p>
          {report.read < report.total && (
            <p>
              Comparaison incomplète. Certaines copies sont absentes ou
              illisibles.
            </p>
          )}
          {!report.detected ? (
            <p>Aucun montant ni aucune date exploitable dans la réponse.</p>
          ) : report.unmatched.length ? (
            <>
              <p>
                À vérifier : {report.unmatched.length} occurrence(s) non
                retrouvée(s) dans les copies lues.
              </p>
              <ol>
                {report.unmatched.slice(0, 100).map((c) => (
                  <li key={c.start}>
                    {c.kind} · {c.raw}
                  </li>
                ))}
              </ol>
              {report.unmatched.length > 100 && (
                <p>Seules les 100 premières occurrences sont affichées.</p>
              )}
            </>
          ) : (
            <p>
              Les valeurs repérées figurent dans les copies lues. Vérifiez leur
              contexte.
            </p>
          )}
        </div>
      )}
    </details>
  );
}

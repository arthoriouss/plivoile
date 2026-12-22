import { useState } from "react";
import { history, type Mission } from "./history";
import { compareReply } from "./replyValues";

export function ReplyComparison({
  project,
  reply,
  onShow,
}: {
  project?: Mission;
  reply: string;
  onShow: (start: number, end: number) => void;
}) {
  const copies =
    project?.events.filter((e) => e.action === "copie" && e.file) ?? [];
  // One copy leaves nothing to choose.
  const [selected, setSelected] = useState(
    () => new Set(copies.length === 1 ? [copies[0].file!] : []),
  );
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
        Repère les montants et les dates de la réponse qui ne figurent dans
        aucune des copies choisies. Tout reste sur cet ordinateur, et la réponse
        n’est jamais modifiée.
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
      {report && !report.read && (
        <p role="alert">
          Aucune copie choisie n’a pu être lue. Vérifiez la réponse
          manuellement.
        </p>
      )}
      {report && !!report.read && (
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
                À vérifier :{" "}
                {report.unmatched.length > 1
                  ? report.unmatched.length + " valeurs absentes"
                  : "une valeur absente"}{" "}
                des copies lues. Un total ou un écart calculé par l’IA est
                normal ; refaites le calcul avant de vous y fier.
              </p>
              <ol>
                {report.unmatched.slice(0, 100).map((c) => (
                  <li key={c.start}>
                    <span>
                      {c.kind} · {c.raw}
                      {c.times > 1 && " · " + c.times + " fois"}
                    </span>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={"Voir « " + c.raw + " » dans la réponse"}
                      onClick={() => onShow(c.start, c.end)}
                    >
                      Voir
                    </button>
                  </li>
                ))}
              </ol>
              {report.unmatched.length > 100 && (
                <p>Seules les 100 premières valeurs sont affichées.</p>
              )}
            </>
          ) : (
            <p>
              {report.detected > 1
                ? "Les " + report.detected + " valeurs repérées figurent"
                : "La valeur repérée figure"}{" "}
              dans les copies lues. Une bonne valeur peut rester à la mauvaise
              place : vérifiez le contexte.
            </p>
          )}
        </div>
      )}
    </details>
  );
}

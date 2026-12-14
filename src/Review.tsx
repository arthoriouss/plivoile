import { useState } from "react";
import {
  ArrowDownToLine,
  FileText,
  Plus,
  Check,
  Eye,
  ShieldCheck,
} from "lucide-react";
import {
  locate,
  restore,
  transform,
  makeEntry,
  type Entry,
  type Span,
} from "./engine";
import { rewrite, word, type Source } from "./documents";
import { save } from "./storage";

export type Job = {
  source: Source;
  name: string;
  back: boolean;
  entries: Entry[];
};
type Props = {
  job: Job;
  onExit: () => void;
  onAdd: (entry: Entry) => void;
  onMessage: (m: string) => void;
};
function Preview({
  text,
  spans,
  output,
}: {
  text: string;
  spans: Span[];
  output: boolean;
}) {
  let pos = 0;
  const lines = spans.map((s) => {
    const before = text.slice(pos, s.start);
    pos = s.end;
    return (
      <span key={s.start}>
        {before}
        <mark>{output ? s.entry.token : text.slice(s.start, s.end)}</mark>
      </span>
    );
  });
  return (
    <div className="sheet">
      {lines}
      {text.slice(pos)}
    </div>
  );
}
export function Review({ job, onExit, onAdd, onMessage }: Props) {
  const { source, entries, back } = job;
  const [output, setOutput] = useState(false);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [manual, setManual] = useState("");
  const [accepted, setAccepted] = useState(false);
  const active = entries.filter((e) => !ignored.includes(e.token));
  let spans: Span[] = [];
  let problem = "";
  try {
    spans = back ? restore(source.text, entries) : locate(source.text, active);
    if (!spans.length) problem = "Sélectionnez au moins une valeur à protéger.";
  } catch (e) {
    problem = (e as Error).message;
  }
  function add() {
    const value = manual.trim();
    if (!value || !source.text.includes(value) || value.includes("\n"))
      return onMessage(
        "Saisissez une valeur exacte du document, sur une ligne.",
      );
    if (entries.some((e) => e.value === value))
      return onMessage("Cette valeur figure déjà dans la liste.");
    onAdd(makeEntry(value));
    setAccepted(false);
    setManual("");
    setOutput(false);
  }
  async function exportCopy() {
    if (!accepted || problem) return;
    try {
      const text = transform(source.text, spans);
      const stem = back ? "restitution" : "copie";
      const parts = source.paragraphs
        ? rewrite(source.paragraphs, spans)
        : null;
      if (
        parts &&
        parts.map((p) => p.map((r) => r.text).join("")).join("\n") !== text
      )
        throw Error("Écart entre le texte et le document. Export bloqué.");
      const blob = parts
        ? word(parts)
        : new Blob([text], { type: "text/plain;charset=utf-8" });
      if (await save(blob, stem + (parts ? ".docx" : ".txt")))
        onMessage(
          back
            ? "Restitution créée. Conservez-la hors de l’espace IA."
            : "Copie créée. Sauvegardez le coffre avant de fermer la mission.",
        );
    } catch (err) {
      onMessage(err instanceof Error ? err.message : String(err));
    }
  }
  return (
    <>
      <div className="bar">
        <button onClick={onExit}>← Retour</button>
        <FileText />
        <strong>{job.name}</strong>
      </div>
      <div className="review">
        <section className="canvas">
          <div className="tabs">
            <button
              className={!output ? "selected" : ""}
              onClick={() => setOutput(false)}
            >
              {back ? "Livrable" : "Original"}
            </button>
            <button
              className={output ? "selected" : ""}
              disabled={!!problem}
              onClick={() => setOutput(true)}
            >
              <Eye />
              {back ? "Restitution" : "Copie IA"}
            </button>
          </div>
          <Preview
            text={source.text}
            output={output && !problem}
            spans={spans}
          />
        </section>
        <aside className="controls">
          <h2>{back ? "Restitution" : "Vérification"}</h2>
          <p>
            {spans.length} occurrence(s) ·{" "}
            {back
              ? "Contrôlez chaque identité"
              : "Décochez pour laisser en clair"}
          </p>
          <div className="entries">
            {back
              ? spans.map((s) => (
                  <div key={s.start}>
                    <code>{source.text.slice(s.start, s.end)}</code>
                    <br />
                    {s.entry.value}
                  </div>
                ))
              : entries.map((e) => (
                  <label key={e.token}>
                    <input
                      type="checkbox"
                      checked={!ignored.includes(e.token)}
                      onChange={(event) => {
                        setIgnored(
                          event.target.checked
                            ? ignored.filter((t) => t !== e.token)
                            : [...ignored, e.token],
                        );
                        setAccepted(false);
                        setOutput(false);
                      }}
                    />
                    <span>
                      {e.value}
                      <code>{e.token}</code>
                    </span>
                  </label>
                ))}
          </div>
          {!back && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <input
                aria-label="Valeur à protéger"
                placeholder="Valeur exacte à protéger"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
              <button aria-label="Ajouter">
                <Plus />
              </button>
            </form>
          )}
          <div className="approve">
            {problem && <div role="alert">{problem}</div>}
            {source.paragraphs && (
              <p>
                Copie Word simplifiée. Gras, italique et soulignement
                uniquement.
              </p>
            )}
            <label>
              <input
                disabled={!!problem || !output}
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              J’ai vérifié {back ? "la restitution" : "la copie IA"} et les
              données visibles.
            </label>
            <button
              className="primary full"
              disabled={!output || !accepted || !!problem}
              onClick={exportCopy}
            >
              <ArrowDownToLine />
              {back ? "Enregistrer la restitution" : "Enregistrer la copie"}
            </button>
            {!output && !problem && (
              <small>
                <Check />
                Ouvrez l’aperçu pour valider.
              </small>
            )}
            <small>
              <ShieldCheck />
              Source en lecture seule
            </small>
          </div>
        </aside>
      </div>
    </>
  );
}

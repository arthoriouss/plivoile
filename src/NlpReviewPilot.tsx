import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { reviewCandidates, type Candidate } from "./nlpReview";
import { readSource, word } from "./documents";
import { previewWordSelection } from "./wordReviewPilot";

const sample =
  "Mme Élodie Brume. Contact : test@example.invalid. Matricule RH-42.";

export function NlpReviewPilot({ onClose }: { onClose: () => void }) {
  const [source, setSource] = useState("");
  const [hits, setHits] = useState<Candidate[] | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function analyze() {
    if (busy || !import.meta.env.DEV || !isTauri()) return;
    setBusy(true);
    setNotice("");
    setHits(null);
    setSource("");
    setSelected([]);
    try {
      const file = new File([word([[{ text: sample }]])], "exemple.docx");
      const document = await readSource(file);
      const result = await invoke<unknown>("analyze_local_pilot", {
        text: document.text,
      });
      setSource(document.text);
      setHits(reviewCandidates(document.text, result));
    } catch {
      setNotice("Moteur NLP indisponible. Aucun résultat de secours.");
    } finally {
      setBusy(false);
    }
  }

  let preview = "";
  let overlap = false;
  if (hits) {
    try {
      preview = previewWordSelection(source, hits, selected);
    } catch {
      overlap = true;
    }
  }

  return (
    <div className="overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Révision NLP expérimentale"
        className="modal"
      >
        <div className="line">
          <h2>Révision Word et NLP — pilote</h2>
          <button aria-label="Fermer" disabled={busy} onClick={onClose}>
            <X />
          </button>
        </div>
        <p>DOCX fictif généré localement. Aucun export disponible.</p>
        <div className="sheet">{source || sample}</div>
        <button
          className="primary full"
          disabled={busy}
          onClick={() => void analyze()}
        >
          {busy ? "Analyse locale…" : "Analyser avec le moteur hybride"}
        </button>
        {notice && <div role="alert">{notice}</div>}
        {hits && (
          <section aria-label="Candidats NLP" className="entries">
            <p>
              {hits.length} candidat(s), {selected.length} sélectionné(s).
            </p>
            {hits.map((hit, index) => (
              <label key={[hit.start, hit.end, hit.kind].join(":")}>
                <input
                  type="checkbox"
                  checked={selected.includes(index)}
                  onChange={(e) =>
                    setSelected((previous) =>
                      e.target.checked
                        ? [...previous, index]
                        : previous.filter((value) => value !== index),
                    )
                  }
                />
                <span>
                  {source.slice(hit.start, hit.end)} · {hit.kind}
                  <small>{hit.sources.join(" + ")}</small>
                </span>
              </label>
            ))}
            <div className="chips">
              <span className="chip prot">{selected.length} sélectionnés</span>
              <span className="chip risk">
                {hits.length - selected.length} non sélectionnés
              </span>
            </div>
            {overlap ? (
              <p role="alert">
                Sélection en conflit. Retirez un chevauchement.
              </p>
            ) : (
              <>
                <h3>Aperçu de la copie IA (texte seulement)</h3>
                <div className="sheet">{preview}</div>
              </>
            )}
            <small>
              Les chevauchements restent visibles. La sélection ne valide pas un
              export.
            </small>
          </section>
        )}
      </div>
    </div>
  );
}

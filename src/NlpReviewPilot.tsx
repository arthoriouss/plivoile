import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { reviewCandidates, type Candidate } from "./nlpReview";

const sample =
  "Mme Élodie Brume. Contact : test@example.invalid. Matricule RH-42.";

export function NlpReviewPilot({ onClose }: { onClose: () => void }) {
  const [hits, setHits] = useState<Candidate[] | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function analyze() {
    if (busy || !import.meta.env.DEV || !isTauri()) return;
    setBusy(true);
    setNotice("");
    setHits(null);
    setSelected([]);
    try {
      const result = await invoke<unknown>("analyze_local_pilot", {
        text: sample,
      });
      setHits(reviewCandidates(sample, result));
    } catch {
      setNotice("Moteur NLP indisponible. Aucun résultat de secours.");
    } finally {
      setBusy(false);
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
          <h2>Révision NLP — pilote</h2>
          <button aria-label="Fermer" disabled={busy} onClick={onClose}>
            <X />
          </button>
        </div>
        <p>Exemple fictif uniquement. Aucun export disponible.</p>
        <div className="sheet">{sample}</div>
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
                  {sample.slice(hit.start, hit.end)} · {hit.kind}
                  <small>{hit.sources.join(" + ")}</small>
                </span>
              </label>
            ))}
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

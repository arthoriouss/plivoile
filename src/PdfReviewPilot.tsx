import { useState } from "react";
import { X } from "lucide-react";
import { selectedMasks, type Mask } from "./pdfReview";

const width = 400;
const height = 180;
const masks: Mask[] = [
  { page: 1, x0: 20, top: 46, x1: 195, bottom: 67 },
  { page: 1, x0: 20, top: 85, x1: 230, bottom: 106 },
];
const labels = ["Nom fictif", "Courriel fictif"];

export function PdfReviewPilot({ onClose }: { onClose: () => void }) {
  const [selected, setSelected] = useState<number[]>([]);
  const preview = selectedMasks(masks, selected, width, height);

  return (
    <div className="overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Révision PDF expérimentale"
        className="modal"
      >
        <div className="line">
          <h2>Révision PDF — pilote</h2>
          <button aria-label="Fermer" onClick={onClose}>
            <X />
          </button>
        </div>
        <p>Page fictive dessinée. Aucun document ni OCR réel chargé.</p>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          role="img"
          aria-label="Aperçu fictif des zones à masquer"
        >
          <rect width={width} height={height} fill="white" />
          <g fill="#222" fontSize="16">
            <text x="20" y="30">
              Note de contrôle fictive
            </text>
            <text x="20" y="62">
              Mme Élodie Brume
            </text>
            <text x="20" y="101">
              test@example.invalid
            </text>
            <text x="20" y="145">
              Total public : 350 EUR
            </text>
          </g>
          {masks.map((mask, i) => (
            <rect
              key={i}
              x={mask.x0}
              y={mask.top}
              width={mask.x1 - mask.x0}
              height={mask.bottom - mask.top}
              fill={selected.includes(i) ? "#111" : "none"}
              stroke="#b45309"
              strokeWidth="2"
            />
          ))}
        </svg>
        <section aria-label="Zones proposées" className="entries">
          {labels.map((label, index) => (
            <label key={label}>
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
              {label}
            </label>
          ))}
        </section>
        <p role="status">{preview.length} zone(s) sélectionnée(s).</p>
        <small>
          Un aperçu visuel ne supprime pas les données sources. Aucun export.
        </small>
      </div>
    </div>
  );
}

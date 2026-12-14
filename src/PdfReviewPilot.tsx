import { useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { selectedMasks, type Mask, validateMasks } from "./pdfReview";

type Preview = {
  width: number;
  height: number;
  png: string;
  masks: Mask[];
};

function parsePreview(raw: unknown): Preview {
  if (!raw || typeof raw !== "object") throw Error("Aperçu invalide.");
  const value = raw as Preview;
  if (
    Object.keys(value).length !== 4 ||
    value.width !== 400 ||
    value.height !== 200 ||
    typeof value.png !== "string" ||
    value.png.length > 1048576 ||
    !/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(value.png) ||
    !Array.isArray(value.masks) ||
    !value.masks.length ||
    value.masks.length > 100
  )
    throw Error("Aperçu invalide.");
  validateMasks(value.masks, value.width, value.height);
  return value;
}

export function PdfReviewPilot({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function analyze() {
    if (busy || !import.meta.env.DEV || !isTauri()) return;
    setBusy(true);
    setNotice("");
    setPage(null);
    setSelected([]);
    try {
      setPage(parsePreview(await invoke<unknown>("analyze_pdf_pilot")));
    } catch {
      setNotice("OCR local indisponible. Aucun résultat de secours.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Révision PDF expérimentale"
        className="modal"
      >
        <div className="line">
          <h2>Révision PDF et OCR — pilote</h2>
          <button aria-label="Fermer" disabled={busy} onClick={onClose}>
            <X />
          </button>
        </div>
        <p>PDF fictif généré localement. Aucun document client ni export.</p>
        <button
          className="primary full"
          disabled={busy || !isTauri()}
          onClick={() => void analyze()}
        >
          {busy ? "Analyse locale…" : "Analyser avec PaddleOCR Small"}
        </button>
        {notice && <p role="alert">{notice}</p>}
        {page && (
          <>
            <svg
              viewBox={`0 0 ${page.width} ${page.height}`}
              width="100%"
              role="img"
              aria-label="Aperçu PDF fictif et zones OCR"
            >
              <image
                href={`data:image/png;base64,${page.png}`}
                width={page.width}
                height={page.height}
              />
              {page.masks.map((mask, i) => (
                <rect
                  key={i}
                  x={mask.x0}
                  y={mask.top}
                  width={mask.x1 - mask.x0}
                  height={mask.bottom - mask.top}
                  fill={selected.includes(i) ? "#111" : "none"}
                  stroke={selected.includes(i) ? "#111" : "var(--risk-line)"}
                  strokeWidth="2"
                />
              ))}
            </svg>
            <section aria-label="Zones proposées" className="entries">
              {page.masks.map((_, index) => (
                <label key={index}>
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
                  Zone {index + 1}
                </label>
              ))}
            </section>
            <p role="status">
              {selectedMasks(page.masks, selected, page.width, page.height)
                .length}{" "}
              zone(s) sélectionnée(s).
            </p>
          </>
        )}
        <small>
          Un aperçu visuel ne supprime pas les données sources. Aucun export.
        </small>
      </div>
    </div>
  );
}

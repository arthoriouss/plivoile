import { useLayoutEffect, useRef, useState } from "react";
import { goToPage, PdfPages } from "./PdfPages";
import type { Preview } from "./pdfPreview";
import {
  ArrowLeft,
  ArrowDownToLine,
  Check,
  Eye,
  ShieldCheck,
} from "lucide-react";
import type { Analysis } from "./hybrid";
import { cuePositions, type summarizePrivacy } from "./privacyStats";
import { kindName } from "./engine";
import type { Finding } from "./recheck";

export type Confirmation = {
  stats: ReturnType<typeof summarizePrivacy>;
  format: string;
  /** The copy as written: its pages for a PDF, else its text. */
  copy: { pdf?: Preview; text: string };
  connection: "connected" | "unknown" | "local";
  /** What the rules found again in the copy, not blocking: to review. */
  review: Finding[];
  decide: (confirmed: boolean) => void;
};

const analyses: Record<Analysis, string> = {
  complete: "Analyse approfondie terminée",
  partial: "Analyse partielle · moteur indisponible",
  cancelled: "Analyse approfondie annulée · règles seules",
  rules: "Analyse par règles seules",
  pending: "Analyse en cours",
};

export function PrivacySummary({
  summary,
  analysis,
  images,
  dropped,
  kept,
}: {
  summary: Confirmation;
  analysis: Analysis;
  images: boolean;
  dropped: number;
  kept: boolean;
}) {
  const { stats, format, connection, decide, copy, review } = summary;
  const title = useRef<HTMLHeadingElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{
    start: number;
    end: number;
    page: number;
    index: number;
    count: number;
  }>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const mark = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const targets = useRef<ReturnType<typeof cuePositions>>([]);
  function jump(values: string[], button: HTMLButtonElement) {
    if (trigger.current !== button || !spot)
      targets.current = cuePositions(copy.text, values);
    const positions = targets.current;
    const index =
      spot && positions.length && trigger.current === button
        ? (spot.index + 1) % positions.length
        : 0;
    trigger.current = button;
    const pos = positions[index];
    const page =
      pos &&
      copy.pdf &&
      copy.text.split("\n\n").length === copy.pdf.pages.length
        ? copy.text.slice(0, pos.start).split("\n\n").length - 1
        : -1;
    setSpot({
      index,
      count: positions.length,
      page,
      start: pos?.start ?? -1,
      end: pos?.end ?? -1,
    });
  }
  useLayoutEffect(() => {
    if (!spot) return;
    back.current?.focus({ preventScroll: true });
    if (spot.page >= 0) goToPage([pages.current], spot.page);
    else mark.current?.scrollIntoView({ block: "center" });
  }, [spot]);
  useLayoutEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <div className="export-layout">
      <div className="export-side">
        <div className="privacy-body">
          <div className="privacy-kicker">
            <ShieldCheck aria-hidden="true" />
            Copie IA · {format.toUpperCase()}
          </div>
          <h2 id="privacy-title" ref={title} tabIndex={-1}>
            Récapitulatif de confidentialité
          </h2>
          <p className="sub">
            {analyses[analysis]}
            {dropped > 0 && " · Suggestions en conflit à vérifier"}
          </p>
          {connection !== "local" && (
            <p className="privacy-warning">
              {connection === "connected"
                ? "Projet connecté. Le texte de la copie conservée pourra être lu par le client IA après enregistrement."
                : "Connexion au client IA non vérifiée. Si le projet est connecté, le client pourra lire le texte de la copie conservée."}
            </p>
          )}
          <div className="privacy-protected">
            <div className="privacy-heading">
              <strong>
                {stats.distinct} valeur{stats.distinct > 1 ? "s" : ""} protégée
                {stats.distinct > 1 ? "s" : ""}
              </strong>
              <span>
                {stats.occurrences} remplacement
                {stats.occurrences > 1 ? "s" : ""}
              </span>
            </div>
            <ul>
              {stats.categories.map(({ label, count }) => (
                <li key={label}>
                  {label} · <b>{count}</b>
                </li>
              ))}
            </ul>
          </div>
          <section
            className="privacy-visible"
            aria-labelledby="privacy-visible-title"
          >
            <h3 id="privacy-visible-title">
              <Eye aria-hidden="true" />
              Ce qui reste visible
            </h3>
            <dl>
              <div>
                <dt>Valeurs laissées en clair</dt>
                <dd className={stats.visible ? "privacy-count" : undefined}>
                  {stats.visible}
                </dd>
              </div>
              <div>
                <dt>Montants en euros repérés</dt>
                <dd>{stats.amounts}</dd>
              </div>
              <div>
                <dt>Dates repérées</dt>
                <dd>{stats.dates}</dd>
              </div>
            </dl>
            {(
              [
                ["Valeurs en clair", stats.cues.visible],
                ["Montants", stats.cues.amounts],
                ["Dates", stats.cues.dates],
              ] as const
            ).map(
              ([label, values]) =>
                values.length > 0 && (
                  <button
                    type="button"
                    className="secondary"
                    key={label}
                    onClick={(e) => jump(values, e.currentTarget)}
                  >
                    {label} · Voir dans la copie
                  </button>
                ),
            )}
            <p>
              Ces repères sont indicatifs. Des détails peuvent identifier une
              personne par recoupement.
              {images && " Vérifiez aussi les images dans le fichier exporté."}
            </p>
          </section>
          <div className="privacy-check">
            <Check aria-hidden="true" />
            Copie relue · aucun résidu détecté pour les valeurs protégées
          </div>
          {review.length ? (
            <details className="privacy-recheck">
              <summary>
                Copie revérifiée · {review.length}{" "}
                {review.length > 1 ? "éléments" : "élément"} à vérifier
              </summary>
              <p className="sub">
                Les règles repèrent ici des mots qui pourraient désigner une
                personne, une société ou un lieu. Rien ne bloque l’export :
                revenez à la révision pour les protéger si besoin.
              </p>
              <ul>
                {review.map((f) => (
                  <li key={f.value}>
                    <button
                      className="secondary"
                      onClick={(e) => jump([f.value], e.currentTarget)}
                    >
                      Voir « {f.value} »
                    </button>{" "}
                    {f.kind !== "LIBRE" && "(" + kindName(f.kind) + ")"}
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <div className="privacy-check">
              <Check aria-hidden="true" />
              Copie revérifiée · aucune donnée identifiante repérée par les
              règles
            </div>
          )}
          {!kept && (
            <p className="sub">
              Coffre temporaire. Exportez-le séparément avant de fermer la
              session.
            </p>
          )}
        </div>
        <div className="privacy-actions">
          <button className="secondary" onClick={() => decide(false)}>
            <ArrowLeft aria-hidden="true" />
            Revenir à la révision
          </button>
          <button className="primary" onClick={() => decide(true)}>
            <ArrowDownToLine aria-hidden="true" />
            Enregistrer la copie
          </button>
        </div>
      </div>
      <section
        className="export-preview"
        aria-labelledby="export-preview-title"
      >
        <header>
          <strong id="export-preview-title">Copie qui sera enregistrée</strong>
          <span>
            {copy.pdf
              ? copy.pdf.pages.length +
                (copy.pdf.pages.length > 1 ? " pages" : " page") +
                " · fichier relu après écriture"
              : "Texte de la copie"}
          </span>
          {spot && (
            <div>
              <span role="status">
                {!spot.count || (copy.pdf && spot.page < 0)
                  ? "Emplacement introuvable. Vérifiez le fichier manuellement."
                  : (spot.page >= 0 ? "Page " + (spot.page + 1) + " · " : "") +
                    "Occurrence " +
                    (spot.index + 1) +
                    " sur " +
                    spot.count}
              </span>
              {spot.count > 1 && (
                <button
                  className="secondary"
                  onClick={() => trigger.current?.click()}
                >
                  Occurrence suivante
                </button>
              )}
              <button
                className="secondary"
                ref={back}
                onClick={() => {
                  setSpot(undefined);
                  trigger.current?.focus();
                }}
              >
                Retour au récapitulatif
              </button>
            </div>
          )}
        </header>
        {copy.pdf ? (
          <PdfPages
            preview={copy.pdf}
            marks={[]}
            cover={false}
            zoom={1}
            scroller={pages}
          />
        ) : (
          <div className="sheet" tabIndex={0}>
            <div>
              {spot && spot.start >= 0 ? (
                <>
                  {copy.text.slice(0, spot.start)}
                  <mark ref={mark}>
                    {copy.text.slice(spot.start, spot.end)}
                  </mark>
                  {copy.text.slice(spot.end)}
                </>
              ) : (
                copy.text
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

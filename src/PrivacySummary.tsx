import { useLayoutEffect, useRef } from "react";
import { PdfPages } from "./PdfPages";
import type { Preview } from "./pdfPreview";
import {
  ArrowLeft,
  ArrowDownToLine,
  Check,
  Eye,
  ShieldCheck,
} from "lucide-react";
import type { Analysis } from "./hybrid";
import type { summarizePrivacy } from "./privacyStats";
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
                {review.slice(0, 8).map((f) => (
                  <li key={f.value}>
                    « {f.value} »{" "}
                    {f.kind !== "LIBRE" && "(" + kindName(f.kind) + ")"}
                  </li>
                ))}
                {review.length > 8 && <li>Et {review.length - 8} autres.</li>}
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
            <div>{copy.text}</div>
          </div>
        )}
      </section>
    </div>
  );
}

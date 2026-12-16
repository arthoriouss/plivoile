import { useLayoutEffect, useRef } from "react";
import {
  ArrowLeft,
  ArrowDownToLine,
  Check,
  Eye,
  ShieldCheck,
} from "lucide-react";
import type { Analysis } from "./hybrid";
import type { summarizePrivacy } from "./privacyStats";

export type Confirmation = {
  stats: ReturnType<typeof summarizePrivacy>;
  format: string;
  connection: "connected" | "unknown" | "local";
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
  const { stats, format, connection, decide } = summary;
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <>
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
              {stats.occurrences} remplacement{stats.occurrences > 1 ? "s" : ""}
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
    </>
  );
}

export type Batch = {
  project: string;
  files: File[];
  index: number;
  outcomes: ("Enregistré" | "Ignoré")[];
  saved: boolean;
  failed: boolean;
};

export function beginBatch(
  files: FileList | readonly File[],
  project: string,
): Batch {
  if (files.length > 20) throw Error("Sélectionnez 20 fichiers au maximum.");
  const selected = Array.from(files);
  if (selected.reduce((n, f) => n + f.size, 0) > 100_000_000)
    throw Error(
      "La sélection dépasse 100 Mo. Répartissez les fichiers en plusieurs groupes.",
    );
  return {
    project,
    files: selected,
    index: 0,
    outcomes: [],
    saved: false,
    failed: false,
  };
}

export function advance(batch: Batch): Batch {
  return {
    ...batch,
    index: batch.index + 1,
    saved: false,
    failed: false,
    outcomes: [...batch.outcomes, batch.saved ? "Enregistré" : "Ignoré"],
  };
}

export function ImportQueue({
  batch,
  pending,
  onRead,
  onSkip,
  onCancel,
}: {
  batch: Batch;
  pending: boolean;
  onRead: () => void;
  onSkip: () => void;
  onCancel: () => void;
}) {
  const done = batch.index === batch.files.length;
  return (
    <section className="import-queue" aria-label="File d’import">
      <h2>{done ? "Sélection terminée" : "Documents à vérifier"}</h2>
      <p aria-live="polite">
        {batch.index} sur {batch.files.length} traités ·{" "}
        {batch.outcomes.filter((x) => x === "Enregistré").length} enregistrés
      </p>
      <p>
        Un seul document est lu à la fois. Vérifiez les homonymes et choisissez
        où enregistrer chaque copie. Aucun partage automatique.
      </p>
      <ol>
        {batch.files.map((file, i) => (
          <li key={i} aria-current={i === batch.index ? "step" : undefined}>
            <span>{file.name}</span>
            <strong>
              {batch.outcomes[i] ??
                (batch.index === i
                  ? pending
                    ? "Lecture en cours…"
                    : batch.failed
                      ? "Échec de lecture"
                      : "À vérifier"
                  : "En attente")}
            </strong>
          </li>
        ))}
      </ol>
      <div>
        {!done && (
          <>
            <button className="primary" disabled={pending} onClick={onRead}>
              {batch.failed
                ? "Réessayer"
                : "Vérifier le document " + (batch.index + 1)}
            </button>
            <button className="secondary" disabled={pending} onClick={onSkip}>
              Ignorer ce document
            </button>
          </>
        )}
        <button className="secondary" onClick={onCancel}>
          {done ? "Terminer" : "Annuler la file"}
        </button>
      </div>
    </section>
  );
}

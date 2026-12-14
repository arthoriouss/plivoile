import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { restoreWorkspace, sealWorkspace } from "./workspaceVault";
import {
  maxWorkspaceVault,
  validateWorkspacePair,
  workspaceExtension,
} from "./workspaceFiles";
import { save } from "./storage";

export function WorkspaceVaultDialog({ onClose }: { onClose: () => void }) {
  const [restoring, setRestoring] = useState(false);
  const [original, setOriginal] = useState<File | null>(null);
  const [copy, setCopy] = useState<File | null>(null);
  const [vault, setVault] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  function switchMode(value: boolean) {
    setRestoring(value);
    setOriginal(null);
    setCopy(null);
    setVault(null);
    setPassword("");
    setConfirmed(false);
    setNotice("");
  }

  async function submit() {
    if (busy || !copy || !confirmed || password.length < 12) return;
    if (!isTauri()) {
      setNotice("Cette opération nécessite l’application locale.");
      return;
    }
    setBusy(true);
    setNotice("");
    let clear: Uint8Array<ArrayBuffer> | undefined;
    let copyBytes: Uint8Array<ArrayBuffer> | undefined;
    try {
      const ext = workspaceExtension(copy);
      if (restoring) {
        if (!vault || vault.size > maxWorkspaceVault || !vault.size)
          throw Error("Sélectionnez un coffre valide.");
        copyBytes = new Uint8Array(await copy.arrayBuffer());
        clear = await restoreWorkspace(
          new Uint8Array(await vault.arrayBuffer()),
          copyBytes,
          password,
        );
        if (await save(new Blob([clear]), "restitution." + ext)) onClose();
      } else {
        if (!original) throw Error("Sélectionnez le document original.");
        validateWorkspacePair(original, copy);
        copyBytes = new Uint8Array(await copy.arrayBuffer());
        clear = new Uint8Array(await original.arrayBuffer());
        const encrypted = await sealWorkspace(clear, copyBytes, password);
        if (await save(new Blob([encrypted]), "espace.plivoile")) onClose();
      }
    } catch (error) {
      if (error instanceof Error) setNotice(error.message);
      else setNotice("Opération locale impossible.");
    } finally {
      clear?.fill(0);
      copyBytes?.fill(0);
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <div className="overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Espace de travail chiffré"
        className="modal"
      >
        <div className="line">
          <h2>Espace de travail chiffré — pilote</h2>
          <button aria-label="Fermer" onClick={onClose} disabled={busy}>
            <X />
          </button>
        </div>
        <div className="tabs">
          <button disabled={busy} onClick={() => switchMode(false)}>
            Créer un coffre
          </button>
          <button disabled={busy} onClick={() => switchMode(true)}>
            Restaurer une copie exacte
          </button>
        </div>
        <p>
          Ce coffre conserve les octets originaux. Il ne pseudonymise pas les
          fichiers et ne valide pas leur confidentialité. Utilisez uniquement
          des données fictives.
        </p>
        {restoring ? (
          <label>
            Coffre de travail
            <input
              key="vault"
              type="file"
              accept=".plivoile"
              disabled={busy}
              onChange={(e) => setVault(e.target.files?.[0] ?? null)}
            />
          </label>
        ) : (
          <label>
            Document original
            <input
              key="original"
              type="file"
              accept=".txt,.docx,.xlsx,.pdf"
              disabled={busy}
              onChange={(e) => setOriginal(e.target.files?.[0] ?? null)}
            />
          </label>
        )}
        <label>
          Copie pseudonymisée exacte (4,9 Mo max.)
          <input
            key={restoring ? "restore-copy" : "seal-copy"}
            type="file"
            accept=".txt,.docx,.xlsx,.pdf"
            disabled={busy}
            onChange={(e) => setCopy(e.target.files?.[0] ?? null)}
          />
        </label>
        <label>
          Mot de passe · 12 caractères minimum
          <input
            type="password"
            autoComplete="off"
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={confirmed}
            disabled={busy}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Je conserverai le coffre et les originaux hors de l’espace IA.
        </label>
        <small>Une copie modifiée ne peut pas être restaurée ici.</small>
        {notice && <div role="alert">{notice}</div>}
        <button
          className="primary full"
          disabled={
            busy ||
            !copy ||
            !(restoring ? vault : original) ||
            !confirmed ||
            password.length < 12
          }
          onClick={() => void submit()}
        >
          {restoring ? "Restaurer localement" : "Enregistrer le coffre"}
        </button>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { RefreshCw } from "lucide-react";
import pkg from "../package.json";

export function Updater({ busy }: { busy: boolean }) {
  const [update, setUpdate] = useState<Update | null>(null);
  const [message, setMessage] = useState("");
  const [auto, setAuto] = useState(
    () => localStorage.getItem("updates") === "on",
  );
  const [running, setRunning] = useState(false);
  async function search() {
    if (!isTauri()) {
      setMessage("Disponible dans l’application Windows.");
      return;
    }
    setRunning(true);
    try {
      const next = await check({ timeout: 12000 });
      setUpdate(next);
      setMessage(
        next ? "Version " + next.version + " disponible" : "Version à jour",
      );
    } catch {
      setMessage("Canal indisponible. Réessayez plus tard.");
    } finally {
      setRunning(false);
    }
  }
  useEffect(() => {
    if (auto) {
      void search();
    }
  }, [auto]);
  async function install() {
    if (
      !update ||
      busy ||
      running ||
      !confirm("Installer la mise à jour et redémarrer Plivoile ?")
    )
      return;
    setRunning(true);
    setMessage("Téléchargement et vérification…");
    try {
      await update.downloadAndInstall();
    } catch {
      setMessage("Mise à jour refusée ou interrompue.");
      setRunning(false);
    }
  }
  return (
    <div className="updates">
      <span>Plivoile · v{pkg.version}</span>
      <button disabled={running} onClick={search}>
        <RefreshCw />
        Rechercher une mise à jour
      </button>
      <label title="Contacte GitHub au démarrage">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => {
            setAuto(e.target.checked);
            localStorage.setItem("updates", e.target.checked ? "on" : "off");
          }}
        />
        Au démarrage
      </label>
      {message && <small role="status">{message}</small>}
      {update &&
        (busy ? (
          <small>
            Terminez d’abord la révision ou le décodage en cours, ou enregistrez
            le projet.
          </small>
        ) : (
          <button disabled={running} onClick={install}>
            Installer et relancer
          </button>
        ))}
    </div>
  );
}

import type { ReactNode } from "react";
import type { Engine } from "./hybrid";
import { hybridPossible } from "./hybrid";
import { Updater } from "./Updater";

export type VaultDefault = "device" | "phrase";

type Props = {
  dark: boolean;
  onDark: (dark: boolean) => void;
  vaultDefault: VaultDefault;
  onVaultDefault: (next: VaultDefault) => void;
  // False outside the desktop app: a vault then always takes a passphrase.
  device: boolean;
  engine: Engine;
  // Undefined while the project store opens.
  persistent: boolean | undefined;
  busy: boolean;
};

function Row({
  title,
  help,
  children,
}: {
  title: string;
  help: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="setting">
      <div>
        <h3>{title}</h3>
        <p className="sub">{help}</p>
      </div>
      <div className="control">{children}</div>
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button
          key={key}
          aria-pressed={value === key}
          disabled={disabled}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const engineState: Record<Engine, [string, string]> = {
  ready: ["Prêt", "ok"],
  warming: ["Préparation…", "pending"],
  failed: ["Indisponible", "partial"],
  absent: ["Règles seules", ""],
};

export function SettingsView({
  dark,
  onDark,
  vaultDefault,
  onVaultDefault,
  device,
  engine,
  persistent,
  busy,
}: Props) {
  const [state, tone] = engineState[engine];
  return (
    <div className="page settings">
      <header>
        <h1>Réglages</h1>
        <p>Les réglages restent sur cet ordinateur.</p>
      </header>
      <section aria-labelledby="settings-look">
        <h2 id="settings-look">Apparence</h2>
        <div className="settings-list">
          <Row title="Thème" help="Clair ou sombre, pour toute l’application.">
            <Choice
              label="Thème"
              value={dark ? "dark" : "light"}
              options={[
                ["light", "Clair"],
                ["dark", "Sombre"],
              ]}
              onChange={(next) => onDark(next === "dark")}
            />
          </Row>
        </div>
      </section>
      <section aria-labelledby="settings-vault">
        <h2 id="settings-vault">Coffre et projets</h2>
        <div className="settings-list">
          <Row
            title="Coffre exporté"
            help={
              device
                ? "Protection proposée à l’export. Un coffre lié à cet ordinateur ne s’ouvre qu’avec votre session Windows."
                : "Hors application de bureau, une phrase secrète est toujours demandée."
            }
          >
            <Choice
              label="Coffre exporté"
              value={device ? vaultDefault : "phrase"}
              disabled={!device}
              options={[
                ["device", "Cet ordinateur"],
                ["phrase", "Phrase secrète"],
              ]}
              onChange={onVaultDefault}
            />
          </Row>
          <Row
            title="Projets"
            help={
              persistent === false
                ? "Gardés le temps de cette session : exportez le coffre pour le conserver."
                : "Chiffrés pour votre session Windows, sur cet ordinateur."
            }
          >
            <span className="tag">
              {persistent === false ? "Session" : "Cet ordinateur"}
            </span>
          </Row>
        </div>
      </section>
      <section aria-labelledby="settings-engine">
        <h2 id="settings-engine">Analyse</h2>
        <div className="settings-list">
          <Row
            title="Moteur local"
            help={
              hybridPossible()
                ? "Complète les règles par une analyse approfondie, sans réseau."
                : "Disponible dans l’application Windows. Ici, l’analyse se limite aux règles."
            }
          >
            <span className={"tag " + tone}>{state}</span>
          </Row>
        </div>
      </section>
      <section aria-labelledby="settings-app">
        <h2 id="settings-app">Application</h2>
        <div className="settings-list">
          <Row
            title="Mises à jour"
            help="Seul accès réseau de Plivoile, avec votre accord. Aucune donnée de document n’est envoyée."
          >
            <Updater busy={busy} />
          </Row>
        </div>
      </section>
    </div>
  );
}

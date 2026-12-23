import { useState, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import type { Engine } from "./hybrid";
import { hybridPossible } from "./hybrid";
import { Updater } from "./Updater";
import { detectedKinds, kindName, type Preferences } from "./engine";
import {
  MAX_TERMS,
  forgetDictionary,
  keyUnavailable,
  profileOf,
  profiles,
  termKinds,
  termProblem,
  updateDetection,
  useDetection,
} from "./detection";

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

type Tab = "general" | "detection" | "about";
const tabs: [Tab, string][] = [
  ["general", "Général"],
  ["detection", "Détection"],
  ["about", "À propos"],
];

// Plural names and fictional examples of each detected kind.
const categories: Record<(typeof detectedKinds)[number], [string, string]> = {
  PER: ["Personnes", "Léa Martin, M. Brume"],
  ORG: ["Sociétés", "Orme SAS, Atelier des Nuages"],
  ADR: ["Adresses", "12 rue des Lilas"],
  LOC: ["Codes postaux et villes", "69002 Lyon"],
  EMAIL: ["E-mails", "lea@example.org"],
  TEL: ["Téléphones", "06 11 22 33 44"],
  IBAN: ["IBAN", "FR76 3000 6000 …"],
  CARTE: ["Cartes bancaires", "4970 1000 …"],
  NIR: ["N° de sécurité sociale", "2 90 05 …"],
  DOB: ["Dates de naissance", "née le 4 mai 1990"],
  TVA: ["N° de TVA", "FR 12 345678901"],
  SIRET: ["SIRET", "123 456 789 00012"],
  SIREN: ["SIREN", "123 456 789"],
  EMP: ["Matricules", "Matricule RH-42"],
  REF: ["Références", "Réf. FAC-X-018"],
};

function Terms({
  label,
  values,
  onRemove,
}: {
  label: string;
  values: [string, string?][];
  onRemove: (index: number) => void;
}) {
  if (!values.length) return <p className="sub">Aucune valeur.</p>;
  return (
    <ul className="terms" aria-label={label}>
      {values.map(([value, kind], i) => (
        <li key={value}>
          <span className="value">{value}</span>
          {kind && <span className="tag">{kindName(kind)}</span>}
          <button
            className="icon-button"
            aria-label={"Retirer « " + value + " »"}
            onClick={() => onRemove(i)}
          >
            <X aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function DetectionSettings() {
  const { prefs, status } = useDetection();
  const [always, setAlways] = useState("");
  const [kind, setKind] = useState<string>("ORG");
  const [never, setNever] = useState("");
  const [problem, setProblem] = useState<{ at: string; text: string }>();
  const [saved, setSaved] = useState("");
  const locked = status !== "kept" && status !== "session";
  const on = detectedKinds.filter((k) => !prefs.off.includes(k)).length;
  const profile = profileOf(prefs.off);

  async function change(next: Preferences, done: string) {
    setProblem(undefined);
    try {
      await updateDetection(next);
      setSaved(done);
    } catch (e) {
      setSaved("");
      setProblem({
        at: "save",
        text: e instanceof Error && e.message ? e.message : "Non enregistré.",
      });
    }
  }
  function toggle(k: string, checked: boolean) {
    const off = checked ? prefs.off.filter((o) => o !== k) : [...prefs.off, k];
    const name = categories[k as keyof typeof categories][0];
    void change(
      { ...prefs, off },
      name + (checked ? " : pseudonymisées." : " : signalées seulement."),
    );
  }
  function add(e: FormEvent, list: "always" | "never") {
    e.preventDefault();
    const value = (list === "always" ? always : never).trim();
    const wrong =
      termProblem(value, prefs) ||
      (prefs[list].length >= MAX_TERMS ? MAX_TERMS + " valeurs au plus." : "");
    if (wrong) return setProblem({ at: list, text: wrong });
    if (list === "always") {
      setAlways("");
      void change(
        { ...prefs, always: [...prefs.always, { value, kind }] },
        "Valeur ajoutée : toujours masquée.",
      );
    } else {
      setNever("");
      void change(
        { ...prefs, never: [...prefs.never, value] },
        "Valeur ajoutée : jamais masquée.",
      );
    }
  }
  const error = (at: string) =>
    problem?.at === at && (
      <p className="field-error" role="alert">
        {problem.text}
      </p>
    );

  return (
    <>
      <section aria-labelledby="settings-mode">
        <h2 id="settings-mode">Mode par défaut</h2>
        <div className="settings-list">
          <Row
            title="Pseudonymiser"
            help="Chaque valeur devient un code, que Plivoile rétablit dans la réponse de l’IA grâce au coffre."
          >
            <span className="tag ok">Réversible</span>
          </Row>
        </div>
      </section>
      <section aria-labelledby="settings-profile">
        <h2 id="settings-profile">Profil métier</h2>
        <div className="settings-list">
          <p className="settings-note">
            Un profil choisit les catégories masquées d’office et celles
            seulement proposées, que vous protégez ou laissez visibles à la
            révision. Montants et dates ne sont pas détectés : ils restent
            visibles quel que soit le profil.
          </p>
          <fieldset className="kinds profiles" disabled={locked}>
            <legend className="sr-only">Profil métier</legend>
            {profiles.map((p) => (
              <label key={p.id} className="kind">
                <input
                  type="radio"
                  name="profile"
                  checked={profile?.id === p.id}
                  onChange={() =>
                    void change(
                      { ...prefs, off: [...p.signalled] },
                      "Profil « " + p.name + " » appliqué.",
                    )
                  }
                />
                <span>
                  {p.name}
                  <span className="sub">{p.help}</span>
                </span>
              </label>
            ))}
            <label className="kind">
              <input
                type="radio"
                name="profile"
                checked={!profile}
                disabled={!!profile}
                readOnly
              />
              <span>
                Personnalisé
                <span className="sub">
                  Cochez ou décochez les catégories ci-dessous.
                </span>
              </span>
            </label>
          </fieldset>
        </div>
      </section>
      <section aria-labelledby="settings-kinds">
        <h2 id="settings-kinds">
          Catégories pseudonymisées
          <span className="count">
            {on}/{detectedKinds.length}
          </span>
        </h2>
        <div className="settings-list">
          <p className="settings-note">
            Une catégorie décochée n’est plus masquée d’office : ses valeurs
            restent signalées à la révision, qui bloque l’export tant que vous
            ne les avez pas protégées ou laissées visibles. Les valeurs déjà
            protégées dans un projet le restent.
          </p>
          <fieldset className="kinds" disabled={locked}>
            <legend className="sr-only">Catégories pseudonymisées</legend>
            {detectedKinds.map((k) => (
              <label key={k} className="kind">
                <input
                  type="checkbox"
                  checked={!prefs.off.includes(k)}
                  onChange={(e) => toggle(k, e.target.checked)}
                />
                <span>
                  {categories[k][0]}
                  <span className="sub">{categories[k][1]}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {on < detectedKinds.length && (
            <div className="setting">
              <p className="sub">
                {detectedKinds.length - on} catégorie
                {detectedKinds.length - on > 1 ? "s" : ""} signalée
                {detectedKinds.length - on > 1 ? "s" : ""} sans être masquée
                {detectedKinds.length - on > 1 ? "s" : ""}.
              </p>
              <button
                className="secondary"
                disabled={locked}
                onClick={() =>
                  void change(
                    { ...prefs, off: [] },
                    "Toutes les catégories sont pseudonymisées.",
                  )
                }
              >
                Tout pseudonymiser
              </button>
            </div>
          )}
        </div>
      </section>
      <section aria-labelledby="settings-dictionary">
        <h2 id="settings-dictionary">Dictionnaire personnel</h2>
        <div className="settings-list">
          <p className="settings-note">
            {status === "session"
              ? "Gardé le temps de cette session : hors application de bureau, rien n’est enregistré."
              : "Chiffré pour votre session Windows, sur cet ordinateur. Il ne quitte jamais Plivoile."}{" "}
            La casse n’est pas prise en compte, seuls les mots entiers comptent.
          </p>
          {status === "unavailable" && (
            <p className="setting unreadable" role="alert">
              {keyUnavailable}
            </p>
          )}
          {status === "unreadable" && (
            <div className="setting unreadable" role="alert">
              <p>
                Le dictionnaire enregistré ne s’ouvre pas : il vient d’une autre
                session Windows ou il est endommagé. L’analyse reste bloquée
                tant qu’il n’est pas vidé.
              </p>
              <button className="secondary" onClick={forgetDictionary}>
                Vider le dictionnaire
              </button>
            </div>
          )}
          <div className="setting dictionary">
            <div>
              <h3>Toujours masquer</h3>
              <p className="sub">
                Un nom de client, de projet ou de dossier que les règles ne
                reconnaissent pas.
              </p>
            </div>
            <form className="term-form" onSubmit={(e) => add(e, "always")}>
              <input
                aria-label="Valeur à toujours masquer"
                placeholder="Projet Horizon"
                value={always}
                disabled={locked}
                onChange={(e) => setAlways(e.target.value)}
              />
              <select
                aria-label="Catégorie de la valeur"
                value={kind}
                disabled={locked}
                onChange={(e) => setKind(e.target.value)}
              >
                {termKinds.map((k) => (
                  <option key={k} value={k}>
                    {kindName(k)}
                  </option>
                ))}
              </select>
              <button type="submit" className="secondary" disabled={locked}>
                Ajouter
              </button>
            </form>
            {error("always")}
            <Terms
              label="Valeurs toujours masquées"
              values={prefs.always.map((t) => [t.value, t.kind])}
              onRemove={(i) =>
                void change(
                  { ...prefs, always: prefs.always.filter((_, j) => j !== i) },
                  "Valeur retirée.",
                )
              }
            />
          </div>
          <div className="setting dictionary">
            <div>
              <h3>Ne jamais masquer</h3>
              <p className="sub">
                Le nom de votre cabinet, par exemple. Une valeur déjà protégée
                dans un projet le reste.
              </p>
            </div>
            <form className="term-form" onSubmit={(e) => add(e, "never")}>
              <input
                aria-label="Valeur à laisser visible"
                placeholder="Cabinet Orme Conseil"
                value={never}
                disabled={locked}
                onChange={(e) => setNever(e.target.value)}
              />
              <button type="submit" className="secondary" disabled={locked}>
                Ajouter
              </button>
            </form>
            {error("never")}
            <Terms
              label="Valeurs jamais masquées"
              values={prefs.never.map((v) => [v])}
              onRemove={(i) =>
                void change(
                  { ...prefs, never: prefs.never.filter((_, j) => j !== i) },
                  "Valeur retirée.",
                )
              }
            />
          </div>
        </div>
        {error("save")}
        <p className="sr-only" role="status">
          {saved}
        </p>
      </section>
    </>
  );
}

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
  const [tab, setTab] = useState<Tab>("general");
  return (
    <div className="page settings">
      <header>
        <h1>Réglages</h1>
        <p>Les réglages restent sur cet ordinateur.</p>
      </header>
      <nav className="settings-tabs" aria-label="Rubriques des réglages">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            aria-current={tab === key ? "true" : undefined}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "detection" && <DetectionSettings />}
      {tab === "general" && (
        <>
          <section aria-labelledby="settings-look">
            <h2 id="settings-look">Apparence</h2>
            <div className="settings-list">
              <Row
                title="Thème"
                help="Clair ou sombre, pour toute l’application."
              >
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
        </>
      )}
      {tab === "about" && (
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
      )}
    </div>
  );
}

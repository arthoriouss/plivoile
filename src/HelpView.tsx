import type { ReactNode } from "react";

// Local guides: no network, no external link. Each guide is a native
// disclosure, so it opens with Enter or Space and keeps its focus order.

type Guide = { id: string; title: string; body: ReactNode };

const guides: Guide[] = [
  {
    id: "premier-projet",
    title: "Premier projet",
    body: (
      <ol>
        <li>
          Dans <strong>Projets</strong>, saisissez un nom, par exemple « Clôture
          2026 », puis <strong>Nouveau projet</strong>. Une copie exportée sans
          projet en crée un à son nom.
        </li>
        <li>
          Sur l’<strong>Accueil</strong>, déposez un PDF, un Word, un Excel ou
          collez un texte. Rien ne quitte cet ordinateur.
        </li>
        <li>
          Relisez les valeurs surlignées. Ajoutez celles qui manquent, retirez
          celles à garder : vous décidez de ce que l’IA verra.
        </li>
        <li>
          Tous les documents d’un projet partagent son coffre : une même valeur
          garde le même code d’un document à l’autre.
        </li>
      </ol>
    ),
  },
  {
    id: "envoyer",
    title: "Envoyer une copie à l’IA avec la consigne",
    body: (
      <ol>
        <li>
          Après la relecture, <strong>Exporter la copie</strong> ouvre le
          récapitulatif de confidentialité. Vérifiez ce qui reste visible, puis
          choisissez <strong>Revenir à la révision</strong> ou{" "}
          <strong>Enregistrer la copie</strong>.
        </li>
        <li>
          <strong>Copier la consigne pour l’IA</strong> place dans le
          presse-papiers un court texte qui demande à l’IA de recopier les codes
          à l’identique.
        </li>
        <li>
          Collez la consigne dans l’IA avant vos documents, puis joignez la
          copie. N’envoyez jamais le coffre ni le document d’origine.
        </li>
        <li>Ouvrez la copie et vérifiez-la avant de la partager.</li>
      </ol>
    ),
  },
  {
    id: "restituer",
    title: "Restituer une réponse et lire le rapport",
    body: (
      <>
        <ol>
          <li>
            Ouvrez <strong>Décoder une réponse d’IA</strong>, choisissez le
            projet (ou un coffre exporté), puis ajoutez le fichier ou le texte
            renvoyé par l’IA.
          </li>
          <li>
            Plivoile remplace chaque code par sa valeur d’origine et affiche un
            rapport avant l’enregistrement.
          </li>
          <li>
            <strong>Enregistrer la restitution</strong> écrit un nouveau fichier
            : le document renvoyé n’est jamais modifié.
          </li>
        </ol>
        <p>Le rapport indique :</p>
        <ul>
          <li>le nombre de codes replacés par leur valeur d’origine ;</li>
          <li>
            ceux que l’IA avait reformulés (crochets perdus, mise en forme) mais
            dont l’identifiant reste exact ;
          </li>
          <li>
            les valeurs du projet absentes de la réponse : normal si elle ne
            parle pas de tout, sinon l’IA a peut-être omis un code.
          </li>
        </ul>
        <p>
          Un code inconnu bloque la restitution : Plivoile ne devine jamais une
          valeur.
        </p>
      </>
    ),
  },
  {
    id: "pdf-numerise",
    title: "PDF numérisés : copie texte ou copie PDF",
    body: (
      <>
        <p>
          Un PDF numérisé est d’abord lu par reconnaissance de caractères, sur
          cet ordinateur. Vérifiez les valeurs repérées avec soin : la
          reconnaissance peut se tromper.
        </p>
        <ul>
          <li>
            <strong>Texte Word</strong> (proposé par défaut pour un PDF
            numérisé) : le texte reconnu, chaque valeur remplacée par son code,
            sans aucune image de page. L’IA le lit sans erreur et la réponse se
            restitue comme un document Word.
          </li>
          <li>
            <strong>PDF</strong> : les pages d’origine, chaque valeur couverte
            et remplacée par son code. Les pixels d’origine restent chiffrés
            dans le projet pour être replacés à la restitution.
          </li>
        </ul>
        <p>Un PDF protégé ou illisible est refusé avec une explication.</p>
      </>
    ),
  },
  {
    id: "connecteur",
    title: "Le connecteur MCP",
    body: (
      <>
        <p>
          Dans l’application Windows, <strong>Connecter une IA</strong> sur un
          projet permet à une IA de cet ordinateur, comme Claude Desktop, de
          lire le texte de ses copies pseudonymisées et d’y déposer des
          réponses.
        </p>
        <ul>
          <li>
            Le coffre, les documents d’origine et les restitutions ne lui sont
            jamais accessibles.
          </li>
          <li>
            Avant chaque publication, chaque copie est relue : une seule valeur
            du coffre encore présente et rien n’est connecté.
          </li>
          <li>
            <strong>Déconnecter l’IA</strong> retire ses copies et supprime les
            réponses non restituées.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "coffre",
    title: "Sauvegarder le coffre",
    body: (
      <>
        <p>
          Le coffre contient la table complète des correspondances. Sans lui,
          une réponse ne peut pas être restituée. Ne le transmettez jamais à
          l’IA et conservez-le à part de la copie.
        </p>
        <ul>
          <li>
            <strong>Cet ordinateur</strong> : le coffre ne s’ouvre qu’avec votre
            session Windows, sans phrase secrète.
          </li>
          <li>
            <strong>Phrase secrète</strong> (12 caractères minimum) : le coffre
            s’ouvre sur n’importe quel poste avec elle. Sans elle, aucune
            récupération possible.
          </li>
        </ul>
        <p>
          Exportez le coffre avec une phrase secrète avant de changer de compte
          Windows ou d’ordinateur.
        </p>
      </>
    ),
  },
];

const shortcuts: [string[], string][] = [
  [["Tab"], "Passer à l’élément suivant"],
  [["Maj", "Tab"], "Revenir à l’élément précédent"],
  [["Entrée"], "Ouvrir un guide, activer un bouton"],
  [["Échap"], "Fermer une fenêtre, un menu ou annuler un renommage"],
  [
    ["Ctrl", "Entrée"],
    "Pendant la révision : ouvrir le récapitulatif avant export",
  ],
  [["Entrée"], "Pendant la révision : passer à la suggestion suivante"],
  [["J"], "Pendant la révision : élément de la liste suivant"],
  [["K"], "Pendant la révision : élément de la liste précédent"],
  [["P"], "Pendant la révision : protéger le texte sélectionné"],
];

export function HelpView() {
  return (
    <div className="page help">
      <header>
        <h1>Guides et aide</h1>
        <p>
          Des guides courts pour chaque étape. Tout est lu sur cet ordinateur,
          sans connexion.
        </p>
      </header>
      <section aria-labelledby="help-guides">
        <h2 id="help-guides">Guides</h2>
        <div className="guides">
          {guides.map((g) => (
            <details key={g.id} id={"guide-" + g.id}>
              <summary>{g.title}</summary>
              <div className="guide-body">{g.body}</div>
            </details>
          ))}
        </div>
      </section>
      <section aria-labelledby="help-keys">
        <h2 id="help-keys">Raccourcis clavier</h2>
        <table className="shortcuts">
          <thead>
            <tr>
              <th scope="col">Touches</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            {shortcuts.map(([keys, action]) => (
              <tr key={keys.join("+") + action}>
                <td>
                  {keys.map((k, i) => (
                    <span key={k}>
                      {i > 0 && " + "}
                      <kbd>{k}</kbd>
                    </span>
                  ))}
                </td>
                <td>{action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

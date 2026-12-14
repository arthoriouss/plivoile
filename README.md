# Plivoile

[![Qualité](https://github.com/arthoriouss/plivoile/actions/workflows/ci.yml/badge.svg)](https://github.com/arthoriouss/plivoile/actions/workflows/ci.yml) · Windows x64 · [MIT](LICENSE) · Interface en français

Préparez une copie de travail pour un assistant IA, vérifiez les données qui restent visibles, puis restituez localement les valeurs d’origine dans la réponse. Plivoile ne se connecte à aucun fournisseur d’IA.

**Pilote 0.1.0 pour documents fictifs.** La détection repose sur des règles limitées. Une copie pseudonymisée peut toujours révéler une identité ou contenir des informations confidentielles. Ne pas utiliser sur un dossier client réel.

[Télécharger le pilote Windows](https://github.com/arthoriouss/plivoile/releases/latest) · [Sécurité](SECURITY.md) · [Mises à jour](docs/releases.md) · [Contribution](AGENTS.md)

![Aperçu de la copie IA et contrôle des valeurs sur un exemple fictif](docs/revision.png)

## Premier essai en cinq minutes

1. Installez Plivoile depuis la page des versions. Vérifiez le SHA-256 publié. Le pilote ne possède pas de certificat Authenticode. Respectez les règles d’installation de votre organisation.
2. Choisissez **Protéger → Essayer un exemple → Analyser**. Lisez le texte original. Le contrat fictif Horizon illustre une information qu’une règle ne sait pas reconnaître.
3. Ajoutez « Horizon » au moyen du champ de protection manuelle. Toutes les occurrences exactes sont traitées. Un décochage laisse la valeur correspondante visible dans cet export.
4. Passez sur **Copie IA**. Relisez le texte complet, y compris les montants et dates. Validez et enregistrez la copie sous un nouveau nom.
5. Ouvrez **Coffre** et sauvegardez les correspondances dans un fichier .plivoile protégé par une phrase secrète. Gardez-le hors de l’espace IA. La sauvegarde inclut les valeurs détectées de la mission, même celles décochées. Il n’y a pas de sauvegarde automatique.
6. Simulez une réponse en ajoutant une conclusion à la copie. Dans **Restituer**, ouvrez le coffre si nécessaire et importez cette réponse. Contrôlez les identités replacées et enregistrez le résultat dans un emplacement confidentiel.
7. Fermez la mission avant de changer de client. Le thème et le choix de recherche des mises à jour sont les seules préférences persistées par l’interface.

## Ce que couvre le pilote

| Fonction        | Périmètre                                                                                                                                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entrées         | Texte collé, TXT UTF-8 et DOCX simples. Un fichier à la fois, jusqu’à 5 Mo et 100 000 caractères.                                                                                                              |
| Repérage        | Motifs d’e-mails, téléphones français, IBAN FR, numéros de TVA FR, SIREN, SIRET, certaines civilités et formes sociales. Aucune validation exhaustive des numéros.                                             |
| Mission         | Jusqu’à 500 valeurs distinctes. Correspondance exacte et sensible à la casse. Les corrections manuelles et marqueurs sont réutilisables dans la même mission.                                                  |
| Word            | Nouveau DOCX de travail reconstruit avec les paragraphes, le gras, l’italique et le soulignement simple. Les fragments voisins sont conservés. Une valeur fusionnée peut prendre le style du premier fragment. |
| Restitution     | Substitution des marqueurs connus, signalement des codes inconnus et de certaines altérations. Un déplacement ou une suppression de jeton peut passer inaperçu.                                                |
| Confidentialité | Pas de service applicatif distant. Sauvegarde locale chiffrée, originale en lecture seule et export natif sans écrasement.                                                                                     |

**Limites Word.** L’aperçu montre le texte. Les styles nommés, la pagination, les dimensions, les numérotations et les propriétés personnalisées ne sont pas reproduits. De nombreuses structures complexes sont refusées, notamment les tableaux, images et en-têtes. La restitution ne fusionne pas les modifications dans le modèle original. Conserver ce dernier.

PDF, Excel, OCR, détection linguistique française avancée, gestion multi-utilisateur et MCP restent hors de cette version.

## Développement

Prérequis Windows x64 avec Node.js 24, npm, rustup, outils C++ Microsoft, SDK Windows et WebView2. La version Rust du projet est fixée dans [rust-toolchain.toml](rust-toolchain.toml).

```powershell
npm ci
npx playwright install chromium --only-shell
npm run desktop
```

La commande `npm run dev` permet d’inspecter l’interface dans un navigateur local. Les téléchargements du navigateur remplacent le dialogue natif dans ce mode. Utilisez des données fictives.

| Commande                                                                                            | Contrôle                                                             |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `npm run check`                                                                                     | ESLint, Vitest, TypeScript, build Vite, parcours Chromium Playwright |
| `npx prettier --check .`                                                                            | Formatage de l’interface et de la documentation                      |
| `cargo test --release --locked --manifest-path src-tauri/Cargo.toml`                                | Tests du code natif                                                  |
| `cargo clippy --release --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | Analyse statique Rust                                                |
| `npm run bundle`                                                                                    | Installation NSIS locale sans publication                            |

Les tests Playwright couvrent la surface web du pilote. Le dialogue Windows, WebView2, le rendu Office et la migration d’une version à l’autre demandent des essais Windows distincts.

## Organisation du dépôt

Le dépôt réunit le pilote livré et un laboratoire. Seul le premier entre dans l’installation Windows.

| Dossier     | Rôle                                                                                                        | Livré |
| ----------- | ----------------------------------------------------------------------------------------------------------- | ----- |
| `src`       | Interface React et moteur TypeScript : détection, transformation, DOCX, coffre                              | Oui   |
| `src-tauri` | Export natif sans écrasement et mise à jour signée                                                          | Oui   |
| `tests`     | Parcours Playwright sur la surface web, données générées en mémoire                                         | Non   |
| `docs`      | [Mises à jour et signature](docs/releases.md), décisions d’architecture dans `docs/adr`                     | Non   |
| `scripts`   | Outils locaux de préparation, sans publication automatique                                                  | Non   |
| `engine`    | Laboratoire Python : bancs d’essai, Word, Excel, PDF, OCR et modèles locaux. [Index](engine/docs/README.md) | Non   |

Les composants du laboratoire ne sont pas embarqués. Les ponts de débogage vers le moteur Python sont compilés uniquement hors mode release. Une expérience ne rejoint le pilote qu’avec ses tests de contenu résiduel, d’intégrité et d’aller-retour.

## Intégration continue

| Workflow                        | Déclenchement                                 | Rôle                                                              |
| ------------------------------- | --------------------------------------------- | ----------------------------------------------------------------- |
| `ci.yml` · Qualité              | PRs et branche `main`                         | Interface (lint, tests, build, Playwright) et build Windows       |
| `engine-ci.yml` · Python engine | PRs et branche `main`                         | Tests du moteur Python sous Linux et Windows                      |
| `experiment-*.yml`              | PRs qui touchent leurs fichiers, ou à la main | Expériences du laboratoire, rapports en artefacts le plus souvent |
| `release-check.yml`             | À la main                                     | Recette du canal public sur un runner sans secrets                |

Aucun workflow ne détient la clé de signature ni ne publie de mise à jour. La signature se fait hors CI, selon [docs/releases.md](docs/releases.md).

## Architecture et contributions

Le moteur du pilote est écrit en TypeScript. Les règles et les manipulations DOCX s’exécutent dans la WebView. Tauri et Rust portent l’export natif et la mise à jour. Pas d’environnement Python à installer. Les conventions sont dans [AGENTS.md](AGENTS.md). Les dépôts Noirdoc et Open201miles ont servi à l’étude préalable. Aucun de leurs modules n’est embarqué dans ce pilote.

Les forks doivent remplacer l’identifiant d’application, la clé publique, le canal de mise à jour et les liens de distribution. Ne publiez jamais de documents métier dans les tickets.

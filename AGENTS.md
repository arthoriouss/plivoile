# Guide de contribution

Plivoile est un pilote Tauri 2 pour Windows x64. L’interface et les messages sont en français. Préserver un parcours clavier et les deux thèmes.

## Frontières

- Document en lecture seule. La commande Rust crée un nouveau fichier choisi par l’utilisateur. Ne pas élargir les permissions à des chemins arbitraires.
- Les documents, correspondances et secrets restent locaux. Aucun contenu, nom de fichier ou extrait dans la console, les rapports CI, les outils IA, les journaux ou la télémétrie.
- Générer les exemples en mémoire. Aucune donnée métier dans le dépôt, y compris les captures et jeux de tests.
- Réserver le réseau au mécanisme de mise à jour consenti. Séparer la signature de la CI publique. Ne jamais inclure les secrets dans le binaire ou les arguments d’une commande.
- Ne pas restituer par ressemblance. En cas de doute, arrêter l’export et indiquer la limite. Ne jamais annoncer une fidélité visuelle non démontrée.

## Points d’entrée

- src/engine.ts contient la détection et les transformations pures.
- src/documents.ts importe et reconstruit un document de travail minimal. Toute nouvelle structure prise en charge nécessite des tests de contenu résiduel, d’intégrité et d’aller-retour.
- src/vault.ts versionne le format de coffre. Conserver la lecture des sauvegardes existantes à chaque évolution.
- src-tauri/src/export.rs gère l’écriture native. src/Updater.tsx ne doit pas recevoir de données documentaires.
- Le dossier scripts ne publie rien automatiquement.

## Contrôles

Après npm ci et l’installation de Chromium, exécuter npm run format, npm run check et les commandes Cargo de la CI. Tester un échec en plus du cas nominal. Vérifier git diff --check et l’absence de fichiers inattendus. Pour les évolutions de distribution, consulter docs/releases.md, tester le refus d’une signature modifiée et vérifier les versions des deux manifestes. Une CI de contribution ne doit jamais pouvoir publier une mise à jour.

# Feuille de route de Plivoile

Dernière révision : 14 décembre 2026.

Cette feuille de route décrit les priorités, pas un calendrier de livraison ni une promesse de résultat. Le but est de rendre Plivoile utilisable par les cabinets d'expertise comptable et de commissariat aux comptes, avant de chercher à rendre son moteur plus sophistiqué.

- [PRODUCT.md](PRODUCT.md) définit le produit, ses utilisateurs et ses limites.
- [DESIGN.md](DESIGN.md) définit l'expérience et les conventions d'interface.
- [AGENTS.md](AGENTS.md) fixe les règles de contribution et les frontières de sécurité.
- [Index du laboratoire](engine/docs/README.md) et [distribution Windows](docs/releases.md) documentent les expériences et la publication.

## Point de départ

Le pilote 0.1.0 livré couvre le texte, le TXT et les DOCX simples avec détection par règles, vérification humaine et coffre chiffré. Le laboratoire Python comporte la détection hybride (règles françaises, Presidio métier et GLiNER ONNX FP32), les comparatifs CamemBERT et spaCy, PaddleOCR Small/Medium, ainsi que les pilotes Office et PDF. Ces composants avancés ne sont pas encore des fonctions du binaire distribué.

Au moment de la rédaction, les PR #1 à #57 sont fusionnées. Les PR #58 (intégrité OOXML et restitution Excel), #59 (recognizers métier) et #60 (stabilité du test natif) restent à finaliser. Les résultats d'une CI de branche ne valent pas validation de l'ensemble de main ni recette sur un poste utilisateur.

## Principes de décision

- Confidentialité d'abord : traitement local, originaux en lecture seule, aucune donnée documentaire dans les journaux, télémétrie, CI ou outils IA. Réseau réservé à la mise à jour consentie.
- Garder le parcours de vérification guidée, les deux thèmes, le clavier et le vocabulaire français définis dans DESIGN.md.
- En cas de doute, refuser plutôt que deviner. Ne jamais restituer par ressemblance, masquer un échec ni présenter une détection partielle comme exhaustive.
- Conserver les modèles, formats et architecture actuels tant qu'ils répondent aux besoins. Aucune nouvelle dépendance lourde sans bénéfice mesuré.
- Une optimisation doit améliorer la confidentialité ou un usage réel, ou apporter un gain mesurable qui justifie son coût de maintenance. Sinon, la différer.
- Utiliser uniquement des exemples fictifs pour les essais de ce pilote. Ne pas importer de dossier client réel dans le dépôt, les tickets, la CI ou un assistant IA.

## Phase 1 — Stabiliser et obtenir un premier retour

Priorité actuelle.

- [ ] Finaliser #58, #59 et #60, puis vérifier les CI du commit intégré dans main.
- [ ] Comparer les résultats #59 au benchmark de référence, en particulier les NIR, matricules, références et faux positifs.
- [ ] Recette Office réelle sur des documents fictifs : ouverture sans réparation, modification, sauvegarde, restitution et inspection des éléments résiduels.
- [ ] Préparer un installateur Windows de test du pilote existant, distinct du canal public tant que la recette n'est pas terminée.
- [ ] Tester le parcours importation, vérification, export, coffre, restitution et fermeture de mission, y compris les annulations et erreurs.

Critère de passage : contrôles intégrés verts, limites connues consignées, aucun défaut bloquant du parcours pris en charge. La validation du pilote livré n'est pas celle des modèles expérimentaux. La publication éventuelle reste une décision explicite et suit la procédure de signature locale.

## Phase 2 — Intégrer le moteur au produit

Priorité suivante, par petites tranches indépendamment testables.

- [ ] Relier la détection hybride au parcours utilisateur, préserver les candidats et leurs sources, rendre visibles les chevauchements et les décisions. Aucun export sur analyse incomplète présentée comme réussie.
- [ ] Word : prendre en charge les structures effectivement validées, préserver l'intégrité OOXML et tester le retour des documents modifiés. Indiquer clairement les structures refusées.
- [ ] Excel : tester les cellules inline et partagées, feuilles cachées, formules, changements de cellules, coffre et restauration exacte. Refuser les structures non maîtrisées.
- [ ] PDF : valider texte natif, scans et géométrie des zones OCR. Séparer clairement caviardage irréversible, aperçu visuel et pseudonymisation restituable.
- [ ] Préparer un runtime Windows autonome avec modèles provisionnés, versions et empreintes vérifiées, licences recensées, sans installation Python manuelle ni téléchargement pendant l'analyse.
- [ ] Renforcer les frontières du worker : accès aux fichiers, réseau, arrêt des descendants, budgets de ressources et erreurs génériques. Le Job Object actuel ne constitue pas un sandbox réseau ou disque.
- [ ] Préserver les coffres existants, les exports sans écrasement et la récupération après échec ou annulation.

Critère de passage : parcours expérimental intégré utilisable sur un poste Windows propre et hors ligne, avec tests positifs et négatifs par format. N'activer une fonction dans une distribution qu'après validation de son périmètre et de ses limites.

## Phase 3 — Recette utilisateur

- [ ] Tester sur plusieurs configurations Windows x64, dont une machine représentative des cabinets et un poste propre.
- [ ] Utiliser un jeu de documents métier fictifs distinct des scénarios qui ont servi aux ajustements : notes de synthèse, rapports, lettres de mission, balances, paie et scans.
- [ ] Mesurer les omissions, faux positifs, décisions manuelles, contenu résiduel, fidélité Office, temps de démarrage, temps d'analyse et mémoire.
- [ ] Vérifier installation, désinstallation, absence de transfert documentaire, mode hors ligne, fermeture de mission, annulation d'export et réouverture des coffres.
- [ ] Classer les défauts par risque et fréquence ; corriger les blocages avant les gains de confort.

Critère de passage : recette reproductible, résultats documentés, défauts critiques corrigés ou fonctions concernées désactivées. Toute utilisation de données réelles reste hors du pilote actuel et nécessite une décision explicite après validation de sécurité et de confidentialité.

## Phase 4 — Optimisations conservées pour la suite

Ce backlog ne bloque pas la première recette. Ouvrir les PR selon les problèmes observés, sans ajouter de modèle par principe.

- Analyse des faux négatifs et faux positifs par catégorie et type de document.
- Comparaison des unions GLiNER, Presidio/spaCy et CamemBERT sur les mêmes cas ; conserver CamemBERT comme comparatif tant que son apport ne justifie pas son intégration.
- Amélioration ciblée des recognizers français, particulièrement paie, références, identifiants et noms.
- Réduction de la mémoire, du démarrage et du coût des documents longs, en conservant la parité des candidats et la couverture.
- Comparaison PaddleOCR Small/Medium selon les scans et le matériel ; optimiser seulement les problèmes OCR constatés.
- Enrichissement progressif du corpus vers 1 000 scénarios rédigés séparément, sans compter les variantes comme des cas indépendants. Relire les annotations et réserver une évaluation indépendante non utilisée pour régler le moteur.

Critère pour retenir une optimisation : comparaison avant/après sur des données comparables, absence de régression de sécurité, gain utile et complexité acceptable. Ne pas supprimer des candidats sensibles uniquement pour améliorer le F1.

## Repères techniques

Référence mesurée : [benchmark FP32 #53](https://github.com/arthoriouss/plivoile/actions/runs/49403856284), runner Linux, corpus synthétiques publics. Les 192 scénarios v2 et extensions A/B/C incluent développement et holdout, hors v1 et variantes. L'extension C n'était pas incluse dans le benchmark de référence #53.

| Indicateur                           | Référence |      Objectif indicatif à terme |
| ------------------------------------ | --------: | ------------------------------: |
| Rappel exact v2 holdout              |    75,7 % |                          ≥ 95 % |
| F1 exact v2 holdout                  |    70,2 % |                          ≥ 90 % |
| Occurrences v2 entièrement couvertes |     56/70 |           Amélioration continue |
| RSS maximale échantillonnée          |  2,56 Gio |                         < 2 Gio |
| Initialisation du moteur             |      16 s |                           < 5 s |
| Analyse courte v2, moyenne           |    144 ms |                        < 200 ms |
| Analyse longue v2, moyenne           |    3,84 s | À définir après recette Windows |
| Scénarios rédigés v2 + extensions    |       192 |           1 000 progressivement |

Ces cibles sont des repères de recherche, pas des engagements de livraison ni des critères suffisants de confidentialité. Le RSS échantillonné n'est pas un pic réel. Les temps Linux ne préjugent pas des temps Windows. Les holdouts publics ne sont pas aveugles. Un score élevé ne garantit ni une copie sans données sensibles ni la qualité de la restitution. Mettre à jour la référence après comparaison validée, sans effacer l'historique.

## Phase 5 — Préparer une version 1.0

- [ ] Définir et documenter le périmètre réellement pris en charge, les formats refusés et les limites de la détection et de la restitution.
- [ ] Valider les frontières de sécurité, le traitement hors ligne, l'absence de fuite documentaire dans les journaux et la gestion du coffre ; réaliser une revue de sécurité adaptée avant usage métier.
- [ ] Valider la fidélité et l'intégrité des documents sur le périmètre annoncé.
- [ ] Tester l'installateur autonome, les migrations de coffres et les mises à jour signées depuis une version précédente ; documenter le refus de signatures altérées et la récupération de la clé.
- [ ] Fournir un guide utilisateur, une procédure de signalement des défauts sans données client, une documentation des limites et les mentions de licences requises.

La 1.0 est une décision de produit fondée sur ces validations, pas sur un nombre de PR ni sur l'atteinte de 1 000 scénarios. Le modèle économique reste ouvert, conformément à PRODUCT.md. Aucune date ou version intermédiaire n'est imposée. Aucune CI publique ne doit publier de mise à jour.

## Suivi

Mettre à jour cette feuille de route quand une phase change, qu'une mesure de référence est validée ou qu'une décision de périmètre est prise. Chaque PR indique le problème résolu, les tests, les limites et son apport concret. Les idées différées restent dans le backlog plutôt que de multiplier les chantiers actifs.

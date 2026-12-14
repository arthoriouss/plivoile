# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Application de bureau Windows x64 (Tauri 2, WebView2). L’interface est une page web servie localement dans une fenêtre native.

## Users

Cabinets d’expertise comptable et de commissariat aux comptes. Un collaborateur prépare un document client (note de synthèse, rapport, lettre de mission, courrier) avant de le confier à un assistant IA. Ces documents contiennent des SIREN, SIRET, numéros de TVA, IBAN, e-mails et noms de dirigeants. Il travaille vite, dossier après dossier, et répond personnellement d’une fuite.

## Product Purpose

Préparer une copie de travail pseudonymisée pour un assistant IA, vérifier ce qui reste visible, puis restituer localement les valeurs d’origine dans la réponse. Le succès : aucune donnée client ne part par inadvertance, et la restitution rend un document exploitable sans ressaisie.

## Positioning

Traitement entièrement local, sans compte ni connexion à un fournisseur d’IA. Correspondances conservées dans un coffre chiffré que l’utilisateur garde à part.

Décision ouverte : modèle économique (open source gratuit ou offre commerciale pour cabinets) non tranché. Ne rien affirmer sur la licence future ou un prix.

## Operating Context

Parcours en quatre temps : importer (texte collé, TXT, DOCX simple) → vérifier les valeurs détectées et en ajouter → exporter la copie IA et le coffre → restituer la réponse de l’IA. Une mission regroupe les correspondances d’un dossier client et se ferme avant de passer au suivant. Produit voisin observé : Clear & Drop Desktop (même créneau, pseudonymisation et caviardage).

## Capabilities and Constraints

- Détection par règles : e-mails, téléphones français, IBAN FR, TVA FR, SIREN, SIRET, certaines civilités et formes sociales. Pas de détection linguistique dans le pilote livré.
- Correspondance exacte et sensible à la casse, 500 valeurs par mission, fichiers jusqu’à 5 Mo et 100 000 caractères.
- Original en lecture seule ; export natif vers un nouveau fichier choisi par l’utilisateur, sans écrasement.
- Aucun contenu documentaire dans les journaux, la télémétrie ou la console. Réseau réservé à la mise à jour consentie.
- Les fonctions PDF, Excel, NLP et espace chiffré sont des pilotes de développement, pas des fonctions livrées.

## Brand Commitments

- Nom : Plivoile. Interface et messages en français.
- Voix sobre et honnête : ne jamais annoncer une fidélité ou une protection non démontrée. Les limites sont dites clairement.
- Deux thèmes, clair et sombre. Parcours entièrement utilisable au clavier.

## Evidence on Hand

Aucun client, témoignage, chiffre d’usage ni étude. Les exemples sont fictifs et générés en mémoire (contrat « Horizon », société « Orme SAS »). Ne jamais inventer de preuve sociale.

## Product Principles

1. Ce qui reste visible doit sauter aux yeux : le risque se montre, il ne se devine pas.
2. Refuser plutôt que deviner : en cas de doute, arrêter et expliquer la limite.
3. Ne jamais perdre la possibilité de restituer : le coffre fait partie de l’export.
4. Rapide pour un usage répété : clavier, peu d’étapes, aucun écran décoratif.

## Accessibility & Inclusion

Pas de référentiel formel imposé. Exigences de base : contraste lisible dans les deux thèmes, navigation clavier complète, couleurs de statut distinguées aussi par la forme ou le texte.

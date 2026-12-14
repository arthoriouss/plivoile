---
name: Plivoile
description: Pilote local de pseudonymisation avant IA, puis restitution. Outil de bureau sobre, deux thèmes, au clavier.
colors:
  accent: "#4f46e5"
  accent-hover: "#4338ca"
  on-accent: "#ffffff"
  prot-ink: "#3730a3"
  prot-tint: "#eef2ff"
  prot-line: "#c7d2fe"
  risk-ink: "#78350f"
  risk-tint: "#fef3c7"
  risk-line: "#d97706"
  ok: "#047857"
  danger: "#be123c"
  danger-tint: "#fff1f2"
  bg: "#f9fafb"
  card: "#ffffff"
  ink: "#111827"
  sub: "#5b6271"
  line: "#e5e7eb"
  soft: "#f3f4f6"
  hover: "#eef0f3"
  overlay: "rgb(9 10 14 / 0.45)"
  accent-dark: "#5850ec"
  accent-hover-dark: "#4f46e5"
  prot-ink-dark: "#c7d2fe"
  prot-tint-dark: "rgb(99 102 241 / 0.18)"
  prot-line-dark: "rgb(129 140 248 / 0.45)"
  risk-ink-dark: "#fcd34d"
  risk-tint-dark: "rgb(217 119 6 / 0.2)"
  risk-line-dark: "#f59e0b"
  ok-dark: "#34d399"
  danger-dark: "#fb7185"
  danger-tint-dark: "rgb(244 63 94 / 0.12)"
  bg-dark: "#0b0c0f"
  card-dark: "#131415"
  ink-dark: "#efefef"
  sub-dark: "#9aa0aa"
  line-dark: "#26282e"
  soft-dark: "#1a1d24"
  hover-dark: "#20232b"
typography:
  headline:
    fontFamily: "Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
  body:
    fontFamily: "Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  document:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.75
  small:
    fontFamily: "Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
  label:
    fontFamily: "Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    letterSpacing: "0.04em"
  mono:
    fontFamily: "ui-monospace, Cascadia Mono, monospace"
    fontSize: "11px"
    fontWeight: 500
rounded:
  mark: "3px"
  kbd: "4px"
  pill: "5px"
  control: "6px"
  group: "8px"
  panel: "10px"
  card: "12px"
  full: "999px"
spacing:
  xxs: "4px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-primary-blocked:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.sub}"
  button-primary-full:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.control}"
    height: "38px"
    width: "100%"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "32px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "32px"
  button-decision:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.card}"
    rounded: "{rounded.control}"
    height: "32px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "34px"
  pill-label:
    backgroundColor: "{colors.prot-tint}"
    textColor: "{colors.prot-ink}"
    rounded: "{rounded.pill}"
    padding: "0 6px"
  chip-protected:
    backgroundColor: "{colors.prot-tint}"
    textColor: "{colors.prot-ink}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  chip-clear:
    backgroundColor: "{colors.risk-tint}"
    textColor: "{colors.risk-ink}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  suggestion-card:
    backgroundColor: "{colors.risk-tint}"
    textColor: "{colors.risk-ink}"
    rounded: "{rounded.panel}"
    padding: "12px"
  doc-sheet:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.document}"
    rounded: "{rounded.panel}"
    padding: "24px 32px 32px"
  inspector:
    backgroundColor: "{colors.card}"
    width: "360px"
  modal:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "20px"
    width: "440px"
---

# Design System: Plivoile

## Overview

**Creative North Star : « La double feuille »**

Plivoile est un outil de travail, pas une vitrine. L’écran montre le risque, pas la machinerie : l’original et la copie destinée à l’IA sont posés côte à côte, et chaque valeur dit son état par sa couleur et sa forme. Tout le reste (barre d’étapes, inspecteur, menu) est neutre, froid et dense, dans la lignée d’un outil de type Linear.

Densité de bureau : interface en Geist 13 px, contrôles de 32 px, filets de 1 px plutôt que des ombres. Le document lui-même passe en Source Serif 4 16 px pour se lire comme une page, et se distinguer d’un coup d’œil de l’interface qui l’entoure. Les deux thèmes, clair et sombre, sont de même rang et partagent les mêmes rôles de jetons.

**Key Characteristics:**

- Neutres froids, une seule couleur d’action (indigo) qui est aussi la couleur du sens « protégé ».
- Deux couleurs de sens seulement : indigo = protégé, ambre = laissé en clair.
- Plat par défaut ; l’ombre est réservée à ce qui flotte (menu, dialogue).
- Parcours complet au clavier, raccourcis affichés en `kbd` sous les feuilles.

## Colors

Une palette de gris froids portant deux familles sémantiques, indigo et ambre, déclinées en trio encre / teinte / filet. Les jetons sont définis sur `.app` et redéfinis sur `.app.dark` (`src/app.css`) ; les clés `-dark` du frontmatter en sont les valeurs sombres.

### Primary

- **Indigo d’action** (`accent`) : bouton principal, focus visible (contour 2 px, décalage 2 px), case cochée, curseur de saisie, survol de la zone de dépôt. En sombre il passe à une valeur plus claire pour tenir le contraste avec le texte blanc.
- **Indigo protégé** (`prot-ink`, `prot-tint`, `prot-line`) : tout ce qui est protégé. Surlignage du document, pastilles de libellé, compteur « protégées », bandeau de sélection, couleur de sélection du texte.

### Secondary

- **Ambre en clair** (`risk-ink`, `risk-tint`, `risk-line`) : tout ce qui reste visible pour l’IA. Surlignage plein des valeurs laissées en clair, compteur « en clair », carte de suggestion, liste des blocages d’export, mention « En clair » dans l’inspecteur.

### Tertiary

- **Vert local** (`ok`) : uniquement l’état « fait » des étapes et la mention « Traitement local ».
- **Rose d’erreur** (`danger`, `danger-tint`) : uniquement les blocs `role="alert"`.

### Neutral

- **Fond** (`bg`) derrière les cartes ; **Carte** (`card`) pour feuilles, inspecteur, barre du haut, dialogues.
- **Encre** (`ink`) pour le texte ; **Secondaire** (`sub`) pour aides, en-têtes de feuille, raccourcis, placeholders.
- **Filet** (`line`) pour toutes les bordures ; **Doux** (`soft`) pour le fond des segmentés et des boutons bloqués ; **Survol** (`hover`) pour lignes et boutons fantômes.

### Named Rules

**La règle des deux sens.** Indigo veut dire protégé, ambre veut dire en clair. Aucune autre couleur ne porte de sens dans la révision, et ces deux-là ne servent à rien d’autre (pas de décoration, pas d’illustration).

**La règle de la forme doublée.** Une couleur de statut n’est jamais seule : protégé = pastille avec libellé ou soulignement plein de 2 px ; en clair = fond ambre plein ; à confirmer = soulignement ou bordure en tirets ambre. Le texte (« En clair », « à confirmer ») accompagne toujours.

## Typography

**Police d’interface :** Geist (repli Segoe UI, system-ui), variable, auto-hébergée (`src/fonts/`, CSP `default-src 'self'`).
**Police du document :** Source Serif 4 (repli Georgia), variable, auto-hébergée.
**Mono :** ui-monospace / Cascadia Mono, pour `kbd`, `code` et les marqueurs `[[…]]`.

**Caractère :** une sans-serif neutre et compacte pour l’outil, une serif de lecture pour le contenu ; le changement de famille marque la frontière entre l’application et le document.

### Hierarchy

- **Headline** (600, 22 px, −0,015em) : titre de l’accueil uniquement.
- **Title** (600, 15 px) : titres de l’inspecteur, du dialogue, du formulaire de coffre. La marque est en 600 à 14 px.
- **Document** (400, 16 px, 1,75) : texte des feuilles, mesure limitée à 68ch.
- **Body** (400 ou 500, 13 px, 1,5) : toute l’interface. Les boutons et libellés de champ sont en 500.
- **Small** (12 px) : en-têtes de feuille, compteurs, blocages, raccourcis, pastilles dans l’inspecteur.
- **Label** (500, 11 px, 0,04em, capitales) : en-têtes de groupe de l’inspecteur (« E-MAIL », « SOCIÉTÉ ») uniquement.

### Named Rules

**La règle des deux familles.** Serif = contenu du document ; sans-serif = tout le reste. Les pastilles de libellé, même posées dans la feuille, restent en Geist 500 pour se lire comme un objet de l’outil.

**La règle des chiffres alignés.** Compteurs, numéros d’étape et occurrences (×n) utilisent les chiffres tabulaires.

## Layout

Grille d’application : barre du haut (min. 52 px) puis zone principale qui défile. La révision est une grille `1fr + 360px` : à gauche la zone de travail (barre d’outils, feuilles, bandeau de raccourcis ou de sélection), à droite l’inspecteur (en-tête, liste défilante, pied d’export fixe). Les feuilles sont des colonnes égales, 12 px d’écart. L’accueil est centré, 960 px max, deux cartes `1fr / 1.4fr` (dépôt, collage).

Rythme d’espacement sur 4 px : 4, 6, 8, 12, 16, 24, 48. Marges intérieures : 16 px pour les bandeaux, 24/32 px dans la feuille, 20 px dans les dialogues.

Responsive : sous 1080 px, l’inspecteur passe à 320 px et seule l’étape courante garde son libellé. Sous 820 px, tout passe en une colonne (feuilles empilées, inspecteur sous les feuilles, « Traitement local » réduit à l’icône).

## Elevation & Depth

Plat par défaut : la profondeur vient du contraste fond / carte et des filets de 1 px. Deux exceptions.

### Shadow Vocabulary

- **Flottant** (`--shadow`, clair : `0 1px 2px rgb(17 24 39 / 0.06), 0 8px 24px rgb(17 24 39 / 0.08)` ; sombre : `0 1px 2px rgb(0 0 0 / 0.4), 0 12px 32px rgb(0 0 0 / 0.45)`) : menu « Plus d’options » et dialogue modal uniquement.
- **Segment actif** (`0 1px 2px rgb(0 0 0 / 0.08)`) : bouton pressé d’un contrôle segmenté.
- **Soulignement intérieur** (`inset 0 -2px 0 <line>`) : marque des valeurs surlignées dans le document ; c’est une forme de statut, pas une élévation.

### Named Rules

**La règle du flottant seul.** Seul ce qui recouvre le contenu (menu, dialogue sur voile `overlay`) porte une ombre. Cartes, feuilles et inspecteur restent plats.

## Shapes

Coins doux, croissant avec la taille de l’objet : 3 px pour une marque dans le texte, 4 px pour `kbd`, 5 px pour une pastille, 6 px pour boutons, champs et lignes, 8 px pour segmentés, notices et bandeau de sélection, 10 px pour feuilles, menu et carte de suggestion, 12 px pour les cartes d’accueil et les dialogues, plein (999 px) pour les compteurs et chips. Bordures de 1 px partout ; le tiret est réservé à « à déposer » (zone de dépôt) et « à confirmer » (ambre). Icônes Lucide en trait, 16 px, épaisseur 1,75.

## Components

### Buttons

- **Forme :** 32 px de haut, 10 px de marge horizontale, coins de 6 px, 500, icône + texte avec 6 px d’écart. Transition de 0,15 s sur fond, bordure, couleur ; coupée sous `prefers-reduced-motion`.
- **Principal :** fond indigo, texte blanc, survol indigo plus profond. Variante pleine largeur de 38 px pour l’action finale d’un panneau (« Exporter la copie et le coffre », « Déverrouiller »).
- **Bloqué :** l’export n’est pas `disabled` mais `aria-disabled` : fond `soft`, texte `sub`, reste focalisable ; un clic amène le focus sur la cause (suggestion ou phrase secrète), et la liste des blocages lui est liée par `aria-describedby`.
- **Secondaire :** fond carte, filet `line`. **Fantôme :** transparent, fond `hover` au survol (boutons d’icône 32 × 32, lignes de menu).
- **Décision :** dans la carte de suggestion seulement, « Protéger » est en encre pleine (`ink` sur `card`) pour trancher sur l’ambre ; « Laisser visible » est secondaire.
- **Focus :** contour indigo 2 px, décalage 2 px (−2 px dans le champ de collage).

### Chips

- **Compteurs de l’inspecteur :** chips pleines arrondies, 12 px 500 : indigo « n protégées », ambre « n en clair », ambre en tirets « n à confirmer » (affichée seulement s’il en reste). En restitution, une seule chip indigo « n marqueurs replacés ».
- **Compteur de coffre :** pastille `soft` dans le bouton « Coffre ».

### Cards / Containers

- **Feuille :** carte 10 px, en-tête de 38 px (nom en `ink` 500, aide en `sub` 12 px), corps serif défilant.
- **Inspecteur :** colonne carte séparée par un filet gauche, en-tête / liste / pied fixe séparés par des filets.
- **Carte de suggestion :** fond, bordure et texte ambre, 10 px ; titre « « valeur » est peut-être sensible », explication, actions, et lien « Laisser les n suggestions visibles » s’il y en a plusieurs.
- **Notice :** bandeau carte de 8 px avec bouton de fermeture, `role="status"`.

### Inputs / Fields

- **Style :** 34 px, filet `line`, fond carte, coins 6 px, placeholder `sub`. Libellé au-dessus en 500 avec 6 px d’écart.
- **Cases :** 16 px, `accent-color` indigo.
- **Fichier :** l’input natif est masqué derrière un bouton secondaire « Choisir le coffre… », focus porté par le conteneur.
- **Erreur :** bloc `role="alert"`, fond `danger-tint`, texte `danger`, coins 6 px.

### Navigation

- **Barre du haut :** marque, segmenté Protéger / Restituer, étapes centrées, puis « Traitement local », bouton Coffre, bascule de thème, menu.
- **Étapes :** numéro dans un cercle de 18 px relié par un trait de 14 px. Courante : cercle plein `ink`, texte 500. Faite : vert `ok` avec coche. À venir : `sub`. Protéger = Importer, Vérifier, Exporter ; Restituer = Coffre, Livrable, Vérifier.
- **Menu :** `details` natif, liste de 280 px flottante ; les pilotes de développement y sont relégués et suffixés « (pilote) ».

### Marques du document (signature)

- **Protégé (original) :** fond `prot-tint`, texte `prot-ink`, soulignement intérieur `prot-line` de 2 px.
- **Protégé (copie IA) :** pastille de libellé lisible (« Personne 1 », « Société 1 »), filet `prot-line`, Geist 500 ; le jeton `[[KIND_HEX12]]` n’apparaît qu’en infobulle et dans le fichier exporté.
- **En clair :** fond `risk-tint`, texte `risk-ink`, soulignement intérieur `risk-line`.
- **Suggestion à confirmer :** texte inchangé, soulignement en tirets `risk-line` 1,5 px, décalé de 4 px.
- **Restitution :** le livrable montre les marqueurs en pastille mono, la restitution montre la valeur d’origine en marque protégée.

### Vues et raccourcis

- Segmenté **Original / Côte à côte / Copie IA** (Livrable / Côte à côte / Restitution au retour), « Côte à côte » par défaut.
- Bandeau sous les feuilles : `J` `K` valeur suivante, `Espace` protéger ou laisser visible, sélection puis `P` pour protéger, `Ctrl` `Entrée` exporter. Une sélection dans l’original remplace ce bandeau par le bandeau indigo « « … » Protéger la sélection `P` / Annuler ».
- Dialogue de coffre : `Échap` ferme, focus placé sur le premier champ à l’ouverture et rendu au bouton Coffre à la fermeture.

## Do's and Don'ts

### Do:

- **Do** passer par les jetons (`var(--accent)`, `var(--prot-*)`, `var(--risk-*)`…) et définir toute nouvelle valeur dans les deux thèmes.
- **Do** doubler chaque statut par une forme (pastille, fond plein, tirets) et un mot.
- **Do** garder Source Serif 4 pour le contenu du document et Geist pour l’outil.
- **Do** exposer chaque nouvelle action au clavier et afficher son raccourci en `kbd` s’il existe.
- **Do** expliquer un export bloqué par une liste de causes liée au bouton, plutôt que griser sans raison.

### Don't:

- **Don't** utiliser l’indigo ou l’ambre pour décorer, ni introduire une troisième couleur de sens dans la révision.
- **Don't** afficher les jetons `[[…]]` comme contenu principal de la copie IA à l’écran : l’utilisateur lit des libellés.
- **Don't** ajouter d’ombre aux cartes, feuilles ou à l’inspecteur ; l’ombre est réservée au menu et au dialogue.
- **Don't** revenir à une barre latérale de navigation ou à une case « J’ai vérifié » : le parcours tient dans la barre d’étapes et la vérification se fait en regardant les deux feuilles.
- **Don't** charger de police depuis le réseau ; elles sont auto-hébergées sous la CSP.
- **Don't** montrer de contenu réel dans les exemples ou captures : seul l’exemple fictif généré en mémoire est admis.

---
version: 1
slug: "src-main-tsx"
primary_target: "src/main.tsx"
related_targets: ["src/Review.tsx", "src/app.css"]
---

# Surface : application Plivoile (fenêtre principale)

Mode : Operate. Collaborateur de cabinet comptable qui prépare une copie pour une IA, puis restitue la réponse.

Tâche : importer → vérifier ce qui reste visible → exporter la copie IA et le coffre → restituer. Usage répété, dossier après dossier, au clavier.

Contraintes : formats du coffre et des marqueurs inchangés (`[[KIND_HEX12]]` dans les fichiers) ; libellés lisibles uniquement à l’écran. CSP `default-src 'self'` : polices auto-hébergées. Deux thèmes. Pilotes de développement relégués dans un menu.

## Direction contract

THESIS: L’écran montre le risque, pas la machinerie. Refuse la mise en page « sidebar de SaaS + case J’ai vérifié » : le parcours tient dans une barre d’étapes et la vérification se fait en voyant original et copie côte à côte.

OWN-WORLD: Neutres froids d’Opus (fond #F9FAFB / #0B0C0F, cartes blanches / #131415, filets #E5E7EB), Geist 13 px pour l’interface, Source Serif 4 pour le document. Deux couleurs de sens seulement : indigo = protégé, ambre = laissé en clair. Pastilles de libellés lisibles (« Personne 1 »).

STORY: L’utilisateur voit immédiatement ce que l’IA recevra, tranche chaque suggestion, puis exporte copie et coffre d’un seul geste. Au retour, il ouvre le coffre en ligne et contrôle chaque identité replacée.

FIRST VIEWPORT: En-tête : logo, Protéger / Restituer, étapes, « Traitement local », menu. Corps : deux feuilles côte à côte (Original, Copie IA) avec bascule Original / Côte à côte / Copie IA ; panneau droit 360 px : compteurs, carte de suggestion ambre, valeurs groupées par type, phrase secrète et bouton principal « Exporter la copie et le coffre » en pied.

FORM: Shell d’outil classique, en-tête à étapes + double feuille + inspecteur. Signature : la double feuille où chaque valeur protégée devient une pastille indigo et chaque valeur visible reste surlignée ambre. seed: none (pinned) — « on vas améliorer l'ui/ux de l'app comme tu l'as fait » (maquette validée) ; « une interface intuitive et propre que celle d'opus ( je me suis un peu basé sur Linear) ».

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

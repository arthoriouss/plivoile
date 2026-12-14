# Sécurité de Plivoile

La version 0.1 est un pilote pour données fictives. Utiliser uniquement des fichiers de confiance. La détection peut manquer des identités et des indices indirects. Le traitement ne constitue ni une anonymisation irréversible, ni une autorisation de divulgation.

## Périmètre

- L’interface WebView2 détient les documents et correspondances en mémoire. La fermeture ne garantit pas l’effacement physique de la mémoire, des historiques du presse-papiers, des fichiers temporaires ou des sauvegardes système.
- Seule la sauvegarde explicite du coffre chiffre la table. Les exports DOCX et TXT sont lisibles en clair. Conserver les restitutions et le coffre hors des répertoires synchronisés et des dossiers accessibles à un agent.
- La recherche de mise à jour contacte GitHub manuellement ou au lancement si activée. Elle révèle les métadonnées réseau usuelles. Aucune télémétrie métier prévue.
- Le coffre version 1 associe en-tête PLIVOILE1, sel aléatoire de 16 octets, IV aléatoire de 12 octets et JSON chiffré par AES-256-GCM avec en-tête authentifié. PBKDF2-HMAC-SHA256, 600 000 itérations. Utiliser une phrase secrète longue, unique et conservée séparément. Pas de récupération par l’éditeur.
- Un marqueur valide peut être déplacé par un modèle. La restitution ne vérifie ni sa pertinence, ni les marqueurs entièrement supprimés, ni les chiffres. La table porte sur toute la mission. Ne jamais réunir deux clients dans un coffre.

## Signaler un problème

Utiliser le signalement privé de vulnérabilité GitHub si disponible ou contacter le mainteneur en privé avant toute publication. Utiliser uniquement des éléments fictifs. Ne jamais publier un fichier métier, une clé, une sauvegarde, une capture client ou un extrait de journal sensible dans les issues.

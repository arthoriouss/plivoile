# Coffre Excel expérimental

Enveloppe AES-GCM versionnée et distincte de Word et W1, mot de passe dérivé par PBKDF2-SHA256 (600 000 itérations), sel et nonce aléatoires. Le retour exact exige le fichier pseudonymisé inchangé; tout changement ou échec d'authentification est refusé. Les diagnostics résiduels ne sont pas une autorisation d'export. Le format n'est pas connecté à l'interface et ne restaure pas encore des classeurs édités. Aucun fichier client dans les tests.

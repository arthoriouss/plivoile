# Restitution Excel après modification

Le coffre XLSX1 authentifie la copie de référence. Le pilote déduit les cellules modifiées par la protection, exige le même jeton entier dans la même cellule inline non-formule et restitue la valeur sans modifier les autres cellules. Refuse jetons déplacés, manquants, altérés, résiduels et parties opaques. Pas de chaînes partagées modifiées, de déplacement de cellule, ni de fusion générale de versions. Les modifications hors cellules protégées sont conservées sans validation de leur sémantique; aucun export ni garantie de fidélité.

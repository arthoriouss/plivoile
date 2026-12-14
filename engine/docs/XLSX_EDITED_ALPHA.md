# Restitution Excel après modification

Le coffre XLSX1 authentifie la copie de référence. Le pilote déduit les cellules modifiées par la protection et exige le même jeton entier dans la même cellule non-formule. Il restitue la valeur sans modifier les autres cellules.

Une cellule protégée peut revenir en chaîne inline ou en chaîne partagée (`t="s"`), car Excel et openpyxl rangent le texte dans `xl/sharedStrings.xml` à l'enregistrement. Une entrée partagée n'est réécrite que si toutes les cellules qui la référencent sont des cellules protégées portant ce jeton ; sinon la restitution s'arrête, pour ne pas recopier la valeur d'origine dans une cellule non protégée.

Les parties réécrites conservent leurs préfixes et leurs déclarations d'espaces de noms (`ooxml_xml.serialize_part`), y compris celles citées seulement par `mc:Ignorable`. Sans cela, Excel et Word signalent un fichier endommagé.

Refuse jetons déplacés, manquants, altérés, résiduels, entrées partagées référencées hors des cellules protégées et parties opaques (par exemple `printerSettings*.bin`). Pas de déplacement de cellule ni de fusion générale de versions. Les modifications hors cellules protégées sont conservées sans validation de leur sémantique. Aucun export ni garantie de fidélité : l'ouverture dans Excel reste à vérifier à la main.

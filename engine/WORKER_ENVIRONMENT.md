# Environnement du worker hybride

Le lanceur debug conserve une liste limitée de variables système et fixe le mode hors ligne des bibliothèques ainsi que les budgets de threads. Il ne transmet pas les variables de credentials, de proxy ou de chemin Python de l'application. Les tests de commande vérifient la liste explicite. Ce filtrage ne constitue ni un sandbox réseau/fichiers, ni une isolation de l'arbre de processus Windows. Les modèles réels avec cet environnement restent à tester et la production n'est pas activée.

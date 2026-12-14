# Confinement de durée de vie Windows

Le worker hybride s'affecte à un Job Object non héritable avant le chargement des modèles. KILL_ON_JOB_CLOSE termine les descendants lors de la fermeture du dernier handle, notamment à la mort du worker. Un échec d'affectation bloque le démarrage. Test synthétique Windows avec descendant. Ni filtrage réseau, ni contrôle des accès disque, ni protection contre du code natif malveillant. Le démarrage de l'interpréteur précède le Job Object ; pas de garantie de sandbox de production.

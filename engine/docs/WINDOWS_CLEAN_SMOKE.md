# Validation du runtime Windows déplacé

Après la préparation et la suppression des répertoires modèles source, le test relance l'interpréteur staged depuis un dossier de travail temporaire, avec PATH limité, cache utilisateur neuf et sans variables héritées de l'environnement de développement. Un fichier inattendu doit faire échouer le contrôle d'intégrité; sa suppression doit rétablir le test.

Ce test reste sur le même runner Windows hébergé. Il ne prouve pas une installation sur une machine vierge, ne signe pas le manifeste et ne remplace ni l'isolation réseau du système, ni l'installateur NSIS, ni les vérifications de licences. Aucun binaire ni modèle n'est publié.

# Distribuer Plivoile sur Windows

## Côté collaborateur

Le paquet contient le moteur local (règles françaises, reconnaisseurs Presidio et GLiNER ONNX FP16). Il pèse donc quelques centaines de Mo, et chaque mise à jour retélécharge le paquet entier.

Installer une première fois le paquet Windows x64 depuis [GitHub Releases](https://github.com/arthoriouss/plivoile/releases/latest). La recherche de mises à jour se fait sur demande, ou au démarrage après activation de la case correspondante. GitHub reçoit alors une requête réseau. Le traitement des documents fonctionne sans cette recherche.

Enregistrer le coffre et les travaux en cours, puis fermer la mission. Choisir **Installer et relancer** et confirmer. Tauri télécharge et vérifie l’installateur. NSIS met à jour l’installation de l’utilisateur. Aucun téléchargement manuel d’un nouvel installeur n’est nécessaire après la première installation. Pas de redémarrage forcé pendant une mission. Un échec réseau doit laisser la version installée utilisable.

## Confiance et clés

- [Configuration Tauri](../src-tauri/tauri.conf.json) avec clé publique, version signée obligatoire, mode Windows passif et canal HTTPS [latest.json](https://github.com/arthoriouss/plivoile/releases/latest/download/latest.json). Les mises à jour ne fonctionnent que pour les versions supérieures.
- La signature de mise à jour est distincte de la signature Windows Authenticode. Le pilote ne possède pas de certificat éditeur. Pour une première installation, comparer le SHA-256 du paquet par un canal de confiance du cabinet.
- Le poste de signature conserve la clé chiffrée et sa partie publique sous le profil utilisateur, dossier .tauri/plivoile. Le fichier password.dpapi contient le mot de passe protégé par Windows. Aucun secret de publication dans GitHub Actions.
- Avant déploiement durable, conserver une sauvegarde protégée de la clé avec sa phrase secrète récupérable séparément dans un coffre d’organisation et vérifier la reprise sur un autre poste. Copier seulement le fichier DPAPI sur une autre machine ne constitue pas un plan de récupération. Ne jamais régénérer silencieusement les clés. Une perte de la clé peut exiger une nouvelle installation de confiance.

## Poste de publication

1. Préparer une révision revue sur main. Mettre à jour la version x.y.z dans package.json et src-tauri/Cargo.toml puis synchroniser les deux fichiers de verrouillage. Utiliser un tag inédit. Conserver l’identifiant d’application.
2. Exécuter npm ci puis installer le navigateur de test. Préparer le moteur dans engine-stage (dépendances épinglées et vérifiées par empreinte, poids GLiNER), sans rien construire d’autre. Le script refuse un dossier engine-stage existant : le supprimer d’abord pour repartir d’un moteur propre. Inspecter les scripts et les dépendances avant toute signature.

```powershell
.\scripts\build-engine-installer.ps1 -StageOnly
```

3. Lancer la procédure ci-dessous depuis le compte Windows de signature. Le script inscrit dans le binaire l’empreinte du manifeste du moteur, contrôle le projet, démarre le moteur préparé (un fichier en trop ou modifié le fait rejeter), construit NSIS avec src-tauri/tauri.engine.json, signe localement la version, vérifie la signature avec la clé publique embarquée, rejette une altération de test et écrit latest.json. Rien n’est publié à ce stade.

```powershell
.\scripts\prepare-release.ps1
```

4. Dans src-tauri/target/release/bundle/nsis, vérifier l’installateur, son fichier .sig et latest.json. Créer une release GitHub en brouillon avec ces trois fichiers sur le commit testé. Tester l’installation puis publier comme dernière version ordinaire, avec le SHA-256 et les limites dans les notes. Ne pas remplacer un artefact déjà diffusé.
5. Vérifier la réponse publique du manifeste et la signature du binaire distant. Sur une machine de recette avec la version précédente, tester la recherche, la fermeture de mission, la mise à jour, la relance et la réouverture d’un coffre fictif. Tester le mode hors ligne. Une première publication seule ne valide pas cette migration.
6. En cas de régression, publier un correctif signé de version supérieure. La CI publique n’a pas accès à la clé.

## Recette sur un poste éphémère

Lancer manuellement [Recette Windows du canal public](https://github.com/arthoriouss/plivoile/actions/workflows/release-check.yml) avec le SHA-256 obtenu sur le poste de signature. Ce workflow charge le manifeste anonyme, compare la signature publiée au manifeste et vérifie l’empreinte avant d’exécuter NSIS sur un runner Windows sans accès aux secrets. Il contrôle la version installée et le démarrage de WebView2.

Pour tester le remplacement d’une installation, fournir aussi la version antérieure et son empreinte. Ce test lance NSIS en mode mise à jour. Il complète le contrôle cryptographique local et ne remplace pas l’essai du parcours interactif depuis le menu de l’application.

[Documentation du module de mise à jour Tauri](https://v2.tauri.app/plugin/updater/).

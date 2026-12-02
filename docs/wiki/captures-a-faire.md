# Captures d'écran à faire

Page de travail pour l'équipe, à ne pas publier dans le wiki des joueurs.

Les pages de cette section contiennent des emplacements `![Capture : …](images/nom.png)`. Chaque capture est à ranger dans `docs/wiki/images/` sous le nom indiqué.

Consignes générales :

- format PNG, launcher en taille normale (1280 × 720), thème **Sombre** pour toutes les captures du launcher (rendu identique d'une page à l'autre) ;
- launcher en version 2.1.0 ou plus ;
- avant chaque capture, vérifier les **données à masquer** (flou ou bandeau uni, pas un simple trait) ;
- interface du système en français.

## Liste

| Nom du fichier | Page | Écran | Ce qu'on doit voir | Données à masquer |
| --- | --- | --- | --- | --- |
| `accueil-vue-generale.png` | index.md | Accueil du launcher | L'accueil complet : carrousel, bouton Jouer, état du serveur, actualités, radio | Pseudo et tête du joueur en bas à gauche |
| `windows-alerte-navigateur.png` | installation-windows.md | Navigateur (Edge ou Chrome) sous Windows | L'alerte de téléchargement d'un fichier peu courant et le choix pour conserver le fichier | Nom d'utilisateur Windows, onglets et favoris personnels |
| `windows-smartscreen-1.png` | installation-windows.md | Écran bleu « Windows a protégé votre ordinateur » | Le lien **Informations complémentaires** | Rien en principe |
| `windows-smartscreen-2.png` | installation-windows.md | Même écran, après le clic | Le nom du fichier et le bouton **Exécuter quand même** | Chemin du fichier s'il contient le nom d'utilisateur |
| `macos-dmg-glisser.png` | installation-macos.md | Fenêtre ouverte par le fichier `.dmg` | L'icône Itoria Launcher et le raccourci Applications, idéalement avec une flèche | Rien en principe |
| `macos-alerte-ouverture.png` | installation-macos.md | Alerte de macOS à la première ouverture | Le texte de l'alerte et ses boutons (noter la version de macOS) | Rien en principe |
| `macos-ouvrir-quand-meme.png` | installation-macos.md | Réglages Système > Confidentialité et sécurité | Le message sur Itoria Launcher et le bouton **Ouvrir quand même** | Nom du Mac, compte iCloud dans la barre latérale |
| `linux-appimage-executable.png` | installation-linux.md | Propriétés du fichier AppImage (GNOME ou KDE) | La case qui autorise l'exécution, cochée | Nom d'utilisateur dans le chemin |
| `demarrage-recherche-maj.png` | premier-lancement.md | Petite fenêtre de démarrage | Le logo, l'anecdote et « Recherche de mise à jour... » | Rien |
| `connexion-ecran.png` | premier-lancement.md | Écran de connexion du launcher | « Veuillez vous identifier afin de jouer. » et le bouton **Connexion** | Rien |
| `connexion-microsoft.png` | premier-lancement.md | Fenêtre de connexion Microsoft | Le champ de l'adresse e-mail, vide | Toute adresse e-mail ou nom de compte |
| `accueil-zones.png` | jouer.md | Accueil | L'accueil avec trois cadres : gauche (carrousel, état, Jouer), bas de la partie gauche (compte, Signaler un problème, roue dentée juste à sa droite), droite (actualités, réseaux, radio) | Pseudo et tête du joueur |
| `accueil-carrousel.png` | jouer.md | Accueil, partie haute gauche | Le carrousel avec un jeu au centre, son nom et l'état de son serveur | Rien |
| `accueil-telechargement.png` | jouer.md | Accueil après un clic sur Jouer | La barre de progression avec « Téléchargement … % » | Pseudo et tête du joueur |
| `jeu-multijoueur.png` | jouer.md | Minecraft, menu **Multijoueur**, lancé depuis le launcher | Le serveur du jeu dans la liste, sélectionné, et le bouton **Rejoindre le serveur** | Rien en principe (vérifier qu'aucun serveur personnel n'apparaît) |
| `accueil-bandeau-plantage.png` | jouer.md | Accueil après un plantage du jeu | Le bandeau « Le jeu s'est fermé sur un plantage. » avec **Signaler le problème** et **×** | Pseudo et tête du joueur |
| `parametres-comptes.png` | parametres.md | Paramètres, onglet COMPTES | La liste des comptes, un compte sélectionné, **Ajouter un compte**, l'icône de suppression | Pseudo, tête et identifiant (UUID) de chaque compte |
| `parametres-java-ram.png` | parametres.md | Paramètres, onglet JAVA, haut | Le curseur de RAM à deux poignées et la mémoire de l'ordinateur | Rien |
| `parametres-java-mac.png` | parametres.md | Paramètres, onglet JAVA, bas, sur un Mac Apple Silicon | Le bloc « Java sur Mac Apple Silicon » avec **Apple Silicon (natif)** sélectionné | Chemin du dossier Java s'il apparaît (nom d'utilisateur macOS) |
| `parametres-resolution.png` | parametres.md | Paramètres, onglet RESOLUTION | Les deux cases (854 et 480) et **Par defaut** | Rien |
| `parametres-launcher.png` | parametres.md | Paramètres, onglet LAUNCHER | Les réglages : téléchargement, thème, comportement au démarrage | Rien |
| `maj-windows.png` | mises-a-jour.md | Fenêtre de démarrage sous Windows pendant une mise à jour | « Mise à jour disponible ! » et la barre de progression | Rien |
| `maj-macos-bouton.png` | mises-a-jour.md | Fenêtre de démarrage sous macOS avec une mise à jour | « Mise à jour disponible ! » et le bouton **Télécharger** | Rien |
| `rapport-verifier.png` | signaler-un-probleme.md | Fenêtre « Signaler un problème », étape de vérification | Le jeu concerné, la description, la liste des fichiers cochés, la ligne « Retiré avant l'envoi », la case de consentement et **Envoyer** | Le contenu d'un aperçu ouvert (garder les aperçus fermés) |
| `rapport-code.png` | signaler-un-probleme.md | Fenêtre « Rapport envoyé, merci ! » | Un code `ITO-` et les boutons **Copier le code**, **Ouvrir le Discord**, **Fermer** | Le vrai code : utiliser un code d'essai, ou le remplacer par `ITO-XXXXXX` |
| `accord-envoi-automatique.png` | jouer.md | Fenêtre « Envoyer les journaux automatiquement ? » | Le texte d'explication et les trois boutons **Toujours**, **Après un plantage**, **Jamais**, aucun sélectionné | Rien |
| `parametres-envoi-automatique.png` | parametres.md | Paramètres, onglet LAUNCHER, bloc « Envoi automatique des journaux » | Les trois boutons, la ligne « Choix actuel », la liste des derniers rapports avec **Copier** | Les vrais codes : utiliser des codes d'essai, ou les remplacer par `ITO-XXXXXX` |

## Remarques

- Pour `accueil-bandeau-plantage.png`, il faut que le jeu plante **pendant la partie** : le bandeau n'apparaît que si un rapport de plantage est créé après le clic sur **Jouer**. Un rapport déjà présent ne suffit pas, et il est de toute façon supprimé au lancement. Par exemple, maintenir **F3 + C** une dizaine de secondes en jeu provoque un plantage volontaire. Faire la capture sur une installation d'essai.
  <!-- à vérifier : la combinaison F3 + C (plantage de débogage de Minecraft) n'a pas été testée avec ce launcher. -->
- Pour `maj-windows.png` et `maj-macos-bouton.png`, il faut une version installée plus ancienne que la dernière release publiée.
- Pour `rapport-code.png`, le point `/rapport/` du serveur doit être déposé. Supprimer ensuite le rapport d'essai côté serveur.

# Les mises à jour du launcher

[Retour au sommaire](./index.md)

Cette page parle des nouvelles versions **du launcher lui-même**. Les mods et les jeux, eux, se mettent à jour à chaque clic sur **Jouer** (voir [Les fichiers du jeu](./fichiers-du-jeu.md)).

À chaque ouverture, le launcher affiche **« Recherche de mise à jour... »**. S'il trouve une nouvelle version, il affiche **« Mise à jour disponible ! »**. La suite dépend de votre système.

## Sous Windows : automatique

1. Une barre de progression s'affiche dans la petite fenêtre de démarrage : la nouvelle version se télécharge.
2. À la fin, le launcher se ferme et installe la nouvelle version tout seul.
3. Rouvrez le launcher si besoin.

<!-- à vérifier : le launcher se rouvre-t-il seul après l'installation (electron-updater quitAndInstall avec un installateur NSIS « oneClick » et runAfterFinish) ? Une alerte SmartScreen peut-elle réapparaître ? -->

![Capture : fenêtre de démarrage sous Windows, mise à jour en cours avec la barre de progression](images/maj-windows.png)

## Sous macOS et Linux : un bouton Télécharger

1. Sous **« Mise à jour disponible ! »**, cliquez sur le bouton **Télécharger**.
2. Votre navigateur télécharge la nouvelle version. Le launcher affiche **« Téléchargement en cours... »**, puis se ferme après quelques secondes (**« Arrêt dans 5s »**).
   Si une page GitHub s'ouvre à la place, cliquez sur le fichier de votre système : `Itoria-Launcher-mac-universal.dmg` (Mac) ou `Itoria-Launcher-linux-x86_64.AppImage` (Linux), comme dans [Installer le launcher](./installation.md).
3. Installez la nouvelle version :
   - **macOS** : ouvrez le fichier `.dmg` téléchargé et faites glisser **Itoria Launcher** dans **Applications**. Si le Mac demande quoi faire de l'ancienne version, choisissez de la **remplacer**. Comme pour la première installation, macOS peut demander de passer par **Réglages Système > Confidentialité et sécurité > Ouvrir quand même** (voir [Installer sous macOS](./installation-macos.md#premiere-ouverture)).
   - **Linux** : remplacez l'ancien fichier `.AppImage` par le nouveau, puis rendez-le exécutable (voir [Installer sous Linux](./installation-linux.md#rendre-executable)).
4. Ouvrez le launcher.

![Capture : fenêtre de démarrage sous macOS avec « Mise à jour disponible ! » et le bouton Télécharger](images/maj-macos-bouton.png)

Tant que la nouvelle version n'est pas installée, le launcher s'arrête sur cet écran : il faut faire la mise à jour pour jouer.

<!-- à vérifier : texte exact proposé par le Finder quand Itoria Launcher existe déjà dans Applications (« Remplacer »). -->

## Vos comptes et vos jeux sont gardés

Une mise à jour du launcher ne touche pas à vos comptes, à vos réglages ni à vos jeux : ils sont rangés dans des dossiers à part (voir [Où sont vos données](./desinstaller.md#emplacement-donnees)).

## Si la recherche de mise à jour échoue

Le message **« erreur lors de la recherche de mise à jour : »** suivi d'un détail s'affiche, puis le launcher se ferme. Voir [Dépannage : au démarrage](./depannage.md#au-demarrage).

# Installer le launcher sous Windows

[Retour au sommaire](./index.md) · [Installer le launcher](./installation.md)

## 1. Télécharger

1. Cliquez sur le lien de votre version de Windows :
   - la plupart des PC : [Itoria-Launcher-win-x64.exe](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-win-x64.exe) ;
   - PC à processeur ARM : [Itoria-Launcher-win-arm64.exe](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-win-arm64.exe).
2. Attendez la fin du téléchargement.
3. Votre navigateur peut prévenir que ce fichier n'est pas souvent téléchargé, et le bloquer. Si c'est le cas :
   - dans **Edge** : ouvrez la liste des téléchargements (flèche en haut à droite), placez la souris sur le fichier, cliquez sur **…**, puis sur **Conserver**. Si une autre fenêtre s'ouvre, cliquez sur **Afficher plus**, puis sur **Conserver quand même** ;
   - dans **Chrome** : dans la liste des téléchargements (en haut à droite), cliquez sur le bouton qui permet de conserver ou de télécharger le fichier quand même.

<!-- à vérifier : texte exact de l'alerte de téléchargement et des boutons dans Edge (« n'est pas fréquemment téléchargé », « Conserver », « Afficher plus », « Conserver quand même ») et dans Chrome, selon les versions. -->

![Capture : alerte du navigateur au téléchargement, sous Windows](images/windows-alerte-navigateur.png)

## 2. Lancer l'installation

Ouvrez le fichier téléchargé, au choix :

- le plus simple : dans la liste des téléchargements de votre navigateur (en haut à droite), cliquez sur le fichier ;
- ou ouvrez l'**Explorateur de fichiers** (l'icône de dossier jaune dans la barre des tâches), cliquez sur **Téléchargements** dans la colonne de gauche, puis double-cliquez sur `Itoria-Launcher-win-x64.exe` (ou `win-arm64`).

## 3. Passer l'alerte de Windows

Le launcher n'est pas signé : Windows affiche un écran bleu **« Windows a protégé votre ordinateur »**.

1. Cliquez sur **Informations complémentaires**.
2. Cliquez sur **Exécuter quand même**.

![Capture : écran « Windows a protégé votre ordinateur » avec le lien Informations complémentaires](images/windows-smartscreen-1.png)

![Capture : le même écran avec le bouton Exécuter quand même](images/windows-smartscreen-2.png)

<!-- à vérifier : l'alerte peut changer selon la version de Windows (10 ou 11) et selon l'antivirus installé. -->

## 4. Fin de l'installation

L'installation se fait **en un clic**, sans question :

- le launcher s'installe tout seul ;
- un raccourci **Itoria Launcher** est créé sur le bureau ;
- le launcher s'ouvre à la fin de l'installation.

<!-- à vérifier : dossier d'installation exact (installation pour l'utilisateur courant, a priori dans %LOCALAPPDATA%\Programs\…) et absence de demande d'autorisation administrateur. -->

## 5. Et ensuite ?

Passez au [premier lancement et à la connexion](./premier-lancement.md).

Les prochaines versions du launcher s'installeront **toutes seules** sous Windows (voir [Les mises à jour du launcher](./mises-a-jour.md)).

## En cas de problème

- Votre antivirus bloque ou supprime le fichier : voir [Dépannage : l'antivirus bloque le launcher](./depannage.md#antivirus-windows).
- Rien ne se passe au double-clic : voir [Dépannage : le launcher ne s'ouvre pas](./depannage.md#ne-s-ouvre-pas).

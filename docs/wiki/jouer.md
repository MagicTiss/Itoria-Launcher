# Jouer

[Retour au sommaire](./index.md)

## 1. L'écran d'accueil

![Capture : écran d'accueil, zones de gauche, du bas et de droite encadrées](images/accueil-zones.png)

**À gauche :**

- en haut, le **carrousel** des jeux (on dit aussi « instances ») : une icône par jeu ;
- le **nom du jeu** choisi ;
- l'**état du serveur** : son nom, **En ligne** avec le temps de réponse (par exemple `En ligne - 35 ms`) ou **Fermé**, et le nombre de joueurs **en jeu** ;
- le bouton **Jouer**.

**En bas de la partie gauche :**

- votre tête de joueur, votre pseudo et le type de compte (après votre toute première connexion, le pseudo s'affiche au démarrage suivant du launcher) ;
- le bouton **Signaler un problème** (voir [Signaler un problème](./signaler-un-probleme.md)) ;
- la **roue dentée**, juste à droite de ce bouton, qui ouvre les [paramètres](./parametres.md).

**À droite :**

- les **Actualités** du serveur ;
- les liens vers le Discord, YouTube, TikTok, Twitch et le site web (ils s'ouvrent dans votre navigateur) ;
- la radio **Morioh Radio** : le bouton ▶ lance la radio, le curseur règle le volume.

## 2. Choisir un jeu

Cliquez sur l'icône d'un jeu dans le carrousel. Il passe au centre, et son nom et l'état de son serveur s'affichent.

Le launcher retient votre choix pour la prochaine fois.

![Capture : carrousel des jeux, un jeu sélectionné au centre](images/accueil-carrousel.png)

Jeux proposés aujourd'hui. Le **chargeur de mods** (Forge, Fabric ou NeoForge) est le programme qui permet à Minecraft de charger les mods :

| Jeu | Version de Minecraft | Chargeur de mods |
| --- | --- | --- |
| Itoria | 1.20.1 | Forge |
| Survie Cobblemon | 1.21.1 | Fabric |
| Itoria Loop | 1.21.1 | NeoForge |

<!-- à vérifier avant publication : liste lue sur https://launcher.magictiss.com/instances le 2026-12-02. Elle change quand l'équipe ajoute ou retire un jeu. -->

Certains jeux peuvent être réservés à une liste de joueurs. Si votre pseudo n'en fait pas partie, ce jeu n'apparaît pas dans votre carrousel. Pour demander l'accès à un jeu réservé, écrivez à l'équipe sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9) en donnant votre pseudo Minecraft.

## 3. Lancer le jeu

1. Choisissez un jeu.
2. Cliquez sur **Jouer**.
3. Le bouton disparaît et une barre de progression s'affiche avec ces étapes :
   - **Préparation des fichiers…**
   - **Vérification** suivi d'un pourcentage : le launcher contrôle les fichiers déjà présents ;
   - **Téléchargement** suivi d'un pourcentage : il télécharge ce qui manque ou a changé ;
   - **Patch en cours...** : il prépare le chargeur de mods (selon le jeu, cette étape peut ne pas apparaître) ;
   - **Demarrage en cours...** : Minecraft s'ouvre.
4. Attendez que la fenêtre de Minecraft s'ouvre.
5. Rejoignez le serveur (voir [Rejoindre le serveur](#rejoindre-le-serveur) ci-dessous).

![Capture : accueil pendant le téléchargement, barre de progression](images/accueil-telechargement.png)

Attendez la fin de la préparation : vous ne pouvez pas changer de jeu pendant ce temps.

<a id="rejoindre-le-serveur"></a>
### Rejoindre le serveur

Le launcher ouvre Minecraft sur son menu principal : il ne vous connecte pas tout seul au serveur.

1. Dans le menu de Minecraft, cliquez sur **Multijoueur**.
2. Le serveur du jeu est déjà dans la liste : cliquez dessus.
3. Cliquez sur **Rejoindre le serveur**.

![Capture : menu Multijoueur de Minecraft, le serveur du jeu dans la liste](images/jeu-multijoueur.png)

La liste des serveurs est fournie par l'équipe : elle est remise comme prévu à chaque lancement. Un serveur que vous y ajoutez vous-même disparaît au lancement suivant (voir [Les fichiers du jeu](./fichiers-du-jeu.md#ce-qui-est-garde)).

<!-- à vérifier : libellés exacts en français (« Multijoueur », « Rejoindre le serveur »), écran d'avertissement des serveurs tiers à la première connexion, nom du serveur affiché dans la liste de chaque jeu, et menu principal personnalisé sur Survie Cobblemon (dossier config/fancymenu servi par l'équipe). Faits vérifiés : servers.dat est servi par les trois jeux et n'est dans le champ « ignored » d'aucun (/instances, 2026-12-02) ; optionsLancement (home.js) ne passe aucune option de connexion directe au serveur. -->

### La première fois, c'est long

Au premier lancement d'un jeu, le launcher télécharge **Minecraft**, **Java**, le **chargeur de mods** et **tous les mods**. Selon votre connexion, cela peut prendre **plusieurs minutes**. Les lancements suivants sont beaucoup plus rapides : seuls les fichiers modifiés sont téléchargés.

Ne fermez pas le launcher pendant le téléchargement. Si cela arrive quand même, relancez simplement le jeu : le launcher répare les fichiers incomplets au lancement suivant.

### Ce que fait le launcher à chaque lancement

À chaque clic sur **Jouer**, le launcher remet le jeu **dans l'état prévu par l'équipe** : mêmes mods, mêmes réglages de mods que le serveur. Certains dossiers, comme vos mondes et vos captures d'écran, sont toujours gardés.

C'est important si vous ajoutez vos propres mods ou packs : lisez [Les fichiers du jeu](./fichiers-du-jeu.md).

## 4. Pendant la partie

Par défaut, la fenêtre du launcher **se cache** quand Minecraft démarre, puis **revient** quand vous quittez le jeu. Exception : si la radio est en marche, le launcher reste affiché pour que vous puissiez l'écouter.

Vous pouvez changer ce comportement dans [Paramètres > LAUNCHER](./parametres.md#onglet-launcher).

## 5. Après la partie

Quand vous quittez Minecraft, le bouton **Jouer** revient.

<a id="question-envoi-automatique"></a>
### La question « Envoyer les journaux automatiquement ? »

La première fois que vous quittez le jeu, le launcher vous demande s'il peut envoyer tout seul les journaux du jeu à l'équipe d'Itoria, pour l'aider à corriger les bugs. La fenêtre explique ce qui serait envoyé et ce qui est retiré avant l'envoi (pseudo, identifiants, chat, adresses IP…). Vous choisissez une seule fois :

- **Toujours** : après chaque partie ;
- **Après un plantage** : seulement si le jeu plante ;
- **Jamais** : rien n'est envoyé tout seul.

Aucun choix n'est fait à votre place. Si vous fermez la fenêtre sans choisir (croix **×** ou touche **Échap**), rien n'est envoyé et la question revient après la partie suivante.

Vous pouvez changer d'avis à tout moment dans [Paramètres > LAUNCHER](./parametres.md#envoi-automatique). Si vous avez moins de 15 ans, montrez cette fenêtre à un parent avant de choisir.

![Capture : fenêtre « Envoyer les journaux automatiquement ? »](images/accord-envoi-automatique.png)

### Après un plantage

Si le jeu s'est fermé à cause d'un plantage, un bandeau s'affiche en bas de l'accueil :

- **« Le jeu s'est fermé sur un plantage. »** avec le bouton **Signaler le problème** : cliquez dessus pour envoyer les journaux à l'équipe (voir [Signaler un problème](./signaler-un-probleme.md)). Faites-le **avant** de relancer le jeu : au lancement suivant, le rapport de plantage est supprimé ;
- **« … Rapport envoyé automatiquement : ITO-XXXXXX »** avec le bouton **Copier le code** : vous avez choisi l'envoi automatique et le rapport est déjà parti. Copiez le code et donnez-le sur le Discord d'Itoria, avec une phrase qui explique le problème.

La croix **×** masque le bandeau.

![Capture : bandeau « Le jeu s'est fermé sur un plantage. »](images/accueil-bandeau-plantage.png)

## Un message d'erreur s'affiche ?

Voir [Dépannage : au lancement du jeu](./depannage.md#au-lancement).

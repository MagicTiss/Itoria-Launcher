# Dépannage et questions fréquentes

[Retour au sommaire](./index.md)

Cherchez le message que vous voyez sur cette page. Si votre problème n'y est pas, utilisez [Signaler un problème](./signaler-un-probleme.md) ou demandez de l'aide sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9).

## Sommaire

- [Au démarrage](#au-demarrage)
- [Le launcher ne s'ouvre pas](#ne-s-ouvre-pas)
- [Connexion et comptes](#connexion-comptes)
- [Sur l'accueil](#accueil)
- [Au lancement du jeu](#au-lancement)
- [Pendant la partie](#pendant-la-partie)
- [Mes fichiers](#mes-fichiers)

<a id="au-demarrage"></a>
## Au démarrage

Ces messages s'affichent dans la petite fenêtre de démarrage, suivis de **« Arrêt dans 5s »** : le launcher se ferme tout seul.

### « erreur lors de la recherche de mise à jour : … »

Le launcher n'a pas pu vérifier s'il existe une nouvelle version. Les versions du launcher sont publiées sur GitHub.

1. Vérifiez que votre connexion Internet marche.
2. Rouvrez le launcher.
3. Sur un réseau d'école, d'entreprise ou avec un contrôle parental, le site `github.com` est peut-être bloqué : essayez depuis un autre réseau.

### « Aucune connexion internet détectée, veuillez réessayer ultérieurement. »

Le launcher n'a pas pu joindre le serveur du launcher (`launcher.magictiss.com`).

1. Vérifiez votre connexion Internet.
2. Réessayez dans quelques minutes.
3. Si le problème dure, regardez sur le Discord si l'équipe a annoncé une panne.

### « Le launcher est en maintenance. Merci de bien vouloir essayer ultérieurement. »

L'équipe a mis le launcher en maintenance. Réessayez plus tard. Le texte de ce message est choisi par l'équipe et peut changer.

### Une fenêtre avec « server not accessible »

Le serveur du launcher a cessé de répondre juste après le démarrage. Cliquez sur **OK** : le launcher se ferme. Réessayez dans quelques minutes.

### Le launcher reste sur « Mise à jour disponible ! »

Sous macOS et Linux, cliquez sur **Télécharger** et installez la nouvelle version (voir [Les mises à jour du launcher](./mises-a-jour.md)).

<a id="ne-s-ouvre-pas"></a>
## Le launcher ne s'ouvre pas

### Il est peut-être déjà ouvert

Le launcher ne peut être ouvert **qu'une fois**. Si vous cliquez de nouveau sur son icône alors qu'il tourne déjà, rien ne se passe.

C'est souvent le cas pendant une partie : avec le réglage **Fermer le launcher après le démarrage du jeu**, la fenêtre est **cachée**, pas fermée. Elle revient quand vous quittez Minecraft.

Si le jeu n'est pas lancé et que rien ne s'affiche, forcez la fermeture du launcher, puis rouvrez-le :

- **Windows** : appuyez en même temps sur **Ctrl + Maj + Échap**. Le Gestionnaire des tâches s'ouvre. Cliquez sur **Itoria Launcher**, puis sur **Fin de tâche**.
- **macOS** : appuyez en même temps sur **Cmd + Option + Échap**. Une fenêtre s'ouvre. Cliquez sur **Itoria Launcher**, puis sur **Forcer à quitter**.
- **Linux** : fermez « Itoria Launcher » dans le moniteur système de votre distribution. Si vous ne le trouvez pas, fermez votre session puis rouvrez-la.

<!-- à vérifier : libellés exacts selon la version de Windows (« Fin de tâche ») et de macOS (« Forcer à quitter »). -->

<a id="antivirus-windows"></a>
### Windows : l'antivirus bloque le launcher

Comme le launcher n'est pas signé, certains antivirus peuvent le bloquer ou le mettre en quarantaine.

- Vérifiez que vous l'avez bien téléchargé depuis les liens de la page [Installer le launcher](./installation.md).
- Demandez à un adulte de l'autoriser dans l'antivirus. Ne désactivez jamais complètement votre antivirus.

<!-- à vérifier : réaction réelle de Windows Defender et des antivirus courants avec l'installateur 2.1.0. -->

### macOS : « l'application est endommagée »

Voir [Installer sous macOS : si macOS dit que l'application est endommagée](./installation-macos.md#app-endommagee).

<a id="appimage-linux"></a>
### Linux : l'AppImage ne démarre pas

1. Vérifiez que le fichier est exécutable (voir [Installer sous Linux](./installation-linux.md#rendre-executable)).
2. Lancez-le depuis un terminal pour lire le message d'erreur :

   ```
   ./Itoria-Launcher-linux-x86_64.AppImage
   ```

3. Si le message parle de **FUSE** ou de `libfuse.so.2`, installez la bibliothèque FUSE 2 de votre distribution (par exemple le paquet `libfuse2` sur Ubuntu).
4. Si le message parle du **sandbox** (`SUID sandbox helper`), lancez le launcher avec l'option `--no-sandbox` :

   ```
   ./Itoria-Launcher-linux-x86_64.AppImage --no-sandbox
   ```

<!-- à vérifier : ces deux erreurs sont fréquentes avec les AppImage Electron (Ubuntu 22.04 et suivantes, paquet libfuse2t64 sur Ubuntu 24.04), mais n'ont pas été reproduites avec ce launcher. -->

<a id="connexion-comptes"></a>
## Connexion et comptes

### J'ai fermé la fenêtre de Microsoft par erreur

Rien n'est enregistré. Cliquez de nouveau sur **Connexion**.

### « Connexion impossible » après la fenêtre de Microsoft

Le compte n'est pas enregistré. Le message explique la cause (compte sans Minecraft Java Edition, compte Xbox à configurer, pas de connexion à Internet) : voir [Premier lancement : si la connexion est refusée](./premier-lancement.md#connexion-refusee). Si le problème continue, demandez de l'aide sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9).

### Le launcher me redemande de me connecter

Au démarrage, le launcher renouvelle votre connexion. Si Microsoft ne répond pas et que votre connexion a expiré, le launcher affiche **Reconnexion nécessaire** et vous demande de vous reconnecter : sans cela, le serveur refuserait la partie. Si la connexion a été révoquée (mot de passe changé, connexion trop ancienne), le launcher oublie aussi ce compte. S'il vous reste un autre compte, il passe dessus ; sinon, il affiche l'écran de connexion : vérifiez Internet, puis reconnectez-vous.

<a id="bloque-refresh"></a>
### Le launcher reste bloqué sur « Refresh account … »

Le renouvellement de la connexion attend une réponse de Microsoft. Si la fenêtre reste affichée plus d'une minute :

1. Fermez le launcher : touches **Ctrl + W**, ou le bouton de fermeture de la fenêtre.
2. Vérifiez votre connexion à Internet, puis rouvrez-le.
3. Si l'écran de connexion s'affiche, cliquez sur **Connexion** et reconnectez-vous.

<!-- corrigé le 2026-12-02 : launcher.js ne plante plus quand le seul compte est oublié (liste vide testée avant accounts[0]). Microsoft injoignable avec un jeton périmé : compte retiré et reconnexion demandée (decisionRenouvellement, utils/connexion.js, demande de l'utilisateur du 2026-12-02) ; jeton encore valable : compte gardé. Vérifié en coupant login.live.com. Reste possible : une attente sans fin si Microsoft accepte la connexion sans répondre (la lib n'a pas de délai). -->

### En jeu : « Session non valide (essayer de redémarrer le jeu et le Launcher) »

Comme l'a indiqué l'équipe dans les actualités du launcher :

1. Quittez le jeu.
2. Ouvrez **Paramètres > COMPTES**.
3. Supprimez votre compte, puis cliquez sur **Ajouter un compte** et reconnectez-vous.

### Le jeu se lance avec le mauvais compte

Dans **Paramètres > COMPTES**, cliquez sur le bon compte avant de cliquer sur **Jouer**.

<a id="accueil"></a>
## Sur l'accueil

### « Serveur injoignable » à la place du nom du serveur

Le launcher n'a pas pu charger la liste des jeux. L'accueil reste utilisable. Au clic sur **Jouer**, le launcher réessaie de charger la liste.

### « Fermé - 0 ms » en rouge

Le serveur de ce jeu ne répond pas : il est peut-être éteint ou en redémarrage. Vous pouvez quand même préparer et ouvrir le jeu, mais vous ne pourrez pas rejoindre le serveur tant qu'il est fermé.

### Actualités : « Impossible de contacter le serveur des news. »

Les actualités n'ont pas pu être chargées. Cela n'empêche pas de jouer.

### Radio : « Radio indisponible »

La radio Morioh ne répond pas. Cela n'empêche pas de jouer.

### Un jeu dont on m'a parlé n'apparaît pas

Certains jeux peuvent être réservés à une liste de joueurs : ils n'apparaissent que pour les comptes de cette liste.

1. Vérifiez dans **Paramètres > COMPTES** que le bon compte est choisi.
2. Pour demander l'accès, écrivez à l'équipe sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9) en donnant votre pseudo Minecraft.

<a id="au-lancement"></a>
## Au lancement du jeu

Ces messages s'affichent dans une fenêtre, en rouge, après un clic sur **Jouer**. Le bouton **Jouer** revient ensuite, sauf pour **Erreur de téléchargement**, où le lancement continue.

### Lancement annulé

| Message | Que faire |
| --- | --- |
| Serveur injoignable. Aucun fichier n'a été modifié. | Vérifiez Internet, réessayez plus tard. |
| Aucune instance disponible pour ce compte. Aucun fichier n'a été modifié. | Aucun jeu n'est ouvert à votre compte. Vérifiez le compte choisi dans **Paramètres > COMPTES**. Pour demander l'accès, écrivez à l'équipe sur le Discord en donnant votre pseudo Minecraft. |
| Aucun compte choisi. Connectez-vous dans Paramètres > Comptes. | Ouvrez **Paramètres > COMPTES** et ajoutez ou choisissez un compte. |
| Reconnexion nécessaire : Microsoft ne répond pas et votre connexion a expiré. | Sans reconnexion, le serveur refuserait la partie. Vérifiez Internet, puis dans **Paramètres > COMPTES**, cliquez sur **Ajouter un compte** et reconnectez-vous avec le même compte. |
| Reconnexion nécessaire : votre connexion Microsoft a expiré. | Dans **Paramètres > COMPTES**, cliquez sur **Ajouter un compte** et reconnectez-vous avec le même compte : il est mis à jour, pas ajouté en double. |
| Erreur pendant la préparation du lancement. Aucun fichier n'a été modifié. | Réessayez. Si cela recommence à chaque fois, demandez de l'aide sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9) : vos réglages du launcher sont peut-être abîmés. |
| Erreur pendant la préparation des fichiers. Aucun fichier n'a été modifié. | Réessayez. Si cela recommence, [signalez le problème](./signaler-un-probleme.md). |
| Le serveur de fichiers est injoignable, liste de fichiers vide, chemin invalide, sauvegarde impossible, dossier illisible | Voir [Les fichiers du jeu : les protections](./fichiers-du-jeu.md#protections). |

### Erreur de téléchargement : « Un fichier n'a pas pu être téléchargé (…). Le lancement continue. »

Un seul fichier a échoué. Cliquez sur **OK** et attendez : le launcher continue. Si le jeu ne marche pas ensuite, relancez-le : le fichier manquant sera de nouveau téléchargé.

### Erreur : « Lancement interrompu : le serveur ou Internet est injoignable. »

La connexion a été coupée pendant la préparation. Vérifiez Internet, puis cliquez de nouveau sur **Jouer**. Les fichiers incomplets sont réparés au lancement suivant.

### Erreur : un autre message, ou « Erreur pendant le lancement. »

Notez le message, puis [signalez le problème](./signaler-un-probleme.md) ou demandez de l'aide sur le Discord.

<a id="pendant-la-partie"></a>
## Pendant la partie

### Le jeu plante ou se ferme tout seul

Quand le launcher détecte un plantage, il affiche un bandeau en bas de l'accueil. Ce bandeau dépend de votre choix pour l'[envoi automatique des journaux](./parametres.md#envoi-automatique) :

| Ce que dit le bandeau | Ce que cela veut dire | Que faire |
| --- | --- | --- |
| **« Le jeu s'est fermé sur un plantage. »** avec le bouton **Signaler le problème** | Rien n'a été envoyé. | Cliquez sur **Signaler le problème** (voir [Signaler un problème](./signaler-un-probleme.md)). Faites-le **avant** de relancer le jeu : au lancement suivant, le rapport de plantage est supprimé. |
| **« … Envoi automatique du rapport… »** | Le launcher prépare et envoie le rapport. | Attendez quelques secondes. |
| **« … Rapport envoyé automatiquement : ITO-XXXXXX »** avec le bouton **Copier le code** | Le rapport est déjà chez l'équipe. | Cliquez sur **Copier le code**, puis collez-le sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9) avec une phrase qui explique le problème. |

La croix **×** masque le bandeau.

### J'avais choisi l'envoi automatique, mais le bandeau me propose « Signaler le problème »

L'envoi automatique n'a pas pu se faire. C'est sans gravité : cliquez sur **Signaler le problème** pour envoyer le rapport vous-même. Les causes possibles :

- pas de connexion à Internet, ou le serveur de rapports ne répond pas ;
- le serveur a refusé le rapport (trop d'envois, par exemple) : le launcher attend alors l'heure suivante avant de réessayer un envoi automatique. Le bouton **Signaler un problème**, lui, marche toujours ;
- le launcher n'a pas pu retirer toutes vos informations personnelles : par sécurité, il n'a rien envoyé ;
- votre choix est **Jamais**, ou vous n'avez pas encore choisi.

<a id="retrouver-un-code"></a>
### Je n'ai pas noté mon code ITO-

- **Rapport envoyé automatiquement** : ouvrez **Paramètres > LAUNCHER**. Le bloc **Envoi automatique des journaux** garde vos 10 derniers codes, avec un bouton **Copier** (voir [Les paramètres](./parametres.md#codes-automatiques)). C'est aussi là que se trouvent les codes des parties sans plantage envoyées avec le choix **Toujours** : pour elles, aucun bandeau ne s'affiche.
- **Rapport envoyé avec le bouton Signaler un problème** : le dernier code est rappelé en haut de la fenêtre quand vous la rouvrez, tant que le launcher n'a pas été fermé. Sinon, renvoyez un rapport ou décrivez le problème sur Discord.

### Je ne veux plus que le launcher envoie les journaux tout seul

Ouvrez **Paramètres > LAUNCHER** et choisissez **Jamais** dans le bloc **Envoi automatique des journaux**. Pour faire supprimer un rapport déjà envoyé, donnez son code à un administrateur sur Discord.

### Le jeu est lent ou saccade

- Vérifiez la RAM donnée au jeu dans [Paramètres > JAVA](./parametres.md#ram).
- Fermez les autres applications pendant la partie.
- Sur un Mac Apple Silicon, vérifiez que **Apple Silicon (natif)** est choisi dans [Paramètres > JAVA](./parametres.md#java-mac) : c'est plus rapide.

### Sur Mac Apple Silicon, un mod ne marche pas

Essayez le choix **Intel (Rosetta)** dans [Paramètres > JAVA](./parametres.md#java-mac), puis relancez le jeu. Prévenez l'équipe si cela règle le problème.

<a id="mes-fichiers"></a>
## Mes fichiers

### Un mod, un pack de ressources ou un shader que j'ai ajouté a disparu

Le launcher remet le jeu dans l'état prévu par l'équipe à chaque lancement. Ce qui n'est pas dans un dossier gardé est supprimé. Voir [Les fichiers du jeu](./fichiers-du-jeu.md).

### Mes réglages (touches, graphismes) sont revenus à zéro

Selon le jeu, vos réglages de Minecraft ne sont pas toujours gardés. Voir [Les fichiers du jeu : ce qui est gardé](./fichiers-du-jeu.md#ce-qui-est-garde).

- **Sur Survie Cobblemon et Itoria Loop** : vos réglages de Minecraft ne sont pas conservés. Il faut les refaire après chaque lancement. Il n'en existe pas de copie.
- **Sur Itoria** : vos réglages de Minecraft sont gardés. Si l'équipe a remplacé un réglage de mod du dossier `config`, votre ancienne version est dans le dossier `sauvegardes` (voir [Les fichiers du jeu](./fichiers-du-jeu.md#sauvegardes)).

### Le serveur que j'ai ajouté a disparu de la liste Multijoueur

La liste des serveurs est fournie par l'équipe et remise comme prévu à chaque lancement. Le serveur du jeu reste toujours dans la liste. Voir [Les fichiers du jeu : la liste des serveurs](./fichiers-du-jeu.md#ce-qui-est-garde).

## Bon à savoir

- Le raccourci **Ctrl + W** ferme le launcher.
- Le launcher ne peut être ouvert qu'une fois à la fois.

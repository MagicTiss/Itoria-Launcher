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

### Mon pseudo n'apparaît pas après la connexion

C'est normal juste après la première connexion, ou après un changement de compte : le pseudo ne s'affiche qu'au démarrage suivant. Fermez le launcher, puis rouvrez-le.

Si le pseudo manque toujours après ce redémarrage, le compte Microsoft utilisé ne possède peut-être pas **Minecraft Java Edition**, ou c'est un compte enfant qui demande l'accord d'un parent. Vérifiez le compte, puis demandez de l'aide sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9).
<!-- à vérifier : comportement réel avec un compte sans Minecraft ou un compte enfant (voir le commentaire de premier-lancement.md). Un tel compte est enregistré sans message d'erreur, puis supprimé au démarrage suivant. -->

### Le launcher me redemande de me connecter

Au démarrage, le launcher renouvelle votre connexion. S'il n'y arrive pas (mot de passe changé, connexion trop ancienne, problème de réseau), il oublie le compte. S'il vous reste un autre compte, il passe dessus ; sinon, il peut rester bloqué : voir la question suivante.

<a id="bloque-refresh"></a>
### Le launcher reste bloqué sur « Refresh account … »

1. Fermez le launcher : touches **Ctrl + W**, ou le bouton de fermeture de la fenêtre.
2. Rouvrez-le. Il affiche l'écran de connexion.
3. Cliquez sur **Connexion** et reconnectez-vous.

<!-- défaut du code 2.1.0 (launcher.js) : quand le renouvellement échoue pour le seul compte enregistré, account_selected est remis à null, puis accounts[0].ID est lu sur une liste vide avant le test !accounts.length : l'écran de connexion ne s'affiche pas et la fenêtre « Refresh account… » reste ouverte. Un simple problème de réseau vers Microsoft (errorType 'network') suffit à faire oublier le compte. -->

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
| Erreur pendant la préparation du lancement. Aucun fichier n'a été modifié. | Réessayez. Si cela recommence à chaque fois, demandez de l'aide sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9) : vos réglages du launcher sont peut-être abîmés. |
| Erreur pendant la préparation des fichiers. Aucun fichier n'a été modifié. | Réessayez. Si cela recommence, [signalez le problème](./signaler-un-probleme.md). |
| Le serveur de fichiers est injoignable, liste de fichiers vide, chemin invalide, sauvegarde impossible, dossier illisible | Voir [Les fichiers du jeu : les protections](./fichiers-du-jeu.md#protections). |

<!-- à vérifier (déduit du code, non reproduit) : un compte dont la connexion renvoie une erreur (NO_MINECRAFT_ENTITLEMENTS, erreur xsts d'un compte enfant…) est enregistré tel quel (login.js ne teste pas .error). Au démarrage suivant, launcher.js le supprime sans remettre account_selected à null ; s'il était le seul compte, launcher.js exécute updateData('configClient', config) avec le module config au lieu de configClient. Les réglages deviennent {account_selected: null, ID: 1} et ne sont pas recréés (initConfigClient ne les crée que s'ils manquent) : chaque clic sur Jouer échoue alors dans optionsLancement (configClient.launcher_config indéfini) avec « Erreur pendant la préparation du lancement. ». Réessayer ou se reconnecter n'y change rien ; il faudrait supprimer le dossier du launcher. Défauts à corriger : launcher.js doit écrire configClient, login.js doit refuser une réponse qui contient error. -->

### Erreur de téléchargement : « Un fichier n'a pas pu être téléchargé (…). Le lancement continue. »

Un seul fichier a échoué. Cliquez sur **OK** et attendez : le launcher continue. Si le jeu ne marche pas ensuite, relancez-le : le fichier manquant sera de nouveau téléchargé.

### Erreur : « Lancement interrompu : le serveur ou Internet est injoignable. »

La connexion a été coupée pendant la préparation. Vérifiez Internet, puis cliquez de nouveau sur **Jouer**. Les fichiers incomplets sont réparés au lancement suivant.

### Erreur : un autre message, ou « Erreur pendant le lancement. »

Notez le message, puis [signalez le problème](./signaler-un-probleme.md) ou demandez de l'aide sur le Discord.

<a id="pendant-la-partie"></a>
## Pendant la partie

### Le jeu plante ou se ferme tout seul

Quand le launcher détecte un plantage, il affiche le bandeau **« Le jeu s'est fermé sur un plantage. »** sur l'accueil. Cliquez sur **Signaler le problème** (voir [Signaler un problème](./signaler-un-probleme.md)).

Faites-le **avant** de relancer le jeu : au lancement suivant, le rapport de plantage est supprimé.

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

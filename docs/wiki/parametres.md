# Les paramètres

[Retour au sommaire](./index.md)

Pour ouvrir les paramètres, cliquez sur la **roue dentée** de l'accueil. Elle se trouve juste à droite du bouton **Signaler un problème**, en bas de la partie gauche de l'accueil.

Les onglets sont à gauche : **COMPTES**, **JAVA**, **RESOLUTION**, **LAUNCHER** et **ACCUEIL**. Le bouton **ACCUEIL** vous ramène à l'écran d'accueil.

Il n'y a pas de bouton « Enregistrer » : chaque changement est enregistré tout de suite.

![Capture : paramètres, onglet COMPTES](images/parametres-comptes.png)

<a id="comptes"></a>
## Comptes

L'onglet **COMPTES** (titre **Comptes joueurs**) affiche les comptes enregistrés, avec la tête du joueur, son pseudo et son identifiant.

- **Choisir le compte qui joue** : cliquez sur le compte. Il est mis en valeur, son pseudo et sa tête s'affichent en bas de l'accueil, et c'est lui qui sera utilisé au prochain clic sur **Jouer**.
- **Ajouter un compte** : cliquez sur **Ajouter un compte**, puis connectez-vous (voir [Premier lancement : ajouter un deuxième compte](./premier-lancement.md#deuxieme-compte)).
- **Supprimer un compte** : cliquez sur l'icône de suppression à droite du compte. Si c'était le dernier compte, le launcher affiche l'écran de connexion.

Supprimer un compte du launcher ne supprime ni votre compte Microsoft, ni vos mondes.

## Java

L'onglet **JAVA** regroupe la mémoire du jeu et le Java utilisé.

![Capture : paramètres, onglet JAVA, réglage de la RAM](images/parametres-java-ram.png)

<a id="ram"></a>
### Paramètre de votre RAM

La RAM est la mémoire donnée au jeu. Le curseur a deux poignées :

- à gauche, la **RAM Minimale** : la mémoire donnée au jeu dès son démarrage ;
- à droite, la **RAM Maximale** : la mémoire que le jeu peut utiliser au plus.

Sous le curseur, le launcher indique la mémoire de votre ordinateur : **« Vous possédez un total de … Go RAM. »** et la mémoire disponible en ce moment.

Conseils affichés par le launcher :

- ne pas dépasser **50 %** de la mémoire totale de l'ordinateur pour la RAM maximale ;
- ne pas mettre plus de **4 Go** pour la RAM minimale.

Trop peu de RAM peut faire ralentir ou planter le jeu. Trop de RAM ralentit vos autres applications.

Au tout premier démarrage, le launcher choisit lui-même : 2 Go au minimum et les trois quarts de la mémoire de l'ordinateur au maximum. C'est plus que le conseil des 50 %.

**Que choisir ?** Si le jeu ou l'ordinateur rame, réglez la **RAM Maximale** à la moitié de la mémoire de votre ordinateur (le total indiqué sous le curseur) :

| Mémoire de l'ordinateur | RAM Maximale à choisir |
| --- | --- |
| 4 Go | 2 Go |
| 8 Go | 4 Go |
| 16 Go | 8 Go |

<!-- à vérifier avant publication : ces valeurs appliquent seulement la règle des 50 % affichée par le launcher (settings.html). La valeur par défaut (75 %, launcher.js) la dépasse. Faire valider par l'équipe une valeur conseillée pour chaque modpack (Survie Cobblemon compte environ 25 000 fichiers : 2 à 4 Go peut être juste). -->

### Emplacement de Java

Le launcher télécharge lui-même le bon Java pour chaque jeu. Le chemin de son dossier est affiché dans ce bloc. Le champ indique **« Utiliser la version de java livre avec le launcher »**.

- **Changer** : choisir votre propre programme Java. Le fichier doit s'appeler `java` ou `javaw` (`java.exe` ou `javaw.exe` sous Windows), sinon le message **« Le fichier choisi doit s'appeler java ou javaw »** s'affiche. Le chemin choisi apparaît ensuite dans le champ.
- **Par defaut** : revenir au Java du launcher.

**Ne changez ce réglage que si l'équipe vous le demande.** Le Java du launcher convient à tous les jeux du serveur.
<!-- corrigé le 2026-12-02 : le bouton « Changer » lit le chemin avec webUtils.getPathForFile (Electron 40), vérifié dans le launcher. À vérifier : sous macOS, la fenêtre de choix laisse-t-elle ouvrir le dossier d'un JDK (…/Contents/Home/bin/java) ? -->

<a id="java-mac"></a>
### Java sur Mac Apple Silicon

Ce bloc n'apparaît que sur les **Mac Apple Silicon** (M1, M2, M3…).

![Capture : paramètres, onglet JAVA, bloc « Java sur Mac Apple Silicon »](images/parametres-java-mac.png)

- **Apple Silicon (natif)** : choix par défaut. Le jeu utilise un Java fait pour votre Mac, plus rapide.
- **Intel (Rosetta)** : le jeu utilise un Java pour Mac Intel, qui passe par Rosetta (un outil d'Apple qui fait tourner sur un Mac récent les programmes faits pour les anciens Mac Intel). C'est plus lent, mais cela peut régler un problème causé par un mod.

À savoir :

- les versions de Minecraft antérieures à 1.19 utilisent toujours le Java Intel ;
- ce choix n'a pas d'effet si vous avez indiqué votre propre Java au-dessus ;
- après un changement, le launcher télécharge l'autre Java au prochain lancement : ce lancement est un peu plus long.

<!-- à vérifier : sur un Mac sans Rosetta, le choix « Intel (Rosetta) » déclenche-t-il la demande d'installation de Rosetta par macOS ? -->

## Resolution

L'onglet **RESOLUTION** règle la taille de la fenêtre de Minecraft à son ouverture : la largeur à gauche, la hauteur à droite.

- Par défaut, le jeu démarre en **854 X 480**.
- Le launcher conseille **1280 X 720**.
- **Par defaut** remet 854 X 480.

La valeur est enregistrée quand vous quittez la case.

![Capture : paramètres, onglet RESOLUTION](images/parametres-resolution.png)

<a id="onglet-launcher"></a>
## Launcher

L'onglet **LAUNCHER** contient trois réglages.

![Capture : paramètres, onglet LAUNCHER](images/parametres-launcher.png)

### Paramètre de téléchargement

Le nombre de fichiers que le launcher télécharge en même temps. La valeur par défaut est **5** (bouton **Par defaut**).

Gardez la valeur par défaut, sauf si l'équipe vous conseille de la changer à cause d'une connexion difficile.

### Thème clair et sombre

- **Clair** : couleurs claires.
- **Sombre** : couleurs sombres.
- **Automatique** : suit le thème de votre système (choix par défaut).

### Comportement du launcher au démarrage

Ce réglage dit ce que fait le launcher quand le jeu démarre :

| Choix | Ce qui se passe |
| --- | --- |
| **Fermer le launcher après le démarrage du jeu** (par défaut) | La fenêtre du launcher se cache quand Minecraft démarre et revient quand vous quittez le jeu. Si la radio est en marche, le launcher reste affiché. |
| **Garder le launcher ouvert** | Le launcher reste affiché pendant la partie. |
| **Fermer le jeu si le launcher est fermé** | Le launcher reste affiché. Si vous le fermez, Minecraft se ferme aussi. |

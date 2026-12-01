# Désinstaller le launcher et retrouver vos données

[Retour au sommaire](./index.md)

<a id="emplacement-donnees"></a>
## Où sont vos données

Le launcher range vos fichiers dans **deux dossiers**, à part du programme :

- le **dossier des jeux** : les jeux (mods, réglages, mondes, captures d'écran, journaux), Java et les sauvegardes du launcher ;
- le **dossier du launcher** : vos comptes et vos paramètres.

| Système | Dossier des jeux | Dossier du launcher |
| --- | --- | --- |
| Windows | `%APPDATA%\.Itoria` | `%APPDATA%\Itoria-Launcher` |
| macOS | `~/Library/Application Support/Itoria` | `~/Library/Application Support/Itoria-Launcher` |
| Linux | `~/.config/.Itoria` | `~/.config/Itoria-Launcher` |

<!-- à vérifier : le nom « Itoria » vient du réglage dataDirectory du serveur (/config, lu le 2026-12-02). Le nom « Itoria-Launcher » est déduit du package.json embarqué dans le build 2.1.0 (champ name, pas de productName) : confirmer sur une installation réelle de chaque système. -->

### Ouvrir ces dossiers

**Windows :**

1. Appuyez en même temps sur les touches **Windows + R**.
2. Tapez (ou copiez-collez depuis cette page) `%APPDATA%\.Itoria` pour le dossier des jeux, ou `%APPDATA%\Itoria-Launcher` pour le dossier du launcher.
3. Appuyez sur **Entrée**.

**macOS :**

1. Cliquez sur le bureau ou ouvrez le **Finder**.
2. Maintenez la touche **Option** enfoncée et ouvrez le menu **Aller**, en haut de l'écran.
3. Choisissez **Bibliothèque** (ce choix n'apparaît que si la touche Option est enfoncée).
4. Ouvrez le dossier **Application Support**, puis **Itoria** (dossier des jeux) ou **Itoria-Launcher** (dossier du launcher).

Autre façon : menu **Aller > Aller au dossier…**, puis copiez-collez depuis cette page `~/Library/Application Support/Itoria` ou `~/Library/Application Support/Itoria-Launcher`, et appuyez sur **Entrée**.

**Linux :**

1. Dans le gestionnaire de fichiers, ouvrez votre dossier personnel.
2. Les dossiers dont le nom commence par un point sont cachés : affichez-les avec **Ctrl + H**.
3. Ouvrez `.config`, puis `.Itoria` (dossier des jeux) ou `Itoria-Launcher` (dossier du launcher).

### Ce que contient le dossier des jeux

| Dossier | Contenu |
| --- | --- |
| `instances/<nom du jeu>` | un dossier par jeu : `mods`, `config`, `saves` (vos mondes solo), `screenshots` (vos captures), `logs` et `crash-reports` (journaux) |
| `runtime` | le Java téléchargé par le launcher |
| `itoria-sync/<nom du jeu>` | le journal du launcher et les sauvegardes de vos fichiers (voir [Les fichiers du jeu](./fichiers-du-jeu.md)) |
| `assets`, `libraries`, `versions`, `loader` | les fichiers de Minecraft et des chargeurs de mods |

Exemple sous Windows : vos mondes solo d'Itoria sont dans `%APPDATA%\.Itoria\instances\Itoria\saves`.

### Le dossier du launcher

Il contient vos comptes (dans le fichier `launcher-data.json`) et vos paramètres. **Ne partagez jamais ce dossier** : il permet de se connecter à votre compte Minecraft.

## Désinstaller

Avant de désinstaller, **copiez vos mondes solo** (les dossiers `saves` de chaque jeu) si vous voulez les garder.

### Windows

1. Ouvrez les **Paramètres** de Windows.
2. Allez dans **Applications**, puis **Applications installées**.
3. Cherchez **Itoria Launcher**, cliquez sur **…** puis sur **Désinstaller**.

<!-- à vérifier : chemin exact sous Windows 10 (« Applications et fonctionnalités ») et nom affiché dans la liste. -->

### macOS

1. Fermez le launcher.
2. Ouvrez le dossier **Applications**.
3. Faites glisser **Itoria Launcher** dans la **Corbeille**.

### Linux

1. Fermez le launcher.
2. Supprimez le fichier `Itoria-Launcher-linux-x86_64.AppImage`.

## Tout effacer

La désinstallation retire seulement le programme. Vos jeux, vos comptes et vos paramètres restent sur l'ordinateur : si vous réinstallez le launcher, vous les retrouvez.

Pour tout effacer, supprimez aussi les deux dossiers du tableau [Où sont vos données](#emplacement-donnees) (voir « Ouvrir ces dossiers »). Attention : vos mondes solo sont supprimés avec eux.

Le dossier des jeux peut être gros (plusieurs gigaoctets) : le supprimer libère beaucoup de place.

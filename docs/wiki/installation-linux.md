# Installer le launcher sous Linux

[Retour au sommaire](./index.md) · [Installer le launcher](./installation.md)

Sous Linux, le launcher est un fichier **AppImage** : un seul fichier, sans installation.

## 1. Télécharger

1. Cliquez sur [Itoria-Launcher-linux-x86_64.AppImage](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-linux-x86_64.AppImage).
2. Rangez le fichier dans un dossier où vous le retrouverez (par exemple un dossier `Applications` dans votre dossier personnel).

Seuls les ordinateurs 64 bits (x86_64) sont pris en charge.

<a id="rendre-executable"></a>
## 2. Rendre le fichier exécutable

**Avec le gestionnaire de fichiers :**

1. Faites un clic droit sur le fichier, puis **Propriétés**.
2. Dans l'onglet **Permissions**, cochez **Autoriser l'exécution du fichier comme un programme**.

<!-- à vérifier : nom exact de l'onglet et de la case selon le bureau (GNOME, KDE, Xfce…). -->

**Ou avec un terminal**, dans le dossier du fichier :

```
chmod +x Itoria-Launcher-linux-x86_64.AppImage
```

![Capture : propriétés du fichier AppImage, case d'exécution cochée](images/linux-appimage-executable.png)

## 3. Lancer le launcher

Double-cliquez sur le fichier, ou tapez dans un terminal :

```
./Itoria-Launcher-linux-x86_64.AppImage
```

Si rien ne se passe, voir [Dépannage : l'AppImage ne démarre pas](./depannage.md#appimage-linux).

## 4. Et ensuite ?

Passez au [premier lancement et à la connexion](./premier-lancement.md).

Sous Linux, le launcher ne se met pas à jour tout seul : il vous propose de télécharger la nouvelle version (voir [Les mises à jour du launcher](./mises-a-jour.md)).

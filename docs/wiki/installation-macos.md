# Installer le launcher sous macOS

[Retour au sommaire](./index.md) · [Installer le launcher](./installation.md)

Le même fichier marche sur les Mac **Intel** et sur les Mac **Apple Silicon** (M1, M2, M3…).

## 1. Télécharger

1. Cliquez sur [Itoria-Launcher-mac-universal.dmg](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-mac-universal.dmg).
2. Attendez la fin du téléchargement. Le fichier est assez gros (environ 250 Mo).

## 2. Copier le launcher dans Applications

1. Ouvrez le fichier `Itoria-Launcher-mac-universal.dmg`, au choix :
   - le plus simple : dans la liste des téléchargements de votre navigateur (en haut à droite), cliquez sur le fichier ;
   - ou ouvrez le **Finder** (l'icône au visage bleu et blanc, dans le Dock), cliquez sur **Téléchargements** dans la barre latérale, puis double-cliquez sur le fichier.
2. Une fenêtre s'ouvre avec l'icône **Itoria Launcher** à gauche et le dossier **Applications** à droite.
3. Faites glisser l'icône **Itoria Launcher** sur le dossier **Applications**.
4. Attendez la fin de la copie, puis fermez la fenêtre.
5. Dans la barre latérale du Finder, cliquez sur le bouton d'éjection à côté du disque **Itoria Launcher 2.1.0-universal** (son nom contient le numéro de version, qui change à chaque mise à jour).
<!-- vérifié le 2026-12-02 en montant le .dmg 2.1.0 construit en local : nom du volume « Itoria Launcher 2.1.0-universal » (build.js ne donne pas de title au dmg). À revérifier sur le .dmg publié sur GitHub. -->

![Capture : fenêtre du fichier .dmg, glisser l'icône vers Applications](images/macos-dmg-glisser.png)

<a id="premiere-ouverture"></a>
## 3. Ouvrir le launcher la première fois

Le launcher n'est pas signé par Apple : macOS refuse de l'ouvrir la première fois.

1. Ouvrez le dossier **Applications** et double-cliquez sur **Itoria Launcher**.
2. macOS affiche une alerte. Cliquez sur **Terminé** ou **OK** (pas sur « Placer dans la corbeille »).
3. Ouvrez **Réglages Système**, puis **Confidentialité et sécurité**.
4. Descendez jusqu'à la section **Sécurité**. Un message parle d'Itoria Launcher.
5. Cliquez sur **Ouvrir quand même**, puis confirmez (mot de passe du Mac ou Touch ID si demandé).
6. Le launcher s'ouvre. Les fois suivantes, il s'ouvrira normalement.

![Capture : alerte de macOS à la première ouverture](images/macos-alerte-ouverture.png)

![Capture : Réglages Système, Confidentialité et sécurité, bouton Ouvrir quand même](images/macos-ouvrir-quand-meme.png)

<!-- à vérifier : texte exact de l'alerte et des boutons selon la version de macOS (13, 14, 15, 26). Depuis macOS 15, le clic droit > Ouvrir ne suffit plus, il faut passer par Réglages Système. -->

<a id="app-endommagee"></a>
### Si macOS dit que l'application est endommagée

Sur certains Mac, macOS affiche à la place : l'application **est endommagée et ne peut pas être ouverte**. Le fichier n'est pas abîmé : c'est la même protection, plus stricte.

<!-- à vérifier : ce message apparaît-il réellement avec le .dmg publié ? Le build local de la 2.1.0 n'a qu'une signature ad hoc sur l'exécutable (« Sealed Resources=none »), ce qui provoque souvent ce message sur Mac Apple Silicon une fois le fichier téléchargé. Tester avec un .dmg téléchargé depuis GitHub. -->

Dans ce cas, demandez de l'aide à un adulte ou sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9) : il faut taper une commande dans l'application **Terminal**.

1. Ouvrez **Terminal** (dans Applications, puis Utilitaires).
2. Copiez cette ligne, collez-la dans Terminal, puis appuyez sur Entrée :

   ```
   xattr -cr "/Applications/Itoria Launcher.app"
   ```

3. Fermez Terminal et ouvrez de nouveau **Itoria Launcher**.

Cette commande retire seulement la marque « téléchargé depuis Internet » du launcher.

## 4. Et ensuite ?

Passez au [premier lancement et à la connexion](./premier-lancement.md).

Sous macOS, le launcher ne se met pas à jour tout seul : il vous propose de télécharger la nouvelle version (voir [Les mises à jour du launcher](./mises-a-jour.md)).

Sur un Mac Apple Silicon, le jeu utilise par défaut un Java natif, plus rapide. Vous pouvez changer ce choix dans les [paramètres](./parametres.md#java-mac).

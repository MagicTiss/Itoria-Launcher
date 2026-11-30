<p align="center"><img src="../src/assets/images/icon/itoria-instance.png" alt="Itoria" width="160"></p>

<h1 align="center">Itoria Launcher</h1>

<p align="center">Le launcher Minecraft officiel du serveur <b>Itoria</b> : il installe les modpacks, les tient à jour et lance le jeu en un clic.</p>

<p align="center">
    <a href="https://github.com/MagicTiss/Itoria-Launcher/releases/latest"><img src="https://img.shields.io/github/v/release/MagicTiss/Itoria-Launcher?style=for-the-badge&label=version" alt="Dernière version"></a>
    <a href="https://github.com/MagicTiss/Itoria-Launcher/releases"><img src="https://img.shields.io/github/downloads/MagicTiss/Itoria-Launcher/total?style=for-the-badge&label=t%C3%A9l%C3%A9chargements" alt="Téléchargements"></a>
</p>

<p align="center">
    <a href="https://discord.gg/pngTpWrAC9"><b>Discord</b></a> ·
    <a href="https://magictiss.com"><b>Site web</b></a> ·
    <a href="https://www.youtube.com/c/MagicTiss"><b>YouTube</b></a> ·
    <a href="https://www.twitch.tv/magictiss"><b>Twitch</b></a> ·
    <a href="https://www.tiktok.com/@magictiss"><b>TikTok</b></a>
</p>

---

## Télécharger

Téléchargez l'installateur de votre système (toujours la dernière version) :

| Système | Fichier |
| --- | --- |
| Windows (64 bits) | [Itoria-Launcher-win-x64.exe](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-win-x64.exe) |
| Windows (ARM) | [Itoria-Launcher-win-arm64.exe](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-win-arm64.exe) |
| macOS (Intel et Apple Silicon) | [Itoria-Launcher-mac-universal.dmg](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-mac-universal.dmg) |
| Linux (64 bits) | [Itoria-Launcher-linux-x86_64.AppImage](https://github.com/MagicTiss/Itoria-Launcher/releases/latest/download/Itoria-Launcher-linux-x86_64.AppImage) |

Toutes les versions : [page des releases](https://github.com/MagicTiss/Itoria-Launcher/releases).

### Premier lancement

Le launcher n'est pas signé numériquement, votre système vous prévient donc à l'installation :

- **Windows** : sur l'écran « Windows a protégé votre ordinateur », cliquez sur *Informations complémentaires*, puis *Exécuter quand même*.
- **macOS** : ouvrez le fichier, puis allez dans *Réglages Système → Confidentialité et sécurité* et cliquez sur *Ouvrir quand même*.
- **Linux** : rendez le fichier exécutable (`chmod +x Itoria-Launcher-linux-x86_64.AppImage`), puis lancez-le.

Ensuite, le launcher se met à jour tout seul sous Windows. Sous macOS et Linux, il vous propose de télécharger la nouvelle version.

## Ce que fait le launcher

- Connexion avec votre compte Microsoft.
- Choix de l'instance (Itoria, Survie Cobblemon…) dans le carrousel de l'accueil, avec l'état du serveur et le nombre de joueurs.
- Installation et mise à jour automatique des mods, de Java et de Minecraft.
- Actualités du serveur et radio Morioh intégrée.
- Réglages : mémoire, Java, résolution, thème, comportement à la fermeture.

## Besoin d'aide ?

Passez sur le [Discord d'Itoria](https://discord.gg/pngTpWrAC9).

---

## Pour les développeurs

```bash
npm ci
npm start        # lance le launcher en mode développement (données dans ./data)
npm run build    # construit les installateurs dans ./dist
```

Chaque version publiée sur `master` est construite par GitHub Actions pour Windows, macOS et Linux.

## Crédits et licence

Itoria Launcher est un fork de [Selvania Launcher](https://github.com/luuxis/Selvania-Launcher) de **Luuxis**, distribué sous la licence *Luuxis License v1.0* (voir [LICENSE.md](../LICENSE.md)) :

- le code doit rester public ;
- les mentions originales de la licence doivent être conservées ;
- aucun usage commercial du code.

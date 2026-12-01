# Les fichiers du jeu : ce qui est mis à jour, ce qui est gardé

[Retour au sommaire](./index.md)

Chaque jeu (Itoria, Survie Cobblemon…) a son propre dossier, avec ses mods, ses réglages et ses mondes. Cette page explique ce que le launcher y change quand vous cliquez sur **Jouer**.

## 1. Le principe

Le serveur du launcher donne, pour chaque jeu, la **liste des fichiers prévus par l'équipe** (mods, réglages de mods…). À chaque lancement, le launcher compare cette liste avec votre dossier :

1. **Un fichier de la liste manque ou a changé** : le launcher télécharge la version de l'équipe.
2. **Un fichier n'est pas dans la liste** : le launcher le **supprime**, sauf s'il se trouve dans un dossier gardé (voir le point 2).
3. **Un fichier se trouve dans un dossier gardé** : le launcher ne le supprime jamais. Seule exception : si l'équipe fournit elle-même un fichier de même nom dans ce dossier, sa version remplace la vôtre, après une copie de sauvegarde (voir [Quand l'équipe met à jour un fichier que vous avez modifié](#sauvegardes)).

Résultat : tout le monde joue avec exactement le même modpack, et le jeu se répare tout seul si un fichier est abîmé.

> **Attention :** un mod, un pack de ressources ou un shader (pack qui change la lumière et les ombres du jeu) que vous ajoutez vous-même **hors des dossiers gardés** est supprimé au lancement suivant. Les fichiers supprimés ne sont **pas** sauvegardés.

<a id="ce-qui-est-garde"></a>
## 2. Ce qui est gardé, jeu par jeu

<!-- à vérifier avant publication : listes lues dans le champ « ignored » de https://launcher.magictiss.com/instances le 2026-12-02. L'équipe peut les changer à tout moment ; la question des réglages perdus (options.txt, config/) sur Survie Cobblemon et Itoria Loop est en cours de discussion. -->

**Itoria** garde :

| Dossier ou fichier | Contenu |
| --- | --- |
| `saves` | vos mondes solo |
| `screenshots` | vos captures d'écran |
| `options.txt` | vos réglages de Minecraft (touches, son, graphismes) |
| `optionsof.txt` | vos réglages OptiFine |
| `config` | les réglages des mods |
| `resourcepacks` | les packs de ressources |
| `shaderpacks` | les shaders |
| `journeymap` | vos cartes JourneyMap |
| `logs` | les journaux du jeu |
| `essential`, `W-OVERFLOW` | des données de mods |

Le dossier `crash-reports` (les rapports de plantage) n'est gardé sur **aucun** jeu : il est vidé au lancement suivant.

**Survie Cobblemon** et **Itoria Loop** gardent seulement :

| Dossier | Contenu |
| --- | --- |
| `saves` | vos mondes solo |
| `screenshots` | vos captures d'écran |

Pour ces deux jeux, tout le reste est remis dans l'état prévu par l'équipe à chaque lancement : vos réglages de Minecraft (touches, graphismes), vos packs de ressources et vos shaders ajoutés à la main ne sont pas conservés.

Les journaux du jeu (`logs`) et les rapports de plantage (`crash-reports`) sont eux aussi effacés à chaque lancement. Après un plantage, [signalez le problème](./signaler-un-probleme.md) **avant** de relancer le jeu.

### La liste des serveurs (Multijoueur)

Sur les trois jeux, la liste des serveurs de Minecraft (fichier `servers.dat`) est fournie par l'équipe et n'est pas gardée. À chaque lancement, elle est remise comme l'équipe l'a prévue : un serveur que vous ajoutez vous-même disparaît au lancement suivant. Le serveur du jeu, lui, est toujours dans la liste (voir [Jouer : rejoindre le serveur](./jouer.md#rejoindre-le-serveur)).

<a id="sauvegardes"></a>
## 3. Quand l'équipe met à jour un fichier que vous avez modifié

Il arrive que l'équipe envoie une nouvelle version d'un fichier rangé dans un dossier gardé (par exemple un réglage de mod dans `config` pour Itoria). Dans ce cas :

1. le launcher **copie d'abord votre version** dans un dossier de sauvegarde ;
2. puis il dépose la version de l'équipe.

Cette copie ne concerne **que les fichiers rangés dans un dossier gardé**. Un fichier hors des dossiers gardés (par exemple `options.txt` sur Survie Cobblemon) est remplacé par la version de l'équipe **sans copie**.

Les sauvegardes sont rangées par date dans le dossier `itoria-sync`, à l'intérieur du **dossier des jeux** :

```
<dossier des jeux>/itoria-sync/<nom du jeu>/sauvegardes/
```

Exemple sous Windows, pour Itoria : `%APPDATA%\.Itoria\itoria-sync\Itoria\sauvegardes`.

Le launcher garde les **10 sauvegardes les plus récentes** de chaque jeu.

Le `<dossier des jeux>` dépend de votre système : voir [Où sont vos données](./desinstaller.md#emplacement-donnees).

<a id="protections"></a>
## 4. Les protections avant de toucher à vos fichiers

Le launcher annule le lancement **avant de modifier quoi que ce soit** dans ces cas :

| Message affiché | Ce qui se passe |
| --- | --- |
| Le serveur de fichiers est injoignable. Aucun fichier n'a été modifié. | Le serveur ne répond pas. Réessayez plus tard. |
| Le serveur a renvoyé une liste de fichiers vide. Lancement annulé pour protéger vos fichiers. | Problème côté serveur : prévenez l'équipe sur Discord. |
| La liste de fichiers du serveur contient un chemin invalide. Lancement annulé, aucun fichier n'a été modifié. | Problème côté serveur : prévenez l'équipe sur Discord. |
| Impossible de sauvegarder vos fichiers avant leur mise à jour. Lancement annulé, aucun fichier n'a été écrasé. | Le disque est peut-être plein, ou un dossier est protégé. |
| Un dossier de l'instance est illisible : impossible de savoir quels fichiers s'y trouvent. Lancement annulé, aucun fichier n'a été écrasé ni supprimé. | Le chemin du dossier en cause est affiché entre parenthèses. |

Ces messages s'affichent dans une fenêtre **Lancement annulé**. Voir aussi [Dépannage : au lancement du jeu](./depannage.md#au-lancement).

## 5. Le journal du launcher

À chaque lancement, le launcher note ce qu'il a fait (fichiers déposés, supprimés, sauvegardés) dans le fichier :

```
<dossier des jeux>/itoria-sync/<nom du jeu>/journal.jsonl
```

Ce journal peut être joint à un [signalement de problème](./signaler-un-probleme.md) : il aide l'équipe à comprendre ce qui s'est passé.

## Conseil

Faites de temps en temps une copie de votre dossier `saves` (vos mondes solo) sur une clé USB ou un autre disque. Le launcher ne le touche pas, mais une copie protège aussi d'une panne de l'ordinateur.

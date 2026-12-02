# Signaler un problème

[Retour au sommaire](./index.md)

<!-- à vérifier avant publication : le point d'envoi /rapport/ du serveur doit être déposé et répondre (voir code/serveur/README.md). Sans lui, l'envoi échoue. -->

Le jeu plante, un mod ne marche pas ? Le bouton **Signaler un problème** envoie les **journaux du jeu** à l'équipe d'Itoria. Ces fichiers l'aident à trouver la cause du bug.

Rien n'est envoyé sans votre accord : vous voyez tout ce qui part, et vous devez cocher une case avant chaque envoi.

Le launcher peut aussi envoyer les journaux **tout seul**, si vous l'avez accepté une fois (**Toujours** ou **Après un plantage**). Ce réglage est expliqué dans [Les paramètres : envoi automatique des journaux](./parametres.md#envoi-automatique). Le bouton **Signaler un problème** marche de la même façon quel que soit ce choix.

> **Important : signalez le problème AVANT de relancer le jeu.** Au lancement suivant, le launcher supprime le rapport de plantage, sur tous les jeux. Sur **Survie Cobblemon** et **Itoria Loop**, il supprime aussi les journaux du jeu.

<!-- à vérifier avant publication : d'après https://launcher.magictiss.com/instances (lu le 2026-12-02), « crash-reports » n'est dans le champ « ignored » d'aucun jeu et « logs » seulement dans celui d'Itoria ; avec verify à true, la lib supprime au lancement tout fichier de l'instance qui n'est ni servi ni gardé. Si l'équipe ajoute « crash-reports » et « logs » à ignored, cet encadré peut être allégé. Survie Cobblemon sert aussi logs/latest.log et cinq fichiers logs/2026-04-*.log.gz venant de l'équipe : à retirer de la liste côté serveur. -->

## 1. Ouvrir la fenêtre

Deux façons :

- cliquez sur **Signaler un problème**, en bas de la partie gauche de l'accueil ;
- ou, après un plantage, cliquez sur **Signaler le problème** dans le bandeau **« Le jeu s'est fermé sur un plantage. »**

Si le bandeau affiche **« Rapport envoyé automatiquement : ITO-XXXXXX »**, le rapport est déjà parti : cliquez sur **Copier le code** et passez à l'étape 3. Vous pouvez quand même envoyer un rapport avec le bouton, par exemple pour ajouter une description.

Le launcher affiche **« Préparation du rapport… »** pendant qu'il lit les journaux sur votre ordinateur.

## 2. Vérifier ce qui sera envoyé

![Capture : fenêtre « Signaler un problème », étape de vérification](images/rapport-verifier.png)

La fenêtre rappelle ce qui est retiré des journaux : **« Seront retirés avant l'envoi : votre pseudo, vos identifiants, vos jetons de connexion, les chemins de vos dossiers, le nom de votre ordinateur, les messages du chat et les adresses IP. »**

1. **Jeu concerné** : choisissez le jeu qui pose problème. La liste montre les jeux déjà lancés au moins une fois sur cet ordinateur.
2. **Que s'est-il passé ? (facultatif)** : décrivez le problème en quelques mots, par exemple *« le jeu se ferme quand j'ouvre mon inventaire »*. N'écrivez ni mot de passe ni information personnelle. 1 000 caractères au plus.
3. **Fichiers envoyés** : la liste des journaux trouvés. Cochez ou décochez chaque fichier. Cliquez sur **Voir le contenu** pour lire exactement ce qui partira.
4. Lisez la ligne **« Retiré avant l'envoi : … »** : elle compte ce que le launcher a remplacé (pseudo, chemins de dossiers, adresses IP…).
5. Cochez la case **« J'ai regardé ce qui sera envoyé et j'accepte de l'envoyer à l'équipe d'Itoria. »**
6. Cliquez sur **Envoyer**.

Si vous avez moins de 15 ans, montrez cette fenêtre à un parent avant d'envoyer.

Certains mods écrivent les noms d'autres joueurs dans les journaux : regardez le contenu avant d'envoyer.

### Les fichiers proposés

| Fichier | Coché d'office |
| --- | --- |
| Journal de la dernière partie (`latest.log`) | oui |
| Journal de la partie précédente | s'il date de moins de 24 heures |
| Rapport de plantage | s'il date de moins de 7 jours (proposé jusqu'à 30 jours, mais seulement tant que le jeu n'a pas été relancé) |
| Plantage de Java | oui (proposé s'il date de moins de 7 jours, et seulement tant que le jeu n'a pas été relancé) |
| Sortie du jeu (partie lancée depuis l'ouverture du launcher) | oui |
| Journal du launcher (préparation des fichiers) | oui |
| Informations techniques (versions, système, mémoire, liste des mods) | toujours envoyé, ne peut pas être décoché |

Les gros fichiers sont réduits : le launcher garde le début et/ou la fin, et l'indique à côté du fichier.

Sur **Survie Cobblemon** et **Itoria Loop**, le **Journal de la partie précédente** ne vient pas de votre partie précédente, car le launcher efface vos journaux à chaque lancement. S'il est proposé, vous pouvez le décocher.

<!-- inférence, à vérifier : sur Survie Cobblemon, le launcher dépose au lancement le logs/latest.log de l'équipe, que Minecraft archive au démarrage en .log.gz ; c'est probablement ce fichier qui est proposé comme « partie précédente ». Sur Itoria Loop, il ne devrait y en avoir aucun. -->

Les **Informations techniques** contiennent les versions du launcher et du jeu, votre système, votre processeur, la mémoire, vos réglages de RAM et de Java, la liste des mods, shaders et packs de ressources. Elles ne contiennent ni pseudo, ni nom d'ordinateur, ni chemin de dossier.

### Messages possibles à cette étape

- **« Aucun journal trouvé pour ce jeu. Lancez le jeu au moins une fois, puis réessayez. »**
- **« Le rapport est trop gros. Décochez un fichier. »** : décochez le fichier le plus gros (souvent la partie précédente).
- **« Aucun journal coché : cochez au moins un fichier. »**
- Un fichier marqué **non lu (fichier en cours d'utilisation, fermez le jeu)** : fermez Minecraft, puis rouvrez la fenêtre.

## 3. Donner le code sur Discord

Après l'envoi, la fenêtre affiche **« Rapport envoyé, merci ! »** et un code de la forme **`ITO-XXXXXX`** (ITO- suivi de 6 lettres ou chiffres).

![Capture : fenêtre « Rapport envoyé, merci ! » avec le code ITO-](images/rapport-code.png)

1. Cliquez sur **Copier le code**. Le bouton affiche **« Code copié ! »**.
2. Cliquez sur **Ouvrir le Discord**.
3. Collez le code sur le Discord d'Itoria, avec une phrase qui explique le problème.

<!-- à vérifier : salon Discord où donner le code (ex. #bugs, #support). -->

Le dernier code envoyé est rappelé en haut de la fenêtre la prochaine fois que vous l'ouvrez (tant que le launcher reste ouvert).

Les codes des rapports envoyés automatiquement sont gardés dans **Paramètres > LAUNCHER** (voir [Les paramètres](./parametres.md#codes-automatiques)).

## 4. Ce que devient le rapport

- Il est envoyé à `launcher.magictiss.com` et n'est lu que par l'équipe d'Itoria.
- Votre adresse IP n'est pas enregistrée dans le rapport.
- Il est **supprimé automatiquement au bout de 30 jours**. La date de suppression est affichée après l'envoi.
- Pour le faire supprimer plus tôt, donnez son code à un administrateur sur Discord.

## 5. Si l'envoi échoue

La fenêtre **Envoi impossible** affiche un de ces messages :

| Message | Que faire |
| --- | --- |
| Le serveur n'a pas répondu. Vérifiez votre connexion Internet. Le rapport n'a peut-être pas été reçu : réessayez dans quelques minutes. | Vérifiez Internet, puis **Réessayer**. |
| Le rapport est trop gros. Décochez un fichier puis réessayez. | **Réessayer**, décochez un fichier, renvoyez. |
| Trop de rapports envoyés depuis votre connexion. Réessayez dans une heure. | Attendez une heure. |
| Le serveur de rapports est indisponible pour le moment. Prévenez l'équipe sur Discord. | Prévenez l'équipe. |
| Réponse inattendue du serveur (erreur …). Prévenez l'équipe sur Discord. | Prévenez l'équipe en donnant le numéro d'erreur. |
| Le launcher n'a pas pu retirer toutes vos informations personnelles. Par sécurité, rien n'a été envoyé. Prévenez l'équipe sur Discord, sans envoyer le journal. | Ne copiez pas le journal sur Discord : décrivez seulement le problème. |

Vous pouvez fermer la fenêtre à tout moment avec **Annuler**, **Fermer** ou la touche **Échap** (sauf pendant l'envoi).

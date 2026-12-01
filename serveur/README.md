# Serveur de rapports d'Itoria

Fichiers à déposer sur le serveur web (`launcher.magictiss.com`) pour le bouton **« Signaler un problème »** du launcher. Ils ne font pas partie du build du launcher (`build.js` n'embarque que `app/**`, `package.json` et `LICENSE.md`).

| Fichier | Rôle | Où le déposer |
|---|---|---|
| `rapport/index.php` | Reçoit les rapports (`POST /rapport/`), valide, limite, stocke, répond par un code `ITO-XXXXXX` | `/var/www/launcherFiles/rapport/index.php` |
| `outils/rapports.php` | Lister, lire (avec un résumé automatique), extraire ou supprimer un rapport, en SSH | **hors** de la racine web, par exemple `/var/www/rapports-itoria-outils/` |
| `exemple.json.gz` | Rapport v1 synthétique pour l'essai `curl` | nulle part (reste sur votre poste) |

## Ce que fait le point d'envoi

- N'accepte qu'un `POST` avec `Content-Type: application/gzip` et `X-Itoria-Rapport: 1` (405 ou 415 sinon).
- Corps de 1 Mio au plus (413), 8 Mio une fois décompressé (400 au-delà, bombe ou fichier corrompu).
- Validation stricte du JSON (version 1, instance, plateforme, liste blanche des fichiers, tailles) : tout écart donne 400.
- Filet anti-jetons (JWT, `--accessToken`, `Bearer`, chemins personnels, e-mails) en plus de l'anonymisation faite chez le joueur ; s'il sert, le rapport porte `Filet serveur : oui`.
- Limites : 5 rapports par heure et par source, 300 par 24 h en tout, 1 Gio stocké au plus (429 ou 503). La source n'est jamais écrite : seulement un HMAC tronqué avec un sel aléatoire changé chaque jour.
- Stockage dans `/var/www/rapports-itoria/` (hors de la racine web), un fichier `ITO-XXXXXX.txt.gz` en 0600 par rapport, sans IP ni en-tête HTTP.
- Purge des rapports de plus de 30 jours : à chaque requête reçue (envoi, refus ou simple visite), au plus une fois par heure, et avant chaque commande de l'outil de lecture, qui n'affiche jamais un rapport périmé. Le cron de l'étape 4 garantit la purge même sans aucune requête.
- Aucune page web de lecture : le code donné sur Discord n'ouvre aucun accès.

## Dépôt

1. Dossier des rapports, propriété de l'utilisateur d'Apache (le seul dossier où il peut écrire) :
   ```sh
   sudo install -d -o www-data -g www-data -m 700 /var/www/rapports-itoria/limites
   sudo chown www-data:www-data /var/www/rapports-itoria
   sudo chmod 700 /var/www/rapports-itoria
   ```
2. Point d'envoi, propriété de root : Apache le lit et l'exécute mais ne peut ni le modifier ni ajouter un
   fichier `.php` à côté.
   ```sh
   sudo install -d -o root -g root -m 755 /var/www/launcherFiles/rapport
   sudo install -o root -g root -m 644 serveur/rapport/index.php /var/www/launcherFiles/rapport/index.php
   ```
3. Outil de lecture, hors de la racine web, propriété de root et lisible par `www-data` :
   ```sh
   sudo install -d -o root -g root -m 755 /var/www/rapports-itoria-outils
   sudo install -o root -g root -m 644 serveur/outils/rapports.php /var/www/rapports-itoria-outils/rapports.php
   ```
4. Purge quotidienne, même quand personne n'envoie de rapport (`sudo crontab -u www-data -e`) :
   ```
   17 4 * * * php /var/www/rapports-itoria-outils/rapports.php --purger > /dev/null
   ```
5. Vérifications :
   - `php -l /var/www/launcherFiles/rapport/index.php` et `php -l /var/www/rapports-itoria-outils/rapports.php` ;
   - `DirectoryIndex` contient `index.php` (déjà le cas pour `/config`) ;
   - `php -i | grep -E 'post_max_size|open_basedir'` : `post_max_size` d'au moins 2M ; si `open_basedir` est réglé, il doit inclure `/var/www/rapports-itoria` *(à vérifier)* ;
   - extensions `zlib` et `json` présentes (`php -m`).
6. Essais depuis votre poste (dans le dossier `serveur/` du dépôt) :
   ```sh
   curl -i https://launcher.magictiss.com/rapport/
   # attendu : 405

   curl -i -X POST -H 'Content-Type: application/json' --data-binary @/dev/null https://launcher.magictiss.com/rapport/
   # attendu : 415

   curl -i -X POST -H 'Content-Type: application/gzip' -H 'X-Itoria-Rapport: 1' --data-binary @exemple.json.gz https://launcher.magictiss.com/rapport/
   # attendu : 201 et {"code":"ITO-…","expire":"AAAA-MM-JJ"}
   ```
   La barre oblique finale de `/rapport/` est obligatoire : sans elle, le serveur répond 301 vers `http://` et le POST devient un GET.
7. Proxy inverse (un proxy termine TLS devant Apache) :
   - si l'essai 201 renvoie 413, ou si un pare-feu applicatif bloque le corps binaire, autoriser jusqu'à 2 Mo pour `/rapport/` sur le proxy ;
   - Apache voit probablement l'adresse du proxy dans `REMOTE_ADDR` : la limite « par source » devient alors globale. Pour le vérifier : envoyer 5 rapports d'essai depuis une connexion (fibre), puis 1 depuis une autre (partage 4G). Si ce dernier reçoit 429, Apache ne voit que le proxy. Si c'est le proxy, mettre son adresse dans `PROXIES_DE_CONFIANCE` en tête de `index.php` : la vraie source est alors lue dans le dernier élément de `X-Forwarded-For` ;
   - le proxy garde ses propres journaux d'accès : la fenêtre du launcher promet seulement que l'IP n'est pas dans le rapport.
8. Supprimer le rapport d'essai (voir plus bas).

**À faire avant de fusionner la branche du launcher dans `master`** : sans ce dépôt et l'essai 201 réussi, les joueurs verraient « Réponse inattendue du serveur (erreur 404) ».

## Lire les rapports

Chemins absolus : les commandes marchent depuis n'importe quel dossier.

```sh
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php                         # 30 derniers rapports
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php ITO-K7MQ3P              # résumé automatique puis texte complet
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php k7mq3p                  # même chose : le code est normalisé
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php ITO-K7MQ3P --supprimer  # demande d'effacement (confirmation)
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php --purger                # supprime les rapports de plus de 30 jours
```

Pour lire un rapport dans un éditeur (ou le donner à Claude), en faire une copie privée dans votre dossier
personnel, **jamais dans `/tmp`** (lisible par tous les comptes de la machine) :

```sh
(umask 077; sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php ITO-K7MQ3P > ~/ITO-K7MQ3P.txt)
# … lecture …
rm ~/ITO-K7MQ3P.txt
```

Une copie extraite n'est couverte ni par la purge de 30 jours ni par `--supprimer` : la supprimer après lecture.
L'option `--extraire <dossier>` existe aussi (fichier en 0600, propriété de `www-data`), seulement vers un
dossier privé.

Le résumé donne : description et première exception du rapport de plantage, mods suspects, frame en cause d'un plantage de Java, nombre de lignes ERROR, FATAL et WARN, les 15 premières erreurs distinctes avec leur numéro de ligne, et les mods qui ne viennent pas du modpack (ajoutés, modifiés, manquants, désactivés).

## Données personnelles

- Les journaux sont anonymisés **dans le launcher** avant l'envoi (pseudo, identifiants, jetons, chemins, nom de l'ordinateur, chat, IP), le joueur voit exactement ce qui part et consent à chaque envoi.
- Restent possibles : des noms d'autres joueurs écrits par un mod hors chat (carte, chat vocal, Cobblemon) et des textes de jeu journalisés par un mod.
- Rétention : 30 jours, puis suppression automatique. Effacement plus tôt sur demande, avec le code (`--supprimer`) ; supprimer aussi toute copie extraite.
- Le règlement du Discord peut l'annoncer. La base légale RGPD n'a pas été étudiée *(à vérifier, ce n'est pas un avis juridique)*.

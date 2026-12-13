# Serveur de rapports d'Itoria

Fichiers à déposer sur le serveur web (`launcher.magictiss.com`) pour le bouton **« Signaler un problème »** du launcher et pour l'**envoi automatique** (accord donné une fois par le joueur : « Jamais », « Après un plantage » ou « Toujours »). Ils ne font pas partie du build du launcher (`build.js` n'embarque que `app/**`, `package.json` et `LICENSE.md`).

| Fichier | Rôle | Où le déposer |
|---|---|---|
| `rapport/index.php` | Reçoit les rapports (`POST /rapport/`), valide, limite, stocke, répond par un code `ITO-XXXXXX` | `/var/www/launcherFiles/rapport/index.php` |
| `outils/rapports.php` | Lister, lire (avec un résumé automatique), extraire ou supprimer un rapport, en SSH | **hors** de la racine web, par exemple `/var/www/rapports-itoria-outils/` |
| `exemple.json.gz` | Rapport v1 synthétique pour l'essai `curl` (sans champ `origine`, donc manuel) | nulle part (reste sur votre poste) |
| `exemple-auto.json.gz` | Le même avec `"origine":"auto-plantage"` et une description vide, pour l'essai de l'envoi automatique | nulle part (reste sur votre poste) |

## Ce que fait le point d'envoi

- N'accepte qu'un `POST` avec `Content-Type: application/gzip` et `X-Itoria-Rapport: 1` (405 ou 415 sinon).
- Corps de 1 Mio au plus (413), 8 Mio une fois décompressé (400 au-delà, bombe ou fichier corrompu).
- Validation stricte du JSON (version 1, instance, plateforme, liste blanche des fichiers, tailles) : tout écart donne 400.
- Filet anti-jetons (JWT, `--accessToken`, `Bearer`, chemins personnels, e-mails) en plus de l'anonymisation faite chez le joueur ; s'il sert, le rapport porte `Filet serveur : oui`.
- Origine de l'envoi : `manuel` (fenêtre « Signaler un problème »), `auto-plantage` (envoi automatique après un plantage) ou `auto-partie` (envoi automatique après une partie sans plantage). Le launcher l'écrit deux fois : dans l'en-tête HTTP `X-Itoria-Origine`, lu **avant toute décompression** pour choisir les quotas, et dans le champ racine `origine` du JSON. Absents, l'un et l'autre valent `manuel` : les launchers d'avant l'envoi automatique continuent de marcher. Un en-tête inconnu, un champ inconnu, ou un en-tête et un champ qui ne disent pas la même chose donnent 400. L'origine est écrite dans le rapport (ligne `Origine :`) et dans `index.jsonl`. La réponse est la même pour toutes les origines.
- Limites, voir « Quotas » plus bas (429 ou 503). La source n'est jamais écrite : seulement un HMAC tronqué avec un sel aléatoire changé chaque jour.
- Stockage dans `/var/www/rapports-itoria/` (hors de la racine web), un fichier `ITO-XXXXXX.txt.gz` en 0600 par rapport, sans IP ni en-tête HTTP.
- Purge des rapports de plus de 30 jours : à chaque requête reçue (envoi, refus ou simple visite), au plus une fois par heure, et avant chaque commande de l'outil de lecture, qui n'affiche jamais un rapport périmé. Le cron de l'étape 4 garantit la purge même sans aucune requête.
- Aucune page web de lecture : le code donné sur Discord n'ouvre aucun accès.

## Quotas

Les envois manuels et automatiques ont des compteurs distincts, dans des fichiers distincts de `limites/` : un envoi automatique ne consomme jamais le quota manuel, et inversement.

| Sorte d'envoi | `X-Itoria-Origine` et `origine` | Par source et par heure | Sur 24 h, toutes sources | Stockage | Fichiers de `limites/` |
|---|---|---|---|---|---|
| Manuel | absents ou `manuel` | 5 | 300 | refusé à 1 Gio (503) | `AAAAMMJJHH.json` |
| Automatique | `auto-plantage`, `auto-partie` (compteur commun) | 3 | 150 | refusé à 80 % de 1 Gio (503) | `auto-AAAAMMJJHH.json` |
| Illisible | en-tête inconnu, corps non décompressable, JSON illisible, `origine` inconnue ou différente de l'en-tête | 10 | pas de plafond | rien n'est stocké | `illisible-AAAAMMJJHH.json` |

- **Dépassement** : 429 `trop de rapports`. Seule la sorte d'envoi annoncée par l'en-tête est regardée : un joueur dont les envois automatiques sont refusés, même des dizaines de fois, peut toujours utiliser le bouton, et inversement.
- **Réserve de stockage du manuel** : le quota de 1 Gio est commun, et les envois automatiques, plus nombreux, pourraient le remplir seuls. Ils sont donc refusés (503) dès que les rapports stockés atteignent 80 % du quota (`QUOTA_AUTO_OCTETS`, environ 819 Mio). Les 20 % restants (environ 205 Mio) ne peuvent être remplis que par le bouton. La place se libère seule quand les rapports de plus de 30 jours sont purgés.
- **Ordre des contrôles** : l'en-tête `X-Itoria-Origine` dit la sorte d'envoi avant que le corps soit lu. Avant la décompression, la requête est refusée si la source a déjà envoyé 10 requêtes illisibles dans l'heure (429), ou si la sorte annoncée n'accepte plus d'envoi (429 pour un plafond, 503 pour le stockage). Un en-tête inconnu donne 400 sans décompression. Ensuite le corps est décompressé, son champ `origine` est comparé à l'en-tête (400 s'ils diffèrent), et l'envoi est compté dès que l'origine est confirmée, même si le reste du rapport est refusé (400).
- **Refus** : un refus (429 ou 503) est prononcé avant la décompression et **n'est compté nulle part**. Il ne coûte donc presque rien au serveur, et il ne peut pas déborder sur l'autre sorte d'envoi. Il n'y a plus de compteur `refus-` : les fichiers `refus-AAAAMMJJHH.json` laissés par une version précédente sont ignorés, puis supprimés par la purge. Seule exception à « avant la décompression » : des envois simultanés de la même source peuvent tous passer le premier contrôle, puis être refusés au comptage ; ce cas est borné par le nombre de requêtes simultanées et s'arrête dès que le compteur est plein.
- **Requêtes illisibles** : comptées à part pour ne prendre ni sur le quota manuel ni sur le quota automatique. Au-delà de 10 dans l'heure, la source est refusée pour tout envoi jusqu'à l'heure suivante. Un launcher correct n'envoie de requête illisible que si l'en-tête `X-Itoria-Origine` est retiré en route (voir l'étape 7) ; après un 400 sur un envoi automatique, il suspend ses envois automatiques jusqu'à l'heure suivante.
- **Pause côté launcher** : après un 429 ou un 503 reçu pour un envoi automatique, le launcher n'en tente plus aucun jusqu'à l'heure suivante (`rapport_auto_pause` dans ses réglages). Pendant cette pause, une partie concernée n'est pas envoyée ; après un plantage, le bandeau propose le bouton. La fenêtre « Signaler un problème » n'est jamais suspendue.
- Les compteurs de plus de 2 jours (les trois sortes) sont supprimés par la purge.
- Les valeurs sont des constantes en tête de `index.php` : `MAX_PAR_HEURE`, `MAX_JOUR_GLOBAL`, `MAX_AUTO_PAR_HEURE`, `MAX_AUTO_JOUR_GLOBAL`, `MAX_ILLISIBLES_PAR_HEURE`, `MAX_REFUS_PAR_HEURE`, `QUOTA_OCTETS`, `QUOTA_AUTO_OCTETS`.

## Dépôt

*Serveur en place (relevé du 2026-12-13) : nginx + PHP-FPM 8.4 dans le conteneur `web`, derrière le proxy BunkerWeb, racine `/var/www/launcherFiles`. PHP tourne en `www-data`.*

1. Dossier des rapports, propriété de l'utilisateur de PHP-FPM, `www-data` (le seul dossier où il peut écrire) :
   ```sh
   sudo install -d -o www-data -g www-data -m 700 /var/www/rapports-itoria/limites
   sudo chown www-data:www-data /var/www/rapports-itoria
   sudo chmod 700 /var/www/rapports-itoria
   ```
2. Point d'envoi, propriété de root : PHP-FPM le lit et l'exécute mais ne peut ni le modifier ni ajouter un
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
   - la directive nginx `index` contient `index.php` (déjà le cas : `index index.php index.json`) ;
   - nginx accepte un corps de 2 Mo : `client_max_body_size 2m;` dans le bloc `server` du site (1 Mo par défaut, ajouté le 2026-12-13), puis `nginx -t` et rechargement ;
   - `grep -E 'post_max_size|open_basedir' /etc/php/8.4/fpm/php.ini` (et non `php -i`, qui lit la configuration de la ligne de commande) : `post_max_size` d'au moins 2M (8M en place) ; si `open_basedir` est réglé, il doit inclure `/var/www/rapports-itoria` (pas réglé en place) ;
   - extensions `zlib` et `json` présentes (`php -m`).
6. Essais depuis votre poste (dans le dossier `serveur/` du dépôt) :
   ```sh
   curl -i https://launcher.magictiss.com/rapport/
   # attendu : 405

   curl -i -X POST -H 'Content-Type: application/json' --data-binary @/dev/null https://launcher.magictiss.com/rapport/
   # attendu : 415

   curl -i -X POST -H 'Content-Type: application/gzip' -H 'X-Itoria-Rapport: 1' --data-binary @exemple.json.gz https://launcher.magictiss.com/rapport/
   # attendu : 201 et {"code":"ITO-…","expire":"AAAA-MM-JJ"}

   curl -i -X POST -H 'Content-Type: application/gzip' -H 'X-Itoria-Rapport: 1' -H 'X-Itoria-Origine: auto-plantage' --data-binary @exemple-auto.json.gz https://launcher.magictiss.com/rapport/
   # attendu : 201 aussi (envoi automatique, origine « auto-plantage »)

   curl -i -X POST -H 'Content-Type: application/gzip' -H 'X-Itoria-Rapport: 1' --data-binary @exemple-auto.json.gz https://launcher.magictiss.com/rapport/
   # attendu : 400 (sans en-tête X-Itoria-Origine, l'envoi est annoncé manuel alors que le JSON dit « auto-plantage »)
   ```
   Puis, sur le serveur, `sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php` doit montrer les deux rapports avec `manuel` et `auto-plantage` dans la colonne « Origine ». Attention : l'ancien `index.php` ignore le champ `origine` et répond 201 lui aussi. La colonne « Origine », la ligne `Origine :` du rapport et le 400 du dernier essai prouvent que le nouveau fichier est bien déposé (ce dernier essai compte pour une requête illisible, sur 10 par heure).
   Pour voir les quotas séparés : renvoyer `exemple-auto.json.gz` **avec** l'en-tête `X-Itoria-Origine: auto-plantage` trois fois de plus (le 4e envoi automatique de l'heure reçoit 429), le renvoyer encore autant de fois que voulu (429 à chaque fois), puis `exemple.json.gz` une fois (201 : le quota manuel n'a pas bougé et les refus automatiques ne le bloquent pas).
   La barre oblique finale de `/rapport/` est obligatoire : sans elle, le serveur répond 301 vers `http://` et le POST devient un GET.
7. Proxy inverse (BunkerWeb termine TLS devant nginx) :
   - si l'essai 201 renvoie 413, ou si un pare-feu applicatif bloque le corps binaire, autoriser jusqu'à 2 Mo pour `/rapport/` sur le proxy ;
   - si nginx ne voyait que l'adresse du proxy dans `REMOTE_ADDR`, la limite « par source » deviendrait globale ; il faudrait alors mettre l'adresse du proxy dans `PROXIES_DE_CONFIANCE` en tête de `index.php` (la vraie source est lue dans le dernier élément de `X-Forwarded-For`). En place (2026-12-13) : nginx voit déjà la vraie adresse des joueurs grâce à son réglage `real_ip`, `PROXIES_DE_CONFIANCE` reste vide ;
   - le proxy doit laisser passer l'en-tête `X-Itoria-Origine` (comme `X-Itoria-Rapport`) : sinon chaque envoi automatique reçoit 400 et compte comme requête illisible. L'essai `exemple-auto.json.gz` avec l'en-tête (201 attendu) le vérifie ;
   - le proxy garde ses propres journaux d'accès : la fenêtre du launcher promet seulement que l'IP n'est pas dans le rapport ;
   - BunkerWeb remplace le corps des réponses d'erreur (400, 405, 413, 429, 503…) par sa propre page HTML : sans conséquence, le launcher ne lit que le code de réponse ;
   - BunkerWeb bannit une adresse qui cumule des réponses d'erreur en peu de temps, sur tous les sites : ne pas enchaîner les essais de quotas de l'étape 6 depuis la maison.
8. Supprimer les rapports d'essai (voir plus bas).

**À faire avant de fusionner la branche du launcher dans `master`** : sans ce dépôt et l'essai 201 réussi, les joueurs verraient « Réponse inattendue du serveur (erreur 404) ».

## Essai en local (sans toucher au serveur)

Avec PHP installé sur le poste (`brew install php`), depuis la racine du dépôt :

```sh
npm test                                  # ou seulement : node --test test/serveur-php.test.js
```

Les tests lancent `php -S` sur un port libre avec un dossier de rapports temporaire, et couvrent l'origine (en-tête et JSON), les quotas séparés, les refus qui ne débordent pas d'une sorte d'envoi sur l'autre, la réserve de stockage et l'outil. À la main :

```sh
mkdir -p ~/essai-rapports
ITORIA_RAPPORTS=~/essai-rapports php -S 127.0.0.1:8099 -t serveur &
curl -i -X POST -H 'Content-Type: application/gzip' -H 'X-Itoria-Rapport: 1' -H 'X-Itoria-Origine: auto-plantage' --data-binary @serveur/exemple-auto.json.gz http://127.0.0.1:8099/rapport/index.php
ITORIA_RAPPORTS=~/essai-rapports php serveur/outils/rapports.php --origine auto
kill %1; rm -r ~/essai-rapports
```

## Lire les rapports

Dans le conteneur `web`, on est connecté en root et `sudo` n'existe pas : remplacer `sudo -u www-data` par `runuser -u www-data --` (par exemple `runuser -u www-data -- php /var/www/rapports-itoria-outils/rapports.php`). Ne jamais lancer l'outil directement en root : un fichier réécrit (`index.jsonl`) appartiendrait à root et PHP-FPM ne pourrait plus y écrire.

Chemins absolus : les commandes marchent depuis n'importe quel dossier.

```sh
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php                         # 30 derniers rapports
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php --origine auto-plantage # 30 derniers rapports de cette origine
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php --origine auto          # les deux origines automatiques
sudo -u www-data php /var/www/rapports-itoria-outils/rapports.php --origine manuel        # seulement ceux du bouton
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

La liste a une colonne « Origine » (`manuel`, `auto-plantage`, `auto-partie` ; un rapport d'avant l'envoi automatique est affiché `manuel`). Le résumé commence par l'origine, puis donne : description et première exception du rapport de plantage, mods suspects, frame en cause d'un plantage de Java, nombre de lignes ERROR, FATAL et WARN, les 15 premières erreurs distinctes avec leur numéro de ligne, et les mods qui ne viennent pas du modpack (ajoutés, modifiés, manquants, désactivés).

## Données personnelles

- Les journaux sont anonymisés **dans le launcher** avant l'envoi (pseudo, identifiants, jetons, chemins, nom de l'ordinateur, chat, IP), le joueur voit exactement ce qui part et consent à chaque envoi manuel. Pour l'envoi automatique, l'accord est donné une fois dans le launcher (« Jamais », « Après un plantage », « Toujours ») ; l'origine du rapport dit lequel des deux chemins il a suivi.
- Restent possibles : des noms d'autres joueurs écrits par un mod hors chat (carte, chat vocal, Cobblemon) et des textes de jeu journalisés par un mod.
- Rétention : 30 jours, puis suppression automatique. Effacement plus tôt sur demande, avec le code (`--supprimer`) ; supprimer aussi toute copie extraite.
- Le règlement du Discord peut l'annoncer. La base légale RGPD n'a pas été étudiée *(à vérifier, ce n'est pas un avis juridique)*.

# Premier lancement et connexion

[Retour au sommaire](./index.md)

## 1. La petite fenêtre de démarrage

À chaque ouverture, le launcher affiche d'abord une petite fenêtre avec le logo d'Itoria et une anecdote sur le serveur.

En dessous, vous lisez ce que fait le launcher :

1. **Recherche de mise à jour...** : il vérifie s'il existe une nouvelle version du launcher.
2. **Démarrage du launcher** : tout va bien, la fenêtre principale s'ouvre.

![Capture : fenêtre de démarrage, « Recherche de mise à jour... »](images/demarrage-recherche-maj.png)

Si une nouvelle version existe, voir [Les mises à jour du launcher](./mises-a-jour.md).

Si un message d'erreur s'affiche avec **« Arrêt dans 5s »**, voir [Dépannage : au démarrage](./depannage.md#au-demarrage).

## 2. Se connecter avec un compte Microsoft

Pour jouer sur Itoria, il faut un **compte Microsoft** qui possède **Minecraft Java Edition**.

1. Sur l'écran **« Veuillez vous identifier afin de jouer. »**, cliquez sur **Connexion**.
2. Le message **« Veuillez patienter... »** s'affiche, puis une fenêtre de Microsoft s'ouvre.
3. Entrez l'adresse e-mail de votre compte Microsoft, puis votre mot de passe.
4. Si Microsoft vous le demande, entrez le code de sécurité reçu (téléphone, e-mail ou application).
5. La fenêtre de Microsoft se ferme toute seule et l'accueil du launcher s'affiche.

![Capture : écran de connexion du launcher avec le bouton Connexion](images/connexion-ecran.png)

![Capture : fenêtre de connexion Microsoft](images/connexion-microsoft.png)

**Votre mot de passe est tapé sur la page de Microsoft**, pas dans le launcher. Ne donnez jamais votre mot de passe à quelqu'un, même à un membre de l'équipe.

Une fois connecté, votre tête de joueur, votre pseudo et la mention **Compte Microsoft** apparaissent en bas à gauche de l'accueil.

### Si vous fermez la fenêtre de Microsoft

Rien n'est enregistré. Cliquez de nouveau sur **Connexion** pour recommencer.

<a id="connexion-refusee"></a>
### Si la connexion est refusée

Le launcher affiche une fenêtre **Connexion impossible** et n'enregistre pas le compte. Le message dit quoi faire :

- **« Ce compte Microsoft ne possède pas Minecraft Java Edition. »** : connectez-vous avec le compte qui a acheté le jeu.
- **« Microsoft a refusé la connexion à Minecraft. »** : c'est souvent un compte enfant qui demande l'accord d'un parent dans la famille Microsoft, ou un profil Xbox jamais créé. Connectez-vous une fois sur minecraft.net pour terminer la configuration, puis réessayez.
- **« Impossible de joindre les serveurs de Microsoft. »** : vérifiez votre connexion à Internet, puis réessayez.
<!-- à vérifier : messages testés en simulant les réponses de minecraft-java-core 4.2.5 (2026-12-02), pas avec un vrai compte sans Minecraft ni un vrai compte enfant. La lib ne lit pas XErr : un compte enfant arrive sans doute en erreur mcLogin, couverte par le même message « Microsoft a refusé… ». -->

Voir aussi [Dépannage : connexion et comptes](./depannage.md#connexion-comptes).

## 3. Les démarrages suivants

Le launcher se souvient de votre compte. Au démarrage, il renouvelle votre connexion : une fenêtre **Connexion** s'affiche un court instant avec le texte `Refresh account Type: Xbox | Username: <votre pseudo>`. Vous n'avez rien à faire.

Si Microsoft ne répond pas et que votre connexion a expiré, le launcher affiche **Reconnexion nécessaire** et vous demande de vous reconnecter : sans cela, le serveur refuserait la partie. Si la connexion a été révoquée (mot de passe changé, connexion trop ancienne), le launcher oublie aussi ce compte. S'il vous reste un autre compte, il passe dessus ; sinon, il affiche l'écran de connexion : vérifiez Internet, puis reconnectez-vous.

<a id="deuxieme-compte"></a>
## 4. Ajouter un deuxième compte

Vous pouvez enregistrer plusieurs comptes (par exemple pour un frère ou une sœur) :

1. Ouvrez les **paramètres** : cliquez sur la roue dentée, juste à droite du bouton **Signaler un problème**, en bas de la partie gauche de l'accueil.
2. Dans l'onglet **COMPTES**, cliquez sur **Ajouter un compte**.
3. Suivez les mêmes étapes qu'au point 2. Le bouton **annuler** vous ramène aux paramètres.

Pour changer de compte ou en supprimer un, voir [Les paramètres : Comptes](./parametres.md#comptes).

Après un changement de compte, le pseudo et la tête affichés en bas de l'accueil changent tout de suite.

## 5. Jouer sans compte Microsoft ?

Non. Le serveur Itoria demande un compte Microsoft (réglage du serveur au 2026-12-02).

Le launcher sait aussi afficher un écran **« Veuillez entrer votre pseudo »** pour un mode sans compte Microsoft, mais seulement si l'équipe l'active sur le serveur. Ce n'est pas le cas aujourd'hui.

<!-- à vérifier si l'équipe active un jour ce mode (« online »: false dans /config) : le pseudo doit faire au moins 3 caractères et ne pas contenir d'espace (messages « Votre pseudo doit faire au moins 3 caractères. » et « Votre pseudo ne doit pas contenir d'espaces. »). -->

## Et ensuite ?

Vous êtes connecté : passez à [Jouer](./jouer.md).

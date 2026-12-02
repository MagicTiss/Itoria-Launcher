// Itoria : contrôle d'un compte renvoyé par la connexion, et textes affichés au joueur. Partie sans DOM, testée avec node --test.

// Un compte n'est enregistré que s'il est complet : sans erreur, avec un pseudo et un identifiant.
function connexionValide(compte) {
    if (!compte || typeof compte !== 'object') return false
    if (compte.error) return false
    return typeof compte.name === 'string' && compte.name.length > 0
        && typeof compte.uuid === 'string' && compte.uuid.length > 0
}

const SANS_MINECRAFT = ['NO_MINECRAFT_ACCOUNT', 'NO_MINECRAFT_ENTITLEMENTS']

// Message lisible par un joueur pour une connexion refusée. La lib renvoie des codes et des textes en anglais (minecraft-java-core 4.2.5) :
// pour Microsoft, on ne les montre jamais. Attention, dans la lib, « ...mcLogin » peut écraser errorType par celui de l'API Minecraft.
function messageErreurConnexion(resultat) {
    const code = String(resultat?.error ?? '')
    const type = resultat?.errorType
    if (SANS_MINECRAFT.includes(code)) {
        return "Ce compte Microsoft ne possède pas Minecraft Java Edition. Connectez-vous avec le compte qui a acheté le jeu."
    }
    if (type === 'network') {
        return "Impossible de joindre les serveurs de Microsoft. Vérifiez votre connexion à Internet, puis réessayez."
    }
    if (type) {
        // Erreur Xbox ou Minecraft côté Microsoft : compte enfant, profil Xbox jamais créé, limite de requêtes…
        return "Microsoft a refusé la connexion à Minecraft. S'il s'agit d'un compte enfant, un parent doit autoriser le jeu dans la famille Microsoft. Sinon, connectez-vous une fois sur minecraft.net pour terminer la configuration du compte, puis réessayez."
    }
    // AZauth et compte local : la lib ou le serveur fournissent leur propre message.
    if (typeof resultat?.message === 'string' && resultat.message) return resultat.message
    return "La connexion a échoué. Réessayez dans quelques instants."
}

// Échec définitif d'un renouvellement : connexion révoquée ou expirée (invalid_grant), ou compte qui ne possède plus Minecraft.
// Pour AZauth et Mojang, toute erreur hors panne réseau.
function compteAOublier(resultat, typeCompte) {
    if (!resultat?.error) return false
    if (resultat.errorType === 'network') return false
    if (typeCompte === 'Xbox') {
        return resultat.error === 'invalid_grant' || SANS_MINECRAFT.includes(String(resultat.error))
    }
    return true
}

// Décision au démarrage quand le renouvellement d'un compte échoue (demande de l'utilisateur du 2026-12-02) :
// - 'oublier' : échec définitif, le compte est retiré ;
// - 'reconnecter' : Microsoft ne répond pas et le jeton est périmé. Garder le compte ferait partir le jeu avec une
//   session invalide (connexion au serveur impossible) : le compte est retiré et le joueur doit se reconnecter ;
// - 'garder' : Microsoft ne répond pas mais le jeton est encore valable, le jeu pourra se connecter au serveur.
function decisionRenouvellement(resultat, compte, maintenant = Date.now()) {
    const type = compte?.meta?.type
    if (!resultat?.error) return 'garder'
    if (compteAOublier(resultat, type)) return 'oublier'
    if (type === 'Xbox') return jetonAExpire(compte, maintenant) ? 'reconnecter' : 'garder'
    return 'garder'
}

// Jeton Minecraft d'un compte Microsoft périmé (ou à moins d'une minute de l'être) : à renouveler avant de lancer le jeu.
// Arrive quand le renouvellement du démarrage a échoué sur une panne passagère et que le compte a été gardé tel quel.
function jetonAExpire(compte, maintenant = Date.now(), margeMs = 60000) {
    if (compte?.meta?.type !== 'Xbox') return false
    const fin = Number(compte.meta.access_token_expires_in)
    if (!Number.isFinite(fin)) return true
    return maintenant >= fin - margeMs
}

// Texte sous le pseudo, sur l'accueil.
function typeDeCompte(compte) {
    const type = compte?.meta?.type
    if (type === 'Xbox') return 'Compte Microsoft'
    if (type === 'Mojang' && compte?.meta?.online === false) return 'Compte local'
    return 'Compte Minecraft'
}

// Compte à afficher au démarrage : celui choisi s'il existe encore, sinon le premier.
function compteAAfficher(comptes, idChoisi) {
    if (!Array.isArray(comptes) || !comptes.length) return null
    return comptes.find(compte => compte.ID == idChoisi) || comptes[0]
}

// Le bouton « Changer » n'accepte qu'un exécutable Java (java, javaw, java.exe, javaw.exe).
function estExecutableJava(chemin) {
    if (typeof chemin !== 'string' || !chemin) return false
    const nom = chemin.split(/[\\/]/).pop()
    return /^javaw?(\.exe)?$/i.test(nom)
}

module.exports = { connexionValide, messageErreurConnexion, compteAOublier, decisionRenouvellement, jetonAExpire, typeDeCompte, compteAAfficher, estExecutableJava }

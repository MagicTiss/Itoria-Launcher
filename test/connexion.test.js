// Tests de utils/connexion.js : comptes refusés, messages d'erreur, compte affiché, bouton Java « Changer ».
const test = require('node:test')
const assert = require('node:assert/strict')
const { connexionValide, messageErreurConnexion, compteAOublier, decisionRenouvellement, jetonAExpire, typeDeCompte, compteAAfficher, estExecutableJava } = require('../src/assets/js/utils/connexion.js')

const microsoft = { name: 'Joueur', uuid: 'abc123', access_token: 'x', meta: { type: 'Xbox', online: true } }
const local = { name: 'Joueur', uuid: 'def456', access_token: 'y', meta: { type: 'Mojang', online: false } }

test('un compte complet est accepté', () => {
    assert.equal(connexionValide(microsoft), true)
    assert.equal(connexionValide(local), true)
})

test('une connexion en erreur est refusée, même avec un pseudo', () => {
    assert.equal(connexionValide({ error: 'NO_MINECRAFT_ACCOUNT', errorType: 'mcLogin', refresh_token: 'r' }), false)
    assert.equal(connexionValide({ ...microsoft, error: true }), false)
    assert.equal(connexionValide({ error: 'network', errorType: 'network' }), false)
})

test('un résultat vide ou incomplet est refusé', () => {
    for (const valeur of [null, undefined, false, 'cancel', {}, { name: 'Joueur' }, { uuid: 'abc' }, { name: '', uuid: 'abc' }]) {
        assert.equal(connexionValide(valeur), false, JSON.stringify(valeur))
    }
})

test('messages en français selon le type d\'erreur', () => {
    assert.match(messageErreurConnexion({ error: 'NO_MINECRAFT_ACCOUNT', errorType: 'mcLogin' }), /ne possède pas Minecraft/)
    assert.match(messageErreurConnexion({ error: 'NO_MINECRAFT_ENTITLEMENTS', errorType: 'mcStore' }), /ne possède pas Minecraft/)
    assert.match(messageErreurConnexion({ error: 'fetch failed', errorType: 'network' }), /connexion à Internet/)
    assert.match(messageErreurConnexion({ error: 'x', errorType: 'xsts' }), /compte enfant/)
    assert.match(messageErreurConnexion({ error: 'invalid_grant', errorType: 'oauth2' }), /Microsoft a refusé/)
    // La lib écrase errorType par celui de l'API Minecraft (« ...mcLogin ») : jamais de texte anglais brut pour Microsoft.
    const refus = messageErreurConnexion({ error: 'Forbidden', errorType: 'FORBIDDEN', errorMessage: 'Invalid app registration', message: 'Forbidden' })
    assert.match(refus, /Microsoft a refusé/)
    assert.doesNotMatch(refus, /Invalid app|Forbidden/)
    assert.equal(messageErreurConnexion({ error: true, message: 'Pseudo invalide' }), 'Pseudo invalide')
    assert.match(messageErreurConnexion(undefined), /a échoué/)
})

test('démarrage : un compte Microsoft n\'est oublié que pour un échec définitif', () => {
    assert.equal(compteAOublier({ error: 'invalid_grant', errorType: 'oauth2' }, 'Xbox'), true)
    assert.equal(compteAOublier({ error: 'NO_MINECRAFT_ENTITLEMENTS', errorType: 'mcStore' }, 'Xbox'), true)
    assert.equal(compteAOublier({ error: 'fetch failed', errorType: 'network' }, 'Xbox'), false)
    assert.equal(compteAOublier({ error: 'TOO_MANY_REQUESTS', errorType: 'TOO_MANY_REQUESTS' }, 'Xbox'), false)
    assert.equal(compteAOublier({ error: 'x', errorType: 'xsts' }, 'Xbox'), false)
    assert.equal(compteAOublier({ error: 'getaddrinfo ENOTFOUND' }, 'Xbox'), false)
    assert.equal(compteAOublier({ error: 'unauthorized_client', errorType: 'oauth2' }, 'Xbox'), false)
    assert.equal(compteAOublier({ ...microsoft }, 'Xbox'), false)
})

test('démarrage : AZauth et Mojang oubliés sur erreur, sauf panne réseau', () => {
    assert.equal(compteAOublier({ error: true, message: 'Token invalide' }, 'AZauth'), true)
    assert.equal(compteAOublier({ error: 'x', errorType: 'network' }, 'AZauth'), false)
    assert.equal(compteAOublier({ error: true }, 'Mojang'), true)
})

test('démarrage : Microsoft ne répond pas → reconnexion si le jeton est périmé, sinon compte gardé', () => {
    const maintenant = 1_000_000_000
    const perime = { meta: { type: 'Xbox', access_token_expires_in: maintenant - 1000 } }
    const valable = { meta: { type: 'Xbox', access_token_expires_in: maintenant + 3_600_000 } }
    const panne = { error: 'Failed to fetch', errorType: 'network' }
    assert.equal(decisionRenouvellement(panne, perime, maintenant), 'reconnecter')
    assert.equal(decisionRenouvellement({ error: 'x', errorType: 'xsts' }, perime, maintenant), 'reconnecter')
    assert.equal(decisionRenouvellement(panne, valable, maintenant), 'garder')
    assert.equal(decisionRenouvellement({ error: 'getaddrinfo ENOTFOUND' }, valable, maintenant), 'garder')
    assert.equal(decisionRenouvellement({ error: 'invalid_grant', errorType: 'oauth2' }, valable, maintenant), 'oublier')
    assert.equal(decisionRenouvellement({ error: 'NO_MINECRAFT_ENTITLEMENTS', errorType: 'mcStore' }, perime, maintenant), 'oublier')
    assert.equal(decisionRenouvellement({ ...valable, name: 'J', uuid: 'u' }, perime, maintenant), 'garder')
    assert.equal(decisionRenouvellement({ error: true }, { meta: { type: 'AZauth' } }, maintenant), 'oublier')
    assert.equal(decisionRenouvellement(panne, { meta: { type: 'AZauth' } }, maintenant), 'garder')
})

test('jeton Microsoft à renouveler avant de lancer le jeu', () => {
    const maintenant = 1_000_000_000
    assert.equal(jetonAExpire({ meta: { type: 'Xbox', access_token_expires_in: maintenant + 3_600_000 } }, maintenant), false)
    assert.equal(jetonAExpire({ meta: { type: 'Xbox', access_token_expires_in: maintenant + 30_000 } }, maintenant), true)
    assert.equal(jetonAExpire({ meta: { type: 'Xbox', access_token_expires_in: maintenant - 1 } }, maintenant), true)
    assert.equal(jetonAExpire({ meta: { type: 'Xbox' } }, maintenant), true)
    assert.equal(jetonAExpire({ meta: { type: 'Mojang', online: false } }, maintenant), false)
    assert.equal(jetonAExpire({ meta: { type: 'AZauth' } }, maintenant), false)
    assert.equal(jetonAExpire(undefined, maintenant), false)
})

test('type de compte affiché sous le pseudo', () => {
    assert.equal(typeDeCompte(microsoft), 'Compte Microsoft')
    assert.equal(typeDeCompte(local), 'Compte local')
    assert.equal(typeDeCompte({ meta: { type: 'AZauth' } }), 'Compte Minecraft')
    // AZauth renvoie meta.online: false, mais ce n'est pas un compte local.
    assert.equal(typeDeCompte({ meta: { type: 'AZauth', online: false } }), 'Compte Minecraft')
})

test('compte affiché au démarrage : le choisi, sinon le premier', () => {
    const comptes = [{ ID: 1, name: 'A' }, { ID: 2, name: 'B' }]
    assert.equal(compteAAfficher(comptes, 2).name, 'B')
    assert.equal(compteAAfficher(comptes, '2').name, 'B')
    assert.equal(compteAAfficher(comptes, 9).name, 'A')
    assert.equal(compteAAfficher(comptes, null).name, 'A')
    assert.equal(compteAAfficher([], 1), null)
    assert.equal(compteAAfficher(undefined, 1), null)
})

test('bouton Java : seul un exécutable java ou javaw est accepté', () => {
    for (const chemin of ['/Library/Java/JavaVirtualMachines/jdk-21/Contents/Home/bin/java', 'C:\\Program Files\\Java\\bin\\javaw.exe', 'C:\\Java\\bin\\JAVA.EXE', '/usr/bin/javaw']) {
        assert.equal(estExecutableJava(chemin), true, chemin)
    }
    for (const chemin of ['/usr/bin/notjava', 'C:\\Java\\bin\\javac.exe', '/tmp/java.sh', '/tmp/java/', '', null]) {
        assert.equal(estExecutableJava(chemin), false, String(chemin))
    }
})

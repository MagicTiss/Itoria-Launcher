// Tests de utils/rapport-auto.js : accord donné une fois, décision après une partie, historique des codes,
// session en cours, et préparation d'un envoi automatique sans DOM (faux dossier d'instance temporaire).
// Aucun envoi réel : fetch simulé seulement.
const test = require('node:test')
const assert = require('node:assert/strict')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const zlib = require('node:zlib')
const A = require('../src/assets/js/utils/rapport-auto.js')
const R = require('../src/assets/js/utils/rapport.js')

const JOUR = 24 * 60 * 60 * 1000
const JETON = 'jeton-secret-du-test-123456'
const COMPTE = { ID: 1, name: 'Joueur_Test', uuid: '0123456789abcdef0123456789abcdef', access_token: JETON, meta: { type: 'Xbox' } }
const BLOC = { name: 'Itoria', loader: { loader_type: 'forge', loader_version: '47.3.0', minecraft_version: '1.20.1' }, status: { ip: 'jeu.exemple.net' } }
const SYSTEME = { userInfo: () => ({ username: 'alice' }), hostname: () => 'PC-ALICE', homedir: () => '/Users/alice' }

async function dossierTemporaire(t) {
    let dossier = await fsp.mkdtemp(path.join(os.tmpdir(), 'itoria-rapport-auto-'))
    t.after(() => fsp.rm(dossier, { recursive: true, force: true }))
    return dossier
}

async function ecrire(chemin, contenu, ageMs = 0) {
    await fsp.mkdir(path.dirname(chemin), { recursive: true })
    await fsp.writeFile(chemin, contenu)
    if (ageMs) {
        let date = new Date(Date.now() - ageMs)
        await fsp.utimes(chemin, date, date)
    }
}

// Faux dossier de données avec une instance « Itoria » : journal du jeu, partie précédente, plantage.
async function fausseInstance(t, { latest = true, precedent = true, plantage = true } = {}) {
    let racine = await dossierTemporaire(t)
    let instance = path.join(racine, 'instances', 'Itoria')
    await fsp.mkdir(instance, { recursive: true })
    if (latest) {
        await ecrire(path.join(instance, 'logs', 'latest.log'), [
            '[12:00:00] [main/INFO]: Setting user: Joueur_Test',
            `[12:00:01] [main/INFO]: --accessToken ${JETON}`,
            '[12:00:02] [main/INFO]: gameDir /Users/alice/jeux sur PC-ALICE',
            '[12:00:03] [Render thread/INFO]: [CHAT] <Joueur_Test> bonjour tout le monde',
            '[12:00:04] [main/ERROR]: Exception in thread "main" java.lang.NullPointerException'
        ].join('\n'))
    }
    if (precedent) await ecrire(path.join(instance, 'logs', '2026-12-01-1.log.gz'), zlib.gzipSync('[11:00:00] [main/INFO]: partie précédente'), 60 * 1000)
    if (plantage) await ecrire(path.join(instance, 'crash-reports', 'crash-2026-12-02_12.00.05-client.txt'), '---- Minecraft Crash Report ----\nDescription: Ticking entity\n')
    return racine
}

function donnees(racine, autres = {}) {
    return {
        dossierDonnees: racine, instance: 'Itoria', instances: [BLOC], comptes: [COMPTE], compte: COMPTE,
        configClient: { account_selected: 1, java_config: { java_memory: { min: 2, max: 4 } } },
        appData: '/Users/alice/Library/Application Support', urlLauncher: 'https://launcher.exemple.net', versionLauncher: '2.1.0',
        systeme: SYSTEME, env: { USER: 'alice' }, pause: async () => { }, ...autres
    }
}

function entree(code, autres = {}) {
    return { code, expire: '2026-12-31', instance: 'Itoria', date: '2026-12-02T10:00:00.000Z', origine: 'auto-plantage', ...autres }
}

test('accord : choix valides, absent ou invalide = pas encore répondu', () => {
    assert.deepEqual([...A.CHOIX], ['jamais', 'plantage', 'toujours'])
    for (let choix of A.CHOIX) {
        assert.ok(A.choixValide(choix))
        assert.equal(A.lireChoix({ rapport_auto: A.creerAccord(choix) }), choix)
    }
    for (let choix of [undefined, null, '', 'Toujours', 'oui', 1, true, {}, ['toujours']]) assert.ok(!A.choixValide(choix), String(choix))
    for (let config of [undefined, null, {}, { rapport_auto: null }, { rapport_auto: 'toujours' }, { rapport_auto: ['toujours'] },
        { rapport_auto: { choix: 'parfois', version: A.VERSION_ACCORD } }, { rapport_auto: { choix: 'toujours' } }]) {
        assert.equal(A.lireChoix(config), null, JSON.stringify(config))
    }
    assert.throws(() => A.creerAccord('parfois'))
})

test('accord : rangé avec sa date ISO et sa version ; une autre version fait reposer la question', () => {
    let accord = A.creerAccord('plantage', new Date('2026-12-02T10:00:00.000Z'))
    assert.deepEqual(accord, { choix: 'plantage', date: '2026-12-02T10:00:00.000Z', version: 1 })
    assert.equal(A.VERSION_ACCORD, 1)
    assert.equal(A.lireChoix({ rapport_auto: { ...accord, version: A.VERSION_ACCORD + 1 } }), null)
    assert.equal(A.lireChoix({ rapport_auto: { ...accord, version: '1' } }), null)
    assert.equal(A.lireChoix({ rapport_auto: accord }), 'plantage')
})

test('décision après une partie', () => {
    let attendu = {
        jamais: [null, null],
        plantage: ['auto-plantage', null],
        toujours: ['auto-plantage', 'auto-partie']
    }
    for (let [choix, [avecPlantage, sansPlantage]] of Object.entries(attendu)) {
        assert.equal(A.decider({ plantage: true, choix }), avecPlantage, `${choix} avec plantage`)
        assert.equal(A.decider({ plantage: false, choix }), sansPlantage, `${choix} sans plantage`)
    }
    // pas encore répondu ou choix abîmé : jamais d'envoi
    for (let choix of [null, undefined, 'oui', '']) {
        assert.equal(A.decider({ plantage: true, choix }), null)
        assert.equal(A.decider({ plantage: false, choix }), null)
    }
    assert.equal(A.decider(), null)
    for (let origine of A.ORIGINES_AUTO) assert.ok(R.ORIGINES.includes(origine))
})

test('fichiers d\'un envoi automatique : cochés par défaut, sans la partie précédente', () => {
    let debut = Date.parse('2026-12-02T10:00:00.000Z')
    let apres = '2026-12-02T10:30:00.000Z'
    let prepare = (id, coche, date = apres) => ({ fichier: { id, date }, coche })
    let ids = A.fichiersAuto([prepare('latest', true), prepare('precedent', true), prepare('plantage', false), prepare('java', true),
        prepare('console', true), prepare('synchro', true), prepare('infos', true)], debut)
    assert.deepEqual(ids, ['latest', 'java', 'console', 'synchro'])
    assert.deepEqual(A.fichiersAuto([prepare('precedent', true)], debut), [])
    assert.deepEqual(A.fichiersAuto(null, debut), [])
})

test('fichiers d\'un envoi automatique : un rapport de plantage ou un hs_err d\'avant la partie n\'est pas joint', () => {
    let debut = Date.parse('2026-12-02T10:00:00.000Z')
    let avant = '2026-11-29T10:00:00.000Z'
    let apres = '2026-12-02T10:30:00.000Z'
    let prepare = (id, date) => ({ fichier: { id, date }, coche: true })
    // vieux de 3 jours : cochés par la fenêtre (moins de 7 jours), mais pas de cette partie
    assert.deepEqual(A.fichiersAuto([prepare('latest', apres), prepare('plantage', avant), prepare('java', avant)], debut), ['latest'])
    assert.deepEqual(A.fichiersAuto([prepare('latest', apres), prepare('plantage', apres), prepare('java', avant)], debut), ['latest', 'plantage'])
    assert.deepEqual(A.fichiersAuto([prepare('latest', apres), prepare('plantage', avant), prepare('java', apres)], debut), ['latest', 'java'])
    // pile à l'heure du début : pas « plus récent », même règle que plantageDepuis
    assert.deepEqual(A.fichiersAuto([prepare('plantage', '2026-12-02T10:00:00.000Z')], debut), [])
    // les autres journaux ne dépendent pas de la date
    assert.deepEqual(A.fichiersAuto([prepare('latest', avant), prepare('console', avant), prepare('synchro', avant)], debut), ['latest', 'console', 'synchro'])
    // sans début valide : aucun des deux ne part
    for (let sans of [undefined, null, NaN, '2026-12-02', Infinity]) {
        assert.deepEqual(A.fichiersAuto([prepare('latest', apres), prepare('plantage', apres), prepare('java', apres)], sans), ['latest'], String(sans))
    }
})

test('envoi automatique : un vieux plantage ne part pas avec une partie normale, celui de la partie part', async t => {
    let racine = await fausseInstance(t, { precedent: false, plantage: false })
    let instance = path.join(racine, 'instances', 'Itoria')
    let debut = Date.now() - 60 * 1000
    await ecrire(path.join(instance, 'crash-reports', 'crash-2026-11-29_12.00.05-client.txt'), '---- Minecraft Crash Report ----\nDescription: vieux plantage\n', 3 * JOUR)
    await ecrire(path.join(instance, 'hs_err_pid123.log'), '#\n# A fatal error has been detected by the Java Runtime Environment:\n#\n', 3 * JOUR)
    // la fenêtre, elle, les propose encore cochés : c'est bien le tri automatique qui les écarte
    let inventaire = await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })
    assert.deepEqual(inventaire.fichiers.filter(f => f.coche).map(f => f.id), ['latest', 'plantage', 'java'])
    let partie = await A.preparerEnvoiAuto({ ...donnees(racine), origine: 'auto-partie', debut })
    assert.equal(partie.ok, true)
    assert.deepEqual(partie.rapport.fichiers.map(f => f.id), ['latest', 'infos'])
    assert.ok(!JSON.stringify(partie.rapport).includes('vieux plantage'))
    // un plantage pendant la partie : son rapport part, le vieux hs_err toujours pas
    await ecrire(path.join(instance, 'crash-reports', 'crash-2026-12-02_12.00.05-client.txt'), '---- Minecraft Crash Report ----\nDescription: plantage de la partie\n')
    let plantage = await A.preparerEnvoiAuto({ ...donnees(racine), origine: 'auto-plantage', debut })
    assert.equal(plantage.ok, true)
    assert.deepEqual(plantage.rapport.fichiers.map(f => f.id), ['latest', 'plantage', 'infos'])
    assert.ok(JSON.stringify(plantage.rapport).includes('plantage de la partie'))
    // sans début (appel abîmé) : aucun rapport de plantage ne part
    let sans = await A.preparerEnvoiAuto({ ...donnees(racine), origine: 'auto-plantage' })
    assert.deepEqual(sans.rapport.fichiers.map(f => f.id), ['latest', 'infos'])
})

test('envoi automatique : refusé si le compte de la partie n\'est plus dans la base', async t => {
    let racine = await fausseInstance(t, { precedent: false, plantage: false })
    await ecrire(path.join(racine, 'instances', 'Itoria', 'logs', 'latest.log'), [
        '[12:00:00] [main/INFO]: Setting user: Matis_Pro',
        '[12:00:05] [Server thread/INFO]: Loaded 12 advancements for Matis_Pro',
        '[12:00:06] [Server thread/INFO]: Player Matis_Pro data loaded, uuid 9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e'
    ].join('\n'))
    let appels = 0
    let fetchImpl = async () => { appels++ }
    // base sans aucun compte, puis base où il reste un autre compte : dans les deux cas rien ne part
    for (let comptes of [[], [COMPTE]]) {
        let resultat = await A.envoyerAuto({ ...donnees(racine, { comptes }), origine: 'auto-partie', debut: Date.now() - 1000, url: 'https://exemple.invalid/rapport/', fetchImpl })
        assert.deepEqual(resultat, { ok: false, raison: 'compte-inconnu' })
    }
    assert.equal(appels, 0)
    // avec le compte en base, le même journal part, sans pseudo ni UUID
    let compte = { ID: 2, name: 'Matis_Pro', uuid: '9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e', meta: { type: 'Xbox' } }
    let avec = await A.preparerEnvoiAuto({ ...donnees(racine, { comptes: [compte], compte, configClient: { account_selected: 2 } }), origine: 'auto-partie', debut: Date.now() - 1000 })
    assert.equal(avec.ok, true)
    let texte = JSON.stringify(avec.rapport)
    assert.ok(!texte.includes('Matis_Pro') && !texte.includes('9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e'))
    // fenêtre manuelle (relue par le joueur) : pas de refus, mais le pseudo est retiré partout
    let manuel = await R.preparerInstance(donnees(racine, { comptes: [] }))
    assert.equal(manuel.contexte.joueurInconnu, true)
    let journal = manuel.prepares.find(p => p.fichier.id === 'latest').fichier.contenu
    assert.ok(!journal.includes('Matis_Pro'))
    assert.match(journal, /advancements for <JOUEUR>/)
})

test('historique des codes : 10 au plus, le plus récent en tête, entrées invalides écartées', () => {
    let lettres = 'ABCDEFGHJKMN'
    let liste = []
    for (let lettre of lettres) liste = A.ajouterCode(liste, entree(`ITO-22222${lettre}`))
    assert.equal(liste.length, A.MAX_CODES)
    assert.equal(A.MAX_CODES, 10)
    assert.equal(liste[0].code, 'ITO-22222N')
    assert.equal(liste[9].code, 'ITO-22222C')
    assert.deepEqual(Object.keys(liste[0]), ['code', 'expire', 'instance', 'date', 'origine'])
    // même code : pas de doublon, il remonte en tête
    let encore = A.ajouterCode(liste, entree('ITO-22222C', { origine: 'auto-partie' }))
    assert.equal(encore.length, 10)
    assert.equal(encore[0].code, 'ITO-22222C')
    assert.equal(encore.filter(e => e.code === 'ITO-22222C').length, 1)
    // la liste d'origine n'est pas modifiée
    assert.equal(liste[0].code, 'ITO-22222N')
    // entrées invalides : ignorées, à l'ajout comme à la lecture
    for (let mauvaise of [null, {}, entree('ITO-123456'), entree('ITO-22222A', { expire: '31/12/2026' }), entree('ITO-22222A', { origine: 'manuel' }),
        entree('ITO-22222A', { date: 'hier' }), entree('ITO-22222A', { instance: 5 })]) {
        assert.deepEqual(A.ajouterCode([entree('ITO-22222B')], mauvaise), [entree('ITO-22222B')])
        assert.deepEqual(A.lireCodes({ rapports_auto_codes: [mauvaise, entree('ITO-22222B')] }), [entree('ITO-22222B')])
    }
    assert.deepEqual(A.lireCodes({}), [])
    assert.deepEqual(A.lireCodes({ rapports_auto_codes: 'x' }), [])
    assert.deepEqual(A.ajouterCode(undefined, entree('ITO-22222B', { autre: 'champ' })), [entree('ITO-22222B')])
})

test('session en cours : valide, comparée, refusée si abîmée', () => {
    let session = A.creerSession('Itoria', 1700000000000)
    assert.deepEqual(session, { instance: 'Itoria', debut: 1700000000000 })
    assert.deepEqual(A.lireSession({ rapport_session: session }), session)
    assert.ok(A.memeSession(session, { instance: 'Itoria', debut: 1700000000000 }))
    assert.ok(!A.memeSession(session, { instance: 'Itoria', debut: 1700000000001 }))
    assert.ok(!A.memeSession(session, null))
    for (let mauvaise of [null, 'x', [], { instance: '../x', debut: 1 }, { instance: 'Itoria' }, { instance: 'Itoria', debut: '12' }, { instance: 'Itoria', debut: 0 }]) {
        assert.equal(A.lireSession({ rapport_session: mauvaise }), null, JSON.stringify(mauvaise))
    }
    assert.equal(A.lireSession({}), null)
    assert.equal(A.creerSession('', 5), null)
})

test('préparation sans DOM (rapport.js) : même contenu que la fenêtre, origine « manuel » par défaut', async t => {
    let racine = await fausseInstance(t)
    let prepare = await R.preparerInstance(donnees(racine, { pause: null }))
    assert.equal(prepare.instance, 'Itoria')
    assert.deepEqual(prepare.prepares.map(p => p.fichier.id), ['latest', 'precedent', 'plantage'])
    assert.equal(prepare.bloc, BLOC)
    let selection = prepare.prepares.filter(p => p.coche).map(p => p.fichier.id)
    let { rapport, infos, retires } = R.assemblerRapport({
        prepares: prepare.prepares, selection, infosDonnees: prepare.infos, contexte: prepare.contexte,
        description: 'Le jeu plante, signé Joueur_Test', instance: prepare.instance, bloc: prepare.bloc, versionLauncher: '2.1.0'
    })
    assert.equal(rapport.v, 1)
    assert.equal(rapport.origine, 'manuel')
    assert.equal(rapport.minecraft, '1.20.1')
    assert.deepEqual(rapport.loader, { type: 'forge', version: '47.3.0' })
    assert.deepEqual(rapport.fichiers.map(f => f.id), ['latest', 'precedent', 'plantage', 'infos'])
    assert.deepEqual(retires, [])
    assert.equal(infos.fichier.id, 'infos')
    assert.ok(!rapport.description.includes('Joueur_Test'))
    assert.ok(rapport.remplacements.joueur >= 2)
    let texte = JSON.stringify(rapport)
    for (let secret of ['Joueur_Test', JETON, 'alice', 'PC-ALICE', 'bonjour tout le monde']) assert.ok(!texte.includes(secret), secret)
    // l'anonymisation par étapes donne exactement le même résultat
    let parEtapes = await R.preparerInstance(donnees(racine))
    assert.deepEqual(parEtapes.prepares.map(p => p.fichier.contenu), prepare.prepares.map(p => p.fichier.contenu))
    // origine inconnue : ramenée à « manuel »
    assert.equal(R.construireRapport({ origine: 'autre' }).origine, 'manuel')
    assert.equal(R.construireRapport({ origine: 'auto-partie' }).origine, 'auto-partie')
})

test('envoi automatique : origine présente, description vide, fichiers par défaut, rien de personnel', async t => {
    let racine = await fausseInstance(t)
    let tampon = { instance: 'Itoria', debut: Date.now(), lignes: [], octets: 0 }
    R.ajouterAuTampon(tampon, '[main/INFO]: Setting user: Joueur_Test\n')
    for (let origine of A.ORIGINES_AUTO) {
        let resultat = await A.preparerEnvoiAuto({ ...donnees(racine, { consoleTampon: tampon }), origine, debut: Date.now() - 60 * 1000 })
        assert.equal(resultat.ok, true, origine)
        let rapport = resultat.rapport
        assert.equal(rapport.origine, origine)
        assert.equal(rapport.v, 1)
        assert.equal(rapport.description, '')
        assert.equal(rapport.instance, 'Itoria')
        assert.deepEqual(rapport.fichiers.map(f => f.id), ['latest', 'plantage', 'console', 'infos'])
        assert.ok(Object.isFrozen(rapport))
        let fiche = rapport.fichiers.find(f => f.id === 'infos').contenu
        assert.ok(fiche.includes('(aucune)'))
        let texte = JSON.stringify(rapport)
        for (let secret of ['Joueur_Test', JETON, 'alice', 'PC-ALICE', 'bonjour tout le monde']) assert.ok(!texte.includes(secret), secret)
    }
})

test('envoi automatique : aucun journal = aucun envoi, origine inconnue refusée', async t => {
    let vide = await fausseInstance(t, { latest: false, precedent: false, plantage: false })
    let appels = 0
    let fetchImpl = async () => { appels++ }
    assert.deepEqual(await A.preparerEnvoiAuto({ ...donnees(vide), origine: 'auto-partie' }), { ok: false, raison: 'aucun-journal' })
    // seule la partie précédente existe : elle ne part pas en automatique, donc rien ne part
    let ancien = await fausseInstance(t, { latest: false, precedent: true, plantage: false })
    let resultat = await A.envoyerAuto({ ...donnees(ancien), origine: 'auto-plantage', url: 'https://exemple.invalid/rapport/', fetchImpl })
    assert.deepEqual(resultat, { ok: false, raison: 'aucun-journal' })
    // dossier absent, instance invalide
    assert.equal((await A.preparerEnvoiAuto({ ...donnees(path.join(vide, 'rien')), origine: 'auto-partie' })).raison, 'aucun-journal')
    assert.equal((await A.preparerEnvoiAuto({ ...donnees(vide, { instance: '../x' }), origine: 'auto-partie' })).raison, 'aucun-journal')
    let racine = await fausseInstance(t)
    for (let origine of ['manuel', undefined, 'autre']) {
        assert.deepEqual(await A.envoyerAuto({ ...donnees(racine), origine, url: 'https://exemple.invalid/rapport/', fetchImpl }), { ok: false, raison: 'origine' })
    }
    assert.deepEqual(await A.preparerEnvoiAuto(), { ok: false, raison: 'origine' })
    assert.equal(appels, 0)
})

test('envoi automatique : refusé si une valeur personnelle reste, sans rien envoyer', async t => {
    let racine = await fausseInstance(t)
    let anonymiseur = require('../src/assets/js/utils/anonymiser.js')
    let origine = anonymiseur.anonymiser
    // Anonymiseur défaillant : il laisse passer le texte tel quel. La vérification finale doit tout bloquer.
    anonymiseur.anonymiser = texte => ({ texte: String(texte ?? ''), compteurs: anonymiseur.compteursVides() })
    t.after(() => { anonymiseur.anonymiser = origine })
    let appels = 0
    let resultat = await A.envoyerAuto({ ...donnees(racine), origine: 'auto-plantage', url: 'https://exemple.invalid/rapport/', fetchImpl: async () => { appels++ } })
    assert.equal(resultat.ok, false)
    assert.equal(resultat.raison, 'restes')
    assert.ok(Array.isArray(resultat.categories) && resultat.categories.length >= 1)
    // seules des catégories sont renvoyées, jamais la valeur trouvée
    for (let categorie of resultat.categories) assert.match(categorie, /^[a-z-]{2,20}$/)
    assert.ok(!JSON.stringify(resultat).includes('Joueur_Test') && !JSON.stringify(resultat).includes(JETON))
    assert.equal(resultat.rapport, undefined)
    assert.equal(appels, 0)
})

test('envoi automatique : corps envoyé, entrée d\'historique, échecs sans exception', async t => {
    let racine = await fausseInstance(t)
    let recu = null
    let reponse = { status: 201, corps: '{"code":"ITO-K7MQ3P","expire":"2026-12-31"}' }
    let fetchImpl = async (url, options) => {
        recu = { url, options }
        return { status: reponse.status, text: async () => reponse.corps }
    }
    let base = { ...donnees(racine), url: 'https://exemple.invalid/rapport/', fetchImpl, maintenant: () => new Date('2026-12-02T10:00:00.000Z') }
    let resultat = await A.envoyerAuto({ ...base, origine: 'auto-plantage' })
    assert.deepEqual(resultat, { ok: true, entree: { code: 'ITO-K7MQ3P', expire: '2026-12-31', instance: 'Itoria', date: '2026-12-02T10:00:00.000Z', origine: 'auto-plantage' } })
    assert.deepEqual(A.ajouterCode([], resultat.entree), [resultat.entree])
    assert.equal(recu.url, 'https://exemple.invalid/rapport/')
    assert.equal(recu.options.method, 'POST')
    assert.equal(recu.options.headers['User-Agent'], 'Itoria-Launcher/2.1.0')
    // l'origine est aussi dans l'en-tête lu par le serveur avant la décompression, identique au JSON
    assert.equal(recu.options.headers['X-Itoria-Origine'], 'auto-plantage')
    await A.envoyerAuto({ ...base, origine: 'auto-partie' })
    assert.equal(recu.options.headers['X-Itoria-Origine'], 'auto-partie')
    assert.equal(JSON.parse(zlib.gunzipSync(recu.options.body).toString('utf8')).origine, 'auto-partie')
    await A.envoyerAuto({ ...base, origine: 'auto-plantage' })
    let envoye = JSON.parse(zlib.gunzipSync(recu.options.body).toString('utf8'))
    assert.equal(envoye.origine, 'auto-plantage')
    assert.equal(envoye.description, '')
    assert.equal(envoye.v, 1)
    assert.ok(!JSON.stringify(envoye).includes('Joueur_Test') && !JSON.stringify(envoye).includes(JETON))

    for (let [status, type] of [[429, 'trop-souvent'], [413, 'trop-gros'], [503, 'indisponible'], [500, 'inattendu']]) {
        reponse = { status, corps: '' }
        assert.deepEqual(await A.envoyerAuto({ ...base, origine: 'auto-partie' }), { ok: false, raison: 'envoi', type, statut: status })
    }
    // réseau coupé, http refusé : un résultat, jamais d'exception
    let coupe = await A.envoyerAuto({ ...base, origine: 'auto-partie', fetchImpl: async () => { throw new Error('ECONNREFUSED') } })
    assert.deepEqual(coupe, { ok: false, raison: 'envoi', type: 'reseau', statut: 0 })
    assert.equal((await A.envoyerAuto({ ...base, origine: 'auto-partie', url: 'http://exemple.invalid/rapport/' })).type, 'url')
    // préparation qui échoue (lecture de la base abîmée) : « erreur », sans exception
    let casse = await A.preparerEnvoiAuto({ ...donnees(racine), origine: 'auto-partie', pause: () => { throw new Error('panne') } })
    assert.deepEqual(casse, { ok: false, raison: 'erreur' })
})

test('pause des envois automatiques : après un 400, un 429 ou un 503, plus rien ne part seul jusqu\'à l\'heure suivante', async t => {
    let racine = await fausseInstance(t)
    let appels = 0
    let reponse = { status: 429, corps: '' }
    let fetchImpl = async () => {
        appels++
        return { status: reponse.status, text: async () => reponse.corps }
    }
    let instant = Date.parse('2026-12-02T10:20:00.000Z')
    let base = { ...donnees(racine), url: 'https://exemple.invalid/rapport/', fetchImpl, maintenant: () => new Date(instant) }
    // ce que fait l'accueil (home.js) après un envoi : ranger la fin de pause si le serveur a refusé
    let configClient = { ...base.configClient }
    let partie = async origine => {
        let resultat = await A.envoyerAuto({ ...base, configClient, origine })
        if (A.doitSuspendre(resultat)) configClient.rapport_auto_pause = A.finDePause(instant)
        return resultat
    }

    // fin de pause : le début de l'heure suivante
    assert.equal(A.finDePause(instant), Date.parse('2026-12-02T11:00:00.000Z'))
    assert.equal(A.finDePause(Date.parse('2026-12-02T10:59:59.999Z')), Date.parse('2026-12-02T11:00:00.000Z'))
    assert.equal(A.finDePause(Date.parse('2026-12-02T11:00:00.000Z')), Date.parse('2026-12-02T12:00:00.000Z'))

    // seuls 400, 429 et 503 suspendent ; ni un succès, ni un autre échec, ni un envoi bloqué avant le réseau
    for (let statut of [400, 429, 503]) assert.equal(A.doitSuspendre({ ok: false, raison: 'envoi', type: 'x', statut }), true)
    for (let resultat of [
        { ok: true, entree: {} }, { ok: false, raison: 'envoi', type: 'trop-gros', statut: 413 }, { ok: false, raison: 'envoi', type: 'inattendu', statut: 500 },
        { ok: false, raison: 'envoi', type: 'reseau', statut: 0 }, { ok: false, raison: 'restes', statut: 429 }, { ok: false, raison: 'pause' }, null, undefined
    ]) assert.equal(A.doitSuspendre(resultat), false, JSON.stringify(resultat))

    // pause absente, abîmée, passée ou trop lointaine (horloge changée) : rien n'est suspendu
    for (let valeur of [undefined, null, 'demain', NaN, Infinity, instant, instant - 1, instant + 3600001, {}]) {
        assert.equal(A.enPause({ rapport_auto_pause: valeur }, instant), false, String(valeur))
    }
    assert.equal(A.enPause(null, instant), false)
    assert.equal(A.enPause({ rapport_auto_pause: instant + 1 }, instant), true)
    assert.equal(A.enPause({ rapport_auto_pause: instant + 3600000 }, instant), true)

    for (let statut of [429, 503]) {
        delete configClient.rapport_auto_pause
        reponse = { status: statut, corps: '' }
        instant = Date.parse('2026-12-02T10:20:00.000Z')
        appels = 0
        // le refus du serveur ouvre la pause
        assert.equal((await partie('auto-partie')).statut, statut)
        assert.equal(appels, 1)
        assert.equal(configClient.rapport_auto_pause, Date.parse('2026-12-02T11:00:00.000Z'))
        // pendant la pause : rien n'est envoyé, ni après une partie ni après un plantage, même si le serveur accepterait
        reponse = { status: 201, corps: '{"code":"ITO-K7MQ3P","expire":"2026-12-31"}' }
        instant = Date.parse('2026-12-02T10:59:59.000Z')
        assert.deepEqual(await partie('auto-partie'), { ok: false, raison: 'pause' })
        assert.deepEqual(await partie('auto-plantage'), { ok: false, raison: 'pause' })
        assert.equal(appels, 1)
        // la fenêtre « Signaler un problème » ne lit pas la pause : son envoi part pendant ce temps
        let manuel = R.construireRapport({ launcher: '2.1.0', instance: 'Itoria', fichiers: [{ id: 'latest', libelle: 'Journal', contenu: 'x' }] })
        assert.deepEqual(await R.envoyerRapport(base.url, manuel, { fetchImpl, version: '2.1.0' }), { code: 'ITO-K7MQ3P', expire: '2026-12-31' })
        assert.equal(appels, 2)
        // à l'heure suivante, les envois automatiques reprennent
        instant = Date.parse('2026-12-02T11:00:00.000Z')
        assert.equal((await partie('auto-partie')).ok, true)
        assert.equal(appels, 3)
    }

    // les autres échecs n'ouvrent pas de pause
    delete configClient.rapport_auto_pause
    for (let status of [413, 500]) {
        reponse = { status, corps: '' }
        assert.equal((await partie('auto-partie')).ok, false)
        assert.equal(configClient.rapport_auto_pause, undefined, `statut ${status}`)
    }
    // un 400 (en-tête X-Itoria-Origine retiré par un proxy, par exemple) suspend aussi
    reponse = { status: 400, corps: '' }
    assert.equal((await partie('auto-partie')).ok, false)
    assert.ok(configClient.rapport_auto_pause > instant)
})

test('pause des envois automatiques : la fenêtre manuelle ne la lit ni ne l\'écrit, l\'accueil la range après un refus', async () => {
    let lire = nom => fsp.readFile(path.join(__dirname, '..', 'src', 'assets', 'js', nom), 'utf8')
    assert.ok(!(await lire('utils/fenetre-rapport.js')).includes('rapport_auto_pause'))
    assert.ok(!(await lire('utils/rapport.js')).includes('rapport_auto_pause'))
    let accueil = await lire('panels/home.js')
    assert.match(accueil, /if \(rapportAuto\.doitSuspendre\(resultat\)\) \{\s+await this\.db\.modifierData\('configClient', configClient => \{\s+configClient\.rapport_auto_pause = rapportAuto\.finDePause\(\)/)
})

// Texte de mots aléatoires (peu compressible), en lignes de journal courtes.
function motsAleatoires(octets) {
    let alea = require('node:crypto').randomBytes(octets)
    let lignes = []
    let ligne = '[12:00:00] [main/INFO]:'
    for (let i = 0; i < octets; i++) {
        ligne += i % 7 === 0 ? ' ' : String.fromCharCode(97 + alea[i] % 26)
        if (ligne.length >= 200) {
            lignes.push(ligne)
            ligne = '[12:00:00] [main/INFO]:'
        }
    }
    return lignes
}

test('envoi automatique trop gros : la sortie du jeu est retirée, le journal du jeu jamais', async t => {
    let racine = await fausseInstance(t, { precedent: false, plantage: false })
    await ecrire(path.join(racine, 'instances', 'Itoria', 'logs', 'latest.log'), motsAleatoires(1100 * 1024).join('\n'))
    let tampon = { instance: 'Itoria', debut: Date.now(), lignes: [], octets: 0 }
    for (let ligne of motsAleatoires(900 * 1024)) R.ajouterAuTampon(tampon, ligne + '\n')
    // Les deux ensemble dépassent la limite du serveur une fois compressés.
    let prepare = await R.preparerInstance(donnees(racine, { consoleTampon: tampon }))
    let complet = R.assemblerRapport({ prepares: prepare.prepares, selection: ['latest', 'console'], contexte: prepare.contexte, instance: 'Itoria' })
    assert.ok((await R.compresser(complet.rapport)).length > R.MAX_CORPS)

    let avec = await A.preparerEnvoiAuto({ ...donnees(racine, { consoleTampon: tampon }), origine: 'auto-partie' })
    assert.equal(avec.ok, true)
    let ids = avec.rapport.fichiers.map(f => f.id)
    assert.deepEqual(ids, ['latest', 'infos'])
    assert.ok((await R.compresser(avec.rapport)).length <= R.MAX_CORPS)
})

// Les deux tests suivants lisent les sources : le DOM et la base d'Electron ne se chargent pas sous node --test.
const SRC = path.join(__dirname, '..', 'src')

test('textes de l\'accord : aucune promesse de tout retirer, réserve sur les autres joueurs et l\'absence de relecture', async () => {
    let accueil = await fsp.readFile(path.join(SRC, 'panels', 'home.html'), 'utf8')
    let carte = accueil.slice(accueil.indexOf('accord-fond'))
    let parametres = await fsp.readFile(path.join(SRC, 'panels', 'settings.html'), 'utf8')
    let bloc = parametres.slice(parametres.indexOf('Envoi automatique des journaux'))
    assert.ok(carte.length > 500 && bloc.length > 500)
    for (let texte of [carte, bloc]) {
        assert.ok(!/tout retirer/i.test(texte))
        assert.ok(!/tout est anonymisé/i.test(texte))
        assert.ok(!/Ils sont anonymisés/i.test(texte))
        assert.match(texte, /S'il retrouve encore une de ces informations, rien n'est envoyé/i)
        assert.match(texte, /noms d'autres joueurs que le launcher ne sait pas toujours reconnaître/)
        assert.match(texte, /les envois automatiques ne sont pas relus avant de partir/)
    }
})

test('comptes (paramètres, connexion) : configClient n\'est jamais réécrit en entier après un appel réseau', async () => {
    let parametres = await fsp.readFile(path.join(SRC, 'assets', 'js', 'panels', 'settings.js'), 'utf8')
    let comptes = parametres.slice(parametres.indexOf('    accounts() {'), parametres.indexOf('    async setInstance('))
    assert.ok(comptes.length > 1000)
    assert.ok(!comptes.includes('updateData(\'configClient\''))
    assert.equal(comptes.match(/modifierData\('configClient'/g).length, 3)
    let connexion = await fsp.readFile(path.join(SRC, 'assets', 'js', 'panels', 'login.js'), 'utf8')
    let enregistrement = connexion.slice(connexion.indexOf('Même compte connecté une seconde fois'))
    assert.ok(enregistrement.length > 500)
    assert.ok(!enregistrement.includes('updateData(\'configClient\''))
    assert.match(enregistrement, /modifierData\('configClient'/)
})

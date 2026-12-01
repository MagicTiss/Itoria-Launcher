// Tests des entrées-sorties de synchro/synchro.js (cas 15 à 22 de la spécification).
// Tout se passe dans un dossier temporaire, avec un fetch simulé ou un serveur http local.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const crypto = require('node:crypto')
const s = require('../src/assets/js/synchro/synchro.js')

const sha1 = contenu => crypto.createHash('sha1').update(contenu).digest('hex')
const fetchDe = valeur => async () => ({ status: 200, json: async () => valeur })

function dossierTemporaire(t) {
    let dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'itoria-synchro-'))
    t.after(() => fs.rmSync(dossier, { recursive: true, force: true }))
    return dossier.replace(/\\/g, '/')
}

function ecrire(racine, fichiers) {
    for (let [chemin, contenu] of Object.entries(fichiers)) {
        fs.mkdirSync(path.dirname(`${racine}/${chemin}`), { recursive: true })
        fs.writeFileSync(`${racine}/${chemin}`, contenu)
    }
}

// Arborescence complète, contenu compris : { chemin: contenu en hexadécimal }.
function arbre(racine, relatif = '', resultat = {}) {
    if (!fs.existsSync(racine)) return resultat
    for (let entree of fs.readdirSync(racine, { withFileTypes: true })) {
        let chemin = relatif ? `${relatif}/${entree.name}` : entree.name
        if (entree.isDirectory()) arbre(`${racine}/${entree.name}`, chemin, resultat)
        else resultat[chemin] = fs.readFileSync(`${racine}/${entree.name}`).toString('hex')
    }
    return resultat
}

const lignes = fichier => fs.existsSync(fichier) ? fs.readFileSync(fichier, 'utf8').split('\n').filter(Boolean).map(ligne => JSON.parse(ligne)) : []

// Contenus servis par le « serveur » de test.
const SERVEUR = {
    'mods/a.jar': 'mod-a',
    'config/camera-client.toml': 'camera du serveur',
    'config/jei/jei.toml': 'jei du serveur',
    'config/implicite.toml': 'implicite du serveur',
    'options.txt': 'options du serveur'
}
const listeServie = (contenus = SERVEUR) => Object.entries(contenus).map(([chemin, contenu]) => ({
    path: chemin, hash: sha1(contenu), size: Buffer.byteLength(contenu), url: `http://serveur.test/files/${chemin}`
}))
const IGNORED = ['config', 'saves', 'options.txt']
const RULES = [
    { path: 'config/camera-client.toml', mode: 'imposed' },
    { path: 'config/jei/*', mode: 'default' }
]

function contexte(t, options = {}) {
    let { liste = listeServie(), fetchImpl } = options
    let rules = 'rules' in options ? options.rules : RULES
    let racine = dossierTemporaire(t)
    let bloc = { name: 'Itoria', url: 'http://serveur.test/files', verify: true, ignored: IGNORED, rules }
    let opt = {
        url: bloc.url, path: racine, instance: 'Itoria', verify: true, ignored: [...IGNORED],
        authenticator: { name: 'PseudoSecret', access_token: 'jeton-secret', uuid: 'uuid-secret' }
    }
    return {
        racine, bloc, opt,
        instance: `${racine}/instances/Itoria`,
        synchro: `${racine}/itoria-sync/Itoria`,
        etat: `${racine}/itoria-sync/Itoria/etat.json`,
        journal: `${racine}/itoria-sync/Itoria/journal.jsonl`,
        lancer: (autres = {}) => s.preparerLancement({
            opt, bloc, versionLauncher: '2.1.0', fetchImpl: fetchImpl || fetchDe(liste),
            maintenant: () => new Date(2026, 11, 1, 20, 14, 3), ...autres
        })
    }
}

test('15. chargerListe', async t => {
    let rejette = async (fetchImpl, options = {}) => {
        await assert.rejects(s.chargerListe('http://serveur.test/files', { fetchImpl, ...options }),
            erreur => erreur instanceof s.ErreurSynchro && erreur.code === 'injoignable' && erreur.message.length > 0)
    }
    await rejette(async () => ({ status: 500, json: async () => [] }))
    await rejette(async () => ({ status: 200, json: async () => { throw new SyntaxError('JSON invalide') } }))
    await rejette(fetchDe({ fichiers: [] }))
    await rejette(async () => { throw new TypeError('fetch failed') })
    // délai dépassé : un fetch qui respecte le signal, puis un qui l'ignore
    await rejette((url, { signal }) => new Promise((_, rejeter) => signal.addEventListener('abort', () => rejeter(signal.reason))), { delaiMs: 30 })
    await rejette(() => new Promise(resoudre => setTimeout(resoudre, 2000).unref()), { delaiMs: 30 })

    assert.deepEqual(await s.chargerListe('http://serveur.test/files', { fetchImpl: fetchDe([{ path: 'a' }]) }), [{ path: 'a' }])

    // avec le vrai fetch, sur un serveur http local
    let serveur = http.createServer((requete, reponse) => {
        if (requete.url === '/files') return reponse.end(JSON.stringify([{ path: 'mods/a.jar', hash: 'x', size: 1 }]))
        if (requete.url === '/html') return reponse.end('<html>')
        if (requete.url === '/lent') return
        reponse.statusCode = 404
        reponse.end('[]')
    })
    await new Promise(resoudre => serveur.listen(0, '127.0.0.1', resoudre))
    t.after(() => { serveur.closeAllConnections(); serveur.close() })
    let base = `http://127.0.0.1:${serveur.address().port}`
    assert.deepEqual(await s.chargerListe(`${base}/files`), [{ path: 'mods/a.jar', hash: 'x', size: 1 }])
    for (let chemin of ['/html', '/absent']) {
        await assert.rejects(s.chargerListe(base + chemin), erreur => erreur.code === 'injoignable')
    }
    await assert.rejects(s.chargerListe(`${base}/lent`, { delaiMs: 100 }), erreur => erreur.code === 'injoignable')
})

test('16a. installation neuve : aucune copie, écritures attendues', async t => {
    let c = contexte(t)
    let { opt, session } = await c.lancer()

    assert.ok(!fs.existsSync(`${c.synchro}/sauvegardes`))
    assert.ok(!fs.existsSync(c.instance))
    let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
    assert.equal(etat.v, 1)
    assert.equal(typeof etat.runEnCours, 'string')
    let attendues = etat.ecrituresAttendues.map(attendue => attendue.path).sort()
    // les imposés et les « par défaut », pas les mods
    assert.deepEqual(attendues, ['config/camera-client.toml', 'config/implicite.toml', 'config/jei/jei.toml', 'options.txt'])
    assert.equal(etat.ecrituresAttendues.find(a => a.path === 'options.txt').size, Buffer.byteLength(SERVEUR['options.txt']))

    // seul ignored change dans les options rendues à la lib
    assert.deepEqual(opt.ignored, [...IGNORED, 'config/jei/jei.toml'])
    assert.deepEqual({ ...opt, ignored: null }, { ...c.opt, ignored: null })
    assert.deepEqual(c.opt.ignored, IGNORED)

    let [debut] = lignes(c.journal)
    assert.equal(debut.type, 'debut')
    assert.equal(debut.run, etat.runEnCours)
    assert.equal(debut.launcher, '2.1.0')
    assert.equal(debut.instance, 'Itoria')
    assert.equal(debut.servis, 5)
    assert.equal(debut.regles, 2)
    assert.equal(debut.verify, true)
    assert.equal(debut.interrompuAvant, false)
    assert.deepEqual(debut.reparations, [])
    assert.equal(debut.prevus.deposes, 5)
    assert.deepEqual(debut.sauvegardes, { dossier: null, fichiers: [] })
    // aucune donnée de compte dans le journal ni dans l'état
    let ecrit = fs.readFileSync(c.journal, 'utf8') + fs.readFileSync(c.etat, 'utf8')
    for (let secret of ['PseudoSecret', 'jeton-secret', 'uuid-secret']) assert.ok(!ecrit.includes(secret))
    assert.equal(typeof session.avantJava, 'function')
})

test('16b. imposé modifié copié, « par défaut » et dossier ignoré intacts', async t => {
    let c = contexte(t)
    let joueur = {
        'mods/a.jar': 'mod-a',
        'mods/old.jar': 'vieux mod',
        'config/camera-client.toml': Buffer.from([0, 1, 2, 250, 251, 252, 10, 13]),
        'config/jei/jei.toml': 'jei du joueur, modifié',
        'config/implicite.toml': 'implicite du joueur',
        'config/perso.toml': 'réglage personnel',
        'saves/monde/level.dat': Buffer.from([9, 8, 7, 6]),
        'options.txt': 'options du joueur'
    }
    ecrire(c.instance, joueur)
    let avant = arbre(c.instance)

    let { opt } = await c.lancer()

    // la passe ne touche pas à l'instance
    assert.deepEqual(arbre(c.instance), avant)

    let sauvegardes = arbre(`${c.synchro}/sauvegardes`)
    assert.deepEqual(Object.keys(sauvegardes).sort(), [
        '2026-12-01_20-14-03/config/camera-client.toml',
        '2026-12-01_20-14-03/config/implicite.toml'
    ])
    // copie identique à l'octet
    assert.ok(fs.readFileSync(`${c.synchro}/sauvegardes/2026-12-01_20-14-03/config/camera-client.toml`).equals(joueur['config/camera-client.toml']))
    assert.equal(sauvegardes['2026-12-01_20-14-03/config/implicite.toml'], avant['config/implicite.toml'])

    // le « par défaut » modifié : pas de copie, mais son chemin exact part dans ignored
    assert.ok(opt.ignored.includes('config/jei/jei.toml'))
    assert.ok(!Object.keys(sauvegardes).some(chemin => chemin.includes('jei')))
    assert.ok(!Object.keys(sauvegardes).some(chemin => chemin.includes('options.txt') || chemin.includes('saves') || chemin.includes('mods')))
    // l'imposé n'est pas protégé de la lib, les entrées héritées sont toujours là
    assert.ok(!opt.ignored.includes('config/camera-client.toml'))
    for (let entree of IGNORED) assert.ok(opt.ignored.includes(entree))

    let debut = lignes(c.journal).at(-1)
    assert.equal(debut.type, 'debut')
    assert.deepEqual(debut.prevus.supprimes, ['mods/old.jar'])
    assert.deepEqual(debut.prevus.ecrases.sort(), ['config/camera-client.toml', 'config/implicite.toml'])
    assert.equal(debut.prevus.deposes, 0)
    assert.equal(debut.sauvegardes.dossier, '2026-12-01_20-14-03')
    assert.deepEqual(debut.sauvegardes.fichiers.sort(), ['config/camera-client.toml', 'config/implicite.toml'])

    // un dossier de sauvegarde déjà pris à la même seconde n'est pas réutilisé
    let d = contexte(t)
    ecrire(d.instance, { 'config/camera-client.toml': 'camera du joueur' })
    ecrire(d.synchro, { 'sauvegardes/2026-12-01_20-14-03/config/camera-client.toml': 'sauvegarde plus ancienne' })
    await d.lancer()
    assert.equal(fs.readFileSync(`${d.synchro}/sauvegardes/2026-12-01_20-14-03/config/camera-client.toml`, 'utf8'), 'sauvegarde plus ancienne')
    assert.equal(fs.readFileSync(`${d.synchro}/sauvegardes/2026-12-01_20-14-03-2/config/camera-client.toml`, 'utf8'), 'camera du joueur')
})

test('16c. hors ligne, liste vide avec verify, chemin sortant : rien ne change', async t => {
    let cas = [
        { nom: 'hors ligne', code: 'injoignable', fetchImpl: async () => { throw new TypeError('fetch failed') } },
        { nom: 'statut 503', code: 'injoignable', fetchImpl: async () => ({ status: 503, json: async () => [] }) },
        { nom: 'pas une liste', code: 'injoignable', fetchImpl: fetchDe({ erreur: 'x' }) },
        { nom: 'liste vide', code: 'vide', fetchImpl: fetchDe([]) },
        { nom: 'chemin sortant', code: 'chemin', fetchImpl: fetchDe([...listeServie(), { path: '../../../hors-instance.txt', hash: 'x', size: 1 }]) },
        { nom: 'chemin absolu', code: 'chemin', fetchImpl: fetchDe([{ path: '/etc/passwd', hash: 'x', size: 1 }]) }
    ]
    for (let avecEtat of [false, true]) {
        for (let { nom, code, fetchImpl } of cas) {
            let c = contexte(t, { fetchImpl })
            ecrire(c.instance, {
                'mods/a.jar': 'mod-a', 'mods/old.jar': 'vieux', 'config/camera-client.toml': 'camera du joueur',
                'config/jei/jei.toml': 'jei du joueur', 'options.txt': 'options du joueur'
            })
            if (avecEtat) {
                ecrire(c.synchro, {
                    'etat.json': JSON.stringify({
                        v: 1, runEnCours: 'run-interrompu', nombreServis: 5, servis: {},
                        ecrituresAttendues: [{ path: 'config/jei/jei.toml', size: 999 }]
                    })
                })
            }
            let instanceAvant = arbre(c.instance)
            let etatAvant = avecEtat ? fs.readFileSync(c.etat) : null

            await assert.rejects(c.lancer(), erreur => {
                assert.ok(erreur instanceof s.ErreurSynchro, nom)
                assert.equal(erreur.code, code, nom)
                assert.ok(erreur.message.length > 10, nom)
                return true
            })

            assert.deepEqual(arbre(c.instance), instanceAvant, nom)
            if (avecEtat) assert.ok(fs.readFileSync(c.etat).equals(etatAvant), nom)
            else assert.ok(!fs.existsSync(c.etat), nom)
            assert.ok(!fs.existsSync(`${c.synchro}/sauvegardes`), nom)
            assert.ok(!fs.existsSync(`${c.racine}/hors-instance.txt`), nom)
            let journal = lignes(c.journal)
            assert.equal(journal.length, 1, nom)
            assert.equal(journal[0].type, 'annule', nom)
            assert.equal(journal[0].raison, code, nom)
            assert.equal(typeof journal[0].run, 'string', nom)
        }
    }

    // url vide ou absente avec verify : la lib recevrait une liste vide et viderait l'instance
    for (let url of ['', undefined, null]) {
        let appels = 0
        let c = contexte(t, { fetchImpl: async () => { appels++; return { status: 200, json: async () => listeServie() } } })
        c.bloc.url = url
        c.opt.url = url
        ecrire(c.instance, { 'mods/a.jar': 'mod-a', 'config/perso.toml': 'x' })
        let avant = arbre(c.instance)
        await assert.rejects(c.lancer(), erreur => erreur instanceof s.ErreurSynchro && erreur.code === 'vide', String(url))
        assert.equal(appels, 0)
        assert.deepEqual(arbre(c.instance), avant)
        assert.ok(!fs.existsSync(c.etat))
        assert.deepEqual(lignes(c.journal).map(ligne => [ligne.type, ligne.raison]), [['annule', 'vide']])
        // sans verify, la lib ne supprime rien : accepté
        c.opt.verify = false
        c.bloc.verify = false
        assert.deepEqual((await c.lancer()).opt.ignored, IGNORED)
    }

    // une liste vide sans verify ne supprime rien : le lancement continue
    let c = contexte(t, { fetchImpl: fetchDe([]) })
    c.opt.verify = false
    c.bloc.verify = false
    let { opt } = await c.lancer()
    assert.deepEqual(opt.ignored, IGNORED)
})

test('16d. sans rules : ignored rendu à l\'identique', async t => {
    for (let rules of [undefined, null, [], 'config']) {
        let c = contexte(t, { rules })
        ecrire(c.instance, { 'mods/a.jar': 'mod-a', 'config/perso.toml': 'x', 'options.txt': 'joueur' })
        let { opt } = await c.lancer()
        assert.deepStrictEqual(opt.ignored, IGNORED)
    }
})

test('17. copie impossible : lancement annulé, aucune ligne debut', async t => {
    let c = contexte(t)
    ecrire(c.instance, { 'config/camera-client.toml': 'camera du joueur', 'mods/a.jar': 'mod-a' })
    // un fichier à la place du dossier des sauvegardes : la copie ne peut pas se faire
    ecrire(c.synchro, { 'sauvegardes': 'pas un dossier' })
    let avant = arbre(c.instance)

    await assert.rejects(c.lancer(), erreur => erreur instanceof s.ErreurSynchro && erreur.code === 'sauvegarde')

    assert.deepEqual(arbre(c.instance), avant)
    assert.ok(!fs.existsSync(c.etat))
    let journal = lignes(c.journal)
    assert.ok(!journal.some(ligne => ligne.type === 'debut'))
    assert.deepEqual(journal.map(ligne => [ligne.type, ligne.raison]), [['annule', 'sauvegarde']])
})

test('18. un imposé resté à la version précédente du serveur n\'est pas copié', async t => {
    for (let ancien of ['camera v1', 'ancienne camera!!']) {
        let c = contexte(t)
        // « ancienne camera!! » a la taille de la version servie : seul le sha1 peut trancher
        ecrire(c.instance, { 'config/camera-client.toml': ancien })
        ecrire(c.synchro, {
            'etat.json': JSON.stringify({
                v: 1, runEnCours: null, ecrituresAttendues: [], nombreServis: 5,
                servis: { 'config/camera-client.toml': { hash: sha1(ancien), size: Buffer.byteLength(ancien) } }
            })
        })
        await c.lancer()
        assert.ok(!fs.existsSync(`${c.synchro}/sauvegardes`), ancien)
        let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
        // la lib va quand même le réécrire
        assert.ok(etat.ecrituresAttendues.some(attendue => attendue.path === 'config/camera-client.toml'), ancien)
        assert.deepEqual(etat.servis, { 'config/camera-client.toml': { hash: sha1(ancien), size: Buffer.byteLength(ancien) } })
    }

    // même état, mais le joueur a modifié le fichier : copie
    let c = contexte(t)
    ecrire(c.instance, { 'config/camera-client.toml': 'camera v2' })
    ecrire(c.synchro, { 'etat.json': JSON.stringify({ v: 1, servis: { 'config/camera-client.toml': { hash: sha1('camera v1'), size: 9 } } }) })
    await c.lancer()
    assert.equal(fs.readFileSync(`${c.synchro}/sauvegardes/2026-12-01_20-14-03/config/camera-client.toml`, 'utf8'), 'camera v2')

    // fichier identique au serveur : ni copie ni écriture attendue
    let identique = contexte(t)
    ecrire(identique.instance, { 'config/camera-client.toml': SERVEUR['config/camera-client.toml'] })
    await identique.lancer()
    assert.ok(!fs.existsSync(`${identique.synchro}/sauvegardes`))
    let etat = JSON.parse(fs.readFileSync(identique.etat, 'utf8'))
    assert.ok(!etat.ecrituresAttendues.some(attendue => attendue.path === 'config/camera-client.toml'))
})

test('19. avantJava retire les écritures tronquées', async t => {
    let c = contexte(t)
    let { session } = await c.lancer()
    // la « lib » dépose : un fichier complet, un tronqué, un vide, et un qu'elle n'a pas pu écrire
    ecrire(c.instance, {
        'mods/a.jar': 'tronq',
        'config/camera-client.toml': SERVEUR['config/camera-client.toml'],
        'config/jei/jei.toml': 'jei du',
        'options.txt': ''
    })

    session.avantJava()
    assert.deepEqual(Object.keys(arbre(c.instance)).sort(), ['config/camera-client.toml', 'mods/a.jar'])
    // une seule fois : un fichier réécrit ensuite par le jeu n'est plus touché
    ecrire(c.instance, { 'options.txt': 'x' })
    session.avantJava()
    assert.ok(fs.existsSync(`${c.instance}/options.txt`))

    await session.terminer('lance')
    let fin = lignes(c.journal).at(-1)
    assert.equal(fin.type, 'fin')
    assert.equal(fin.etat, 'lance')
    assert.deepEqual(fin.incompletsSupprimes.sort(), ['config/jei/jei.toml', 'options.txt'])
    assert.deepEqual(fin.deposes.sort(), ['config/camera-client.toml', 'mods/a.jar', 'options.txt'])
    assert.equal(fin.total_deposes, 3)
    assert.deepEqual(fin.erreurs, [])
    let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
    assert.equal(etat.runEnCours, null)
    assert.deepEqual(etat.ecrituresAttendues, [])
    assert.equal(etat.nombreServis, 5)
    // Pour « Signaler un problème » : mods servis et empreinte de toute la liste, même sans règles.
    assert.deepEqual(Object.keys(etat.mods), ['mods/a.jar'])
    assert.equal(etat.empreinte.nombre, 5)
    assert.match(etat.empreinte.empreinte, /^[0-9a-f]{10}$/)
})

test('20. reprise après un lancement interrompu', async t => {
    let c = contexte(t)
    ecrire(c.instance, {
        'config/jei/jei.toml': 'tronq',                       // écriture de la lib interrompue
        'config/camera-client.toml': 'joueur v2',             // imposé modifié par le joueur depuis
        'options.txt': 'opt',                                 // ancien état sans `protege` : pas touché
        'config/implicite.toml': SERVEUR['config/implicite.toml'],   // écriture complète
        'config/perso.toml': 'réglage personnel',
        'mods/a.jar': 'mod-a'
    })
    ecrire(c.synchro, {
        'etat.json': JSON.stringify({
            v: 1, runEnCours: 'run-interrompu', nombreServis: 5, servis: {},
            ecrituresAttendues: [
                { path: 'config/jei/jei.toml', size: Buffer.byteLength(SERVEUR['config/jei/jei.toml']), protege: true },
                { path: 'config/implicite.toml', size: Buffer.byteLength(SERVEUR['config/implicite.toml']), protege: true },
                { path: 'config/camera-client.toml', size: Buffer.byteLength(SERVEUR['config/camera-client.toml']), protege: false },
                { path: 'options.txt', size: Buffer.byteLength(SERVEUR['options.txt']) },
                { path: 'config/absent.toml', size: 4, protege: true },
                { path: '../../hors.txt', size: 1, protege: true },
                { path: 'config/perso.toml', protege: true }
            ]
        })
    })
    ecrire(c.racine, { 'hors.txt': 'ne pas toucher' })

    await c.lancer()

    assert.deepEqual(Object.keys(arbre(c.instance)).sort(),
        ['config/camera-client.toml', 'config/implicite.toml', 'config/perso.toml', 'mods/a.jar', 'options.txt'])
    assert.equal(fs.readFileSync(`${c.racine}/hors.txt`, 'utf8'), 'ne pas toucher')
    // le fichier retiré a d'abord été copié
    assert.deepEqual(arbre(`${c.synchro}/reparations`), { '2026-12-01_20-14-03/config/jei/jei.toml': Buffer.from('tronq').toString('hex') })
    // l'imposé modifié n'est pas supprimé par la reprise : il est sauvegardé comme tout fichier du joueur
    assert.equal(fs.readFileSync(`${c.synchro}/sauvegardes/2026-12-01_20-14-03/config/camera-client.toml`, 'utf8'), 'joueur v2')
    let debut = lignes(c.journal).at(-1)
    assert.equal(debut.type, 'debut')
    assert.equal(debut.interrompuAvant, true)
    assert.deepEqual(debut.reparations, ['config/jei/jei.toml'])
    assert.equal(debut.reparationsDossier, '2026-12-01_20-14-03')
    // le fichier retiré sera redéposé par la lib
    let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
    assert.ok(etat.ecrituresAttendues.some(attendue => attendue.path === 'config/jei/jei.toml'))
    assert.notEqual(etat.runEnCours, 'run-interrompu')
})

test('21. terminer idempotent, journal avec rotation, état atomique', async t => {
    let c = contexte(t)
    ecrire(c.instance, { 'mods/a.jar': 'mod-a', 'mods/old.jar': 'vieux' })
    let { session } = await c.lancer()
    fs.rmSync(`${c.instance}/mods/old.jar`)
    session.avantJava()
    await Promise.all([session.terminer('lance'), session.terminer('lance'), session.terminer('erreur')])
    await session.terminer('lance')
    let journal = lignes(c.journal)
    assert.deepEqual(journal.map(ligne => ligne.type), ['debut', 'fin'])
    assert.deepEqual(journal[1].supprimes, ['mods/old.jar'])
    assert.equal(journal[1].run, journal[0].run)
    assert.ok(journal[1].duree_ms >= 0)
    assert.deepEqual(fs.readdirSync(c.synchro).sort(), ['etat.json', 'journal.jsonl'])

    // erreur de téléchargement non fatale : la lib lance quand même le jeu
    let d = contexte(t)
    let { session: session2 } = await d.lancer()
    session2.noterErreur({ error: 'téléchargement impossible' })
    await session2.terminer('erreur')
    let apresErreur = JSON.parse(fs.readFileSync(d.etat, 'utf8'))
    assert.equal(apresErreur.runEnCours, null)
    // Java n'a pas démarré : les écritures restent à contrôler au prochain lancement
    assert.ok(apresErreur.ecrituresAttendues.length > 0)
    session2.avantJava()
    await session2.terminer('lance')
    await session2.terminer('lance')
    let journal2 = lignes(d.journal)
    assert.deepEqual(journal2.map(ligne => ligne.type), ['debut', 'fin', 'lance-malgre-erreur'])
    assert.equal(journal2[1].etat, 'erreur')
    assert.deepEqual(journal2[1].erreurs, ['téléchargement impossible'])
    assert.deepEqual(JSON.parse(fs.readFileSync(d.etat, 'utf8')).ecrituresAttendues, [])

    // ajouterJournal : une ligne par appel, puis rotation au-delà de tailleMax
    let dossier = dossierTemporaire(t)
    let fichier = `${dossier}/sous/journal.jsonl`
    for (let i = 0; i < 3; i++) await s.ajouterJournal(fichier, { type: 'essai', i, texte: 'é\nà' })
    assert.deepEqual(lignes(fichier).map(ligne => ligne.i), [0, 1, 2])
    assert.equal(fs.readFileSync(fichier, 'utf8').split('\n').length, 4)
    await s.ajouterJournal(fichier, { type: 'essai', i: 3 }, 50)
    assert.deepEqual(lignes(fichier).map(ligne => ligne.i), [3])
    assert.deepEqual(lignes(`${dossier}/sous/journal.1.jsonl`).map(ligne => ligne.i), [0, 1, 2])
    await s.ajouterJournal(fichier, { type: 'essai', i: 4, remplissage: 'x'.repeat(60) }, 50)
    await s.ajouterJournal(fichier, { type: 'essai', i: 5 }, 50)
    assert.deepEqual(lignes(fichier).map(ligne => ligne.i), [5])
    assert.deepEqual(lignes(`${dossier}/sous/journal.1.jsonl`).map(ligne => ligne.i), [3, 4])
    assert.deepEqual(fs.readdirSync(`${dossier}/sous`).sort(), ['journal.1.jsonl', 'journal.jsonl'])

    // ecrireEtat : pas de .tmp résiduel, lecture illisible -> {}
    let etat = `${dossier}/etat/etat.json`
    await s.ecrireEtat(etat, { v: 1, runEnCours: 'a' })
    await s.ecrireEtat(etat, { v: 1, runEnCours: null })
    assert.deepEqual(fs.readdirSync(`${dossier}/etat`), ['etat.json'])
    assert.deepEqual(await s.lireEtat(etat), { v: 1, runEnCours: null })
    fs.writeFileSync(etat, '{"v":1, tronqu')
    assert.deepEqual(await s.lireEtat(etat), {})
    assert.deepEqual(await s.lireEtat(`${dossier}/absent.json`), {})
    fs.writeFileSync(etat, '[1]')
    assert.deepEqual(await s.lireEtat(etat), {})

    // purgerSauvegardes : 10 dossiers datés gardés, le reste n'est pas touché
    let sauvegardes = `${dossier}/sauvegardes`
    for (let i = 1; i <= 12; i++) ecrire(sauvegardes, { [`2026-11-${String(i).padStart(2, '0')}_10-00-00/config/a.toml`]: 'x' })
    ecrire(sauvegardes, { 'notes/a.txt': 'x', 'fichier.txt': 'x' })
    await s.purgerSauvegardes(sauvegardes)
    let restants = fs.readdirSync(sauvegardes).sort()
    assert.equal(restants.filter(nom => nom.startsWith('2026-')).length, 10)
    assert.ok(!restants.includes('2026-11-01_10-00-00') && !restants.includes('2026-11-02_10-00-00'))
    assert.ok(restants.includes('notes') && restants.includes('fichier.txt'))

    // copier : refuse de sortir de l'instance ou du dossier cible
    ecrire(dossier, { 'instance/config/a.toml': 'contenu', 'secret.txt': 'secret' })
    assert.deepEqual(await s.copier(`${dossier}/instance`, `${dossier}/cible`, ['config/a.toml']), ['config/a.toml'])
    assert.equal(fs.readFileSync(`${dossier}/cible/config/a.toml`, 'utf8'), 'contenu')
    await assert.rejects(s.copier(`${dossier}/instance`, `${dossier}/cible`, ['../secret.txt']))
    await assert.rejects(s.copier(`${dossier}/instance`, `${dossier}/cible`, ['..']))
    // un nom qui commence par « .. » n'est pas un chemin sortant
    ecrire(dossier, { 'instance/..cache': 'cache', 'instance/config/..b': 'b' })
    assert.deepEqual(await s.copier(`${dossier}/instance`, `${dossier}/cible`, ['..cache', 'config/..b']), ['..cache', 'config/..b'])
    assert.equal(fs.readFileSync(`${dossier}/cible/..cache`, 'utf8'), 'cache')
    assert.ok(!fs.existsSync(`${dossier}/secret.txt.copie`) && !fs.existsSync(`${dossier}/cible/../cible/secret.txt`))
    assert.equal(await s.sha1Fichier(`${dossier}/secret.txt`), sha1('secret'))
})

test('22. un lien symbolique n\'est ni suivi ni listé', async t => {
    let racine = dossierTemporaire(t)
    let instance = `${racine}/instances/Itoria`
    ecrire(instance, { 'mods/a.jar': 'mod-a', 'config/sub/b.toml': 'bb', 'saves/monde/level.dat': 'x', 'logs/latest.log': 'x' })
    ecrire(racine, { 'ailleurs/secret.txt': 'secret', 'ailleurs/sub/autre.txt': 'x' })
    try {
        fs.symlinkSync(`${racine}/ailleurs`, `${instance}/lien-dossier`, 'dir')
        fs.symlinkSync(`${racine}/ailleurs/secret.txt`, `${instance}/config/lien-fichier.txt`, 'file')
    } catch (erreur) {
        // Windows sans le droit de créer des liens symboliques
        if (erreur.code === 'EPERM') return t.skip('liens symboliques non autorisés sur cette machine')
        throw erreur
    }

    let liensVus = []
    let photo = await s.photographier(instance, ['saves', 'logs'], liensVus)
    assert.deepEqual(liensVus.sort(), ['config/lien-fichier.txt', 'lien-dossier'])
    assert.deepEqual([...photo.keys()].sort(), ['config/sub/b.toml', 'mods/a.jar'])
    assert.equal(photo.get('mods/a.jar').size, 5)
    assert.equal(typeof photo.get('mods/a.jar').mtimeMs, 'number')
    assert.equal((await s.photographier(`${racine}/absent`)).size, 0)

    // dans un lancement complet : le lien n'est ni sauvegardé ni prévu à la suppression
    let c = contexte(t)
    ecrire(c.instance, { 'mods/a.jar': 'mod-a' })
    ecrire(c.racine, { 'ailleurs/secret.txt': 'secret' })
    fs.symlinkSync(`${c.racine}/ailleurs`, `${c.instance}/config`, 'dir')
    await c.lancer()
    let debut = lignes(c.journal).at(-1)
    assert.deepEqual(debut.prevus.supprimes, [])
    assert.ok(!fs.existsSync(`${c.synchro}/sauvegardes`))
    assert.equal(fs.readFileSync(`${c.racine}/ailleurs/secret.txt`, 'utf8'), 'secret')
})

const erreurCode = code => Object.assign(new Error(`${code} simulé`), { code })

test('26. erreur avant Java : un imposé modifié entre deux lancements est copié, jamais supprimé', async t => {
    let c = contexte(t)
    ecrire(c.instance, { 'config/camera-client.toml': 'joueur v1', 'mods/a.jar': 'mod-a' })
    let { session } = await c.lancer()
    // la lib échoue avant d'écrire (manifeste injoignable) : pas d'avantJava
    await session.terminer('erreur')
    assert.ok(JSON.parse(fs.readFileSync(c.etat, 'utf8')).ecrituresAttendues.some(a => a.path === 'config/camera-client.toml'))

    ecrire(c.instance, { 'config/camera-client.toml': 'joueur v2, plus long' })
    await c.lancer()
    assert.equal(fs.readFileSync(`${c.instance}/config/camera-client.toml`, 'utf8'), 'joueur v2, plus long')
    assert.equal(fs.readFileSync(`${c.synchro}/sauvegardes/2026-12-01_20-14-03/config/camera-client.toml`, 'utf8'), 'joueur v1')
    assert.equal(fs.readFileSync(`${c.synchro}/sauvegardes/2026-12-01_20-14-03-2/config/camera-client.toml`, 'utf8'), 'joueur v2, plus long')
    let debut = lignes(c.journal).at(-1)
    assert.deepEqual(debut.reparations, [])
    assert.ok(!fs.existsSync(`${c.synchro}/reparations`))
})

test('27. Java lancé mais état impossible à renommer : les réglages faits en jeu ne sont pas supprimés', async t => {
    let jei = SERVEUR['config/jei/jei.toml']

    // a) le renommage échoue : avantJava écrit quand même l'état effacé, de façon synchrone
    let c = contexte(t)
    let { session } = await c.lancer()
    ecrire(c.instance, { 'config/jei/jei.toml': jei })
    let renommage = t.mock.method(fs, 'renameSync', () => { throw erreurCode('EPERM') })
    session.avantJava()
    renommage.mock.restore()
    let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
    assert.equal(etat.runEnCours, null)
    assert.deepEqual(etat.ecrituresAttendues, [])
    assert.ok(!fs.existsSync(`${c.etat}.tmp`))
    await session.terminer('lance')

    // b) plus aucune écriture de l'état ne passe : un marqueur interdit la réparation au lancement suivant
    let d = contexte(t)
    let { session: session2 } = await d.lancer()
    ecrire(d.instance, { 'config/jei/jei.toml': jei })
    let ecritureReelle = fs.writeFileSync
    let mocks = [
        t.mock.method(fs, 'renameSync', () => { throw erreurCode('EPERM') }),
        t.mock.method(fs, 'writeFileSync', (fichier, ...reste) => {
            if (String(fichier).includes('etat.json')) throw erreurCode('EPERM')
            return ecritureReelle(fichier, ...reste)
        }),
        t.mock.method(fs.promises, 'rename', async () => { throw erreurCode('EPERM') }),
        t.mock.method(console, 'error', () => { })
    ]
    session2.avantJava()
    await session2.terminer('lance')
    for (let mock of mocks) mock.mock.restore()
    let reste = JSON.parse(fs.readFileSync(d.etat, 'utf8'))
    assert.equal(typeof reste.runEnCours, 'string')
    assert.ok(reste.ecrituresAttendues.some(attendue => attendue.path === 'config/jei/jei.toml' && attendue.protege))
    assert.equal(fs.readFileSync(`${d.synchro}/java-lance`, 'utf8'), reste.runEnCours)

    // le joueur règle le fichier en jeu : sa taille change
    ecrire(d.instance, { 'config/jei/jei.toml': 'réglé en jeu par le joueur' })
    await d.lancer()
    assert.equal(fs.readFileSync(`${d.instance}/config/jei/jei.toml`, 'utf8'), 'réglé en jeu par le joueur')
    let debut = lignes(d.journal).at(-1)
    assert.equal(debut.type, 'debut')
    assert.deepEqual(debut.reparations, [])
    assert.equal(debut.interrompuAvant, false)
    assert.ok(!fs.existsSync(`${d.synchro}/java-lance`))
    assert.ok(!fs.existsSync(`${d.synchro}/reparations`))

    // c) même sans marqueur (launcher tué), la reprise copie avant de retirer : rien n'est perdu
    let e = contexte(t)
    await e.lancer()
    ecrire(e.instance, { 'config/jei/jei.toml': 'contenu de taille différente' })
    await e.lancer()
    assert.ok(!fs.existsSync(`${e.instance}/config/jei/jei.toml`))
    assert.equal(fs.readFileSync(`${e.synchro}/reparations/2026-12-01_20-14-03/config/jei/jei.toml`, 'utf8'), 'contenu de taille différente')
    assert.equal(lignes(e.journal).at(-1).interrompuAvant, true)
})

test('28. un imposé tout juste déposé n\'est pas copié à la mise à jour suivante du serveur', async t => {
    for (let v2 of ['camera du serveur, version 2', 'camera du SERVEUR']) {
        let c = contexte(t)
        ecrire(c.instance, { 'mods/a.jar': 'mod-a' })
        let { session } = await c.lancer()
        // la lib dépose la version 1 du serveur
        ecrire(c.instance, { 'config/camera-client.toml': SERVEUR['config/camera-client.toml'], 'config/implicite.toml': SERVEUR['config/implicite.toml'] })
        session.avantJava()
        await session.terminer('lance')
        let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
        assert.deepEqual(Object.keys(etat.servis).sort(), ['config/camera-client.toml', 'config/implicite.toml'])
        assert.deepEqual(etat.servis['config/camera-client.toml'], {
            hash: sha1(SERVEUR['config/camera-client.toml']), size: Buffer.byteLength(SERVEUR['config/camera-client.toml'])
        })

        // le serveur publie une version 2 (taille différente, puis même taille)
        await c.lancer({ fetchImpl: fetchDe(listeServie({ ...SERVEUR, 'config/camera-client.toml': v2 })) })
        assert.ok(!fs.existsSync(`${c.synchro}/sauvegardes`), v2)
        assert.deepEqual(lignes(c.journal).at(-1).prevus.ecrases, ['config/camera-client.toml'])
    }
})

test('29. dossier lié : ni écrasement sans copie, ni suppression hors de l\'instance', async t => {
    let c = contexte(t, { rules: [...RULES, { path: 'XaeroWaypoints', mode: 'ignored' }] })
    ecrire(c.instance, { 'mods/a.jar': 'mod-a' })
    ecrire(c.racine, {
        'partage-config/camera-client.toml': 'camera du joueur', 'partage-config/perso.toml': 'perso',
        'partage-points/points.txt': 'points'
    })
    try {
        fs.symlinkSync(`${c.racine}/partage-config`, `${c.instance}/config`, 'dir')
        fs.symlinkSync(`${c.racine}/partage-points`, `${c.instance}/XaeroWaypoints`, 'dir')
    } catch (erreur) {
        if (erreur.code === 'EPERM') return t.skip('liens symboliques non autorisés sur cette machine')
        throw erreur
    }
    let partageAvant = arbre(`${c.racine}/partage-config`)

    let { opt, session } = await c.lancer()
    // chemin exact dans ignored : la lib n'écrasera pas le fichier réel du joueur ; le lien visé par une règle est protégé
    for (let chemin of ['config/camera-client.toml', 'config/implicite.toml', 'config/jei/jei.toml', 'XaeroWaypoints']) {
        assert.ok(opt.ignored.includes(chemin), chemin)
    }
    let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
    assert.deepEqual(etat.ecrituresAttendues.map(attendue => attendue.path), ['options.txt'])
    assert.ok(lignes(c.journal).at(-1).avertissements.some(texte => texte.includes('lien symbolique')))

    // même si une écriture attendue visait un chemin derrière le lien, avantJava ne supprime pas à travers
    session.attendues.push({ path: 'config/camera-client.toml', size: 999, protege: true })
    session.avantJava()
    assert.deepEqual(arbre(`${c.racine}/partage-config`), partageAvant)
    assert.deepEqual(session.incompletsSupprimes, [])
    assert.ok(session.erreurs.some(texte => texte.includes('derrière un lien')))
    await session.terminer('lance')

    // la reprise non plus
    let etatForge = { v: 1, runEnCours: 'run-tue', servis: {}, nombreServis: 5, ecrituresAttendues: [{ path: 'config/camera-client.toml', size: 999, protege: true }] }
    fs.writeFileSync(c.etat, JSON.stringify(etatForge))
    await c.lancer()
    assert.deepEqual(arbre(`${c.racine}/partage-config`), partageAvant)
    let debut = lignes(c.journal).at(-1)
    assert.deepEqual(debut.reparations, [])
    assert.ok(debut.avertissements.some(texte => texte.includes('derrière un lien')))
    assert.equal(fs.readFileSync(`${c.racine}/partage-points/points.txt`, 'utf8'), 'points')
})

test('30. horloge revenue en arrière : la sauvegarde du lancement en cours n\'est pas purgée', async t => {
    let c = contexte(t)
    ecrire(c.instance, { 'config/camera-client.toml': 'camera du joueur' })
    for (let i = 1; i <= 10; i++) ecrire(c.synchro, { [`sauvegardes/2026-11-${String(i).padStart(2, '0')}_10-00-00/config/a.toml`]: 'x' })
    await c.lancer({ maintenant: () => new Date(2020, 0, 1, 12, 0, 0) })
    let dossiers = fs.readdirSync(`${c.synchro}/sauvegardes`).sort()
    assert.equal(dossiers.length, 10)
    assert.equal(dossiers[0], '2020-01-01_12-00-00')
    assert.equal(fs.readFileSync(`${c.synchro}/sauvegardes/2020-01-01_12-00-00/config/camera-client.toml`, 'utf8'), 'camera du joueur')
    assert.ok(!dossiers.includes('2026-11-01_10-00-00'))
    assert.equal(lignes(c.journal).at(-1).sauvegardes.dossier, '2020-01-01_12-00-00')
})

test('31. erreurLibFatale et ordre des écouteurs dans home.js', () => {
    // erreurs fatales de la lib : un objet avec `error` ; le Downloader émet l'exception brute d'un fichier
    assert.equal(s.erreurLibFatale({ error: 'Authenticator not found' }), true)
    assert.equal(s.erreurLibFatale({ error: { message: 'x' } }), true)
    assert.equal(s.erreurLibFatale(new TypeError('fetch failed')), false)
    assert.equal(s.erreurLibFatale(new DOMException('aborted', 'AbortError')), false)
    assert.equal(s.erreurLibFatale('texte'), false)
    assert.equal(s.erreurLibFatale(null), false)

    // home.js : tous les écouteurs sont posés avant launch.Launch(opt), et une erreur non fatale ne rend pas le verrou
    let source = fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'js', 'panels', 'home.js'), 'utf8')
    let appel = source.indexOf('launch.Launch(opt);')
    assert.ok(appel > 0)
    assert.equal(source.indexOf('launch.Launch(opt);', appel + 1), -1)
    assert.ok(source.lastIndexOf('launch.on(') < appel)
    let ecouteur = source.slice(source.indexOf("launch.on('error'"), appel)
    assert.ok(ecouteur.indexOf('if (!erreurLibFatale(err))') > 0)
    assert.ok(ecouteur.indexOf('if (!erreurLibFatale(err))') < ecouteur.indexOf('retablir()'))
    assert.equal(ecouteur.split('retablir()').length, 2)
})

test('35. un imposé que le jeu réécrit à chaque partie n\'est copié qu\'une fois : la copie du joueur reste dans la rotation', async t => {
    // config dans ignored, sans clé rules : config/implicite.toml est imposé implicitement.
    let c = contexte(t, { rules: undefined })
    let reecritParLeMod = 'implicite, reformaté par le mod au chargement'
    ecrire(c.instance, {
        'mods/a.jar': 'mod-a',
        'config/implicite.toml': reecritParLeMod,
        'config/camera-client.toml': 'camera réglée par le joueur',
        'config/jei/jei.toml': SERVEUR['config/jei/jei.toml'],
        'options.txt': 'options du joueur'
    })
    let dossiers = () => fs.existsSync(`${c.synchro}/sauvegardes`) ? fs.readdirSync(`${c.synchro}/sauvegardes`).sort() : []
    // Une partie : la passe, puis la lib remet les fichiers servis, Java démarre, et le mod réécrit son fichier.
    let partie = async numero => {
        let { session } = await c.lancer({ maintenant: () => new Date(2026, 11, numero, 20, 0, 0) })
        ecrire(c.instance, { 'config/implicite.toml': SERVEUR['config/implicite.toml'], 'config/camera-client.toml': SERVEUR['config/camera-client.toml'] })
        session.avantJava()
        await session.terminer('lance')
        ecrire(c.instance, { 'config/implicite.toml': reecritParLeMod })
    }

    await partie(1)
    assert.deepEqual(dossiers(), ['2026-12-01_20-00-00'])
    let copieJoueur = `${c.synchro}/sauvegardes/2026-12-01_20-00-00/config/camera-client.toml`
    assert.equal(fs.readFileSync(copieJoueur, 'utf8'), 'camera réglée par le joueur')
    let etat = JSON.parse(fs.readFileSync(c.etat, 'utf8'))
    assert.deepEqual(etat.copies['config/implicite.toml'], { sha1: sha1(reecritParLeMod), dossier: '2026-12-01_20-00-00', fichier: 'config/implicite.toml' })

    // 12 parties de plus : le fichier du mod est identique à sa dernière copie, aucun nouveau dossier
    for (let numero = 2; numero <= 13; numero++) await partie(numero)
    assert.deepEqual(dossiers(), ['2026-12-01_20-00-00'])
    assert.equal(fs.readFileSync(copieJoueur, 'utf8'), 'camera réglée par le joueur')
    assert.deepEqual(lignes(c.journal).filter(ligne => ligne.type === 'debut').at(-1).sauvegardes, { dossier: null, fichiers: [] })
    // l'état garde la trace de la copie d'un lancement à l'autre
    assert.equal(JSON.parse(fs.readFileSync(c.etat, 'utf8')).copies['config/implicite.toml'].dossier, '2026-12-01_20-00-00')

    // le joueur modifie vraiment le fichier : nouvelle copie
    ecrire(c.instance, { 'config/implicite.toml': 'réglage voulu par le joueur' })
    await partie(14)
    assert.deepEqual(dossiers(), ['2026-12-01_20-00-00', '2026-12-14_20-00-00'])
    assert.equal(fs.readFileSync(`${c.synchro}/sauvegardes/2026-12-14_20-00-00/config/implicite.toml`, 'utf8'), 'réglage voulu par le joueur')

    // la copie mémorisée a disparu (purge, ménage du joueur) : le même contenu est recopié
    fs.rmSync(`${c.synchro}/sauvegardes`, { recursive: true, force: true })
    await partie(15)
    assert.deepEqual(dossiers(), ['2026-12-15_20-00-00'])
    assert.equal(fs.readFileSync(`${c.synchro}/sauvegardes/2026-12-15_20-00-00/config/implicite.toml`, 'utf8'), reecritParLeMod)
})

test('36. dossier illisible : lancement annulé, le fichier du joueur n\'est ni écrasé ni supprimé', async t => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return t.skip('droits POSIX nécessaires (et pas root)')

    // readdir refusé (écriture et traversée sans lecture) : lstat et unlink marchent toujours
    let c = contexte(t)
    ecrire(c.instance, { 'options.txt': 'options réglées par le joueur', 'config/camera-client.toml': 'camera du joueur' })
    fs.chmodSync(c.instance, 0o300)
    try {
        await assert.rejects(s.photographier(c.instance), erreur => erreur instanceof s.ErreurSynchro && erreur.code === 'illisible')
        await assert.rejects(c.lancer(), erreur => erreur instanceof s.ErreurSynchro && erreur.code === 'illisible' && erreur.cause.code === 'EACCES')
    } finally {
        fs.chmodSync(c.instance, 0o700)
    }
    assert.equal(fs.readFileSync(`${c.instance}/options.txt`, 'utf8'), 'options réglées par le joueur')
    assert.equal(fs.readFileSync(`${c.instance}/config/camera-client.toml`, 'utf8'), 'camera du joueur')
    let annule = lignes(c.journal).at(-1)
    assert.equal(annule.type, 'annule')
    assert.equal(annule.raison, 'illisible')
    // aucun état de lancement en cours : rien à « réparer » au lancement suivant
    assert.ok(!fs.existsSync(c.etat))

    // sous-dossier illisible : même refus, le chemin est nommé
    let d = contexte(t)
    ecrire(d.instance, { 'mods/a.jar': 'mod-a', 'config/camera-client.toml': 'camera du joueur' })
    fs.chmodSync(`${d.instance}/config`, 0o300)
    try {
        await assert.rejects(d.lancer(), erreur => erreur.code === 'illisible' && erreur.chemin === 'config' && erreur.message.includes('(config)'))
    } finally {
        fs.chmodSync(`${d.instance}/config`, 0o700)
    }
    assert.equal(fs.readFileSync(`${d.instance}/config/camera-client.toml`, 'utf8'), 'camera du joueur')

    // un dossier absent reste une photo vide, pas une erreur
    assert.equal((await s.photographier(`${c.racine}/absent`)).size, 0)
})

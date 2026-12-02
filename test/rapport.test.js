// Tests de utils/rapport.js : collecte bornée des journaux, fiche technique, rapport gelé et envoi.
// Dossiers temporaires synthétiques, nettoyés après chaque test.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const zlib = require('node:zlib')
const net = require('node:net')
const http = require('node:http')
const nodeFetch = require('node-fetch')
const R = require('../src/assets/js/utils/rapport.js')
const { creerContexte, anonymiser, restes } = require('../src/assets/js/utils/anonymiser.js')

const JOUR = 24 * 60 * 60 * 1000

async function dossierTemporaire(t) {
    let dossier = await fsp.mkdtemp(path.join(os.tmpdir(), 'itoria-rapport-'))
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

function ecouter(serveur) {
    return new Promise(resoudre => serveur.listen(0, '127.0.0.1', () => resoudre(serveur.address().port)))
}

const peutChmod = process.platform !== 'win32' && !(process.getuid && process.getuid() === 0)

test('20. Données ou instance absentes : liste vide, aucune exception', async t => {
    let racine = await dossierTemporaire(t)
    let absent = await R.inventaire({ dossierDonnees: path.join(racine, 'rien'), instance: 'Itoria' })
    assert.deepEqual(absent.fichiers, [])
    assert.ok(absent.ignores.length >= 1)
    assert.deepEqual(await R.collecter({ inventaire: absent }), { fichiers: [], ignores: absent.ignores })
    assert.deepEqual(await R.collecter({}), { fichiers: [], ignores: [] })
    assert.deepEqual(await R.listerInstancesLocales(path.join(racine, 'rien')), [])
    assert.deepEqual((await R.inventaire({ dossierDonnees: racine, instance: '../x' })).fichiers, [])
})

test('21. listerInstancesLocales : vrais dossiers avec journaux seulement, noms sûrs, ordre du serveur', async t => {
    let racine = await dossierTemporaire(t)
    let instances = path.join(racine, 'instances')
    await fsp.mkdir(path.join(instances, 'Itoria', 'logs'), { recursive: true })
    await fsp.mkdir(path.join(instances, 'Survie Cobblemon', 'crash-reports'), { recursive: true })
    await fsp.mkdir(path.join(instances, 'Vide'), { recursive: true })
    await ecrire(path.join(instances, 'fichier.txt'), 'x')
    await fsp.mkdir(path.join(racine, 'ailleurs', 'logs'), { recursive: true })
    if (process.platform !== 'win32') await fsp.symlink(path.join(racine, 'ailleurs'), path.join(instances, 'Lien'))
    assert.deepEqual(await R.listerInstancesLocales(racine), ['Itoria', 'Survie Cobblemon'])
    assert.deepEqual(await R.listerInstancesLocales(racine, { ordre: ['Survie Cobblemon', 'Itoria'] }), ['Survie Cobblemon', 'Itoria'])
    for (let nom of ['../x', 'a/b', 'a\\b', '..', 'a\u0001b', '']) assert.equal(R.nomInstanceValide(nom), false)
    assert.equal(R.nomInstanceValide('Itoria Loop'), true)
    assert.equal(R.dossierInstanceSur(racine, '../x'), null)
})

test('22. latest.log de 10 Mio : début, marque et fin, coupé sur des fins de ligne', async t => {
    let racine = await dossierTemporaire(t)
    let chemin = path.join(racine, 'latest.log')
    let ligne = '[22:04:29] [Render thread/INFO]: ligne de journal assez ordinaire pour remplir le fichier\n'
    let longue = 'L'.repeat(10000) + '\n'
    let contenu = longue + ligne.repeat(Math.ceil(10 * 1024 * 1024 / ligne.length)) + 'FIN\n'
    await ecrire(chemin, contenu)
    let lu = await R.lireBorne(chemin, R.LIMITES.latest)
    assert.equal(lu.coupe, true)
    assert.equal(lu.tailleOrigine, Buffer.byteLength(contenu))
    let { debut, fin } = R.LIMITES.latest
    assert.ok(Buffer.byteLength(lu.contenu) <= debut + fin + 200)
    assert.match(lu.contenu, /\n----- \[\d+,\d Mo retirés par le launcher\] -----\n/)
    assert.ok(lu.contenu.endsWith('FIN\n'))
    let lignes = lu.contenu.split('\n')
    assert.equal(lignes[0], 'L'.repeat(R.MAX_LIGNE) + '… [coupé]')
    let marque = lignes.findIndex(l => l.startsWith('----- ['))
    assert.equal(lignes[marque - 1] + '\n', ligne)
    assert.equal(lignes[marque + 1] + '\n', ligne)
    // petit fichier : lu en entier
    await ecrire(chemin, 'a\r\nb\n')
    assert.deepEqual(await R.lireBorne(chemin, R.LIMITES.latest), { contenu: 'a\nb\n', tailleOrigine: 5, coupe: false })
})

test('23. .log.gz : le plus récent hors debug, bombe et fichier corrompu ignorés', async t => {
    let racine = await dossierTemporaire(t)
    let logs = path.join(racine, 'instances', 'Itoria', 'logs')
    await ecrire(path.join(logs, 'latest.log'), 'latest\n')
    await ecrire(path.join(logs, '2026-11-29-1.log.gz'), zlib.gzipSync('ancien\n'), 3 * JOUR)
    await ecrire(path.join(logs, '2026-11-30-1.log.gz'), zlib.gzipSync('recent\n'), 2 * 60 * 60 * 1000)
    await ecrire(path.join(logs, 'debug-1.log.gz'), zlib.gzipSync('debug\n'), 1000)
    let inv = await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })
    let precedent = inv.fichiers.find(f => f.id === 'precedent')
    assert.equal(path.basename(precedent.chemin), '2026-11-30-1.log.gz')
    assert.equal(precedent.coche, true)
    let collecte = await R.collecter({ inventaire: inv })
    assert.equal(collecte.fichiers.find(f => f.id === 'precedent').contenu, 'recent\n')

    let bombe = path.join(racine, 'bombe.log.gz')
    await ecrire(bombe, zlib.gzipSync(Buffer.alloc(100 * 1024 * 1024)))
    await assert.rejects(R.lireGzBorne(bombe, R.LIMITES.precedent), e => e.raison === 'illisible')
    let corrompu = path.join(racine, 'corrompu.log.gz')
    await ecrire(corrompu, Buffer.from('pas du gzip'))
    await assert.rejects(R.lireGzBorne(corrompu, R.LIMITES.precedent), e => e.raison === 'illisible')
    let ignores = await R.collecter({ inventaire: { fichiers: [{ id: 'precedent', chemin: bombe }, { id: 'precedent', chemin: corrompu }] } })
    assert.deepEqual(ignores, { fichiers: [], ignores: [{ id: 'precedent', raison: 'illisible' }, { id: 'precedent', raison: 'illisible' }] })
})

test('24. Rapport de plantage : le plus récent, proposé jusqu\'à 30 jours, coché avant 7 jours', async t => {
    let racine = await dossierTemporaire(t)
    let crash = path.join(racine, 'instances', 'Itoria', 'crash-reports')
    await ecrire(path.join(crash, 'crash-2026-11-01_client.txt'), 'vieux', 10 * JOUR)
    await ecrire(path.join(crash, 'crash-2026-11-20_client.txt'), 'moyen', 8 * JOUR)
    let inv = await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })
    let plantage = inv.fichiers.find(f => f.id === 'plantage')
    assert.equal(path.basename(plantage.chemin), 'crash-2026-11-20_client.txt')
    assert.equal(plantage.coche, false)
    await ecrire(path.join(crash, 'crash-2026-11-30_client.txt'), 'neuf', JOUR)
    assert.equal((await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })).fichiers.find(f => f.id === 'plantage').coche, true)
    await fsp.rm(crash, { recursive: true })
    await ecrire(path.join(crash, 'crash-2026-10-01_client.txt'), 'trop vieux', 31 * JOUR)
    assert.equal((await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })).fichiers.find(f => f.id === 'plantage'), undefined)
    // hs_err récent à la racine de l'instance
    await ecrire(path.join(racine, 'instances', 'Itoria', 'hs_err_pid42.log'), '# x', JOUR)
    assert.equal((await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })).fichiers.find(f => f.id === 'java').coche, true)
    // détection du plantage après un lancement
    let debut = Date.now() - 2 * JOUR
    assert.equal(await R.plantageDepuis(racine, 'Itoria', debut), true)
    assert.equal(await R.plantageDepuis(racine, 'Itoria', Date.now() + 1000), false)
    assert.equal(await R.plantageDepuis(racine, '../x', debut), false)
})

test('25. Lien symbolique et fichier sans droits : ignorés', { skip: process.platform === 'win32' }, async t => {
    let racine = await dossierTemporaire(t)
    let logs = path.join(racine, 'instances', 'Itoria', 'logs')
    await ecrire(path.join(racine, 'secret.txt'), 'secret')
    await fsp.mkdir(logs, { recursive: true })
    await fsp.symlink(path.join(racine, 'secret.txt'), path.join(logs, 'latest.log'))
    let inv = await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })
    assert.equal(inv.fichiers.find(f => f.id === 'latest'), undefined)
    assert.deepEqual(inv.ignores, [{ id: 'latest', raison: 'lien symbolique ignoré' }])
    await assert.rejects(R.lireBorne(path.join(logs, 'latest.log'), R.LIMITES.latest), e => e.raison === 'lien symbolique ignoré')
    if (peutChmod) {
        let ferme = path.join(racine, 'ferme.log')
        await ecrire(ferme, 'x')
        await fsp.chmod(ferme, 0o000)
        t.after(() => fsp.chmod(ferme, 0o600).catch(() => { }))
        let collecte = await R.collecter({ inventaire: { fichiers: [{ id: 'latest', chemin: ferme }] } })
        assert.deepEqual(collecte, { fichiers: [], ignores: [{ id: 'latest', raison: 'accès refusé' }] })
    }
})

test('26. Mods : statuts comparés à etat.json, empreinte stable', async t => {
    let racine = await dossierTemporaire(t)
    let instance = path.join(racine, 'instances', 'Itoria')
    let mods = path.join(instance, 'mods')
    await ecrire(path.join(mods, 'serveur.jar'), '12345')
    await ecrire(path.join(mods, 'modifie.jar'), '123')
    await ecrire(path.join(mods, 'ajoute.jar'), 'x')
    await ecrire(path.join(mods, 'coupe.jar.disabled'), 'x')
    await ecrire(path.join(mods, 'notes.txt'), 'x')
    let etat = { servis: {
        'mods/serveur.jar': { hash: 'a', size: 5 },
        'mods/modifie.jar': { hash: 'b', size: 99 },
        'mods/coupe.jar': { hash: 'c', size: 1 },
        'mods/manquant.jar': { hash: 'd', size: 7 },
        'config/x.toml': { hash: 'e', size: 1 }
    } }
    let liste = await R.listerMods(instance, etat)
    assert.deepEqual(liste.map(m => [m.nom, m.statut]), [
        ['ajoute.jar', 'ajoute'], ['coupe.jar.disabled', 'desactive'], ['manquant.jar', 'manquant'], ['modifie.jar', 'modifie'], ['serveur.jar', 'serveur']
    ])
    assert.ok((await R.listerMods(instance, null)).every(m => m.statut === 'inconnu'))
    let inverse = Object.fromEntries(Object.entries(etat.servis).reverse())
    assert.deepEqual(R.empreinteModpack(etat.servis), R.empreinteModpack(inverse))
    assert.equal(R.empreinteModpack(etat.servis).nombre, 5)
    assert.match(R.empreinteModpack(etat.servis).empreinte, /^[0-9a-f]{10}$/)
    let change = { ...etat.servis, 'mods/serveur.jar': { hash: 'z', size: 5 } }
    assert.notEqual(R.empreinteModpack(change).empreinte, R.empreinteModpack(etat.servis).empreinte)
    assert.equal(R.empreinteModpack(null), null)

    // fiche technique : liste blanche, mods et empreinte lus depuis itoria-sync
    await ecrire(path.join(racine, 'itoria-sync', 'Itoria', 'etat.json'), JSON.stringify(etat))
    let infos = await R.collecterInfos({
        dossierDonnees: racine, instance: 'Itoria',
        bloc: { loader: { loader_type: 'forge', loader_version: '47.3.0', minecraft_version: '1.20.1' } },
        configClient: { java_config: { java_path: '/Users/alice/jdk', java_memory: { min: 2, max: 6 } }, game_config: { screen_size: { width: 854, height: 480 } }, launcher_config: { closeLauncher: 'close-launcher' } },
        compte: { name: 'Joueur_Test', meta: { type: 'Xbox' } }, versionLauncher: '2.1.0',
        systeme: { plateforme: 'linux', arch: 'x64', version: '6.1', processeur: 'CPU', coeurs: 8, memoireTotale: 16 * 1024 ** 3, memoireLibre: 4 * 1024 ** 3 }
    })
    let fiche = R.ficheTechnique(infos, { description: 'ça plante' })
    assert.match(fiche, /Java : personnalisé/)
    assert.match(fiche, /Type de compte : microsoft/)
    assert.match(fiche, /Loader : forge 47\.3\.0/)
    assert.match(fiche, /modifie\.jar \| 3 octets \| modifie/)
    assert.match(fiche, new RegExp(`empreinte du modpack : ${R.empreinteModpack(etat.servis).empreinte}`))
    assert.match(fiche, /ça plante/)
    assert.ok(!fiche.includes('Joueur_Test') && !fiche.includes('/Users/alice'))
    assert.ok(!fiche.includes('intelEnabledMac'))
})

test('27. Journal de synchro : seuls les 3 derniers passages', async t => {
    let racine = await dossierTemporaire(t)
    let lignes = []
    for (let i = 1; i <= 5; i++) {
        lignes.push(JSON.stringify({ type: 'debut', run: `r${i}` }), JSON.stringify({ type: 'fin', run: `r${i}` }))
    }
    await ecrire(path.join(racine, 'itoria-sync', 'Itoria', 'journal.jsonl'), lignes.join('\n') + '\n')
    await fsp.mkdir(path.join(racine, 'instances', 'Itoria', 'logs'), { recursive: true })
    let inv = await R.inventaire({ dossierDonnees: racine, instance: 'Itoria' })
    let { fichiers } = await R.collecter({ inventaire: inv })
    let contenu = fichiers.find(f => f.id === 'synchro').contenu
    assert.ok(!contenu.includes('"r2"'))
    assert.deepEqual(contenu.trim().split('\n').map(l => JSON.parse(l).run), ['r3', 'r3', 'r4', 'r4', 'r5', 'r5'])
})

test('28. Total plafonné à 4 Mio : précédent retiré, puis sortie du jeu', () => {
    let gros = n => 'x'.repeat(n)
    let fichiers = [
        { id: 'latest', contenu: gros(1.5 * 1024 * 1024) },
        { id: 'precedent', contenu: gros(1024 * 1024) },
        { id: 'console', contenu: gros(1024 * 1024) },
        { id: 'plantage', contenu: gros(512 * 1024) },
        { id: 'infos', contenu: 'infos' }
    ]
    let { gardes, retires } = R.plafonner(fichiers)
    assert.deepEqual(retires, ['precedent'])
    assert.deepEqual(gardes.map(f => f.id), ['latest', 'console', 'plantage', 'infos'])
    let { retires: deux } = R.plafonner(fichiers, 2 * 1024 * 1024)
    assert.deepEqual(deux, ['precedent', 'console'])
    assert.deepEqual(R.plafonner(fichiers.slice(0, 1)).retires, [])

    // tampon de sortie du jeu borné
    let tampon = { instance: 'Itoria', debut: 0, lignes: [], octets: 0 }
    for (let i = 0; i < 4000; i++) R.ajouterAuTampon(tampon, `ligne ${i}\nsuite ${i}\n`)
    assert.equal(tampon.lignes.length, R.CONSOLE_MAX_LIGNES)
    assert.equal(tampon.lignes.at(-1), 'suite 3999')
    R.ajouterAuTampon(tampon, 'y'.repeat(2 * 1024 * 1024))
    assert.ok(tampon.octets <= R.CONSOLE_MAX_OCTETS)
    assert.equal(tampon.coupe, true)
})

test('29. Décodage : windows-1252 en secours, \\0 et séquences ANSI retirés', () => {
    assert.equal(R.decoder(Buffer.from([0x43, 0xe9, 0x6c, 0x69, 0x6e, 0x65])), 'Céline')
    assert.equal(R.decoder(Buffer.from('Célèbre', 'utf8')), 'Célèbre')
    assert.equal(R.decoder(Buffer.from('a\0b\x1b[31mrouge\x1b[0m\r\nc\td\x07')), 'abrouge\nc\td')
    // UTF-8 valide qui contient déjà U+FFFD (nom mal décodé par Java) : reste en UTF-8
    let valide = '[main/INFO]: Démarrage --accessToken, ❄❄❄❄\nC\uFFFDline\n'
    assert.equal(R.decoder(Buffer.from(valide, 'utf8')), valide)
    // un seul octet invalide : seule sa ligne est relue en windows-1252, les autres restent en UTF-8
    let melange = Buffer.concat([Buffer.from('gameDir C:\\Users\\Jean Dupré\\AppData\n', 'utf8'), Buffer.from([0x61, 0xff, 0x0a]), Buffer.from('fin é\n', 'utf8')])
    assert.equal(R.decoder(melange), 'gameDir C:\\Users\\Jean Dupré\\AppData\naÿ\nfin é\n')
})

test('29 bis. Chemin accentué : reconnu en UTF-8 et sous sa forme relue en windows-1252', () => {
    let homedir = 'C:\\Users\\Jean Dupré'
    let instance = `${homedir}\\AppData\\Roaming\\.Itoria\\instances\\Itoria`
    let ctx = creerContexte({ comptes: [{ name: 'Joueur_Test' }], homedir, dossierInstance: instance, utilisateurs: ['Jean Dupré'] })
    // ligne UTF-8 suivie d'une ligne invalide : la ligne du chemin reste en UTF-8
    let journal = Buffer.concat([Buffer.from(`gameDir ${instance}\n`, 'utf8'), Buffer.from([0xff, 0x0a])])
    let sortie = anonymiser(R.decoder(journal), ctx, { type: 'latest' }).texte
    assert.equal(sortie.split('\n')[0], 'gameDir <INSTANCE>')
    // octet invalide sur la même ligne : toute la ligne en windows-1252 (« DuprÃ© »), toujours reconnue
    let memeLigne = Buffer.concat([Buffer.from(`gameDir ${instance} `, 'utf8'), Buffer.from([0xff, 0x0a])])
    let decode = R.decoder(memeLigne)
    assert.ok(decode.includes('DuprÃ©'))
    let anonyme = anonymiser(decode, ctx, { type: 'latest' }).texte
    assert.ok(anonyme.startsWith('gameDir <INSTANCE> '))
    assert.ok(!/Dupr/i.test(anonyme))
    assert.deepEqual(restes(JSON.stringify([anonyme]), ctx), [])
    assert.ok(restes(JSON.stringify([decode]), ctx).includes('chemin'))
})

test('29 ter. Sortie du jeu : une ligne coupée entre deux paquets est recollée avant l\'anonymisation', async () => {
    let ctx = creerContexte({ comptes: [{ name: 'Joueur_Test', uuid: '0123456789abcdef0123456789abcdef' }], homedir: '/Users/alice',
        dossierInstance: '/Users/alice/Library/Application Support/Itoria/instances/Itoria', utilisateurs: ['alice'] })
    let tampon = { instance: 'Itoria', debut: 0, lignes: [], octets: 0 }
    // paquets bruts de stdout : frontières au milieu du pseudo, du chemin et de l'UUID
    for (let paquet of ['[main/INFO]: Setting user: Joueur_', 'Test\n[main/INFO]: gameDir /Users/al', 'ice/Library/Application Support/Itoria/instances/Itoria\n',
        '[main/INFO]: uuid 01234567-89ab-cdef-', '0123-456789abcdef\n[main/INFO]: en cours']) R.ajouterAuTampon(tampon, paquet)
    assert.deepEqual(tampon.lignes, ['[main/INFO]: Setting user: Joueur_Test', '[main/INFO]: gameDir /Users/alice/Library/Application Support/Itoria/instances/Itoria',
        '[main/INFO]: uuid 01234567-89ab-cdef-0123-456789abcdef'])
    assert.equal(tampon.partiel, '[main/INFO]: en cours')
    let inv = await R.inventaire({ dossierDonnees: '/nulle/part', instance: 'Itoria', consoleTampon: tampon })
    assert.equal(inv.fichiers.length, 0)
    let collecte = await R.collecter({ inventaire: { fichiers: [{ id: 'console', date: 0, coche: true }] }, consoleTampon: tampon })
    let contenu = collecte.fichiers[0].contenu
    assert.ok(contenu.endsWith('\n[main/INFO]: en cours'))
    let sortie = anonymiser(contenu, ctx, { type: 'console' }).texte
    assert.equal(sortie, '[main/INFO]: Setting user: <JOUEUR>\n[main/INFO]: gameDir <INSTANCE>\n[main/INFO]: uuid <UUID_JOUEUR>\n[main/INFO]: en cours')
    // une très longue ligne sans fin de ligne ne grossit pas sans limite
    let long = { instance: 'Itoria', lignes: [], octets: 0 }
    R.ajouterAuTampon(long, 'z'.repeat(100 * 1024))
    assert.equal(long.partiel, '')
    assert.equal(long.lignes.length, 1)
})

test('30. Rapport gelé : le corps envoyé contient exactement les contenus affichés', async () => {
    let ctx = creerContexte({ comptes: [{ name: 'Joueur_Test', uuid: '0123456789abcdef0123456789abcdef' }], homedir: '/Users/alice' })
    let prepares = R.preparerFichiers({ fichiers: [
        { id: 'latest', date: Date.now(), coche: true, tailleOrigine: 10, coupe: false, contenu: 'Setting user: Joueur_Test\n/Users/alice/x' },
        { id: 'synchro', date: Date.now(), coche: true, tailleOrigine: 10, coupe: false, contenu: '{"type":"debut"}' }
    ] }, ctx)
    let infos = R.preparerInfos('fiche', ctx)
    let rapport = R.construireRapport({ launcher: '2.1.0', instance: 'Itoria', fichiers: [infos.fichier, ...prepares.map(p => p.fichier)], description: 'desc' })
    assert.ok(Object.isFrozen(rapport) && Object.isFrozen(rapport.fichiers) && Object.isFrozen(rapport.fichiers[0]))
    assert.throws(() => { 'use strict'; rapport.fichiers[0].contenu = 'autre' })
    assert.deepEqual(rapport.fichiers.map(f => f.id), ['latest', 'synchro', 'infos'])
    assert.equal(rapport.fichiers[0].contenu, 'Setting user: <JOUEUR>\n<DOSSIER_PERSO>/x')
    let envoye = JSON.parse(zlib.gunzipSync(await R.compresser(rapport)).toString('utf8'))
    assert.deepEqual(envoye.fichiers.map(f => f.contenu), rapport.fichiers.map(f => f.contenu))
    assert.equal(envoye.v, 1)
    assert.deepEqual(restes(R.texteAVerifier(rapport), ctx), [])
})

test('31. envoyerRapport : réponses du serveur, délai, en-têtes, refus', async t => {
    let reponse = { statut: 201, corps: '{"code":"ITO-K7MQ3P","expire":"2026-12-31"}' }
    let recu = null
    let serveur = http.createServer((requete, res) => {
        let morceaux = []
        requete.on('data', m => morceaux.push(m))
        requete.on('end', () => {
            recu = { methode: requete.method, url: requete.url, entetes: requete.headers, corps: Buffer.concat(morceaux) }
            let entetes = { 'content-type': 'application/json' }
            if (reponse.statut === 301) entetes.location = 'http://exemple.invalid/rapport/'
            res.writeHead(reponse.statut, entetes)
            res.end(reponse.corps)
        })
    })
    let port = await ecouter(serveur)
    t.after(() => serveur.close())
    let url = `http://127.0.0.1:${port}/rapport/`
    let options = { fetchImpl: nodeFetch, version: '2.1.0', autoriserHttp: true }
    let ctx = creerContexte({ comptes: [{ name: 'Joueur_Test', access_token: 'jeton-secret-du-test-123456' }], homedir: '/Users/alice' })
    let prepares = R.preparerFichiers({ fichiers: [{ id: 'latest', date: 0, tailleOrigine: 1, contenu: 'Setting user: Joueur_Test --accessToken jeton-secret-du-test-123456 /Users/alice' }] }, ctx)
    let rapport = R.construireRapport({ launcher: '2.1.0', instance: 'Itoria', fichiers: prepares.map(p => p.fichier) })

    assert.deepEqual(await R.envoyerRapport(url, rapport, options), { code: 'ITO-K7MQ3P', expire: '2026-12-31' })
    assert.equal(recu.methode, 'POST')
    assert.equal(recu.url, '/rapport/')
    let json = zlib.gunzipSync(recu.corps).toString('utf8')
    assert.equal(JSON.parse(json).v, 1)
    for (let secret of ['Joueur_Test', 'jeton-secret-du-test-123456', 'alice']) assert.ok(!json.includes(secret))
    assert.equal(recu.entetes['content-type'], 'application/gzip')
    assert.equal(recu.entetes['x-itoria-rapport'], '1')
    // origine répétée en en-tête : « manuel » pour la fenêtre (et pour un rapport sans champ origine)
    assert.equal(recu.entetes['x-itoria-origine'], 'manuel')
    assert.equal(recu.entetes['user-agent'], 'Itoria-Launcher/2.1.0')
    assert.equal(recu.entetes['content-encoding'], undefined)
    let permis = new Set(['content-type', 'x-itoria-rapport', 'x-itoria-origine', 'user-agent', 'host', 'content-length', 'accept', 'accept-encoding', 'connection'])
    assert.deepEqual(Object.keys(recu.entetes).filter(nom => !permis.has(nom)), [])

    let sansOrigine = { ...rapport }
    delete sansOrigine.origine
    await R.envoyerRapport(url, sansOrigine, options)
    assert.equal(recu.entetes['x-itoria-origine'], 'manuel')
    for (let origine of ['auto-plantage', 'auto-partie']) {
        await R.envoyerRapport(url, { ...rapport, origine }, options)
        assert.equal(recu.entetes['x-itoria-origine'], origine)
        assert.equal(JSON.parse(zlib.gunzipSync(recu.corps).toString('utf8')).origine, origine)
    }
    // origine inconnue : rien ne part
    recu = null
    await assert.rejects(R.envoyerRapport(url, { ...rapport, origine: 'autre' }, options), e => e.type === 'origine')
    assert.equal(recu, null)

    for (let [statut, type] of [[413, 'trop-gros'], [429, 'trop-souvent'], [503, 'indisponible'], [500, 'inattendu'], [404, 'inattendu'], [301, 'inattendu'], [200, 'inattendu']]) {
        reponse = { statut, corps: '{"code":"ITO-K7MQ3P","expire":"2026-12-31"}' }
        await assert.rejects(R.envoyerRapport(url, rapport, options), e => e.type === type && e.statut === statut, `statut ${statut}`)
    }
    for (let corps of ['{"code":"ITO-K7LQ3P","expire":"2026-12-31"}', '{"code":"ITO-K7MQ3","expire":"2026-12-31"}', '{"code":"ITO-K7MQ3P","expire":"31/12/2026"}', 'pas du json']) {
        reponse = { statut: 201, corps }
        await assert.rejects(R.envoyerRapport(url, rapport, options), e => e.type === 'inattendu')
    }

    // serveur muet : rejet au délai
    let prises = []
    let muet = net.createServer(prise => { prises.push(prise) })
    let portMuet = await ecouter(muet)
    t.after(() => { for (let prise of prises) prise.destroy(); muet.close() })
    let debut = Date.now()
    await assert.rejects(R.envoyerRapport(`http://127.0.0.1:${portMuet}/rapport/`, rapport, { ...options, delaiMs: 300 }), e => e.type === 'reseau')
    assert.ok(Date.now() - debut < 3000)
    // un fetch qui ignore le délai est borné par la course
    await assert.rejects(R.envoyerRapport(url, rapport, { ...options, fetchImpl: () => new Promise(() => { }), delaiMs: 50 }), e => e.type === 'reseau')

    // http refusé sans autoriserHttp, URL invalide refusée
    await assert.rejects(R.envoyerRapport(url, rapport, { fetchImpl: nodeFetch }), e => e.type === 'url')
    await assert.rejects(R.envoyerRapport('pas une url', rapport, options), e => e.type === 'url')

    // corps trop gros : refusé avant l'envoi (données aléatoires, incompressibles)
    let appels = 0
    let gros = R.construireRapport({ launcher: '2.1.0', instance: 'Itoria', fichiers: [{ id: 'latest', libelle: 'x', contenu: require('crypto').randomBytes(1200 * 1024).toString('base64') }] })
    await assert.rejects(R.envoyerRapport(url, gros, { ...options, fetchImpl: async () => { appels++ } }), e => e.type === 'trop-gros')
    assert.equal(appels, 0)
})

test('32. urlRapport : barre oblique finale, pkg.user pris en compte', () => {
    assert.equal(R.urlRapport({ url: 'https://launcher.magictiss.com' }), 'https://launcher.magictiss.com/rapport/')
    assert.equal(R.urlRapport({ url: 'https://exemple.net', user: 'serveur' }), 'https://exemple.net/serveur/rapport/')
    assert.ok(R.CODE_VALIDE.test('ITO-23456Z'))
    assert.ok(!R.CODE_VALIDE.test('ITO-L23456') && !R.CODE_VALIDE.test('ITO-O23456') && !R.CODE_VALIDE.test('ITO-I23456') && !R.CODE_VALIDE.test('ITO-123456'))
})

test('fiche technique : ligne Java Intel selon le choix du joueur, seulement sur Mac Apple Silicon', async t => {
    let racine = await dossierTemporaire(t)
    let bloc = { loader: { loader_type: 'forge', loader_version: '47.3.0', minecraft_version: '1.20.1' } }
    let fiche = async (systeme, java_config) => R.ficheTechnique(await R.collecterInfos({
        dossierDonnees: racine, instance: 'Itoria', bloc, configClient: { java_config }, systeme
    }))
    let silicon = { plateforme: 'darwin', arch: 'arm64' }
    assert.match(await fiche(silicon, { mac_java: 'intel' }), /intelEnabledMac\) : oui/)
    assert.match(await fiche(silicon, { mac_java: 'natif' }), /intelEnabledMac\) : non/)
    assert.match(await fiche(silicon, {}), /intelEnabledMac\) : non/)
    assert.ok(!(await fiche({ plateforme: 'darwin', arch: 'x64' }, {})).includes('intelEnabledMac'))
    assert.ok(!(await fiche({ plateforme: 'win32', arch: 'arm64' }, {})).includes('intelEnabledMac'))
    assert.ok(!(await fiche(silicon, { java_path: '/opt/java', mac_java: 'intel' })).includes('intelEnabledMac'))
})

test('mods : liste « mods » de l\'état prioritaire, et pas de faux « ajoute » sans règles', async t => {
    let instance = await dossierTemporaire(t)
    let mods = path.join(instance, 'mods')
    await fsp.mkdir(mods, { recursive: true })
    await fsp.writeFile(path.join(mods, 'serveur.jar'), 'xxxxx')
    await fsp.writeFile(path.join(mods, 'perso.jar'), 'x')
    // État d'une instance sans règles : `servis` vide, `mods` rempli à la synchro.
    let etat = { servis: {}, mods: { 'mods/serveur.jar': { hash: 'a', size: 5 } }, empreinte: { empreinte: '0123456789', nombre: 3 } }
    assert.deepEqual((await R.listerMods(instance, etat)).map(m => [m.nom, m.statut]), [['perso.jar', 'ajoute'], ['serveur.jar', 'serveur']])
    // Ancien état (avant ce changement) : `servis` vide et pas de `mods` → statut inconnu, pas « ajoute ».
    assert.ok((await R.listerMods(instance, { servis: {} })).every(m => m.statut === 'inconnu'))
    let infos = await R.collecterInfos({ dossierDonnees: path.dirname(instance), instance: path.basename(instance), configClient: {}, systeme: { plateforme: 'linux', arch: 'x64' } })
    assert.ok(infos)
})

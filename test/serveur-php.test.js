// Tests des fichiers PHP du serveur de rapports (serveur/rapport/index.php, serveur/outils/rapports.php).
// Sautés si `php` est introuvable : à lancer là où PHP est installé (serveur, ou après `brew install php`).
const test = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync, spawn } = require('node:child_process')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const net = require('node:net')
const zlib = require('node:zlib')
const nodeFetch = require('node-fetch')

const PHP = spawnSync('php', ['-v']).status === 0
const SERVEUR = path.join(__dirname, '..', 'serveur')
const INDEX = path.join(SERVEUR, 'rapport', 'index.php')
const OUTIL = path.join(SERVEUR, 'outils', 'rapports.php')

function portLibre() {
    return new Promise(resoudre => {
        let s = net.createServer().listen(0, '127.0.0.1', () => {
            let port = s.address().port
            s.close(() => resoudre(port))
        })
    })
}

function rapportValide(extra = {}) {
    return {
        v: 1, cree: '2026-12-01T20:00:00.000Z', launcher: '2.1.0', plateforme: 'linux', arch: 'x64',
        instance: 'Itoria', minecraft: '1.20.1', loader: { type: 'forge', version: '47.3.0' }, description: 'essai',
        remplacements: { joueur: 1 },
        fichiers: [
            { id: 'latest', libelle: 'Journal', tailleOrigine: 10, coupe: false, contenu: '[21:00:00] [main/ERROR]: erreur synthétique\nCaused by: java.lang.Exception' },
            { id: 'infos', libelle: 'Informations', tailleOrigine: 10, coupe: false, contenu: '[Mods] 1\nx.jar | 1 Ko | ajoute' }
        ],
        ...extra
    }
}

// Windows n'a pas de droits POSIX (stat renvoie 0o666) : le serveur tourne sous Linux, ces contrôles n'ont de sens qu'ailleurs.
const POSIX = process.platform !== 'win32'

test('33. php -l sur les deux fichiers PHP', { skip: !PHP && 'php introuvable' }, () => {
    for (let fichier of [INDEX, OUTIL]) {
        let resultat = spawnSync('php', ['-l', fichier], { encoding: 'utf8' })
        assert.equal(resultat.status, 0, resultat.stdout + resultat.stderr)
    }
})

test('34. Point d\'envoi : méthode, type, taille, validation, limites, stockage, purge, outil', { skip: !PHP && 'php introuvable' }, async t => {
    let stockage = await fsp.mkdtemp(path.join(os.tmpdir(), 'itoria-php-'))
    t.after(() => fsp.rm(stockage, { recursive: true, force: true }))
    let port = await portLibre()
    let serveur = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', SERVEUR], { env: { ...process.env, ITORIA_RAPPORTS: stockage }, stdio: 'ignore' })
    t.after(() => serveur.kill())
    let url = `http://127.0.0.1:${port}/rapport/index.php`
    for (let i = 0; i < 50; i++) {
        try {
            await nodeFetch(url)
            break
        } catch {
            await new Promise(r => setTimeout(r, 100))
        }
    }
    let envoyer = (corps, entetes = { 'Content-Type': 'application/gzip', 'X-Itoria-Rapport': '1', 'User-Agent': 'Itoria-Launcher/test-ua' }) =>
        nodeFetch(url, { method: 'POST', headers: entetes, body: corps })
    let gz = objet => zlib.gzipSync(Buffer.from(JSON.stringify(objet)))
    let viderLimites = () => fsp.rm(path.join(stockage, 'limites'), { recursive: true, force: true })

    assert.equal((await nodeFetch(url)).status, 405)
    assert.equal((await envoyer(gz(rapportValide()), { 'Content-Type': 'application/json', 'X-Itoria-Rapport': '1' })).status, 415)
    assert.equal((await envoyer(Buffer.from('pas du gzip'))).status, 400)
    assert.equal((await envoyer(zlib.gzipSync(Buffer.alloc(20 * 1024 * 1024)))).status, 400)
    await viderLimites()
    assert.equal((await envoyer(zlib.gzipSync('pas du json'))).status, 400)
    assert.equal((await envoyer(gz(rapportValide({ v: 2 })))).status, 400)
    assert.equal((await envoyer(gz(rapportValide({ fichiers: [{ id: 'autre', libelle: 'x', contenu: 'x' }] })))).status, 400)
    await viderLimites()
    assert.equal((await envoyer(require('crypto').randomBytes(1100 * 1024))).status, 413)

    let jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJlLWZhdXNzZQ'
    let reponse = await envoyer(gz(rapportValide({ description: `jeton ${jwt}` })))
    assert.equal(reponse.status, 201)
    let { code, expire } = await reponse.json()
    assert.match(code, /^ITO-[2-9A-HJKMNP-Z]{6}$/)
    assert.match(expire, /^\d{4}-\d{2}-\d{2}$/)
    let fichier = path.join(stockage, `${code}.txt.gz`)
    if (POSIX) assert.equal((await fsp.stat(fichier)).mode & 0o777, 0o600)
    let texte = zlib.gunzipSync(await fsp.readFile(fichier)).toString('utf8')
    assert.ok(!texte.includes('127.0.0.1') && !texte.includes('test-ua'))
    assert.ok(!texte.includes(jwt))
    assert.match(texte, /Filet serveur : oui/)
    assert.ok(fs.readFileSync(path.join(stockage, 'index.jsonl'), 'utf8').includes(code))

    // 5 envois par heure et par source : le 6e est refusé
    await viderLimites()
    for (let i = 0; i < 5; i++) assert.equal((await envoyer(gz(rapportValide()))).status, 201)
    assert.equal((await envoyer(gz(rapportValide()))).status, 429)

    // purge : un rapport daté de 31 jours disparaît au passage suivant
    await viderLimites()
    let vieux = new Date(Date.now() - 31 * 24 * 3600 * 1000)
    await fsp.utimes(fichier, vieux, vieux)
    await fsp.rm(path.join(stockage, '.purge'), { force: true })
    assert.equal((await envoyer(gz(rapportValide()))).status, 201)
    assert.equal(fs.existsSync(fichier), false)

    // outil en ligne de commande : résumé
    let dernier = fs.readFileSync(path.join(stockage, 'index.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)).at(-1).code
    let outil = spawnSync('php', [OUTIL, dernier.slice(4).toLowerCase()], { encoding: 'utf8', env: { ...process.env, ITORIA_RAPPORTS: stockage } })
    assert.equal(outil.status, 0, outil.stderr)
    assert.match(outil.stdout, /Résumé automatique/)
    assert.match(outil.stdout, /Caused by/)
    assert.match(outil.stdout, /ajoute : x\.jar/)
})

test('34 bis. Purge sans nouvel envoi, quota libéré, outil : périmés jamais affichés, --purger, filet élargi, copie privée', { skip: !PHP && 'php introuvable' }, async t => {
    let stockage = await fsp.mkdtemp(path.join(os.tmpdir(), 'itoria-php-'))
    t.after(() => fsp.rm(stockage, { recursive: true, force: true }))
    let port = await portLibre()
    let serveur = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', SERVEUR], { env: { ...process.env, ITORIA_RAPPORTS: stockage }, stdio: 'ignore' })
    t.after(() => serveur.kill())
    let url = `http://127.0.0.1:${port}/rapport/index.php`
    for (let i = 0; i < 50; i++) {
        try {
            await nodeFetch(url)
            break
        } catch {
            await new Promise(r => setTimeout(r, 100))
        }
    }
    await fsp.mkdir(path.join(stockage, 'limites'), { recursive: true })
    let envoyer = objet => nodeFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/gzip', 'X-Itoria-Rapport': '1' }, body: zlib.gzipSync(Buffer.from(JSON.stringify(objet))) })
    let outil = (...args) => spawnSync('php', [OUTIL, ...args], { encoding: 'utf8', env: { ...process.env, ITORIA_RAPPORTS: stockage } })
    let vieillir = async fichier => {
        let vieux = new Date(Date.now() - 31 * 24 * 3600 * 1000)
        await fsp.utimes(fichier, vieux, vieux)
    }

    // filet : C1, bidi retirés ; une frame module@version n'est pas un e-mail
    let reponse = await envoyer(rapportValide({ description: 'a\u009b31mb‮c', fichiers: [
        { id: 'latest', libelle: 'Journal', tailleOrigine: 1, coupe: false, contenu: 'at MC-BOOTSTRAP/io.netty.transport@4.1.82.Final/io.netty.X\nmail a@exemple.fr' }
    ] }))
    assert.equal(reponse.status, 201)
    let { code } = await reponse.json()
    let fichier = path.join(stockage, `${code}.txt.gz`)
    let texte = zlib.gunzipSync(await fsp.readFile(fichier)).toString('utf8')
    assert.ok(!/[\u0080-\u009f‪-‮]/.test(texte))
    assert.match(texte, /io\.netty\.transport@4\.1\.82\.Final\//)
    assert.match(texte, /mail <EMAIL>/)

    // un rapport périmé est purgé par une simple visite (GET), sans nouvel envoi
    await vieillir(fichier)
    await fsp.rm(path.join(stockage, '.purge'), { force: true })
    assert.equal((await nodeFetch(url)).status, 405)
    assert.equal(fs.existsSync(fichier), false)

    // quota atteint : 503, puis libéré dès que la purge recalcule la taille
    await fsp.writeFile(path.join(stockage, 'limites', 'taille.json'), JSON.stringify({ octets: 2 ** 31 }))
    assert.equal((await envoyer(rapportValide())).status, 503)
    await fsp.rm(path.join(stockage, '.purge'), { force: true })
    let libre = await envoyer(rapportValide())
    assert.equal(libre.status, 201)
    let second = (await libre.json()).code

    // outil : un rapport périmé non supprimé n'est jamais affiché ; --purger le supprime
    let chemin = path.join(stockage, `${second}.txt.gz`)
    await vieillir(chemin)
    if (process.getuid?.() !== 0) {
        // dossier en lecture seule : la purge échoue, l'outil refuse quand même d'afficher le rapport périmé
        await fsp.chmod(stockage, 0o500)
        let lecture = outil(second)
        await fsp.chmod(stockage, 0o700)
        assert.notEqual(lecture.status, 0)
        assert.match(lecture.stderr, /introuvable/)
    }
    let purge = outil('--purger')
    assert.equal(purge.status, 0, purge.stderr)
    assert.equal(fs.existsSync(chemin), false)
    assert.ok(!fs.readFileSync(path.join(stockage, 'index.jsonl'), 'utf8').includes(second))

    // --extraire : copie en 0600
    let dernier = (await (await envoyer(rapportValide())).json()).code
    let dossier = await fsp.mkdtemp(path.join(os.tmpdir(), 'itoria-extrait-'))
    t.after(() => fsp.rm(dossier, { recursive: true, force: true }))
    let extrait = outil(dernier, '--extraire', dossier)
    assert.equal(extrait.status, 0, extrait.stderr)
    if (POSIX) assert.equal((await fsp.stat(path.join(dossier, `${dernier}.txt`))).mode & 0o777, 0o600)
    // --supprimer met à jour la taille tenue pour le quota
    assert.equal(outil(dernier, '--supprimer', '--oui').status, 0)
    assert.equal(JSON.parse(fs.readFileSync(path.join(stockage, 'limites', 'taille.json'), 'utf8')).octets, 0)
})

// Le JSON est construit à la main ici (champ `origine` compris) : ces tests ne dépendent d'aucun code de src/.
test('34 ter. Origine du rapport (manuel, auto-plantage, auto-partie), quotas séparés, réserve de stockage, outil', { skip: !PHP && 'php introuvable' }, async t => {
    let stockage = await fsp.mkdtemp(path.join(os.tmpdir(), 'itoria-php-'))
    t.after(() => fsp.rm(stockage, { recursive: true, force: true }))
    let port = await portLibre()
    let serveur = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', SERVEUR], { env: { ...process.env, ITORIA_RAPPORTS: stockage }, stdio: 'ignore' })
    t.after(() => serveur.kill())
    let url = `http://127.0.0.1:${port}/rapport/index.php`
    for (let i = 0; i < 50; i++) {
        try {
            await nodeFetch(url)
            break
        } catch {
            await new Promise(r => setTimeout(r, 100))
        }
    }
    let limites = path.join(stockage, 'limites')
    // En-tête X-Itoria-Origine : par défaut celui que le launcher enverrait (l'origine du JSON si elle est
    // connue, sinon aucun en-tête, comme un launcher d'avant l'envoi automatique). `entete` l'impose ; null : aucun.
    let ORIGINES = ['manuel', 'auto-plantage', 'auto-partie']
    let entetes = entete => ({ 'Content-Type': 'application/gzip', 'X-Itoria-Rapport': '1', ...(entete == null ? {} : { 'X-Itoria-Origine': entete }) })
    let envoyerBrut = (corps, entete = null) => nodeFetch(url, { method: 'POST', headers: entetes(entete), body: corps })
    let envoyer = (objet, entete = ORIGINES.includes(objet.origine) ? objet.origine : null) => envoyerBrut(zlib.gzipSync(Buffer.from(JSON.stringify(objet))), entete)
    let statut = async (objet, entete) => (await envoyer(objet, entete)).status
    let manuel = () => rapportValide()
    let auto = (origine = 'auto-plantage') => rapportValide({ origine, description: '' })
    let viderLimites = async () => {
        await fsp.rm(limites, { recursive: true, force: true })
        await fsp.mkdir(limites, { recursive: true })
    }
    let heure = () => new Date().toISOString().slice(0, 13).replace(/[-T]/g, '')
    let compteurs = prefixe => {
        try {
            return JSON.parse(fs.readFileSync(path.join(limites, `${prefixe}${heure()}.json`), 'utf8'))
        } catch {
            return {}
        }
    }
    // fichiers de compteurs horaires présents dans limites/ (taille.json et les sels à part)
    let fichiersCompteurs = () => fs.readdirSync(limites).filter(nom => /\d{10}\.json$/.test(nom)).sort()
    let index = () => fs.readFileSync(path.join(stockage, 'index.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l))
    let texteDe = async code => zlib.gunzipSync(await fsp.readFile(path.join(stockage, `${code}.txt.gz`))).toString('utf8')
    let outil = (...args) => spawnSync('php', [OUTIL, ...args], { encoding: 'utf8', env: { ...process.env, ITORIA_RAPPORTS: stockage } })

    // origine absente : manuel, compté sur le compteur manuel seulement
    let reponse = await envoyer(manuel())
    assert.equal(reponse.status, 201)
    let codeManuel = (await reponse.json()).code
    assert.match(await texteDe(codeManuel), /^Origine : manuel$/m)
    assert.equal(index().find(l => l.code === codeManuel).origine, 'manuel')
    assert.equal(compteurs('')._total, 1)
    assert.equal(compteurs('auto-')._total, undefined)

    // origine "manuel" écrite en toutes lettres (JSON et en-tête) : acceptée, même compteur
    assert.equal(await statut(rapportValide({ origine: 'manuel' })), 201)
    assert.equal(compteurs('')._total, 2)
    // en-tête « manuel » et champ JSON absent, ou l'inverse : même chose, toujours manuel
    assert.equal(await statut(manuel(), 'manuel'), 201)
    assert.equal(await statut(rapportValide({ origine: 'manuel' }), null), 201)
    assert.equal(compteurs('')._total, 4)
    await viderLimites()
    assert.equal(await statut(manuel()), 201)
    assert.equal(await statut(manuel()), 201)

    // les deux origines automatiques : acceptées, stockées, réponse inchangée, comptées à part
    let codes = {}
    for (let origine of ['auto-plantage', 'auto-partie']) {
        reponse = await envoyer(auto(origine))
        assert.equal(reponse.status, 201)
        let corps = await reponse.json()
        assert.deepEqual(Object.keys(corps).sort(), ['code', 'expire'])
        codes[origine] = corps.code
        let texte = await texteDe(corps.code)
        assert.match(texte, new RegExp(`^Origine : ${origine}$`, 'm'))
        assert.match(texte, /^Description : \(aucune\)$/m)
        assert.equal(index().find(l => l.code === corps.code).origine, origine)
    }
    assert.equal(compteurs('auto-')._total, 2)
    assert.equal(compteurs('')._total, 2)

    // origine invalide : 400, rien de stocké, ni le compteur manuel ni le compteur automatique ne bougent
    let avant = index().length
    for (let origine of ['auto', 'AUTO-PLANTAGE', 'autre', '', 42, null, ['manuel'], { a: 1 }]) {
        assert.equal(await statut(rapportValide({ origine })), 400, `origine ${JSON.stringify(origine)}`)
    }
    assert.equal(index().length, avant)
    assert.equal(compteurs('')._total, 2)
    assert.equal(compteurs('auto-')._total, 2)
    assert.equal(compteurs('illisible-')._total, 8)

    // en-tête X-Itoria-Origine inconnu : 400 avant toute lecture du corps (même valide), compté comme illisible
    await viderLimites()
    avant = index().length
    for (let entete of ['auto', 'AUTO-PLANTAGE', 'Manuel', 'autre', '', 'manuel, auto-partie']) {
        assert.equal(await statut(manuel(), entete), 400, `en-tête ${JSON.stringify(entete)}`)
    }
    assert.equal(compteurs('illisible-')._total, 6)
    // en-tête et champ JSON en désaccord : 400, compté comme illisible, ni manuel ni automatique
    let desaccords = [
        [auto('auto-plantage'), null], [auto('auto-partie'), 'manuel'], [manuel(), 'auto-plantage'],
        [rapportValide({ origine: 'manuel' }), 'auto-partie']
    ]
    for (let [objet, entete] of desaccords) {
        assert.equal(await statut(objet, entete), 400, `JSON ${objet.origine}, en-tête ${entete}`)
    }
    assert.equal(compteurs('illisible-')._total, 10)
    assert.equal(compteurs('')._total, undefined)
    assert.equal(compteurs('auto-')._total, undefined)
    assert.equal(index().length, avant)
    await viderLimites()
    // les deux origines automatiques ne sont pas interchangeables non plus
    assert.equal(await statut(auto('auto-partie'), 'auto-plantage'), 400)
    assert.equal(await statut(auto('auto-plantage'), 'auto-partie'), 400)
    assert.equal(compteurs('illisible-')._total, 2)
    assert.equal(compteurs('auto-')._total, undefined)
    await viderLimites()
    for (let origine of ['auto-plantage', 'auto-partie']) assert.equal(await statut(auto(origine)), 201)
    assert.equal(await statut(manuel()), 201)
    assert.equal(await statut(manuel()), 201)

    // outil : origine dans la liste, filtre, et dans la lecture d'un rapport
    let liste = outil()
    assert.equal(liste.status, 0, liste.stderr)
    assert.match(liste.stdout, /Origine/)
    assert.match(liste.stdout, new RegExp(`${codeManuel}.* manuel`))
    assert.match(liste.stdout, new RegExp(`${codes['auto-plantage']}.* auto-plantage`))
    let filtree = outil('--origine', 'auto-partie')
    assert.equal(filtree.status, 0, filtree.stderr)
    assert.ok(filtree.stdout.includes(codes['auto-partie']))
    assert.ok(!filtree.stdout.includes(codes['auto-plantage']) && !filtree.stdout.includes(codeManuel))
    let autos = outil('--origine', 'auto')
    assert.ok(autos.stdout.includes(codes['auto-partie']) && autos.stdout.includes(codes['auto-plantage']) && !autos.stdout.includes(codeManuel))
    assert.ok(outil('--origine', 'manuel').stdout.includes(codeManuel))
    assert.notEqual(outil('--origine', 'nimporte').status, 0)
    assert.match(outil(codes['auto-plantage']).stdout, /Origine : auto-plantage \(envoi automatique après un plantage\)/)
    assert.match(outil(codeManuel).stdout, /Origine : manuel \(fenêtre/)
    // index d'avant l'envoi automatique (pas de champ origine) : affiché comme manuel
    let lignes = fs.readFileSync(path.join(stockage, 'index.jsonl'), 'utf8').trim().split('\n')
    let ancienne = JSON.parse(lignes[0])
    delete ancienne.origine
    await fsp.writeFile(path.join(stockage, 'index.jsonl'), [JSON.stringify(ancienne), ...lignes.slice(1)].join('\n') + '\n')
    assert.ok(outil('--origine', 'manuel').stdout.includes(ancienne.code))

    // quota automatique : 3 par heure et par source (les deux origines automatiques partagent le compteur)
    await viderLimites()
    assert.equal(await statut(auto('auto-plantage')), 201)
    assert.equal(await statut(auto('auto-partie')), 201)
    assert.equal(await statut(auto('auto-plantage')), 201)
    assert.equal(await statut(auto('auto-partie')), 429)
    assert.equal(await statut(auto('auto-plantage')), 429)
    // une famille épuisée refuse AVANT la lecture du corps. Preuve : avec l'en-tête automatique, un corps
    // qui n'est pas du gzip reçoit 429 et non 400, et n'est pas compté comme illisible. Rien d'autre n'est compté.
    assert.equal((await envoyerBrut(Buffer.from('pas du gzip'), 'auto-partie')).status, 429)
    assert.equal(compteurs('illisible-')._total, undefined)
    assert.equal(compteurs('auto-')._total, 3)
    assert.deepEqual(fichiersCompteurs(), [`auto-${heure()}.json`])
    // … l'automatique épuisé ne bloque pas le manuel et n'a rien pris sur son quota : 5 envois passent encore
    assert.equal(compteurs('')._total, undefined)
    for (let i = 0; i < 5; i++) assert.equal(await statut(manuel()), 201)
    assert.equal(await statut(manuel()), 429)
    assert.equal(compteurs('')._total, 5)
    assert.equal(compteurs('auto-')._total, 3)
    // les deux épuisés : tout est refusé avant lecture, rien n'est compté
    assert.equal(await statut(auto()), 429)
    assert.equal((await envoyerBrut(Buffer.from('pas du gzip'))).status, 429)
    assert.equal((await envoyerBrut(Buffer.from('pas du gzip'), 'manuel')).status, 429)
    assert.equal(compteurs('illisible-')._total, undefined)
    assert.equal(compteurs('refus-')._total, undefined)

    // inversement : le manuel épuisé ne bloque pas l'automatique
    await viderLimites()
    for (let i = 0; i < 5; i++) assert.equal(await statut(manuel()), 201)
    assert.equal(await statut(manuel()), 429)
    assert.equal(compteurs('auto-')._total, undefined)
    for (let i = 0; i < 3; i++) assert.equal(await statut(auto()), 201)
    assert.equal(await statut(auto()), 429)

    // NON-RÉGRESSION (défaut du 2026-12-02) : des envois automatiques refusés ne bloquent JAMAIS le bouton.
    // Avant, chaque refus était compté dans une famille « refus » commune : au 20e, tout envoi de la source
    // était refusé, bouton compris. 3 envois automatiques acceptés, 25 refusés, puis le manuel passe toujours.
    await viderLimites()
    for (let i = 0; i < 3; i++) assert.equal(await statut(auto('auto-partie')), 201)
    for (let i = 0; i < 25; i++) assert.equal(await statut(auto(i % 2 ? 'auto-partie' : 'auto-plantage')), 429, `refus automatique ${i + 1}`)
    assert.deepEqual(fichiersCompteurs(), [`auto-${heure()}.json`])
    assert.equal(compteurs('auto-')._total, 3)
    for (let i = 0; i < 5; i++) assert.equal(await statut(rapportValide({ origine: 'manuel', description: 'bouton' })), 201, `manuel ${i + 1} après 25 refus automatiques`)
    assert.equal(await statut(manuel()), 429)
    assert.equal(compteurs('')._total, 5)
    // sens inverse : 25 envois manuels refusés ne bloquent pas l'automatique et ne comptent nulle part
    await viderLimites()
    for (let i = 0; i < 5; i++) assert.equal(await statut(manuel()), 201)
    for (let i = 0; i < 25; i++) assert.equal(await statut(manuel(), i % 2 ? 'manuel' : null), 429, `refus manuel ${i + 1}`)
    assert.deepEqual(fichiersCompteurs(), [`${heure()}.json`])
    assert.equal(compteurs('')._total, 5)
    for (let i = 0; i < 3; i++) assert.equal(await statut(auto()), 201)
    assert.equal(await statut(auto()), 429)
    // refusés avant lecture : même un corps illisible reçoit 429 (et non 400), et rien n'est compté
    assert.equal((await envoyerBrut(Buffer.from('pas du gzip'))).status, 429)
    assert.equal(compteurs('illisible-')._total, undefined)
    // 503 de la réserve de stockage : 25 refus automatiques, le manuel passe toujours
    await viderLimites()
    await fsp.writeFile(path.join(limites, 'taille.json'), JSON.stringify({ octets: 858993459 }))
    for (let i = 0; i < 25; i++) assert.equal(await statut(auto()), 503)
    assert.equal((await envoyerBrut(Buffer.from('pas du gzip'), 'auto-plantage')).status, 503)
    assert.equal(await statut(manuel()), 201)
    assert.deepEqual(fichiersCompteurs(), [`${heure()}.json`])

    // plafonds sur 24 h, toutes sources : 150 pour l'automatique, 300 pour le manuel, chacun de son côté
    await viderLimites()
    await fsp.writeFile(path.join(limites, `auto-${heure()}.json`), JSON.stringify({ _total: 150 }))
    assert.equal(await statut(auto()), 429)
    assert.equal(await statut(manuel()), 201)
    await viderLimites()
    await fsp.writeFile(path.join(limites, `${heure()}.json`), JSON.stringify({ _total: 300 }))
    assert.equal(await statut(manuel()), 429)
    assert.equal(await statut(auto()), 201)
    await viderLimites()
    await fsp.writeFile(path.join(limites, `auto-${heure()}.json`), JSON.stringify({ _total: 149 }))
    await fsp.writeFile(path.join(limites, `${heure()}.json`), JSON.stringify({ _total: 299 }))
    assert.equal(await statut(auto()), 201)
    assert.equal(await statut(auto()), 429)
    assert.equal(await statut(manuel()), 201)
    assert.equal(await statut(manuel()), 429)

    // réserve de stockage : à 80 % du quota, l'automatique est refusé (503), le manuel passe encore
    await viderLimites()
    await fsp.writeFile(path.join(limites, 'taille.json'), JSON.stringify({ octets: 858993459 }))
    assert.equal(await statut(auto()), 503)
    assert.equal(compteurs('auto-')._total, undefined)
    assert.equal(await statut(manuel()), 201)
    await fsp.writeFile(path.join(limites, 'taille.json'), JSON.stringify({ octets: 858993458 - 4096 }))
    assert.equal(await statut(auto()), 201)

    // corps illisibles : comptés à part (10 par heure et par source), puis refusés avant lecture
    await viderLimites()
    for (let i = 0; i < 10; i++) assert.equal((await envoyerBrut(Buffer.from('pas du gzip'), [null, 'manuel', 'auto-partie', 'inconnue'][i % 4])).status, 400)
    assert.equal(compteurs('')._total, undefined)
    assert.equal(compteurs('auto-')._total, undefined)
    assert.equal(compteurs('illisible-')._total, 10)
    assert.equal(await statut(manuel()), 429)
    assert.equal(await statut(auto()), 429)
    assert.equal(await statut(manuel(), 'inconnue'), 429)
    assert.equal(compteurs('illisible-')._total, 10)

    // purge : les vieux compteurs automatiques et illisibles disparaissent comme les compteurs manuels, de même
    // qu'un fichier refus-* laissé par une version précédente du point d'envoi
    await viderLimites()
    let vieux = new Date(Date.now() - 3 * 24 * 3600 * 1000)
    for (let nom of ['2026010100.json', 'auto-2026010100.json', 'illisible-2026010100.json', 'refus-2026010100.json']) {
        await fsp.writeFile(path.join(limites, nom), '{"_total":1}')
        await fsp.utimes(path.join(limites, nom), vieux, vieux)
    }
    await fsp.rm(path.join(stockage, '.purge'), { force: true })
    assert.equal(await statut(auto()), 201)
    for (let nom of ['2026010100.json', 'auto-2026010100.json', 'illisible-2026010100.json', 'refus-2026010100.json']) {
        assert.equal(fs.existsSync(path.join(limites, nom)), false, nom)
    }
    assert.ok(fs.existsSync(path.join(limites, `auto-${heure()}.json`)))
})

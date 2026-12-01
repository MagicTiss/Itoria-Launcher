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
    assert.equal((await fsp.stat(fichier)).mode & 0o777, 0o600)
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
    assert.equal((await fsp.stat(path.join(dossier, `${dernier}.txt`))).mode & 0o777, 0o600)
    // --supprimer met à jour la taille tenue pour le quota
    assert.equal(outil(dernier, '--supprimer', '--oui').status, 0)
    assert.equal(JSON.parse(fs.readFileSync(path.join(stockage, 'limites', 'taille.json'), 'utf8')).octets, 0)
})

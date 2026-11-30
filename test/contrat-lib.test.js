// Test de contrat avec la vraie minecraft-java-core, sans réseau (cas 23 de la spécification).
// Il vérifie les deux comportements de la lib sur lesquels reposent les règles par chemin :
// un chemin exact dans `ignored` n'est jamais écrasé ni supprimé, et une entrée de dossier
// protège de la suppression tout ce qui est dessous. À relancer tel quel à chaque montée de version.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
// Le paquet n'exporte que son point d'entrée : on charge le fichier par son chemin.
const dossierLib = path.join(__dirname, '..', 'node_modules', 'minecraft-java-core')
const Bundle = require(path.join(dossierLib, 'build', 'Minecraft', 'Minecraft-Bundle.js')).default
const regles = require('../src/assets/js/synchro/regles.js')
const { photographier } = require('../src/assets/js/synchro/synchro.js')

const sha1 = contenu => crypto.createHash('sha1').update(contenu).digest('hex')

test('la version installée est celle épinglée dans package.json', () => {
    let demandee = require('../package.json').dependencies['minecraft-java-core']
    assert.match(demandee, /^\d+\.\d+\.\d+$/, 'minecraft-java-core doit être épinglé à une version exacte')
    assert.equal(JSON.parse(fs.readFileSync(path.join(dossierLib, 'package.json'), 'utf8')).version, demandee)
})

test('23. contrat : checkBundle et checkFiles avec le ignored calculé', async t => {
    let racine = fs.mkdtempSync(path.join(os.tmpdir(), 'itoria-contrat-')).replace(/\\/g, '/')
    t.after(() => fs.rmSync(racine, { recursive: true, force: true }))
    let instance = `${racine}/instances/Itoria`
    let ecrire = (chemin, contenu) => {
        fs.mkdirSync(path.dirname(`${instance}/${chemin}`), { recursive: true })
        fs.writeFileSync(`${instance}/${chemin}`, contenu)
    }

    let serveur = {
        'mods/a.jar': 'mod-a',
        'mods/b.jar': 'mod-b v2',
        'config/camera-client.toml': 'camera du serveur',   // règle imposed exacte
        'config/jei/jei.toml': 'jei du serveur',            // règle default par motif
        'config/jei/nouveau.toml': 'nouveau du serveur',    // default, absent chez le joueur
        'config/implicite.toml': 'implicite du serveur',    // sous config, sans règle
        'config/identique.toml': 'identique',
        'options.txt': 'options du serveur',                // hérité exact
        'extras/servi.cfg': 'extra du serveur'
    }
    let joueur = {
        'mods/a.jar': 'mod-a',
        'mods/b.jar': 'mod-b v1',
        'mods/old.jar': 'mod retiré du serveur',
        'mods/garde-local.jar': 'gardé par une règle default',
        'config/camera-client.toml': 'camera du joueur',
        'config/jei/jei.toml': 'jei du joueur',
        'config/implicite.toml': 'implicite du joueur',
        'config/identique.toml': 'identique',
        'config/perso.toml': 'réglage personnel',
        'saves/monde/level.dat': 'monde',
        'options.txt': 'options du joueur',
        'extras/ancien.cfg': 'imposé retiré de l\'instance',
        'libre.txt': 'ni servi ni protégé'
    }
    for (let [chemin, contenu] of Object.entries(joueur)) ecrire(chemin, contenu)

    let ignoredBloc = ['config', 'saves', 'options.txt']
    let rules = [
        { path: 'config/camera-client.toml', mode: 'imposed' },
        { path: 'config/jei/*', mode: 'default' },
        { path: 'mods/garde-*.jar', mode: 'default' },
        { path: 'extras/**', mode: 'imposed' }
    ]
    let servis = regles.validerListe(Object.entries(serveur).map(([chemin, contenu]) => ({
        path: chemin, hash: sha1(contenu), size: Buffer.byteLength(contenu), url: `http://serveur.test/${chemin}`
    }))).servis
    let locaux = await photographier(instance, regles.dossiersExclus(ignoredBloc, servis, regles.compilerRegles(rules).regles))
    let plan = regles.preparerPlan({ rules, ignored: ignoredBloc, verify: true, servis, locaux, precedent: {} })

    // La liste telle que la lib la construit dans GetAssetsOthers.
    let liste = () => servis.map(servi => ({
        sha1: servi.hash, size: servi.size, type: servi.path.split('/')[0],
        path: `instances/Itoria/${servi.path}`, url: `http://serveur.test/${servi.path}`
    }))
    let bundle = new Bundle({ path: racine, instance: 'Itoria', ignored: plan.ignored })

    let aTelecharger = (await bundle.checkBundle(liste())).map(fichier => fichier.path.replace(`${instance}/`, '')).sort()
    assert.deepEqual(aTelecharger, [
        'config/camera-client.toml',   // imposé modifié : téléchargé
        'config/implicite.toml',       // servi sous `config` sans règle : téléchargé (comportement actuel)
        'config/jei/nouveau.toml',     // « par défaut » absent : déposé
        'extras/servi.cfg',            // imposé absent : déposé
        'mods/b.jar'                   // mod mis à jour
    ])
    // le « par défaut » modifié et options.txt ne sont pas retéléchargés
    assert.ok(!aTelecharger.includes('config/jei/jei.toml'))
    assert.ok(!aTelecharger.includes('options.txt'))

    // Ces fichiers figurent dans les écritures prévues par le plan (les mods n'y sont pas).
    let decisions = new Map(plan.candidats.map(candidat => [candidat.path, { decision: 'copier' }]))
    decisions.set('config/identique.toml', { decision: 'rien', sha1Local: sha1('identique') })
    let attendues = regles.ecrituresAttendues(plan, decisions).map(attendue => attendue.path).sort()
    assert.deepEqual(attendues, aTelecharger.filter(chemin => !chemin.startsWith('mods/')))

    let listeVerifiee = liste()
    await bundle.checkBundle(listeVerifiee)
    await bundle.checkFiles(listeVerifiee)

    let restants = [...(await photographier(instance)).keys()].sort()
    assert.deepEqual(restants, [
        'config/camera-client.toml',
        'config/identique.toml',
        'config/implicite.toml',
        'config/jei/jei.toml',
        'config/perso.toml',          // sous un dossier ignoré : intact
        'extras/ancien.cfg',          // imposé retiré de l'instance : conservé
        'mods/a.jar',
        'mods/b.jar',
        'mods/garde-local.jar',       // « par défaut » local non servi : conservé
        'options.txt',
        'saves/monde/level.dat'       // dossier ignoré : intact
    ])
    assert.ok(!restants.includes('mods/old.jar'))   // mod non servi : supprimé
    assert.ok(!restants.includes('libre.txt'))
    assert.deepEqual(plan.suppressionsPrevues, ['libre.txt', 'mods/old.jar'])
    // checkBundle et checkFiles ne modifient aucun contenu (les téléchargements viennent après)
    for (let chemin of restants) assert.equal(fs.readFileSync(`${instance}/${chemin}`, 'utf8'), joueur[chemin], chemin)

    // Sans rules, la lib reçoit le ignored d'origine : même liste à télécharger qu'aujourd'hui.
    let sansRegles = regles.preparerPlan({ ignored: ignoredBloc, verify: true, servis, locaux })
    assert.deepStrictEqual(sansRegles.ignored, ignoredBloc)
})

test('32. contrat : liens symboliques et erreur synchrone de Launch', async t => {
    let racine = fs.mkdtempSync(path.join(os.tmpdir(), 'itoria-contrat-')).replace(/\\/g, '/')
    t.after(() => fs.rmSync(racine, { recursive: true, force: true }))
    let instance = `${racine}/instances/Itoria`
    let ecrire = (chemin, contenu) => {
        fs.mkdirSync(path.dirname(`${racine}/${chemin}`), { recursive: true })
        fs.writeFileSync(`${racine}/${chemin}`, contenu)
    }
    ecrire('instances/Itoria/mods/a.jar', 'mod-a')
    ecrire('partage-config/camera-client.toml', 'camera du joueur')
    ecrire('partage-points/points.txt', 'points')
    ecrire('partage-libre/x.txt', 'x')
    let liensPossibles = true
    try {
        fs.symlinkSync(`${racine}/partage-config`, `${instance}/config`, 'dir')
        fs.symlinkSync(`${racine}/partage-points`, `${instance}/XaeroWaypoints`, 'dir')
    } catch (erreur) {
        if (erreur.code !== 'EPERM') throw erreur
        liensPossibles = false
    }

    if (liensPossibles) {
        let ignoredBloc = ['config', 'saves']
        let rules = [{ path: 'config/camera-client.toml', mode: 'imposed' }, { path: 'XaeroWaypoints', mode: 'ignored' }]
        let serveur = { 'mods/a.jar': 'mod-a', 'config/camera-client.toml': 'camera du serveur' }
        let servis = regles.validerListe(Object.entries(serveur).map(([chemin, contenu]) => ({
            path: chemin, hash: sha1(contenu), size: Buffer.byteLength(contenu)
        }))).servis
        let liens = []
        let locaux = await photographier(instance, regles.dossiersExclus(ignoredBloc, servis, regles.compilerRegles(rules).regles), liens)
        let plan = regles.preparerPlan({ rules, ignored: ignoredBloc, verify: true, servis, locaux, liens })
        let liste = servis.map(servi => ({
            sha1: servi.hash, size: servi.size, type: servi.path.split('/')[0],
            path: `instances/Itoria/${servi.path}`, url: `http://serveur.test/${servi.path}`
        }))
        let bundle = new Bundle({ path: racine, instance: 'Itoria', ignored: plan.ignored })
        // l'imposé derrière le lien n'est pas retéléchargé : la lib n'écrase pas le fichier réel du joueur
        assert.deepEqual(await bundle.checkBundle(liste), [])
        await bundle.checkFiles(liste)
        assert.equal(fs.readFileSync(`${racine}/partage-config/camera-client.toml`, 'utf8'), 'camera du joueur')
        // le dossier lié visé par une règle garde son contenu
        assert.equal(fs.readFileSync(`${racine}/partage-points/points.txt`, 'utf8'), 'points')
        assert.ok(fs.lstatSync(`${instance}/XaeroWaypoints`).isSymbolicLink())
    }

    // Launch émet 'error' de façon synchrone sans compte : l'écouteur doit être posé avant l'appel.
    let { Launch } = require(path.join(dossierLib, 'build', 'Index.js'))
    let { erreurLibFatale } = require('../src/assets/js/synchro/synchro.js')
    let launch = new Launch()
    let recues = []
    launch.on('error', erreur => recues.push(erreur))
    await launch.Launch({ path: racine, instance: 'Itoria', authenticator: undefined, loader: { type: 'none', build: 'latest', enable: false } })
    assert.deepEqual(recues, [{ error: 'Authenticator not found' }])
    assert.equal(erreurLibFatale(recues[0]), true)
})

test('24. contrat : avec verify, checkFiles ne supprime rien derrière un dossier lié', async t => {
    let racine = fs.mkdtempSync(path.join(os.tmpdir(), 'itoria-contrat-lien-')).replace(/\\/g, '/')
    t.after(() => fs.rmSync(racine, { recursive: true, force: true }))
    let instance = `${racine}/instances/Itoria`
    let partage = `${racine}/partage-mods`
    fs.mkdirSync(`${instance}/config`, { recursive: true })
    fs.mkdirSync(partage, { recursive: true })
    fs.writeFileSync(`${instance}/libre.txt`, 'ni servi ni protégé')
    fs.writeFileSync(`${partage}/a.jar`, 'mod-a')
    fs.writeFileSync(`${partage}/autre-instance.jar`, 'mod d\'une autre instance')
    try {
        fs.symlinkSync(partage, `${instance}/mods`, 'dir')
    } catch (erreur) {
        if (erreur.code === 'EPERM') return t.skip('liens symboliques non autorisés sur cette machine')
        throw erreur
    }

    // instance sans clé rules, comme en 2.0.0
    let servis = [{ path: 'mods/a.jar', hash: sha1('mod-a'), size: 5 }]
    let liens = []
    let locaux = await photographier(instance, [], liens)
    assert.deepEqual(liens, ['mods'])
    let plan = regles.preparerPlan({ ignored: ['config'], verify: true, servis, locaux, liens })
    assert.deepEqual(plan.ignored, ['config', 'mods'])

    let bundle = new Bundle({ path: racine, instance: 'Itoria', ignored: plan.ignored })
    await bundle.checkFiles(servis.map(servi => ({ path: `${instance}/${servi.path}`, sha1: servi.hash, size: servi.size })))

    // le dossier partagé est intact, le reste de l'instance est nettoyé comme d'habitude
    assert.deepEqual(fs.readdirSync(partage).sort(), ['a.jar', 'autre-instance.jar'])
    assert.ok(!fs.existsSync(`${instance}/libre.txt`))

    // le fichier servi derrière le lien n'est pas gelé : checkBundle le redemande si son sha1 a changé
    let aTelecharger = await bundle.checkBundle([{ path: `instances/Itoria/mods/a.jar`, sha1: sha1('mod-a v2'), size: 8, type: 'MOD' }])
    assert.equal(aTelecharger.length, 1)
})

// Tests de utils/instances.js : lecture bornée de /instances et choix de l'instance à lancer.
const test = require('node:test')
const assert = require('node:assert/strict')
const net = require('node:net')
const http = require('node:http')
const nodeFetch = require('node-fetch')
const { chargerInstances, instanceAutorisee, choisirInstance } = require('../src/assets/js/utils/instances.js')

const LISTE = [
    { name: 'Survie Cobblemon', whitelistActive: true, whitelist: ['CompteA'] },
    { name: 'Itoria', whitelistActive: false, whitelist: [] },
    { name: 'Test', whitelistActive: false, whitelist: [] }
]

function ecouter(serveur) {
    return new Promise(resoudre => serveur.listen(0, '127.0.0.1', () => resoudre(serveur.address().port)))
}

test('37. chargerInstances : un serveur qui accepte la connexion sans répondre fait échouer l\'appel', async t => {
    let prises = []
    let muet = net.createServer(prise => { prises.push(prise) })
    let port = await ecouter(muet)
    t.after(() => { for (let prise of prises) prise.destroy(); muet.close() })

    let debut = Date.now()
    // le vrai node-fetch du launcher, avec un délai court pour le test
    await assert.rejects(
        chargerInstances(`http://127.0.0.1:${port}/instances`, { fetchImpl: nodeFetch, delaiMs: 300 }),
        erreur => erreur?.error?.message === 'server not accessible'
    )
    assert.ok(Date.now() - debut < 3000, 'le rejet doit arriver au délai, pas après')

    // même un fetch qui ignore l'option timeout est borné par la course
    let jamais = () => new Promise(() => { })
    await assert.rejects(chargerInstances('http://x.test/instances', { fetchImpl: jamais, delaiMs: 50 }), erreur => erreur.error.code === 'ETIMEDOUT')

    // le délai est bien transmis à node-fetch
    let options
    await chargerInstances('http://x.test/instances', { fetchImpl: async (url, opt) => { options = opt; return { ok: true, json: async () => ({}) } }, delaiMs: 1234 })
    assert.equal(options.timeout, 1234)
})

test('38. chargerInstances : liste, statut en erreur, réponse invalide', async t => {
    let reponse = { statut: 200, corps: JSON.stringify({ a: LISTE[0], b: LISTE[1] }) }
    let serveur = http.createServer((requete, res) => { res.writeHead(reponse.statut, { 'content-type': 'application/json' }); res.end(reponse.corps) })
    let port = await ecouter(serveur)
    t.after(() => serveur.close())
    let url = `http://127.0.0.1:${port}/instances`

    assert.deepEqual(await chargerInstances(url, { fetchImpl: nodeFetch }), [LISTE[0], LISTE[1]])
    reponse = { statut: 502, corps: 'Bad Gateway' }
    await assert.rejects(chargerInstances(url, { fetchImpl: nodeFetch }), erreur => erreur.error.message === 'server not accessible')
    reponse = { statut: 200, corps: 'null' }
    await assert.rejects(chargerInstances(url, { fetchImpl: nodeFetch }), erreur => erreur.error.message === 'server not accessible')
})

test('39. choisirInstance : le choix du carrousel ne vaut que si le compte y a droit', () => {
    assert.equal(instanceAutorisee(LISTE[0], 'CompteA'), true)
    assert.equal(instanceAutorisee(LISTE[0], 'CompteB'), false)
    assert.equal(instanceAutorisee(LISTE[0], undefined), false)
    assert.equal(instanceAutorisee(LISTE[1], undefined), true)
    assert.equal(instanceAutorisee(undefined, 'CompteA'), false)

    // compte A : son choix dans le carrousel passe avant la base (l'enregistrement peut être en retard)
    let a = choisirInstance(LISTE, { memoire: 'Survie Cobblemon', base: 'Itoria', compte: 'CompteA' })
    assert.deepEqual([a.instance.name, a.source], ['Survie Cobblemon', 'memoire'])

    // Paramètres ou Connexion a sélectionné le compte B et corrigé la base : la mémoire de l'accueil ne compte plus
    let b = choisirInstance(LISTE, { memoire: 'Survie Cobblemon', base: 'Itoria', compte: 'CompteB' })
    assert.deepEqual([b.instance.name, b.source], ['Itoria', 'base'])
    b = choisirInstance(LISTE, { memoire: 'Survie Cobblemon', base: 'Test', compte: 'CompteB' })
    assert.deepEqual([b.instance.name, b.source], ['Test', 'base'])

    // ni la mémoire ni la base ne sont permises : première instance sans whitelist
    let c = choisirInstance(LISTE, { memoire: 'Survie Cobblemon', base: 'Survie Cobblemon', compte: 'CompteB' })
    assert.deepEqual([c.instance.name, c.source], ['Itoria', 'defaut'])

    // premier lancement, accueil construit hors ligne : rien en mémoire, null en base
    let d = choisirInstance(LISTE, { memoire: undefined, base: null, compte: 'CompteB' })
    assert.deepEqual([d.instance.name, d.source], ['Itoria', 'defaut'])
    // instance retirée du serveur
    assert.equal(choisirInstance(LISTE, { memoire: 'Disparue', base: 'Disparue', compte: 'CompteA' }).instance.name, 'Itoria')

    // rien à lancer
    assert.equal(choisirInstance([LISTE[0]], { memoire: 'Survie Cobblemon', base: null, compte: 'CompteB' }), null)
    assert.equal(choisirInstance([], {}), null)
    assert.equal(choisirInstance(null, {}), null)
})

test('40. home.js, config.js et index.js passent par ces gardes', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    let lire = fichier => fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'js', fichier), 'utf8')

    let home = lire('panels/home.js')
    let lancement = home.slice(home.indexOf('async startGame()'), home.indexOf('launch.Launch(opt);'))
    assert.ok(lancement.includes('choisirInstance(instance, { memoire: this.selectedInstance, base: configClient.instance_select'))
    assert.ok(!lancement.includes('this.selectedInstance ?? configClient.instance_select'))
    assert.ok(lancement.includes('if (!this.carrouselConstruit)'))
    // un seul écouteur sur Jouer, même après une construction relancée
    assert.equal(home.split("querySelector('.play-instance').addEventListener").length, 2)

    assert.ok(lire('utils/config.js').includes('chargerInstances(`${url}/instances`, { fetchImpl: nodeFetch, delaiMs: 10000 })'))

    // écran de démarrage : le bouton de mise à jour ne passe plus par le nettoyeur, qui retire les classes
    let index = lire('index.js')
    assert.ok(!/setStatus\([^)]*download-update/.test(index))
    assert.ok(!index.includes('querySelector(".download-update")'))
    assert.ok(index.includes("bouton.className = 'download-update'"))
})

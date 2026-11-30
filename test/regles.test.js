// Tests du module pur synchro/regles.js (cas 1 à 14 de la spécification).
const test = require('node:test')
const assert = require('node:assert/strict')
const r = require('../src/assets/js/synchro/regles.js')

const regles = brut => r.compilerRegles(brut).regles
const vise = (motif, chemin) => r.meilleureRegle(chemin, regles([{ path: motif, mode: 'default' }])) !== null
const locaux = objet => new Map(Object.entries(objet).map(([chemin, size]) => [chemin, { size, mtimeMs: 1 }]))
const servi = (path, size = 7) => ({ path, hash: 'h-' + path, size })

test('1. normaliserChemin', () => {
    assert.equal(r.normaliserChemin('config\\a.toml'), 'config/a.toml')
    assert.equal(r.normaliserChemin('./config//a.toml/'), 'config/a.toml')
    assert.equal(r.normaliserChemin('config/re\u0301glages.toml'), 'config/r\u00e9glages.toml')
    for (let mauvais of ['', '/etc/x', 'C:/x', 'C:\\x', '../x', 'a/../../x', 42, null, undefined, './', '\\\\serveur\\x']) {
        assert.equal(r.normaliserChemin(mauvais), null, String(mauvais))
    }
    assert.equal(r.cle('Config/RE\u0301glages.TOML'), 'config/r\u00e9glages.toml')
})

test('2. compilerRegles : entrées absentes, invalides, mode inconnu, ***', () => {
    assert.deepEqual(r.compilerRegles(undefined), { regles: [], avertissements: [] })
    assert.deepEqual(r.compilerRegles(null), { regles: [], avertissements: [] })
    for (let autre of [{ path: 'x' }, 'config', 12]) {
        let resultat = r.compilerRegles(autre)
        assert.equal(resultat.regles.length, 0)
        assert.equal(resultat.avertissements.length, 1)
    }

    let resultat = r.compilerRegles([
        { mode: 'imposed' }, { path: 12, mode: 'imposed' }, null, 'config',
        { path: '', mode: 'imposed' }, { path: '/etc/passwd', mode: 'imposed' },
        { path: 'C:/x', mode: 'imposed' }, { path: 'config/../../x', mode: 'imposed' },
        { path: 'config/ok.toml', mode: 'imposed' }
    ])
    assert.equal(resultat.regles.length, 1)
    assert.equal(resultat.regles[0].path, 'config/ok.toml')
    assert.equal(resultat.regles[0].index, 8)
    assert.equal(resultat.avertissements.length, 8)

    let inconnu = r.compilerRegles([{ path: 'a', mode: 'miroir' }, { path: 'b' }])
    assert.deepEqual(inconnu.regles.map(regle => regle.mode), ['default', 'default'])
    assert.equal(inconnu.regles[0].modeDeclare, 'miroir')
    assert.equal(inconnu.avertissements.length, 2)

    let [trois] = regles([{ path: 'config/***/x.toml', mode: 'ignored' }])
    let [deux] = regles([{ path: 'config/**/x.toml', mode: 'ignored' }])
    assert.equal(trois.path, 'config/**/x.toml')
    assert.equal(trois.re.source, deux.re.source)
    assert.equal(trois.exacte, null)
    assert.equal(trois.prefixe, 'config/'.length)
    assert.equal(trois.litteraux, 'config//x.toml'.length)
})

test('3. motifs', () => {
    assert.ok(vise('config/jei/*', 'config/jei/a.toml'))
    assert.ok(!vise('config/jei/*', 'config/jei/sub/a.toml'))
    assert.ok(vise('config/jei/**', 'config/jei/a.toml'))
    assert.ok(vise('config/jei/**', 'config/jei/sub/a.toml'))
    assert.ok(vise('config/jei', 'config/jei'))
    assert.ok(vise('config/jei', 'config/jei/sub/a'))
    assert.ok(vise('config/jei/', 'config/jei/sub/a'))
    assert.ok(!vise('config/jei', 'config/jeialt/a'))
    assert.ok(vise('mods/*.jar', 'mods/a.jar'))
    assert.ok(!vise('mods/*.jar', 'mods/a.jar.disabled'))
    assert.ok(!vise('mods/*.jar', 'mods/sub/a.jar'))
    assert.ok(!vise('config/a.toml', 'config/aXtoml'))
    assert.ok(vise('config/jei/*', 'Config/JEI/A.toml'))
    assert.ok(vise('Config/JEI/A.toml', 'config/jei/a.toml'))
    assert.ok(vise('shaderpacks/Itoria*.zip', 'shaderpacks/Itoria v2 (final).zip'))
    // aucun autre méta-caractère : ?, [, ., + sont littéraux
    assert.ok(vise('config/a?[b]+(c).toml', 'config/a?[b]+(c).toml'))
    assert.ok(!vise('config/a?.toml', 'config/ab.toml'))
    assert.ok(!vise('config/[ab].toml', 'config/a.toml'))
})

test('4. priorité entre règles', () => {
    let gagnant = (liste, chemin) => r.meilleureRegle(chemin, regles(liste))
    // exacte contre motif
    let a = gagnant([{ path: 'config/jei/blacklist.cfg', mode: 'imposed' }, { path: 'config/jei/**', mode: 'ignored' }], 'config/jei/blacklist.cfg')
    assert.equal(a.regle.mode, 'imposed')
    assert.equal(a.exacte, true)
    // préfixe long contre court
    let b = gagnant([{ path: 'config/monmod/**', mode: 'default' }, { path: 'config/**', mode: 'imposed' }], 'config/monmod/a.toml')
    assert.equal(b.regle.mode, 'default')
    assert.equal(b.exacte, false)
    assert.equal(gagnant([{ path: 'config/monmod/**', mode: 'default' }, { path: 'config/**', mode: 'imposed' }], 'config/autre.toml').regle.mode, 'imposed')
    // même préfixe : le plus de caractères littéraux
    assert.equal(gagnant([{ path: 'mods/*', mode: 'ignored' }, { path: 'mods/*.jar', mode: 'imposed' }], 'mods/a.jar').regle.mode, 'imposed')
    // égalité : le mode le plus prudent, quel que soit l'ordre
    for (let liste of [
        [{ path: 'config/*.toml', mode: 'imposed' }, { path: 'config/*.toml', mode: 'ignored' }, { path: 'config/*.toml', mode: 'default' }],
        [{ path: 'config/*.toml', mode: 'ignored' }, { path: 'config/*.toml', mode: 'default' }, { path: 'config/*.toml', mode: 'imposed' }]
    ]) assert.equal(gagnant(liste, 'config/a.toml').regle.mode, 'ignored')
    assert.equal(gagnant([{ path: 'config/*.toml', mode: 'default' }, { path: 'config/*.toml', mode: 'imposed' }], 'config/a.toml').regle.mode, 'default')
    // égalité complète : la dernière déclarée
    assert.equal(gagnant([{ path: 'config/*.toml', mode: 'imposed' }, { path: 'CONFIG/*.toml', mode: 'imposed' }], 'config/a.toml').regle.index, 1)
    assert.equal(gagnant([{ path: 'x/**', mode: 'imposed' }], 'config/a.toml'), null)
})

test('5. héritage de ignored sans règle', () => {
    let contexte = servi => ({ regles: [], ignored: ['config', 'options.txt'], servi })
    assert.deepEqual(r.decider('config/x.toml', contexte(true)), { mode: 'impose-implicite', source: 'herite-dossier' })
    assert.deepEqual(r.decider('options.txt', contexte(true)), { mode: 'default', source: 'herite-exact' })
    assert.deepEqual(r.decider('mods/a.jar', contexte(true)), { mode: 'synchro', source: 'aucune' })
    assert.deepEqual(r.decider('config/perso.toml', contexte(false)), { mode: 'protege-herite', source: 'herite-dossier' })
    assert.deepEqual(r.decider('mods/old.jar', contexte(false)), { mode: 'supprimable', source: 'aucune' })
    // l'héritage se compare comme la lib : sensible à la casse, par dossier entier
    assert.equal(r.decider('Options.txt', contexte(true)).mode, 'synchro')
    assert.equal(r.decider('configuration/x.toml', contexte(true)).mode, 'synchro')
})

test('6. options.txt hérité exact contre règle par motif ou exacte', () => {
    let ignored = ['config', 'options.txt']
    let servis = [servi('options.txt')]
    for (let motif of ['*.txt', '**']) {
        let decision = r.decider('options.txt', { regles: regles([{ path: motif, mode: 'imposed' }]), ignored, servi: true })
        assert.deepEqual(decision, { mode: 'default', source: 'herite-exact' })
        let plan = r.preparerPlan({ rules: [{ path: motif, mode: 'imposed' }], ignored, verify: true, servis, locaux: locaux({ 'options.txt': 3 }) })
        assert.deepEqual(plan.ignored, ignored)
        assert.deepEqual(plan.candidats, [])
    }

    let exacte = [{ path: 'options.txt', mode: 'imposed' }]
    let decision = r.decider('options.txt', { regles: regles(exacte), ignored, servi: true })
    assert.equal(decision.mode, 'imposed')
    assert.equal(decision.source, 'regle')
    let plan = r.preparerPlan({ rules: exacte, ignored, verify: true, servis, locaux: locaux({ 'options.txt': 3 }) })
    assert.deepEqual(plan.ignored, ['config'])
    assert.deepEqual(plan.candidats.map(candidat => candidat.path), ['options.txt'])
    assert.deepEqual(ignored, ['config', 'options.txt'])
})

test('7. compatibilité : sans rules, ignored est rendu à l\'identique', () => {
    let ignored = ['config', 'essential', 'logs', 'resourcepacks', 'saves', 'screenshots', 'shaderpacks', 'W-OVERFLOW', 'options.txt', 'optionsof.txt', 'journeymap', 'config']
    let copie = [...ignored]
    Object.freeze(ignored)
    let servis = Object.freeze([servi('mods/a.jar'), servi('config/x.toml'), servi('options.txt'), servi('shaderpacks/Itoria.zip')])
    let presents = locaux({ 'mods/a.jar': 7, 'mods/old.jar': 2, 'config/x.toml': 9, 'config/perso.toml': 1, 'options.txt': 4, 'servers.dat': 3 })
    let essais = [{}, { rules: [] }, { rules: null }, { rules: undefined }, { rules: 'config' }, { rules: { path: 'config' } }]
    for (let essai of essais) {
        let plan = r.preparerPlan({ ...essai, ignored, verify: true, servis, locaux: presents, precedent: {} })
        assert.deepStrictEqual(plan.ignored, copie)
        assert.notEqual(plan.ignored, ignored)
        assert.equal(plan.compte.regles, 0)
        assert.deepEqual(plan.suppressionsPrevues, ['mods/old.jar', 'servers.dat'])
        assert.deepEqual(plan.candidats.map(candidat => candidat.path), ['config/x.toml'])
        assert.deepEqual(plan.deposesAttendus, [{ path: 'shaderpacks/Itoria.zip', size: 7, protege: false }])
    }
    assert.deepEqual(ignored, copie)
    // sans verify, rien n'est prévu à la suppression
    assert.deepEqual(r.preparerPlan({ ignored, verify: false, servis, locaux: presents }).suppressionsPrevues, [])
})

test('8. ignored final : ajouts exacts, fichiers locaux, dossier hérité conservé', () => {
    let ignored = ['config', 'options.txt']
    let servis = [servi('config/jei/a.toml'), servi('config/jei/b.toml'), servi('config/jei/sub/c.toml'), servi('config/autre.toml'), servi('mods/a.jar'), servi('Config/Casse.toml')]
    let presents = locaux({
        'config/jei/a.toml': 7, 'config/jei/perso.toml': 2, 'extras/garde.cfg': 5, 'extras/retire.cfg': 5,
        'mods/a.jar': 7, 'mods/old.jar': 1, 'config/casse.toml': 3
    })
    let rules = [
        { path: 'config/jei/*', mode: 'default' },
        { path: 'extras/garde.cfg', mode: 'default' },
        { path: 'extras/retire.cfg', mode: 'imposed' },
        { path: 'config/casse.toml', mode: 'ignored' }
    ]
    let plan = r.preparerPlan({ rules, ignored, verify: true, servis, locaux: presents })
    assert.deepEqual(plan.ignored, [
        'config', 'options.txt',
        // ajouts triés : chemin servi et chemin local quand ils diffèrent par la casse
        'Config/Casse.toml', 'config/casse.toml',
        'config/jei/a.toml', 'config/jei/b.toml', 'config/jei/perso.toml',
        'extras/garde.cfg', 'extras/retire.cfg'
    ])
    assert.ok(!plan.ignored.includes('config/jei/sub/c.toml'))
    assert.ok(!plan.ignored.includes('config/autre.toml'))
    assert.deepEqual(plan.suppressionsPrevues, ['mods/old.jar'])

    // une règle imposed nommée comme un dossier hérité ne retire pas l'entrée de dossier
    let dossier = r.preparerPlan({ rules: [{ path: 'config', mode: 'imposed' }], ignored, verify: true, servis, locaux: presents })
    assert.ok(dossier.ignored.includes('config'))
    assert.ok(dossier.ignored.includes('options.txt'))
    assert.ok(dossier.candidats.some(candidat => candidat.path === 'config/jei/a.toml'))

    // une règle qui couvre un mod local non servi est signalée
    let mods = r.preparerPlan({ rules: [{ path: 'mods/**', mode: 'default' }], ignored, verify: true, servis, locaux: presents })
    assert.ok(mods.ignored.includes('mods/old.jar'))
    assert.ok(mods.avertissements.some(texte => texte.includes('mods/')))
})

test('9. un imposé retiré de l\'instance reste protégé', () => {
    let plan = r.preparerPlan({
        rules: [{ path: 'kubejs/**', mode: 'imposed' }], ignored: ['config'], verify: true,
        servis: [servi('mods/a.jar')], locaux: locaux({ 'kubejs/ancien.js': 4, 'mods/a.jar': 7, 'autre.txt': 1 })
    })
    assert.ok(plan.ignored.includes('kubejs/ancien.js'))
    assert.deepEqual(plan.suppressionsPrevues, ['autre.txt'])
})

test('10. validerListe', () => {
    assert.equal(r.validerListe({ a: 1 }).erreur, 'format')
    assert.equal(r.validerListe(null).erreur, 'format')
    assert.equal(r.validerListe('[]').erreur, 'format')
    assert.equal(r.validerListe([{ path: '../../x' }]).erreur, 'chemin')
    assert.equal(r.validerListe([{ path: 'mods/a.jar' }, { path: '/etc/x' }]).erreur, 'chemin')
    assert.equal(r.validerListe([{ path: 'C:\\Windows\\x' }]).erreur, 'chemin')
    let liste = r.validerListe([{ hash: 'a' }, { path: 12 }, null, { path: '' }, { path: './mods//a.jar', hash: 'abc', size: 3, url: 'http://x' }])
    assert.deepEqual(liste, { servis: [{ path: 'mods/a.jar', hash: 'abc', size: 3 }], ignorees: 4, erreur: null })
    assert.deepEqual(r.validerListe([]), { servis: [], ignorees: 0, erreur: null })
})

test('11. dossiersExclus avec l\'état réel d\'Itoria', () => {
    let ignored = ['config', 'essential', 'logs', 'resourcepacks', 'saves', 'screenshots', 'shaderpacks', 'W-OVERFLOW', 'options.txt', 'optionsof.txt', 'journeymap']
    let servis = [
        ...Array.from({ length: 114 }, (_, i) => servi(`mods/mod-${i}.jar`)), servi('servers.dat'),
        servi('config/a.toml'), servi('config/b.toml'), servi('config/sub/c.toml'),
        servi('shaderpacks/a.zip'), servi('shaderpacks/b.zip'), servi('shaderpacks/c.zip'),
        servi('resourcepacks/a.zip'), servi('resourcepacks/b.zip')
    ]
    assert.equal(servis.length, 123)
    let exclus = r.dossiersExclus(ignored, servis, [])
    for (let nom of ['saves', 'logs', 'screenshots', 'journeymap', 'essential', 'W-OVERFLOW']) assert.ok(exclus.includes(nom), nom)
    for (let nom of ['config', 'resourcepacks', 'shaderpacks']) assert.ok(!exclus.includes(nom), nom)

    for (let motif of ['saves/**', 'saves', 'saves/monde/level.dat', '**/*.dat', 'sa*/x']) {
        let avecRegle = r.dossiersExclus(ignored, servis, regles([{ path: motif, mode: 'default' }]))
        assert.ok(!avecRegle.includes('saves'), motif)
        assert.ok(avecRegle.includes('screenshots') || motif === '**/*.dat', motif)
    }
    assert.ok(r.dossiersExclus(ignored, servis, regles([{ path: 'config/jei/*', mode: 'default' }])).includes('saves'))
})

test('12. decisionSauvegarde', () => {
    let servi = { size: 10, hash: 'aaa' }
    assert.equal(r.decisionSauvegarde({ tailleLocale: 3, servi: { size: 10 }, precedent: null }), 'rien')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 3, servi, precedent: null }), 'copier')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 10, servi, precedent: null }), 'sha1')
    // taille différente du serveur mais égale à sa version précédente : il faut le sha1 pour trancher
    assert.equal(r.decisionSauvegarde({ tailleLocale: 3, servi, precedent: { size: 3, hash: 'bbb' } }), 'sha1')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 4, servi, precedent: { size: 3, hash: 'bbb' } }), 'copier')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 10, sha1Local: 'aaa', servi, precedent: null }), 'rien')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 3, sha1Local: 'bbb', servi, precedent: { size: 3, hash: 'bbb' } }), 'rien')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 3, sha1Local: 'ccc', servi, precedent: { size: 3, hash: 'bbb' } }), 'copier')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 10, sha1Local: 'ccc', servi, precedent: null }), 'copier')
})

test('13. ecrituresAttendues, ecrituresIncompletes et comparerPhotos', () => {
    let plan = {
        deposesAttendus: [{ path: 'config/nouveau.toml', size: 5 }],
        candidats: [
            { path: 'config/identique.toml', hash: 'a', size: 5 },
            { path: 'config/modifie.toml', hash: 'b', size: 5 },
            { path: 'config/ancien-serveur.toml', hash: 'c', size: 5 },
            { path: 'config/sans-hash.toml', size: 5 }
        ]
    }
    let decisions = new Map([
        ['config/identique.toml', { decision: 'rien', sha1Local: 'a' }],
        ['config/modifie.toml', { decision: 'copier' }],
        ['config/ancien-serveur.toml', { decision: 'rien', sha1Local: 'vieux' }]
    ])
    let attendues = r.ecrituresAttendues(plan, decisions)
    assert.deepEqual(attendues, [
        { path: 'config/nouveau.toml', size: 5, protege: false }, { path: 'config/modifie.toml', size: 5, protege: false },
        { path: 'config/ancien-serveur.toml', size: 5, protege: false }
    ])

    let tailles = new Map([['config/nouveau.toml', 0], ['config/modifie.toml', 5], ['config/ancien-serveur.toml', undefined]])
    assert.deepEqual(r.ecrituresIncompletes(attendues, tailles), ['config/nouveau.toml'])

    let avant = new Map([
        ['mods/a.jar', { size: 7, mtimeMs: 1 }], ['mods/b.jar', { size: 7, mtimeMs: 1 }], ['mods/c.jar', { size: 7, mtimeMs: 1 }],
        ['mods/old.jar', { size: 1, mtimeMs: 1 }], ['mods/reste.jar', { size: 1, mtimeMs: 1 }], ['config/perso.toml', { size: 1, mtimeMs: 1 }]
    ])
    let apres = new Map([
        ['mods/a.jar', { size: 7, mtimeMs: 1 }], ['mods/b.jar', { size: 9, mtimeMs: 1 }], ['mods/c.jar', { size: 7, mtimeMs: 2 }],
        ['mods/nouveau.jar', { size: 7, mtimeMs: 2 }], ['mods/reste.jar', { size: 1, mtimeMs: 1 }],
        ['logs/latest.log', { size: 100, mtimeMs: 3 }], ['config/perso.toml', { size: 2, mtimeMs: 3 }]
    ])
    let servis = ['mods/a.jar', 'mods/b.jar', 'mods/c.jar', 'mods/nouveau.jar', 'mods/absent.jar'].map(chemin => servi(chemin))
    let bilan = r.comparerPhotos(avant, apres, { servis, suppressionsPrevues: ['mods/old.jar', 'mods/reste.jar'] })
    assert.deepEqual(bilan, { deposes: ['mods/nouveau.jar'], ecrases: ['mods/b.jar', 'mods/c.jar'], supprimes: ['mods/old.jar'] })
    assert.ok(!JSON.stringify(bilan).includes('latest.log'))
    assert.ok(!JSON.stringify(bilan).includes('perso'))
})

test('14. nomSur, nomDossierDate, dossiersAPurger, ligneJournal', () => {
    assert.equal(r.nomSur('Itoria'), 'Itoria')
    assert.equal(r.nomSur('Survie Cobblemon'), 'Survie Cobblemon')
    assert.equal(r.nomSur(' a<b>c:d"e/f\\g|h?i*j\u0001. '), 'a_b_c_d_e_f_g_h_i_j_')
    assert.equal(r.nomSur('..'), '_')
    assert.equal(r.nomSur('../../x'), '.._.._x')
    assert.equal(r.nomSur(''), '_')

    let nom = r.nomDossierDate(new Date(2026, 11, 1, 20, 4, 3))
    assert.equal(nom, '2026-12-01_20-04-03')
    assert.ok(!nom.includes(':'))

    let noms = Array.from({ length: 12 }, (_, i) => `2026-12-${String(12 - i).padStart(2, '0')}_10-00-00`)
    let aPurger = r.dossiersAPurger(noms)
    assert.deepEqual(aPurger, ['2026-12-01_10-00-00', '2026-12-02_10-00-00'])
    assert.equal(noms.filter(n => !aPurger.includes(n)).length, 10)
    assert.deepEqual(r.dossiersAPurger(noms.slice(0, 10)), [])
    assert.equal(r.dossiersAPurger(noms, 3).length, 9)

    let longue = Array.from({ length: 1200 }, (_, i) => `mods/${i}.jar`)
    let ligne = r.ligneJournal('fin', {
        run: 'abc', date: new Date(Date.UTC(2026, 11, 1)), deposes: longue, supprimes: ['a'], inutile: undefined,
        prevus: { ecrases: longue, deposes: 3 }
    })
    assert.equal(ligne.type, 'fin')
    assert.equal(ligne.deposes.length, 500)
    assert.equal(ligne.total_deposes, 1200)
    assert.equal(ligne.total_supprimes, undefined)
    assert.equal(ligne.prevus.ecrases.length, 500)
    assert.equal(ligne.prevus.total_ecrases, 1200)
    assert.equal(ligne.date, '2026-12-01T00:00:00.000Z')
    assert.ok(!('inutile' in ligne))
    assert.deepStrictEqual(JSON.parse(JSON.stringify(ligne)), ligne)
    assert.equal(r.ligneJournal('fin', { deposes: longue }, 10).deposes.length, 10)
    assert.equal(longue.length, 1200)
})

test('24. imposes et dépôts protégés : ce que la passe mémorise et ce qu\'elle a le droit de réparer', () => {
    let ignored = ['config', 'options.txt']
    let rules = [{ path: 'config/cam.toml', mode: 'imposed' }, { path: 'config/jei/*', mode: 'default' }, { path: 'extras/**', mode: 'ignored' }]
    let servis = [servi('config/cam.toml'), servi('config/jei/a.toml'), servi('config/implicite.toml'), servi('options.txt'),
        servi('extras/x.cfg'), servi('mods/a.jar'), { path: 'config/sans-hash.toml', size: 1 }]
    let plan = r.preparerPlan({ rules, ignored, verify: true, servis, locaux: locaux({ 'config/implicite.toml': 3 }) })
    // tous les imposés servis avec un hash, présents ou non : ils alimentent etat.servis
    assert.deepEqual(plan.imposes, [
        { path: 'config/cam.toml', hash: 'h-config/cam.toml', size: 7 },
        { path: 'config/implicite.toml', hash: 'h-config/implicite.toml', size: 7 }
    ])
    // protege : seulement les dépôts que `ignored` empêchera la lib de réécrire
    let proteges = Object.fromEntries(plan.deposesAttendus.map(depose => [depose.path, depose.protege]))
    assert.deepEqual(proteges, {
        'config/cam.toml': false, 'config/jei/a.toml': true, 'options.txt': true, 'extras/x.cfg': true, 'config/sans-hash.toml': false
    })
    let attendues = r.ecrituresAttendues(plan, new Map([['config/implicite.toml', { decision: 'copier' }]]))
    assert.equal(attendues.find(attendue => attendue.path === 'config/implicite.toml').protege, false)
    assert.equal(attendues.find(attendue => attendue.path === 'options.txt').protege, true)
})

test('25. liens symboliques : rien n\'est écrasé ni supprimé derrière un lien', () => {
    let ignored = ['config', 'saves']
    let servis = [servi('config/cam.toml'), servi('Shaderpacks/a.zip'), servi('mods/a.jar')]
    let presents = locaux({ 'mods/a.jar': 7 })

    // fichier servi derrière un lien (casse indifférente) : chemin exact dans ignored, ni candidat ni écriture attendue
    let rules = [{ path: 'config/cam.toml', mode: 'imposed' }, { path: 'XaeroWaypoints', mode: 'ignored' }, { path: 'cartes/monde/**', mode: 'default' }]
    let plan = r.preparerPlan({ rules, ignored, verify: true, servis, locaux: presents, liens: ['config', 'shaderpacks', 'XaeroWaypoints', 'cartes', 'autre'] })
    // « autre » et « shaderpacks » ne sont visés par aucune règle : ajoutés quand même, car verify supprimerait à travers
    assert.deepEqual(plan.ignored, ['config', 'saves', 'Shaderpacks/a.zip', 'XaeroWaypoints', 'autre', 'cartes', 'config/cam.toml', 'shaderpacks'])
    assert.deepEqual(plan.candidats, [])
    assert.deepEqual(plan.deposesAttendus, [])
    assert.deepEqual(plan.imposes, [])
    assert.equal(plan.compte.parMode.lien, 2)
    assert.ok(plan.avertissements.some(texte => texte.includes('lien symbolique')))
    // sans verify, la lib ne supprime rien : un lien qu'aucune règle ne vise n'est pas ajouté
    let sansVerify = r.preparerPlan({ rules, ignored, verify: false, servis, locaux: presents, liens: ['autre'] })
    assert.ok(!sansVerify.ignored.includes('autre'))

    // sans règle et sans verify : strictement la liste d'origine, même avec des liens
    let liens = ['config', 'XaeroWaypoints', 'saves/monde']
    assert.deepStrictEqual(r.preparerPlan({ ignored, verify: false, servis, locaux: presents, liens }).ignored, ignored)
    // sans lien : strictement comme avant
    assert.deepStrictEqual(r.preparerPlan({ ignored, verify: true, servis, locaux: presents }).ignored, ignored)
})

test('32. dossier lié avec verify : le lien entre dans ignored, avec ou sans règle', () => {
    // Sans cela, checkFiles suit le lien et supprime les fichiers non servis qui sont derrière, hors de l'instance.
    let ignored = ['config']
    let servis = [servi('mods/a.jar')]
    let plan = r.preparerPlan({ ignored, verify: true, servis, liens: ['mods'] })
    assert.deepEqual(plan.ignored, ['config', 'mods'])
    assert.deepEqual(plan.suppressionsPrevues, [])
    assert.ok(plan.avertissements.some(texte => texte.includes('rien ne soit supprimé derrière') && texte.includes('mods')))

    // un lien déjà couvert par ignored (exact ou sous un dossier) n'ajoute rien
    let couvert = r.preparerPlan({ ignored: ['config', 'saves'], verify: true, servis, liens: ['config', 'saves/monde'] })
    assert.deepStrictEqual(couvert.ignored, ['config', 'saves'])

    // avec des règles qui ne touchent pas le lien : ajouté aussi
    let rules = [{ path: 'config/cam.toml', mode: 'imposed' }]
    let avecRegles = r.preparerPlan({ rules, ignored, verify: true, servis: [servi('config/cam.toml')], liens: ['autre', 'journal.lnk'] })
    assert.ok(avecRegles.ignored.includes('autre'))
    assert.ok(avecRegles.ignored.includes('journal.lnk'))

    // un lien qui est lui-même un chemin servi n'est pas ajouté sans règle : la lib le met à jour
    let lienServi = r.preparerPlan({ ignored, verify: true, servis: [servi('options.txt')], liens: ['options.txt'] })
    assert.deepStrictEqual(lienServi.ignored, ignored)
})

test('33. sans règle, un fichier servi derrière un lien reste mis à jour par la lib (comme en 2.0.0)', () => {
    let ignored = ['resourcepacks', 'saves']
    let servis = [servi('resourcepacks/Itoria.zip')]
    for (let verify of [false, true]) {
        for (let rules of [undefined, null, []]) {
            let plan = r.preparerPlan({ rules, ignored, verify, servis, liens: ['resourcepacks'] })
            // le chemin exact n'est pas dans ignored : checkBundle compare donc son sha1 et le retélécharge
            assert.deepStrictEqual(plan.ignored, ignored)
            assert.ok(!plan.ignored.includes('resourcepacks/Itoria.zip'))
            assert.deepEqual(plan.candidats, [])
            assert.deepEqual(plan.deposesAttendus, [])
            assert.ok(plan.avertissements.some(texte => texte.includes('comme en 2.0.0')))
        }
    }
    // avec une règle, le gel est conservé : la passe ne peut pas copier le fichier avant son écrasement
    let avecRegle = r.preparerPlan({ rules: [{ path: 'options.txt', mode: 'default' }], ignored, verify: true, servis, liens: ['resourcepacks'] })
    assert.ok(avecRegle.ignored.includes('resourcepacks/Itoria.zip'))
    assert.ok(avecRegle.avertissements.some(texte => texte.includes('ni écrasés ni mis à jour')))
})

test('34. decisionSauvegarde : un contenu identique à la dernière copie n\'est pas recopié', () => {
    let servi = { hash: 'S', size: 100 }
    let precedent = { hash: 'S', size: 100 }
    // le mod réécrit le fichier : ni servi ni précédent
    assert.equal(r.decisionSauvegarde({ tailleLocale: 120, sha1Local: 'M', servi, precedent }), 'copier')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 120, sha1Local: 'M', servi, precedent, derniereCopie: 'M' }), 'rien')
    // le joueur a changé le fichier depuis la dernière copie
    assert.equal(r.decisionSauvegarde({ tailleLocale: 120, sha1Local: 'J', servi, precedent, derniereCopie: 'M' }), 'copier')
    // avec une copie connue, la taille seule ne suffit plus : il faut le sha1
    assert.equal(r.decisionSauvegarde({ tailleLocale: 120, servi, precedent }), 'copier')
    assert.equal(r.decisionSauvegarde({ tailleLocale: 120, servi, precedent, derniereCopie: 'M' }), 'sha1')
    // le serveur garde la priorité : identique au servi, rien
    assert.equal(r.decisionSauvegarde({ tailleLocale: 100, sha1Local: 'S', servi, precedent, derniereCopie: 'M' }), 'rien')
})

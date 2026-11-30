// Règles par chemin pour les fichiers d'instance : partie pure.
// Aucun accès au disque, au réseau, à l'horloge ni au DOM : tout se teste avec node --test.

const MODES = ['imposed', 'default', 'ignored']
// Plus le nombre est grand, plus le mode est prudent (il touche moins aux fichiers du joueur).
const PRUDENCE = { ignored: 3, default: 2, imposed: 1 }

// Nettoie un chemin relatif sans toucher à l'Unicode : '\' -> '/', './', '//' et '/' final retirés.
// Renvoie null si le chemin est vide, absolu, avec lettre de lecteur, ou s'il contient un segment '..'.
// C'est la forme que la lib obtient avec path.resolve, donc celle qu'elle compare à `ignored`.
function nettoyerChemin(chemin) {
    if (typeof chemin !== 'string') return null
    let texte = chemin.replace(/\\/g, '/')
    if (texte.startsWith('/')) return null
    if (/^[a-zA-Z]:/.test(texte)) return null
    let segments = []
    for (let segment of texte.split('/')) {
        if (segment === '' || segment === '.') continue
        if (segment === '..') return null
        segments.push(segment)
    }
    if (segments.length === 0) return null
    return segments.join('/')
}

function normaliserChemin(chemin) {
    let propre = nettoyerChemin(chemin)
    return propre === null ? null : propre.normalize('NFC')
}

// Clé de comparaison : insensible à la casse et à la forme Unicode.
function cle(chemin) {
    return chemin.normalize('NFC').toLowerCase()
}

function echapper(texte) {
    return texte.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&')
}

function compilerRegles(brut) {
    let regles = []
    let avertissements = []
    if (brut === undefined || brut === null) return { regles, avertissements }
    if (!Array.isArray(brut)) {
        avertissements.push('rules n\'est pas une liste : aucune règle appliquée')
        return { regles, avertissements }
    }

    brut.forEach((entree, index) => {
        if (!entree || typeof entree !== 'object' || typeof entree.path !== 'string') {
            avertissements.push(`règle ${index} écartée : path manquant ou invalide`)
            return
        }
        let chemin = normaliserChemin(entree.path)
        if (chemin === null) {
            avertissements.push(`règle ${index} écartée : chemin vide, absolu ou sortant (${entree.path})`)
            return
        }
        chemin = chemin.replace(/\*{3,}/g, '**')

        let mode = entree.mode
        if (!MODES.includes(mode)) {
            avertissements.push(`règle ${index} (${chemin}) : mode inconnu ou absent, traité comme default`)
            mode = 'default'
        }

        let clef = cle(chemin)
        let joker = clef.indexOf('*')
        let source
        if (joker === -1) {
            source = `^${echapper(clef)}(/.*)?$`
        } else {
            // On découpe sur les jokers pour échapper tout le reste, méta-caractères compris.
            source = '^' + clef.split(/(\*\*|\*)/).map(morceau => {
                if (morceau === '**') return '.*'
                if (morceau === '*') return '[^/]*'
                return echapper(morceau)
            }).join('') + '$'
        }

        regles.push({
            path: chemin,
            mode,
            modeDeclare: entree.mode,
            index,
            exacte: joker === -1 ? clef : null,
            prefixe: joker === -1 ? clef.length : joker,
            litteraux: clef.replace(/\*/g, '').length,
            re: new RegExp(source, 'su')
        })
    })
    return { regles, avertissements }
}

// Vrai si la règle a est prioritaire sur la règle b (ordre du §3.3, étape 3).
function plusPrioritaire(a, b) {
    if (a.prefixe !== b.prefixe) return a.prefixe > b.prefixe
    if (a.litteraux !== b.litteraux) return a.litteraux > b.litteraux
    if (PRUDENCE[a.mode] !== PRUDENCE[b.mode]) return PRUDENCE[a.mode] > PRUDENCE[b.mode]
    return a.index > b.index
}

function meilleureRegle(chemin, regles) {
    let clef = cle(chemin)
    let exacte = null
    let motif = null
    for (let regle of regles) {
        if (regle.exacte !== null && regle.exacte === clef) {
            if (exacte === null || plusPrioritaire(regle, exacte)) exacte = regle
        } else if (regle.re.test(clef)) {
            if (motif === null || plusPrioritaire(regle, motif)) motif = regle
        }
    }
    if (exacte) return { regle: exacte, exacte: true }
    if (motif) return { regle: motif, exacte: false }
    return null
}

function sousDossierHerite(chemin, ignored) {
    for (let entree of ignored) {
        if (typeof entree !== 'string') continue
        let dossier = entree.replace(/\/+$/, '')
        if (dossier !== '' && chemin.startsWith(dossier + '/')) return true
    }
    return false
}

function decider(chemin, { regles = [], ignored = [], servi = false } = {}) {
    let trouvee = meilleureRegle(chemin, regles)
    // 1. règle explicite exacte
    if (trouvee && trouvee.exacte) return { mode: trouvee.regle.mode, source: 'regle', regle: trouvee.regle }
    // 2. entrée héritée exacte, comparée comme le fait la lib (sensible à la casse)
    if (ignored.includes(chemin)) return { mode: 'default', source: 'herite-exact' }
    // 3. meilleure règle par motif ou par dossier
    if (trouvee) return { mode: trouvee.regle.mode, source: 'regle', regle: trouvee.regle }
    // 4. entrée héritée de dossier
    if (sousDossierHerite(chemin, ignored)) {
        return { mode: servi ? 'impose-implicite' : 'protege-herite', source: 'herite-dossier' }
    }
    // 5. rien ne s'applique
    return { mode: servi ? 'synchro' : 'supprimable', source: 'aucune' }
}

function validerListe(brut) {
    if (!Array.isArray(brut)) return { servis: [], ignorees: 0, erreur: 'format' }
    let servis = []
    let ignorees = 0
    for (let entree of brut) {
        // La lib saute aussi les entrées sans path.
        if (!entree || typeof entree !== 'object' || typeof entree.path !== 'string' || entree.path === '') {
            ignorees++
            continue
        }
        let chemin = nettoyerChemin(entree.path)
        if (chemin === null) return { servis: [], ignorees, erreur: 'chemin' }
        servis.push({ path: chemin, hash: entree.hash, size: entree.size })
    }
    return { servis, ignorees, erreur: null }
}

// Une règle chevauche un dossier si son préfixe littéral et le dossier peuvent viser un même chemin.
function chevauche(regle, clef) {
    let sous = clef + '/'
    let prefixe = cle(regle.path).slice(0, regle.prefixe)
    if (regle.exacte !== null) return prefixe === clef || prefixe.startsWith(sous) || clef.startsWith(prefixe + '/')
    return prefixe.startsWith(sous) || sous.startsWith(prefixe) || clef.startsWith(prefixe)
}

function dossiersExclus(ignored, servis, regles) {
    let exclus = []
    let clesServies = servis.map(servi => cle(servi.path))
    for (let entree of Array.isArray(ignored) ? ignored : []) {
        if (typeof entree !== 'string') continue
        let dossier = entree.replace(/\/+$/, '')
        if (dossier === '' || exclus.includes(dossier)) continue
        let clef = cle(dossier)
        let sous = clef + '/'
        if (clesServies.some(servi => servi === clef || servi.startsWith(sous))) continue
        if (regles.some(regle => chevauche(regle, clef))) continue
        exclus.push(dossier)
    }
    return exclus
}

// liens : chemins relatifs des liens symboliques (ou jonctions) de l'instance, tels que readdir les nomme.
// La lib les suit alors que la photo ne les suit pas : la passe ne peut ni copier ni contrôler ce qui est derrière.
// - Suppressions : avec `verify`, tout lien que `ignored` ne couvre pas déjà y est ajouté, avec ou sans règle.
//   Sinon checkFiles (qui suit les liens) supprimerait des fichiers hors de l'instance.
// - Écrasements : avec des règles, un fichier servi derrière un lien est gelé (chemin exact dans `ignored`),
//   car la passe ne peut pas le copier avant. Sans règle, il n'est pas ajouté : la lib le met à jour comme en 2.0.0.
function preparerPlan({ rules, ignored, verify, servis = [], locaux = new Map(), precedent = {}, liens = [] } = {}) {
    let herite = Array.isArray(ignored) ? ignored : []
    let { regles, avertissements } = compilerRegles(rules)
    avertissements = [...avertissements]
    let precedents = (precedent && precedent.servis) || {}

    // Fichiers locaux rangés par clé : le chemin servi et le chemin local peuvent différer
    // par la casse ou la forme Unicode tout en désignant le même fichier.
    let locauxParCle = new Map()
    for (let chemin of locaux.keys()) {
        let clef = cle(chemin)
        if (!locauxParCle.has(clef)) locauxParCle.set(clef, [])
        locauxParCle.get(clef).push(chemin)
    }

    let ajouts = new Set()
    let retraits = new Set()
    let candidats = []
    let deposesAttendus = []
    let suppressionsPrevues = []
    let parMode = {}
    let clesServies = new Set()
    // Fichiers imposés servis : mémorisés dans etat.servis pour reconnaître plus tard une version du serveur.
    let imposes = []
    let clesLiens = (Array.isArray(liens) ? liens : []).map(cle)
    let serviSousLien = 0
    let liensProteges = []

    for (let servi of servis) {
        let clef = cle(servi.path)
        clesServies.add(clef)
        if (clesLiens.some(lien => clef === lien || clef.startsWith(lien + '/'))) {
            // Avec des règles : chemin exact dans `ignored`, la lib ne l'écrase pas s'il existe.
            // Sans règle : rien n'est ajouté, la lib le traite comme en 2.0.0. Jamais de copie ni d'écriture attendue.
            if (regles.length > 0) ajouts.add(servi.path)
            parMode.lien = (parMode.lien || 0) + 1
            serviSousLien++
            continue
        }
        let decision = decider(servi.path, { regles, ignored: herite, servi: true })
        parMode[decision.mode] = (parMode[decision.mode] || 0) + 1

        let variantes = locauxParCle.get(clef) || []
        let local = locaux.has(servi.path) ? servi.path : (variantes[0] ?? null)

        if (decision.source === 'regle' && (decision.mode === 'default' || decision.mode === 'ignored')) {
            ajouts.add(servi.path)
            for (let variante of variantes) ajouts.add(variante)
        }
        if (decision.source === 'regle' && decision.mode === 'imposed' && decision.regle.exacte === clef) {
            retraits.add(servi.path)
        }

        if ((decision.mode === 'imposed' || decision.mode === 'impose-implicite') && servi.hash) {
            imposes.push({ path: servi.path, hash: servi.hash, size: servi.size })
        }

        if (local === null) {
            // protege : le chemin sera dans `ignored`, la lib ne réécrira donc pas d'elle-même un dépôt tronqué.
            if (decision.mode !== 'synchro') {
                deposesAttendus.push({ path: servi.path, size: servi.size, protege: decision.mode === 'default' || decision.mode === 'ignored' })
            }
        } else if (decision.mode === 'imposed' || decision.mode === 'impose-implicite') {
            candidats.push({
                path: servi.path,
                hash: servi.hash,
                size: servi.size,
                tailleLocale: locaux.get(local).size,
                precedent: Object.prototype.hasOwnProperty.call(precedents, servi.path) ? precedents[servi.path] : null,
                local
            })
        }
    }

    let modsProteges = 0
    for (let chemin of locaux.keys()) {
        if (clesServies.has(cle(chemin))) continue
        let decision = decider(chemin, { regles, ignored: herite, servi: false })
        let nom = 'local-' + decision.mode
        parMode[nom] = (parMode[nom] || 0) + 1
        if (decision.source === 'regle') {
            ajouts.add(chemin)
            if (cle(chemin).startsWith('mods/')) modsProteges++
        } else if (decision.mode === 'supprimable' && verify) {
            suppressionsPrevues.push(chemin)
        }
    }
    for (let lien of Array.isArray(liens) ? liens : []) {
        let clef = cle(lien)
        if (clesServies.has(clef)) continue
        // Une règle vise le lien ou un chemin dessous : la lib protège tout son contenu si le lien est dans `ignored`.
        let decision = decider(lien, { regles, ignored: herite, servi: false })
        if (decision.source === 'regle' || regles.some(regle => chevauche(regle, clef))) ajouts.add(lien)
        else if (verify && decision.mode === 'supprimable') {
            // Aucune règle ni entrée héritée ne couvre le lien : sans cet ajout, checkFiles supprimerait
            // à travers lui tout fichier non servi, hors de l'instance.
            ajouts.add(lien)
            liensProteges.push(lien)
        }
    }
    if (serviSousLien > 0 && regles.length > 0) {
        avertissements.push(`${serviSousLien} fichier(s) servi(s) derrière un lien symbolique : laissés tels quels, ni écrasés ni mis à jour`)
    } else if (serviSousLien > 0) {
        avertissements.push(`${serviSousLien} fichier(s) servi(s) derrière un lien symbolique : mis à jour par la lib sans sauvegarde, comme en 2.0.0`)
    }
    if (liensProteges.length > 0) {
        avertissements.push(`lien(s) symbolique(s) ajouté(s) à ignored pour que rien ne soit supprimé derrière : ${liensProteges.sort().join(', ')}`)
    }
    if (modsProteges > 0) {
        avertissements.push(`une règle protège ${modsProteges} fichier(s) non servi(s) sous mods/ : les mods retirés ne seront pas supprimés`)
    }

    let final
    let vus
    if (regles.length === 0) {
        // Sans règle : strictement la liste d'origine, doublons compris (plus, avec verify, les liens non couverts).
        final = [...herite]
        vus = new Set(herite)
    } else {
        final = []
        vus = new Set()
        for (let entree of herite) {
            if (retraits.has(entree) || vus.has(entree)) continue
            vus.add(entree)
            final.push(entree)
        }
    }
    for (let chemin of [...ajouts].sort()) {
        if (vus.has(chemin)) continue
        vus.add(chemin)
        final.push(chemin)
    }

    return {
        ignored: final,
        candidats,
        deposesAttendus,
        imposes,
        suppressionsPrevues: suppressionsPrevues.sort(),
        compte: { servis: servis.length, regles: regles.length, parMode },
        avertissements
    }
}

// derniereCopie : sha1 de la dernière sauvegarde de ce chemin, donné seulement si cette copie existe encore.
function decisionSauvegarde({ tailleLocale, sha1Local, servi, precedent, derniereCopie } = {}) {
    // Sans hash servi, la lib n'écrase pas un fichier existant.
    if (!servi || !servi.hash) return 'rien'
    let copieConnue = typeof derniereCopie === 'string' && derniereCopie !== ''
    if (typeof sha1Local !== 'string') {
        // La taille suffit à prouver la différence quand elle ne correspond ni au serveur ni à sa version précédente.
        // Avec une copie déjà faite, il faut le sha1 pour savoir si le contenu est encore le même.
        let differeDuServi = typeof servi.size === 'number' && tailleLocale !== servi.size
        if (!copieConnue && differeDuServi && (!precedent || tailleLocale !== precedent.size)) return 'copier'
        return 'sha1'
    }
    if (sha1Local === servi.hash) return 'rien'
    // C'était la version précédente du serveur, pas une donnée du joueur.
    if (precedent && sha1Local === precedent.hash) return 'rien'
    // Déjà sauvegardé à l'identique (un mod qui réécrit son fichier à chaque partie) : une copie de plus
    // ne protégerait rien et ferait sortir de la rotation les vraies copies du joueur.
    if (copieConnue && sha1Local === derniereCopie) return 'rien'
    return 'copier'
}

// decisions : Map ou objet, chemin servi -> { decision, sha1Local }.
function ecrituresAttendues(plan, decisions) {
    let lire = chemin => {
        if (!decisions) return undefined
        return decisions instanceof Map ? decisions.get(chemin) : decisions[chemin]
    }
    let attendues = plan.deposesAttendus.map(depose => ({ path: depose.path, size: depose.size, protege: Boolean(depose.protege) }))
    for (let candidat of plan.candidats) {
        if (!candidat.hash) continue
        let decision = lire(candidat.path)
        // La lib réécrit le fichier dès que son sha1 diffère du sha1 servi.
        if (decision && decision.sha1Local === candidat.hash) continue
        attendues.push({ path: candidat.path, size: candidat.size, protege: false })
    }
    return attendues
}

function ecrituresIncompletes(attendues, tailles) {
    let incompletes = []
    for (let attendue of attendues) {
        let taille = tailles.get(attendue.path)
        if (taille === undefined || taille === null) continue
        if (typeof attendue.size !== 'number') continue
        if (taille !== attendue.size) incompletes.push(attendue.path)
    }
    return incompletes
}

function comparerPhotos(avant, apres, { servis = [], suppressionsPrevues = [] } = {}) {
    let deposes = []
    let ecrases = []
    let supprimes = []
    let vus = new Set()
    for (let servi of servis) {
        if (vus.has(servi.path)) continue
        vus.add(servi.path)
        let a = avant.get(servi.path)
        let b = apres.get(servi.path)
        if (!b) continue
        if (!a) deposes.push(servi.path)
        else if (a.size !== b.size || a.mtimeMs !== b.mtimeMs) ecrases.push(servi.path)
    }
    for (let chemin of suppressionsPrevues) {
        if (avant.has(chemin) && !apres.has(chemin)) supprimes.push(chemin)
    }
    return { deposes, ecrases, supprimes }
}

function nomDossierDate(date) {
    let deux = nombre => String(nombre).padStart(2, '0')
    return `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}`
        + `_${deux(date.getHours())}-${deux(date.getMinutes())}-${deux(date.getSeconds())}`
}

function dossiersAPurger(noms, garder = 10) {
    let tries = [...noms].sort()
    if (tries.length <= garder) return []
    return tries.slice(0, tries.length - garder)
}

function nomSur(nomInstance) {
    let nom = String(nomInstance ?? '').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_').trim().replace(/[. ]+$/, '')
    return nom === '' ? '_' : nom
}

function ligneJournal(type, donnees = {}, limite = 500) {
    let nettoyer = valeur => {
        if (valeur instanceof Date) return valeur.toISOString()
        if (Array.isArray(valeur)) return valeur.slice(0, limite).map(nettoyer)
        if (valeur && typeof valeur === 'object') {
            let objet = {}
            for (let [nom, contenu] of Object.entries(valeur)) {
                if (contenu === undefined || typeof contenu === 'function') continue
                objet[nom] = nettoyer(contenu)
                if (Array.isArray(contenu) && contenu.length > limite) objet[`total_${nom}`] = contenu.length
            }
            return objet
        }
        if (typeof valeur === 'number' && !Number.isFinite(valeur)) return null
        return valeur
    }
    return { type, ...nettoyer(donnees) }
}

module.exports = {
    normaliserChemin,
    cle,
    compilerRegles,
    meilleureRegle,
    decider,
    validerListe,
    dossiersExclus,
    preparerPlan,
    decisionSauvegarde,
    ecrituresAttendues,
    ecrituresIncompletes,
    comparerPhotos,
    nomDossierDate,
    dossiersAPurger,
    nomSur,
    ligneJournal
}

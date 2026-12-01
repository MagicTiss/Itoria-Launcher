// Passe de préparation lancée avant minecraft-java-core : entrées-sorties.
// Elle lit la liste servie, photographie l'instance, copie les fichiers imposés qui vont être écrasés,
// puis rend à la lib un `ignored` complété. Elle n'écrase jamais rien dans l'instance : ses seules
// suppressions visent des écritures de la lib dont la taille est fausse (téléchargement tronqué).
// À la reprise d'un lancement précédent, un tel fichier est d'abord copié dans `reparations/`.

const fsp = require('fs/promises')
const fs = require('fs')
const crypto = require('crypto')
const path = require('path')
const regles = require('./regles.js')

const MESSAGES = {
    injoignable: 'Le serveur de fichiers est injoignable. Aucun fichier n\'a été modifié.',
    vide: 'Le serveur a renvoyé une liste de fichiers vide. Lancement annulé pour protéger vos fichiers.',
    chemin: 'La liste de fichiers du serveur contient un chemin invalide. Lancement annulé, aucun fichier n\'a été modifié.',
    sauvegarde: 'Impossible de sauvegarder vos fichiers avant leur mise à jour. Lancement annulé, aucun fichier n\'a été écrasé.',
    illisible: 'Un dossier de l\'instance est illisible : impossible de savoir quels fichiers s\'y trouvent. Lancement annulé, aucun fichier n\'a été écrasé ni supprimé.',
    interne: 'Erreur pendant la préparation des fichiers. Aucun fichier n\'a été modifié.'
}

class ErreurSynchro extends Error {
    constructor(code, message) {
        super(message || MESSAGES[code] || code)
        this.name = 'ErreurSynchro'
        this.code = code
    }
}

function erreurIllisible(chemin, cause) {
    let synchro = new ErreurSynchro('illisible', `${MESSAGES.illisible} (${chemin})`)
    synchro.cause = cause
    synchro.chemin = chemin
    return synchro
}

async function chargerListe(url, { fetchImpl = globalThis.fetch, delaiMs = 10000 } = {}) {
    let minuterie
    try {
        let signal = AbortSignal.timeout(delaiMs)
        // La course couvre aussi un fetch qui ignorerait le signal.
        let delai = new Promise((_, rejeter) => {
            minuterie = setTimeout(() => rejeter(new Error('délai dépassé')), delaiMs)
        })
        let lecture = (async () => {
            let reponse = await fetchImpl(url, { signal })
            if (reponse.status !== 200) throw new Error(`statut ${reponse.status}`)
            let liste = await reponse.json()
            if (!Array.isArray(liste)) throw new Error('la réponse n\'est pas une liste')
            return liste
        })()
        lecture.catch(() => { })
        return await Promise.race([lecture, delai])
    } catch (erreur) {
        let synchro = new ErreurSynchro('injoignable')
        synchro.cause = erreur
        throw synchro
    } finally {
        clearTimeout(minuterie)
    }
}

// liens : tableau facultatif qui reçoit les chemins des liens symboliques rencontrés (jamais suivis).
// Un dossier absent donne une photo vide. Un dossier illisible lève ErreurSynchro('illisible') : une photo
// incomplète ferait passer les fichiers du joueur pour absents, donc sans copie avant écrasement ou suppression.
async function photographier(racineInstance, exclus = [], liens = null) {
    let photo = new Map()
    let exclusion = new Set(exclus)

    let parcourir = async (dossier, relatif) => {
        let entrees
        try {
            entrees = await fsp.readdir(dossier, { withFileTypes: true })
        } catch (erreur) {
            if (erreur.code === 'ENOENT') return
            throw erreurIllisible(relatif || 'dossier de l\'instance', erreur)
        }
        let fichiers = []
        for (let entree of entrees) {
            let chemin = relatif ? `${relatif}/${entree.name}` : entree.name
            if (exclusion.has(chemin)) continue
            // Un lien symbolique (ou une jonction Windows) n'est ni suivi ni photographié, seulement signalé.
            if (entree.isSymbolicLink()) {
                if (liens) liens.push(chemin)
                continue
            }
            if (entree.isDirectory()) await parcourir(`${dossier}/${entree.name}`, chemin)
            else if (entree.isFile()) fichiers.push(chemin)
        }
        await Promise.all(fichiers.map(async chemin => {
            try {
                let infos = await fsp.lstat(`${racineInstance}/${chemin}`)
                if (infos.isFile()) photo.set(chemin, { size: infos.size, mtimeMs: infos.mtimeMs })
            } catch (erreur) {
                // Disparu entre readdir et lstat : absent. Toute autre erreur rendrait la photo fausse.
                if (erreur.code === 'ENOENT') return
                throw erreurIllisible(chemin, erreur)
            }
        }))
    }

    await parcourir(racineInstance, '')
    return photo
}

function sha1Fichier(chemin) {
    return new Promise((resoudre, rejeter) => {
        let hachage = crypto.createHash('sha1')
        let flux = fs.createReadStream(chemin)
        flux.on('error', rejeter)
        flux.on('data', morceau => hachage.update(morceau))
        flux.on('end', () => resoudre(hachage.digest('hex')))
    })
}

function estSous(racine, cible) {
    let relatif = path.relative(racine, cible)
    // On teste le premier segment, pas un préfixe : « ..cache » est un nom de fichier valide.
    return relatif !== '' && relatif !== '..' && !relatif.startsWith('..' + path.sep) && !path.isAbsolute(relatif)
}

// Vrai si aucun dossier parent du chemin n'est un lien : supprimer ce chemin ne sort alors pas de l'instance.
function parentDansInstance(dossierInstance, chemin) {
    try {
        let racine = fs.realpathSync(dossierInstance)
        let parent = fs.realpathSync(path.dirname(path.resolve(dossierInstance, chemin)))
        return path.resolve(parent) === path.resolve(racine, path.dirname(chemin))
    } catch {
        return false
    }
}

async function copier(racineInstance, dossierCible, chemins) {
    let racine = path.resolve(racineInstance)
    let cibleRacine = path.resolve(dossierCible)
    let copies = []
    for (let chemin of chemins) {
        let source = path.resolve(racine, chemin)
        let cible = path.resolve(cibleRacine, chemin)
        if (!estSous(racine, source) || !estSous(cibleRacine, cible)) {
            throw new Error(`chemin hors du dossier attendu : ${chemin}`)
        }
        await fsp.mkdir(path.dirname(cible), { recursive: true })
        await fsp.copyFile(source, cible)
        copies.push(chemin)
    }
    return copies
}

const NOM_DATE = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}(-\d+)?$/

// Crée `parent/<date>` (suffixe -2, -3… s'il existe déjà) et rend son nom.
async function creerDossierDate(parent, date) {
    await fsp.mkdir(parent, { recursive: true })
    let base = regles.nomDossierDate(date)
    let nom = base
    for (let suffixe = 2; ; suffixe++) {
        try {
            await fsp.mkdir(`${parent}/${nom}`)
            return nom
        } catch (erreur) {
            if (erreur.code !== 'EEXIST' || suffixe > 1000) throw erreur
            nom = `${base}-${suffixe}`
        }
    }
}

// proteges : dossiers à ne jamais purger (celui du lancement en cours). Ils comptent dans les `garder`.
// Sans cela, une horloge revenue en arrière ferait purger la copie qui vient d'être faite.
async function purgerSauvegardes(dossierSauvegardes, garder = 10, proteges = []) {
    let supprimes = []
    try {
        let entrees = await fsp.readdir(dossierSauvegardes, { withFileTypes: true })
        let dates = entrees.filter(entree => entree.isDirectory() && NOM_DATE.test(entree.name)).map(entree => entree.name)
        let noms = dates.filter(nom => !proteges.includes(nom))
        for (let nom of regles.dossiersAPurger(noms, Math.max(0, garder - (dates.length - noms.length)))) {
            await fsp.rm(`${dossierSauvegardes}/${nom}`, { recursive: true, force: true })
            supprimes.push(nom)
        }
    } catch { }
    return supprimes
}

async function lireEtat(fichier) {
    try {
        let etat = JSON.parse(await fsp.readFile(fichier, 'utf8'))
        return etat && typeof etat === 'object' && !Array.isArray(etat) ? etat : {}
    } catch {
        return {}
    }
}

// Sous Windows, un antivirus ou l'indexeur peut tenir etat.json ouvert un instant : le renommage échoue alors.
const CODES_PASSAGERS = ['EPERM', 'EBUSY', 'EACCES']

// Écriture atomique : un fichier .tmp complet, puis un renommage (réessayé s'il est refusé un instant).
async function ecrireEtat(fichier, etat) {
    let temporaire = `${fichier}.tmp`
    await fsp.mkdir(path.dirname(fichier), { recursive: true })
    await fsp.writeFile(temporaire, JSON.stringify(etat), 'utf8')
    for (let essai = 1; ; essai++) {
        try {
            await fsp.rename(temporaire, fichier)
            return
        } catch (erreur) {
            if (essai >= 5 || !CODES_PASSAGERS.includes(erreur.code)) {
                await fsp.rm(temporaire, { force: true }).catch(() => { })
                throw erreur
            }
            await new Promise(resoudre => setTimeout(resoudre, 60 * essai))
        }
    }
}

// Version synchrone, pour avantJava. Si le renommage reste refusé, on écrit directement dans le fichier :
// un état non atomique vaut mieux qu'un état qui annonce encore des écritures à réparer.
function ecrireEtatSync(fichier, etat) {
    let texte = JSON.stringify(etat)
    let temporaire = `${fichier}.tmp`
    try {
        fs.mkdirSync(path.dirname(fichier), { recursive: true })
        fs.writeFileSync(temporaire, texte, 'utf8')
        for (let essai = 1; ; essai++) {
            try {
                fs.renameSync(temporaire, fichier)
                return
            } catch (erreur) {
                if (essai >= 3 || !CODES_PASSAGERS.includes(erreur.code)) throw erreur
            }
        }
    } catch {
        try { fs.rmSync(temporaire, { force: true }) } catch { }
        fs.writeFileSync(fichier, texte, 'utf8')
    }
}

async function ajouterJournal(fichier, objet, tailleMax = 1024 * 1024) {
    await fsp.mkdir(path.dirname(fichier), { recursive: true })
    try {
        let infos = await fsp.stat(fichier)
        if (infos.size > tailleMax) {
            let archive = fichier.endsWith('.jsonl') ? fichier.replace(/\.jsonl$/, '.1.jsonl') : `${fichier}.1`
            await fsp.rename(fichier, archive)
        }
    } catch { }
    await fsp.appendFile(fichier, JSON.stringify(objet) + '\n', 'utf8')
}

// Exécute `travail` sur chaque élément, `limite` à la fois.
async function enParallele(elements, limite, travail) {
    let suivant = 0
    let ouvriers = []
    for (let i = 0; i < Math.min(limite, elements.length); i++) {
        ouvriers.push((async () => {
            while (suivant < elements.length) {
                let element = elements[suivant++]
                await travail(element)
            }
        })())
    }
    await Promise.all(ouvriers)
}

function texteErreur(erreur) {
    let texte
    if (erreur === null || erreur === undefined) texte = 'erreur inconnue'
    else if (typeof erreur === 'string') texte = erreur
    else texte = erreur.message || erreur.error?.message || (typeof erreur.error === 'string' ? erreur.error : null) || String(erreur)
    return String(texte).slice(0, 300)
}

// Une erreur émise par la lib est fatale quand elle porte un champ `error` : la lib s'arrête là.
// Le Downloader, lui, émet l'exception brute d'un seul fichier en échec, puis la lib continue jusqu'à Java.
function erreurLibFatale(erreur) {
    return erreur !== null && typeof erreur === 'object' && 'error' in erreur
}

// Écritures attendues relues depuis etat.json : on ne garde que des chemins restant dans l'instance.
function attenduesSures(liste) {
    if (!Array.isArray(liste)) return []
    let sures = []
    for (let attendue of liste) {
        if (!attendue || typeof attendue.size !== 'number') continue
        let chemin = regles.normaliserChemin(attendue.path) === null ? null : attendue.path
        if (chemin === null) continue
        sures.push({ path: chemin, size: attendue.size, protege: attendue.protege === true })
    }
    return sures
}

class Session {
    constructor(contexte) {
        Object.assign(this, contexte)
        this.javaVerifie = false
        this.incompletsSupprimes = []
        this.erreurs = []
        this.fin = null
        this.premierEtat = null
        this.malgreErreur = null
    }

    // SYNCHRONE : appelée au premier 'data', juste avant que la lib lance Java.
    // Une écriture attendue dont la taille n'est pas la taille servie est un téléchargement tronqué :
    // on la supprime, le mod régénère ses valeurs par défaut et le fichier sera redéposé au lancement suivant.
    avantJava() {
        if (this.javaVerifie) return
        this.javaVerifie = true
        for (let attendue of this.attendues) {
            if (typeof attendue.size !== 'number') continue
            let chemin = `${this.dossierInstance}/${attendue.path}`
            try {
                let infos = fs.lstatSync(chemin)
                if (!infos.isFile() || infos.size === attendue.size) continue
                if (!parentDansInstance(this.dossierInstance, attendue.path)) {
                    this.erreurs.push(`avantJava ${attendue.path} : derrière un lien, laissé en place`)
                    continue
                }
                fs.unlinkSync(chemin)
                this.incompletsSupprimes.push(attendue.path)
            } catch (erreur) {
                if (erreur.code !== 'ENOENT') this.erreurs.push(`avantJava ${attendue.path} : ${texteErreur(erreur)}`)
            }
        }
        // L'état est effacé tout de suite, de façon synchrone : une fois Java lancé, le joueur règle ses
        // fichiers en jeu et plus rien ne doit passer pour une écriture tronquée au lancement suivant.
        try {
            ecrireEtatSync(this.fichierEtat, this.etatFinal(true))
        } catch (erreur) {
            this.erreurs.push(`avantJava état : ${texteErreur(erreur)}`)
            // Dernier recours : un marqueur qui interdit la réparation au lancement suivant.
            try {
                fs.writeFileSync(this.fichierMarqueur, this.run, 'utf8')
            } catch (autre) {
                this.erreurs.push(`avantJava marqueur : ${texteErreur(autre)}`)
            }
        }
    }

    noterErreur(erreur) {
        if (this.erreurs.length < 50) this.erreurs.push(texteErreur(erreur))
    }

    // etat : 'lance' | 'erreur'. Idempotent : seul le premier appel écrit la ligne `fin`.
    terminer(etat) {
        if (this.fin === null) {
            this.premierEtat = etat
            this.fin = this.cloturer(etat).catch(erreur => console.error('[synchro] fin du lancement non enregistrée', erreur))
            return this.fin
        }
        // Erreur de téléchargement non fatale : la lib a continué et lance le jeu.
        if (this.premierEtat === 'erreur' && etat === 'lance' && this.malgreErreur === null) {
            this.malgreErreur = this.fin.then(async () => {
                await ajouterJournal(this.fichierJournal, regles.ligneJournal('lance-malgre-erreur', {
                    run: this.run, date: this.maintenant().toISOString(), incompletsSupprimes: this.incompletsSupprimes
                }))
                await ecrireEtat(this.fichierEtat, this.etatFinal(true))
            }).catch(erreur => console.error('[synchro] journal non écrit', erreur))
            return this.malgreErreur
        }
        return this.malgreErreur || this.fin
    }

    etatFinal(repare) {
        // Tous les imposés servis, pas seulement ceux déjà présents : un fichier déposé à ce lancement
        // doit être reconnu comme « version du serveur » à la prochaine mise à jour, et non copié.
        let servis = {}
        for (let impose of this.plan.imposes) servis[impose.path] = { hash: impose.hash, size: impose.size }
        // Pour « Signaler un problème » : mods réellement servis (avec ou sans règles) et empreinte de toute
        // la liste du serveur, pour reconnaître un mod ajouté par le joueur et la version du modpack.
        let mods = {}
        for (let fichier of this.servis) {
            if (typeof fichier.path === 'string' && fichier.path.startsWith('mods/')) mods[fichier.path] = { hash: fichier.hash, size: fichier.size }
        }
        let lignes = this.servis.map(fichier => `${fichier.path}:${fichier.hash}`).sort()
        let empreinte = lignes.length ? { empreinte: crypto.createHash('sha1').update(lignes.join('\n')).digest('hex').slice(0, 10), nombre: lignes.length } : null
        return {
            v: 1,
            runEnCours: null,
            // Si Java n'a pas démarré, les écritures tronquées n'ont pas été contrôlées :
            // on les garde pour que le prochain lancement les répare.
            ecrituresAttendues: repare ? [] : this.attendues,
            servis,
            copies: this.copies || {},
            nombreServis: this.servis.length,
            mods,
            empreinte
        }
    }

    async cloturer(etat) {
        // L'état d'abord : une fois Java lancé, plus rien ne doit passer pour une écriture tronquée.
        await ecrireEtat(this.fichierEtat, this.etatFinal(this.javaVerifie))
        await fsp.rm(this.fichierMarqueur, { force: true }).catch(() => { })

        let apres
        try {
            apres = await photographier(this.dossierInstance, this.exclus)
        } catch (erreur) {
            // Bilan impossible : on l'écrit vide plutôt que de perdre la ligne `fin`.
            apres = this.avant
            this.erreurs.push(`bilan : ${texteErreur(erreur)}`)
        }
        let bilan = regles.comparerPhotos(this.avant, apres, { servis: this.servis, suppressionsPrevues: this.plan.suppressionsPrevues })
        let fin = this.maintenant()
        await ajouterJournal(this.fichierJournal, regles.ligneJournal('fin', {
            run: this.run,
            date: fin.toISOString(),
            etat,
            duree_ms: fin.getTime() - this.debut.getTime(),
            deposes: bilan.deposes,
            ecrases: bilan.ecrases,
            supprimes: bilan.supprimes,
            incompletsSupprimes: this.incompletsSupprimes,
            total_deposes: bilan.deposes.length,
            total_ecrases: bilan.ecrases.length,
            total_supprimes: bilan.supprimes.length,
            erreurs: this.erreurs
        }))
        console.log(`[synchro] ${this.instance} : ${etat}, ${bilan.deposes.length} déposé(s), ${bilan.ecrases.length} écrasé(s), `
            + `${bilan.supprimes.length} supprimé(s), ${this.sauvegardes.fichiers.length} sauvegardé(s), `
            + `${this.incompletsSupprimes.length} incomplet(s) retiré(s)`)
    }
}

async function preparerLancement({ opt, bloc, versionLauncher, fetchImpl = globalThis.fetch, maintenant = () => new Date() }) {
    let debut = maintenant()
    let run = `${debut.toISOString().replace(/[-:.]/g, '')}-${crypto.randomBytes(4).toString('hex')}`
    let fichierJournal = null
    let reparations = []
    let reparationsDossier = null

    let annuler = async erreur => {
        let synchro = erreur instanceof ErreurSynchro ? erreur : new ErreurSynchro('interne')
        if (synchro !== erreur) synchro.cause = erreur
        if (fichierJournal) {
            try {
                await ajouterJournal(fichierJournal, regles.ligneJournal('annule', {
                    run, date: maintenant().toISOString(), raison: synchro.code, message: synchro.message,
                    reparations: reparations.length ? reparations : undefined,
                    reparationsDossier: reparationsDossier || undefined
                }))
            } catch { }
        }
        return synchro
    }

    try {
        // 1. dossiers
        let racine = path.resolve(opt.path).replace(/\\/g, '/')
        let dossierInstance = `${racine}/instances/${opt.instance}`
        let dossierSynchro = `${racine}/itoria-sync/${regles.nomSur(opt.instance)}`
        let dossierSauvegardes = `${dossierSynchro}/sauvegardes`
        let dossierReparations = `${dossierSynchro}/reparations`
        let fichierEtat = `${dossierSynchro}/etat.json`
        let fichierMarqueur = `${dossierSynchro}/java-lance`
        await fsp.mkdir(dossierSynchro, { recursive: true })
        fichierJournal = `${dossierSynchro}/journal.jsonl`

        // 2. état du lancement précédent
        let etat = await lireEtat(fichierEtat)
        let interrompuAvant = Boolean(etat.runEnCours)
        // Marqueur posé par avantJava quand l'état n'a pas pu être effacé : Java avait bien démarré,
        // les « écritures attendues » de l'état sont donc périmées et ne doivent rien faire supprimer.
        let marqueur = await fsp.readFile(fichierMarqueur, 'utf8').catch(() => null)
        let javaAvaitDemarre = marqueur !== null && marqueur === etat.runEnCours
        if (javaAvaitDemarre) interrompuAvant = false

        // 3. liste servie
        let servis = []
        let avecUrl = typeof bloc.url === 'string' && bloc.url !== ''
        // Sans url, la lib reçoit une liste vide : avec verify, elle viderait l'instance.
        if (!avecUrl && opt.verify) throw new ErreurSynchro('vide')
        if (avecUrl) {
            let brut = await chargerListe(bloc.url, { fetchImpl })
            let liste = regles.validerListe(brut)
            if (liste.erreur === 'format') throw new ErreurSynchro('injoignable')
            if (liste.erreur === 'chemin') throw new ErreurSynchro('chemin')
            if (liste.servis.length === 0 && opt.verify) throw new ErreurSynchro('vide')
            servis = liste.servis
        }

        // Reprise : le lancement précédent n'a pas pu contrôler les écritures de la lib. Une écriture
        // attendue de taille fausse est un téléchargement tronqué : on la retire, la lib la redéposera.
        // Fait seulement une fois la liste lue, pour ne rien toucher quand le serveur est injoignable.
        // Seuls les dépôts protégés par `ignored` sont concernés : la lib ne les réécrirait jamais.
        // Un imposé tronqué a un sha1 faux, la lib le retélécharge d'elle-même et l'étape 6 le copie avant.
        // Le fichier retiré est toujours copié d'abord dans reparations/ : s'il venait du joueur, rien n'est perdu.
        let avertissementsReprise = []
        for (let attendue of javaAvaitDemarre ? [] : attenduesSures(etat.ecrituresAttendues)) {
            if (!attendue.protege) continue
            let chemin = `${dossierInstance}/${attendue.path}`
            try {
                let infos = await fsp.lstat(chemin)
                if (!infos.isFile() || infos.size === attendue.size) continue
                if (!parentDansInstance(dossierInstance, attendue.path)) {
                    avertissementsReprise.push(`reprise : ${attendue.path} est derrière un lien, laissé en place`)
                    continue
                }
                if (reparationsDossier === null) reparationsDossier = await creerDossierDate(dossierReparations, debut)
                await copier(dossierInstance, `${dossierReparations}/${reparationsDossier}`, [attendue.path])
                await fsp.unlink(chemin)
                reparations.push(attendue.path)
            } catch (erreur) {
                if (erreur.code !== 'ENOENT') avertissementsReprise.push(`reprise : ${attendue.path} laissé en place (${texteErreur(erreur)})`)
            }
        }
        if (reparationsDossier !== null) await purgerSauvegardes(dossierReparations, 10, [reparationsDossier])

        // 4. photo de l'instance
        let ignored = Array.isArray(opt.ignored) ? opt.ignored : []
        let compilees = regles.compilerRegles(bloc.rules)
        let exclus = regles.dossiersExclus(ignored, servis, compilees.regles)
        let liens = []
        let avant = await photographier(dossierInstance, exclus, liens)

        // 5. plan
        let plan = regles.preparerPlan({
            rules: bloc.rules, ignored, verify: Boolean(opt.verify), servis, locaux: avant, liens,
            precedent: { servis: etat.servis && typeof etat.servis === 'object' ? etat.servis : {} }
        })

        // Garde : un dépôt attendu est un fichier que la photo dit absent. S'il existe sur le disque, la photo
        // est fausse, et la lib ou avantJava toucherait un fichier du joueur sans copie. `ignored` protégé ou non.
        for (let depose of plan.deposesAttendus) {
            try {
                await fsp.lstat(`${dossierInstance}/${depose.path}`)
            } catch (erreur) {
                if (erreur.code === 'ENOENT' || erreur.code === 'ENOTDIR') continue
                throw erreurIllisible(depose.path, erreur)
            }
            throw erreurIllisible(depose.path, new Error('présent sur le disque mais absent de la photo'))
        }

        // 6. sauvegarde des fichiers imposés que la lib va écraser
        // Dernière copie connue de chaque chemin : elle ne compte que si son fichier existe encore dans sauvegardes/.
        let copiesConnues = etat.copies && typeof etat.copies === 'object' && !Array.isArray(etat.copies) ? etat.copies : {}
        let copieValide = async chemin => {
            let connue = Object.prototype.hasOwnProperty.call(copiesConnues, chemin) ? copiesConnues[chemin] : null
            if (!connue || typeof connue.sha1 !== 'string' || typeof connue.dossier !== 'string' || !NOM_DATE.test(connue.dossier)) return null
            if (regles.normaliserChemin(connue.fichier) === null) return null
            try {
                let infos = await fsp.lstat(`${dossierSauvegardes}/${connue.dossier}/${connue.fichier}`)
                return infos.isFile() ? { sha1: connue.sha1, dossier: connue.dossier, fichier: connue.fichier } : null
            } catch {
                return null
            }
        }
        let copies = {}
        let decisions = new Map()
        await enParallele(plan.candidats, 8, async candidat => {
            let connue = await copieValide(candidat.path)
            if (connue) copies[candidat.path] = connue
            let entree = { tailleLocale: candidat.tailleLocale, servi: candidat, precedent: candidat.precedent, derniereCopie: connue ? connue.sha1 : undefined }
            let decision = regles.decisionSauvegarde(entree)
            let sha1Local
            if (decision === 'sha1') {
                try {
                    sha1Local = await sha1Fichier(`${dossierInstance}/${candidat.local}`)
                    decision = regles.decisionSauvegarde({ ...entree, sha1Local })
                } catch {
                    // Fichier illisible : dans le doute, on tente la copie (qui annulera le lancement si elle échoue).
                    decision = 'copier'
                }
            }
            decisions.set(candidat.path, { decision, sha1Local })
        })

        let aCopier = plan.candidats.filter(candidat => decisions.get(candidat.path).decision === 'copier').map(candidat => candidat.local)
        let sauvegardes = { dossier: null, fichiers: [] }
        if (aCopier.length > 0) {
            let dossierDate = null
            try {
                let nom = await creerDossierDate(dossierSauvegardes, debut)
                dossierDate = `${dossierSauvegardes}/${nom}`
                sauvegardes = { dossier: nom, fichiers: await copier(dossierInstance, dossierDate, aCopier) }
            } catch (erreur) {
                // Une sauvegarde incomplète ne doit pas prendre la place d'une bonne dans la rotation.
                if (dossierDate) await fsp.rm(dossierDate, { recursive: true, force: true }).catch(() => { })
                let synchro = new ErreurSynchro('sauvegarde')
                synchro.cause = erreur
                throw synchro
            }
            // Le sha1 de chaque copie est mémorisé : tant que le fichier local reste identique à sa dernière
            // copie, il n'est pas recopié, et un fichier réécrit à chaque partie n'use pas la rotation.
            for (let candidat of plan.candidats) {
                if (!sauvegardes.fichiers.includes(candidat.local)) continue
                let empreinte = decisions.get(candidat.path).sha1Local
                if (typeof empreinte !== 'string') empreinte = await sha1Fichier(`${dossierDate}/${candidat.local}`).catch(() => null)
                if (typeof empreinte === 'string') copies[candidat.path] = { sha1: empreinte, dossier: sauvegardes.dossier, fichier: candidat.local }
                else delete copies[candidat.path]
            }
            // Le dossier de ce lancement n'est jamais purgé, même si l'horloge le date avant les autres.
            await purgerSauvegardes(dossierSauvegardes, 10, [sauvegardes.dossier])
        }

        // 7. état : ce que la lib doit écrire, pour réparer si le lancement est interrompu
        let attendues = regles.ecrituresAttendues(plan, decisions)
        let etatAvant = await fsp.readFile(fichierEtat, 'utf8').catch(() => null)
        await ecrireEtat(fichierEtat, {
            v: 1,
            runEnCours: run,
            ecrituresAttendues: attendues,
            servis: etat.servis && typeof etat.servis === 'object' ? etat.servis : {},
            copies,
            nombreServis: typeof etat.nombreServis === 'number' ? etat.nombreServis : 0
        })

        // 8. journal
        let avertissements = [...plan.avertissements, ...avertissementsReprise]
        try {
            await ajouterJournal(fichierJournal, regles.ligneJournal('debut', {
                run,
                date: debut.toISOString(),
                launcher: versionLauncher,
                plateforme: process.platform,
                instance: opt.instance,
                servis: servis.length,
                regles: plan.compte.regles,
                verify: Boolean(opt.verify),
                interrompuAvant,
                reparations,
                reparationsDossier: reparationsDossier || undefined,
                prevus: {
                    deposes: servis.filter(servi => !avant.has(servi.path)).length,
                    ecrases: attendues.filter(attendue => avant.has(attendue.path)).map(attendue => attendue.path),
                    supprimes: plan.suppressionsPrevues
                },
                sauvegardes,
                avertissements
            }))
        } catch (erreur) {
            // Sans ligne `debut`, pas de lancement : on remet l'état d'avant.
            if (etatAvant === null) await fsp.rm(fichierEtat, { force: true }).catch(() => { })
            else await fsp.writeFile(fichierEtat, etatAvant, 'utf8').catch(() => { })
            throw erreur
        }
        if (marqueur !== null) await fsp.rm(fichierMarqueur, { force: true }).catch(() => { })

        // 9. options rendues à la lib : seul `ignored` change
        let session = new Session({
            run, debut, maintenant, instance: opt.instance, dossierInstance, fichierEtat, fichierMarqueur, fichierJournal,
            exclus, avant, servis, plan, attendues, sauvegardes, copies
        })
        return { opt: { ...opt, ignored: plan.ignored }, session }
    } catch (erreur) {
        throw await annuler(erreur)
    }
}

module.exports = {
    ErreurSynchro,
    chargerListe,
    photographier,
    sha1Fichier,
    copier,
    purgerSauvegardes,
    lireEtat,
    ecrireEtat,
    ajouterJournal,
    erreurLibFatale,
    preparerLancement
}

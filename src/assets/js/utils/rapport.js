// Itoria : préparation et envoi d'un signalement de problème. Partie sans DOM, testée avec node --test.
// Chargé par require() depuis la fenêtre de signalement (utils/fenetre-rapport.js), l'envoi automatique
// (utils/rapport-auto.js) et l'accueil.
//
// Lecture seule et locale : rien n'est écrit, déplacé ni supprimé dans le dossier du jeu, et rien ne part
// sur le réseau avant le clic sur « Envoyer », ou sans l'accord donné une fois pour l'envoi automatique
// (« Après un plantage » ou « Toujours »). Les tailles sont plafonnées à la lecture (jamais de lecture
// entière d'un fichier de taille inconnue) et aucune fonction de collecte ne lève d'exception.
'use strict'

const path = require('path')
const zlib = require('zlib')
const crypto = require('crypto')
const { promisify } = require('util')
const anonymiseur = require('./anonymiser.js')
const regles = require('../synchro/regles.js')

const gzip = promisify(zlib.gzip)
const gunzip = promisify(zlib.gunzip)

const KIO = 1024
const MIO = 1024 * 1024
const JOUR = 24 * 60 * 60 * 1000

// Limites de lecture par fichier (octets de début et de fin gardés).
const LIMITES = Object.freeze({
    latest: Object.freeze({ debut: 256 * KIO, fin: 1.25 * MIO }),
    precedent: Object.freeze({ debut: 256 * KIO, fin: 768 * KIO }),
    plantage: Object.freeze({ debut: 512 * KIO, fin: 0 }),
    java: Object.freeze({ debut: 512 * KIO, fin: 0 }),
    synchro: Object.freeze({ debut: 0, fin: 256 * KIO })
})
const MAX_GZ_COMPRESSE = 5 * 1000 * 1000
const MAX_GZ_SORTIE = 32 * MIO
const MAX_LIGNE = 4000
const MAX_TOTAL = 4 * MIO
const MAX_CORPS = 900 * KIO
const MAX_ETAT = 8 * MIO
const MAX_INSTANCES = 20
const CONSOLE_MAX_LIGNES = 3000
const CONSOLE_MAX_OCTETS = MIO
const DELAI_ENVOI = 30000

const IDS = Object.freeze(['latest', 'precedent', 'plantage', 'java', 'console', 'synchro', 'infos'])
// Origine d'un rapport : fenêtre de signalement, ou envoi automatique après un plantage ou une partie.
const ORIGINES = Object.freeze(['manuel', 'auto-plantage', 'auto-partie'])
const DOMAINES_AUTORISES = Object.freeze(['magictiss.com'])
// Code renvoyé par le serveur : « ITO- » et 6 symboles sans 0, O, 1, I ni L.
const CODE_VALIDE = /^ITO-[2-9A-HJKMNP-Z]{6}$/
const DATE_VALIDE = /^\d{4}-\d{2}-\d{2}$/

const RAISONS = {
    occupe: 'fichier en cours d\'utilisation, fermez le jeu',
    illisible: 'illisible',
    acces: 'accès refusé',
    lien: 'lien symbolique ignoré',
    tropGros: 'trop gros',
    introuvable: 'introuvable'
}

// ---------------------------------------------------------------------------------------------------------
// Formats

function formaterTaille(octets) {
    let n = Number(octets) || 0
    if (n < KIO) return `${n} octets`
    if (n < MIO) return `${Math.round(n / KIO)} Ko`
    return `${(n / MIO).toFixed(1).replace('.', ',')} Mo`
}

function deuxChiffres(n) {
    return String(n).padStart(2, '0')
}

// JJ/MM/AAAA à HH:MM (heure locale du joueur).
function formaterDate(ms) {
    let date = new Date(ms)
    if (isNaN(date)) return 'date inconnue'
    return `${deuxChiffres(date.getDate())}/${deuxChiffres(date.getMonth() + 1)}/${date.getFullYear()} à ${deuxChiffres(date.getHours())}:${deuxChiffres(date.getMinutes())}`
}

// ---------------------------------------------------------------------------------------------------------
// Décodage et nettoyage

// Retire les séquences ANSI, `\0` et les caractères de contrôle (sauf `\n` et `\t`) ; CRLF devient LF.
function nettoyer(texte) {
    return String(texte)
        .replace(/\r\n/g, '\n')
        .replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
        .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
}

const UTF8_STRICT = new TextDecoder('utf-8', { fatal: true })

function decoderLigne(octets) {
    try {
        return UTF8_STRICT.decode(octets)
    } catch {
        try {
            return new TextDecoder('windows-1252').decode(octets)
        } catch {
            return Buffer.from(octets).toString('latin1')
        }
    }
}

// UTF-8 strict. Si des octets sont réellement invalides (journaux Windows, noms accentués), seules les lignes
// concernées sont relues en windows-1252 : un octet isolé ne rend pas tout le fichier illisible, et un
// caractère U+FFFD déjà présent dans un journal UTF-8 valide ne déclenche rien.
function decoder(buffer) {
    let octets = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? [])
    let texte
    try {
        texte = UTF8_STRICT.decode(octets)
    } catch {
        let lignes = []
        let debut = 0
        while (debut <= octets.length) {
            let fin = octets.indexOf(0x0a, debut)
            if (fin < 0) fin = octets.length
            lignes.push(decoderLigne(octets.subarray(debut, fin)))
            debut = fin + 1
        }
        texte = lignes.join('\n')
    }
    return nettoyer(texte)
}

function couperLignes(texte) {
    if (!texte.split('\n').some(ligne => ligne.length > MAX_LIGNE)) return texte
    return texte.split('\n').map(ligne => ligne.length > MAX_LIGNE ? `${ligne.slice(0, MAX_LIGNE)}… [coupé]` : ligne).join('\n')
}

// Début et fin gardés, coupés sur des fins de ligne, avec une marque qui dit combien a été retiré.
function assembler(tete, queue, tailleOrigine) {
    if (tete.length) {
        let fin = tete.lastIndexOf(0x0a)
        if (fin >= 0) tete = tete.subarray(0, fin + 1)
    }
    if (queue.length) {
        let debut = queue.indexOf(0x0a)
        if (debut >= 0) queue = queue.subarray(debut + 1)
    }
    let retire = Math.max(0, tailleOrigine - tete.length - queue.length)
    let texteTete = tete.length ? decoder(tete) : ''
    let marque = `----- [${formaterTaille(retire)} retirés par le launcher] -----`
    let contenu = `${texteTete}${texteTete && !texteTete.endsWith('\n') ? '\n' : ''}${marque}`
    if (queue.length) contenu += `\n${decoder(queue)}`
    return couperLignes(contenu)
}

// ---------------------------------------------------------------------------------------------------------
// Lectures bornées

function erreur(code, raison) {
    return Object.assign(new Error(raison), { code, raison })
}

function raisonErreur(e) {
    if (e && typeof e.raison === 'string') return e.raison
    if (e && e.code === 'EBUSY') return RAISONS.occupe
    if (e && (e.code === 'EACCES' || e.code === 'EPERM')) return RAISONS.acces
    if (e && e.code === 'ENOENT') return RAISONS.introuvable
    if (e && e.code === 'ELOOP') return RAISONS.lien
    return RAISONS.illisible
}

// Ouvre un fichier ordinaire sans suivre de lien symbolique.
async function ouvrirFichier(chemin, fs) {
    let fsp = fs.promises
    let infos = await fsp.lstat(chemin)
    if (infos.isSymbolicLink()) throw erreur('ELIEN', RAISONS.lien)
    if (!infos.isFile()) throw erreur('ENOTFILE', RAISONS.illisible)
    let drapeaux = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0)
    return fsp.open(chemin, drapeaux)
}

async function lireA(fh, longueur, position) {
    let tampon = Buffer.alloc(longueur)
    let lus = 0
    while (lus < longueur) {
        let { bytesRead } = await fh.read(tampon, lus, longueur - lus, position + lus)
        if (bytesRead === 0) break
        lus += bytesRead
    }
    return tampon.subarray(0, lus)
}

// Lit au plus `debut` octets au début et `fin` octets à la fin, jamais le fichier entier s'il est plus gros.
async function lireBorne(chemin, { debut = 0, fin = 0 } = {}, { fs = require('fs') } = {}) {
    let fh = await ouvrirFichier(chemin, fs)
    try {
        let taille = (await fh.stat()).size
        if (taille <= debut + fin) {
            return { contenu: couperLignes(decoder(await lireA(fh, taille, 0))), tailleOrigine: taille, coupe: false }
        }
        let tete = debut > 0 ? await lireA(fh, debut, 0) : Buffer.alloc(0)
        let queue = fin > 0 ? await lireA(fh, fin, taille - fin) : Buffer.alloc(0)
        return { contenu: assembler(tete, queue, taille), tailleOrigine: taille, coupe: true }
    } finally {
        await fh.close().catch(() => { })
    }
}

// Archive .log.gz : 5 Mo compressés au plus, 32 Mio décompressés au plus (bombe ou fichier corrompu : illisible).
async function lireGzBorne(chemin, { debut = 0, fin = 0 } = {}, { fs = require('fs') } = {}) {
    let fh = await ouvrirFichier(chemin, fs)
    let brut
    try {
        let taille = (await fh.stat()).size
        if (taille > MAX_GZ_COMPRESSE) throw erreur('ETROPGROS', RAISONS.tropGros)
        brut = await lireA(fh, taille, 0)
    } finally {
        await fh.close().catch(() => { })
    }
    let donnees
    try {
        donnees = await gunzip(brut, { maxOutputLength: MAX_GZ_SORTIE })
    } catch {
        throw erreur('EGZIP', RAISONS.illisible)
    }
    if (donnees.length <= debut + fin) return { contenu: couperLignes(decoder(donnees)), tailleOrigine: donnees.length, coupe: false }
    let tete = donnees.subarray(0, debut)
    let queue = fin > 0 ? donnees.subarray(donnees.length - fin) : Buffer.alloc(0)
    return { contenu: assembler(tete, queue, donnees.length), tailleOrigine: donnees.length, coupe: true }
}

// Journal de synchro : 256 Kio de fin, puis seulement les 3 derniers passages (du 3e `debut` en partant de la fin).
async function lireJournalSynchro(chemin, { fs = require('fs'), passages = 3 } = {}) {
    let lu = await lireBorne(chemin, LIMITES.synchro, { fs })
    let lignes = lu.contenu.split('\n')
    let debuts = []
    lignes.forEach((ligne, index) => {
        try {
            if (JSON.parse(ligne)?.type === 'debut') debuts.push(index)
        } catch { }
    })
    if (debuts.length > passages) {
        let depart = debuts[debuts.length - passages]
        return { contenu: lignes.slice(depart).join('\n'), tailleOrigine: lu.tailleOrigine, coupe: true }
    }
    return lu
}

// ---------------------------------------------------------------------------------------------------------
// Instances et fichiers

function nomInstanceValide(nom) {
    return typeof nom === 'string' && nom.trim() !== '' && nom.length <= 64
        && !nom.includes('/') && !nom.includes('\\') && !nom.includes('..') && !/[\x00-\x1f\x7f]/.test(nom)
}

// Même contrôle que synchro.js : le premier segment du chemin relatif ne remonte pas.
function estSous(racine, cible) {
    let relatif = path.relative(racine, cible)
    return relatif !== '' && relatif !== '..' && !relatif.startsWith('..' + path.sep) && !path.isAbsolute(relatif)
}

function dossierInstanceSur(dossierDonnees, instance) {
    if (typeof dossierDonnees !== 'string' || dossierDonnees === '' || !nomInstanceValide(instance)) return null
    let racine = path.resolve(dossierDonnees, 'instances')
    let dossier = path.resolve(racine, instance)
    return estSous(racine, dossier) ? dossier : null
}

async function estDossierReel(chemin, fs) {
    try {
        let infos = await fs.promises.lstat(chemin)
        return infos.isDirectory() && !infos.isSymbolicLink()
    } catch {
        return false
    }
}

// Instances présentes sur le disque qui ont déjà des journaux, dans l'ordre du serveur si on le connaît.
async function listerInstancesLocales(dossierDonnees, { ordre = [], fs = require('fs') } = {}) {
    try {
        let racine = path.resolve(dossierDonnees, 'instances')
        let entrees = await fs.promises.readdir(racine, { withFileTypes: true })
        let noms = []
        for (let entree of entrees) {
            let nom = entree.name
            let dossier = dossierInstanceSur(dossierDonnees, nom)
            if (!dossier || !(await estDossierReel(dossier, fs))) continue
            if (await estDossierReel(path.join(dossier, 'logs'), fs) || await estDossierReel(path.join(dossier, 'crash-reports'), fs)) noms.push(nom)
        }
        let rang = nom => {
            let index = Array.isArray(ordre) ? ordre.indexOf(nom) : -1
            return index < 0 ? Infinity : index
        }
        noms.sort((a, b) => (rang(a) - rang(b)) || a.localeCompare(b))
        return noms.slice(0, MAX_INSTANCES)
    } catch {
        return []
    }
}

// Fichier ordinaire le plus récent d'un dossier (pas de lien symbolique).
async function plusRecent(dossier, filtre, fs) {
    let noms
    try {
        noms = await fs.promises.readdir(dossier)
    } catch {
        return null
    }
    let meilleur = null
    for (let nom of noms) {
        if (!filtre.test(nom)) continue
        let chemin = path.join(dossier, nom)
        let infos
        try {
            infos = await fs.promises.lstat(chemin)
        } catch {
            continue
        }
        if (!infos.isFile() || infos.isSymbolicLink()) continue
        if (filtre.tailleMax && infos.size > filtre.tailleMax) continue
        if (!meilleur || infos.mtimeMs > meilleur.date) meilleur = { nom, chemin, taille: infos.size, date: infos.mtimeMs }
    }
    return meilleur
}

function filtre(regex, tailleMax) {
    return { test: nom => regex.test(nom), tailleMax }
}

const FILTRE_PRECEDENT = filtre(/^(?!debug-).*\.log\.gz$/i, MAX_GZ_COMPRESSE)
const FILTRE_PLANTAGE = filtre(/^crash-.*\.txt$/i)
const FILTRE_JAVA = filtre(/^hs_err_pid\d*\.log$/i)

function dossierSynchro(dossierDonnees, instance) {
    let racine = path.resolve(dossierDonnees, 'itoria-sync')
    let dossier = path.resolve(racine, regles.nomSur(instance))
    return estSous(racine, dossier) ? dossier : null
}

// Ce qui peut être envoyé pour l'instance : présence, taille, date et case cochée par défaut. Ne lit rien.
async function inventaire({ dossierDonnees, instance, consoleTampon = null, fs = require('fs'), now = () => Date.now() } = {}) {
    let fichiers = []
    let ignores = []
    try {
        let dossier = dossierInstanceSur(dossierDonnees, instance)
        if (!dossier || !(await estDossierReel(dossier, fs))) {
            return { instance, dossierInstance: null, fichiers, ignores: [{ id: 'instance', raison: RAISONS.introuvable }] }
        }
        let maintenant = now()
        let etape = async (id, travail) => {
            try {
                await travail()
            } catch (e) {
                if (e?.code !== 'ENOENT') ignores.push({ id, raison: raisonErreur(e) })
            }
        }

        await etape('latest', async () => {
            let chemin = path.join(dossier, 'logs', 'latest.log')
            let infos = await fs.promises.lstat(chemin)
            if (infos.isSymbolicLink()) throw erreur('ELIEN', RAISONS.lien)
            if (!infos.isFile()) return
            fichiers.push({ id: 'latest', chemin, taille: infos.size, date: infos.mtimeMs, coche: true })
        })
        await etape('precedent', async () => {
            let trouve = await plusRecent(path.join(dossier, 'logs'), FILTRE_PRECEDENT, fs)
            if (trouve) fichiers.push({ id: 'precedent', chemin: trouve.chemin, taille: trouve.taille, date: trouve.date, coche: maintenant - trouve.date < JOUR })
        })
        await etape('plantage', async () => {
            let trouve = await plusRecent(path.join(dossier, 'crash-reports'), FILTRE_PLANTAGE, fs)
            if (trouve && maintenant - trouve.date < 30 * JOUR) {
                fichiers.push({ id: 'plantage', chemin: trouve.chemin, taille: trouve.taille, date: trouve.date, coche: maintenant - trouve.date < 7 * JOUR })
            }
        })
        await etape('java', async () => {
            let trouve = await plusRecent(dossier, FILTRE_JAVA, fs)
            if (trouve && maintenant - trouve.date < 7 * JOUR) fichiers.push({ id: 'java', chemin: trouve.chemin, taille: trouve.taille, date: trouve.date, coche: true })
        })
        if (consoleTampon && consoleTampon.instance === instance && Array.isArray(consoleTampon.lignes) && (consoleTampon.lignes.length || consoleTampon.partiel)) {
            fichiers.push({ id: 'console', chemin: null, taille: consoleTampon.octets || 0, date: consoleTampon.debut, coche: true })
        }
        await etape('synchro', async () => {
            let dossierJournal = dossierSynchro(dossierDonnees, instance)
            if (!dossierJournal) return
            let chemin = path.join(dossierJournal, 'journal.jsonl')
            let infos = await fs.promises.lstat(chemin)
            if (infos.isSymbolicLink()) throw erreur('ELIEN', RAISONS.lien)
            if (infos.isFile()) fichiers.push({ id: 'synchro', chemin, taille: infos.size, date: infos.mtimeMs, coche: true })
        })
        return { instance, dossierInstance: dossier, fichiers, ignores }
    } catch (e) {
        return { instance, dossierInstance: null, fichiers, ignores: [...ignores, { id: 'instance', raison: raisonErreur(e) }] }
    }
}

// Lit les fichiers de l'inventaire. Ne lève jamais : un fichier illisible va dans `ignores`.
async function collecter({ inventaire: inv, consoleTampon = null, fs = require('fs') } = {}) {
    let fichiers = []
    let ignores = Array.isArray(inv?.ignores) ? [...inv.ignores] : []
    for (let entree of (Array.isArray(inv?.fichiers) ? inv.fichiers : [])) {
        try {
            let lu
            if (entree.id === 'latest') lu = await lireBorne(entree.chemin, LIMITES.latest, { fs })
            else if (entree.id === 'precedent') lu = await lireGzBorne(entree.chemin, LIMITES.precedent, { fs })
            else if (entree.id === 'plantage') lu = await lireBorne(entree.chemin, LIMITES.plantage, { fs })
            else if (entree.id === 'java') lu = await lireBorne(entree.chemin, LIMITES.java, { fs })
            else if (entree.id === 'synchro') lu = await lireJournalSynchro(entree.chemin, { fs })
            else if (entree.id === 'console') {
                if (!consoleTampon || !Array.isArray(consoleTampon.lignes)) continue
                // La ligne en cours (sans fin de ligne reçue) est ajoutée telle quelle, sans être retirée du tampon.
                let lignes = consoleTampon.partiel ? [...consoleTampon.lignes, consoleTampon.partiel] : consoleTampon.lignes
                lu = { contenu: couperLignes(nettoyer(lignes.join('\n'))), tailleOrigine: consoleTampon.octets || 0, coupe: Boolean(consoleTampon.coupe) }
            } else continue
            fichiers.push({ id: entree.id, date: entree.date, coche: entree.coche, tailleOrigine: lu.tailleOrigine, coupe: lu.coupe, contenu: lu.contenu })
        } catch (e) {
            ignores.push({ id: entree.id, raison: raisonErreur(e) })
        }
    }
    return { fichiers, ignores }
}

// Vrai si un rapport de plantage ou un hs_err de l'instance est plus récent que `depuis` (ms).
async function plantageDepuis(dossierDonnees, instance, depuis, { fs = require('fs') } = {}) {
    try {
        let dossier = dossierInstanceSur(dossierDonnees, instance)
        if (!dossier) return false
        for (let [sous, regle] of [[path.join(dossier, 'crash-reports'), FILTRE_PLANTAGE], [dossier, FILTRE_JAVA]]) {
            let trouve = await plusRecent(sous, regle, fs)
            if (trouve && trouve.date > depuis) return true
        }
        return false
    } catch {
        return false
    }
}

// Sortie du jeu gardée en mémoire pour la session : 3000 lignes et 1 Mio au plus, les plus anciennes partent.
// La lib émet des paquets bruts de stdout et stderr, coupés n'importe où : le morceau qui suit le dernier
// saut de ligne reste dans `tampon.partiel` et sera complété par le paquet suivant. Sans cela, un pseudo, un
// UUID ou un chemin coupé en deux échapperait à l'anonymisation.
const CONSOLE_MAX_PARTIEL = 64 * KIO
function ajouterAuTampon(tampon, texte) {
    if (!tampon || !Array.isArray(tampon.lignes)) return tampon
    if (typeof tampon.octets !== 'number') tampon.octets = 0
    let morceaux = `${typeof tampon.partiel === 'string' ? tampon.partiel : ''}${String(texte ?? '')}`.split('\n')
    tampon.partiel = morceaux.pop()
    if (tampon.partiel.length > CONSOLE_MAX_PARTIEL) {
        morceaux.push(tampon.partiel)
        tampon.partiel = ''
    }
    for (let ligne of morceaux) {
        if (ligne === '' || ligne === '\r') continue
        tampon.lignes.push(ligne)
        tampon.octets += Buffer.byteLength(ligne) + 1
    }
    while (tampon.lignes.length && (tampon.lignes.length > CONSOLE_MAX_LIGNES || tampon.octets > CONSOLE_MAX_OCTETS)) {
        tampon.octets -= Buffer.byteLength(tampon.lignes.shift()) + 1
        tampon.coupe = true
    }
    return tampon
}

// ---------------------------------------------------------------------------------------------------------
// Fiche technique

async function lireEtat(dossierDonnees, instance, fs) {
    try {
        let dossier = dossierSynchro(dossierDonnees, instance)
        if (!dossier) return null
        // Lecture brute (pas de coupure des longues lignes : etat.json tient sur une ligne).
        let fh = await ouvrirFichier(path.join(dossier, 'etat.json'), fs)
        let brut
        try {
            let taille = (await fh.stat()).size
            if (taille > MAX_ETAT) return null
            brut = await lireA(fh, taille, 0)
        } finally {
            await fh.close().catch(() => { })
        }
        let etat = JSON.parse(brut.toString('utf8'))
        return etat && typeof etat === 'object' && !Array.isArray(etat) ? etat : null
    } catch {
        return null
    }
}

// Mods de l'instance comparés aux fichiers servis (etat.json → servis). Aucun calcul de hachage.
// Mods servis connus de l'état : `mods` (tous les mods servis, depuis la 2.1.0), sinon les imposés de `servis`
// s'ils contiennent des mods. Sans l'un ni l'autre, les statuts restent « inconnu » (pas de faux « ajoute »).
function modsServis(etat) {
    let objet = valeur => valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : null
    let mods = objet(etat?.mods)
    if (mods && Object.keys(mods).length) return mods
    let servis = objet(etat?.servis)
    if (servis && Object.keys(servis).some(cle => cle.startsWith('mods/'))) return servis
    return null
}

async function listerMods(dossierInstance, etat, { fs = require('fs') } = {}) {
    let servis = modsServis(etat)
    let presents = new Set()
    let mods = []
    let noms = []
    try {
        noms = await fs.promises.readdir(path.join(dossierInstance, 'mods'))
    } catch { }
    for (let nom of noms) {
        if (!/\.jar(\.disabled)?$/i.test(nom)) continue
        let infos
        try {
            infos = await fs.promises.lstat(path.join(dossierInstance, 'mods', nom))
        } catch {
            continue
        }
        if (!infos.isFile() || infos.isSymbolicLink()) continue
        presents.add(nom)
        let statut
        if (!servis) statut = 'inconnu'
        else if (/\.disabled$/i.test(nom)) statut = 'desactive'
        else {
            let servi = servis[`mods/${nom}`]
            statut = servi ? (servi.size === infos.size ? 'serveur' : 'modifie') : 'ajoute'
        }
        mods.push({ nom, taille: infos.size, statut })
    }
    if (servis) {
        for (let [cle, valeur] of Object.entries(servis)) {
            if (!cle.startsWith('mods/')) continue
            let nom = cle.slice(5)
            if (nom === '' || nom.includes('/')) continue
            if (presents.has(nom) || presents.has(`${nom}.disabled`)) continue
            mods.push({ nom, taille: valeur && typeof valeur.size === 'number' ? valeur.size : 0, statut: 'manquant' })
        }
    }
    return mods.sort((a, b) => a.nom.localeCompare(b.nom))
}

// Empreinte du modpack : sha1 des lignes `chemin:hash` triées, 10 caractères, et le nombre de fichiers servis.
function empreinteModpack(servis) {
    if (!servis || typeof servis !== 'object' || Array.isArray(servis)) return null
    let lignes = Object.entries(servis).map(([chemin, valeur]) => `${chemin}:${valeur && valeur.hash}`).sort()
    if (!lignes.length) return null
    return { empreinte: crypto.createHash('sha1').update(lignes.join('\n')).digest('hex').slice(0, 10), nombre: lignes.length }
}

async function listerNoms(dossier, fs) {
    try {
        return (await fs.promises.readdir(dossier)).filter(nom => !nom.startsWith('.')).sort().slice(0, 200)
    } catch {
        return []
    }
}

function typeCompte(compte) {
    let type = compte?.meta?.type
    if (type === 'Xbox') return 'microsoft'
    if (type === 'AZauth') return 'azauth'
    return 'local'
}

// Java sur Mac Apple Silicon : même calcul qu'au lancement (version + choix du joueur, utils/java.js).
// Ailleurs (Mac Intel, Windows, Linux) l'option n'a pas d'effet : la ligne est omise.
function intelSurMac(version, choix, systeme) {
    try {
        let { javaIntelSurMac, estMacAppleSilicon } = require('./java.js')
        if (!estMacAppleSilicon(systeme?.plateforme, systeme?.arch)) return undefined
        return Boolean(javaIntelSurMac(version, choix))
    } catch {
        return undefined
    }
}

function systemeActuel() {
    let os = require('os')
    let cpus = []
    try {
        cpus = os.cpus() || []
    } catch { }
    return {
        plateforme: process.platform,
        arch: process.arch,
        version: os.release(),
        processeur: cpus[0]?.model || 'inconnu',
        coeurs: cpus.length,
        memoireTotale: os.totalmem(),
        memoireLibre: os.freemem()
    }
}

// Données de la fiche technique : liste blanche, aucun pseudo, UUID, nom de machine ni chemin.
async function collecterInfos({ dossierDonnees, instance, bloc = null, configClient = null, compte = null,
    versionLauncher = 'inconnue', versions = process.versions, systeme = systemeActuel(), fs = require('fs') } = {}) {
    let dossier = dossierInstanceSur(dossierDonnees, instance)
    let etat = await lireEtat(dossierDonnees, instance, fs)
    let minecraft = bloc?.loader?.minecraft_version || 'inconnu'
    let infos = {
        launcher: versionLauncher,
        electron: versions?.electron || 'inconnu',
        node: versions?.node || 'inconnu',
        systeme,
        ramMin: configClient?.java_config?.java_memory?.min,
        ramMax: configClient?.java_config?.java_memory?.max,
        java: configClient?.java_config?.java_path ? 'personnalisé' : 'intégré',
        runtimes: dossierDonnees ? await listerNoms(path.join(dossierDonnees, 'runtime'), fs) : [],
        resolution: configClient?.game_config?.screen_size,
        fermeture: configClient?.launcher_config?.closeLauncher,
        compte: typeCompte(compte),
        instance,
        loader: { type: bloc?.loader?.loader_type || 'inconnu', version: bloc?.loader?.loader_version || 'inconnu' },
        minecraft,
        mods: dossier ? await listerMods(dossier, etat, { fs }) : [],
        empreinte: etat?.empreinte && typeof etat.empreinte.empreinte === 'string' ? etat.empreinte : empreinteModpack(etat?.servis),
        shaderpacks: dossier ? await listerNoms(path.join(dossier, 'shaderpacks'), fs) : [],
        resourcepacks: dossier ? await listerNoms(path.join(dossier, 'resourcepacks'), fs) : []
    }
    // Avec un Java personnalisé, la lib ignore ce choix : la ligne est omise.
    if (!configClient?.java_config?.java_path) {
        let intel = intelSurMac(minecraft, configClient?.java_config?.mac_java, systeme)
        if (intel !== undefined) infos.intelEnabledMac = intel
    }
    return infos
}

function go(octets) {
    return `${((Number(octets) || 0) / (1024 * MIO)).toFixed(1).replace('.', ',')} Go`
}

// Fiche texte. La description du joueur y figure ; la fiche entière passe ensuite par l'anonymisation.
function ficheTechnique(infos, { description = '', cree = new Date().toISOString() } = {}) {
    let s = infos?.systeme || {}
    let lignes = [
        'Rapport Itoria : informations techniques',
        `Créé le : ${cree}`,
        '',
        '[Launcher]',
        `Version : ${infos?.launcher}`,
        `Electron : ${infos?.electron}`,
        `Node : ${infos?.node}`,
        '',
        '[Système]',
        `Plateforme : ${s.plateforme} ${s.arch} (${s.version})`,
        `Processeur : ${s.processeur} (${s.coeurs} cœurs)`,
        `Mémoire : ${go(s.memoireTotale)} au total, ${go(s.memoireLibre)} libres`,
        '',
        '[Réglages]',
        `RAM du jeu : ${infos?.ramMin ?? '?'} Go min, ${infos?.ramMax ?? '?'} Go max`,
        `Java : ${infos?.java}`,
        `Runtimes installés : ${infos?.runtimes?.length ? infos.runtimes.join(', ') : 'aucun'}`
    ]
    if (infos && 'intelEnabledMac' in infos) lignes.push(`Java Intel sur Mac (intelEnabledMac) : ${infos.intelEnabledMac ? 'oui' : 'non'}`)
    let resolution = infos?.resolution
    lignes.push(
        `Résolution : ${resolution ? `${resolution.width} x ${resolution.height}` : 'inconnue'}`,
        `Après le lancement : ${infos?.fermeture ?? 'inconnu'}`,
        `Type de compte : ${infos?.compte}`,
        '',
        '[Jeu]',
        `Instance : ${infos?.instance}`,
        `Loader : ${infos?.loader?.type} ${infos?.loader?.version}`,
        `Minecraft : ${infos?.minecraft}`,
        '',
        '[Description du joueur]',
        description && String(description).trim() ? String(description).trim() : '(aucune)',
        ''
    )
    let mods = Array.isArray(infos?.mods) ? infos.mods : []
    let empreinte = infos?.empreinte
    lignes.push(`[Mods] ${mods.length} fichier(s)${empreinte ? `, empreinte du modpack : ${empreinte.empreinte} (${empreinte.nombre} fichiers servis)` : ', empreinte du modpack : inconnue'}`)
    for (let mod of mods) lignes.push(`${mod.nom} | ${formaterTaille(mod.taille)} | ${mod.statut}`)
    lignes.push('', `[Shaderpacks] ${infos?.shaderpacks?.join(', ') || 'aucun'}`, `[Resourcepacks] ${infos?.resourcepacks?.join(', ') || 'aucun'}`)
    return lignes.join('\n')
}

// ---------------------------------------------------------------------------------------------------------
// Rapport

function libelleFichier(id, date) {
    let quand = formaterDate(date)
    switch (id) {
        case 'latest': return `Journal de la dernière partie (latest.log, ${quand})`
        case 'precedent': return `Journal de la partie précédente (${quand})`
        case 'plantage': return `Rapport de plantage du ${quand}`
        case 'java': return `Plantage de Java du ${quand}`
        case 'console': return 'Sortie du jeu (partie lancée depuis l\'ouverture du launcher)'
        case 'synchro': return 'Journal du launcher (préparation des fichiers)'
        case 'infos': return 'Informations techniques (versions, système, mémoire, liste des mods)'
        default: return id
    }
}

function geler(objet) {
    if (objet && typeof objet === 'object' && !Object.isFrozen(objet)) {
        Object.freeze(objet)
        for (let valeur of Object.values(objet)) geler(valeur)
    }
    return objet
}

// Anonymise les fichiers collectés. Chaque fichier préparé est gelé : l'aperçu et l'envoi lisent le même objet.
function preparerUnFichier(fichier, contexte) {
    let { texte, compteurs } = anonymiseur.anonymiser(fichier.contenu, contexte, { type: fichier.id })
    return geler({
        fichier: {
            id: fichier.id,
            libelle: libelleFichier(fichier.id, fichier.date),
            date: new Date(fichier.date).toISOString(),
            tailleOrigine: fichier.tailleOrigine,
            coupe: Boolean(fichier.coupe),
            contenu: texte
        },
        coche: Boolean(fichier.coche),
        compteurs
    })
}

function preparerFichiers(collecte, contexte) {
    let fichiers = Array.isArray(collecte?.fichiers) ? collecte.fichiers : []
    for (let fichier of fichiers) anonymiseur.decouvrirJoueurs(fichier.contenu, contexte)
    return fichiers.map(fichier => preparerUnFichier(fichier, contexte))
}

// Même résultat que preparerFichiers, mais `pause()` est attendue entre deux fichiers : l'envoi automatique
// rend ainsi la main à l'interface pendant l'anonymisation.
async function preparerFichiersParEtapes(collecte, contexte, pause) {
    let fichiers = Array.isArray(collecte?.fichiers) ? collecte.fichiers : []
    for (let fichier of fichiers) {
        anonymiseur.decouvrirJoueurs(fichier.contenu, contexte)
        await pause()
    }
    let prepares = []
    for (let fichier of fichiers) {
        prepares.push(preparerUnFichier(fichier, contexte))
        await pause()
    }
    return prepares
}

function preparerInfos(texteFiche, contexte, date = Date.now()) {
    let { texte, compteurs } = anonymiseur.anonymiser(texteFiche, contexte, { type: 'infos' })
    return geler({
        fichier: { id: 'infos', libelle: libelleFichier('infos'), date: new Date(date).toISOString(), tailleOrigine: Buffer.byteLength(texteFiche || ''), coupe: false, contenu: texte },
        coche: true,
        compteurs
    })
}

// 4 Mio de texte au plus : on retire d'abord la partie précédente, puis la sortie du jeu.
function plafonner(fichiers, max = MAX_TOTAL) {
    let gardes = [...fichiers]
    let retires = []
    let total = () => gardes.reduce((somme, fichier) => somme + Buffer.byteLength(fichier.contenu || ''), 0)
    for (let id of ['precedent', 'console']) {
        if (total() <= max) break
        let index = gardes.findIndex(fichier => fichier.id === id)
        if (index >= 0) {
            gardes.splice(index, 1)
            retires.push(id)
        }
    }
    return { gardes, retires }
}

// Rapport v1, gelé en profondeur : l'aperçu affiche CET objet et l'envoi le sérialise.
function construireRapport({ cree = new Date().toISOString(), launcher, plateforme = process.platform, arch = process.arch,
    instance, minecraft = 'inconnu', loader = {}, description = '', fichiers = [], remplacements = {}, origine = 'manuel' } = {}) {
    let ordre = id => IDS.indexOf(id)
    return geler({
        v: 1,
        origine: ORIGINES.includes(origine) ? origine : 'manuel',
        cree,
        launcher: String(launcher ?? ''),
        plateforme,
        arch,
        instance: String(instance ?? ''),
        minecraft: String(minecraft ?? 'inconnu'),
        loader: { type: String(loader?.type ?? 'inconnu'), version: String(loader?.version ?? 'inconnu') },
        description: String(description ?? ''),
        remplacements: Object.fromEntries(anonymiseur.CATEGORIES.map(categorie => [categorie, Number(remplacements?.[categorie]) || 0])),
        fichiers: [...fichiers].sort((a, b) => ordre(a.id) - ordre(b.id)).map(fichier => ({
            id: fichier.id,
            libelle: fichier.libelle,
            date: fichier.date,
            tailleOrigine: fichier.tailleOrigine,
            coupe: Boolean(fichier.coupe),
            contenu: fichier.contenu
        }))
    })
}

// Texte soumis à la vérification finale : la description et chaque contenu, en JSON (chemins échappés compris).
// Valeurs à retirer : tous les comptes de la base, le système et les dossiers. Elles ne servent qu'à ça.
// Sans DOM ni base : l'appelant fournit les comptes, le compte actif et le dossier appData.
function contexteAnonymisation({ comptes = [], idActif = null, appData = null, dossierDonnees = null, dossierInstance = null,
    urlLauncher = '', instances = [], systeme = require('os'), env = process.env } = {}) {
    let utilisateurs = [env.USER, env.USERNAME, env.LOGNAME]
    try {
        utilisateurs.push(systeme.userInfo().username)
    } catch { }
    let machines = [env.COMPUTERNAME, env.USERDOMAIN, env.HOSTNAME]
    try {
        machines.push(systeme.hostname())
    } catch { }
    let serveurs = []
    try {
        serveurs.push(new URL(urlLauncher).hostname)
    } catch { }
    for (let bloc of Array.isArray(instances) ? instances : []) if (bloc?.status?.ip) serveurs.push(bloc.status.ip)
    let homedir = null
    try {
        homedir = systeme.homedir()
    } catch { }
    return anonymiseur.creerContexte({
        comptes: Array.isArray(comptes) ? comptes : [], idActif, homedir, appData,
        dossierDonnees, dossierInstance, utilisateurs, machines,
        serveursAutorises: serveurs, domainesAutorises: [...DOMAINES_AUTORISES]
    })
}

// Lit et anonymise les fichiers d'une instance, sans DOM : sert à la fenêtre de signalement et à l'envoi
// automatique. Lève une exception si une étape échoue : l'appelant décide quoi afficher.
// `pause`, facultative, est attendue entre deux fichiers pendant l'anonymisation.
async function preparerInstance({ dossierDonnees, instance, consoleTampon = null, instances = [], comptes = [], configClient = null,
    compte = null, appData = null, urlLauncher = '', versionLauncher = '', pause = null, fs = require('fs'), now = () => Date.now(),
    systeme = require('os'), env = process.env } = {}) {
    let liste = Array.isArray(instances) ? instances : []
    let inv = instance ? await inventaire({ dossierDonnees, instance, consoleTampon, fs, now }) : { fichiers: [], ignores: [], dossierInstance: null }
    let collecte = await collecter({ inventaire: inv, consoleTampon, fs })
    let contexte = contexteAnonymisation({
        comptes, idActif: configClient?.account_selected, appData, dossierDonnees, dossierInstance: inv.dossierInstance,
        urlLauncher, instances: liste, systeme, env
    })
    let bloc = liste.find(element => element?.name === instance) || null
    let infos = instance ? await collecterInfos({ dossierDonnees, instance, bloc, configClient, compte, versionLauncher, fs }) : null
    let prepares = pause ? await preparerFichiersParEtapes(collecte, contexte, pause) : preparerFichiers(collecte, contexte)
    return { instance, prepares, ignores: collecte.ignores, infos, bloc, contexte }
}

// Construit le rapport gelé à partir des fichiers préparés et des identifiants choisis : fiche technique,
// plafonnement, compteurs de ce qui a été retiré. Sans DOM.
function assemblerRapport({ prepares = [], selection = [], infosDonnees = null, contexte = null, description = '', instance = '',
    bloc = null, versionLauncher = '', origine = 'manuel' } = {}) {
    contexte = contexte || anonymiseur.creerContexte()
    let ids = new Set(selection)
    let texteDescription = String(description ?? '').slice(0, 1000)
    let descriptionPrete = anonymiseur.anonymiser(texteDescription, contexte, { type: 'description' })
    let infos = infosDonnees ? preparerInfos(ficheTechnique(infosDonnees, { description: texteDescription }), contexte) : null
    let choisis = prepares.filter(prepare => ids.has(prepare.fichier.id))
    let { gardes, retires } = plafonner(choisis.map(prepare => prepare.fichier))
    let remplacements = anonymiseur.compteursVides()
    for (let prepare of choisis) if (gardes.includes(prepare.fichier)) anonymiseur.additionnerCompteurs(remplacements, prepare.compteurs)
    // La description figure dans la fiche : ses remplacements y sont déjà comptés.
    if (infos) anonymiseur.additionnerCompteurs(remplacements, infos.compteurs)
    let rapport = construireRapport({
        launcher: versionLauncher,
        instance: instance || '',
        minecraft: bloc?.loader?.minecraft_version || 'inconnu',
        loader: { type: bloc?.loader?.loader_type || 'inconnu', version: bloc?.loader?.loader_version || 'inconnu' },
        description: descriptionPrete.texte,
        fichiers: infos ? [...gardes, infos.fichier] : gardes,
        remplacements,
        origine
    })
    return { rapport, infos, retires }
}

function texteAVerifier(rapport) {
    return JSON.stringify([rapport?.description ?? '', ...(rapport?.fichiers ?? []).map(fichier => fichier.contenu)])
}

async function compresser(rapport) {
    return gzip(Buffer.from(JSON.stringify(rapport)))
}

// La barre oblique finale est obligatoire : sans elle, le serveur répond 301 vers http:// et le POST deviendrait un GET.
function urlRapport(pkg) {
    let base = pkg?.user ? `${pkg.url}/${pkg.user}` : pkg?.url
    return `${base}/rapport/`
}

function echec(type, statut = 0) {
    return { type, statut }
}

// Un seul POST gzip, 30 s au plus (lecture de la réponse comprise), aucune nouvelle tentative automatique.
// L'origine du rapport est répétée dans l'en-tête X-Itoria-Origine : le serveur choisit ainsi le quota
// (manuel ou automatique) avant de décompresser, et refuse un envoi dont l'en-tête et le JSON diffèrent.
async function envoyerRapport(url, rapport, { fetchImpl = require('node-fetch'), delaiMs = DELAI_ENVOI, version = '', autoriserHttp = false } = {}) {
    let protocole
    try {
        protocole = new URL(url).protocol
    } catch {
        throw echec('url')
    }
    if (protocole !== 'https:' && !(autoriserHttp && protocole === 'http:')) throw echec('url')

    let corps = await compresser(rapport)
    if (corps.length > MAX_CORPS) throw echec('trop-gros')
    // Même règle que le serveur : un rapport sans champ « origine » est un envoi manuel.
    let origine = rapport?.origine === undefined ? 'manuel' : rapport.origine
    if (!ORIGINES.includes(origine)) throw echec('origine')

    let minuterie
    let reponse
    try {
        let delai = new Promise((_, rejeter) => {
            minuterie = setTimeout(() => rejeter(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })), delaiMs)
        })
        let lecture = (async () => {
            let res = await fetchImpl(url, {
                method: 'POST',
                redirect: 'manual',
                timeout: delaiMs,
                headers: {
                    'Content-Type': 'application/gzip',
                    'X-Itoria-Rapport': '1',
                    'X-Itoria-Origine': origine,
                    'User-Agent': `Itoria-Launcher/${version}`
                },
                body: corps
            })
            let texte = await res.text().catch(() => '')
            return { statut: res.status, texte }
        })()
        lecture.catch(() => { })
        reponse = await Promise.race([lecture, delai])
    } catch {
        throw echec('reseau')
    } finally {
        clearTimeout(minuterie)
    }

    let { statut, texte } = reponse
    if (statut === 413) throw echec('trop-gros', statut)
    if (statut === 429) throw echec('trop-souvent', statut)
    if (statut === 503) throw echec('indisponible', statut)
    if (statut !== 201) throw echec('inattendu', statut)
    let donnees
    try {
        donnees = JSON.parse(texte)
    } catch {
        throw echec('inattendu', statut)
    }
    if (!donnees || typeof donnees.code !== 'string' || !CODE_VALIDE.test(donnees.code)
        || typeof donnees.expire !== 'string' || !DATE_VALIDE.test(donnees.expire)) throw echec('inattendu', statut)
    return { code: donnees.code, expire: donnees.expire }
}

module.exports = {
    LIMITES,
    MAX_GZ_COMPRESSE,
    MAX_GZ_SORTIE,
    MAX_LIGNE,
    MAX_TOTAL,
    MAX_CORPS,
    CONSOLE_MAX_LIGNES,
    CONSOLE_MAX_OCTETS,
    DELAI_ENVOI,
    IDS,
    ORIGINES,
    DOMAINES_AUTORISES,
    CODE_VALIDE,
    RAISONS,
    formaterTaille,
    formaterDate,
    nettoyer,
    decoder,
    lireBorne,
    lireGzBorne,
    lireJournalSynchro,
    nomInstanceValide,
    dossierInstanceSur,
    listerInstancesLocales,
    inventaire,
    collecter,
    plantageDepuis,
    ajouterAuTampon,
    listerMods,
    empreinteModpack,
    collecterInfos,
    ficheTechnique,
    typeCompte,
    libelleFichier,
    preparerFichiers,
    preparerFichiersParEtapes,
    contexteAnonymisation,
    preparerInstance,
    assemblerRapport,
    preparerInfos,
    plafonner,
    construireRapport,
    texteAVerifier,
    compresser,
    urlRapport,
    envoyerRapport
}

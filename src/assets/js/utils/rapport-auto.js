// Itoria : envoi automatique des journaux, avec un accord donné une seule fois. Partie sans DOM, testée avec
// node --test. Chargé par require() depuis l'accueil (panels/home.js) et les paramètres (panels/settings.js).
//
// Le joueur choisit une fois : « Jamais », « Après un plantage » ou « Toujours » (après chaque partie).
// Tant qu'il n'a pas répondu, rien ne part seul. Le rapport est préparé comme celui de la fenêtre
// « Signaler un problème » (utils/rapport.js) : même anonymisation, même vérification finale.
//
// Ce module ne lit ni n'écrit la base : il reçoit l'objet configClient et renvoie les valeurs à y ranger.
//   configClient.rapport_auto        { choix, date, version }                  l'accord du joueur
//   configClient.rapports_auto_codes [{ code, expire, instance, date, origine }]  les 10 derniers envois
//   configClient.rapport_session     { instance, debut }                       la partie en cours
//   configClient.rapport_auto_pause  horodatage (ms) de fin de pause           après un refus du serveur
'use strict'

const rapports = require('./rapport.js')
const anonymiseur = require('./anonymiser.js')

// À augmenter si ce qui est envoyé change : l'accord déjà donné ne vaut plus et la question est reposée.
const VERSION_ACCORD = 1
const CHOIX = Object.freeze(['jamais', 'plantage', 'toujours'])
const MAX_CODES = 10
const ORIGINES_AUTO = Object.freeze(['auto-plantage', 'auto-partie'])
// Fichiers retirés l'un après l'autre quand le rapport compressé dépasse la limite du serveur.
const RETRAITS_SI_TROP_GROS = Object.freeze(['console', 'synchro'])
// Refus du serveur qui suspendent les envois automatiques : rapport refusé (400, par exemple un proxy qui retire
// l'en-tête X-Itoria-Origine : chaque envoi compterait alors comme illisible et finirait par bloquer le bouton
// manuel), quota atteint (429), stockage plein ou panne (503).
const STATUTS_DE_PAUSE = Object.freeze([400, 429, 503])
const HEURE = 60 * 60 * 1000
const DATE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

function choixValide(choix) {
    return typeof choix === 'string' && CHOIX.includes(choix)
}

// Choix en vigueur, ou null si le joueur n'a pas encore répondu : accord absent, abîmé, ou donné pour une
// autre version (la question est alors reposée).
function lireChoix(configClient) {
    let accord = configClient?.rapport_auto
    if (!accord || typeof accord !== 'object' || Array.isArray(accord)) return null
    if (accord.version !== VERSION_ACCORD) return null
    return choixValide(accord.choix) ? accord.choix : null
}

// Accord à ranger dans configClient.rapport_auto. Lève une exception sur un choix inconnu.
function creerAccord(choix, date = new Date()) {
    if (!choixValide(choix)) throw new Error('choix inconnu')
    return { choix, date: new Date(date).toISOString(), version: VERSION_ACCORD }
}

// Après une partie : origine de l'envoi automatique à faire, ou null s'il n'y a rien à envoyer.
function decider({ plantage = false, choix = null } = {}) {
    if (!choixValide(choix) || choix === 'jamais') return null
    if (plantage) return 'auto-plantage'
    return choix === 'toujours' ? 'auto-partie' : null
}

// Rapport de plantage ('plantage') et erreur de Java ('java') : joints seulement s'ils datent de la partie.
const FICHIERS_DE_PLANTAGE = Object.freeze(['plantage', 'java'])

// Journaux d'un envoi automatique : ceux que la fenêtre coche d'elle-même, sans la partie précédente.
// Un rapport de plantage ou un hs_err n'est joint que s'il est plus récent que `debut` (début de la partie,
// en millisecondes), même règle que rapports.plantageDepuis : sinon chaque partie normale renverrait pendant
// 7 jours un vieux plantage, que le serveur classerait « plantage = oui ». Sans `debut` valide, ils ne
// partent pas. La fiche technique ('infos') est ajoutée à part par assemblerRapport.
function fichiersAuto(prepares, debut) {
    let deLaPartie = fichier => Number.isFinite(debut) && Date.parse(fichier.date) > debut
    return (Array.isArray(prepares) ? prepares : [])
        .filter(prepare => prepare?.coche && prepare.fichier && prepare.fichier.id !== 'precedent' && prepare.fichier.id !== 'infos')
        .filter(prepare => !FICHIERS_DE_PLANTAGE.includes(prepare.fichier.id) || deLaPartie(prepare.fichier))
        .map(prepare => prepare.fichier.id)
}

function entreeValide(entree) {
    return Boolean(entree) && typeof entree === 'object'
        && typeof entree.code === 'string' && rapports.CODE_VALIDE.test(entree.code)
        && typeof entree.expire === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entree.expire)
        && typeof entree.instance === 'string' && entree.instance.length <= 100
        && typeof entree.date === 'string' && DATE_ISO.test(entree.date)
        && ORIGINES_AUTO.includes(entree.origine)
}

function copieEntree(entree) {
    return { code: entree.code, expire: entree.expire, instance: entree.instance, date: entree.date, origine: entree.origine }
}

// Historique lu dans configClient : entrées valides seulement, la plus récente en premier, 10 au plus.
function lireCodes(configClient) {
    let liste = Array.isArray(configClient?.rapports_auto_codes) ? configClient.rapports_auto_codes : []
    return liste.filter(entreeValide).slice(0, MAX_CODES).map(copieEntree)
}

// Nouvelle liste à ranger dans configClient.rapports_auto_codes : l'entrée en tête, 10 au plus, sans doublon
// de code. Une entrée invalide laisse la liste telle quelle.
function ajouterCode(liste, entree) {
    let propres = (Array.isArray(liste) ? liste : []).filter(entreeValide).map(copieEntree)
    if (!entreeValide(entree)) return propres.slice(0, MAX_CODES)
    return [copieEntree(entree), ...propres.filter(autre => autre.code !== entree.code)].slice(0, MAX_CODES)
}

// Partie en cours, notée au lancement : si le launcher se ferme avant la fin du jeu, elle est retrouvée au
// démarrage suivant. `debut` est l'heure du clic sur « Jouer » (millisecondes).
function creerSession(instance, debut) {
    if (!rapports.nomInstanceValide(instance) || !Number.isFinite(debut) || debut <= 0) return null
    return { instance, debut }
}

function lireSession(configClient) {
    let session = configClient?.rapport_session
    if (!session || typeof session !== 'object' || Array.isArray(session)) return null
    return creerSession(session.instance, session.debut)
}

function memeSession(a, b) {
    return Boolean(a && b) && a.instance === b.instance && a.debut === b.debut
}

// Pause des envois automatiques. Après un 429 ou un 503 sur un envoi automatique, plus aucun envoi automatique
// ne part jusqu'à l'heure suivante (les compteurs du serveur sont tenus par heure d'horloge) : le launcher
// n'insiste pas auprès d'un serveur qui refuse. La fenêtre « Signaler un problème » n'est jamais concernée :
// elle ne lit pas cette pause, et un refus reçu par elle n'en crée pas.

// Vrai si le résultat d'envoyerAuto doit suspendre les envois automatiques.
function doitSuspendre(resultat) {
    return Boolean(resultat) && resultat.ok === false && resultat.raison === 'envoi' && STATUTS_DE_PAUSE.includes(resultat.statut)
}

// Horodatage (ms) à ranger dans configClient.rapport_auto_pause : le début de l'heure suivante.
function finDePause(maintenant = Date.now()) {
    return (Math.floor(Number(maintenant) / HEURE) + 1) * HEURE
}

// Vrai tant que la pause court. Une valeur absente, abîmée, passée, ou à plus d'une heure dans le futur
// (horloge du poste changée depuis) ne suspend rien.
function enPause(configClient, maintenant = Date.now()) {
    let fin = configClient?.rapport_auto_pause
    return typeof fin === 'number' && Number.isFinite(fin) && fin > maintenant && fin <= maintenant + HEURE
}

function pauseParDefaut() {
    return new Promise(resoudre => setTimeout(resoudre, 0))
}

// Prépare le rapport d'un envoi automatique, sans DOM et sans réseau. Ne lève jamais d'exception.
// Renvoie { ok: true, rapport, contexte } ou { ok: false, raison, categories } avec pour raison :
//   'origine'        origine inconnue ;
//   'aucun-journal'  rien à envoyer (la fiche technique seule ne part pas) ;
//   'compte-inconnu' le pseudo de la partie (« Setting user: ») n'est celui d'aucun compte de la base
//                    (compte supprimé ou retiré depuis) : son UUID est donc inconnu et resterait en clair,
//                    et personne ne relit un envoi automatique. Rien ne part ;
//   'restes'         la vérification finale a trouvé une valeur personnelle (categories : lesquelles) ;
//   'trop-gros'      rapport au-dessus de la limite même réduit ;
//   'erreur'         échec imprévu de la préparation.
// `debut` : début de la partie (millisecondes), voir fichiersAuto.
// `donnees` reprend les paramètres de rapports.preparerInstance (comptes de la base, réglages, dossiers…).
async function preparerEnvoiAuto({ origine, debut, pause = pauseParDefaut, ...donnees } = {}) {
    try {
        if (!ORIGINES_AUTO.includes(origine)) return { ok: false, raison: 'origine' }
        let prepare = await rapports.preparerInstance({ ...donnees, pause })
        if (prepare.contexte?.joueurInconnu) return { ok: false, raison: 'compte-inconnu' }
        let selection = fichiersAuto(prepare.prepares, debut)
        let retraits = [...RETRAITS_SI_TROP_GROS]
        for (;;) {
            if (!selection.length) return { ok: false, raison: 'aucun-journal' }
            await pause()
            let { rapport } = rapports.assemblerRapport({
                prepares: prepare.prepares,
                selection,
                infosDonnees: prepare.infos,
                contexte: prepare.contexte,
                description: '',
                instance: prepare.instance,
                bloc: prepare.bloc,
                versionLauncher: donnees.versionLauncher,
                origine
            })
            if (!rapport.fichiers.some(fichier => fichier.id !== 'infos')) return { ok: false, raison: 'aucun-journal' }
            // Vérification finale, comme dans la fenêtre : s'il reste une valeur connue, rien ne part.
            let categories = anonymiseur.restes(rapports.texteAVerifier(rapport), prepare.contexte)
            if (categories.length) return { ok: false, raison: 'restes', categories }
            let corps = await rapports.compresser(rapport)
            if (corps.length <= rapports.MAX_CORPS) return { ok: true, rapport, contexte: prepare.contexte }
            // Trop gros : on retire la sortie du jeu, puis le journal du launcher, jamais le journal du jeu.
            let retire = retraits.find(id => selection.includes(id))
            if (!retire) return { ok: false, raison: 'trop-gros' }
            retraits = retraits.filter(id => id !== retire)
            selection = selection.filter(id => id !== retire)
        }
    } catch {
        return { ok: false, raison: 'erreur' }
    }
}

// Prépare puis envoie. Ne lève jamais d'exception. Renvoie { ok: true, entree } (entrée d'historique) ou
// { ok: false, raison, categories, statut } ; en plus des raisons de preparerEnvoiAuto : 'pause' (envois
// automatiques suspendus, voir enPause : rien n'est préparé ni envoyé) et 'envoi' (réseau, refus du
// serveur : `type` et `statut` viennent d'envoyerRapport). Après un échec, l'appelant range finDePause()
// dans configClient.rapport_auto_pause si doitSuspendre(résultat) est vrai.
async function envoyerAuto({ url, origine, fetchImpl, autoriserHttp = false, delaiMs, maintenant = () => new Date(), ...donnees } = {}) {
    if (enPause(donnees.configClient, new Date(maintenant()).getTime())) return { ok: false, raison: 'pause' }
    let prepare = await preparerEnvoiAuto({ origine, ...donnees })
    if (!prepare.ok) return prepare
    try {
        let options = { version: donnees.versionLauncher, autoriserHttp }
        if (fetchImpl) options.fetchImpl = fetchImpl
        if (delaiMs) options.delaiMs = delaiMs
        let { code, expire } = await rapports.envoyerRapport(url, prepare.rapport, options)
        return { ok: true, entree: { code, expire, instance: prepare.rapport.instance, date: new Date(maintenant()).toISOString(), origine } }
    } catch (err) {
        return { ok: false, raison: 'envoi', type: err?.type, statut: err?.statut }
    }
}

module.exports = {
    VERSION_ACCORD,
    CHOIX,
    MAX_CODES,
    ORIGINES_AUTO,
    choixValide,
    lireChoix,
    creerAccord,
    decider,
    fichiersAuto,
    lireCodes,
    ajouterCode,
    creerSession,
    lireSession,
    memeSession,
    doitSuspendre,
    finDePause,
    enPause,
    preparerEnvoiAuto,
    envoyerAuto
}

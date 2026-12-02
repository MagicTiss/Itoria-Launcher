// Itoria : anonymisation des journaux du jeu avant un signalement de problème. Partie sans DOM, testée
// avec node --test. Chargé par require() depuis utils/rapport.js et la fenêtre de signalement.
//
// Les passes suivent un ordre fixe : règles par type de fichier, chat, jetons connus, arguments de lancement,
// jetons génériques, chemins, variables d'environnement, identifiants, réseau, puis les noms en dernier.
// `restes()` vérifie ensuite qu'aucune valeur connue ne subsiste : s'il trouve quelque chose, rien ne part.
// Les étiquettes `<…>` ne déclenchent aucune règle : anonymiser deux fois donne le même texte.
'use strict'

const CATEGORIES = ['joueur', 'jetons', 'chemins', 'machine', 'chat', 'ip', 'autres_joueurs', 'monde', 'email', 'encode']

// Noms d'utilisateur trop courants pour être remplacés hors d'un chemin (« user » est dans « userType »).
const MOTS_COURANTS = new Set(['user', 'admin', 'administrator', 'java', 'minecraft', 'home', 'root', 'test',
    'owner', 'pc', 'mac', 'default', 'public', 'guest'])
// Valeurs de compte qui ne sont pas des secrets (type de compte, propriétés vides).
const VALEURS_GENERIQUES = new Set(['xbox', 'msa', '{}', '[]', 'null', 'undefined', 'true', 'false', 'mojang',
    'azauth', 'legacy', 'local', 'offline'])
const NON_MACHINES = new Set([...MOTS_COURANTS, 'localhost', 'workgroup', 'local', 'domain'])

const ETIQUETTES = {
    joueur: '<JOUEUR>',
    jeton: '<JETON>',
    masque: '<MASQUE>',
    uuidJoueur: '<UUID_JOUEUR>',
    xuid: '<XUID>',
    instance: '<INSTANCE>',
    donnees: '<DONNEES>',
    appData: '<APPDATA>',
    dossierPerso: '<DOSSIER_PERSO>',
    utilisateur: '<UTILISATEUR>',
    machine: '<MACHINE>',
    message: '<MESSAGE_RETIRE>',
    joueursRetires: '<JOUEURS_RETIRES>',
    nom: '<NOM>',
    ip: '<IP>',
    serveur: '<SERVEUR>',
    mac: '<MAC>',
    email: '<EMAIL>',
    encode: '<DONNEES_ENCODEES>',
    webhook: '<WEBHOOK>',
    skin: '<SKIN>',
    id: '<ID>',
    organisation: '<ORGANISATION>',
    monde: '<MONDE>'
}

// Étiquettes que l'anonymisation produit (y compris les alias numérotés) : un nom qui tombe à l'intérieur
// de l'une d'elles n'est pas réécrit, ce qui rend la passe idempotente sans exclure tout `<` des bornes.
const MOTIF_ETIQUETTE = `(?:${[...new Set(Object.values(ETIQUETTES).map(etiquette => etiquette.slice(1, -1)))].join('|')}|JOUEUR_\\d+|AUTRE_JOUEUR_\\d+|UUID-\\d+)`
const REGEX_ETIQUETTE = new RegExp(`^<${MOTIF_ETIQUETTE}>$`)

// Bornes d'un nom : pas collé à une lettre, un chiffre ni un « _ ». Un code couleur `§x` juste avant ne compte
// pas (« §6Joueur »). Les chevrons ne bornent plus : `<Joueur>` est bien remplacé ; seules les étiquettes
// produites par le launcher sont protégées (voir `dansEtiquette`).
const AVANT_NOM = '(?<!(?<!§)[A-Za-z0-9_])'
const APRES_NOM = '(?![A-Za-z0-9_])'
const SEPARATEUR = '[\\\\/]{1,2}'

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)'
const IPV4 = `${OCTET}\\.${OCTET}\\.${OCTET}\\.${OCTET}`

const MARQUE_JAVA_RESUME = '[résumé Java retiré : ligne de commande et machine]'
const MARQUE_JAVA_REGISTRES = '[registres et mémoire retirés]'
const MARQUE_JAVA_FIN = '[reste du rapport Java retiré : ligne de commande, variables d\'environnement, système]'
const MARQUES_JAVA = new Set([MARQUE_JAVA_RESUME, MARQUE_JAVA_REGISTRES, MARQUE_JAVA_FIN])

function compteursVides() {
    return Object.fromEntries(CATEGORIES.map(categorie => [categorie, 0]))
}

function additionnerCompteurs(cible, source) {
    for (let categorie of CATEGORIES) cible[categorie] = (cible[categorie] || 0) + ((source && source[categorie]) || 0)
    return cible
}

// Vrai si la correspondance [debut, fin[ est à l'intérieur d'une étiquette du launcher (`<JOUEUR>`, `<UUID-3>`…).
function dansEtiquette(texte, debut, fin) {
    let gauche = texte.lastIndexOf('<', debut)
    if (gauche < 0 || debut - gauche > 24) return false
    let droite = texte.indexOf('>', fin)
    if (droite < 0 || droite - fin > 24) return false
    return REGEX_ETIQUETTE.test(texte.slice(gauche, droite + 1))
}

// Enveloppe un rappel de `replace` : une correspondance située dans une étiquette est laissée telle quelle.
function horsEtiquette(rappel) {
    return (...args) => {
        let n = typeof args[args.length - 1] === 'string' ? args.length : args.length - 1
        let trouve = args[0]
        let position = args[n - 2]
        let texte = args[n - 1]
        if (dansEtiquette(texte, position, position + trouve.length)) return trouve
        return rappel(...args)
    }
}

// Vrai si `regex` (globale) trouve au moins une correspondance hors étiquette.
function trouveHorsEtiquette(regex, texte) {
    regex.lastIndex = 0
    for (let correspondance of texte.matchAll(regex)) {
        if (!dansEtiquette(texte, correspondance.index, correspondance.index + correspondance[0].length)) return true
    }
    return false
}

// Forme « mojibake » d'une valeur non ASCII : ses octets UTF-8 relus en windows-1252 (Ã© pour é). C'est ce que
// donne un journal relu en windows-1252 par `decoder` ; la valeur connue doit être reconnue sous les deux formes.
function variantes(texte) {
    let formes = [texte]
    if (/[^\x00-\x7f]/.test(texte)) {
        try {
            let mojibake = new TextDecoder('windows-1252').decode(Buffer.from(texte, 'utf8'))
            if (mojibake !== texte) formes.push(mojibake)
        } catch { }
    }
    return formes
}

function echapper(texte) {
    return texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Une valeur de compte n'est retenue que si c'est une chaîne (ou un entier pour les identifiants numériques).
function chaine(valeur, { nombres = false } = {}) {
    if (typeof valeur === 'string') return valeur.trim()
    if (nombres && typeof valeur === 'number' && Number.isSafeInteger(valeur) && valeur >= 0) return String(valeur)
    return ''
}

function generique(valeur) {
    return VALEURS_GENERIQUES.has(valeur.toLowerCase())
}

// Jeton ou identifiant : au moins 8 caractères (et donc au moins 8 chiffres s'il est purement numérique).
function secretValide(valeur) {
    return valeur.length >= 8 && !generique(valeur) && !/^[<❄?*]/.test(valeur)
}

function motifUuid(hex) {
    let parties = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)]
    return `(?<![0-9A-Fa-f])${parties.join('-?')}(?![0-9A-Fa-f])`
}

// Chemin connu → regex tolérante : `/`, `\`, `\\` (JSON) et leur mélange, espaces en `%20`, préfixe `file:`.
function motifChemin(chemin) {
    let brut = chemin.replace(/^file:\/*/i, '')
    let commenceParSeparateur = /^[\\/]/.test(brut)
    let segments = brut.split(/[\\/]+/).filter(segment => segment !== '')
    if (!segments.some(segment => !/^[A-Za-z]:$/.test(segment))) return null
    let corps = segments.map(segment => echapper(segment).replace(/ /g, '(?: |%20)')).join(SEPARATEUR)
    return `(?:file:/{0,3})?${commenceParSeparateur ? SEPARATEUR : ''}${corps}(?![A-Za-z0-9_-])`
}

// Contexte d'anonymisation : valeurs connues normalisées, regex compilées et alias stables pour tout le rapport.
// `comptes` : tous les comptes de la base ; `idActif` : ID du compte sélectionné (sinon le premier).
function creerContexte({
    comptes = [], idActif, homedir, appData, dossierDonnees, dossierInstance,
    utilisateurs = [], machines = [], serveursAutorises = [], domainesAutorises = []
} = {}) {
    let liste = Array.isArray(comptes) ? comptes.filter(compte => compte && typeof compte === 'object' && !Array.isArray(compte)) : []
    let actif = liste.find(compte => idActif !== undefined && compte.ID === idActif) ?? liste[0]
    let ordonnes = actif ? [actif, ...liste.filter(compte => compte !== actif)] : []

    let jetons = new Map()
    let uuids = new Map()
    let xuids = new Set()
    let noms = new Map()

    let ajouterJeton = (valeur, etiquette = ETIQUETTES.jeton) => {
        let texte = chaine(valeur)
        if (secretValide(texte) && !jetons.has(texte)) jetons.set(texte, etiquette)
    }
    let ajouterUuid = valeur => {
        let texte = chaine(valeur, { nombres: true })
        if (texte === '') return
        let hex = texte.replace(/-/g, '').toLowerCase()
        if (/^[0-9a-f]{32}$/.test(hex)) uuids.set(hex, ETIQUETTES.uuidJoueur)
        else ajouterJeton(texte, ETIQUETTES.uuidJoueur)
    }

    let numero = 1
    for (let compte of ordonnes) {
        let alias = compte === actif ? ETIQUETTES.joueur : `<JOUEUR_${++numero}>`
        for (let cle of ['access_token', 'refresh_token', 'client_token', 'clientId']) ajouterJeton(compte[cle])
        ajouterUuid(compte.uuid)
        let infos = compte.user_info && typeof compte.user_info === 'object' ? compte.user_info : null
        if (infos) ajouterUuid(infos.id)
        let xbox = compte.xboxAccount && typeof compte.xboxAccount === 'object' ? compte.xboxAccount : null
        if (xbox) {
            let xuid = chaine(xbox.xuid, { nombres: true })
            if (/^\d{8,}$/.test(xuid)) xuids.add(xuid)
            else ajouterJeton(xuid, ETIQUETTES.xuid)
        }
        for (let nom of [chaine(compte.name), xbox ? chaine(xbox.gamertag) : '']) {
            if (nom.length >= 3 && !generique(nom) && !nom.startsWith('<') && !noms.has(nom.toLowerCase())) noms.set(nom.toLowerCase(), alias)
        }
    }

    // Chemins : du plus long au plus court, pour que <INSTANCE> passe avant <DONNEES>.
    let chemins = []
    for (let [valeur, etiquette] of [[dossierInstance, ETIQUETTES.instance], [dossierDonnees, ETIQUETTES.donnees],
        [appData, ETIQUETTES.appData], [homedir, ETIQUETTES.dossierPerso]]) {
        let original = chaine(valeur)
        if (original.length < 4) continue
        for (let texte of variantes(original)) {
            let motif = motifChemin(texte)
            if (motif && !chemins.some(chemin => chemin.texte.toLowerCase() === texte.toLowerCase())) chemins.push({ texte, etiquette, motif })
        }
    }
    chemins.sort((a, b) => b.texte.length - a.texte.length)
    for (let chemin of chemins) chemin.regex = new RegExp(chemin.motif, 'gi')

    // Utilisateur système : partout s'il est distinctif, sinon seulement dans un chemin.
    let vusUtilisateurs = new Set()
    let regexUtilisateurs = []
    let formesUtilisateurs = (Array.isArray(utilisateurs) ? utilisateurs : []).flatMap(valeur => variantes(chaine(valeur)))
    for (let texte of formesUtilisateurs) {
        if (texte.length < 2 || texte.startsWith('<') || vusUtilisateurs.has(texte.toLowerCase())) continue
        vusUtilisateurs.add(texte.toLowerCase())
        let corps = echapper(texte).replace(/ /g, '(?: |%20)')
        if (texte.length >= 4 && !MOTS_COURANTS.has(texte.toLowerCase())) {
            regexUtilisateurs.push({ longueur: texte.length, global: true, regex: new RegExp(`${AVANT_NOM}${corps}${APRES_NOM}`, 'gi') })
        } else {
            regexUtilisateurs.push({ longueur: texte.length, global: false, regex: new RegExp(`((?:Users|home|Documents and Settings)${SEPARATEUR})${corps}(?![A-Za-z0-9_-])`, 'gi') })
        }
    }
    regexUtilisateurs.sort((a, b) => b.longueur - a.longueur)

    // Machine : nom complet, forme courte avant le premier point, COMPUTERNAME, USERDOMAIN.
    let valeursMachines = new Set()
    for (let valeur of (Array.isArray(machines) ? machines : [])) {
        let texte = chaine(valeur)
        if (texte === '') continue
        for (let forme of [texte, texte.split('.')[0]].flatMap(variantes)) {
            if (forme.length >= 4 && !NON_MACHINES.has(forme.toLowerCase()) && !forme.startsWith('<')) valeursMachines.add(forme)
        }
    }
    let listeMachines = [...valeursMachines].sort((a, b) => b.length - a.length)

    let listeJetons = [...jetons.keys()].sort((a, b) => b.length - a.length)
    let alternativesJetons = []
    for (let jeton of listeJetons) {
        alternativesJetons.push({ forme: jeton, etiquette: jetons.get(jeton) })
        let encode = encodeURIComponent(jeton)
        if (encode !== jeton) alternativesJetons.push({ forme: encode, etiquette: jetons.get(jeton) })
    }
    alternativesJetons.sort((a, b) => b.forme.length - a.forme.length)
    let etiquettesJetons = new Map(alternativesJetons.map(({ forme, etiquette }) => [forme.toLowerCase(), etiquette]))

    // Tous les pseudos des comptes, même ceux trop courts ou trop courants pour être remplacés partout :
    // sert à reconnaître si le joueur d'un journal (« Setting user: ») est un compte de la base.
    let nomsConnus = new Set()
    for (let compte of ordonnes) {
        let xbox = compte.xboxAccount && typeof compte.xboxAccount === 'object' ? compte.xboxAccount : null
        for (let nom of [chaine(compte.name), xbox ? chaine(xbox.gamertag) : '']) if (nom) nomsConnus.add(nom.toLowerCase())
    }

    return {
        noms,
        nomsConnus,
        // Passe à true quand un journal nomme un joueur local qui n'est aucun compte de la base (compte
        // supprimé depuis) : son pseudo est alors retiré partout, mais son UUID, inconnu, ne peut pas l'être.
        joueurInconnu: false,
        jetons: listeJetons,
        uuids: [...uuids.keys()],
        xuids: [...xuids],
        chemins,
        utilisateurs: regexUtilisateurs,
        machines: listeMachines,
        serveursAutorises: new Set((Array.isArray(serveursAutorises) ? serveursAutorises : []).map(valeur => chaine(valeur).toLowerCase()).filter(Boolean)),
        domainesAutorises: (Array.isArray(domainesAutorises) ? domainesAutorises : []).map(valeur => chaine(valeur).toLowerCase()).filter(Boolean),
        regexJetons: alternativesJetons.length ? new RegExp(alternativesJetons.map(({ forme }) => echapper(forme)).join('|'), 'gi') : null,
        etiquettesJetons,
        regexUuids: uuids.size ? new RegExp([...uuids.keys()].map(motifUuid).join('|'), 'gi') : null,
        regexXuids: xuids.size ? new RegExp(`(?<!\\d)(?:${[...xuids].map(echapper).join('|')})(?!\\d)`, 'g') : null,
        regexNoms: regexDesNoms(noms),
        regexMachines: listeMachines.length ? new RegExp(`${AVANT_NOM}(?:${listeMachines.map(echapper).join('|')})${APRES_NOM}`, 'gi') : null,
        // Alias stables dans tout le rapport : même UUID étranger → même <UUID-n>, même joueur → même alias.
        aliasUuids: new Map(),
        autresJoueurs: new Map()
    }
}

function regexDesNoms(noms) {
    let liste = [...noms.keys()].sort((a, b) => b.length - a.length)
    return liste.length ? new RegExp(`${AVANT_NOM}(?:${liste.map(echapper).join('|')})${APRES_NOM}`, 'gi') : null
}

function contexteOuVide(contexte) {
    return contexte && typeof contexte === 'object' && contexte.aliasUuids ? contexte : creerContexte()
}

function compter(compteurs, categorie) {
    if (compteurs) compteurs[categorie] = (compteurs[categorie] || 0) + 1
}

// ---------------------------------------------------------------------------------------------------------
// 1. Règles par type de fichier

// hs_err : on garde l'en-tête (`#`) et la pile du thread fautif. La section PROCESS contient la ligne de
// commande avec le jeton en clair et les variables d'environnement, SUMMARY la ligne de commande aussi :
// toute section autre que THREAD est retirée, ainsi que les registres et la mémoire (chaînes du tas).
function regleJava(texte) {
    let sortie = []
    let section = null
    let resumeRetire = false
    let registresRetires = false
    let retire = false
    for (let ligne of texte.split('\n')) {
        let titre = /^-{5,}\s+(.+?)\s+-{5,}\s*$/.exec(ligne)
        if (titre) {
            let nom = titre[1].replace(/\s+/g, '').toUpperCase()
            if (nom === 'THREAD' && section !== 'APRES') {
                section = 'THREAD'
                sortie.push(ligne)
            } else if (section === 'THREAD' || section === 'REGISTRES' || section === 'APRES') {
                section = 'APRES'
                retire = true
            } else {
                section = 'AUTRE'
                if (!resumeRetire) sortie.push(MARQUE_JAVA_RESUME)
                resumeRetire = true
            }
            continue
        }
        if (section === null) {
            if (ligne.startsWith('#') || ligne.trim() === '' || MARQUES_JAVA.has(ligne)) sortie.push(ligne)
            else if (!resumeRetire) { sortie.push(MARQUE_JAVA_RESUME); resumeRetire = true }
        } else if (section === 'THREAD') {
            if (/^(siginfo:|Registers:|Register to memory mapping:|Top of Stack|Instructions:|Stack slot to memory mapping:)/.test(ligne)) {
                section = 'REGISTRES'
                if (!registresRetires) sortie.push(MARQUE_JAVA_REGISTRES)
                registresRetires = true
            } else sortie.push(ligne)
        } else if (section === 'REGISTRES') {
            // les registres vont jusqu'à la section suivante
        } else if (section === 'AUTRE') {
            if (MARQUES_JAVA.has(ligne)) sortie.push(ligne)
        } else retire = true
    }
    if (section === 'REGISTRES') retire = true
    if (retire && sortie[sortie.length - 1] !== MARQUE_JAVA_FIN) sortie.push(MARQUE_JAVA_FIN)
    return sortie.join('\n')
}

// Rapport de plantage : la liste des joueurs et le nom de l'entité sont retirés, le reste est gardé.
function reglePlantage(texte, compteurs) {
    return texte
        .replace(/^(\s*All players:)(?! <JOUEURS_RETIRES>$).*$/gm, (_, debut) => { compter(compteurs, 'autres_joueurs'); return `${debut} ${ETIQUETTES.joueursRetires}` })
        .replace(/^(\s*Player Count:[^;\n]*;)(?! <JOUEURS_RETIRES>$).*$/gm, (_, debut) => { compter(compteurs, 'autres_joueurs'); return `${debut} ${ETIQUETTES.joueursRetires}` })
        .replace(/^(\s*Entity Name:)(?! <NOM>$).*$/gm, (_, debut) => { compter(compteurs, 'autres_joueurs'); return `${debut} ${ETIQUETTES.nom}` })
}

function reglesParType(texte, type, compteurs) {
    if (type === 'java') return regleJava(texte)
    if (type === 'plantage') return reglePlantage(texte, compteurs)
    return texte
}

// Ligne du serveur intégré (solo, LAN) : vanilla `[Server thread/INFO]:`, Forge et NeoForge
// `[Server thread/INFO] [minecraft/MinecraftServer]:`, Fabric `[Server thread/INFO] (Minecraft)`.
const PREFIXE_SERVEUR = '\\[Server thread/INFO\\](?: \\[[^\\]\\n]*\\])?(?::| \\([^)\\n]*\\))'
// Le serveur intégré journalise le chat SANS `[CHAT]` : `<Nom> message`, `[Not Secure] <Nom> message`,
// `[Nom] message` (/say) et `* Nom action` (/me). Le nom reste (il est remplacé plus loin), le message part.
const REGEX_CHAT_SERVEUR = new RegExp(`^(.*?${PREFIXE_SERVEUR} (?:\\[Not Secure\\] )?(?:<(?!${MOTIF_ETIQUETTE}>)[A-Za-z0-9_]{1,16}>|\\[(?!${MOTIF_ETIQUETTE}\\])[A-Za-z0-9_]{1,16}\\]|\\* (?!<)[A-Za-z0-9_]{1,16}))(?! <MESSAGE_RETIRE>$) .*$`, 'gm')

// 2. Chat : le message est retiré, l'horodatage et le thread restent.
function retirerChat(texte, compteurs) {
    return texte
        .replace(/\[CHAT\](?! <MESSAGE_RETIRE>$).*$/gm, () => { compter(compteurs, 'chat'); return `[CHAT] ${ETIQUETTES.message}` })
        .replace(REGEX_CHAT_SERVEUR, (_, debut) => { compter(compteurs, 'chat'); return `${debut} ${ETIQUETTES.message}` })
}

// 2 bis. Noms de mondes (solo, LAN) : souvent le prénom ou le pseudo du joueur.
function masquerMondes(texte, compteurs) {
    let monde = debut => { compter(compteurs, 'monde'); return `${debut}${ETIQUETTES.monde}` }
    return texte
        .replace(/^(\s*Level name:)(?! <MONDE>$).*$/gm, (_, debut) => monde(`${debut} `))
        .replace(/(Preparing level ")(?!<MONDE>")[^"\n]+(?=")/g, (_, debut) => monde(debut))
        .replace(/(ServerLevel\[)(?!<MONDE>\])[^\]\n]+(?=\])/g, (_, debut) => monde(debut))
        .replace(/((?:^|[\\/\s"'])saves[\\/]{1,2})(?!<)[^\\/\n"'\]]+/gm, (_, debut) => monde(debut))
}

// 3. Jetons connus, en valeur exacte (et en forme URL-encodée).
function remplacerJetonsConnus(texte, contexte, compteurs) {
    let ctx = contexteOuVide(contexte)
    if (!ctx.regexJetons) return texte
    return texte.replace(ctx.regexJetons, trouve => { compter(compteurs, 'jetons'); return ctx.etiquettesJetons.get(trouve.toLowerCase()) ?? ETIQUETTES.jeton })
}

// 4. Arguments de lancement, quel que soit le loader. On ne suppose jamais que le jeton est déjà masqué :
// NeoForge peut l'écrire en clair, et `--xuid` vaut le jeton d'accès quand le compte n'a pas de xboxAccount.
// Séparateurs reconnus : espace, virgule, « = », et la forme JSON `"--accessToken","valeur"` ou `"--accessToken": "valeur"`.
const REGEX_ARGUMENTS = /(--(?:accessToken|session|uuid|username|xuid|clientId|userProperties|profileProperties|password))((?:["']?\s*[ ,=:]\s*["']?)+)([^\s,\]"']+)/gi
function masquerArguments(texte, compteurs) {
    return texte.replace(REGEX_ARGUMENTS, (tout, option, separateur, valeur) => {
        if (valeur.startsWith('<')) return tout
        // ❄ (Forge) ou ???????? (minecraft-java-core) : déjà masqué, remplacé sans être compté.
        if (!/^[❄?*]+$/.test(valeur)) compter(compteurs, option.toLowerCase() === '--username' ? 'joueur' : 'jetons')
        return `${option}${separateur}${ETIQUETTES.masque}`
    })
}

// 5. Jetons génériques.
function masquerJetonsGeneriques(texte, compteurs) {
    let jeton = categorie => { compter(compteurs, categorie); return ETIQUETTES.jeton }
    return texte
        .replace(/https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\S+/gi, () => { compter(compteurs, 'jetons'); return ETIQUETTES.webhook })
        .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, () => jeton('jetons'))
        .replace(/Bearer\s+(?!<)\S{16,}/gi, () => { compter(compteurs, 'jetons'); return `Bearer ${ETIQUETTES.jeton}` })
        .replace(/("?(?:access_?token|refresh_?token|client_?token|token|password|secret)"?\s*[:=]\s*"?)(?!<)[^\s",&]{8,}/gi, (_, debut) => { compter(compteurs, 'jetons'); return `${debut}${ETIQUETTES.jeton}` })
        .replace(/([?&](?:access_token|token|key|apikey|secret|sig|signature|session|auth|password|code)=)(?!<)[^&\s]+/gi, (_, debut) => { compter(compteurs, 'jetons'); return `${debut}${ETIQUETTES.masque}` })
}

// 6. Chemins connus, puis chemins personnels génériques.
function remplacerChemins(texte, contexte, compteurs) {
    let ctx = contexteOuVide(contexte)
    let resultat = texte
    for (let chemin of ctx.chemins) {
        resultat = resultat.replace(chemin.regex, () => { compter(compteurs, 'chemins'); return chemin.etiquette })
    }
    let utilisateur = debut => { compter(compteurs, 'chemins'); return `${debut}${ETIQUETTES.utilisateur}` }
    return resultat
        .replace(/(\/Users\/)(?!<)[^/\s"'\],:]+/g, (_, debut) => utilisateur(debut))
        .replace(/(\/home\/)(?!<)[^/\s"'\],:]+/g, (_, debut) => utilisateur(debut))
        .replace(/\b([A-Za-z]:)(\\\\|\\|\/)(Users|Documents and Settings)\2(?!<)[^\\/\s"',\]]+/gi, (_, lecteur, sep, dossier) => utilisateur(`${lecteur}${sep}${dossier}${sep}`))
        .replace(/OneDrive - (?!<)[^\\/\n]+/g, () => { compter(compteurs, 'chemins'); return `OneDrive - ${ETIQUETTES.organisation}` })
}

// 7. Lignes de variables d'environnement (filet, pour un journal qui les recopierait).
function masquerVariables(texte, compteurs) {
    return texte.replace(/^(\s*)(USERNAME|USER|LOGNAME|HOME|USERPROFILE|COMPUTERNAME|HOSTNAME|USERDOMAIN|ONEDRIVE)\s*=(?!<MASQUE>$).*$/gm, (_, espaces, nom) => {
        compter(compteurs, /^(COMPUTERNAME|HOSTNAME|USERDOMAIN)$/.test(nom) ? 'machine' : 'chemins')
        return `${espaces}${nom}=${ETIQUETTES.masque}`
    })
}

// Alias d'un joueur : le compte (et ses autres comptes) garde son alias, un autre joueur reçoit <AUTRE_JOUEUR_n>.
function aliasJoueur(nom, ctx, compteurs) {
    if (!nom || nom.startsWith('<') || nom.toLowerCase() === 'null' || nom.length < 3) return nom
    let cle = nom.toLowerCase()
    if (ctx.noms.has(cle)) { compter(compteurs, 'joueur'); return ctx.noms.get(cle) }
    if (!ctx.autresJoueurs.has(cle)) ctx.autresJoueurs.set(cle, `<AUTRE_JOUEUR_${ctx.autresJoueurs.size + 1}>`)
    compter(compteurs, 'autres_joueurs')
    return ctx.autresJoueurs.get(cle)
}

// `GameProfile{…}`, `GameProfile[…]` et le format d'authlib en 1.20.1 : `GameProfile@3c0e2c5f[id=…,name=…]`.
const REGEX_GAMEPROFILE = /GameProfile(?:@[0-9a-fA-F]+)?\s*[{[]([^}\]\n]*)/g
const REGEX_ENTITE_JOUEUR = /((?:LocalPlayer|ServerPlayer|RemotePlayer|AbstractClientPlayer|Player)\[')([^'/\n]+)('\/)/g

// Lignes vanilla du serveur intégré (solo, LAN) qui nomment un joueur. Les pseudos Minecraft : 3 à 16 caractères.
const NOM_MC = '([A-Za-z0-9_]{3,16})'
const REGEX_JOUEURS_SERVEUR = [
    new RegExp(`(?<=[\\s:\\]])${NOM_MC}\\[[^\\]\\n]*\\] logged in with entity id`, 'g'),
    new RegExp(`(?<=\\]: |\\) |\\[CHAT\\] )${NOM_MC} (?:joined|left) the game`, 'g'),
    new RegExp(`(?<=\\]: |\\) )${NOM_MC} lost connection`, 'g'),
    new RegExp(`${PREFIXE_SERVEUR} (?:\\[Not Secure\\] )?<${NOM_MC}> `, 'g')
]

// Repère le joueur local inconnu de la base (voir decouvrirJoueurLocal) et les noms d'autres joueurs
// (GameProfile, entités joueur, lignes du serveur intégré) pour les remplacer partout dans le rapport,
// même dans un fichier lu avant celui qui les révèle.
// « Setting user: X » nomme le joueur local. Si X n'est le pseudo d'aucun compte de la base (compte supprimé
// depuis la partie), il est ajouté aux noms à remplacer partout par <JOUEUR> et à ceux que restes() vérifie,
// et le contexte le signale (joueurInconnu) : l'envoi automatique s'arrête, car l'UUID de ce compte, lui,
// ne peut pas être retrouvé.
function decouvrirJoueurLocal(texte, ctx) {
    let ajoute = false
    for (let [, nom] of texte.matchAll(/Setting user: (?!<)([^\s,;'"\]]+)/g)) {
        let cle = nom.toLowerCase()
        if (ctx.noms.has(cle) || ctx.nomsConnus?.has(cle)) continue
        ctx.joueurInconnu = true
        if (nom.length >= 3 && nom.length <= 32 && !generique(nom)) {
            ctx.noms.set(cle, ETIQUETTES.joueur)
            ajoute = true
        }
    }
    if (ajoute) ctx.regexNoms = regexDesNoms(ctx.noms)
}

function decouvrirJoueurs(texte, contexte) {
    let ctx = contexteOuVide(contexte)
    if (typeof texte !== 'string') return ctx
    decouvrirJoueurLocal(texte, ctx)
    for (let [, interieur] of texte.matchAll(REGEX_GAMEPROFILE)) {
        let nom = /name=([^,}\]\s]+)/.exec(interieur)
        if (nom) aliasJoueur(nom[1], ctx, null)
    }
    for (let [, , nom] of texte.matchAll(REGEX_ENTITE_JOUEUR)) aliasJoueur(nom, ctx, null)
    for (let regex of REGEX_JOUEURS_SERVEUR) {
        for (let [, nom] of texte.matchAll(regex)) aliasJoueur(nom, ctx, null)
    }
    return ctx
}

// 8. Identifiants.
function remplacerIdentifiants(texte, contexte, compteurs) {
    let ctx = contexteOuVide(contexte)
    let resultat = texte
    if (ctx.regexUuids) resultat = resultat.replace(ctx.regexUuids, () => { compter(compteurs, 'jetons'); return ETIQUETTES.uuidJoueur })
    if (ctx.regexXuids) resultat = resultat.replace(ctx.regexXuids, () => { compter(compteurs, 'jetons'); return ETIQUETTES.xuid })
    resultat = resultat
        .replace(REGEX_GAMEPROFILE, (tout, interieur) => tout.replace(interieur, interieur.replace(/(name=)([^,}\]\s]+)/, (_, cle, nom) => `${cle}${aliasJoueur(nom, ctx, compteurs)}`)))
        .replace(REGEX_ENTITE_JOUEUR, (_, debut, nom, fin) => `${debut}${aliasJoueur(nom, ctx, compteurs)}${fin}`)
        .replace(/(?<![0-9A-Fa-f])[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}(?![0-9A-Fa-f])/g, uuid => {
            let cle = uuid.toLowerCase()
            if (!ctx.aliasUuids.has(cle)) ctx.aliasUuids.set(cle, `<UUID-${ctx.aliasUuids.size + 1}>`)
            compter(compteurs, 'jetons')
            return ctx.aliasUuids.get(cle)
        })
        .replace(/(textures\.minecraft\.net\/texture\/)[0-9a-f]+/gi, (_, debut) => { compter(compteurs, 'autres_joueurs'); return `${debut}${ETIQUETTES.skin}` })
        .replace(/(?<![\d.])\d{17,20}(?![\d.])/g, () => { compter(compteurs, 'jetons'); return ETIQUETTES.id })
    return resultat
}

function hoteAutorise(hote, ctx) {
    let valeur = String(hote).toLowerCase()
    if (valeur === '127.0.0.1' || valeur === '0.0.0.0' || valeur === 'localhost') return true
    if (ctx.serveursAutorises.has(valeur)) return true
    return ctx.domainesAutorises.some(domaine => valeur === domaine || valeur.endsWith(`.${domaine}`))
}

// 9. Réseau et divers. Une IPv4 nue n'est jamais remplacée : les versions de mods y ressemblent
// (11.1.5.0, 10.1.35.0, 6.0.2.5, mesuré sur de vrais journaux). Seul le contexte réseau compte.
function masquerReseau(texte, contexte, compteurs) {
    let ctx = contexteOuVide(contexte)
    let ip = (valeur, garder) => {
        if (hoteAutorise(valeur, ctx)) return garder
        compter(compteurs, 'ip')
        return ETIQUETTES.ip
    }
    return texte
        // Partie locale ancrée et bornée (pas de retour arrière quadratique sur une longue ligne sans espace),
        // domaine qui commence par une lettre (`module@4.1.82.Final/` des piles ModLauncher n'est pas un e-mail).
        .replace(/(?<![\w.+-])[\w.+-]{1,64}@[A-Za-z][\w-]*(?:\.[\w-]+)*\.[A-Za-z]{2,}(?![\w-]|\/)/g, () => { compter(compteurs, 'email'); return ETIQUETTES.email })
        .replace(/(Connecting to )(?!<)([^\s,]+)(, ?\d{1,5})/g, (tout, debut, hote, port) => {
            if (hoteAutorise(hote, ctx)) return tout
            compter(compteurs, 'ip')
            return `${debut}${new RegExp(`^${IPV4}$`).test(hote) ? ETIQUETTES.ip : ETIQUETTES.serveur}${port}`
        })
        .replace(new RegExp(`(?<![\\d.])${IPV4}(?=:\\d{1,5}(?!\\d))`, 'g'), valeur => ip(valeur, valeur))
        .replace(new RegExp(`(?<=/)${IPV4}(?![\\d.])(?=[\\s,\\])'"]|$)`, 'gm'), valeur => ip(valeur, valeur))
        .replace(/\[(?=[0-9A-Fa-f:]*::|(?:[0-9A-Fa-f]{0,4}:){3})[0-9A-Fa-f:]{2,39}(?:%\w+)?\]/g, tout => {
            if (/^\[(?:::1|::|0:0:0:0:0:0:0:[01])\]$/.test(tout)) return tout
            compter(compteurs, 'ip')
            return `[${ETIQUETTES.ip}]`
        })
        .replace(/(?<![0-9A-Fa-f:-])(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f:-])/g, () => { compter(compteurs, 'machine'); return ETIQUETTES.mac })
        .replace(/(?<![\w+/=])[A-Za-z0-9+/]{200,}={0,2}(?![\w+/=])/g, () => { compter(compteurs, 'encode'); return ETIQUETTES.encode })
}

// 10. Noms, en dernier.
function remplacerNoms(texte, contexte, compteurs) {
    let ctx = contexteOuVide(contexte)
    let resultat = texte.replace(/(Setting user: )(?!<)([^\s,;'"\]]+)/g, (_, debut, nom) => {
        let cle = nom.toLowerCase()
        compter(compteurs, ctx.noms.has(cle) || !ctx.autresJoueurs.has(cle) ? 'joueur' : 'autres_joueurs')
        return `${debut}${ctx.noms.get(cle) ?? ETIQUETTES.joueur}`
    })
    if (ctx.regexNoms) resultat = resultat.replace(ctx.regexNoms, horsEtiquette(nom => { compter(compteurs, 'joueur'); return ctx.noms.get(nom.toLowerCase()) ?? ETIQUETTES.joueur }))
    let autres = [...ctx.autresJoueurs.keys()].filter(nom => !ctx.noms.has(nom)).sort((a, b) => b.length - a.length)
    if (autres.length) {
        let regex = new RegExp(`${AVANT_NOM}(?:${autres.map(echapper).join('|')})${APRES_NOM}`, 'gi')
        resultat = resultat.replace(regex, horsEtiquette(nom => { compter(compteurs, 'autres_joueurs'); return ctx.autresJoueurs.get(nom.toLowerCase()) }))
    }
    for (let utilisateur of ctx.utilisateurs) {
        resultat = resultat.replace(utilisateur.regex, horsEtiquette((_, debut) => {
            compter(compteurs, 'chemins')
            return utilisateur.global ? ETIQUETTES.utilisateur : `${debut}${ETIQUETTES.utilisateur}`
        }))
    }
    if (ctx.regexMachines) resultat = resultat.replace(ctx.regexMachines, horsEtiquette(() => { compter(compteurs, 'machine'); return ETIQUETTES.machine }))
    return resultat
}

// Passe complète. `type` : latest | precedent | plantage | java | console | synchro | infos | description.
function anonymiser(texte, contexte, { type } = {}) {
    let compteurs = compteursVides()
    if (typeof texte !== 'string' || texte === '') return { texte: '', compteurs }
    let ctx = contexteOuVide(contexte)
    decouvrirJoueurs(texte, ctx)
    let resultat = reglesParType(texte, type, compteurs)
    resultat = retirerChat(resultat, compteurs)
    resultat = masquerMondes(resultat, compteurs)
    resultat = remplacerJetonsConnus(resultat, ctx, compteurs)
    resultat = masquerArguments(resultat, compteurs)
    resultat = masquerJetonsGeneriques(resultat, compteurs)
    resultat = remplacerChemins(resultat, ctx, compteurs)
    resultat = masquerVariables(resultat, compteurs)
    resultat = remplacerIdentifiants(resultat, ctx, compteurs)
    resultat = masquerReseau(resultat, ctx, compteurs)
    resultat = remplacerNoms(resultat, ctx, compteurs)
    return { texte: resultat, compteurs }
}

// 11. Vérification finale (fail-closed). Renvoie les catégories encore présentes, jamais les valeurs.
function restes(texte, contexte) {
    if (typeof texte !== 'string' || texte === '') return []
    let ctx = contexteOuVide(contexte)
    let trouvees = new Set()
    let minuscule = texte.toLowerCase()
    // Le texte vérifié est souvent du JSON : un saut de ligne y devient « \n » et le « n » collé à un nom
    // empêcherait sa borne gauche de correspondre. Les chaînes décodées sont donc vérifiées aussi.
    let morceaux = [texte]
    if (/^\s*[[{"]/.test(texte)) {
        try {
            let ajouter = valeur => {
                if (typeof valeur === 'string') morceaux.push(valeur)
                else if (valeur && typeof valeur === 'object') Object.values(valeur).forEach(ajouter)
            }
            ajouter(JSON.parse(texte))
        } catch { }
    }
    let tester = (regex, categorie) => {
        if (morceaux.some(morceau => trouveHorsEtiquette(regex, morceau))) trouvees.add(categorie)
        regex.lastIndex = 0
    }

    for (let jeton of ctx.jetons) {
        let formes = [jeton, encodeURIComponent(jeton), JSON.stringify(jeton).slice(1, -1)]
        if (jeton.length > 24) {
            let debut = Math.floor((jeton.length - 24) / 2)
            formes.push(jeton.slice(debut, debut + 24))
        }
        if (formes.some(forme => minuscule.includes(forme.toLowerCase()))) trouvees.add('jeton')
    }
    if (ctx.regexUuids) tester(ctx.regexUuids, 'uuid')
    if (ctx.regexXuids) tester(ctx.regexXuids, 'xuid')
    if (ctx.regexNoms) tester(ctx.regexNoms, 'pseudo')
    for (let chemin of ctx.chemins) tester(chemin.regex, 'chemin')
    for (let utilisateur of ctx.utilisateurs) tester(utilisateur.regex, 'utilisateur')
    if (ctx.regexMachines) tester(ctx.regexMachines, 'machine')
    if (/eyJ[\w-]{20,}\./.test(texte)) trouvees.add('jwt')
    if (/\/Users\/(?!<)/.test(texte) || /\\Users\\+(?![\\<])/.test(texte)) trouvees.add('chemin-perso')
    if (/--accessToken[ ,=]+(?![ ,=<❄])/i.test(texte)) trouvees.add('argument-jeton')
    return [...trouvees]
}

module.exports = {
    CATEGORIES,
    ETIQUETTES,
    MOTS_COURANTS,
    compteursVides,
    additionnerCompteurs,
    creerContexte,
    anonymiser,
    restes,
    decouvrirJoueurs,
    dansEtiquette,
    // étapes, exportées pour les tests
    regleJava,
    reglePlantage,
    reglesParType,
    retirerChat,
    masquerMondes,
    remplacerJetonsConnus,
    masquerArguments,
    masquerJetonsGeneriques,
    remplacerChemins,
    masquerVariables,
    remplacerIdentifiants,
    masquerReseau,
    remplacerNoms,
    motifChemin
}

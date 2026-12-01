// Itoria : fenêtre « Signaler un problème » de l'accueil.
// Le joueur voit exactement ce qui part (aperçu du rapport gelé), coche une case de consentement à chaque
// envoi, puis reçoit un code court à donner sur Discord. Rien n'est envoyé sans clic sur « Envoyer ».
// Tout texte variable passe par textContent ou .value : jamais d'innerHTML ici.
// Les écouteurs sont posés une seule fois, dans le constructeur. On affiche et masque avec l'attribut
// `hidden`, jamais avec la classe `active` (changePanel() s'en sert pour la navigation).
import { isSafeExternalURL } from './html.js'

const anonymiseur = require('./assets/js/utils/anonymiser.js')
const rapports = require('./assets/js/utils/rapport.js')
const os = require('os')
const { ipcRenderer, shell } = require('electron')

const DISCORD = 'https://discord.gg/pngTpWrAC9'
const DOMAINES_AUTORISES = ['magictiss.com']

const TITRES = {
    preparation: 'Signaler un problème',
    verifier: 'Signaler un problème',
    envoi: 'Signaler un problème',
    succes: 'Rapport envoyé, merci !',
    echec: 'Envoi impossible'
}

const LIBELLES_COMPTEURS = {
    joueur: 'pseudo',
    jetons: 'identifiants et jetons',
    chemins: 'chemins de dossiers',
    machine: 'nom de l\'ordinateur',
    chat: 'messages du chat',
    ip: 'adresses IP',
    autres_joueurs: 'autres joueurs',
    monde: 'noms de mondes',
    email: 'adresses e-mail',
    encode: 'données encodées'
}

const NOMS_COURTS = {
    latest: 'Journal de la dernière partie',
    precedent: 'Journal de la partie précédente',
    plantage: 'Rapport de plantage',
    java: 'Plantage de Java',
    console: 'Sortie du jeu',
    synchro: 'Journal du launcher'
}

const MESSAGES_ECHEC = {
    reseau: 'Le serveur n\'a pas répondu. Vérifiez votre connexion Internet. Le rapport n\'a peut-être pas été reçu : réessayez dans quelques minutes.',
    'trop-gros': 'Le rapport est trop gros. Décochez un fichier puis réessayez.',
    'trop-souvent': 'Trop de rapports envoyés depuis votre connexion. Réessayez dans une heure.',
    indisponible: 'Le serveur de rapports est indisponible pour le moment. Prévenez l\'équipe sur Discord.'
}
const MESSAGE_SECURITE = 'Le launcher n\'a pas pu retirer toutes vos informations personnelles. Par sécurité, rien n\'a été envoyé. '
    + 'Prévenez l\'équipe sur Discord, sans envoyer le journal.'

function creer(balise, classe, texte) {
    let element = document.createElement(balise)
    if (classe) element.className = classe
    if (texte !== undefined) element.textContent = texte
    return element
}

// « 2026-12-31 » → « 31/12/2026 ».
function dateFrancaise(iso) {
    let [annee, mois, jour] = String(iso).split('-')
    return `${jour}/${mois}/${annee}`
}

export default class FenetreRapport {
    constructor({ db, pkg, dossierDonnees, instanceActive, instances, consoleTampon }) {
        this.db = db
        this.pkg = pkg
        this.dossierDonnees = dossierDonnees
        this.instanceActive = instanceActive
        this.instances = instances
        this.consoleTampon = consoleTampon

        this.ouverte = false
        this.etape = null
        this.generation = 0
        this.versionRapport = 0
        this.envoiEnCours = false
        this.dernierCode = null
        this.prepares = []
        this.selection = new Set()
        this.rapport = null

        let racine = document.querySelector('.rapport-fond')
        this.fond = racine
        this.carte = racine.querySelector('.rapport-carte')
        this.titre = racine.querySelector('#rapport-titre')
        this.etapes = [...racine.querySelectorAll('.rapport-etape')]
        this.choixInstance = racine.querySelector('.rapport-instance')
        this.description = racine.querySelector('.rapport-description')
        this.liste = racine.querySelector('.rapport-fichiers')
        this.vide = racine.querySelector('.rapport-vide')
        this.bilan = racine.querySelector('.rapport-bilan')
        this.retiresTexte = racine.querySelector('.rapport-retires')
        this.tropGros = racine.querySelector('.rapport-trop-gros')
        this.accord = racine.querySelector('.rapport-accord')
        this.boutonEnvoyer = racine.querySelector('.rapport-envoyer')
        this.dernier = racine.querySelector('.rapport-dernier-code')
        this.dernierValeur = racine.querySelector('.rapport-dernier-code-valeur')
        this.code = racine.querySelector('.rapport-code')
        this.consigne = racine.querySelector('.rapport-consigne')
        this.boutonCopier = racine.querySelector('.rapport-copier')
        this.erreur = racine.querySelector('.rapport-erreur')
        this.boutonReessayer = racine.querySelector('.rapport-reessayer')

        for (let bouton of racine.querySelectorAll('.rapport-annuler, .rapport-fermer')) bouton.addEventListener('click', () => this.fermer())
        this.choixInstance.addEventListener('change', () => this.preparer(this.choixInstance.value))
        this.description.addEventListener('input', () => {
            this.retirerAccord()
            this.pret = false
            this.majEnvoyer()
            clearTimeout(this.minuterieDescription)
            this.minuterieDescription = setTimeout(() => this.reconstruire(), 300)
        })
        this.liste.addEventListener('change', e => {
            let caseFichier = e.target.closest('.rapport-fichier-case')
            if (!caseFichier || caseFichier.disabled) return
            if (caseFichier.checked) this.selection.add(caseFichier.dataset.id)
            else this.selection.delete(caseFichier.dataset.id)
            this.retirerAccord()
            this.reconstruire()
        })
        // `toggle` ne remonte pas : écouté en phase de capture sur la liste.
        this.liste.addEventListener('toggle', e => {
            let details = e.target
            if (details.tagName === 'DETAILS' && details.open) this.remplirApercu(details)
        }, true)
        this.accord.addEventListener('change', () => this.majEnvoyer())
        this.boutonEnvoyer.addEventListener('click', () => this.envoyer())
        this.boutonReessayer.addEventListener('click', () => {
            this.afficherEtape('verifier')
            this.retirerAccord()
        })
        this.boutonCopier.addEventListener('click', () => this.copier())
        racine.querySelector('.rapport-discord').addEventListener('click', () => {
            if (isSafeExternalURL(DISCORD)) shell.openExternal(DISCORD)
        })
        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape' || !this.ouverte) return
            e.preventDefault()
            this.fermer()
        })
    }

    afficherEtape(nom) {
        this.etape = nom
        for (let section of this.etapes) section.hidden = section.dataset.etape !== nom
        this.titre.textContent = TITRES[nom] || TITRES.verifier
    }

    async ouvrir(instance) {
        if (this.ouverte) return
        this.ouverte = true
        this.focusAvant = document.activeElement
        this.description.value = ''
        this.fond.hidden = false
        this.afficherEtape('preparation')
        this.carte.focus()
        try {
            this.dossier = await this.dossierDonnees()
            let liste = this.listeServeur()
            let locales = await rapports.listerInstancesLocales(this.dossier, { ordre: liste.map(bloc => bloc?.name).filter(Boolean) })
            if (!this.ouverte) return
            this.choixInstance.replaceChildren()
            for (let nom of locales) {
                let option = creer('option')
                option.value = nom
                option.textContent = nom
                this.choixInstance.appendChild(option)
            }
            let active = this.instanceActive()
            let choix = locales.includes(instance) ? instance : locales.includes(active) ? active : locales[0]
            if (choix) this.choixInstance.value = choix
            await this.preparer(choix ?? null)
        } catch (err) {
            console.error('[rapport] ouverture', err)
            await this.preparer(null)
        }
    }

    fermer() {
        if (!this.ouverte || this.etape === 'envoi') return
        this.ouverte = false
        this.generation++
        this.versionRapport++
        clearTimeout(this.minuterieDescription)
        this.fond.hidden = true
        this.etape = null
        this.liste.replaceChildren()
        this.prepares = []
        this.rapport = null
        this.infosPrepare = null
        this.contexte = null
        this.focusAvant?.focus?.()
    }

    listeServeur() {
        let liste = this.instances()
        return Array.isArray(liste) ? liste : []
    }

    retirerAccord() {
        this.accord.checked = false
        this.majEnvoyer()
    }

    majEnvoyer() {
        let journaux = this.rapport ? this.rapport.fichiers.filter(fichier => fichier.id !== 'infos').length : 0
        this.boutonEnvoyer.disabled = !(this.pret && this.rapport && this.accord.checked && !this.corpsTropGros && journaux > 0 && !this.envoiEnCours)
    }

    // Valeurs à retirer : tous les comptes de la base, le système et les dossiers. Elles ne servent qu'à ça.
    async creerContexte(dossierInstance) {
        let comptes = await this.db.readAllData('accounts').catch(() => [])
        let configClient = await this.db.readData('configClient').catch(() => null)
        let appData = await ipcRenderer.invoke('appData').catch(() => null)
        let utilisateurs = [process.env.USER, process.env.USERNAME, process.env.LOGNAME]
        try {
            utilisateurs.push(os.userInfo().username)
        } catch { }
        let machines = [process.env.COMPUTERNAME, process.env.USERDOMAIN, process.env.HOSTNAME]
        try {
            machines.push(os.hostname())
        } catch { }
        let serveurs = []
        try {
            serveurs.push(new URL(this.pkg.url).hostname)
        } catch { }
        for (let bloc of this.listeServeur()) if (bloc?.status?.ip) serveurs.push(bloc.status.ip)
        return anonymiseur.creerContexte({
            comptes, idActif: configClient?.account_selected, homedir: os.homedir(), appData,
            dossierDonnees: this.dossier, dossierInstance, utilisateurs, machines,
            serveursAutorises: serveurs, domainesAutorises: DOMAINES_AUTORISES
        })
    }

    // Lit, anonymise et affiche les fichiers de l'instance. Une lecture périmée (instance changée) est ignorée.
    async preparer(instance) {
        let generation = ++this.generation
        this.versionRapport++
        this.pret = false
        this.rapport = null
        this.retirerAccord()
        this.afficherEtape('preparation')
        // L'étape « Préparation » s'affiche avant le travail, qui peut figer l'écran un court instant.
        await new Promise(resoudre => setTimeout(resoudre, 0))
        let resultat = { instance, prepares: [], ignores: [], infos: null, bloc: null, contexte: anonymiseur.creerContexte() }
        try {
            let tampon = this.consoleTampon()
            let inv = instance ? await rapports.inventaire({ dossierDonnees: this.dossier, instance, consoleTampon: tampon }) : { fichiers: [], ignores: [], dossierInstance: null }
            let collecte = await rapports.collecter({ inventaire: inv, consoleTampon: tampon })
            let contexte = await this.creerContexte(inv.dossierInstance)
            if (generation !== this.generation) return
            let bloc = this.listeServeur().find(element => element?.name === instance) || null
            let configClient = await this.db.readData('configClient').catch(() => null)
            let compte = configClient ? await this.db.readData('accounts', configClient.account_selected).catch(() => null) : null
            let infos = instance ? await rapports.collecterInfos({ dossierDonnees: this.dossier, instance, bloc, configClient, compte, versionLauncher: this.pkg.version }) : null
            resultat = { instance, prepares: rapports.preparerFichiers(collecte, contexte), ignores: collecte.ignores, infos, bloc, contexte }
        } catch (err) {
            console.error('[rapport] préparation', err)
        }
        if (generation !== this.generation || !this.ouverte) return
        this.instance = resultat.instance
        this.prepares = resultat.prepares
        this.ignores = resultat.ignores
        this.infosDonnees = resultat.infos
        this.bloc = resultat.bloc
        this.contexte = resultat.contexte
        this.selection = new Set(this.prepares.filter(prepare => prepare.coche).map(prepare => prepare.fichier.id))
        this.afficherFichiers()
        this.dernier.hidden = !this.dernierCode
        this.dernierValeur.textContent = this.dernierCode || ''
        this.afficherEtape('verifier')
        await this.reconstruire()
    }

    ligneFichier({ id, libelle, taille, cochee, desactivee, aide, coupe }) {
        let ligne = creer('li', 'rapport-fichier')
        ligne.dataset.id = id
        let tete = creer('label', 'rapport-fichier-tete')
        let caseFichier = creer('input', 'rapport-fichier-case')
        caseFichier.type = 'checkbox'
        caseFichier.dataset.id = id
        caseFichier.checked = cochee
        caseFichier.disabled = Boolean(desactivee)
        tete.append(caseFichier, creer('span', 'rapport-fichier-nom', libelle))
        let details = creer('span', 'rapport-fichier-taille', taille)
        if (coupe) details.textContent += ` · ${coupe}`
        let retire = creer('span', 'rapport-fichier-retire')
        tete.append(details, retire)
        ligne.appendChild(tete)
        if (aide) ligne.appendChild(creer('div', 'rapport-aide', aide))
        let apercu = creer('details', 'rapport-details')
        apercu.dataset.id = id
        let zone = creer('textarea', 'rapport-apercu')
        zone.readOnly = true
        zone.spellcheck = false
        apercu.append(creer('summary', null, 'Voir le contenu'), zone)
        ligne.appendChild(apercu)
        return ligne
    }

    afficherFichiers() {
        this.liste.replaceChildren()
        for (let { fichier } of this.prepares) {
            let coupe = ''
            if (fichier.coupe) {
                let garde = fichier.id === 'synchro' ? 'fin gardée' : (fichier.id === 'plantage' || fichier.id === 'java') ? 'début gardé' : 'début et fin gardés'
                coupe = `réduit : ${garde} (fichier d'origine : ${rapports.formaterTaille(fichier.tailleOrigine)})`
            }
            this.liste.appendChild(this.ligneFichier({
                id: fichier.id,
                libelle: fichier.libelle,
                taille: rapports.formaterTaille(new TextEncoder().encode(fichier.contenu).length),
                cochee: this.selection.has(fichier.id),
                aide: fichier.id === 'precedent' ? 'Utile si vous avez relancé le jeu après le problème.' : null,
                coupe
            }))
        }
        if (this.infosDonnees) {
            this.liste.appendChild(this.ligneFichier({ id: 'infos', libelle: rapports.libelleFichier('infos'), taille: '', cochee: true, desactivee: true }))
        }
        for (let { id, raison } of this.ignores || []) {
            if (!NOMS_COURTS[id]) continue
            this.liste.appendChild(creer('li', 'rapport-fichier rapport-fichier-ignore', `${NOMS_COURTS[id]} : non lu (${raison}).`))
        }
        this.vide.hidden = this.prepares.length > 0
    }

    contenuApercu(id) {
        if (id === 'infos') return this.infosPrepare?.fichier.contenu ?? ''
        // Fichier coché : lu dans le rapport gelé qui partira ; sinon dans le même objet préparé.
        let envoye = this.rapport?.fichiers.find(fichier => fichier.id === id)
        if (envoye) return envoye.contenu
        return this.prepares.find(prepare => prepare.fichier.id === id)?.fichier.contenu ?? ''
    }

    remplirApercu(details) {
        let zone = details.querySelector('.rapport-apercu')
        if (zone) zone.value = this.contenuApercu(details.dataset.id)
    }

    // Reconstruit et gèle le rapport à chaque changement ; l'envoi sérialisera exactement cet objet.
    async reconstruire() {
        let version = ++this.versionRapport
        this.pret = false
        this.majEnvoyer()
        try {
            let contexte = this.contexte || anonymiseur.creerContexte()
            let texteDescription = this.description.value.slice(0, 1000)
            let description = anonymiseur.anonymiser(texteDescription, contexte, { type: 'description' })
            let infos = this.infosDonnees ? rapports.preparerInfos(rapports.ficheTechnique(this.infosDonnees, { description: texteDescription }), contexte) : null
            let choisis = this.prepares.filter(prepare => this.selection.has(prepare.fichier.id))
            let { gardes, retires } = rapports.plafonner(choisis.map(prepare => prepare.fichier))
            let remplacements = anonymiseur.compteursVides()
            for (let prepare of choisis) if (gardes.includes(prepare.fichier)) anonymiseur.additionnerCompteurs(remplacements, prepare.compteurs)
            // La description figure dans la fiche : ses remplacements y sont déjà comptés.
            if (infos) anonymiseur.additionnerCompteurs(remplacements, infos.compteurs)
            let rapport = rapports.construireRapport({
                launcher: this.pkg.version,
                instance: this.instance || '',
                minecraft: this.bloc?.loader?.minecraft_version || 'inconnu',
                loader: { type: this.bloc?.loader?.loader_type || 'inconnu', version: this.bloc?.loader?.loader_version || 'inconnu' },
                description: description.texte,
                fichiers: infos ? [...gardes, infos.fichier] : gardes,
                remplacements
            })
            let corps = await rapports.compresser(rapport)
            if (version !== this.versionRapport || !this.ouverte) return
            this.rapport = rapport
            this.infosPrepare = infos
            this.corpsTropGros = corps.length > rapports.MAX_CORPS
            this.afficherBilan(rapport, corps.length, retires)
            this.pret = true
        } catch (err) {
            console.error('[rapport] construction', err)
            if (version !== this.versionRapport) return
            this.rapport = null
        }
        this.majEnvoyer()
    }

    afficherBilan(rapport, tailleCorps, retires) {
        let nombre = rapport.fichiers.length
        let journaux = rapport.fichiers.filter(fichier => fichier.id !== 'infos').length
        if (!this.prepares.length) this.bilan.textContent = ''
        else if (journaux === 0) this.bilan.textContent = 'Aucun journal coché : cochez au moins un fichier.'
        else this.bilan.textContent = `${nombre} fichier${nombre > 1 ? 's' : ''} · ${rapports.formaterTaille(tailleCorps)} compressés`
        let morceaux = anonymiseur.CATEGORIES.filter(categorie => rapport.remplacements[categorie] > 0)
            .map(categorie => `${LIBELLES_COMPTEURS[categorie]} ×${rapport.remplacements[categorie]}`)
        this.retiresTexte.textContent = `Retiré avant l'envoi : ${morceaux.length ? morceaux.join(', ') : 'rien à retirer'}.`
        this.tropGros.hidden = !this.corpsTropGros
        for (let ligne of this.liste.querySelectorAll('.rapport-fichier[data-id]')) {
            let marque = ligne.querySelector('.rapport-fichier-retire')
            if (marque) marque.textContent = retires.includes(ligne.dataset.id) ? ' · retiré : rapport trop gros' : ''
        }
        let infos = this.liste.querySelector('.rapport-details[data-id="infos"]')
        if (infos?.open) this.remplirApercu(infos)
        let tailleInfos = this.liste.querySelector('.rapport-fichier[data-id="infos"] .rapport-fichier-taille')
        if (tailleInfos && this.infosPrepare) tailleInfos.textContent = rapports.formaterTaille(new TextEncoder().encode(this.infosPrepare.fichier.contenu).length)
    }

    afficherEchec(erreur, securite = false) {
        let texte
        if (securite) texte = MESSAGE_SECURITE
        else texte = MESSAGES_ECHEC[erreur?.type] || `Réponse inattendue du serveur (erreur ${erreur?.statut || 'inconnue'}). Prévenez l'équipe sur Discord.`
        this.erreur.textContent = texte
        this.boutonReessayer.hidden = securite
        this.afficherEtape('echec')
    }

    async envoyer() {
        if (this.envoiEnCours || !this.pret || !this.rapport || !this.accord.checked) return
        let rapport = this.rapport
        // Vérification finale : s'il reste une valeur connue, rien ne part. Seules les catégories vont en console.
        let manques = anonymiseur.restes(rapports.texteAVerifier(rapport), this.contexte)
        if (manques.length) {
            console.warn(`[rapport] envoi bloqué, informations restantes : ${manques.join(', ')}`)
            this.afficherEchec(null, true)
            return
        }
        this.envoiEnCours = true
        this.majEnvoyer()
        this.afficherEtape('envoi')
        try {
            let { code, expire } = await rapports.envoyerRapport(rapports.urlRapport(this.pkg), rapport, { version: this.pkg.version })
            this.dernierCode = code
            this.code.textContent = code
            this.consigne.textContent = `Donnez ce code sur le Discord d'Itoria avec une phrase qui explique le problème. Le rapport sera supprimé le ${dateFrancaise(expire)}.`
            this.boutonCopier.textContent = 'Copier le code'
            this.afficherEtape('succes')
        } catch (err) {
            console.error('[rapport] envoi', err?.type, err?.statut)
            this.afficherEchec(err)
        } finally {
            this.envoiEnCours = false
            this.majEnvoyer()
        }
    }

    async copier() {
        let code = this.dernierCode
        if (!code) return
        let copie = false
        try {
            require('electron').clipboard.writeText(code)
            copie = true
        } catch { }
        if (!copie) {
            try {
                await navigator.clipboard.writeText(code)
                copie = true
            } catch { }
        }
        if (!copie) return
        this.boutonCopier.textContent = 'Code copié !'
        clearTimeout(this.minuterieCopie)
        this.minuterieCopie = setTimeout(() => { this.boutonCopier.textContent = 'Copier le code' }, 2000)
    }
}

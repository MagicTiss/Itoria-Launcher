/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */
import { config, database, logger, changePanel, appdata, setStatus, pkg, popup, accountSelect, addAccount } from '../utils.js'
import { escapeHTML, sanitizeHTML, openExternalLink } from '../utils/html.js'
import FenetreRapport, { lireDonneesRapport, copierTexte } from '../utils/fenetre-rapport.js'
import FenetreAccord from '../utils/fenetre-accord.js'
const { ajouterAuTampon, plantageDepuis, urlRapport } = require('./assets/js/utils/rapport.js')
const rapportAuto = require('./assets/js/utils/rapport-auto.js')

const { Launch, Microsoft } = require('minecraft-java-core')
const { jetonAExpire, compteAOublier } = require('./assets/js/utils/connexion.js')
const { preparerLancement, erreurLibFatale } = require('./assets/js/synchro/synchro.js')
const { choisirInstance, instanceAutorisee } = require('./assets/js/utils/instances.js')
const { javaIntelSurMac } = require('./assets/js/utils/java.js')
const { shell, ipcRenderer } = require('electron')

class Home {
    static id = "home";
    async init(config) {
        this.config = config;
        this.db = new database();
        this.news()
        this.socialLick()
        let instancesPretes = this.instancesSelect()
        this.playerInfos()
        this.radioPlayer()
        document.querySelector('.settings-btn').addEventListener('click', e => changePanel('settings'))
        this.brancherRapport()
        // Partie dont la fin n'a pas été vue (launcher fermé pendant le jeu) : traitée une fois la liste des
        // instances connue, pour que le rapport porte la version du jeu.
        instancesPretes.catch(err => console.error(err)).then(() => this.rattraperSession())
    }

    // « Signaler un problème » : la fenêtre lit les journaux en local, elle marche hors ligne et pendant une partie.
    // Une erreur ici ne doit jamais empêcher l'accueil de fonctionner.
    brancherRapport() {
        try {
            this.consoleTampon = null
            this.versionInvitation = 0
            this.fileEnvois = Promise.resolve()
            this.fenetreRapport = new FenetreRapport({
                db: this.db,
                pkg,
                dossierDonnees: () => this.dossierDonnees(),
                instanceActive: () => this.selectedInstance,
                instances: () => this.instancesList,
                consoleTampon: () => this.consoleTampon,
                surFermeture: () => this.tenterQuestion()
            })
            document.querySelector('.rapport-btn').addEventListener('click', () => this.fenetreRapport.ouvrir())
            document.querySelector('.rapport-invitation-ouvrir').addEventListener('click', () => {
                this.masquerInvitation()
                this.fenetreRapport.ouvrir(this.instanceInvitation)
            })
            document.querySelector('.rapport-invitation-fermer').addEventListener('click', () => this.masquerInvitation())
            document.querySelector('.rapport-invitation-copier').addEventListener('click', () => this.copierCodeInvitation())
        } catch (err) {
            console.error('[rapport] fenêtre indisponible', err)
        }
        // Envoi automatique : question d'accord, posée seulement quand l'accueil est affiché.
        try {
            this.fenetreAccord = new FenetreAccord()
            let panneau = document.querySelector('.panel.home')
            if (panneau) new MutationObserver(() => this.tenterQuestion()).observe(panneau, { attributes: true, attributeFilter: ['class'] })
        } catch (err) {
            console.error('[rapport-auto] question indisponible', err)
        }
    }

    masquerInvitation() {
        this.versionInvitation++
        let invitation = document.querySelector('.rapport-invitation')
        if (invitation) invitation.hidden = true
    }

    // Bandeau après un plantage. États : 'manuel' (bouton « Signaler le problème »), 'envoi' (envoi automatique
    // en cours, aucun bouton), 'envoye' (code du rapport envoyé seul, bouton pour le copier).
    // Renvoie un numéro : si le bandeau a changé ou a été masqué depuis, ce numéro n'est plus le bon.
    afficherInvitation(etat, instance, code = '') {
        let version = ++this.versionInvitation
        let invitation = document.querySelector('.rapport-invitation')
        if (!invitation) return version
        this.instanceInvitation = instance
        this.codeInvitation = etat === 'envoye' ? code : ''
        let textes = {
            manuel: 'Le jeu s\'est fermé sur un plantage.',
            envoi: 'Le jeu s\'est fermé sur un plantage. Envoi automatique du rapport…',
            envoye: 'Le jeu s\'est fermé sur un plantage. Rapport envoyé automatiquement :'
        }
        let texte = invitation.querySelector('.rapport-invitation-texte')
        texte.textContent = textes[etat] || textes.manuel
        texte.title = etat === 'envoye' ? 'Donnez ce code sur le Discord d\'Itoria avec une phrase qui explique le problème.' : ''
        let valeur = invitation.querySelector('.rapport-invitation-code')
        valeur.textContent = this.codeInvitation
        valeur.hidden = etat !== 'envoye'
        invitation.querySelector('.rapport-invitation-ouvrir').hidden = etat !== 'manuel'
        let copier = invitation.querySelector('.rapport-invitation-copier')
        copier.hidden = etat !== 'envoye'
        copier.textContent = 'Copier le code'
        clearTimeout(this.minuterieCopieInvitation)
        invitation.hidden = false
        return version
    }

    async copierCodeInvitation() {
        if (!this.codeInvitation || !(await copierTexte(this.codeInvitation))) return
        let copier = document.querySelector('.rapport-invitation-copier')
        if (!copier) return
        copier.textContent = 'Copié ! Donnez-le sur Discord'
        clearTimeout(this.minuterieCopieInvitation)
        this.minuterieCopieInvitation = setTimeout(() => { copier.textContent = 'Copier le code' }, 4000)
    }

    // Note la partie qui démarre : si le launcher est fermé avant la fin du jeu (réglage « Fermer le jeu si
    // le launcher est fermé », ou launcher quitté), elle sera retrouvée au démarrage suivant.
    async noterSession(instance, debut) {
        try {
            let session = rapportAuto.creerSession(instance, debut)
            if (session) await this.db.modifierData('configClient', configClient => { configClient.rapport_session = session })
        } catch (err) {
            console.error('[rapport-auto] session non notée', err)
        }
    }

    // Retire la partie notée, si c'est bien celle-là. Fait avant tout envoi : une partie n'est jamais traitée deux fois.
    async oublierSession(session) {
        try {
            await this.db.modifierData('configClient', configClient => {
                // Une note illisible est retirée aussi : elle ne servirait jamais.
                let notee = rapportAuto.lireSession(configClient)
                if (!notee || rapportAuto.memeSession(notee, session)) delete configClient.rapport_session
            })
        } catch (err) {
            console.error('[rapport-auto] session non retirée', err)
        }
    }

    // Démarrage du launcher : une partie notée et jamais traitée. Elle est retirée d'abord, puis traitée une
    // seule fois si le joueur a choisi un envoi automatique. Sans réponse du joueur, rien ne part et la
    // question n'est pas posée ici (elle viendra après la prochaine partie).
    async rattraperSession() {
        try {
            let configClient = await this.db.readData('configClient')
            if (!configClient || configClient.rapport_session === undefined) return
            let session = rapportAuto.lireSession(configClient)
            await this.oublierSession(session)
            if (!session || this.lancementEnCours) return
            let choix = rapportAuto.lireChoix(configClient)
            if (!choix || choix === 'jamais') return
            let plantage = Boolean(await plantageDepuis(await this.dossierDonnees(), session.instance, session.debut))
            let origine = rapportAuto.decider({ plantage, choix })
            if (origine) this.lancerEnvoiAuto({ instance: session.instance, debut: session.debut, origine, plantage, consoleTampon: null })
        } catch (err) {
            console.error('[rapport-auto] rattrapage', err)
        }
    }

    // Après la partie : un rapport de plantage ou un hs_err plus récent que le lancement fait apparaître le
    // bandeau. La lib ne transmet pas le code de sortie de Java ('close' reçoit « Minecraft closed »).
    // Puis l'accord du joueur décide : envoi automatique, bandeau avec le bouton manuel, ou question unique.
    // Rien ici ne bloque l'accueil ni ne laisse échapper d'exception.
    async apresPartie(instance, debut, consoleTampon, demarre = true) {
        try {
            await this.oublierSession(rapportAuto.creerSession(instance, debut))
            let plantage = false
            try {
                plantage = Boolean(debut) && Boolean(await plantageDepuis(await this.dossierDonnees(), instance, debut))
            } catch (err) {
                console.error('[rapport] contrôle du plantage', err)
            }
            // Un nouveau lancement a commencé pendant le contrôle : son bandeau masqué ne doit pas revenir.
            let relance = this.debutLancement !== debut
            // Java n'a jamais démarré (lancement interrompu) : pas de partie, donc ni envoi ni question.
            if (!demarre) {
                if (plantage && !relance) this.afficherInvitation('manuel', instance)
                return
            }
            let choix = rapportAuto.lireChoix(await this.db.readData('configClient').catch(() => null))
            let origine = rapportAuto.decider({ plantage, choix })
            if (origine) return this.lancerEnvoiAuto({ instance, debut, origine, plantage, consoleTampon, discret: relance })
            if (plantage && !relance) this.afficherInvitation('manuel', instance)
            if (!choix && !relance) {
                this.questionEnAttente = { instance, debut, plantage, consoleTampon }
                this.tenterQuestion()
            }
        } catch (err) {
            console.error('[rapport-auto] après la partie', err)
        }
    }

    // Pose la question en attente si rien ne s'y oppose : accueil affiché, fenêtre de signalement fermée,
    // aucun lancement en cours. Sinon elle attend (retour sur l'accueil, fermeture de la fenêtre de
    // signalement) ; un nouveau lancement l'annule, elle reviendra après cette partie-là.
    async tenterQuestion() {
        try {
            let attente = this.questionEnAttente
            if (!attente || !this.fenetreAccord || this.fenetreAccord.ouverte || this.questionEnPreparation) return
            if (this.fenetreRapport?.ouverte) return
            if (!document.querySelector('.panel.home')?.classList.contains('active')) return
            if (this.lancementEnCours) {
                this.questionEnAttente = null
                return
            }
            this.questionEnPreparation = true
            let dejaRepondu
            try {
                dejaRepondu = rapportAuto.lireChoix(await this.db.readData('configClient'))
            } finally {
                this.questionEnPreparation = false
            }
            // Le joueur a répondu entre-temps dans Paramètres > Launcher : plus rien à demander.
            if (dejaRepondu || this.questionEnAttente !== attente || this.fenetreRapport?.ouverte || this.fenetreAccord.ouverte) {
                if (dejaRepondu) this.questionEnAttente = null
                return
            }
            this.questionEnAttente = null
            let choix = await this.fenetreAccord.demander()
            if (!choix) return
            let accord = rapportAuto.creerAccord(choix)
            await this.db.modifierData('configClient', configClient => { configClient.rapport_auto = accord })
            document.dispatchEvent(new CustomEvent('itoria-rapport-auto'))
            // La partie qui vient de se fermer est concernée par ce choix : son envoi part aussitôt.
            let origine = rapportAuto.decider({ plantage: attente.plantage, choix })
            if (origine && !this.lancementEnCours) this.lancerEnvoiAuto({ ...attente, origine })
        } catch (err) {
            console.error('[rapport-auto] question', err)
        }
    }

    // Met un envoi automatique dans la file (un seul à la fois) et rend la main tout de suite.
    // Après un plantage, le bandeau suit l'envoi ; `discret` le laisse masqué (nouveau lancement déjà en cours).
    // `debut` (heure du clic sur « Jouer ») sert à ne joindre que les rapports de plantage de cette partie.
    lancerEnvoiAuto({ instance, debut, origine, plantage, consoleTampon = null, discret = false }) {
        let version = plantage && !discret ? this.afficherInvitation('envoi', instance) : null
        this.fileEnvois = (this.fileEnvois || Promise.resolve())
            .then(() => this.envoiAuto({ instance, debut, origine, consoleTampon, version }))
            .catch(err => console.error('[rapport-auto] envoi', err?.message))
    }

    // Prépare, vérifie et envoie en arrière-plan. Ne lève jamais d'exception. Si la vérification finale trouve
    // encore une valeur personnelle, rien ne part : seules les catégories vont en console.
    async envoiAuto({ instance, debut, origine, consoleTampon, version }) {
        let resultat
        try {
            // L'accueil se rétablit d'abord ; l'anonymisation rend ensuite la main entre deux fichiers.
            await new Promise(resoudre => setTimeout(resoudre, 500))
            // Accord relu au dernier moment : le joueur a pu passer à « Jamais » pendant l'attente dans la file.
            let donnees = await lireDonneesRapport(this.db)
            let choix = rapportAuto.lireChoix(donnees.configClient)
            if (rapportAuto.decider({ plantage: origine === 'auto-plantage', choix }) !== origine) {
                resultat = { ok: false, raison: 'accord' }
            } else {
                // envoyerAuto ne prépare ni n'envoie rien pendant une pause (donnees.configClient.rapport_auto_pause).
                resultat = await rapportAuto.envoyerAuto({
                    ...donnees,
                    url: urlRapport(pkg),
                    origine,
                    debut,
                    dossierDonnees: await this.dossierDonnees(),
                    instance,
                    consoleTampon,
                    instances: this.instancesList,
                    urlLauncher: pkg.url,
                    versionLauncher: pkg.version
                })
            }
        } catch (err) {
            console.error('[rapport-auto] préparation', err?.message)
            resultat = { ok: false, raison: 'erreur' }
        }
        try {
            if (resultat.ok) {
                await this.db.modifierData('configClient', configClient => {
                    configClient.rapports_auto_codes = rapportAuto.ajouterCode(rapportAuto.lireCodes(configClient), resultat.entree)
                })
                document.dispatchEvent(new CustomEvent('itoria-rapport-auto'))
            } else if (resultat.raison === 'compte-inconnu') {
                console.warn('[rapport-auto] envoi bloqué : le compte de cette partie n\'est plus enregistré dans le launcher')
            } else if (resultat.raison === 'restes') {
                console.warn(`[rapport-auto] envoi bloqué, informations restantes : ${(resultat.categories || []).join(', ')}`)
            } else if (resultat.raison === 'pause') {
                console.warn('[rapport-auto] rapport non envoyé : envois automatiques suspendus jusqu\'à l\'heure suivante (refus du serveur)')
            } else if (resultat.raison !== 'aucun-journal' && resultat.raison !== 'accord') {
                console.warn(`[rapport-auto] rapport non envoyé : ${resultat.raison} ${resultat.type || ''} ${resultat.statut || ''}`)
            }
            // Refus du serveur (429, 503) : les envois automatiques s'arrêtent jusqu'à l'heure suivante.
            // La fenêtre « Signaler un problème » n'est pas concernée.
            if (rapportAuto.doitSuspendre(resultat)) {
                await this.db.modifierData('configClient', configClient => {
                    configClient.rapport_auto_pause = rapportAuto.finDePause()
                })
            }
        } catch (err) {
            console.error('[rapport-auto] historique', err?.message)
        }
        // Bandeau du plantage : le code si le rapport est parti, sinon le bouton manuel. Pas touché s'il a été
        // masqué ou remplacé depuis (croix, nouveau lancement).
        if (version !== null && version === this.versionInvitation) {
            if (resultat.ok) this.afficherInvitation('envoye', instance, resultat.entree.code)
            else this.afficherInvitation('manuel', instance)
        }
    }

    // Dossier des données du launcher (instances, runtime, itoria-sync).
    async dossierDonnees() {
        return `${await appdata()}/${process.platform == 'darwin' ? this.config.dataDirectory : `.${this.config.dataDirectory}`}`
    }

    radioPlayer() {
        const streamURL = 'https://moriohradio.magictiss.com/listen/morioh_radio/moriohradio.mp3'
        const nowPlayingURL = 'https://moriohradio.magictiss.com/api/nowplaying/morioh_radio'

        let playBTN = document.querySelector('.radio-play')
        let artIMG = document.querySelector('.radio-art')
        let titleTXT = document.querySelector('.radio-title')
        let artistTXT = document.querySelector('.radio-artist')
        let volumeSlider = document.querySelector('.radio-volume')

        this.radioAudio = new Audio()
        this.radioAudio.volume = volumeSlider.value / 100

        playBTN.addEventListener('click', () => {
            if (this.radioAudio.paused) {
                // recharger le flux pour reprendre au direct
                this.radioAudio.src = streamURL
                this.radioAudio.play().catch(() => { })
                playBTN.textContent = '❚❚'
                playBTN.classList.add('radio-playing')
            } else {
                this.radioAudio.pause()
                this.radioAudio.removeAttribute('src')
                playBTN.textContent = '▶'
                playBTN.classList.remove('radio-playing')
            }
        })

        volumeSlider.addEventListener('input', () => this.radioAudio.volume = volumeSlider.value / 100)

        let updateNowPlaying = async () => {
            try {
                let res = await fetch(nowPlayingURL).then(res => res.json())
                let song = res?.now_playing?.song
                if (!song) return
                titleTXT.textContent = song.title || 'Titre inconnu'
                artistTXT.textContent = song.artist || 'Morioh Radio'
                if (song.art) artIMG.src = song.art
            } catch {
                artistTXT.textContent = 'Radio indisponible'
            }
        }
        updateNowPlaying()
        setInterval(updateNowPlaying, 15000)
    }

    getInstanceIcon(instanceName) {
        let icons = {
            'Itoria': 'assets/images/icon/itoria-instance.png',
            'Survie Cobblemon': 'assets/images/icon/cobblemon.png'
        }
        return icons[instanceName] || 'assets/images/icon/unknown.png'
    }

    updateInstanceBranding(instanceName) {
        let logo = document.querySelector('.home-logo')
        let title = document.querySelector('.home-title')
        if (logo) logo.src = instanceName ? this.getInstanceIcon(instanceName) : 'assets/images/icon/icon.png'
        if (title) title.textContent = instanceName || 'Itoria'
    }

    centerInstanceCarousel(animate = true) {
        let track = document.querySelector('.instances-List')
        let viewport = document.querySelector('.instances-tab')
        let items = [...track.querySelectorAll('.instance-elements')]
        let idx = items.findIndex(item => item.classList.contains('active-instance'))
        if (idx < 0) idx = 0
        // largeur d'un emplacement : 84px + 12px de marge
        let offset = viewport.clientWidth / 2 - (idx * 124 + 55)
        track.style.transition = animate ? 'transform .4s cubic-bezier(.2, .8, .3, 1)' : 'none'
        track.style.transform = `translateX(${offset}px)`
    }

    async playerInfos() {
        let configClient = await this.db.readData('configClient')
        let account = await this.db.readData('accounts', configClient?.account_selected)
        if (!account) return
        // Même affichage qu'après une connexion ou un changement de compte (utils.js, accountSelect).
        await accountSelect(account)
    }

    // Une news : titre et auteur en texte brut, contenu nettoyé (mise en forme seulement).
    newsBlock({ title, content, author, date }) {
        let blockNews = document.createElement('div');
        blockNews.classList.add('news-block');
        blockNews.innerHTML = `
            <div class="news-header">
                <img class="server-status-icon" src="assets/images/icon/icon.png">
                <div class="header-text">
                    <div class="title">${escapeHTML(title)}</div>
                </div>
                <div class="date">
                    <div class="day">${date.day}</div>
                    <div class="month">${date.month}</div>
                    <div class="year">${date.year}</div>
                </div>
            </div>
            <div class="news-content">
                <div class="bbWrapper">
                    <p>${content}</p>
                    ${author ? `<p class="news-author">Auteur - <span>${escapeHTML(author)}</span></p>` : ''}
                </div>
            </div>`
        return blockNews
    }

    async news() {
        let newsElement = document.querySelector('.news-list');
        newsElement.addEventListener('click', openExternalLink);
        let news = await config.getNews(this.config).then(res => res).catch(err => false);
        if (news && news.length) {
            for (let News of news) {
                newsElement.appendChild(this.newsBlock({
                    title: News.title,
                    content: sanitizeHTML(String(News.content ?? '').replace(/\n/g, '<br>')),
                    author: News.author,
                    date: this.getdate(News.publish_date)
                }));
            }
        } else if (news) {
            newsElement.appendChild(this.newsBlock({
                title: "Aucune news n'est disponible pour le moment.",
                content: 'Vous pourrez suivre ici toutes les news relatives au serveur.',
                date: this.getdate(new Date())
            }));
        } else {
            newsElement.appendChild(this.newsBlock({
                title: 'Erreur',
                content: 'Impossible de contacter le serveur des news.<br>Merci de vérifier votre configuration.',
                date: this.getdate(new Date())
            }));
        }
    }

    socialLick() {
        document.querySelectorAll('.social-block').forEach(e => {
            e.addEventListener('click', () => {
                const url = e.dataset.url;
                if ('https:' !== new URL(url).protocol) return;
                shell.openExternal(url)
            })
        })
    }

    // Le bouton Jouer n'a qu'un écouteur, même si instancesSelect est relancée après un échec.
    brancherJouer() {
        if (this.jouerBranche) return
        this.jouerBranche = true
        document.querySelector('.play-instance').addEventListener('click', () => this.startGame())
    }

    // Remplit le carrousel pour un compte : les instances en whitelist où il ne figure pas sont cachées.
    construireCarrousel(instancesList, compte, instanceSelect) {
        let instancesListPopup = document.querySelector('.instances-List')
        instancesListPopup.innerHTML = ''
        for (let instance of instancesList) {
            if (!instanceAutorisee(instance, compte)) continue
            let active = instance.name == instanceSelect ? ' active-instance' : ''
            instancesListPopup.innerHTML += `
                <div data-name="${escapeHTML(instance.name)}" title="${escapeHTML(instance.name)}" class="instance-elements${active}">
                    <img class="instance-icon" src="${this.getInstanceIcon(instance.name)}">
                </div>`
        }
        this.centerInstanceCarousel(false)
    }

    // listeConnue : liste déjà chargée par l'appelant (startGame, quand l'accueil a été construit hors ligne).
    async instancesSelect(listeConnue = null) {
        if (this.carrouselConstruit) return
        let configClient = await this.db.readData('configClient')
        let auth = await this.db.readData('accounts', configClient.account_selected)
        let instancesList
        try {
            instancesList = listeConnue ?? await config.getInstanceList()
        } catch (err) {
            // Serveur injoignable : l'accueil reste utilisable. Au clic sur Jouer, startGame recharge la liste
            // et relance cette construction si le serveur répond de nouveau.
            console.error(err)
            document.querySelector('.server-status-name').textContent = 'Serveur injoignable'
            setStatus()
            this.brancherJouer()
            return
        }
        this.instancesList = instancesList
        let instanceSelect = instancesList.find(i => i.name == configClient?.instance_select) ? configClient?.instance_select : null

        let instancePopup = document.querySelector('.instance-popup')

        if (!instanceSelect) {
            let newInstanceSelect = instancesList.find(i => i.whitelistActive == false)
            let configClient = await this.db.readData('configClient')
            configClient.instance_select = newInstanceSelect.name
            instanceSelect = newInstanceSelect.name
            await this.db.updateData('configClient', configClient)
        }

        for (let instance of instancesList) {
            if (instance.whitelistActive) {
                let whitelist = instance.whitelist.find(whitelist => whitelist == auth?.name)
                if (whitelist !== auth?.name) {
                    if (instance.name == instanceSelect) {
                        let newInstanceSelect = instancesList.find(i => i.whitelistActive == false)
                        let configClient = await this.db.readData('configClient')
                        configClient.instance_select = newInstanceSelect.name
                        instanceSelect = newInstanceSelect.name
                        setStatus(newInstanceSelect.status)
                        await this.db.updateData('configClient', configClient)
                    }
                }
            } else console.log(`Initializing instance ${instance.name}...`)
            if (instance.name == instanceSelect) setStatus(instance.status)
        }
        this.updateInstanceBranding(instanceSelect)
        this.selectedInstance = instanceSelect

        // construire le carrousel, qui sert aussi de logo principal
        this.construireCarrousel(instancesList, auth?.name, instanceSelect)
        this.carrouselConstruit = true

        instancePopup.addEventListener('click', async e => {
            let target = e.target.closest('.instance-elements')
            if (!target) return
            let newInstanceSelect = target.dataset.name
            // Comparé à this.selectedInstance, seule référence : startGame peut l'avoir corrigée depuis.
            if (newInstanceSelect == this.selectedInstance) return

            // L'affichage change tout de suite ; le ping et l'enregistrement suivent sans le bloquer.
            this.selectedInstance = newInstanceSelect
            document.querySelector('.active-instance')?.classList.remove('active-instance')
            target.classList.add('active-instance')
            this.centerInstanceCarousel()
            this.updateInstanceBranding(newInstanceSelect)
            setStatus(instancesList.find(i => i.name == newInstanceSelect)?.status)

            let configClient = await this.db.readData('configClient')
            configClient.instance_select = newInstanceSelect
            await this.db.updateData('configClient', configClient)
        })

        this.brancherJouer()
    }

    // L'instance retenue par startGame n'est pas celle affichée (compte changé dans Paramètres ou Connexion,
    // premier lancement hors ligne) : l'accueil et la base sont alignés sur elle avant le lancement.
    async adopterInstance(instance, instancesList, compte) {
        this.selectedInstance = instance.name
        this.construireCarrousel(instancesList, compte, instance.name)
        this.updateInstanceBranding(instance.name)
        setStatus(instance.status)
        let configClient = await this.db.readData('configClient')
        if (configClient.instance_select !== instance.name) {
            configClient.instance_select = instance.name
            await this.db.updateData('configClient', configClient)
        }
    }

    async startGame() {
        // Verrou posé avant le premier await : un double clic ne lance pas deux préparations.
        if (this.lancementEnCours) return
        this.lancementEnCours = true
        this.debutLancement = Date.now()
        let debutLancement = this.debutLancement
        this.masquerInvitation()
        // La question d'accord restée en attente concernait la partie d'avant : elle reviendra après celle-ci.
        this.questionEnAttente = null

        let playInstanceBTN = document.querySelector('.play-instance')
        let infoStartingBOX = document.querySelector('.info-starting-game')
        let infoStarting = document.querySelector(".info-starting-game-text")
        let progressBar = document.querySelector('.progress-bar')

        playInstanceBTN.style.display = "none"
        document.querySelector('.instance-popup').style.pointerEvents = "none"
        infoStartingBOX.style.display = "block"
        progressBar.style.display = "";
        infoStarting.innerHTML = `Préparation des fichiers…`
        ipcRenderer.send('main-window-progress-load')

        let configClient
        // Remet l'accueil dans l'état d'avant le clic.
        const retablir = () => {
            if (configClient?.launcher_config?.closeLauncher == 'close-launcher') {
                ipcRenderer.send("main-window-show")
            };
            ipcRenderer.send('main-window-progress-reset')
            infoStartingBOX.style.display = "none"
            playInstanceBTN.style.display = "flex"
            document.querySelector('.instance-popup').style.pointerEvents = ""
            infoStarting.innerHTML = `Vérification`
            this.lancementEnCours = false
        }
        const annuler = (title, content) => {
            new popup().openPopup({ title, content, color: 'red', options: true })
            retablir()
        }

        let authenticator, options
        let listeRecue = false
        try {
            configClient = await this.db.readData('configClient')
            // Borné à 10 s (utils/instances.js) : un serveur muet rend la main à annuler() au lieu de figer l'accueil.
            let instance = await config.getInstanceList()
            listeRecue = true
            this.instancesList = instance
            // Accueil construit hors ligne : le carrousel, la marque et le statut se font maintenant.
            if (!this.carrouselConstruit) {
                await this.instancesSelect(instance)
                configClient = await this.db.readData('configClient')
            }
            authenticator = await this.db.readData('accounts', configClient.account_selected)
            // Le choix du carrousel ne vaut que si le compte sélectionné a droit à cette instance ; sinon la
            // valeur en base (corrigée par Paramètres et Connexion), sinon la première instance sans whitelist.
            let choix = choisirInstance(instance, { memoire: this.selectedInstance, base: configClient.instance_select, compte: authenticator?.name })
            if (choix) {
                if (choix.instance.name !== this.selectedInstance) await this.adopterInstance(choix.instance, instance, authenticator?.name)
                options = choix.instance
            }
        } catch (err) {
            console.error(err)
        }
        if (!options && listeRecue) return annuler('Lancement annulé', 'Aucune instance disponible pour ce compte. Aucun fichier n\'a été modifié.')
        if (!options) return annuler('Lancement annulé', 'Serveur injoignable. Aucun fichier n\'a été modifié.')
        if (!authenticator) return annuler('Lancement annulé', 'Aucun compte choisi. Connectez-vous dans Paramètres > Comptes. Aucun fichier n\'a été modifié.')

        // Compte gardé au démarrage malgré une panne passagère : son jeton a pu expirer. On le renouvelle avant de lancer,
        // sinon le jeu démarre avec une session invalide et le serveur refuse le joueur.
        if (jetonAExpire(authenticator)) {
            let frais
            try { frais = await new Microsoft(this.config.client_id).refresh(authenticator) }
            catch (err) { frais = { error: err?.message || String(err), errorType: 'network' } }
            if (frais?.error) {
                console.error(`[Account] renouvellement avant lancement : ${frais.errorType || ''} ${frais.error}`)
                // Sans renouvellement, le serveur refuserait la partie : on demande une reconnexion dans tous les cas.
                return annuler('Reconnexion nécessaire', compteAOublier(frais, 'Xbox')
                    ? 'Votre connexion Microsoft a expiré. Reconnectez-vous dans Paramètres > Comptes > Ajouter un compte, avec le même compte. Aucun fichier n\'a été modifié.'
                    : 'Microsoft ne répond pas et votre connexion a expiré : sans reconnexion, le serveur refuserait la partie. Vérifiez votre connexion à Internet, puis reconnectez-vous dans Paramètres > Comptes > Ajouter un compte, avec le même compte. Aucun fichier n\'a été modifié.')
            }
            frais.ID = authenticator.ID
            await this.db.updateData('accounts', frais, authenticator.ID)
            authenticator = frais
            await addAccount(frais)
            await accountSelect(frais)
        }

        // Sortie du jeu gardée en mémoire pour un éventuel signalement (jamais écrite sur le disque).
        this.consoleTampon = { instance: options.name, debut: Date.now(), lignes: [], octets: 0 }
        let sortieDuJeu = this.consoleTampon

        let launch, opt, session
        try {
            launch = new Launch()
            opt = await this.optionsLancement(options, configClient, authenticator)
        } catch (err) {
            console.error(err)
            return annuler('Lancement annulé', 'Erreur pendant la préparation du lancement. Aucun fichier n\'a été modifié.')
        }

        // Passe de préparation : règles par chemin, sauvegardes, gardes (voir synchro/synchro.js).
        try {
            ({ opt, session } = await preparerLancement({ opt, bloc: options, versionLauncher: pkg.version }))
        } catch (e) {
            console.error(e)
            return annuler('Lancement annulé', e.message)
        }

        // La lib lance son travail sans l'attendre : hors ligne, son échec n'arrive que par un rejet non géré.
        const surRejet = () => {
            session.terminer('erreur').catch(console.error)
            annuler('Erreur', 'Lancement interrompu : le serveur ou Internet est injoignable.')
        }
        window.addEventListener('unhandledrejection', surRejet, { once: true })

        // Tous les écouteurs sont posés avant launch.Launch(opt), appelé à la fin : la lib peut émettre
        // 'error' de façon synchrone (compte introuvable), et sans écouteur ce serait un rejet non géré.

        // Enregistré en premier : au premier 'data', la lib a fini ses fichiers et va lancer Java.
        let premierData = true
        launch.on('data', () => {
            if (!premierData) return
            premierData = false
            window.removeEventListener('unhandledrejection', surRejet)
            // Java démarre : la partie est notée pour l'envoi automatique (voir rattraperSession).
            this.noterSession(options.name, debutLancement)
            session.avantJava()
            session.terminer('lance').catch(console.error)
        })

        launch.on('extract', extract => {
            ipcRenderer.send('main-window-progress-load')
            console.log(extract);
        });

        launch.on('progress', (progress, size) => {
            infoStarting.innerHTML = `Téléchargement ${((progress / size) * 100).toFixed(0)}%`
            ipcRenderer.send('main-window-progress', { progress, size })
            progressBar.value = progress;
            progressBar.max = size;
        });

        launch.on('check', (progress, size) => {
            infoStarting.innerHTML = `Vérification ${((progress / size) * 100).toFixed(0)}%`
            ipcRenderer.send('main-window-progress', { progress, size })
            progressBar.value = progress;
            progressBar.max = size;
        });

        launch.on('estimated', (time) => {
            let hours = Math.floor(time / 3600);
            let minutes = Math.floor((time - hours * 3600) / 60);
            let seconds = Math.floor(time - hours * 3600 - minutes * 60);
            console.log(`${hours}h ${minutes}m ${seconds}s`);
        })

        launch.on('speed', (speed) => {
            console.log(`${(speed / 1067008).toFixed(2)} Mb/s`)
        })

        launch.on('patch', patch => {
            console.log(patch);
            ipcRenderer.send('main-window-progress-load')
            infoStarting.innerHTML = `Patch en cours...`
        });

        launch.on('data', (e) => {
            try {
                ajouterAuTampon(this.consoleTampon, e)
            } catch { }
            progressBar.style.display = "none"
            let radioPlaying = this.radioAudio && !this.radioAudio.paused
            if (configClient.launcher_config.closeLauncher == 'close-launcher' && !radioPlaying) {
                ipcRenderer.send("main-window-hide")
            };
            new logger('Minecraft', '#36b030');
            ipcRenderer.send('main-window-progress-load')
            infoStarting.innerHTML = `Demarrage en cours...`
            console.log(e);
        })

        launch.on('close', code => {
            window.removeEventListener('unhandledrejection', surRejet)
            retablir()
            new logger(pkg.name, '#7289da');
            console.log('Close');
            // Sans attendre : le contrôle du plantage et l'envoi automatique tournent en arrière-plan.
            this.apresPartie(options.name, debutLancement, sortieDuJeu, !premierData)
        });

        launch.on('error', err => {
            session.noterErreur(err)
            session.terminer('erreur').catch(console.error)
            console.log(err);

            // Un seul fichier en échec : la lib continue ses téléchargements puis lance Java. Le verrou
            // reste posé et le bouton Jouer caché, sinon un second lancement toucherait aux fichiers que
            // la lib écrit encore. La suite arrive par 'data' puis 'close', par une erreur fatale ou par surRejet.
            if (!erreurLibFatale(err)) {
                new popup().openPopup({
                    title: 'Erreur de téléchargement',
                    content: `Un fichier n'a pas pu être téléchargé (${err?.message ?? err}). Le lancement continue.`,
                    color: 'red',
                    options: true
                })
                return
            }

            // Erreur fatale : la lib s'arrête là.
            window.removeEventListener('unhandledrejection', surRejet)
            this.oublierSession(rapportAuto.creerSession(options.name, debutLancement))
            let popupError = new popup()

            popupError.openPopup({
                title: 'Erreur',
                content: typeof err.error === 'string' ? err.error : (err.error?.message ?? 'Erreur pendant le lancement.'),
                color: 'red',
                options: true
            })

            retablir()
            new logger(pkg.name, '#7289da');
        });

        launch.Launch(opt);
    }

    // Options passées à minecraft-java-core pour l'instance choisie.
    async optionsLancement(options, configClient, authenticator) {
        return {
            url: options.url,
            authenticator: authenticator,
            timeout: 10000,
            path: await this.dossierDonnees(),
            instance: options.name,
            version: options.loader.minecraft_version,
            detached: configClient.launcher_config.closeLauncher == "close-all" ? false : true,
            downloadFileMultiple: configClient.launcher_config.download_multi,
            // Java sur Mac Apple Silicon : choix du joueur (Paramètres > Java), natif par défaut quand la version a ses natifs arm64.
            intelEnabledMac: javaIntelSurMac(options.loader.minecraft_version, configClient.java_config?.mac_java),

            loader: {
                type: options.loader.loader_type,
                build: options.loader.loader_version,
                enable: options.loader.loader_type == 'none' ? false : true
            },

            verify: options.verify,

            ignored: [...options.ignored],

            java: {
                path: configClient.java_config.java_path,
            },

            JVM_ARGS:  options.jvm_args ? options.jvm_args : [],
            GAME_ARGS: options.game_args ? options.game_args : [],

            screen: {
                width: configClient.game_config.screen_size.width,
                height: configClient.game_config.screen_size.height
            },

            memory: {
                min: `${configClient.java_config.java_memory.min * 1024}M`,
                max: `${configClient.java_config.java_memory.max * 1024}M`
            }
        }
    }

    getdate(e) {
        let date = new Date(e)
        if (isNaN(date)) return { year: '', month: '', day: '' }
        let year = date.getFullYear()
        let month = date.getMonth() + 1
        let day = date.getDate()
        let allMonth = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
        return { year: year, month: allMonth[month - 1], day: day }
    }
}
export default Home;
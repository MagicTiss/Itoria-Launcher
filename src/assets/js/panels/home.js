/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */
import { config, database, logger, changePanel, appdata, setStatus, pkg, popup, accountSelect, addAccount } from '../utils.js'
import { escapeHTML, sanitizeHTML, openExternalLink } from '../utils/html.js'
import FenetreRapport from '../utils/fenetre-rapport.js'
const { ajouterAuTampon, plantageDepuis } = require('./assets/js/utils/rapport.js')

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
        this.instancesSelect()
        this.playerInfos()
        this.radioPlayer()
        document.querySelector('.settings-btn').addEventListener('click', e => changePanel('settings'))
        this.brancherRapport()
    }

    // « Signaler un problème » : la fenêtre lit les journaux en local, elle marche hors ligne et pendant une partie.
    // Une erreur ici ne doit jamais empêcher l'accueil de fonctionner.
    brancherRapport() {
        try {
            this.consoleTampon = null
            this.fenetreRapport = new FenetreRapport({
                db: this.db,
                pkg,
                dossierDonnees: () => this.dossierDonnees(),
                instanceActive: () => this.selectedInstance,
                instances: () => this.instancesList,
                consoleTampon: () => this.consoleTampon
            })
            document.querySelector('.rapport-btn').addEventListener('click', () => this.fenetreRapport.ouvrir())
            document.querySelector('.rapport-invitation-ouvrir').addEventListener('click', () => {
                this.masquerInvitation()
                this.fenetreRapport.ouvrir(this.instanceInvitation)
            })
            document.querySelector('.rapport-invitation-fermer').addEventListener('click', () => this.masquerInvitation())
        } catch (err) {
            console.error('[rapport] fenêtre indisponible', err)
        }
    }

    masquerInvitation() {
        let invitation = document.querySelector('.rapport-invitation')
        if (invitation) invitation.hidden = true
    }

    // Après la partie : un rapport de plantage ou un hs_err plus récent que le lancement fait apparaître le
    // bandeau. La lib ne transmet pas le code de sortie de Java ('close' reçoit « Minecraft closed »).
    async verifierPlantage(instance, depuis) {
        try {
            if (!depuis || !(await plantageDepuis(await this.dossierDonnees(), instance, depuis))) return
            this.instanceInvitation = instance
            let invitation = document.querySelector('.rapport-invitation')
            if (invitation) invitation.hidden = false
        } catch (err) {
            console.error('[rapport] contrôle du plantage', err)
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
        this.masquerInvitation()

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
            this.verifierPlantage(options.name, this.debutLancement)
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
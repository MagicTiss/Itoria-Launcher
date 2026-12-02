/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */

import { changePanel, accountSelect, afficherJoueur, database, Slider, config, setStatus, popup, appdata, setBackground } from '../utils.js'
import { copierTexte } from '../utils/fenetre-rapport.js'
const { ipcRenderer, webUtils } = require('electron');
const os = require('os');
const { choixJavaMac, estMacAppleSilicon } = require('./assets/js/utils/java.js');
const { estExecutableJava } = require('./assets/js/utils/connexion.js');
const rapportAuto = require('./assets/js/utils/rapport-auto.js');

class Settings {
    static id = "settings";
    async init(config) {
        this.config = config;
        this.db = new database();
        this.navBTN()
        this.accounts()
        this.ram()
        this.javaPath()
        this.javaMac()
        this.resolution()
        this.launcher()
        this.envoiAutomatique()
    }

    navBTN() {
        document.querySelector('.nav-box').addEventListener('click', e => {
            if (e.target.classList.contains('nav-settings-btn')) {
                let id = e.target.id

                let activeSettingsBTN = document.querySelector('.active-settings-BTN')
                let activeContainerSettings = document.querySelector('.active-container-settings')

                if (id == 'save') {
                    if (activeSettingsBTN) activeSettingsBTN.classList.toggle('active-settings-BTN');
                    document.querySelector('#account').classList.add('active-settings-BTN');

                    if (activeContainerSettings) activeContainerSettings.classList.toggle('active-container-settings');
                    document.querySelector(`#account-tab`).classList.add('active-container-settings');
                    return changePanel('home')
                }

                if (activeSettingsBTN) activeSettingsBTN.classList.toggle('active-settings-BTN');
                e.target.classList.add('active-settings-BTN');

                if (activeContainerSettings) activeContainerSettings.classList.toggle('active-container-settings');
                document.querySelector(`#${id}-tab`).classList.add('active-container-settings');
            }
        })
    }

    accounts() {
        document.querySelector('.accounts-list').addEventListener('click', async e => {
            let popupAccount = new popup()
            try {
                let id = e.target.id
                // L'id lu dans la page est du texte, la base range des nombres et compare avec === (utils/database.js).
                let idCompte = Number(id)
                if (e.target.classList.contains('account')) {
                    popupAccount.openPopup({
                        title: 'Connexion',
                        content: 'Veuillez patienter...',
                        color: 'var(--color)'
                    })

                    if (id == 'add') {
                        document.querySelector('.cancel-home').style.display = 'inline'
                        return changePanel('login')
                    }

                    let account = await this.db.readData('accounts', idCompte);
                    if (!account) return;
                    // setInstance attend le réseau : seules les deux clés concernées sont écrites ensuite, sur
                    // l'entrée relue à cet instant. Réécrire la copie lue avant l'attente effacerait ce que
                    // l'accueil a rangé entre-temps (session de la partie, code d'un envoi automatique).
                    let { instance_select } = await this.setInstance(account);
                    await accountSelect(account);
                    return await this.db.modifierData('configClient', configClient => {
                        configClient.account_selected = account.ID;
                        configClient.instance_select = instance_select;
                    });
                }

                if (e.target.classList.contains("delete-profile")) {
                    popupAccount.openPopup({
                        title: 'Connexion',
                        content: 'Veuillez patienter...',
                        color: 'var(--color)'
                    })
                    await this.db.deleteData('accounts', idCompte);
                    let deleteProfile = document.getElementById(`${id}`);
                    let accountListElement = document.querySelector('.accounts-list');
                    accountListElement.removeChild(deleteProfile);

                    // Dernier compte supprimé : plus de compte choisi, accueil vidé, pas de retour possible sans compte.
                    if (accountListElement.children.length == 1) {
                        await this.db.modifierData('configClient', configClient => { configClient.account_selected = null });
                        afficherJoueur(null);
                        document.querySelector('.player-head')?.style.removeProperty('background-image');
                        document.querySelector('.cancel-home').style.display = 'none';
                        return changePanel('login');
                    }

                    let configClient = await this.db.readData('configClient');

                    if (configClient.account_selected === idCompte) {
                        let allAccounts = await this.db.readAllData('accounts');
                        accountSelect(allAccounts[0]);
                        // Même précaution que pour le choix d'un compte : rien d'autre n'est réécrit.
                        let { instance_select } = await this.setInstance(allAccounts[0]);
                        return await this.db.modifierData('configClient', configClient => {
                            configClient.account_selected = allAccounts[0].ID;
                            configClient.instance_select = instance_select;
                        });
                    }
                }
            } catch (err) {
                console.error(err)
            } finally {
                popupAccount.closePopup();
            }
        })
    }

    // Renvoie une copie de configClient dont seul `instance_select` est à jour : à ne jamais réécrire en
    // entier (elle est lue avant un appel réseau), passer par db.modifierData.
    async setInstance(auth) {
        let configClient = await this.db.readData('configClient')
        let instanceSelect = configClient.instance_select
        // Serveur injoignable : aucune instance à contrôler, le compte est quand même enregistré.
        let instancesList = await config.getInstanceList().catch(() => [])

        for (let instance of instancesList) {
            if (instance.whitelistActive) {
                let whitelist = instance.whitelist.find(whitelist => whitelist == auth.name)
                if (whitelist !== auth.name) {
                    if (instance.name == instanceSelect) {
                        let newInstanceSelect = instancesList.find(i => i.whitelistActive == false)
                        configClient.instance_select = newInstanceSelect?.name ?? null
                        if (newInstanceSelect) await setStatus(newInstanceSelect.status)
                    }
                }
            }
        }
        return configClient
    }

    async ram() {
        let config = await this.db.readData('configClient');
        let totalMem = Math.trunc(os.totalmem() / 1073741824 * 10) / 10;
        let freeMem = Math.trunc(os.freemem() / 1073741824 * 10) / 10;

        document.getElementById("total-ram").textContent = `${totalMem} Go`;
        document.getElementById("free-ram").textContent = `${freeMem} Go`;

        let sliderDiv = document.querySelector(".memory-slider");
        sliderDiv.setAttribute("max", Math.trunc((80 * totalMem) / 100));

        let ram = config?.java_config?.java_memory ? {
            ramMin: config.java_config.java_memory.min,
            ramMax: config.java_config.java_memory.max
        } : { ramMin: "1", ramMax: "2" };

        if (totalMem < ram.ramMin) {
            config.java_config.java_memory = { min: 1, max: 2 };
            this.db.updateData('configClient', config);
            ram = { ramMin: "1", ramMax: "2" }
        };

        let slider = new Slider(".memory-slider", parseFloat(ram.ramMin), parseFloat(ram.ramMax));

        let minSpan = document.querySelector(".slider-touch-left span");
        let maxSpan = document.querySelector(".slider-touch-right span");

        minSpan.setAttribute("value", `${ram.ramMin} Go`);
        maxSpan.setAttribute("value", `${ram.ramMax} Go`);

        slider.on("change", async (min, max) => {
            let config = await this.db.readData('configClient');
            minSpan.setAttribute("value", `${min} Go`);
            maxSpan.setAttribute("value", `${max} Go`);
            config.java_config.java_memory = { min: min, max: max };
            this.db.updateData('configClient', config);
        });
    }

    // Itoria : Java natif ou Intel sur Mac Apple Silicon (lu au lancement par home.js).
    async javaMac() {
        if (!estMacAppleSilicon()) return
        document.querySelector('.mac-java-section').classList.add('visible')
        let boutons = [...document.querySelectorAll('.mac-java-btn')]
        let afficher = choix => boutons.forEach(b => b.classList.toggle('actif', b.dataset.choix === choix))
        let configClient = await this.db.readData('configClient')
        afficher(choixJavaMac(configClient?.java_config?.mac_java))

        document.querySelector('.mac-java-box').addEventListener('click', async e => {
            let bouton = e.target.closest('.mac-java-btn')
            if (!bouton || bouton.classList.contains('actif')) return
            let choix = choixJavaMac(bouton.dataset.choix)
            let configClient = await this.db.readData('configClient')
            configClient.java_config = { ...(configClient.java_config || {}), mac_java: choix }
            await this.db.updateData('configClient', configClient)
            afficher(choix)
        })
    }

    async javaPath() {
        let javaPathText = document.querySelector(".java-path-txt")
        javaPathText.textContent = `${await appdata()}/${process.platform == 'darwin' ? this.config.dataDirectory : `.${this.config.dataDirectory}`}/runtime`;

        let configClient = await this.db.readData('configClient')
        let javaPath = configClient?.java_config?.java_path || 'Utiliser la version de Java livrée avec le launcher';
        let javaPathInputTxt = document.querySelector(".java-path-input-text");
        let javaPathInputFile = document.querySelector(".java-path-input-file");
        javaPathInputTxt.value = javaPath;

        // Electron 32 a retiré File.path : le chemin se lit avec webUtils.getPathForFile.
        // Un seul écouteur « change » : annuler la fenêtre ne laisse plus de minuterie active.
        javaPathInputFile.addEventListener("change", async () => {
            let fichier = javaPathInputFile.files?.[0];
            if (!fichier) return;
            let chemin = webUtils.getPathForFile(fichier);
            javaPathInputFile.value = '';
            if (!estExecutableJava(chemin)) return alert("Le fichier choisi doit s'appeler java ou javaw (java.exe ou javaw.exe sous Windows).");
            let configClient = await this.db.readData('configClient')
            javaPathInputTxt.value = chemin;
            configClient.java_config = { ...configClient.java_config, java_path: chemin }
            await this.db.updateData('configClient', configClient);
        });

        document.querySelector(".java-path-set").addEventListener("click", () => {
            javaPathInputFile.value = '';
            javaPathInputFile.click();
        });

        document.querySelector(".java-path-reset").addEventListener("click", async () => {
            let configClient = await this.db.readData('configClient')
            javaPathInputTxt.value = 'Utiliser la version de Java livrée avec le launcher';
            configClient.java_config = { ...configClient.java_config, java_path: null }
            await this.db.updateData('configClient', configClient);
        });
    }

    async resolution() {
        let configClient = await this.db.readData('configClient')
        let resolution = configClient?.game_config?.screen_size || { width: 1920, height: 1080 };

        let width = document.querySelector(".width-size");
        let height = document.querySelector(".height-size");
        let resolutionReset = document.querySelector(".size-reset");

        width.value = resolution.width;
        height.value = resolution.height;

        width.addEventListener("change", async () => {
            let configClient = await this.db.readData('configClient')
            configClient.game_config.screen_size.width = width.value;
            await this.db.updateData('configClient', configClient);
        })

        height.addEventListener("change", async () => {
            let configClient = await this.db.readData('configClient')
            configClient.game_config.screen_size.height = height.value;
            await this.db.updateData('configClient', configClient);
        })

        resolutionReset.addEventListener("click", async () => {
            let configClient = await this.db.readData('configClient')
            configClient.game_config.screen_size = { width: '854', height: '480' };
            width.value = '854';
            height.value = '480';
            await this.db.updateData('configClient', configClient);
        })
    }

    // Itoria : envoi automatique des journaux. L'accord se donne ici ou dans la question de l'accueil ;
    // tant que le joueur n'a pas répondu, aucun bouton n'est sélectionné et rien ne part seul.
    // Tout texte variable (instance, code, date) passe par textContent.
    envoiAutomatique() {
        let boite = document.querySelector('.rapport-auto-box')
        let liste = document.querySelector('.rapport-auto-codes')
        if (!boite || !liste) return
        let boutons = [...boite.querySelectorAll('.rapport-auto-btn')]
        let etat = document.querySelector('.rapport-auto-etat')
        let aucun = document.querySelector('.rapport-auto-aucun')
        const TEXTES = {
            jamais: 'Choix actuel : rien n\'est envoyé automatiquement.',
            plantage: 'Choix actuel : un rapport est envoyé seulement quand le jeu se ferme sur un plantage.',
            toujours: 'Choix actuel : un rapport est envoyé après chaque partie.'
        }
        let dateFrancaise = iso => {
            let date = new Date(iso)
            if (isNaN(date)) return ''
            let deux = n => String(n).padStart(2, '0')
            return `${deux(date.getDate())}/${deux(date.getMonth() + 1)}/${date.getFullYear()} à ${deux(date.getHours())} h ${deux(date.getMinutes())}`
        }

        let afficher = async () => {
            let configClient = await this.db.readData('configClient').catch(() => null)
            let choix = rapportAuto.lireChoix(configClient)
            for (let bouton of boutons) {
                let actif = bouton.dataset.choix === choix
                bouton.classList.toggle('actif', actif)
                bouton.setAttribute('aria-pressed', actif ? 'true' : 'false')
            }
            etat.textContent = choix ? TEXTES[choix] : 'Vous n\'avez pas encore choisi : rien n\'est envoyé automatiquement. La question vous sera posée à la fin d\'une partie.'
            let codes = rapportAuto.lireCodes(configClient)
            liste.replaceChildren()
            for (let entree of codes) {
                let ligne = document.createElement('li')
                ligne.className = 'rapport-auto-ligne'
                let date = document.createElement('span')
                date.className = 'rapport-auto-date'
                date.textContent = dateFrancaise(entree.date)
                let instance = document.createElement('span')
                instance.className = 'rapport-auto-instance'
                instance.textContent = `${entree.instance}${entree.origine === 'auto-plantage' ? ' (plantage)' : ''}`
                let code = document.createElement('span')
                code.className = 'rapport-auto-code'
                code.textContent = entree.code
                let copier = document.createElement('button')
                copier.type = 'button'
                copier.className = 'rapport-auto-copier'
                copier.dataset.code = entree.code
                copier.textContent = 'Copier'
                ligne.append(date, instance, code, copier)
                liste.appendChild(ligne)
            }
            liste.hidden = codes.length === 0
            aucun.hidden = codes.length > 0
        }

        let choisir = async bouton => {
            let choix = bouton?.dataset.choix
            if (!rapportAuto.choixValide(choix) || bouton.classList.contains('actif')) return
            let accord = rapportAuto.creerAccord(choix)
            await this.db.modifierData('configClient', configClient => { configClient.rapport_auto = accord })
            await afficher()
        }
        boite.addEventListener('click', e => choisir(e.target.closest('.rapport-auto-btn')).catch(console.error))
        boite.addEventListener('keydown', e => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            let bouton = e.target.closest('.rapport-auto-btn')
            if (!bouton) return
            e.preventDefault()
            choisir(bouton).catch(console.error)
        })
        liste.addEventListener('click', async e => {
            let bouton = e.target.closest('.rapport-auto-copier')
            if (!bouton || !(await copierTexte(bouton.dataset.code))) return
            bouton.textContent = 'Copié !'
            setTimeout(() => { bouton.textContent = 'Copier' }, 2000)
        })
        // L'accueil prévient quand le joueur répond à la question ou qu'un rapport vient de partir.
        document.addEventListener('itoria-rapport-auto', () => afficher().catch(console.error))
        afficher().catch(console.error)
    }

    async launcher() {
        let configClient = await this.db.readData('configClient');

        let maxDownloadFiles = configClient?.launcher_config?.download_multi || 5;
        let maxDownloadFilesInput = document.querySelector(".max-files");
        let maxDownloadFilesReset = document.querySelector(".max-files-reset");
        maxDownloadFilesInput.value = maxDownloadFiles;

        maxDownloadFilesInput.addEventListener("change", async () => {
            let configClient = await this.db.readData('configClient')
            configClient.launcher_config.download_multi = maxDownloadFilesInput.value;
            await this.db.updateData('configClient', configClient);
        })

        maxDownloadFilesReset.addEventListener("click", async () => {
            let configClient = await this.db.readData('configClient')
            maxDownloadFilesInput.value = 5
            configClient.launcher_config.download_multi = 5;
            await this.db.updateData('configClient', configClient);
        })

        let themeBox = document.querySelector(".theme-box");
        let theme = configClient?.launcher_config?.theme || "auto";

        if (theme == "auto") {
            document.querySelector('.theme-btn-auto').classList.add('active-theme');
        } else if (theme == "dark") {
            document.querySelector('.theme-btn-sombre').classList.add('active-theme');
        } else if (theme == "light") {
            document.querySelector('.theme-btn-clair').classList.add('active-theme');
        }

        themeBox.addEventListener("click", async e => {
            if (e.target.classList.contains('theme-btn')) {
                let activeTheme = document.querySelector('.active-theme');
                if (e.target.classList.contains('active-theme')) return
                activeTheme?.classList.remove('active-theme');

                if (e.target.classList.contains('theme-btn-auto')) {
                    setBackground();
                    theme = "auto";
                    e.target.classList.add('active-theme');
                } else if (e.target.classList.contains('theme-btn-sombre')) {
                    setBackground(true);
                    theme = "dark";
                    e.target.classList.add('active-theme');
                } else if (e.target.classList.contains('theme-btn-clair')) {
                    setBackground(false);
                    theme = "light";
                    e.target.classList.add('active-theme');
                }

                let configClient = await this.db.readData('configClient')
                configClient.launcher_config.theme = theme;
                await this.db.updateData('configClient', configClient);
            }
        })

        let closeBox = document.querySelector(".close-box");
        let closeLauncher = configClient?.launcher_config?.closeLauncher || "close-launcher";

        if (closeLauncher == "close-launcher") {
            document.querySelector('.close-launcher').classList.add('active-close');
        } else if (closeLauncher == "close-all") {
            document.querySelector('.close-all').classList.add('active-close');
        } else if (closeLauncher == "close-none") {
            document.querySelector('.close-none').classList.add('active-close');
        }

        closeBox.addEventListener("click", async e => {
            if (e.target.classList.contains('close-btn')) {
                let activeClose = document.querySelector('.active-close');
                if (e.target.classList.contains('active-close')) return
                activeClose?.classList.toggle('active-close');

                let configClient = await this.db.readData('configClient')

                if (e.target.classList.contains('close-launcher')) {
                    e.target.classList.toggle('active-close');
                    configClient.launcher_config.closeLauncher = "close-launcher";
                    await this.db.updateData('configClient', configClient);
                } else if (e.target.classList.contains('close-all')) {
                    e.target.classList.toggle('active-close');
                    configClient.launcher_config.closeLauncher = "close-all";
                    await this.db.updateData('configClient', configClient);
                } else if (e.target.classList.contains('close-none')) {
                    e.target.classList.toggle('active-close');
                    configClient.launcher_config.closeLauncher = "close-none";
                    await this.db.updateData('configClient', configClient);
                }
            }
        })
    }
}
export default Settings;
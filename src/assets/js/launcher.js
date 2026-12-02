/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */
// import panel
import Login from './panels/login.js';
import Home from './panels/home.js';
import Settings from './panels/settings.js';

// import modules
import { logger, config, changePanel, database, popup, setBackground, accountSelect, addAccount, pkg } from './utils.js';
const { AZauth, Microsoft, Mojang } = require('minecraft-java-core');
const { compteAAfficher, decisionRenouvellement } = require('./assets/js/utils/connexion.js');

// libs
const { ipcRenderer } = require('electron');
const fs = require('fs');
const os = require('os');

class Launcher {
    async init() {
        this.initLog();
        console.log('Initializing Launcher...');
        this.shortcut()
        await setBackground()
        this.initFrame();
        this.config = await config.GetConfig().then(res => res).catch(err => err);
        if (await this.config.error) return this.errorConnect()
        this.db = new database();
        await this.initConfigClient();
        this.createPanels(Login, Home, Settings);
        this.startLauncher();
    }

    initLog() {
        document.addEventListener('keydown', e => {
            if (e.ctrlKey && e.shiftKey && e.keyCode == 73 || e.keyCode == 123) {
                ipcRenderer.send('main-window-dev-tools-close');
                ipcRenderer.send('main-window-dev-tools');
            }
        })
        new logger(pkg.name, '#7289da')
    }

    shortcut() {
        document.addEventListener('keydown', e => {
            if (e.ctrlKey && e.keyCode == 87) {
                ipcRenderer.send('main-window-close');
            }
        })
    }


    errorConnect() {
        new popup().openPopup({
            title: this.config.error.code,
            content: this.config.error.message,
            color: 'red',
            exit: true,
            options: true
        });
    }

    initFrame() {
        console.log('Initializing Frame...')
        const platform = os.platform() === 'darwin' ? "darwin" : "other";

        document.querySelector(`.${platform} .frame`).classList.toggle('hide')

        document.querySelector(`.${platform} .frame #minimize`).addEventListener('click', () => {
            ipcRenderer.send('main-window-minimize');
        });

        let maximized = false;
        let maximize = document.querySelector(`.${platform} .frame #maximize`);
        maximize.addEventListener('click', () => {
            if (maximized) ipcRenderer.send('main-window-maximize')
            else ipcRenderer.send('main-window-maximize');
            maximized = !maximized
            maximize.classList.toggle('icon-maximize')
            maximize.classList.toggle('icon-restore-down')
        });

        document.querySelector(`.${platform} .frame #close`).addEventListener('click', () => {
            ipcRenderer.send('main-window-close');
        })
    }

    async initConfigClient() {
        console.log('Initializing Config Client...')
        let configClient = await this.db.readData('configClient')

        if (!configClient) {
            let totalMem = Math.trunc(os.totalmem() / 1073741824);
            let defaultMaxRam = Math.max(Math.trunc(totalMem * 0.75), 2);
            await this.db.createData('configClient', {
                account_selected: null,
                instance_select: null,
                java_config: {
                    java_path: null,
                    java_memory: {
                        min: Math.min(2, defaultMaxRam),
                        max: defaultMaxRam
                    }
                },
                game_config: {
                    screen_size: {
                        width: 854,
                        height: 480
                    }
                },
                launcher_config: {
                    download_multi: 5,
                    theme: 'auto',
                    closeLauncher: 'close-launcher'
                }
            })
        }
    }

    createPanels(...panels) {
        let panelsElem = document.querySelector('.panels')
        for (let panel of panels) {
            console.log(`Initializing ${panel.name} Panel...`);
            let div = document.createElement('div');
            div.classList.add('panel', panel.id)
            div.innerHTML = fs.readFileSync(`${__dirname}/panels/${panel.id}.html`, 'utf8');
            panelsElem.appendChild(div);
            new panel().init(this.config);
        }
    }

    // Microsoft n'a pas répondu au démarrage et la connexion avait expiré : on explique pourquoi le compte a disparu.
    demanderReconnexion(pseudos) {
        if (!pseudos.length) return
        new popup().openPopup({
            title: 'Reconnexion nécessaire',
            // Pseudos Minecraft : lettres, chiffres et _ seulement ; la popup nettoie de toute façon le HTML.
            content: `Microsoft n'a pas répondu et la connexion de ${pseudos.join(', ')} avait expiré. Sans reconnexion, le serveur refuserait la partie.<br>Vérifiez votre connexion à Internet, puis reconnectez-vous${document.querySelector('.panel.active')?.classList.contains('login') ? '' : ' dans Paramètres > Comptes > Ajouter un compte'}.`,
            options: true
        });
    }

    async startLauncher() {
        let accounts = await this.db.readAllData('accounts')
        let configClient = await this.db.readData('configClient')
        let account_selected = configClient ? configClient.account_selected : null
        let popupRefresh = new popup();
        // Comptes retirés parce que Microsoft n'a pas répondu avec un jeton périmé : le joueur doit se reconnecter.
        let aReconnecter = []

        if (accounts?.length) {
            for (let account of accounts) {
                let account_ID = account.ID
                if (account.error) {
                    await this.db.deleteData('accounts', account_ID)
                    continue
                }
                let type = account.meta?.type
                if (!['Xbox', 'AZauth', 'Mojang'].includes(type)) {
                    console.error(`[Account] ${account.name}: Account Type Not Found`);
                    await this.db.deleteData('accounts', account_ID)
                    continue
                }
                console.log(`Account Type: ${type} | Username: ${account.name}`);
                popupRefresh.openPopup({
                    title: 'Connexion',
                    content: `Refresh account Type: ${type} | Username: ${account.name}`,
                    color: 'var(--color)',
                    background: false
                });

                let refresh_accounts
                try {
                    if (type === 'Xbox') refresh_accounts = await new Microsoft(this.config.client_id).refresh(account);
                    else if (type === 'AZauth') refresh_accounts = await new AZauth(this.config.online).verify(account);
                    else if (account.meta.online == false) refresh_accounts = await Mojang.login(account.name);
                    else refresh_accounts = await Mojang.refresh(account);
                } catch (err) {
                    // La lib laisse passer certaines exceptions réseau (getAccount, AZauth.verify) : on les traite comme une panne passagère.
                    refresh_accounts = { error: err?.message || String(err), errorType: 'network' }
                }

                if (refresh_accounts?.error) {
                    console.error(`[Account] ${account.name}: ${refresh_accounts.errorType || ''} ${refresh_accounts.error} ${refresh_accounts.message || ''}`);
                    let decision = decisionRenouvellement(refresh_accounts, account)
                    // Jeton encore valable : le jeu pourra se connecter, nouvel essai de renouvellement au prochain démarrage.
                    if (decision === 'garder') {
                        await addAccount(account)
                        continue
                    }
                    if (decision === 'reconnecter') aReconnecter.push(account.name)
                    await this.db.deleteData('accounts', account_ID)
                    if (account_ID == account_selected) {
                        // Relu avant l'écriture : l'accueil a pu y ranger autre chose pendant l'appel réseau.
                        configClient = await this.db.readData('configClient')
                        configClient.account_selected = null
                        await this.db.updateData('configClient', configClient)
                    }
                    continue;
                }

                refresh_accounts.ID = account_ID
                await this.db.updateData('accounts', refresh_accounts, account_ID)
                await addAccount(refresh_accounts)
            }

            accounts = await this.db.readAllData('accounts')
            configClient = await this.db.readData('configClient')

            // Plus aucun compte valide : retour à la connexion (avant, accounts[0].ID plantait sur une liste vide).
            if (!accounts.length) {
                configClient.account_selected = null
                await this.db.updateData('configClient', configClient);
                popupRefresh.closePopup()
                changePanel("login");
                return this.demanderReconnexion(aReconnecter)
            }

            // Compte choisi absent ou supprimé pendant le rafraîchissement : on prend le premier.
            let compte = compteAAfficher(accounts, configClient.account_selected)
            if (compte.ID != configClient.account_selected) {
                configClient.account_selected = compte.ID
                await this.db.updateData('configClient', configClient)
            }
            await accountSelect(compte)

            popupRefresh.closePopup()
            changePanel("home");
            this.demanderReconnexion(aReconnecter)
        } else {
            popupRefresh.closePopup()
            changePanel('login');
        }
    }
}

new Launcher().init();

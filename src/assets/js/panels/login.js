/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */
const { AZauth, Mojang } = require('minecraft-java-core');
const { ipcRenderer } = require('electron');

import { popup, database, changePanel, accountSelect, addAccount, config, setStatus } from '../utils.js';
const { connexionValide, messageErreurConnexion } = require('./assets/js/utils/connexion.js');

class Login {
    static id = "login";
    async init(config) {
        this.config = config;
        this.db = new database();

        if (typeof this.config.online == 'boolean') {
            this.config.online ? this.getMicrosoft() : this.getCrack()
        } else if (typeof this.config.online == 'string') {
            if (this.config.online.match(/^(http|https):\/\/[^ "]+$/)) {
                this.getAZauth();
            }
        }
        
        document.querySelector('.cancel-home').addEventListener('click', () => {
            document.querySelector('.cancel-home').style.display = 'none'
            changePanel('settings')
        })
    }

    async getMicrosoft() {
        console.log('Initializing Microsoft login...');
        let popupLogin = new popup();
        let loginHome = document.querySelector('.login-home');
        let microsoftBtn = document.querySelector('.connect-home');
        loginHome.style.display = 'block';

        microsoftBtn.addEventListener("click", async () => {
            popupLogin.openPopup({
                title: 'Connexion',
                content: 'Veuillez patienter...',
                color: 'var(--color)'
            });

            let account_connect
            try {
                account_connect = await ipcRenderer.invoke('Microsoft-window', this.config.client_id)
            } catch (err) {
                // Exception dans la lib (fetch sans try dans getAccount) : en pratique, un problème de réseau.
                console.error('[Connexion] Microsoft :', err);
                return popupLogin.openPopup({
                    title: 'Connexion impossible',
                    content: messageErreurConnexion({ errorType: 'network' }),
                    options: true
                });
            }
            if (account_connect == 'cancel' || !account_connect) return popupLogin.closePopup();

            // Compte sans Minecraft, profil Xbox manquant, réseau : la lib renvoie un objet { error }, jamais enregistré.
            try {
                if (await this.saveData(account_connect)) popupLogin.closePopup();
            } catch (err) {
                console.error('[Connexion] enregistrement :', err);
                popupLogin.openPopup({
                    title: 'Erreur',
                    content: "Le compte n'a pas pu être enregistré. Fermez le launcher, rouvrez-le, puis réessayez.",
                    options: true
                });
            }
        })
    }

    async getCrack() {
        console.log('Initializing offline login...');
        let popupLogin = new popup();
        let loginOffline = document.querySelector('.login-offline');

        let emailOffline = document.querySelector('.email-offline');
        let connectOffline = document.querySelector('.connect-offline');
        loginOffline.style.display = 'block';

        connectOffline.addEventListener('click', async () => {
            if (emailOffline.value.length < 3) {
                popupLogin.openPopup({
                    title: 'Erreur',
                    content: 'Votre pseudo doit faire au moins 3 caractères.',
                    options: true
                });
                return;
            }

            if (emailOffline.value.match(/ /g)) {
                popupLogin.openPopup({
                    title: 'Erreur',
                    content: 'Votre pseudo ne doit pas contenir d\'espaces.',
                    options: true
                });
                return;
            }

            let MojangConnect = await Mojang.login(emailOffline.value);

            if (MojangConnect.error) {
                popupLogin.openPopup({
                    title: 'Erreur',
                    content: MojangConnect.message,
                    options: true
                });
                return;
            }
            if (await this.saveData(MojangConnect)) popupLogin.closePopup();
        });
    }

    async getAZauth() {
        console.log('Initializing AZauth login...');
        let AZauthClient = new AZauth(this.config.online);
        let PopupLogin = new popup();
        let loginAZauth = document.querySelector('.login-AZauth');
        let loginAZauthA2F = document.querySelector('.login-AZauth-A2F');

        let AZauthEmail = document.querySelector('.email-AZauth');
        let AZauthPassword = document.querySelector('.password-AZauth');
        let AZauthA2F = document.querySelector('.A2F-AZauth');
        let connectAZauthA2F = document.querySelector('.connect-AZauth-A2F');
        let AZauthConnectBTN = document.querySelector('.connect-AZauth');
        let AZauthCancelA2F = document.querySelector('.cancel-AZauth-A2F');

        loginAZauth.style.display = 'block';

        AZauthConnectBTN.addEventListener('click', async () => {
            PopupLogin.openPopup({
                title: 'Connexion en cours...',
                content: 'Veuillez patienter...',
                color: 'var(--color)'
            });

            if (AZauthEmail.value == '' || AZauthPassword.value == '') {
                PopupLogin.openPopup({
                    title: 'Erreur',
                    content: 'Veuillez remplir tous les champs.',
                    options: true
                });
                return;
            }

            let AZauthConnect = await AZauthClient.login(AZauthEmail.value, AZauthPassword.value);

            if (AZauthConnect.error) {
                PopupLogin.openPopup({
                    title: 'Erreur',
                    content: AZauthConnect.message,
                    options: true
                });
                return;
            } else if (AZauthConnect.A2F) {
                loginAZauthA2F.style.display = 'block';
                loginAZauth.style.display = 'none';
                PopupLogin.closePopup();

                AZauthCancelA2F.addEventListener('click', () => {
                    loginAZauthA2F.style.display = 'none';
                    loginAZauth.style.display = 'block';
                });

                connectAZauthA2F.addEventListener('click', async () => {
                    PopupLogin.openPopup({
                        title: 'Connexion en cours...',
                        content: 'Veuillez patienter...',
                        color: 'var(--color)'
                    });

                    if (AZauthA2F.value == '') {
                        PopupLogin.openPopup({
                            title: 'Erreur',
                            content: 'Veuillez entrer le code A2F.',
                            options: true
                        });
                        return;
                    }

                    AZauthConnect = await AZauthClient.login(AZauthEmail.value, AZauthPassword.value, AZauthA2F.value);

                    if (AZauthConnect.error) {
                        PopupLogin.openPopup({
                            title: 'Erreur',
                            content: AZauthConnect.message,
                            options: true
                        });
                        return;
                    }

                    if (await this.saveData(AZauthConnect)) PopupLogin.closePopup();
                });
            } else if (!AZauthConnect.A2F) {
                if (await this.saveData(AZauthConnect)) PopupLogin.closePopup();
            }
        });
    }

    // Renvoie true si le compte est enregistré. Sinon, la fenêtre d'erreur reste ouverte et rien n'est écrit.
    async saveData(connectionData) {
        if (!connexionValide(connectionData)) {
            console.error('[Connexion] refusée :', connectionData?.errorType, connectionData?.error);
            new popup().openPopup({
                title: 'Connexion impossible',
                content: messageErreurConnexion(connectionData),
                options: true
            });
            return false;
        }
        let configClient = await this.db.readData('configClient');
        // Même compte connecté une seconde fois : on met à jour l'existant au lieu de créer un doublon.
        let existant = (await this.db.readAllData('accounts')).find(compte => compte.uuid === connectionData.uuid)
        let account
        if (existant) {
            await this.db.updateData('accounts', connectionData, existant.ID)
            account = connectionData
        } else {
            account = await this.db.createData('accounts', connectionData)
        }
        // Serveur injoignable : aucune instance à contrôler, le compte est quand même enregistré.
        let instancesList = await config.getInstanceList().catch(() => [])
        // Relu après l'appel réseau : l'accueil a pu y ranger autre chose entre-temps (envoi automatique).
        configClient = await this.db.readData('configClient');
        let instanceSelect = configClient.instance_select
        configClient.account_selected = account.ID;

        for (let instance of instancesList) {
            if (instance.whitelistActive) {
                let whitelist = instance.whitelist.find(whitelist => whitelist == account.name)
                if (whitelist !== account.name) {
                    if (instance.name == instanceSelect) {
                        let newInstanceSelect = instancesList.find(i => i.whitelistActive == false)
                        configClient.instance_select = newInstanceSelect?.name ?? null
                        if (newInstanceSelect) await setStatus(newInstanceSelect.status)
                    }
                }
            }
        }

        // setStatus (réseau) a pu être attendu dans la boucle : seules les deux clés concernées sont écrites,
        // sur l'entrée relue à cet instant, pour ne rien effacer de ce que l'accueil a rangé entre-temps.
        let instanceChoisie = configClient.instance_select
        await this.db.modifierData('configClient', actuel => {
            actuel.account_selected = account.ID;
            actuel.instance_select = instanceChoisie;
        });
        await addAccount(account);
        await accountSelect(account);
        // Le bouton « annuler » ne sert qu'à l'ajout depuis les paramètres : masqué une fois le compte enregistré.
        document.querySelector('.cancel-home').style.display = 'none'
        changePanel('home');
        return true;
    }
}
export default Login;
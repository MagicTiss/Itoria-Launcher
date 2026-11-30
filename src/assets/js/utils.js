/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */

const { ipcRenderer } = require('electron')
const { Status } = require('minecraft-java-core')
const fs = require('fs');
const pkg = require('../package.json');

import config from './utils/config.js';
import database from './utils/database.js';
import logger from './utils/logger.js';
import popup from './utils/popup.js';
import { skin2D } from './utils/skin.js';
import slider from './utils/slider.js';
import { escapeHTML } from './utils/html.js';

async function setBackground(theme) {
    if (typeof theme == 'undefined') {
        let databaseLauncher = new database();
        let configClient = await databaseLauncher.readData('configClient');
        theme = configClient?.launcher_config?.theme || "auto"
        theme = await ipcRenderer.invoke('is-dark-theme', theme).then(res => res)
    }
    let background
    let body = document.body;
    body.className = theme ? 'dark global' : 'light global';
    if (fs.existsSync(`${__dirname}/assets/images/background/easterEgg`) && Math.random() < 0.005) {
        let backgrounds = fs.readdirSync(`${__dirname}/assets/images/background/easterEgg`);
        let Background = backgrounds[Math.floor(Math.random() * backgrounds.length)];
        background = `url("./assets/images/background/easterEgg/${encodeURIComponent(Background)}")`;
    } else if (fs.existsSync(`${__dirname}/assets/images/background/${theme ? 'dark' : 'light'}`)) {
        let backgrounds = fs.readdirSync(`${__dirname}/assets/images/background/${theme ? 'dark' : 'light'}`);
        let Background = backgrounds[Math.floor(Math.random() * backgrounds.length)];
        background = `linear-gradient(#00000080, #00000080), url("./assets/images/background/${theme ? 'dark' : 'light'}/${encodeURIComponent(Background)}")`;
    }
    body.style.backgroundImage = background ? background : theme ? '#000' : '#fff';
    body.style.backgroundSize = 'cover';
}

async function changePanel(id) {
    let panel = document.querySelector(`.${id}`);
    let active = document.querySelector(`.active`)
    if (active) active.classList.toggle("active");
    panel.classList.add("active");
}

async function appdata() {
    return await ipcRenderer.invoke('appData').then(path => path)
}

async function addAccount(data) {
    let skin = false
    if (data?.profile?.skins[0]?.base64) skin = await new skin2D().creatHeadTexture(data.profile.skins[0].base64);
    let div = document.createElement("div");
    div.classList.add("account");
    div.id = data.ID;
    div.innerHTML = `
        <div class="profile-image" ${skin ? 'style="background-image: url(' + escapeHTML(skin) + ');"' : ''}></div>
        <div class="profile-infos">
            <div class="profile-pseudo">${escapeHTML(data.name)}</div>
            <div class="profile-uuid">${escapeHTML(data.uuid)}</div>
        </div>
        <div class="delete-profile" id="${escapeHTML(data.ID)}">
            <div class="icon-account-delete delete-profile-icon"></div>
        </div>
    `
    return document.querySelector('.accounts-list').appendChild(div);
}

async function accountSelect(data) {
    let account = document.getElementById(`${data.ID}`);
    let activeAccount = document.querySelector('.account-select')

    if (activeAccount) activeAccount.classList.toggle('account-select');
    account.classList.add('account-select');
    if (data?.profile?.skins[0]?.base64) headplayer(data.profile.skins[0].base64);
}

async function headplayer(skinBase64) {
    let skin = await new skin2D().creatHeadTexture(skinBase64);
    document.querySelector(".player-head").style.backgroundImage = `url(${skin})`;
}

// Numéro de la dernière demande : une réponse de ping en retard (instance changée entre-temps) est ignorée.
let statusRequest = 0;

function showStatus(text, online, players) {
    let statusServerElement = document.querySelector('.server-status-text')
    let playersElement = document.querySelector('.status-player-count')
    let playersOnline = document.querySelector('.status-player-count .player-count')
    statusServerElement.textContent = text
    statusServerElement.classList.toggle('red', !online)
    playersElement.classList.toggle('red', !online)
    playersOnline.textContent = players
}

// Affiche tout de suite le nom et « Connexion… », puis le résultat du ping quand il arrive.
// On peut ne pas l'attendre : l'interface n'est jamais bloquée par le ping.
async function setStatus(opt) {
    let request = ++statusRequest
    let nameServerElement = document.querySelector('.server-status-name')

    if (!opt) {
        showStatus('Fermé - 0 ms', false, '0')
        return
    }

    let { ip, port, nameServer } = opt
    nameServerElement.textContent = nameServer
    showStatus('Connexion…', true, '…')

    let statusServer = await new Status(ip, port).getStatus().then(res => res).catch(err => err);
    if (request !== statusRequest) return

    if (!statusServer.error) showStatus(`En ligne - ${statusServer.ms ? statusServer.ms : 0} ms`, true, statusServer.playersConnect ? statusServer.playersConnect : '0')
    else showStatus('Fermé - 0 ms', false, '0')
}


export {
    appdata as appdata,
    changePanel as changePanel,
    config as config,
    database as database,
    logger as logger,
    popup as popup,
    setBackground as setBackground,
    skin2D as skin2D,
    addAccount as addAccount,
    accountSelect as accountSelect,
    slider as Slider,
    pkg as pkg,
    setStatus as setStatus
}
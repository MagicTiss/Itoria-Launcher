/**
 * Itoria : les fenêtres du launcher ont accès à Node. Elles ne doivent jamais
 * charger autre chose que les pages locales du launcher, ni ouvrir de fenêtre.
 * Les liens https s'ouvrent dans le navigateur du joueur.
 */

"use strict";
const { shell } = require("electron");

function isHttps(url) {
    try {
        return new URL(url).protocol === "https:";
    } catch {
        return false;
    }
}

function protectWindow(window) {
    const contents = window.webContents;

    contents.setWindowOpenHandler(({ url }) => {
        if (isHttps(url)) shell.openExternal(url);
        return { action: "deny" };
    });

    const blockRemote = (event, url) => {
        if (!url.startsWith("file://")) event.preventDefault();
    };
    contents.on("will-navigate", blockRemote);
    contents.on("will-redirect", blockRemote);
    contents.on("will-attach-webview", event => event.preventDefault());
}

module.exports = { protectWindow };

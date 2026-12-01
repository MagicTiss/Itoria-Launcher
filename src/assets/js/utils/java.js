// Itoria : choix du Java téléchargé sur les Mac Apple Silicon. Partie sans DOM, testée avec node --test.
// Chargé par require() depuis le renderer (home.js).

// Minecraft fournit les bibliothèques natives Apple Silicon (LWJGL 3.3.1, macos-arm64) depuis la 1.19.
const PREMIERE_VERSION_ARM64 = [1, 19]

// Vrai si la version est une release « 1.x » ou « 1.x.y » au moins égale à 1.19.
// Une version illisible (snapshot, nom libre) renvoie faux : le Java Intel marche partout sous Rosetta.
function versionAvecNatifsArm64(version) {
    let morceaux = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(version ?? '').trim())
    if (!morceaux) return false
    let [majeure, mineure] = [Number(morceaux[1]), Number(morceaux[2])]
    if (majeure != PREMIERE_VERSION_ARM64[0]) return majeure > PREMIERE_VERSION_ARM64[0]
    return mineure >= PREMIERE_VERSION_ARM64[1]
}

// Choix du joueur dans Paramètres > Java (`java_config.mac_java`) : 'natif' (par défaut) ou 'intel'.
const CHOIX_JAVA_MAC = ['natif', 'intel']

// Ramène une valeur enregistrée à un choix connu : tout ce qui n'est pas 'intel' vaut 'natif'.
function choixJavaMac(valeur) {
    return valeur === 'intel' ? 'intel' : 'natif'
}

// Valeur de l'option `intelEnabledMac` de minecraft-java-core pour une version de Minecraft.
// Elle n'a d'effet que sur un Mac Apple Silicon : vrai = Java Intel (Rosetta), faux = Java natif arm64.
// 'intel' force Rosetta (secours si un mod pose problème) ; 'natif' prend le Java arm64 quand la version
// a ses natifs, sinon Intel. Remplace `launcher_config.intelEnabledMac` de Selvania (toujours vrai, sans interface).
function javaIntelSurMac(version, choix = 'natif') {
    if (choixJavaMac(choix) === 'intel') return true
    return !versionAvecNatifsArm64(version)
}

// Vrai sur un Mac Apple Silicon : le choix n'a de sens que là.
function estMacAppleSilicon(plateforme = process.platform, arch = require('os').arch()) {
    return plateforme === 'darwin' && arch === 'arm64'
}

module.exports = { CHOIX_JAVA_MAC, choixJavaMac, versionAvecNatifsArm64, javaIntelSurMac, estMacAppleSilicon }

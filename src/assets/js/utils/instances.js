// Itoria : liste des instances et choix de l'instance à lancer. Partie sans DOM, testée avec node --test.
// Chargé par require() depuis le renderer (config.js, home.js).

// Lit la liste des instances. Délai borné : sans lui, un serveur qui accepte la connexion sans répondre
// laisse l'appelant en attente sans fin (node-fetch n'a aucun délai par défaut).
async function chargerInstances(url, { fetchImpl = require('node-fetch'), delaiMs = 10000 } = {}) {
    let minuterie
    let instances
    try {
        // La course couvre aussi un fetch qui ignorerait l'option timeout, et la lecture du corps.
        let delai = new Promise((_, rejeter) => {
            minuterie = setTimeout(() => rejeter(Object.assign(new Error('délai dépassé'), { code: 'ETIMEDOUT' })), delaiMs)
        })
        let lecture = (async () => {
            let res = await fetchImpl(url, { timeout: delaiMs })
            if (!res.ok) throw new Error(res.statusText)
            return await res.json()
        })()
        lecture.catch(() => { })
        instances = await Promise.race([lecture, delai])
    } catch (error) {
        // Une erreur levée, pas une valeur : sinon l'appelant la prend pour une liste d'instances.
        throw { error: { code: error?.code ?? error?.message, message: 'server not accessible' } }
    } finally {
        clearTimeout(minuterie)
    }
    if (!instances || typeof instances !== 'object') throw { error: { message: 'server not accessible' } }
    return Object.values(instances)
}

// Vrai si le compte peut lancer l'instance : pas de whitelist, ou son nom y figure.
function instanceAutorisee(instance, compte) {
    if (!instance) return false
    if (!instance.whitelistActive) return true
    if (compte === undefined || compte === null || compte === '') return false
    return Array.isArray(instance.whitelist) && instance.whitelist.some(nom => nom == compte)
}

// Instance à lancer. `memoire` est le choix fait dans le carrousel, `base` la valeur enregistrée
// (que Paramètres et Connexion corrigent quand le compte change). Ordre : le choix du carrousel s'il est
// permis au compte, sinon la valeur en base si elle l'est, sinon la première instance sans whitelist.
// Renvoie { instance, source } ou null si la liste n'offre rien.
function choisirInstance(liste, { memoire, base, compte } = {}) {
    if (!Array.isArray(liste)) return null
    let trouver = nom => (nom === undefined || nom === null) ? undefined : liste.find(instance => instance && instance.name == nom)
    let enMemoire = trouver(memoire)
    if (instanceAutorisee(enMemoire, compte)) return { instance: enMemoire, source: 'memoire' }
    let enBase = trouver(base)
    if (instanceAutorisee(enBase, compte)) return { instance: enBase, source: 'base' }
    let defaut = liste.find(instance => instance && !instance.whitelistActive)
    return defaut ? { instance: defaut, source: 'defaut' } : null
}

module.exports = { chargerInstances, instanceAutorisee, choisirInstance }

// Itoria : question posée une seule fois, « Envoyer les journaux automatiquement ? ».
// Trois réponses : « Toujours », « Après un plantage », « Jamais ». Fermer sans choisir (Échap, croix) ne
// répond pas : la question reviendra après la partie suivante. Aucun bouton n'est mis en avant ni choisi
// d'avance. Le texte est fixe (home.html) : rien de variable n'est écrit ici.
// Comme la fenêtre de signalement : affichage par l'attribut `hidden`, écouteurs posés une seule fois.
const { choixValide } = require('./assets/js/utils/rapport-auto.js')

export default class FenetreAccord {
    constructor() {
        this.ouverte = false
        this.resoudre = null
        this.fond = document.querySelector('.accord-fond')
        this.carte = this.fond.querySelector('.accord-carte')

        this.fond.addEventListener('click', e => {
            let bouton = e.target.closest('.accord-choix')
            if (bouton && choixValide(bouton.dataset.choix)) return this.fermer(bouton.dataset.choix)
            if (e.target.closest('.accord-croix')) this.fermer(null)
        })
        document.addEventListener('keydown', e => {
            if (!this.ouverte) return
            if (e.key === 'Escape') {
                e.preventDefault()
                this.fermer(null)
            } else if (e.key === 'Tab') {
                this.garderFocus(e)
            }
        })
    }

    // Tab et Maj+Tab tournent dans la fenêtre, sans aller sur l'accueil caché derrière.
    garderFocus(e) {
        let cibles = [...this.carte.querySelectorAll('button:not([disabled])')]
        if (!cibles.length) return
        let premier = cibles[0]
        let dernier = cibles[cibles.length - 1]
        let actif = document.activeElement
        if (!this.carte.contains(actif) || actif === this.carte) {
            e.preventDefault()
            ; (e.shiftKey ? dernier : premier).focus()
        } else if (e.shiftKey && actif === premier) {
            e.preventDefault()
            dernier.focus()
        } else if (!e.shiftKey && actif === dernier) {
            e.preventDefault()
            premier.focus()
        }
    }

    // Affiche la question. La promesse rend 'toujours', 'plantage' ou 'jamais', ou null si le joueur a fermé
    // sans choisir (ou si la question était déjà affichée).
    demander() {
        if (this.ouverte) return Promise.resolve(null)
        this.ouverte = true
        this.focusAvant = document.activeElement
        this.fond.hidden = false
        this.carte.scrollTop = 0
        // Le focus va sur la fenêtre elle-même, pas sur un bouton : Entrée ne choisit rien par accident.
        this.carte.focus()
        return new Promise(resoudre => { this.resoudre = resoudre })
    }

    fermer(choix) {
        if (!this.ouverte) return
        this.ouverte = false
        this.fond.hidden = true
        let resoudre = this.resoudre
        this.resoudre = null
        this.focusAvant?.focus?.()
        resoudre?.(choixValide(choix) ? choix : null)
    }
}

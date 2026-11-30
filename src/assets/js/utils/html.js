/**
 * Itoria : affichage sûr des textes venus du réseau (news, config, erreurs, noms).
 * Les fenêtres ont accès à Node : tout HTML distant doit passer par ici.
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Texte brut → HTML inerte (contenu ou valeur d'attribut).
export function escapeHTML(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, c => ESCAPES[c]);
}

// Balises de mise en forme gardées dans les news et messages ; le reste est réduit à son texte.
const ALLOWED_TAGS = new Set([
    'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SPAN', 'DIV', 'SMALL',
    'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'CODE', 'PRE', 'HR', 'A', 'IMG'
]);
// Balises supprimées avec leur contenu.
const DROPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'META', 'LINK', 'BASE', 'TEMPLATE', 'SVG', 'MATH', 'NOSCRIPT', 'FRAME', 'FRAMESET']);

export function isSafeExternalURL(url) {
    try {
        return new URL(url).protocol === 'https:';
    } catch {
        return false;
    }
}

function isSafeImageURL(url) {
    try {
        let protocol = new URL(url).protocol;
        return protocol === 'https:' || protocol === 'data:';
    } catch {
        return false;
    }
}

function cleanNode(node) {
    for (let child of [...node.childNodes]) {
        if (child.nodeType === Node.TEXT_NODE) continue;
        if (child.nodeType !== Node.ELEMENT_NODE || DROPPED_TAGS.has(child.tagName)) {
            child.remove();
            continue;
        }
        if (!ALLOWED_TAGS.has(child.tagName)) {
            cleanNode(child);
            child.replaceWith(...child.childNodes);
            continue;
        }
        let href = child.getAttribute('href');
        let src = child.getAttribute('src');
        for (let attr of [...child.attributes]) child.removeAttribute(attr.name);
        if (child.tagName === 'A') {
            // Jamais de navigation dans la fenêtre : le clic est géré par openExternalLink().
            if (href && isSafeExternalURL(href)) {
                child.setAttribute('data-url', href);
                child.setAttribute('class', 'external-link');
            }
        } else if (child.tagName === 'IMG') {
            if (src && isSafeImageURL(src)) child.setAttribute('src', src);
            else { child.remove(); continue; }
        }
        cleanNode(child);
    }
}

// HTML distant → HTML limité à la mise en forme, sans script, style, lien actif ni formulaire.
export function sanitizeHTML(html) {
    if (html === null || html === undefined) return '';
    let template = document.createElement('template');
    template.innerHTML = String(html);
    cleanNode(template.content);
    let wrapper = document.createElement('div');
    wrapper.appendChild(template.content);
    return wrapper.innerHTML;
}

// Ouvre dans le navigateur un lien nettoyé (data-url), en https seulement.
export function openExternalLink(event) {
    let link = event.target.closest?.('.external-link');
    if (!link) return;
    event.preventDefault();
    let url = link.dataset.url;
    if (isSafeExternalURL(url)) require('electron').shell.openExternal(url);
}

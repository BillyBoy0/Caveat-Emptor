// Caveat Emptor, © 2026 Cyril Neau. Licence GNU GPL v3 uniquement : https://www.gnu.org/licenses/gpl-3.0.html
// Plugin Amazon : va lire la fiche du même produit sur Amazon Allemagne, Italie et Espagne, pour comparer
// le prix livraison en France comprise (demandé par Cyril le 2026-11-21).
// Ces trois sites reconnaissent seuls un visiteur situé en France et affichent le vrai prix de livraison
// jusque chez lui. Les Pays-Bas et la Belgique, non (ils affichent leur livraison locale), le Royaume-Uni
// ajoute la douane, et les pays lointains ne livrent pas vraiment : ils sont écartés.
// Les demandes partent sans cookies : la fiche lue est celle d'un visiteur anonyme, situé d'après son adresse IP.
// Rien ne part ailleurs que chez Amazon. Ce fichier tourne à part de la page, car seul lui a le droit
// de lire amazon.de, amazon.it et amazon.es.
'use strict';

const SITES = { de: 'https://www.amazon.de', it: 'https://www.amazon.it', es: 'https://www.amazon.es' };

// Ce qu'on lit, dans l'ordre où la page l'envoie : le pays de livraison (tout en haut), la livraison de
// l'offre principale (encadré d'achat), puis le prix (colonne du milieu). Dès que le prix est arrivé, on arrête
// de télécharger : la suite de la page (3 Mo en tout) ne sert pas.
const PAYS = /id="glow-ingress-line2"[^>]*>([^<]*)</;
const LIVRAISON = /<[^>]*data-csa-c-content-id="DEXUnifiedCXPDM"[^>]*>/;
const PRIX = /id="apex-pricetopay-accessibility-label"[^>]*>([^<]*)</;

const texteBrut = (t) => (t || '').replace(/&nbsp;|&#160;/g, ' ').replace(/&euro;/g, '€').replace(/\s+/g, ' ').trim();

// Renvoie le texte brut du pays, de la livraison et du prix ; tri.js les lit et compare (un seul endroit pour lire
// les prix, qu'Amazon écrit à l'allemande, à l'italienne ou à l'anglaise selon la langue du navigateur).
// En cas d'échec, renvoie { erreur } avec la raison : elle reste dans la mémoire de l'onglet, pour comprendre
// après coup pourquoi un site n'a pas été comparé.
async function lireFiche(base, asin) {
  const arret = new AbortController();
  const minuterie = setTimeout(() => arret.abort(), 10000);
  try {
    const r = await fetch(`${base}/dp/${asin}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: arret.signal });
    if (!r.ok || !r.body) return { erreur: `statut ${r.status}` };
    const lecteur = r.body.getReader();
    const decodeur = new TextDecoder();
    let html = '';
    for (;;) {
      const { done, value } = await lecteur.read();
      if (value) html += decodeur.decode(value, { stream: true });
      if (done || PRIX.test(html)) break;
    }
    lecteur.cancel().catch(() => {});
    const prix = (html.match(PRIX) || [])[1];
    if (!prix) { // produit pas vendu là-bas, ou page de contrôle anti-robots : le titre de la page le dit
      const titre = texteBrut((html.match(/<title[^>]*>([^<]*)/) || [])[1]).slice(0, 80);
      return { erreur: `sans prix (statut ${r.status}, ${html.length} caractères, titre « ${titre} »)` };
    }
    const balise = (html.match(LIVRAISON) || [''])[0];
    return {
      pays: texteBrut((html.match(PAYS) || [])[1]),
      livraison: texteBrut((balise.match(/data-csa-c-delivery-price="([^"]*)"/) || [])[1]),
      prix: texteBrut(prix),
    };
  } catch (e) {
    return { erreur: e?.name === 'AbortError' ? 'délai dépassé (10 s)' : `${e?.name || 'erreur'} : ${e?.message || e}` };
  } finally {
    clearTimeout(minuterie);
    arret.abort();
  }
}

async function comparer(asin) {
  const paires = await Promise.all(Object.entries(SITES).map(async ([pays, base]) => [pays, await lireFiche(base, asin)]));
  return Object.fromEntries(paires);
}

// Mémoire de l'extension (2026-11-22) : le carnet de session de Chrome est réservé par défaut à ce fichier. On l'ouvre aussi
// à tri.js, qui y range ses notes hors de portée des pages d'Amazon (les pages elles-mêmes n'y ont jamais accès).
// Ce réglage se perd à la fermeture de Chrome : il est refait à chaque réveil de ce fichier, au démarrage de Chrome,
// et à la demande de tri.js s'il arrive trop tôt.
const ouvrirMemoire = () => chrome.storage?.session?.setAccessLevel?.({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }).catch(() => {});
if (globalThis.chrome?.runtime) {
  ouvrirMemoire();
  chrome.runtime.onStartup.addListener(ouvrirMemoire);
  chrome.runtime.onInstalled.addListener(ouvrirMemoire);
  chrome.runtime.onMessage.addListener((message, envoyeur, repondre) => {
    if (message?.type !== 'ouvrir-memoire' || envoyeur.id !== chrome.runtime.id) return;
    Promise.resolve(ouvrirMemoire()).then(() => repondre(true));
    return true;
  });
}

if (globalThis.chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, envoyeur, repondre) => {
    if (message?.type !== 'autres-amazon' || !/^[A-Z0-9]{10}$/.test(message.asin || '')) return;
    if (envoyeur.id !== chrome.runtime.id || !(envoyeur.url || '').startsWith('https://www.amazon.fr/')) return;
    comparer(message.asin).then(repondre, () => repondre(null));
    return true; // la réponse arrive plus tard
  });
}

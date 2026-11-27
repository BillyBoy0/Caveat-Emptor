// Caveat Emptor (ex-Plugin Amazon), v0.8 : sur amazon.fr, trie les recherches par moyenne des commentaires client, retire les annonces,
// les fausses réductions et les mentions qui poussent à acheter (choix validés par Cyril le 2026-11-21).
// Sur la fiche, compare aussi le prix avec Amazon Allemagne, Italie et Espagne, livraison comprise (comparer.js).
// Au panier et au paiement (v0.8, 2026-11-22) : refuse la page Prime, retire le crédit, le compte à rebours et les badges.
// v0.9 (2026-11-26) : encart Prime du panier et articles mis de côté nettoyés.
// Suite (2026-11-27) : logo détouré, courbe Keepa complète dans le bandeau, ligne Europe qui se tait sans prix lu.
// v0.10 (2026-11-27) : courbe Keepa plus haute, avec leur légende et leur logo, et une règle orange qui suit la souris.
// Règles du tri (rapport de recherche du 2026-11-20) :
//  - n'agir que si l'adresse ne porte aucun tri, c'est-à-dire tant que personne n'a choisi ;
//  - recharger avec location.replace, pour que « Retour » ne ramène pas sur la page non triée ;
//  - retenir, par onglet et par recherche, tout tri choisi à la main.
(() => {
  'use strict';

  const PARAM = 's';
  // « Moyenne des commentaires client » (choisi le 2026-11-21 : sur 8 recherches, annonces retirées, 97 % de résultats
  // pertinents contre 86 % pour « Mis en avant » et 70 % pour « Meilleures ventes », et presque pas de marques Amazon).
  const TRI = 'review-rank';
  const estRecherche = (u) => /^\/s(\/|$)/.test(u.pathname);
  const cleDe = (u) => (u.searchParams.get('k') || u.searchParams.get('rh') || '').trim().toLowerCase() || 'recherche';

  // Mémoire de l'extension, rangée dans Chrome, hors de portée des pages d'Amazon (Cyril, 2026-11-22 : avant, elle était
  // dans la mémoire d'amazon.fr, que les scripts d'Amazon peuvent lire). Deux carnets : « session » s'efface à la fermeture
  // de Chrome, « local » reste. Lus une fois au chargement de la page, puis tenus à jour ici et dans Chrome.
  // Jamais rien d'envoyé ailleurs.
  const memoire = { session: {}, local: {} };
  let sessionOk = false; // faux si le carnet de session n'a pas pu être ouvert : les garde-fous s'abstiennent alors d'agir
  const carnet = (c) => { try { return globalThis.chrome?.runtime?.id ? chrome.storage[c] : null; } catch { return null; } };
  const ranger = (c, objet) => { try { return carnet(c)?.set(objet).catch(() => {}) || Promise.resolve(); } catch { return Promise.resolve(); } };
  const lire = (nom) => memoire.session[nom] ?? null;
  const ecrire = (nom, v) => { memoire.session[nom] = String(v); return ranger('session', { [nom]: String(v) }); };
  const lireLocal = (nom) => memoire.local[nom] ?? null;
  const ecrireLocal = (nom, v) => { memoire.local[nom] = v; return ranger('local', { [nom]: v }); };
  const oublierLocal = (nom) => { delete memoire.local[nom]; try { carnet('local')?.remove(nom).catch(() => {}); } catch { /* rien */ } };

  async function chargerMemoire() {
    try { memoire.local = (await carnet('local')?.get(null)) || {}; } catch { /* extension rechargée : carnet vide */ }
    try {
      memoire.session = await carnet('session').get(null);
      sessionOk = true;
    } catch {
      // Juste après le démarrage de Chrome, ce carnet n'est pas encore ouvert aux pages : on réveille comparer.js, qui l'ouvre.
      try {
        await chrome.runtime.sendMessage({ type: 'ouvrir-memoire' });
        memoire.session = await carnet('session').get(null);
        sessionOk = true;
      } catch { /* tant pis : rien n'est retenu sur cette page */ }
    }
    // Notes laissées dans la mémoire d'amazon.fr par les versions précédentes : effacées.
    for (const nom of ['sessionStorage', 'localStorage']) {
      try {
        const s = globalThis[nom];
        for (const k of Object.keys(s)) if (k.startsWith('pluginAmazon:')) s.removeItem(k);
      } catch { /* stockage bloqué */ }
    }
  }

  // ---------- Le tri ----------

  // Comparer les noms de paramètres, jamais le texte brut (le « ds= » d'Amazon contient « s= »).
  function triDansAdresse(u) {
    for (const [nom, valeur] of u.searchParams) if (nom.toLowerCase() === PARAM) return valeur;
    return null;
  }

  function verifier() {
    const u = new URL(location.href);
    if (!estRecherche(u)) return;
    const cle = cleDe(u);
    // Sans mémoire, le garde-fou ci-dessous ne tiendrait pas d'une page à l'autre : on ne pose alors aucun tri.
    if (sessionOk && triDansAdresse(u) === null && !lire('choix:' + cle)) {
      // Garde-fou : si Amazon a retiré notre tri juste après qu'on l'a posé, on n'insiste pas (pas de boucle).
      const dernier = Number(lire('impose:' + cle)) || 0;
      if (Date.now() - dernier >= 15000) {
        u.searchParams.set(PARAM, TRI);
        ecrire('impose:' + cle, Date.now()).then(() => location.replace(u.href)); // rangé avant de recharger
        return;
      }
    }
    quandPret(nettoyer);
  }

  // Un autre tri choisi dans le menu d'Amazon est retenu pour cette recherche, dans cet onglet.
  document.addEventListener('click', (e) => {
    const lien = e.target instanceof Element ? e.target.closest('a[id^="s-result-sort-select_"]') : null;
    if (lien && !/moyenne des commentaires/i.test(lien.textContent || '')) ecrire('choix:' + cleDe(new URL(location.href)), 'manuel');
  }, true);
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el instanceof HTMLSelectElement && el.id === 's-result-sort-select' && el.value !== TRI) {
      ecrire('choix:' + cleDe(new URL(location.href)), 'manuel');
    }
  }, true);

  // Amazon change de tri sans recharger la page : on surveille l'adresse.
  let derniereAdresse = location.href;
  setInterval(() => {
    if (location.href !== derniereAdresse) { derniereAdresse = location.href; verifier(); }
  }, 400);
  addEventListener('pageshow', (e) => { if (e.persisted) verifier(); });

  function quandPret(fn) {
    if (document.body) fn();
    else document.addEventListener('DOMContentLoaded', fn, { once: true });
  }

  // ---------- Le nettoyage des résultats ----------
  // Un élément retiré reçoit data-plugin-amazon="cache" ; amazon.css le masque.

  const cacher = (el) => { if (el && !el.hasAttribute('data-plugin-amazon')) el.setAttribute('data-plugin-amazon', 'cache'); };

  const estFiche = (u) => /\/(dp|gp\/product)\//.test(u.pathname);
  const estPanier = (u) => /^\/(gp\/cart|cart)(\/|$)/.test(u.pathname);

  // Bannière des cookies : refusée d'office (Cyril, 2026-11-22). Amazon ne garde alors que ses cookies nécessaires
  // (session, panier, langue, anti-robots) ; ses cookies publicitaires ne sont posés qu'après un accord.
  // Un seul clic par page, et seulement sur le bouton qui dit « Refuser ».
  let cookiesRefuses = false;
  async function refuserCookies() {
    if (cookiesRefuses) return;
    const refuser = document.querySelector('#sp-cc-rejectall-link');
    if (!refuser || refuser.offsetWidth === 0 || !/^\s*Refuser/i.test(refuser.value || refuser.textContent || '')) return;
    cookiesRefuses = true;
    // Le refus recharge la page. S'il n'est pas retenu (cookies bloqués), la bannière reviendrait à chaque page :
    // au plus deux refus automatiques en dix minutes, et aucun si la mémoire de l'extension ne fonctionne pas.
    // Le compteur est rangé avant le clic, pour survivre au rechargement.
    if (!sessionOk) return;
    const deja = combienDeFois('refusCookies', 10 * 60 * 1000);
    if (deja >= 2) return;
    await ecrire('refusCookies', JSON.stringify({ n: deja + 1, t: Date.now() }));
    refuser.click();
  }

  // Nombre d'actions automatiques déjà faites dans le délai donné (garde-fous contre les boucles).
  function combienDeFois(nom, delai) {
    try {
      const memo = JSON.parse(lire(nom) || 'null');
      return memo && Date.now() - memo.t < delai ? memo.n : 0;
    } catch { return 0; }
  }

  // ---------- Cookies publicitaires déjà acceptés ----------
  // Demandé par Cyril le 2026-11-22 : la plupart des gens ont déjà accepté les cookies, et la bannière d'Amazon ne revient
  // plus. Au premier passage de la journée sur amazon.fr, l'extension lit la page des préférences d'Amazon (/cookieprefs) ;
  // si la pub y est activée, elle compte les sociétés publicitaires cochées (/cookieprefs/partners, 129 en novembre 2026).
  // Un bandeau bleu collé en bas propose alors de tout refuser. « Non » : plus rien pendant 30 jours.
  // Tout reste chez Amazon, et rien n'est lu tant que la personne ne va pas sur amazon.fr.
  const PREFS_COOKIES = '/cookieprefs';
  const REGLAGES_PUB = ['ADVERTISING', 'amazon-ads-systems-switch', 'third-parties-switch'];
  const JOUR = 24 * 60 * 60 * 1000;
  let cookiesPubVus = false;
  let prefsVues = false;

  function cookiesPublicitaires() {
    if (location.pathname.startsWith(PREFS_COOKIES)) return refuserSurPagePrefs();
    if (cookiesPubVus || window.top !== window || /^\/(checkout|ap|gp\/buy)\//.test(location.pathname)) return;
    cookiesPubVus = true;
    verifierCookiesPub();
  }

  // Page des préférences, lue jusqu'aux trois réglages seulement (environ 160 Ko sur 300) : le formulaire est au-dessus.
  async function lirePrefs() {
    const r = await fetch(location.origin + PREFS_COOKIES, { credentials: 'include' });
    if (!r.ok || !r.body) return null;
    const lecteur = r.body.getReader();
    const decodeur = new TextDecoder();
    let html = '';
    for (;;) {
      const { done, value } = await lecteur.read();
      if (value) html += decodeur.decode(value, { stream: true });
      if (done || /<input[^>]*name="third-parties-switch"[^>]*>/.test(html)) break;
    }
    lecteur.cancel().catch(() => {});
    return new DOMParser().parseFromString(html, 'text/html');
  }
  const reglagesActifs = (doc) => REGLAGES_PUB.filter((n) => doc?.querySelector(`input[name="${n}"]`)?.value === 'on');

  // Sociétés publicitaires tierces cochées (une paire de boutons « Activé / Désactivé » par société).
  async function compterSocietes() {
    const r = await fetch(location.origin + PREFS_COOKIES + '/partners', { credentials: 'include' });
    if (!r.ok) return 0;
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    return doc.querySelectorAll('input[type="radio"][name^="c-"][value="on"]:checked').length;
  }

  async function verifierCookiesPub() {
    const non = lireLocal('cookiesNon');
    if (non && Date.now() - non < 30 * JOUR) return;
    let etat = lireLocal('cookiesPub');
    if (!etat || Date.now() - etat.t > JOUR) {
      try {
        const actifs = reglagesActifs(await lirePrefs());
        const n = actifs.includes('third-parties-switch') ? await compterSocietes() : 0;
        etat = { t: Date.now(), actif: actifs.length > 0, n };
        ecrireLocal('cookiesPub', etat);
      } catch { return; } // page des préférences illisible : on ne propose rien
    }
    if (etat.actif) afficherBandeauCookies(etat.n);
  }

  // « Oui » : l'extension envoie elle-même le formulaire d'Amazon avec « Tout refuser », puis relit la page pour vérifier.
  async function refuserEnArrierePlan() {
    try {
      const form = (await lirePrefs())?.querySelector('#cmp-dma-form');
      const bouton = form && [...form.querySelectorAll('input[type="submit"]')]
        .find((b) => /^(rejectAllPrefs|rejectOrSave)$/.test(b.name) && /refuser/i.test(b.value));
      if (!bouton) return false;
      const donnees = new URLSearchParams();
      for (const el of form.querySelectorAll('input')) {
        if (!el.name || el.type === 'submit' || ((el.type === 'radio' || el.type === 'checkbox') && !el.checked)) continue;
        donnees.append(el.name, REGLAGES_PUB.includes(el.name) ? 'off' : el.value);
      }
      donnees.append(bouton.name, bouton.value);
      await fetch(location.origin + (form.getAttribute('action') || PREFS_COOKIES), { method: 'POST', credentials: 'include', body: donnees });
      return reglagesActifs(await lirePrefs()).length === 0;
    } catch { return false; }
  }

  // Si l'envoi en arrière-plan échoue, on ouvre la page des préférences avec une marque : l'extension y clique « Tout refuser ».
  function refuserSurPagePrefs() {
    if (!prefsVues) { prefsVues = true; oublierLocal('cookiesPub'); } // la personne y change peut-être ses réglages
    if (location.hash !== '#caveat-refuser') return;
    const bouton = [...document.querySelectorAll('#cmp-dma-form input[type="submit"]')]
      .find((b) => /^(rejectAllPrefs|rejectOrSave)$/.test(b.name) && /refuser/i.test(b.value));
    if (!bouton) return;
    history.replaceState(null, '', location.pathname + location.search); // un seul clic
    bouton.click();
  }

  // Bandeau collé en bas (Cyril : bleu, boutons blancs, avec le logo).
  function afficherBandeauCookies(n) {
    if (document.querySelector('caveat-cookies')) return;
    const hote = document.createElement('caveat-cookies');
    const ombre = hote.attachShadow({ mode: 'closed' });
    const qui = n > 0 ? `Vos cookies sont activés sur ${n} compagnie${n > 1 ? 's' : ''} publicitaire${n > 1 ? 's' : ''}.` : 'Vos cookies publicitaires Amazon sont activés.';
    ombre.innerHTML = `
      <style>
        :host { all: initial; position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483647; }
        .bandeau { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 10px 16px; padding: 10px 20px;
                   background: #005ce6; color: #fff; font: 15px/1.4 "Amazon Ember", Arial, sans-serif; box-shadow: 0 -2px 10px rgba(0, 0, 0, .25); }
        img { width: 36px; height: 36px; flex: none; }
        .boutons { display: flex; gap: 10px; }
        button { all: unset; cursor: pointer; padding: 7px 22px; border-radius: 100px; background: #fff; color: #005ce6;
                 font: 700 15px/1.2 "Amazon Ember", Arial, sans-serif; }
        button:hover { background: #e6efff; }
        button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
        [hidden] { display: none !important; }
      </style>
      <div class="bandeau" role="region" aria-label="Caveat Emptor">
        <img src="${LOGO}" alt="Caveat Emptor">
        <span class="texte"></span>
        <span class="boutons"><button class="oui">Oui</button><button class="non">Non</button></span>
      </div>`;
    const texte = ombre.querySelector('.texte');
    const boutons = ombre.querySelector('.boutons');
    texte.textContent = qui + ' Voulez-vous que je les désactive ?';
    ombre.querySelector('.oui').addEventListener('click', async () => {
      boutons.hidden = true;
      texte.textContent = 'Je désactive vos cookies publicitaires…';
      if (await refuserEnArrierePlan()) {
        ecrireLocal('cookiesPub', { t: Date.now(), actif: false, n: 0 });
        texte.textContent = 'C\'est fait : vos cookies publicitaires sont désactivés.';
        setTimeout(() => hote.remove(), 4000);
      } else {
        location.href = location.origin + PREFS_COOKIES + '#caveat-refuser';
      }
    });
    ombre.querySelector('.non').addEventListener('click', () => { ecrireLocal('cookiesNon', Date.now()); hote.remove(); });
    document.body.append(hote);
  }

  function nettoyer() {
    if (!document.body) return;
    refuserCookies();
    cookiesPublicitaires();
    const u = new URL(location.href);
    if (estPagePrime(u)) return passerPagePrime();
    document.documentElement.removeAttribute('data-caveat-prime');
    if (estFiche(u)) { nettoyerFiche(); return retirerRelances(); }
    if (estPanier(u)) { retirerSponsorises(); nettoyerPanier(); return retirerRelances(); }
    if (estPaiement(u)) return nettoyerPaiement();
    if (!estRecherche(u)) return;
    retirerRelances();
    const zone = document.querySelector('.s-main-slot');
    if (!zone) return;
    retirerAnnonces(zone);
    retirerEncarts(zone);
    for (const carte of zone.querySelectorAll('[data-component-type="s-search-result"]')) nettoyerCarte(carte);
    descendreSignales(zone);
  }

  // Les produits signalés (drapeau rouge) passent en bas de la page, après les autres résultats,
  // dans leur ordre d'origine. Seulement dans la page affichée : Amazon charge les pages suivantes à part.
  // Une fois rangés, rien ne bouge plus, donc pas de boucle avec l'observateur.
  function descendreSignales(zone) {
    const cartes = [...zone.querySelectorAll(':scope > [data-component-type="s-search-result"]')];
    const sains = cartes.filter((c) => !c.hasAttribute('data-plugin-amazon-signale'));
    const dernier = sains[sains.length - 1];
    if (!dernier) return;
    const signales = cartes.filter((c) => c.hasAttribute('data-plugin-amazon-signale'));
    if (!signales.some((c) => dernier.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_PRECEDING)) return;
    let ancre = dernier;
    for (const c of signales) { ancre.after(c); ancre = c; }
  }

  // Encarts « Sponsorisé » sans identifiant connu (lots « achetés ensemble », images de marque, carrousels du panier…) :
  // on retire le bloc qui les porte, jamais celui du produit ou du panier lui-même.
  const ESSENTIEL = '#productTitle, #add-to-cart-button, #buy-now-button, #corePriceDisplay_desktop_feature_div, #sc-active-cart, #sc-buy-box, #sw-atc-buy-box';
  function retirerSponsorises() {
    const page = document.querySelector('#dp') || document.body;
    const mentions = document.evaluate(".//*[normalize-space(text())='Sponsorisé']", page, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < mentions.snapshotLength; i++) {
      const bloc = mentions.snapshotItem(i).closest('[data-cel-widget]');
      if (bloc && bloc.offsetHeight < 1200 && !bloc.querySelector(ESSENTIEL)) cacher(bloc);
    }
  }

  // Relances pour acheter autre chose, sur la fiche, la fenêtre « Ajouté au panier » et le panier :
  // « Fréquemment achetés ensemble », « ont également acheté », « Meilleures ventes dans cette catégorie »…
  // Leurs prix gardent en plus les fausses réductions. On garde l'historique, qui ne montre que ce qu'on a déjà vu.
  const HISTORIQUE = /Reprenez là où|Derniers articles (vus|consultés)/i;
  function retirerRelances() {
    for (const bloc of document.querySelectorAll('[id^="sims-simsContainer"], [id^="sims-productBundle"], [id^="sims-discoveryAndInspiration"], #smart-wagon-recommendations-atf, #smart-wagon-recommendations-btf')) cacher(bloc);
    // Amazon pose data-cel-widget après coup, en recopiant cel_widget_id : on lit les deux, sinon un encart arrivé
    // avant son attribut passe entre les mailles (« Offres sur vos articles favoris » vu dans le panier, 2026-11-27).
    for (const bloc of document.querySelectorAll('[data-cel-widget^="p13n-desktop-carousel"], [data-cel-widget^="p13n-desktop-list"], [cel_widget_id^="p13n-desktop-carousel"], [cel_widget_id^="p13n-desktop-list"]')) {
      if (bloc.hasAttribute('data-plugin-amazon')) continue;
      const titre = bloc.querySelector('h1, h2, h3, .a-carousel-heading')?.textContent || '';
      if (titre && !HISTORIQUE.test(titre)) cacher(bloc); // sans titre, le carrousel n'est pas fini de charger : on repassera
      else if (titre) nettoyerHistorique(bloc);
    }
    // Dans le panier, le cadre de la colonne de droite resterait vide une fois sa liste retirée.
    const cadre = document.querySelector('#cart-item-recs');
    if (cadre && cadre.querySelector('[data-plugin-amazon]') && !(cadre.innerText || '').trim()) cacher(cadre);
  }

  // Cartes de l'historique gardé (« Derniers articles vus », « Reprenez là où… ») : leurs prix suivent la règle des
  // réductions, et « #1 Meilleure vente » part (demandé par Cyril le 2026-11-22). Leurs classes portent un suffixe
  // qui change d'une version d'Amazon à l'autre (« _cDEzb_apex-savings-percent_nsC2Z ») : on les repère par leur début.
  function nettoyerHistorique(bloc) {
    for (const carte of bloc.querySelectorAll('[data-asin]:not([data-asin=""]), [data-csa-c-item-type="asin"], li.a-carousel-card')) {
      const prix = enNombre(carte.querySelector('.a-price:not(.a-text-price) .a-offscreen')?.textContent);
      let vraieBaisse = false;
      for (const barre of carte.querySelectorAll('.a-text-strike, .a-price.a-text-price')) {
        const rangee = barre.closest('.a-row');
        const ligne = rangee && !rangee.querySelector('.a-price:not(.a-text-price)') ? rangee : barre.parentElement;
        const avant = enNombre(barre.querySelector('.a-offscreen')?.textContent || barre.textContent);
        if (/plus bas/i.test(ligne.textContent || '') && prix !== null && avant !== null && prix < avant) vraieBaisse = true;
        else cacher(ligne);
      }
      if (!vraieBaisse) {
        for (const el of carte.querySelectorAll('[class*="apex-savings-percent"], [class*="savingsRioCompliantBadgeWrapper"], .a-badge[data-a-badge-type="deal"]')) cacher(el);
      }
      for (const el of carte.querySelectorAll('[class*="_best-seller_"]')) cacher(el.closest('[class*="badge-container"]') || el);
    }
  }

  // Annonces : classe AdHolder (fiches, bannières de marque), et blocs portant la mention « Sponsorisé ».
  function retirerAnnonces(zone) {
    for (const el of zone.querySelectorAll('.AdHolder')) cacher(el.closest('.s-result-item') || el);
    const mentions = document.evaluate(".//*[normalize-space(text())='Sponsorisé']", zone, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < mentions.snapshotLength; i++) cacher(mentions.snapshotItem(i).closest('.s-result-item'));
  }

  // Carrousels glissés entre les résultats (« Bonnes évaluations », vidéos, recommandations…).
  // On garde l'en-tête « Résultats », la pagination, l'aide et les « Recherches associées ».
  const A_GARDER = /MESSAGING|PAGINATION|FEEDBACK|TEXT_REFORMULATION/;
  function retirerEncarts(zone) {
    for (const bloc of zone.querySelectorAll(':scope > .s-result-item:not([data-component-type="s-search-result"])')) {
      const cel = bloc.getAttribute('cel_widget_id') || bloc.querySelector('[cel_widget_id]')?.getAttribute('cel_widget_id') || '';
      if (A_GARDER.test(cel)) {
        // « Plus de résultats » ne sépare plus rien une fois les carrousels partis.
        if (/MESSAGING/.test(cel) && /^\s*Plus de résultats\s*$/.test(bloc.innerText || '')) cacher(bloc);
        continue;
      }
      if (/FEATURED_ASINS_LIST|VIDEO_|EDITORIAL|CAROUSEL|RECOMMEND|PERSONALIZ/i.test(cel)
        || bloc.querySelector('.a-carousel, [data-component-type="s-search-result"], [data-asin]:not([data-asin=""])')) {
        cacher(bloc);
      }
    }
  }

  // Lignes qui poussent à acheter plus : lots, coupons, bons « offerts », listes.
  const ACHETER_PLUS = /Économisez .*(articles?|coupon)|Achetez \d|acheté\(s\)|offerts|coupon|liste de naissance/i;
  const URGENCE = /durée limitée|Vente Flash|Se termine|Plus que \d|ne reste plus que|en stock/i;

  function nettoyerCarte(carte) {
    for (const bloc of carte.querySelectorAll('[data-cy="price-recipe"], [data-cy="multi-offer-display"]')) nettoyerPrix(bloc);

    // « Choix d'Amazon » et « N°1 des ventes » (on garde « Exclusivité Amazon », qui dit que c'est une marque Amazon).
    for (const b of carte.querySelectorAll('[data-component-type="s-status-badge-component"], .rio-badge-component, .a-badge-region')) {
      const t = b.textContent || '';
      if (/Choix d.Amazon|N°1 des ventes/i.test(t) && !/Exclusivit/i.test(t)) cacher(b);
    }

    for (const ligne of carte.querySelectorAll('[data-cy="price-recipe"] > .a-row.a-color-secondary')) {
      if (ACHETER_PLUS.test(ligne.textContent || '')) cacher(ligne);
    }

    // Urgence : stock restant, offres à durée limitée, comptes à rebours.
    for (const s of carte.querySelectorAll('[data-cy="delivery-recipe"] .a-color-price')) {
      if (URGENCE.test(s.textContent || '')) cacher(s.closest('.a-row') || s);
    }
    for (const badge of carte.querySelectorAll('.a-badge[data-a-badge-type="deal"]')) {
      if (URGENCE.test(badge.textContent || '')) cacher(badge.closest('.a-row') || badge);
    }

    for (const ligne of carte.querySelectorAll('.udm-secondary-delivery-message')) {
      if (/accélérée/i.test(ligne.textContent || '')) cacher(ligne);
    }

    cacher(carte.querySelector('[data-cy="certification-recipe"]')); // labels « Matériaux recyclés +2 de plus »…

    // « Rejoignez Prime pour acheter cet article à … » : publicité pour l'abonnement, le prix affiché reste celui
    // qu'on paie sans Prime. « Prix exclusif Prime » reste : il dit que le prix affiché exige l'abonnement.
    for (const ligne of carte.querySelectorAll('[data-cy="price-recipe"] .a-row')) {
      if (/Rejoignez Prime/i.test(ligne.textContent || '') && !ligne.querySelector('.a-price')) cacher(ligne);
    }

    // Avis : moins de 30, le produit part. Sinon un drapeau rouge prévient s'il y en a peu (moins de 50)
    // ou si la note est parfaite (5,0). Les autres indices ne se lisent que sur la fiche produit.
    if (carte.hasAttribute('data-plugin-amazon')) return;
    const avis = nombreAvis(carte);
    if (avis < 30) return cacher(carte);
    const raisons = [];
    if (avis < 50) raisons.push(RAISONS.peu(avis));
    if (noteCarte(carte) >= 5) raisons.push(RAISONS.parfaiteCarte());
    if (raisons.length) carte.setAttribute('data-plugin-amazon-signale', ''); // pour les faire descendre
    const lien = lienAvis(carte);
    if (lien && raisons.length) {
      poserDrapeau(lien, raisons);
      ecrireIndices(carte.querySelector('[data-cy="reviews-block"]'), raisons);
    }
  }

  // Textes de la bulle du drapeau : des faits lus sur la page, jamais « faux avis ».
  // Repères mesurés le 2026-11-21 sur 35 fiches : aucun produit de marque connue ne dépasse 85 % de 5 étoiles,
  // et tous n'affichent que des achats vérifiés ; les petits produits récents montent à 95-100 % ou n'ont que des avis Vine.
  // Chaque raison a une version courte, écrite sous la note, et une version longue, dans la bulle du drapeau.
  // « Pas d'avis de France » n'a pas de version courte : il reste dans la bulle.
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const RAISONS = {
    peu: (n) => ({ court: `Seulement ${n} avis`, long: `Seulement ${n} avis : sur si peu d'avis, quelques avis achetés ou offerts suffisent à gonfler la note.` }),
    parfaiteCarte: () => ({ court: 'Note parfaite, inhabituelle', long: 'Note de 5,0 : presque uniquement des 5 étoiles. Les produits établis dépassent rarement 85 % de 5 étoiles.' }),
    parfaite: (p) => ({ court: `${p} % de 5 étoiles, inhabituel`, long: `${p} % de 5 étoiles : les produits établis dépassent rarement 85 %.` }),
    offerts: (n, verifies, vine) => (vine
      ? { court: 'Avis surtout sur produits offerts', long: `Sur ${n} avis affichés, ${vine} viennent de testeurs qui ont reçu le produit gratuitement (programme Vine d'Amazon, payé par le vendeur). Achats vérifiés : ${verifies}.` }
      : { court: "Peu d'achats vérifiés", long: `Sur ${n} avis affichés, seulement ${pluriel(verifies, 'achat vérifié')}.` }),
    france: (f) => ({ court: null, long: f === 0
      ? "Aucun avis de France : les avis viennent d'acheteurs d'autres pays."
      : `Seulement ${f} avis de France : les autres viennent d'acheteurs d'autres pays.` }),
  };

  // Les versions courtes, écrites en petit sous la ligne de la note (`apres`). Mises à jour comme le drapeau.
  function ecrireIndices(apres, raisons) {
    const courts = raisons.map((r) => r.court).filter(Boolean);
    if (!apres || !courts.length) return;
    let hote = apres.nextElementSibling;
    if (hote?.localName !== 'plugin-amazon-indices') {
      hote = document.createElement('plugin-amazon-indices');
      const ombre = hote.attachShadow({ mode: 'closed' });
      ombre.innerHTML = `
        <style>
          :host { all: initial; display: block; margin: 1px 0 3px; }
          span { font: 12px/1.35 "Amazon Ember", Arial, sans-serif; color: #b12704; }
        </style><span></span>`;
      hote.ecrit = ombre.querySelector('span');
      apres.after(hote);
    }
    const texte = courts.join(' · ');
    if (hote.ecrit.textContent !== texte) hote.ecrit.textContent = texte;
  }

  // Note moyenne affichée sur une fiche de résultat (« 4,9 sur 5 étoiles »). null si absente.
  function noteCarte(carte) {
    const t = [...carte.querySelectorAll('[data-cy="reviews-block"] .a-icon-alt, [data-cy="reviews-block"] [aria-label]')]
      .map((e) => `${e.getAttribute('aria-label') || ''} ${e.textContent || ''}`).find((s) => /\d[,.]\d\s*sur 5/.test(s));
    const m = (t || '').match(/(\d)[,.](\d)\s*sur 5/);
    return m ? parseFloat(`${m[1]}.${m[2]}`) : null;
  }

  // Nombre exact d'évaluations, lu dans l'étiquette du lien « (63) » (« 63 évaluations »). 0 si la fiche n'en a pas.
  // (Le lien des étoiles porte aussi le mot « évaluation » : on ne garde que celui qui commence par un nombre.)
  function lienAvis(carte) {
    return [...carte.querySelectorAll('[data-cy="reviews-block"] a[aria-label]')]
      .find((a) => /^[\d\s  .]+évaluations?$/i.test((a.getAttribute('aria-label') || '').trim()));
  }
  function nombreAvis(carte) {
    const lien = lienAvis(carte);
    return lien ? parseInt(lien.getAttribute('aria-label').replace(/\D/g, ''), 10) || 0 : 0;
  }

  // Drapeau rouge posé juste après `ancre` (le nombre d'avis). Repassé à chaque changement de la page :
  // le même drapeau reçoit les raisons à jour (sur la fiche, les avis arrivent après coup).
  function poserDrapeau(ancre, raisons) {
    let hote = ancre.nextElementSibling;
    if (hote?.localName !== 'plugin-amazon-drapeau') {
      hote = document.createElement('plugin-amazon-drapeau');
      const ombre = hote.attachShadow({ mode: 'closed' });
      ombre.innerHTML = `
        <style>
          :host { all: initial; display: inline-flex; vertical-align: middle; margin-left: 4px; cursor: help; }
          svg { width: 15px; height: 15px; display: block; }
        </style>
        <svg viewBox="0 0 16 16" role="img" aria-label="Attention : avis à vérifier">
          <path d="M3.5 1.5v13" stroke="#b12704" stroke-width="1.7" stroke-linecap="round"/>
          <path d="M4.3 2.2h8.9l-2.4 3.3 2.4 3.3H4.3z" fill="#cc0c39"/>
        </svg>`;
      hote.tabIndex = 0;
      hote.addEventListener('mouseenter', () => montrerBulle(hote, hote.texte));
      hote.addEventListener('focus', () => montrerBulle(hote, hote.texte));
      hote.addEventListener('mouseleave', cacherBulle);
      hote.addEventListener('blur', cacherBulle);
      ancre.after(hote);
    }
    hote.texte = raisons.map((r) => r.long).join('\n\n');
  }

  // Une seule bulle pour toute la page, posée hors des fiches (Amazon coupe ce qui dépasse d'une fiche).
  let bulle = null;
  function montrerBulle(ancre, texte) {
    if (!bulle) {
      bulle = document.createElement('plugin-amazon-bulle');
      const ombre = bulle.attachShadow({ mode: 'closed' });
      ombre.innerHTML = `
        <style>
          :host { all: initial; position: fixed; z-index: 2147483000; pointer-events: none; display: none; }
          div {
            box-sizing: border-box; width: 260px; padding: 8px 10px; white-space: pre-line;
            background: #fff; color: #0f1111; border: 1px solid #d5d9d9; border-radius: 8px;
            box-shadow: 0 2px 8px rgba(15, 17, 17, .15);
            font: 13px/1.4 "Amazon Ember", Arial, sans-serif;
          }
        </style><div role="tooltip"></div>`;
      bulle.texte = ombre.querySelector('div');
      document.documentElement.appendChild(bulle);
    }
    bulle.texte.textContent = texte;
    bulle.style.display = 'block';
    const r = ancre.getBoundingClientRect();
    const h = bulle.texte.offsetHeight;
    const gauche = Math.min(Math.max(8, r.left + r.width / 2 - 130), innerWidth - 268);
    const haut = r.top - h - 8 >= 8 ? r.top - h - 8 : r.bottom + 8;
    Object.assign(bulle.style, { left: gauche + 'px', top: haut + 'px' });
  }
  function cacherBulle() { if (bulle) bulle.style.display = 'none'; }
  addEventListener('scroll', cacherBulle, { passive: true });

  // ---------- La fiche produit ----------

  // Drapeau de la fiche, à côté du nombre d'avis : mêmes règles que dans les résultats, plus ce que seule
  // la fiche montre (part de 5 étoiles, avis sur produit offert, pays des avis).
  function drapeauFiche() {
    const lien = document.querySelector('#acrCustomerReviewLink');
    if (!lien) return;
    const total = parseInt((document.querySelector('#acrCustomerReviewText')?.textContent || '').replace(/\D/g, ''), 10) || 0;
    const raisons = [];
    if (total && total < 50) raisons.push(RAISONS.peu(total));
    const histo = document.querySelector('#histogramTable, [data-hook="histogram"], #cm_cr_dp_d_rating_histogram')?.textContent || '';
    const cinq = parseInt((histo.match(/5\s+étoiles\s*(\d+)\s*%/) || [])[1], 10);
    if (cinq >= 95) raisons.push(RAISONS.parfaite(cinq));
    const avis = [...document.querySelectorAll('[data-hook="review"]')];
    if (avis.length >= 5) {
      const verifies = avis.filter((a) => a.querySelector('[data-hook="avp-badge"], [data-hook="avp-badge-linkless"]')).length;
      const vine = avis.filter((a) => /Club des Testeurs|sur un produit gratuit/i.test(a.textContent || '')).length;
      if (verifies < avis.length / 2) raisons.push(RAISONS.offerts(avis.length, verifies, vine));
    }
    // Peu ou pas d'avis de France : ne lève pas le drapeau à lui seul (une marque sérieuse peut se vendre
    // surtout ailleurs), seulement ajouté quand un autre indice l'a levé. Amazon affiche d'abord ceux de France.
    if (raisons.length && avis.length) {
      const zone = document.querySelector('#customer-reviews_feature_div')?.textContent || '';
      const fr = /Il y a 0 commentaire de France/.test(zone) ? 0
        : avis.filter((a) => /(laissé|Commenté) en France/.test(a.querySelector('[data-hook="review-date"]')?.textContent || '')).length;
      if (fr < 3) raisons.push(RAISONS.france(fr));
    }
    if (raisons.length) {
      poserDrapeau(lien, raisons);
      ecrireIndices(document.querySelector('#averageCustomerReviews_feature_div'), raisons);
    }
  }

  // « Vérifier les prix des dernières années » : un lien vers la page du produit sur Keepa, dans un nouvel onglet.
  // Libellé choisi par Cyril le 2026-11-26 : l'historique d'Amazon (Alexa) s'arrête à un an, celui de Keepa remonte
  // à la mise en vente ; on met en avant la durée plutôt que le nom Keepa, inconnu du public (il reste dans la bulle).
  // Au clic, l'extension demande à Keepa l'image de la courbe du produit sur toute sa durée (Keepa permet à tout site
  // de la lire) et l'affiche dans le bandeau, avec un lien « Voir le détail sur Keepa » dessous : sur son site, Keepa
  // repart toujours sur 3 mois et ne retient pas « Tous » (vérifié le 2026-11-27), d'où la courbe complète chez nous
  // (demandé par Cyril le 2026-11-27). S'il renvoie son image « pas d'historique », un message remplace le lien.
  // CamelCamelCamel, essayé d'abord, ne connaissait pas assez les produits d'amazon.fr.
  const KEEPA_PAGE = (asin) => `https://keepa.com/#!product/4-${asin}`; // 4 = amazon.fr chez Keepa
  // Courbe affichée (validée par Cyril le 2026-11-27) : seulement avec les réglages que Keepa propose lui-même
  // (couleurs du bandeau, sans titre ni courbe « occasion », plus haute pour avoir une graduation tous les 10 €
  // environ) ; leur légende et leur logo restent : leurs conditions (§9 (2)) interdisent de retirer leur marque.
  // range = nombre de jours ; au-delà de l'historique connu, Keepa commence la courbe à son premier relevé.
  const KEEPA_IMAGE = (asin) => `https://graph.keepa.com/pricehistory.png?domain=fr&range=10000&title=0&used=0&salesrank=0&asin=${asin}&width=408&height=380&cBackground=ffffff&cFont=565959&cAmazon=005ce6&cNew=3a3f45`;
  async function courbeKeepa(asin) {
    // Image « pas d'historique » : environ 5 Ko ; vraie courbe : 11 Ko et plus (relevés du 2026-11-21 et du 2026-11-27).
    // Réponse : { image } (adresse locale de la courbe), 'vide', ou 'erreur' (réseau lent, refus : on ouvrira Keepa).
    const arret = new AbortController();
    const minuterie = setTimeout(() => arret.abort(), 5000);
    try {
      const r = await fetch(KEEPA_IMAGE(asin), { credentials: 'omit', referrerPolicy: 'no-referrer', signal: arret.signal });
      if (!r.ok) return 'erreur';
      const image = await r.blob();
      return image.size < 8000 ? 'vide' : { image: URL.createObjectURL(image) };
    } catch {
      return 'erreur';
    } finally {
      clearTimeout(minuterie);
    }
  }


  // Logo de l'extension (hibou tiré de logo-caveat-emptor.png en 96 px) glissé dans la page sans rien déclarer :
  // détouré le 2026-11-26 à la demande de Cyril : le bleu du fond et des traits (#205dd0, pas celui demandé) est devenu
  // transparent, le hibou blanc prend donc le bleu du bandeau.
  // une image de l'extension appelée par la page devrait sinon être rendue visible à amazon.fr.
  const LOGO = 'data:image/png;base64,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';

  // Règle orange de la courbe Keepa : à chaque image chargée, on repère le cadre du graphique (ses traits ont la
  // couleur du texte, #565959) pour que le trait s'arrête à ses bords. Aucun prix n'est lu dans l'image.
  function cadreCourbe(img) {
    const W = img.naturalWidth, H = img.naturalHeight;
    if (!W || !H) return null;
    const toile = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
    toile.drawImage(img, 0, 0);
    const d = toile.getImageData(0, 0, W, H).data;
    const trait = (x, y) => { const i = (y * W + x) * 4; return Math.abs(d[i] - 86) < 12 && Math.abs(d[i + 1] - 89) < 12 && Math.abs(d[i + 2] - 89) < 12; };
    let g = -1, dr = -1, h = -1, b = -1;
    for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) if (trait(x, y)) n++; if (n > H * 0.6) { if (g < 0) g = x; dr = x; } }
    if (g < 0 || dr - g < W / 3) return null;
    for (let y = 0; y < H; y++) { let n = 0; for (let x = g; x <= dr; x++) if (trait(x, y)) n++; if (n > (dr - g) * 0.6) { if (h < 0) h = y; b = y; } }
    return h < 0 ? null : { g, dr, h, b };
  }

  function reglerCourbe(courbe) {
    const zone = courbe.querySelector('.cadre-courbe');
    const img = zone.querySelector('img');
    const regle = zone.querySelector('.regle');
    let cadre = null;
    img.addEventListener('load', () => { try { cadre = cadreCourbe(img); } catch { cadre = null; } });
    zone.addEventListener('mousemove', (e) => {
      const k = img.clientWidth / img.naturalWidth;
      if (!k) return;
      // Cadre introuvable (Keepa a changé son dessin) : la règle couvre toute l'image.
      const c = cadre || { g: 0, dr: img.naturalWidth - 1, h: 0, b: img.naturalHeight - 1 };
      const y = e.clientY - img.getBoundingClientRect().top - img.clientTop; // dans l'image, bordure retirée
      if (y < c.h * k || y > c.b * k) { regle.hidden = true; return; }
      regle.style.left = `${img.clientLeft + c.g * k}px`;
      regle.style.width = `${(c.dr - c.g + 1) * k}px`;
      regle.style.top = `${img.clientTop + y - 1}px`;
      regle.hidden = false;
    });
    zone.addEventListener('mouseleave', () => { regle.hidden = true; });
  }

  function lienHistorique() {
    // Sous le prix ; sans prix mis en avant (« Voir les options d'achat »), sous le bloc qui le remplace.
    const prix = ['#corePriceDisplay_desktop_feature_div', '#corePrice_desktop', '#apex_desktop']
      .map((s) => document.querySelector(s)).find(Boolean);
    const asin = document.querySelector('#ASIN')?.value || (location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/) || [])[1];
    if (!prix || !asin) return;
    let hote = prix.nextElementSibling;
    if (hote?.localName !== 'plugin-amazon-historique') {
      document.querySelector('plugin-amazon-historique')?.remove();
      hote = document.createElement('plugin-amazon-historique');
      const ombre = hote.attachShadow({ mode: 'closed' });
      ombre.innerHTML = `
        <style>
          /* Bandeau Caveat Emptor (2026-11-22, choix de Cyril) : bleu vif, la couleur opposée de l'orange d'Amazon,
             pour qu'on le remarque ; les boutons de l'extension prennent la même couleur. */
          /* Assez gros pour qu'on le voie (Cyril, 2026-11-22 : « quelque chose qui a le droit d'être assez gros »). */
          :host { all: initial; display: block; margin: 8px 0 14px; }
          .bandeau { max-width: 440px; border: 2px solid #005ce6; border-radius: 12px; overflow: hidden; background: #f2f6ff;
                     font: 15px/1.4 "Amazon Ember", Arial, sans-serif; box-shadow: 0 2px 8px rgba(0, 92, 230, .15); }
          .entete { display: flex; align-items: center; gap: 10px; padding: 8px 14px; background: #005ce6; color: #fff;
                    font-weight: 700; font-size: 19px; letter-spacing: .02em; }
          .entete img { width: 44px; height: 44px; flex: none; }
          .corps { padding: 10px 14px 14px; }
          a { display: inline-flex; align-items: center; gap: 7px; color: #005ce6; text-decoration: none;
              font: 600 15px/1.4 "Amazon Ember", Arial, sans-serif; }
          a:hover { color: #003f9e; text-decoration: underline; }
          svg { width: 18px; height: 18px; flex: none; }
          .vide { color: #565959; font: 15px/1.4 "Amazon Ember", Arial, sans-serif; }
          /* Courbe Keepa affichée au clic (2026-11-27) : image de 408 × 380, réduite si la colonne est plus étroite. */
          .courbe { margin-top: 8px; }
          .courbe .cadre-courbe { position: relative; max-width: 408px; cursor: crosshair; }
          .courbe img { display: block; box-sizing: border-box; width: 100%; max-width: 408px; height: auto;
                        border: 1px solid #d5d9d9; border-radius: 8px; background: #fff; }
          /* Règle orange (choix de Cyril, 2026-11-27) : un trait horizontal qui suit la souris dans le cadre du graphique,
             pour lire sur l'échelle de gauche jusqu'où descend la courbe. Elle ne lit aucun prix dans l'image. */
          .regle { position: absolute; height: 2px; background: #ff9900; pointer-events: none;
                   box-shadow: 0 0 0 1px rgba(255, 255, 255, .6); }
          .courbe .detail { display: inline-block; margin-top: 2px; font: 13px/1.4 "Amazon Ember", Arial, sans-serif; }
          .ailleurs { display: flex; align-items: flex-start; gap: 7px; margin-top: 6px; color: #565959;
                      font: 15px/1.4 "Amazon Ember", Arial, sans-serif; }
          .ailleurs svg { margin-top: 2px; }
          /* Bouton « 81,62 € sur Amazon Allemagne » quand un autre site est moins cher, livraison comprise
             (demandé par Cyril : un gros bouton, le prix total, sans l'écart). Le 2026-11-22, à sa demande : prix et pays
             en gras sur la première ligne, « livraison comprise » dessous, l'icône à droite haute comme les deux lignes,
             et un bouton moins haut qu'avant. */
          .bouton { display: flex; align-items: center; justify-content: center; gap: 12px; box-sizing: border-box;
                    width: 100%; margin-top: 10px; padding: 6px 18px; border-radius: 100px;
                    background: #005ce6; color: #fff; text-decoration: none; text-align: center;
                    font: 13px/1.3 "Amazon Ember", Arial, sans-serif; box-shadow: 0 2px 5px rgba(15, 17, 17, .15); }
          .bouton:hover { background: #004bbd; color: #fff; text-decoration: none; }
          .bouton .textes { display: flex; flex-direction: column; align-items: center; }
          .bouton strong { font-size: 16px; font-weight: 700; }
          .bouton svg { width: 32px; height: 32px; }
          /* Petit rond qui tourne : l'extension travaille (vérification Keepa au clic, comparaison des trois sites). */
          .tourne { display: inline-block; width: 16px; height: 16px; flex: none; box-sizing: border-box; margin: 1px;
                    border: 2px solid #d5d9d9; border-top-color: #565959; border-radius: 50%;
                    animation: tourne .8s linear infinite; }
          .ailleurs .tourne { margin-top: 3px; }
          @keyframes tourne { to { transform: rotate(360deg); } }
          [hidden] { display: none !important; }
        </style>
        <div class="bandeau"><div class="entete"><img src="${LOGO}" alt="">Caveat Emptor</div><div class="corps">
        <a target="_blank" rel="noopener noreferrer" title="Affiche toute la courbe des prix depuis la mise en vente (source : Keepa, un site indépendant d'Amazon)">
          <span class="tourne" hidden></span><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M1.5 14.5h13"/><path d="M2.5 11l3.5-4 3 2.5 4.5-6"/>
          </svg>Vérifier les prix des dernières années</a>
        <span class="vide" hidden>Pas d'historique des prix : produit trop récent ou plus vendu</span>
        <div class="courbe" hidden><div class="cadre-courbe"><img alt="Courbe des prix du produit depuis sa mise en vente"><div class="regle" hidden></div></div>
          <a class="detail" target="_blank" rel="noopener noreferrer">Source : Keepa, voir le détail</a></div>
        <div class="ailleurs" hidden>
          <span class="tourne" hidden></span><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M2.5 5h11"/><path d="M10.5 2l3 3-3 3"/><path d="M13.5 11h-11"/><path d="M5.5 8l-3 3 3 3"/>
          </svg><span class="pas-moins-cher"></span>
        </div>
        <a class="bouton" target="_blank" rel="noopener noreferrer" hidden>
          <span class="textes"><strong></strong><span class="total"></span></span><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9.5 2.5h4v4"/><path d="M13.5 2.5 7.5 8.5"/><path d="M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"/>
          </svg></a>
        </div></div>`;
      hote.lien = ombre.querySelector('a');
      hote.vide = ombre.querySelector('.vide');
      hote.ailleurs = ombre.querySelector('.ailleurs');
      hote.bouton = ombre.querySelector('.bouton');
      hote.courbe = ombre.querySelector('.courbe');
      reglerCourbe(hote.courbe);
      hote.lien.addEventListener('click', async (e) => {
        // Clic du milieu, Ctrl+clic… : le navigateur ouvre Keepa directement, sans courbe.
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        // Second clic : la courbe se replie.
        if (!hote.courbe.hidden) { hote.courbe.hidden = true; hote.lien.setAttribute('aria-expanded', 'false'); return; }
        if (hote.attente) return;
        hote.attente = true;
        enAttente(hote.lien, true);
        const asinClique = hote.asin;
        const reponse = await courbeKeepa(asinClique);
        hote.attente = false;
        enAttente(hote.lien, false);
        if (hote.asin !== asinClique) { if (reponse.image) URL.revokeObjectURL(reponse.image); return; } // autre variante entre-temps
        if (reponse === 'erreur') window.open(KEEPA_PAGE(asinClique), '_blank', 'noopener,noreferrer');
        else if (reponse === 'vide') { hote.lien.hidden = true; hote.vide.hidden = false; }
        else {
          const img = hote.courbe.querySelector('img');
          if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
          img.src = reponse.image;
          hote.courbe.querySelector('.detail').setAttribute('href', KEEPA_PAGE(asinClique));
          hote.courbe.hidden = false;
          hote.lien.setAttribute('aria-expanded', 'true');
        }
      });
      prix.after(hote);
    }
    // Nouveau produit (ou autre variante choisie) : on remet le lien et on relance la comparaison.
    if (hote.asin !== asin) {
      hote.asin = asin;
      hote.lien.setAttribute('href', KEEPA_PAGE(asin));
      hote.lien.hidden = false;
      hote.vide.hidden = true;
      hote.courbe.hidden = true; // la courbe de l'ancienne variante ne vaut plus
      hote.lien.setAttribute('aria-expanded', 'false');
      hote.resultats = null;
      hote.comparaison = 'attente';
      afficherAilleurs(hote);
      comparerAilleurs(hote, asin);
    }
    // Le prix d'amazon.fr peut arriver ou changer après coup : la ligne est recalculée à chaque passage.
    afficherAilleurs(hote);
  }

  // Le rond qui tourne prend la place de l'icône tant que l'extension attend une réponse.
  function enAttente(zone, oui) {
    zone.querySelector('.tourne').hidden = !oui;
    zone.querySelector('svg').toggleAttribute('hidden', oui);
    zone.style.cursor = oui ? 'progress' : '';
  }

  // ---------- Le même produit sur Amazon Allemagne, Italie, Espagne ----------
  // Demandé par Cyril le 2026-11-21 : seulement ces trois sites, les seuls qui reconnaissent un visiteur en France
  // et affichent la vraie livraison jusque chez lui (voir comparer.js, qui va lire leurs fiches).
  // On compare le prix total livraison comprise, des deux côtés. Un écart de moins de 1 € ou de 2 % ne compte pas :
  // au paiement, la TVA française remplace celle du pays (19 à 22 %), ce qui peut décaler le prix d'environ 1 %.
  const AILLEURS = { de: ['Allemagne', 'https://www.amazon.de'], it: ['Italie', 'https://www.amazon.it'], es: ['Espagne', 'https://www.amazon.es'] };
  // Prix écrit à la française, à l'allemande ou à l'anglaise (« 1 089,13 € », « 1.089,13 € », « €1,089.13 ») :
  // un point ou une virgule suivis d'un ou deux chiffres en fin de nombre sont les centimes, les autres séparent les milliers.
  function enEuros(texte) {
    const m = (texte || '').match(/(\d+(?:[.,\s  ]\d{3})*)(?:[.,](\d{1,2}))?(?!\d)/);
    if (!m) return null;
    const n = parseFloat(m[1].replace(/[.,\s  ]/g, '') + '.' + (m[2] || '0'));
    return Number.isFinite(n) ? n : null;
  }
  // « 8,48 € », « a 8,48 € », « por 8,48 € », « €4.76 », « GRATUITE », « KOSTENLOSE », « FREE »… ; autre chose : null.
  function livraisonEnEuros(valeur) {
    if (/\d/.test(valeur || '')) return enEuros(valeur);
    return /gratu|kostenlos|gratis|free/i.test(valeur || '') ? 0 : null;
  }
  // Fiche lue par comparer.js : comptée seulement si le site livre en France, avec un prix et une livraison lisibles.
  function lireAutreSite(fiche) {
    if (!fiche || fiche.erreur || !/France|Frankreich|Francia/i.test(fiche.pays || '')) return null;
    const prix = enEuros(fiche.prix);
    const livraison = livraisonEnEuros(fiche.livraison);
    return prix !== null && livraison !== null ? { prix, livraison } : null;
  }
  const euros = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  const enListe = (noms) => (noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}` : noms[0]);

  async function comparerAilleurs(hote, asin) {
    // Un même produit n'est demandé qu'une fois par demi-heure et par onglet ; si aucun site n'a pu être lu,
    // on redemande au bout d'une minute (un échec passager ne doit pas cacher la ligne une demi-heure).
    let resultats = null;
    try {
      const memoire = JSON.parse(lire('ailleurs:' + asin) || 'null');
      const echec = memoire && !Object.values(memoire.r || {}).some((v) => v && !v.erreur);
      if (memoire && Date.now() - memoire.t < (echec ? 60 * 1000 : 30 * 60 * 1000)) resultats = memoire.r;
    } catch { /* mémoire illisible : on redemande */ }
    if (!resultats) {
      // Extension rechargée sans recharger la page : cette page ne peut plus lui parler.
      try { resultats = globalThis.chrome?.runtime?.id ? await chrome.runtime.sendMessage({ type: 'autres-amazon', asin }) : null; } catch { resultats = null; }
      if (resultats) ecrire('ailleurs:' + asin, JSON.stringify({ t: Date.now(), r: resultats }));
    }
    if (hote.asin !== asin) return; // entre-temps, l'acheteur a changé de variante
    hote.comparaison = resultats ? 'faite' : 'impossible';
    hote.resultats = resultats;
    afficherAilleurs(hote);
  }

  // Livraison de l'offre principale sur amazon.fr ; inconnue, elle compte pour 0 (ce qui ne favorise pas les autres sites).
  function livraisonFr() {
    return livraisonEnEuros(document.querySelector('[data-csa-c-content-id="DEXUnifiedCXPDM"]')?.getAttribute('data-csa-c-delivery-price')) ?? 0;
  }

  function afficherAilleurs(hote) {
    const prixFr = enEuros(document.querySelector('#apex-pricetopay-accessibility-label')?.textContent)
      ?? enEuros(document.querySelector('#corePriceDisplay_desktop_feature_div .priceToPay')?.textContent);
    const compares = Object.entries(hote.resultats || {})
      .filter(([pays]) => AILLEURS[pays]).map(([pays, fiche]) => [pays, lireAutreSite(fiche)]).filter(([, v]) => v);
    let gris = '';
    let achat = null;
    let attente = false;
    // Choix de Cyril (2026-11-26) : la ligne ne cite que les pays dont on a lu le prix, et se tait sinon
    // (ni « Indisponible sur Amazon … » ni « Comparaison impossible pour le moment »).
    if (prixFr === null) {
      // Pas de prix sur amazon.fr : rien à comparer.
    } else if (hote.comparaison === 'attente') {
      attente = true;
      gris = 'Comparaison avec Amazon Allemagne, Italie et Espagne…';
    } else if (hote.comparaison === 'impossible' || !compares.length) {
      // Aucun site comparé (produit pas vendu ailleurs, Amazon qui freine, réseau) : la ligne disparaît.
    } else {
      const totalFr = prixFr + livraisonFr();
      const [pays, v] = [...compares].sort((a, b) => (a[1].prix + a[1].livraison) - (b[1].prix + b[1].livraison))[0];
      const total = v.prix + v.livraison;
      const ecart = totalFr - total;
      if (ecart >= 1 && ecart >= totalFr * 0.02) {
        achat = { nom: AILLEURS[pays][0], total, adresse: `${AILLEURS[pays][1]}/dp/${hote.asin}` };
      } else {
        gris = 'Pas moins cher sur Amazon ' + enListe(compares.map(([p]) => AILLEURS[p][0]));
      }
    }
    const signature = JSON.stringify([gris, achat, attente]);
    if (hote.affiche === signature) return; // rien de changé : on ne touche à rien
    hote.affiche = signature;
    enAttente(hote.ailleurs, attente);
    hote.ailleurs.querySelector('.pas-moins-cher').textContent = gris;
    hote.ailleurs.hidden = !gris;
    hote.bouton.hidden = !achat;
    if (achat) {
      hote.bouton.setAttribute('href', achat.adresse);
      hote.bouton.title = `Ouvre ce produit sur Amazon ${achat.nom}, livré en France`;
      hote.bouton.querySelector('strong').textContent = `${euros(achat.total)} sur Amazon ${achat.nom}`;
      hote.bouton.querySelector('.total').textContent = 'livraison comprise';
    }
  }

  // ---------- Bouton Google Lens sur la photo ----------
  // Demandé par Cyril le 2026-11-22 : à côté du bouton « Partager », il ouvre Google Lens dans un nouvel onglet sur la photo
  // affichée en grand (pour une autre photo, on clique d'abord sa miniature). Seule l'adresse de la photo part chez Google,
  // et seulement au clic. Lens ne donne pas de prix lisibles par une extension : on compare à l'œil.
  function photoEnGrand() {
    const image = document.querySelector('#landingImage, #imgBlkFront, #main-image');
    const adresse = image?.getAttribute('src') || '';
    if (!/^https:\/\/[^/]*media-amazon\.com\//.test(adresse)) return image?.dataset.oldHires || null;
    return adresse.replace(/\._[^/]*_\.(jpg|jpeg|png|webp)$/i, '.$1'); // « …._AC_SX679_.jpg » : on prend l'original
  }

  function boutonLens() {
    const partage = document.querySelector('#ssf-primary-widget-desktop');
    const existant = document.querySelector('plugin-amazon-lens');
    if (existant) {
      // « Partager » arrivé après nous : on se range à sa gauche.
      if (partage && existant.previousElementSibling !== partage) { partage.after(existant); existant.style.right = '54px'; }
      return;
    }
    const bloc = partage?.parentElement || document.querySelector('#imageBlock_feature_div');
    if (!bloc || !photoEnGrand()) return;
    const hote = document.createElement('plugin-amazon-lens');
    const ombre = hote.attachShadow({ mode: 'closed' });
    // Même place que « Partager » (34 px, à 10 px du bord), juste à sa gauche.
    hote.style.cssText = `position:absolute;top:10px;right:${partage ? 54 : 10}px;z-index:3;`;
    ombre.innerHTML = `
      <style>
        :host { all: initial; }
        a { display: inline-flex; align-items: center; gap: 6px; height: 34px; box-sizing: border-box; padding: 0 12px;
            border-radius: 100px; background: #005ce6; color: #fff; text-decoration: none;
            font: 700 13px/1 "Amazon Ember", Arial, sans-serif; box-shadow: 0 2px 5px rgba(15, 17, 17, .2); }
        a:hover { background: #004bbd; }
        svg { width: 16px; height: 16px; flex: none; }
      </style>
      <a target="_blank" rel="noopener noreferrer" title="Chercher cette photo avec Google Lens (nouvel onglet)">
        <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1.5 5V3a1.5 1.5 0 0 1 1.5-1.5h2"/><path d="M11 1.5h2A1.5 1.5 0 0 1 14.5 3v2"/><path d="M14.5 11v2a1.5 1.5 0 0 1-1.5 1.5h-2"/><path d="M5 14.5H3A1.5 1.5 0 0 1 1.5 13v-2"/><circle cx="8" cy="8" r="2.6"/>
        </svg>Google Lens</a>`;
    const lien = ombre.querySelector('a');
    // L'adresse est calculée au moment du clic : la photo en grand change quand on survole les miniatures.
    const viser = () => { const photo = photoEnGrand(); if (photo) lien.href = 'https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(photo); };
    lien.addEventListener('mousedown', viser);
    lien.addEventListener('click', viser);
    lien.addEventListener('focus', viser);
    viser();
    if (partage) partage.after(hote); else bloc.append(hote);
  }

  let abonnementVerifie = false;
  let dernierRefus = 0;
  function nettoyerFiche() {
    // Fausse réduction : même règle que dans les résultats.
    const zonePrix = document.querySelector('#corePriceDisplay_desktop_feature_div');
    if (zonePrix) {
      const prix = enNombre(document.querySelector('#apex-pricetopay-accessibility-label')?.textContent)
        ?? enNombre(zonePrix.querySelector('.priceToPay')?.textContent);
      const reference = zonePrix.querySelector('.basisPrice');
      let vraieBaisse = false;
      if (reference) {
        const avant = enNombre(reference.querySelector('.a-text-price')?.textContent);
        vraieBaisse = /plus bas/i.test(reference.textContent || '') && prix !== null && avant !== null && prix < avant;
        if (!vraieBaisse) cacher(reference.closest('.apex-basisprice-feature') || reference);
      }
      if (!vraieBaisse) {
        cacher(zonePrix.querySelector('.apex-savings-container') || zonePrix.querySelector('.savingsPercentage'));
        cacher(document.querySelector('#dealBadge_feature_div'));
        // La version lue à voix haute (« 79,51 € avec 39 % d'économies ») ne garde que le prix.
        const lu = document.querySelector('#apex-pricetopay-accessibility-label');
        if (lu && /économies/.test(lu.textContent || '')) lu.textContent = lu.textContent.replace(/\s*avec\s.*$/, ' ');
      }
    }

    // Même règle que dans les résultats : la ligne « Ou livraison accélérée … » part.
    for (const ligne of document.querySelectorAll('[id*="SECONDARY_DELIVERY_MESSAGE"]')) {
      if (/accélérée/i.test(ligne.textContent || '')) cacher(ligne);
    }

    retirerSponsorises();
    drapeauFiche();
    lienHistorique();
    boutonLens();

    // Urgence : « Il ne reste plus que 5 exemplaire(s) », « Commandez dans les 4 h 1 min ».
    const dispo = document.querySelector('#availability');
    if (dispo && /ne reste plus que|Plus que \d/i.test(dispo.textContent || '')) cacher(dispo);
    for (const el of document.querySelectorAll('#mir-layout-DELIVERY_BLOCK span, #deliveryBlockMessage span')) {
      const t = (el.textContent || '').trim();
      if (/^Commandez dans/i.test(t) && t.length < 60) cacher(el);
    }
    // Le compte à rebours est un nombre glissé dans la phrase (« novembre. Commandez dans les [13 h 9 min]. Détails ») :
    // on retire aussi les mots qui l'entourent, sinon il reste « Commandez dans les . ».
    for (const compte of document.querySelectorAll('#ftCountdown')) {
      cacher(compte);
      const avant = compte.previousSibling;
      if (avant?.nodeType === Node.TEXT_NODE && /Commandez dans/i.test(avant.data)) {
        avant.data = avant.data.replace(/\s*Commandez dans[\s\S]*$/i, ' ');
        const apres = compte.nextSibling;
        if (apres?.nodeType === Node.TEXT_NODE) apres.data = apres.data.replace(/^\s*\.\s*/, '');
      }
    }

    // Assurance proposée après « Ajouter au panier » (« Protection Produit ») : refusée d'office, l'article entre
    // directement au panier (Amazon ne l'y met qu'après un choix). Choix de Cyril du 2026-11-21 : remplacement payé
    // en chèque cadeau Amazon, exclusions larges (négligence, aspect, appareil non rendu), et l'UFC-Que Choisir
    // juge qu'on peut se passer de ces contrats. Un seul clic par ouverture du panneau (jamais deux ajouts).
    // Amazon garde plusieurs versions du bouton (« -eu-enhanced », « -ld »…) : on prend celle qui est affichée.
    const nonMerci = [...document.querySelectorAll('[id^="attachSiNoCoverage"], [id^="siNoCoverage"]')]
      .find((e) => !e.id.endsWith('-announce') && e.offsetWidth > 0);
    if (nonMerci && Date.now() - dernierRefus > 3000) {
      dernierRefus = Date.now();
      (nonMerci.querySelector('input') || nonMerci).click();
    }

    // Paiement en plusieurs fois (« Ou payez en plusieurs fois. Voir ») : un crédit proposé sous le prix.
    // L'option reste possible au moment de payer.
    const fractionne = document.querySelector('#paymentOptions_PriceblockMessaging_feature_div');
    if (fractionne && /plusieurs fois|\d\s*fois|mensualit/i.test(fractionne.textContent || '')) cacher(fractionne);

    // Échange de l'ancien appareil (« Utilisez trade-in et réalisez des économies ») : publicité pour un service partenaire.
    // Si c'était la seule option du bloc, son titre « Options d'achat et paniers Plus » part avec.
    const optionsPlus = document.querySelector('#twisterPlusWWDesktopWrapper');
    const echange = optionsPlus?.querySelector('.unifiedTradeInIngressExpanderSection');
    if (echange) {
      cacher(echange);
      if (!(optionsPlus.innerText || '').replace(/Options d.achat et paniers Plus/i, '').trim()) cacher(optionsPlus);
    }

    // « Prévoyez et Économisez » présélectionné : on repasse une seule fois sur « Achat ponctuel » (amende de 10 M€
    // en Italie pour cette présélection). Si l'acheteur rechoisit l'abonnement ensuite, on n'y touche plus.
    if (!abonnementVerifie) {
      const abonnement = document.querySelector('#snsAccordionRowMiddle [data-action="a-accordion"], [id^="snsAccordionRow"]:not([id*="Frequency"]) [data-action="a-accordion"]');
      const ponctuel = document.querySelector('#newAccordionRow_0 [data-action="a-accordion"], #newAccordionRow [data-action="a-accordion"]');
      if (abonnement && ponctuel) {
        abonnementVerifie = true;
        if (abonnement.getAttribute('aria-expanded') === 'true') ponctuel.click();
      }
    }
  }

  // Réductions : on ne garde que celles mesurées contre le prix le plus bas des 30 derniers jours
  // (« Le plus bas : … »), et seulement s'il y a vraiment une baisse. « Conseillé » et « Ancien » partent,
  // avec le pourcentage et le badge d'offre qui les accompagnent.
  // Premier prix du texte (« 1 089,13 € » donne 1089.13), même si Amazon l'écrit deux fois à la suite.
  function enNombre(texte) {
    const m = (texte || '').match(/\d{1,3}(?:[\s  ]\d{3})*(?:,\d{1,2})?/);
    if (!m) return null;
    const n = parseFloat(m[0].replace(/[\s  ]/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }

  function nettoyerPrix(bloc) {
    // Prix de référence (barré ou non) : « Conseillé : », « Ancien : » ou « Le plus bas : ».
    const reference = bloc.querySelector('.a-price.a-text-price')?.closest('.aok-inline-block');
    const prix = enNombre(bloc.querySelector('.a-price:not(.a-text-price) .a-offscreen')?.textContent);
    let vraieBaisse = false;
    if (reference) {
      const avant = enNombre(reference.querySelector('.a-offscreen')?.textContent);
      vraieBaisse = /plus bas/i.test(reference.textContent || '') && prix !== null && avant !== null && prix < avant;
      if (!vraieBaisse) {
        cacher(reference);
        for (const o of bloc.querySelectorAll('.a-offscreen')) {
          if (/^\s*(Prix conseillé|Conseillé|Ancien|Le plus bas)/i.test(o.textContent || '')) cacher(o); // version lue à voix haute
        }
      }
    }
    if (!vraieBaisse) {
      for (const badge of bloc.querySelectorAll('.a-badge[data-a-badge-type="deal"]')) cacher(badge.closest('.a-row') || badge);
      for (const el of bloc.querySelectorAll('span')) {
        if (/^-\s?\d+\s?%$/.test((el.textContent || '').trim())) cacher(el);
      }
    }
  }

  // ---------- Panier et paiement ----------
  // Demandé par Cyril le 2026-11-22, d'après un relevé fait dans Chrome sur son compte (le paiement exige
  // d'être connecté). Gardés exprès : options cadeau, recyclage gratuit de l'ancien appareil (droit légal), point relais,
  // Livraison Prioritaire payante non cochée, coupons et cartes cadeaux.

  // Panier : « Offre Black Friday » et « #1 Meilleure vente » partent par amazon.css. Pour les prix, même règle que
  // partout : seule une baisse réelle contre « Le plus bas » des 30 jours reste. Le prix barré se lit dans sa version
  // affichée, car sa version lue à voix haute vaut « null » dans le panier.
  // Les cartes « Enregistré pour plus tard » ont le même bloc de prix et suivent la même règle (relevé du 2026-11-23 sur
  // le compte de Cyril : « Conseillé » barré, « -60 % », « Ancien prix » et « Offre Black Friday » y restaient).
  function nettoyerPanier() {
    for (const bloc of document.querySelectorAll('#sc-active-cart .sc-apex-cart-price, #sc-saved-cart .sc-apex-cart-price')) {
      const prix = enNombre(bloc.querySelector('.apex-price-to-pay-value .a-offscreen')?.textContent);
      let baisse = null; // pourcentage de la vraie baisse gardée, s'il y en a une
      for (const valeur of bloc.querySelectorAll('.apex-basis-price-value')) {
        const reference = valeur.closest('.aok-inline-block');
        if (!reference) continue;
        const avant = enNombre(valeur.querySelector('[aria-hidden="true"]')?.textContent);
        const libelle = reference.querySelector('.apex-basis-price-label')?.textContent || '';
        if (/plus bas/i.test(libelle) && prix !== null && avant !== null && prix < avant) {
          baisse = Math.round((1 - prix / avant) * 100);
          continue;
        }
        // La ligne porte aussi le libellé lu à voix haute (« Conseillé : ») : elle part entière si elle ne contient que ce prix.
        const ligne = reference.parentElement;
        const seule = ligne && ligne !== bloc && ligne.querySelectorAll('.apex-basis-price-value').length === 1 && !ligne.querySelector('.apex-price-to-pay-value');
        cacher(seule ? ligne : reference);
      }
      // Pastille rouge « -10% » posée à part : elle ne reste que si elle donne la vraie baisse (à 1 point près).
      for (const pastille of bloc.querySelectorAll('[class*="savings-badge-messaging"]')) {
        const p = Number(((pastille.textContent || '').match(/(\d+)\s*%/) || [])[1]);
        if (baisse === null || !p || Math.abs(p - baisse) > 1) cacher(pastille.closest('[class*="savings-badge-wrapper"]') || pastille);
      }
    }
    // Cadre « Enregistré pour plus tard » vide, qui fait un grand rectangle blanc sous le panier (Cyril, 2026-11-22) :
    // caché tant qu'il est vide, réaffiché dès qu'un article y est mis de côté.
    const misDeCote = document.querySelector('#sc-saved-cart');
    if (misDeCote) {
      if (!misDeCote.querySelector('.sc-list-item, [data-asin]:not([data-asin=""])')) cacher(misDeCote);
      else if (misDeCote.getAttribute('data-plugin-amazon') === 'cache') misDeCote.removeAttribute('data-plugin-amazon');
    }
  }

  // Page « Prime » glissée entre le panier et le récapitulatif (« 3 mois de Prime pour 3,99 € », gros bouton jaune
  // « S'inscrire à Prime et payer ») : l'extension clique « Non, merci » à la place de l'acheteur, et la page reste
  // masquée pendant ce temps (amazon.css). Seul ce bouton est cliqué, et seulement si son texte dit « Non, merci ».
  // Introuvable, la page réapparaît telle quelle au bout de 5 secondes.
  const estPagePrime = (u) => /^\/checkout\/p\/[^/]+\/pip(\/|$)/.test(u.pathname);
  const estPaiement = (u) => /^\/checkout\//.test(u.pathname);
  let pagePrimeMontree = '';
  let dernierRefusPrime = 0;
  function masquerPagePrime() {
    const chemin = location.pathname;
    if (pagePrimeMontree === chemin || document.documentElement.hasAttribute('data-caveat-prime')) return;
    document.documentElement.setAttribute('data-caveat-prime', '');
    setTimeout(() => {
      if (location.pathname !== chemin) return;
      pagePrimeMontree = chemin;
      document.documentElement.removeAttribute('data-caveat-prime');
    }, 5000);
  }
  function passerPagePrime() {
    masquerPagePrime();
    const zone = document.querySelector('#prime-decline-button');
    const bouton = zone?.querySelector('a, input, button');
    const texte = zone?.textContent || '';
    if (!bouton || !/Non,?\s*merci/i.test(texte) || /inscri|essai|rejoign|payer|Prime/i.test(texte)) return;
    if (Date.now() - dernierRefusPrime < 5000) return; // un seul clic, le temps que la page suivante arrive
    dernierRefusPrime = Date.now();
    // Si Amazon renvoyait sans cesse sur cette page, on s'arrête après trois refus en deux minutes : la page reste
    // alors affichée. Même chose si la mémoire de l'extension ne fonctionne pas.
    const deja = combienDeFois('refusPrime', 2 * 60 * 1000);
    if (deja >= 3 || !sessionOk) {
      pagePrimeMontree = location.pathname;
      document.documentElement.removeAttribute('data-caveat-prime');
      return;
    }
    ecrire('refusPrime', JSON.stringify({ n: deja + 1, t: Date.now() })).then(() => bouton.click());
  }

  // Récapitulatif avant paiement (« Passez votre commande ») : Prime revient (encart retiré par amazon.css, et option
  // de livraison Prime), avec un crédit Cofidis, un compte à rebours et « X achetés au cours du mois dernier ».
  const BLOCS_PAIEMENT = '#placeOrder, #subtotals, #checkout-delivery-address-panel, #checkout-payment-option-panel';
  const MOYEN_DE_PAIEMENT = '#payment-option-text-default, #selected-payment-method-_default';
  function nettoyerPaiement() {
    // Crédit : « Paiement en plusieurs fois disponible avec Cofidis » et « Ou Sélectionnez une option de financement ».
    // Contrôlés aussi par leur texte, pour ne jamais cacher le moyen de paiement choisi ni son lien « Modifier ».
    for (const el of document.querySelectorAll('#best-installment-plan-messages-payment-summary, #best-installment-plan-offer-message')) {
      if (!el.querySelector(MOYEN_DE_PAIEMENT) && /plusieurs fois|Cofidis|financement|mensualit/i.test(el.textContent || '')) cacher(el);
    }
    const financement = document.querySelector('#change-payment-plan-redirect-to-psp');
    if (financement && /financement|plusieurs fois/i.test(financement.textContent || '')) {
      const ligne = financement.parentElement;
      const seule = ligne && (ligne.textContent || '').trim().length < 60 && !ligne.querySelector(MOYEN_DE_PAIEMENT);
      cacher(seule ? ligne : financement);
    }

    // Option de livraison « Livraison Prime gratuite » : la choisir lance l'essai Prime. On remonte de la pastille
    // jusqu'à la ligne de son bouton radio. Jamais si elle est cochée, ni si c'était la seule option.
    const pastille = document.querySelector('#isoa-badge-text');
    if (pastille) {
      let ligne = pastille;
      while (ligne.parentElement && ligne.parentElement !== document.body
        && ligne.parentElement.querySelectorAll('input[type="radio"]').length <= 1
        && !ligne.parentElement.querySelector(BLOCS_PAIEMENT)) ligne = ligne.parentElement;
      const radio = ligne.querySelector('input[type="radio"]');
      const autres = (ligne.parentElement?.querySelectorAll('input[type="radio"]').length || 0) > 1;
      if (radio && !radio.checked && autres) cacher(ligne);
      else if (!radio) cacher(pastille);
    }

    // Compte à rebours sous la date (« Livraison 26 nov. 2026 si vous commandez dans les 2 h et 23 min ») :
    // la date reste, la fin de phrase part.
    for (const zone of document.querySelectorAll('.checkout-fast-track-text')) retirerRebours(zone);

    // « Plus de 1 k achetés au cours du mois dernier » sous chaque article : au moment de payer, ça n'aide plus à choisir.
    const achetes = document.evaluate(".//*[contains(text(), 'au cours du mois dernier')]", document.body, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let i = 0; i < achetes.snapshotLength; i++) {
      let cible = achetes.snapshotItem(i);
      const t = (cible.textContent || '').trim();
      if (t.length > 70 || !/achet.*au cours du mois dernier$/i.test(t)) continue;
      while (cible.parentElement && (cible.parentElement.textContent || '').trim() === t) cible = cible.parentElement;
      cacher(cible);
    }
  }

  function retirerRebours(zone) {
    const marcheur = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
    const textes = [];
    while (marcheur.nextNode()) textes.push(marcheur.currentNode);
    for (const t of textes) {
      const i = t.data.search(/(si vous )?commandez dans/i);
      if (i < 0) continue;
      const parent = t.parentElement;
      // La phrase a sa propre balise : elle part entière.
      if (parent !== zone && /^(si vous )?commandez dans/i.test((parent.textContent || '').trim())) { cacher(parent); continue; }
      // Sinon elle suit la date dans le même texte : on coupe, et la durée (souvent dans sa propre balise) part avec.
      t.data = t.data.slice(0, i).replace(/\s+$/, '');
      for (let s = t.nextSibling; s; s = s.nextSibling) {
        // Le message « L'heure limite est passée… » reste : il dit de choisir à nouveau la livraison.
        if (s.nodeType === Node.ELEMENT_NODE && !s.matches('.checkout-fast-track-expired')) cacher(s);
        else if (s.nodeType === Node.TEXT_NODE) s.data = '';
      }
    }
  }

  // Les résultats arrivent et changent après coup (chargement, changement de tri) : on repasse à chaque ajout.
  let attente = null;
  const observateur = new MutationObserver(() => {
    if (!attente) attente = setTimeout(() => { attente = null; nettoyer(); }, 150);
  });

  if (estPagePrime(new URL(location.href))) masquerPagePrime(); // avant le premier affichage
  chargerMemoire().then(() => {
    verifier();
    quandPret(() => { observateur.observe(document.body, { childList: true, subtree: true }); nettoyer(); });
  });
})();

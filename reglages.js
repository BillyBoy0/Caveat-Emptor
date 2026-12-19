// Caveat Emptor, © 2026 Cyril Neau. Licence GNU GPL v3 uniquement : https://www.gnu.org/licenses/gpl-3.0.html
// Les réglages de l'extension (0.12, 2026-12-19) : leurs textes, leur apparence et leur enregistrement, pour la barre posée
// dans l'en-tête d'Amazon (tri.js, chargé juste après). Le menu de l'icône (menu.html) n'en prend que les deux liens.
// Noms des sections, textes et bulles validés par Cyril le 2026-12-19.
'use strict';

globalThis.caveatReglages = (() => {
  const DRAPEAU = '<svg class="drapeau" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1.5v13" stroke="#b12704" stroke-width="1.7" stroke-linecap="round"/><path d="M4.3 2.2h8.9l-2.4 3.3 2.4 3.3H4.3z" fill="#cc0c39"/></svg>';

  // Un interrupteur. `pourquoi` s'affiche au survol. Allumé au départ, sauf `eteint` : tri.js applique la même règle
  // (pref pour les réglages allumés au départ, choisi pour les autres).
  const rang = (nom, texte, { detail, pourquoi, eteint } = {}) => `
    <label class="rang"${pourquoi ? ` data-pourquoi="${pourquoi}"` : ''}>
      <span>${texte}${detail ? `<small>${detail}</small>` : ''}</span>
      <input type="checkbox" role="switch" data-pref="${nom}"${eteint ? ' data-eteint' : ''}>
    </label>`;

  const HTML = `
    <p class="note">Caveat Emptor est éteint : Amazon s'affiche tel quel.</p>
    <fieldset class="rf"><legend>${DRAPEAU}Paramètres des drapeaux</legend>
      ${rang('drapeauxRecherche', 'Afficher dans les recherches')}
      ${rang('drapeauxFiche', 'Afficher sur les fiches produits')}
      ${rang('drapeauxEnBas', 'Placer ces produits en bas de page')}
      <button class="rang deplier" type="button" aria-expanded="false" aria-controls="conditions"><span>Conditions d'affichage</span><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.2 5 6.8l3.5-3.6"/></svg></button>
      <div class="conditions" id="conditions"><div>
        ${rang('drapeauAucun', 'Aucun avis', { pourquoi: "Personne n'a encore donné son avis : rien ne permet de juger le produit." })}
        ${rang('drapeauPeu', 'Moins de 50 avis', { pourquoi: "Sur si peu d'avis, quelques avis achetés ou offerts suffisent à gonfler la note." })}
        ${rang('drapeauVerifies', "Peu d'achats vérifiés", { pourquoi: "Sur la fiche, moins de la moitié des avis affichés viennent d'un achat vérifié. Souvent, le produit a été offert au testeur." })}
        ${rang('drapeauUneEtoile', "Beaucoup d'avis à 1 étoile", { pourquoi: 'Au moins 15 % de 1 étoile : une moyenne correcte peut cacher un produit qui déçoit ou tombe souvent en panne.' })}
        ${rang('drapeauRetours', 'Souvent retourné', { pourquoi: 'Amazon le signale lui-même sur la fiche : ce produit est renvoyé plus souvent que les autres.' })}
      </div></div>
    </fieldset>
    <fieldset><legend>Fiche produit</legend>
      ${rang('bandeau', 'Afficher le bandeau sous le prix', { detail: 'Historique des prix et prix en Europe' })}
      ${rang('lens', 'Afficher Google Lens sur la photo')}
    </fieldset>
    <fieldset><legend>Paiement</legend>
      ${rang('refuserAssurance', "Refuser l'assurance à ma place", { eteint: true, pourquoi: "L'extension clique sur « Non, merci » quand Amazon propose une assurance après l'ajout au panier." })}
      ${rang('cacherCredit', 'Cacher le paiement en plusieurs fois', { eteint: true, pourquoi: "Étaler le prix fait paraître l'achat plus petit qu'il ne l'est." })}
      ${rang('cacherEssaiPrime', 'Cacher la livraison avec essai Prime', { eteint: true, pourquoi: "Choisir cette livraison lance un essai gratuit, qui devient payant s'il n'est pas résilié." })}
    </fieldset>
    <fieldset><legend>Navigation</legend>
      ${rang('suggestions', 'Cacher les suggestions')}
      ${rang('cookies', 'Refuser les cookies à ma place')}
    </fieldset>`;

  // Le biais « / » de la barre (22,3°) se retrouve sur les traits des sections et les interrupteurs.
  const STYLE = `
    :host { --bleu: #005ce6; --encre: #14213d; --gris: #5d6b82; --filet: #e6ebf3; --survol: #eef4ff; --biais: 16px; --angle: -22.3deg; }
    * { box-sizing: border-box; }
    button, a, input { font: inherit; color: inherit; cursor: pointer; }
    [hidden] { display: none !important; }
    :focus-visible { outline: 2px solid var(--bleu); outline-offset: 2px; }
    input { appearance: none; flex: none; position: relative; width: 36px; height: 18px; margin: 0; border-radius: 4px; background: #c3cad6;
            transform: skewX(var(--angle)); transition: background-color .2s; }
    input::before { content: ""; position: absolute; inset: 3px auto 3px 3px; width: 13px; border-radius: 2px; background: #fff;
                    transition: transform .2s, background-color .2s; }
    input:checked { background: var(--bleu); }
    input:checked::before { transform: translateX(17px); }
    fieldset { margin: 0; padding: 12px 12px 2px; border: 0; min-width: 0; transition: opacity .25s; }
    fieldset + fieldset { padding-top: 8px; }
    legend { float: left; width: 100%; padding: 0 10px 4px; font-weight: 700; }
    legend::before { content: ""; display: inline-block; width: 3px; height: 12px; margin: 0 10px -1px 3px; background: var(--bleu); transform: skewX(var(--angle)); }
    .rf legend::before { display: none; }
    .drapeau { width: 15px; height: 15px; margin: 0 5px -2px -4px; }
    .rang { clear: both; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 6px 10px 6px 26px;
            border-radius: 8px; cursor: pointer; }
    .rang:hover { background: var(--survol); }
    small { display: block; color: var(--gris); font-size: 12px; }
    .deplier { width: 100%; border: 0; background: none; text-align: left; }
    .deplier svg { flex: none; width: 11px; height: 11px; margin-right: 13px; fill: none; stroke: var(--bleu); stroke-width: 1.8;
                   stroke-linecap: round; stroke-linejoin: round; transition: transform .25s; }
    .deplier[aria-expanded="true"] svg { transform: rotate(180deg); }
    .conditions { display: grid; grid-template-rows: 0fr; visibility: hidden; transition: grid-template-rows .28s cubic-bezier(.2, .7, .2, 1), visibility 0s .28s; }
    .conditions > div { overflow: hidden; min-height: 0; margin-left: 26px; border-left: 2px solid var(--filet); }
    .conditions .rang { padding-left: 16px; border-radius: 0 8px 8px 0; }
    .deplier[aria-expanded="true"] + .conditions { grid-template-rows: 1fr; visibility: visible; transition: grid-template-rows .28s cubic-bezier(.2, .7, .2, 1), visibility 0s; }
    .note { display: none; margin: 14px 12px 0; padding: 10px 14px; border-radius: 8px; background: var(--filet); }
    .eteint .note { display: block; }
    .eteint fieldset { opacity: .4; pointer-events: none; }
    .pied { display: flex; justify-content: space-between; gap: 12px; padding: 10px 22px 12px 26px; font-size: 13px; color: var(--gris); }
    .pied a { text-decoration: none; white-space: nowrap; }
    .pied a:hover { color: var(--bleu); text-decoration: underline; text-underline-offset: 3px; }
    .bulle { position: absolute; width: 250px; padding: 10px 14px; border-radius: 8px; background: var(--encre); color: #fff;
             font-size: 13px; line-height: 1.45; pointer-events: none; opacity: 0; visibility: hidden;
             transition: opacity .15s, visibility 0s .15s; }
    .bulle.vue { opacity: 1; visibility: visible; transition: opacity .15s, visibility 0s; }
    @media (prefers-reduced-motion: reduce) { *, *::before { transition: none !important; } }`;

  const estFirefox = chrome.runtime.getURL('').startsWith('moz-extension:');
  const LIENS = {
    signaler: 'https://portfolio.cyrilneau.fr/caveat-emptor/#signaler',
    noter: estFirefox
      ? 'https://addons.mozilla.org/fr/firefox/addon/caveat-emptor@cyrilneau.fr/reviews/'
      : 'https://chromewebstore.google.com/detail/caveat-emptor/opnfoocdojcajlphpgeabdcbifnalflm/reviews',
  };
  const PIED = `<div class="pied">
    <a href="${LIENS.signaler}" target="_blank" rel="noopener">Signaler un bug, proposer une idée</a>
    <a href="${LIENS.noter}" target="_blank" rel="noopener">Noter l'extension</a>
  </div>`;

  // Remet les interrupteurs dans l'état enregistré (un autre onglet a pu le changer).
  async function relire(racine) {
    const { preferences = {} } = await chrome.storage.local.get('preferences');
    for (const i of racine.querySelectorAll('[data-pref]')) {
      i.checked = 'eteint' in i.dataset ? preferences[i.dataset.pref] === true : preferences[i.dataset.pref] !== false;
    }
  }

  // Branche les interrupteurs, le volet des drapeaux et les bulles. `change` est appelé après chaque enregistrement,
  // `placer` pose la bulle à côté de son rang, à gauche du panneau.
  // Les enregistrements passent l'un après l'autre : deux clics rapides ne s'écrasent pas.
  function brancher(racine, { change, placer }) {
    let file = Promise.resolve();
    for (const i of racine.querySelectorAll('[data-pref]')) {
      i.addEventListener('change', () => {
        const voulu = i.checked;
        file = file.then(async () => {
          const { preferences = {} } = await chrome.storage.local.get('preferences');
          preferences[i.dataset.pref] = voulu;
          await chrome.storage.local.set({ preferences });
          change();
        }).catch(() => {});
      });
    }
    const volet = racine.querySelector('.deplier');
    volet.addEventListener('click', () => volet.setAttribute('aria-expanded', volet.getAttribute('aria-expanded') !== 'true'));

    const bulle = racine.querySelector('.bulle');
    const cacherBulle = () => bulle.classList.remove('vue');
    for (const r of racine.querySelectorAll('[data-pourquoi]')) {
      const montrer = () => { bulle.textContent = r.dataset.pourquoi; placer(bulle, r); bulle.classList.add('vue'); };
      r.addEventListener('mouseenter', montrer);
      r.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) montrer(); });
      r.addEventListener('mouseleave', cacherBulle);
      r.addEventListener('focusout', cacherBulle);
    }
    return { cacherBulle };
  }

  // Marche / arrêt (remplace la pause de 30 minutes, 2026-12-19) : éteinte, l'extension ne fait plus rien sur amazon.fr
  // jusqu'à ce qu'on la rallume.
  const allumer = (oui) => (oui ? chrome.storage.local.remove('eteint') : chrome.storage.local.set({ eteint: true }));

  return { HTML, STYLE, PIED, LIENS, relire, brancher, allumer };
})();

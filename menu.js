// Caveat Emptor, © 2026 Cyril Neau. Licence GNU GPL v3 uniquement : https://www.gnu.org/licenses/gpl-3.0.html
// Le menu de l'extension (2026-12-11) : signaler un bug, mettre en pause 30 minutes, noter l'extension.
// Préférences (2026-12-12) : interrupteurs pour le tri, les suggestions, les cookies, le bandeau et Google Lens.
// Rien ne part d'ici : le message de bug s'écrit sur la page de l'extension, qui l'envoie par e-mail.
'use strict';

const DUREE = 30 * 60 * 1000;
const estFirefox = chrome.runtime.getURL('').startsWith('moz-extension:');
const trouver = (id) => document.getElementById(id);

trouver('signaler').href = 'https://portfolio.cyrilneau.fr/caveat-emptor/#signaler';
trouver('noter').href = estFirefox
  ? 'https://addons.mozilla.org/fr/firefox/addon/caveat-emptor@cyrilneau.fr/reviews/'
  : 'https://chromewebstore.google.com/detail/caveat-emptor/opnfoocdojcajlphpgeabdcbifnalflm/reviews';

let minuterie = null;
function afficher(fin) {
  clearTimeout(minuterie);
  const reste = (Number(fin) || 0) - Date.now();
  const enPause = reste > 0;
  document.body.classList.toggle('pause', enPause);
  trouver('pause').hidden = enPause;
  trouver('etat').hidden = !enPause;
  if (!enPause) return;
  const heure = new Date(Number(fin));
  trouver('etat').querySelector('p').textContent = `En pause jusqu'à\u00a0${heure.getHours()}\u00a0h\u00a0${String(heure.getMinutes()).padStart(2, '0')}`;
  minuterie = setTimeout(() => afficher(0), reste);
}

// tri.js recharge la page d'amazon.fr affichée derrière le menu. Les autres onglets changent à leur prochaine page : les
// recharger d'office pourrait effacer un texte en cours d'écriture.
async function rechargerOnglet() {
  try {
    const [onglet] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.tabs.sendMessage(onglet.id, { type: 'recharger' });
  } catch { /* l'onglet affiché n'est pas sur amazon.fr */ }
}

trouver('pause').addEventListener('click', async () => {
  const fin = Date.now() + DUREE;
  await chrome.storage.local.set({ pauseJusqua: fin });
  afficher(fin);
  trouver('reprendre').focus({ focusVisible: false });
  rechargerOnglet();
});

trouver('reprendre').addEventListener('click', async () => {
  await chrome.storage.local.remove('pauseJusqua');
  afficher(0);
  trouver('pause').focus({ focusVisible: false });
  rechargerOnglet();
});

chrome.storage.local.get('pauseJusqua').then((notes) => afficher(notes.pauseJusqua));

// Préférences (2026-12-12) : chaque interrupteur range son état dans « preferences », que tri.js lit à chaque page.
// Tout est allumé tant qu'on n'a rien éteint. La page d'amazon.fr affichée se recharge pour montrer le changement.
const interrupteurs = [...document.querySelectorAll('[data-pref]')];
function montrerReglages(oui) {
  trouver('boutons').hidden = oui;
  trouver('reglages').hidden = !oui;
  (oui ? trouver('retour') : trouver('preferences')).focus({ focusVisible: false });
}
trouver('preferences').addEventListener('click', () => montrerReglages(true));
trouver('retour').addEventListener('click', () => montrerReglages(false));

chrome.storage.local.get('preferences').then(({ preferences = {} }) => {
  for (const i of interrupteurs) i.checked = preferences[i.dataset.pref] !== false;
});
for (const i of interrupteurs) {
  i.addEventListener('change', async () => {
    const { preferences = {} } = await chrome.storage.local.get('preferences');
    preferences[i.dataset.pref] = i.checked;
    await chrome.storage.local.set({ preferences });
    rechargerOnglet();
  });
}

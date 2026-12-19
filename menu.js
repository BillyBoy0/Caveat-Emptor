// Caveat Emptor, © 2026 Cyril Neau. Licence GNU GPL v3 uniquement : https://www.gnu.org/licenses/gpl-3.0.html
// Le menu de l'icône : ses deux liens, les mêmes que dans la barre d'Amazon (reglages.js). Rien ne part d'ici : le message
// s'écrit sur la page de l'extension, qui l'envoie par e-mail.
'use strict';

for (const nom of ['noter', 'signaler']) document.getElementById(nom).href = caveatReglages.LIENS[nom];

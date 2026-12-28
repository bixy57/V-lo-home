// L'appli n'est essayée que dans Chrome. Ouverte ailleurs sur Android (Samsung Internet, page intégrée d'une autre appli),
// l'accueil passe dans Chrome tout seul si le navigateur le permet ; sinon un gros bouton le propose.
// À importer juste après « profils » : l'adresse est remise au propre avant que le reste de l'appli la lise.
import { $ } from './ui';

const ua = navigator.userAgent;
const android = /Android/.test(ua);
/** Page intégrée d'une autre appli : un lien vers Chrome peut y afficher une page d'erreur, on ne l'y lance donc jamais sans un toucher. */
const integree = /; wv\)/.test(ua);
/** Sur Android, dans un autre navigateur que Chrome. */
export const horsChrome = android && (!/Chrome\//.test(ua) || integree || /SamsungBrowser|EdgA|OPR/.test(ua));

/** Lien Android qui ouvre cette page dans Chrome ; sans Chrome sur le téléphone, le navigateur va à l'adresse de secours. */
export function lienChrome(recherche: string, secours: string, ancre = '') {
  const page = `${location.host}${location.pathname}`;
  return `intent://${page}${recherche}${ancre}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`${location.protocol}//${page}${secours}${ancre}`)};end`;
}

const ICI = 'resterIci', TENTE = 'chromeTente';
const q = new URLSearchParams(location.search), retour = q.has('ici') || q.has('essai');
// les liens spéciaux (invitation, télé, retour de Strava) gardent leur propre page
if (!q.has('event') && (retour || !location.search)) {
  if (q.has('ici')) sessionStorage.setItem(ICI, '1');
  if (retour) history.replaceState(null, '', location.pathname + location.hash);
  // appli installée, ou déjà utilisée dans ce navigateur : ses sorties y sont rangées, on ne l'en éloigne pas
  const dejaLa = !!localStorage.getItem('onboarded') || !!localStorage.getItem('profile') || matchMedia('(display-mode: standalone)').matches;
  if (horsChrome && !dejaLa && !sessionStorage.getItem(ICI)) {
    const sheet = $('chrome-sheet');
    $<HTMLAnchorElement>('chr-go').href = lienChrome('', '?ici=1', location.hash);
    $('chr-adresse').textContent = `${location.host}${location.pathname}`.replace(/\/$/, '');
    $('chr-ici').onclick = () => { sessionStorage.setItem(ICI, '1'); sheet.classList.add('hidden'); };
    sheet.classList.remove('hidden');
    // une seule tentative : refusée, elle ramène ici, sur le bouton
    if (!integree && !retour && !sessionStorage.getItem(TENTE)) {
      sessionStorage.setItem(TENTE, '1');
      // page entièrement chargée d'abord : une tentative refusée en silence laisse alors le bouton utilisable
      const passer = () => setTimeout(() => { if (!sessionStorage.getItem(ICI)) location.href = lienChrome('', '?essai=1', location.hash); }, 300);
      if (document.readyState === 'complete') passer(); else addEventListener('load', passer, { once: true });
    }
  }
}

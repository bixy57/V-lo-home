// Film en fond de l'accueil, comme l'écran titre d'un jeu : des plans du monde 3D, muets et en boucle.
// Il n'arrive qu'une fois l'accueil affiché ; tant qu'il ne tourne pas, le décor fixe reste en place.
const KEY = 'film';
export const filmOn = () => localStorage.getItem(KEY) !== '0';

type Net = { saveData?: boolean; effectiveType?: string };
/** Ni sur une connexion lente ou économe, ni pour qui a demandé moins d'animations. */
function allowed() {
  const net = (navigator as Navigator & { connection?: Net }).connection;
  return filmOn() && !net?.saveData && !/2g|3g/.test(net?.effectiveType ?? '') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** `wanted` : l'accueil est affiché et personne ne roule. */
export function setupFilm(wanted: () => boolean) {
  const v = document.getElementById('film') as HTMLVideoElement, wide = matchMedia('(min-aspect-ratio: 1/1)');
  let shape = '', armed = false, broken = false;
  const show = (on: boolean) => document.body.classList.toggle('film', on);

  function load() {
    const next = wide.matches ? 'large' : 'haut';
    if (next === shape) return;
    shape = next;
    v.replaceChildren(...[['webm', 'video/webm'], ['mp4', 'video/mp4']].map(([ext, type]) => Object.assign(document.createElement('source'), { src: `./film/${next}.${ext}`, type })));
    // aucun des deux formats ne passe : on garde le décor fixe
    v.lastElementChild!.addEventListener('error', () => { broken = true; show(false); });
    v.load();
  }
  /** Rend la mémoire et le décodeur vidéo : le monde 3D en a besoin en roulant. */
  function drop() {
    show(false);
    if (!shape) return;
    shape = '';
    v.pause(); v.replaceChildren(); v.load();
  }
  function sync() {
    if (!armed) return;
    if (!wanted() || !allowed() || broken) return document.body.classList.contains('riding') || !allowed() || broken ? drop() : (v.pause(), show(false));
    if (document.hidden) return v.pause();
    load();
    v.play().then(() => { if (wanted()) show(true); }).catch(() => { /* lecture refusée (économie d'énergie) : décor fixe */ });
  }
  document.addEventListener('visibilitychange', sync);
  wide.addEventListener('change', sync);
  const arm = () => setTimeout(() => { armed = true; sync(); }, 1200);
  if (document.readyState === 'complete') arm(); else addEventListener('load', arm, { once: true });
  return { sync, set(on: boolean) { localStorage.setItem(KEY, on ? '1' : '0'); sync(); } };
}

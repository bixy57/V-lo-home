// Nouvelle version en ligne ? On compare le script chargé avec celui que le site sert maintenant.
const SCRIPT = /assets\/(?:main|tv)-[\w-]+\.js/;
export async function newVersion() {
  const mine = [...document.scripts].map((s) => s.src.match(SCRIPT)?.[0]).find(Boolean);
  if (!mine) return false;
  try {
    const r = await fetch(location.pathname, { cache: 'no-store' });
    const now = r.ok ? (await r.text()).match(SCRIPT)?.[0] : undefined;
    return !!now && now !== mine;
  } catch { return false; }
}

/**
 * Page gardée en mémoire par le navigateur (jusqu'à 10 min) alors qu'une nouvelle version vient d'être mise en ligne :
 * les fichiers chargés plus tard, comme le monde 3D, n'existent plus sur le site. On recharge la page, sauf si c'est interdit
 * (séance en cours) ou si l'on vient déjà de le faire.
 */
export async function reloadIfStale(allowed: () => boolean) {
  const last = Number(sessionStorage.getItem('rechargeA') ?? 0);
  if (Date.now() - last < 60000 || !(await newVersion()) || !allowed()) return false;
  sessionStorage.setItem('rechargeA', String(Date.now()));
  location.reload();
  return true;
}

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

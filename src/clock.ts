// Heure commune à tous les appareils d'un groupe. L'horloge d'un téléphone peut avancer ou retarder de plus d'une minute :
// un départ « dans 10 s » serait alors déjà passé pour l'un et lointain pour l'autre. On se cale donc sur l'heure du site.

let off = 0;
let busy: Promise<void> | undefined;
let doneAt = 0;

/** Heure du site (ms), à utiliser pour tout ce qui se compare entre appareils. */
export const now = () => Date.now() + off;
/** Avance (+) ou retard (−) de l'horloge de cet appareil, en ms. */
export const clockSkew = () => -off;

/** Une mesure : l'en-tête Date est à la seconde près, l'écart est donc compris entre deux bornes. */
async function sample(): Promise<[number, number] | undefined> {
  const t0 = Date.now();
  const r = await fetch(`${location.pathname}?h=${t0}`, { method: 'HEAD', cache: 'no-store' });
  const t1 = Date.now(), d = Date.parse(r.headers.get('date') ?? '');
  return Number.isNaN(d) || Number(r.headers.get('age') ?? 0) > 0 ? undefined : [d - t1, d + 1000 - t0];
}

/** Rend la main dès la première mesure (à une demi-seconde près), puis affine en quelques secondes. */
export function syncClock(force = false): Promise<void> {
  if (busy) return busy;
  if (!force && Date.now() - doneAt < 5 * 60_000 && doneAt <= Date.now()) return Promise.resolve();
  let first = () => {};
  const ready = new Promise<void>((r) => (first = r));
  busy = ready;
  void (async () => {
    let lo = -Infinity, hi = Infinity;
    for (let i = 0; i < 6; i++) {
      const s = await sample().catch(() => undefined);
      if (s) {
        if (s[0] > hi || s[1] < lo) [lo, hi] = s; else { lo = Math.max(lo, s[0]); hi = Math.min(hi, s[1]); }
        off = Math.round((lo + hi) / 2);
        doneAt = Date.now();
      }
      first();
      if (hi - lo < 250) break;
      // la mesure suivante tombe là où elle coupe l'intervalle en deux : juste au changement de seconde supposé
      const wait = lo === -Infinity ? 500 : 1000 - (((Date.now() + 40 + off) % 1000) + 1000) % 1000;
      await new Promise((r) => setTimeout(r, wait));
    }
  })().finally(() => { busy = undefined; first(); });
  return ready;
}

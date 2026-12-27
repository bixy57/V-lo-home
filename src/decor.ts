// Gros calculs du décor réel : lecture de l'IGN, relevé laser, couleurs des façades. Ici, rien ne touche à la page :
// ces fonctions tournent dans decor.worker.ts, et sur la page seulement si le navigateur ne sait pas faire autrement.
import type { Route } from './route';
import { CACHE, type RealData } from './real';
import { fromIgn } from './ign';
import { scan } from './lidar';
import { facades } from './facade';

type Way = Pick<Route, 'points' | 'lengthM'>;
type Path = [number, number][];
const open = () => caches.open(CACHE).catch(() => undefined);
const save = async (key: string, c: RealData) => { await (await open())?.put(key, new Response(JSON.stringify(c))).catch(() => {}); };
/** morceaux dont les façades restent à chercher, et s'ils méritent d'être gardés sur l'appareil */
const kept = new Map<string, { c: RealData; keep: boolean }>();

export const jobs = {
  /** Morceau du parcours : gardé d'une sortie précédente, sinon demandé à l'IGN et complété au laser ; rien hors de France. */
  async land(signal: AbortSignal, route: Way, from: number, to: number, key: string, path: Path, coarse: boolean): Promise<RealData | undefined> {
    const old = await (await open())?.match(key).then((r) => r?.json() as Promise<RealData> | undefined);
    if (old) { if (!old.seen) kept.set(key, { c: old, keep: true }); return old; }
    const c = await fromIgn(route as Route, from, to, signal);
    if (!c) return undefined;
    // relevé laser : quatorze secondes au plus, sinon le décor s'en passe cette fois
    const whole = await scan(c, path, AbortSignal.any([signal, AbortSignal.timeout(14000)]), coarse).catch(() => false);
    if (whole) await save(key, c);
    kept.set(key, { c, keep: whole });
    return c;
  },
  /** Maisons d'en face, de l'autre côté de la frontière. */
  across: (signal: AbortSignal, route: Way, from: number, to: number) => fromIgn(route as Route, from, to, signal, false),
  /** Couleurs des façades d'un morceau déjà lu : premier point du contour et couleur. */
  async walls(signal: AbortSignal, key: string, path: Path, most: number): Promise<RealData['tint']> {
    const k = kept.get(key); if (!k) return undefined;
    kept.delete(key);
    const { c, keep } = k, limit = AbortSignal.timeout(90000), found = await facades(c, path, AbortSignal.any([signal, limit]), most);
    if (!found || signal.aborted) return undefined;
    for (const [i, hue] of found) c.b[i][4] = hue;
    if (!limit.aborted && keep) { c.seen = true; await save(key, c); }
    return [...found].map(([i, hue]) => [c.b[i][5][0], c.b[i][5][1], hue]);
  },
};
export type Jobs = typeof jobs;

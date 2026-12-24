// Mode démo : sauter d'un monument à l'autre, et rejoindre un parcours livré depuis son propre départ (sur l'appareil seulement).
import { haversine, parseGpx, type Route } from './route';
import { roadGpx, type HomeStart } from './library';

/** Survol : centre visé, rayon, hauteur de la caméra et de la visée (m), angles de départ et d'arrivée (degrés, 0 = est, 90 = sud). */
export interface Look { lat: number; lon: number; r: number; up: number; aim: number; a0: number; a1: number }
interface Stop { name: string; lat: number; lon: number; look?: Look }
export interface Halt extends Stop { d: number }

const STOPS: Record<string, Stop[]> = {
  'demo-michael': [
    { name: 'Église de Cuvry', lat: 49.0439, lon: 6.15936, look: { lat: 49.04402, lon: 6.1592, r: 48, up: 20, aim: 8, a0: 20, a1: 110 } },
    { name: 'EHPAD de Cuvry', lat: 49.04208, lon: 6.15694, look: { lat: 49.0420, lon: 6.1535, r: 105, up: 42, aim: 0, a0: 15, a1: 120 } },
    { name: 'Cathédrale de Metz', lat: 49.12009, lon: 6.17435, look: { lat: 49.12022, lon: 6.17565, r: 150, up: 62, aim: 32, a0: 175, a1: 40 } },
    { name: 'Opéra-Théâtre', lat: 49.12112, lon: 6.17317, look: { lat: 49.12165, lon: 6.1727, r: 100, up: 34, aim: 6, a0: 25, a1: 110 } },
    { name: 'Temple Neuf', lat: 49.12096, lon: 6.17184, look: { lat: 49.12066, lon: 6.17195, r: 100, up: 34, aim: 17, a0: 120, a1: 0 } },
    { name: 'Restos avant le Waves', lat: 49.07874, lon: 6.10395, look: { lat: 49.07918, lon: 6.10395, r: 112, up: 36, aim: 0, a0: 125, a1: 35 } },
    { name: 'Waves', lat: 49.08079, lon: 6.10077, look: { lat: 49.0820, lon: 6.1035, r: 330, up: 120, aim: 0, a0: 150, a1: 40 } },
    { name: 'Dans la boucle du Waves', lat: 49.08296, lon: 6.10432 },
    { name: 'Aqueduc de Jouy', lat: 49.06633, lon: 6.08065, look: { lat: 49.0653, lon: 6.0800, r: 85, up: 24, aim: 10, a0: -100, a1: -20 } },
    { name: 'Église d’Arry', lat: 48.99734, lon: 6.05679, look: { lat: 48.99589, lon: 6.05857, r: 60, up: 26, aim: 7, a0: 215, a1: 110 } },
    { name: 'Côte d’Arry', lat: 48.99373, lon: 6.05853 },
    { name: 'Sommet de la côte', lat: 48.99169, lon: 6.0648 },
    { name: 'Place Duroc', lat: 48.90311, lon: 6.05552, look: { lat: 48.9027, lon: 6.0549, r: 95, up: 46, aim: 2, a0: 120, a1: 20 } },
  ],
};
/** Monuments du parcours, dans l'ordre, avec leur distance depuis le départ. */
export function haltsOf(route: Route | null | undefined): Halt[] {
  const out: Halt[] = [];
  let from = 0;
  for (const s of STOPS[route?.real ?? ''] ?? []) {
    let best = Infinity, d = -1;
    for (const p of route!.points) { if (p.d < from) continue; const e = haversine(p, s); if (e < best - 0.5) { best = e; d = p.d; } else if (best < 25 && p.d > d + 400) break; }
    if (best < 60) { out.push({ ...s, d }); from = d; }
  }
  return out;
}

export const NEAR_HOME = 6000;
/** Prolonge un parcours livré depuis mon départ. Le trajet est calculé et gardé sur l'appareil ; `base` reste le parcours public. */
export async function fromHome(base: Route, h: HomeStart): Promise<Route> {
  const s = base.points[0], gap = haversine(h, s);
  if (gap > NEAR_HOME) throw new Error('ton départ est trop loin de ce parcours');
  if (gap < 40) return base;
  const link = parseGpx(await roadGpx([[h.lat, h.lon], [s.lat, s.lon]]));
  const last = link.points[link.points.length - 1], up = s.ele - last.ele, points = link.points.filter((p) => haversine(p, s) > 6).map((p) => ({ ...p, ele: p.ele + up }));
  if (!points.length) return base;
  const join = points[points.length - 1].d + haversine(points[points.length - 1], s);
  for (const p of base.points) points.push({ ...p, d: p.d + join });
  let climb = 0; for (let i = 1; i < points.length; i++) climb += Math.max(0, points[i].ele - points[i - 1].ele);
  return { ...base, points, lengthM: points[points.length - 1].d, climbM: Math.round(climb), base };
}

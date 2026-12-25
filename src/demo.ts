// Mode démo : sauter d'un monument à l'autre, et rejoindre un parcours livré depuis son propre départ (sur l'appareil seulement).
import { haversine, parseGpx, type Route } from './route';
import { HOME_LINK, roadGpx, type HomeStart } from './library';

/** Survol : centre visé, rayon, hauteur de la caméra et de la visée (m), angles de départ et d'arrivée (degrés, 0 = est, 90 = sud). */
export interface Look { lat: number; lon: number; r: number; up: number; aim: number; a0: number; a1: number; home?: boolean }
interface Stop { name: string; lat: number; lon: number; look?: Look }
export interface Halt extends Stop { d: number }

const STOPS: Record<string, Stop[]> = {
  'nocti-run': [
    { name: 'Place de la Comédie', lat: 49.1215, lon: 6.1738, look: { lat: 49.12165, lon: 6.1727, r: 100, up: 34, aim: 6, a0: 25, a1: 110 } },
    { name: 'Porte des Allemands', lat: 49.1179, lon: 6.1847, look: { lat: 49.1178, lon: 6.1856, r: 75, up: 26, aim: 6, a0: 200, a1: 100 } },
    { name: 'Place Saint-Louis', lat: 49.1164, lon: 6.1789, look: { lat: 49.1164, lon: 6.1785, r: 75, up: 42, aim: 4, a0: 60, a1: 150 } },
    { name: 'Arsenal', lat: 49.1148, lon: 6.1713, look: { lat: 49.1146, lon: 6.1706, r: 105, up: 40, aim: 5, a0: 290, a1: 200 } },
    { name: 'Palais du Gouverneur', lat: 49.1133, lon: 6.1671, look: { lat: 49.1133, lon: 6.1686, r: 60, up: 28, aim: 6, a0: 40, a1: -40 } },
    { name: 'Plan d’eau', lat: 49.1154, lon: 6.1624 },
    { name: 'Temple Neuf', lat: 49.1195, lon: 6.1699, look: { lat: 49.12066, lon: 6.17195, r: 100, up: 34, aim: 17, a0: 120, a1: 0 } },
    { name: 'Palais de justice', lat: 49.1191, lon: 6.1714, look: { lat: 49.1172, lon: 6.1706, r: 95, up: 40, aim: 8, a0: 300, a1: 200 } },
    { name: 'Cathédrale de Metz', lat: 49.1204, lon: 6.1762, look: { lat: 49.12022, lon: 6.17565, r: 150, up: 62, aim: 32, a0: 175, a1: 40 } },
  ],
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
  'gand-1': [
    { name: 'Graslei et Korenlei', lat: 51.05388, lon: 3.7206, look: { lat: 51.0547, lon: 3.7209, r: 95, up: 34, aim: 9, a0: 215, a1: 130 } },
    { name: 'Église Saint-Nicolas', lat: 51.0542, lon: 3.7223, look: { lat: 51.05397, lon: 3.7229, r: 120, up: 60, aim: 26, a0: 200, a1: 290 } },
    { name: 'Beffroi', lat: 51.0542, lon: 3.7250, look: { lat: 51.05366, lon: 3.72479, r: 130, up: 70, aim: 38, a0: 200, a1: 320 } },
    { name: 'Hôtel de ville', lat: 51.0548, lon: 3.7258, look: { lat: 51.05451, lon: 3.72489, r: 95, up: 45, aim: 8, a0: 30, a1: -70 } },
    { name: 'Église Saint-Jacques', lat: 51.0561, lon: 3.7279, look: { lat: 51.05655, lon: 3.72765, r: 95, up: 45, aim: 14, a0: 150, a1: 40 } },
    { name: 'Nieuwe Dokken', lat: 51.0652, lon: 3.7364 },
  ],
  'gand-4': [
    { name: 'Stade de La Gantoise', lat: 51.0161, lon: 3.7338, look: { lat: 51.01607, lon: 3.73382, r: 190, up: 95, aim: 0, a0: -60, a1: 40 } },
    { name: 'Bibliothèque De Krook', lat: 51.0484, lon: 3.7288, look: { lat: 51.04907, lon: 3.72879, r: 100, up: 45, aim: 8, a0: 100, a1: 10 } },
    { name: 'La Bijloke', lat: 51.0436, lon: 3.7193 },
    { name: 'Topsporthal', lat: 51.0494, lon: 3.6870, look: { lat: 51.04897, lon: 3.68501, r: 150, up: 60, aim: 0, a0: -40, a1: 60 } },
  ],
  'nancy-10km': [
    { name: 'Rue Saint-Jean', lat: 48.6903, lon: 6.1812, look: { lat: 48.68994, lon: 6.1802, r: 62, up: 19, aim: 4, a0: -33, a1: -23 } },
    { name: 'Parc Sainte-Marie', lat: 48.6806, lon: 6.1711, look: { lat: 48.6806, lon: 6.1705, r: 115, up: 52, aim: 0, a0: 10, a1: 80 } },
    { name: 'Nancy Thermal', lat: 48.6796, lon: 6.1701, look: { lat: 48.6793, lon: 6.1688, r: 120, up: 48, aim: 6, a0: 20, a1: -70 } },
    { name: 'Campus Artem', lat: 48.6742, lon: 6.1702, look: { lat: 48.6736, lon: 6.1712, r: 125, up: 42, aim: 5, a0: -55, a1: 25 } },
    { name: 'Porte Sainte-Catherine', lat: 48.69557, lon: 6.18993, look: { lat: 48.69557, lon: 6.18993, r: 40, up: 12, aim: 5, a0: -60, a1: 5 } },
    { name: 'Parc de la Pépinière', lat: 48.6976, lon: 6.1838, look: { lat: 48.69714, lon: 6.1826, r: 80, up: 46, aim: 0, a0: 60, a1: 150 } },
    { name: 'Place de la Carrière', lat: 48.6958, lon: 6.1821, look: { lat: 48.6961, lon: 6.1819, r: 110, up: 42, aim: 5, a0: 60, a1: -30 } },
    { name: 'Arc Héré', lat: 48.69495, lon: 6.18255 },
    { name: 'Place Stanislas', lat: 48.6938, lon: 6.1832, look: { lat: 48.69356, lon: 6.18331, r: 112, up: 50, aim: 4, a0: -115, a1: -30 } },
  ],
  'nancy-places': [
    { name: 'Place Stanislas', lat: 48.6936, lon: 6.1833, look: { lat: 48.69356, lon: 6.18331, r: 112, up: 50, aim: 4, a0: -115, a1: -30 } },
    { name: 'Place de la Carrière', lat: 48.6958, lon: 6.1821, look: { lat: 48.6961, lon: 6.1819, r: 110, up: 42, aim: 5, a0: 60, a1: -30 } },
    { name: 'Parc de la Pépinière', lat: 48.6976, lon: 6.1831, look: { lat: 48.69714, lon: 6.1826, r: 80, up: 46, aim: 0, a0: 60, a1: 150 } },
    { name: 'Porte Désilles et cours Léopold', lat: 48.698, lon: 6.175, look: { lat: 48.69797, lon: 6.17417, r: 60, up: 22, aim: 6, a0: 20, a1: 110 } },
    { name: 'Place Carnot', lat: 48.6943, lon: 6.1774, look: { lat: 48.69424, lon: 6.17687, r: 110, up: 42, aim: 6, a0: -30, a1: 60 } },
    { name: 'Parc Sainte-Marie', lat: 48.6806, lon: 6.1711, look: { lat: 48.6806, lon: 6.1705, r: 115, up: 52, aim: 0, a0: 10, a1: 80 } },
    { name: 'Campus Artem', lat: 48.6742, lon: 6.1702, look: { lat: 48.6736, lon: 6.1712, r: 125, up: 42, aim: 5, a0: -55, a1: 25 } },
    { name: 'Rue Saint-Jean', lat: 48.6903, lon: 6.1812, look: { lat: 48.68994, lon: 6.1802, r: 62, up: 19, aim: 4, a0: -33, a1: -23 } },
  ],
};
/** Monuments du parcours, dans l'ordre, avec leur distance depuis le départ. */
export function haltsOf(route: Route | null | undefined): Halt[] {
  const out: Halt[] = [];
  let from = 0;
  // ma maison d'abord : la caméra se place dans la rue, les angles partent de la direction de la rue
  if (route?.start) out.push({ name: 'Chez moi', ...route.start, d: 0, look: { ...route.start, r: 25, up: 8, aim: 2.6, a0: -50, a1: 8, home: true } });
  for (const s of STOPS[route?.real ?? ''] ?? []) {
    let best = Infinity, d = -1;
    for (const p of route!.points) { if (p.d < from) continue; const e = haversine(p, s); if (e < best - 0.5) { best = e; d = p.d; } else if (best < 25 && p.d > d + 400) break; }
    if (best < 60) { out.push({ ...s, d }); from = d; }
  }
  return out;
}

type P = { lat: number; lon: number; ele: number };
/** Trajet de secours par la route si BRouter ne répond pas : itinéraire OSRM, altitudes de l'IGN. */
async function backup(a: { lat: number; lon: number }, b: { lat: number; lon: number }): Promise<P[]> {
  const r = await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(9000) });
  const line = ((await r.json()) as { routes: { geometry: { coordinates: [number, number][] } }[] }).routes[0].geometry.coordinates;
  const few = line.length > 150 ? line.filter((_, i) => i % Math.ceil(line.length / 150) === 0 || i === line.length - 1) : line;
  let ele: number[] = [];
  try { ele = ((await (await fetch(`https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${few.map((q) => q[0]).join('|')}&lat=${few.map((q) => q[1]).join('|')}&resource=ign_rge_alti_wld&delimiter=|&zonly=true`, { signal: AbortSignal.timeout(9000) })).json()) as { elevations: number[] }).elevations; } catch { /* tant pis : à plat */ }
  return few.map(([lon, lat], i) => ({ lat, lon, ele: ele[i] > -100 ? ele[i] : 0 }));
}
/** Trajet de chez moi au départ du parcours, gardé sur l'appareil pour les fois suivantes. */
async function homeLink(a: { lat: number; lon: number }, b: { lat: number; lon: number }): Promise<P[]> {
  const key = [a.lat, a.lon, b.lat, b.lon].join();
  try { const c = JSON.parse(localStorage.getItem(HOME_LINK) ?? 'null') as { key: string; pts: P[] } | null; if (c?.key === key) return c.pts; } catch { /* à refaire */ }
  const slow = new Promise<never>((_, no) => setTimeout(() => no(new Error('trop long')), 9000));
  const pts = await Promise.race([roadGpx([[a.lat, a.lon], [b.lat, b.lon]]), slow]).then((x) => parseGpx(x).points.map(({ lat, lon, ele }) => ({ lat, lon, ele }))).catch(() => backup(a, b));
  try { localStorage.setItem(HOME_LINK, JSON.stringify({ key, pts })); } catch { /* cache plein */ }
  return pts;
}

export const NEAR_HOME = 6000;
/** Prolonge un parcours livré depuis mon départ. Le trajet est calculé et gardé sur l'appareil ; `base` reste le parcours public. */
export async function fromHome(base: Route, h: HomeStart): Promise<Route> {
  const s = base.points[0], gap = haversine(h, s);
  if (gap > NEAR_HOME) throw new Error('ton départ est trop loin de ce parcours');
  if (gap < 40) return base;
  const link = await homeLink(h, s), up = s.ele - link[link.length - 1].ele, points: Route['points'] = [];
  for (const p of link) { const q = points[points.length - 1]; if (haversine(p, s) > 6) points.push({ ...p, ele: p.ele + up, d: q ? q.d + haversine(q, p) : 0 }); }
  if (!points.length) return base;
  const join = points[points.length - 1].d + haversine(points[points.length - 1], s);
  for (const p of base.points) points.push({ ...p, d: p.d + join });
  let climb = 0; for (let i = 1; i < points.length; i++) climb += Math.max(0, points[i].ele - points[i - 1].ele);
  return { ...base, points, lengthM: points[points.length - 1].d, climbM: Math.round(climb), base, start: { lat: h.lat, lon: h.lon } };
}

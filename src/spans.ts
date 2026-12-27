// Ponts du parcours, d'après la BD TOPO de l'IGN : ceux que la route emprunte (avec les voies qui passent dessous) et ceux qui passent au-dessus d'elle.
import type { Route } from './route';
import { positionAt } from './route';

const KZ = 110540;
type Q3 = [number, number, number];
export interface Way3 { /** [lat, lon, altitude] */ p: Q3[]; /** demi-largeur (m) */ half: number; rail?: boolean }
export interface Spans {
  /** ponts empruntés : tablier et voies en contrebas */
  decks: { line: Way3; under: Way3[] }[];
  /** ponts qui enjambent le parcours : hauteur du tablier au-dessus de la route */
  overs: (Way3 & { up: number; d: number; /** altitudes inconnues : tablier plat, piles et rampes d'accès dessinées */ ramp?: boolean })[];
}
interface Feature { id: string; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } | null }

async function ask(layer: string, props: string, filter: string, signal: AbortSignal): Promise<Feature[]> {
  const u = `https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:${layer}&PROPERTYNAME=geometrie,${props}&COUNT=3000&CQL_FILTER=${encodeURIComponent(filter)}`;
  const r = await fetch(u, { signal }); if (!r.ok) throw new Error(`IGN ${layer} ${r.status}`);
  return ((await r.json()) as { features: Feature[] }).features;
}
const ways = (f: Feature, rail: boolean): Way3[] => {
  const g = f.geometry; if (!g) return [];
  const half = rail ? 1.2 + Math.max(1, Number(f.properties.nombre_de_voies) || 1) * 1.6 : Math.max(1.5, (Number(f.properties.largeur_de_chaussee) || 3) / 2 + 0.8);
  return ((g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) as number[][][]).filter((l) => l.length > 1 && l.every((q) => q[2] > -50)).map((l) => ({ p: l.map((q): Q3 => [q[1], q[0], q[2]]), half, rail }));
};
const box = (la0: number, lo0: number, la1: number, lo1: number) => `BBOX(geometrie,${[lo0, la0, lo1, la1].map((v) => v.toFixed(5)).join(',')},'EPSG:4326')`;

export async function findSpans(route: Route, signal: AbortSignal): Promise<Spans> {
  const o = route.points[0], k = 111320 * Math.cos((o.lat * Math.PI) / 180), out: Spans = { decks: [], overs: [] };
  const path: { x: number; y: number; d: number }[] = []; let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
  for (let d = 0; d <= route.lengthM; d += 10) { const p = positionAt(route, d); path.push({ x: (p.lon - o.lon) * k, y: (p.lat - o.lat) * KZ, d }); la0 = Math.min(la0, p.lat); la1 = Math.max(la1, p.lat); lo0 = Math.min(lo0, p.lon); lo1 = Math.max(lo1, p.lon); }
  if ((la1 - la0) * (lo1 - lo0) > 0.25) return out; // parcours immense : trop à demander
  const xy = (q: Q3): [number, number] => [(q[1] - o.lon) * k, (q[0] - o.lat) * KZ];
  // recherche rapide : points du parcours rangés par cases de 60 m
  const grid = new Map<string, number[]>(); path.forEach((p, i) => { const c = `${Math.round(p.x / 60)},${Math.round(p.y / 60)}`; const l = grid.get(c); if (l) l.push(i); else grid.set(c, [i]); });
  const around = (x: number, y: number) => { const r: number[] = [], a = Math.round(x / 60), b = Math.round(y / 60); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) r.push(...(grid.get(`${a + i},${b + j}`) ?? [])); return r; };
  /** où une voie croise le parcours : distance, altitude, et sinus de l'angle */
  const cross = (w: Way3) => {
    for (let s = 0; s + 1 < w.p.length; s++) {
      const [ax, ay] = xy(w.p[s]), [bx, by] = xy(w.p[s + 1]), L = Math.hypot(bx - ax, by - ay) || 1;
      const near = new Set<number>(); for (let t = 0; t <= L; t += 50) for (const i of around(ax + ((bx - ax) * t) / L, ay + ((by - ay) * t) / L)) near.add(i); for (const i of around(bx, by)) near.add(i);
      for (const i of near) {
        const p = path[i], q = path[i + 1]; if (!q) continue;
        const rx = q.x - p.x, ry = q.y - p.y, det = rx * (by - ay) - ry * (bx - ax); if (Math.abs(det) < 1e-6) continue;
        const t = ((ax - p.x) * (by - ay) - (ay - p.y) * (bx - ax)) / det, u = ((ax - p.x) * ry - (ay - p.y) * rx) / det;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { d: p.d + t * 10, z: w.p[s][2] + (w.p[s + 1][2] - w.p[s][2]) * u, sin: Math.abs(det) / (L * (Math.hypot(rx, ry) || 1)) };
      }
    }
    return undefined;
  };
  /** la voie est celle du parcours : tous ses points le touchent, dans le même sens */
  const same = (w: Way3) => {
    const a = xy(w.p[0]), b = xy(w.p[w.p.length - 1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return w.p.every((q) => { const [x, y] = xy(q); return around(x, y).some((i) => { const p = path[i], n = path[i + 1] ?? path[i - 1]; return Math.hypot(p.x - x, p.y - y) < 9 && (L < 6 || Math.abs(((n.x - p.x) * (b[0] - a[0]) + (n.y - p.y) * (b[1] - a[1])) / (L * (Math.hypot(n.x - p.x, n.y - p.y) || 1))) > 0.8); }); });
  };
  const all = box(la0, lo0, la1, lo1), high = `${all} AND position_par_rapport_au_sol IN ('1','2','3')`;
  const [roads, rails] = await Promise.all([ask('troncon_de_route', 'largeur_de_chaussee', high, signal), ask('troncon_de_voie_ferree', 'nombre_de_voies', high, signal)]);
  const up = [...roads.flatMap((f) => ways(f, false)), ...rails.flatMap((f) => ways(f, true))];
  const decks: Way3[] = [], overs: { w: Way3; d: number; z: number }[] = [];
  for (const w of up) { if (!w.rail && same(w)) decks.push(w); else { const c = cross(w); if (c && c.sin > 0.35) overs.push({ w, d: c.d, z: c.z }); } }
  const spots = [...decks.map((w) => w.p[w.p.length >> 1]), ...overs.map((v) => { const p = positionAt(route, v.d); return [p.lat, p.lon, 0] as Q3; })].slice(0, 40);
  if (!spots.length) return out;
  const M = 45, low = `(${spots.map((q) => box(q[0] - M / KZ, q[1] - M / k, q[0] + M / KZ, q[1] + M / k)).join(' OR ')}) AND position_par_rapport_au_sol IN ('0','-1')`;
  const [r0, t0] = await Promise.all([ask('troncon_de_route', 'largeur_de_chaussee', low, signal), ask('troncon_de_voie_ferree', 'nombre_de_voies', low, signal)]);
  const ground = [...r0.flatMap((f) => ways(f, false)), ...t0.flatMap((f) => ways(f, true))], hits = ground.map((w) => ({ w, c: cross(w) }));
  for (const line of decks) {
    const z = line.p[line.p.length >> 1][2], [x, y] = xy(line.p[line.p.length >> 1]);
    const under = hits.filter(({ w, c }) => c && z - c.z > 3 && z - c.z < 40 && w.p.some((q) => { const [a, b] = xy(q); return Math.hypot(a - x, b - y) < 900; }) && line.p.some(() => { const p = positionAt(route, c.d); return Math.hypot((p.lon - o.lon) * k - x, (p.lat - o.lat) * KZ - y) < 45; })).map((v) => v.w);
    if (under.length) out.decks.push({ line, under });
  }
  for (const v of overs) {
    // altitude de la route du parcours, prise sur sa propre voie au même endroit
    const p = positionAt(route, v.d), x = (p.lon - o.lon) * k, y = (p.lat - o.lat) * KZ; let best = 25, z = NaN;
    for (const w of ground) if (!w.rail) for (let s = 0; s + 1 < w.p.length; s++) {
      const [ax, ay] = xy(w.p[s]), [bx, by] = xy(w.p[s + 1]), L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)), d = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y);
      if (d < best) { best = d; z = w.p[s][2] + (w.p[s + 1][2] - w.p[s][2]) * t; }
    }
    if (z === z && v.z - z > 2) out.overs.push({ ...v.w, d: v.d, up: Math.max(4.4, Math.min(16, v.z - z)) + (v.w.p[0][2] - v.z) });
  }
  return out;
}

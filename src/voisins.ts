// Pays voisins : le décor de l'autre côté de la frontière, livré avec l'appli par cases (tools/voisins, tiré d'Overture Maps et d'OpenStreetMap).
// Les cases couvrent toute une région : rien n'y dit où passent les parcours importés, qui restent sur l'appareil.
import { positionAt, type Route } from './route';
import type { Spans } from './spans';
import { AREA, KZ, kxAt, type RealData } from './real';

/** Régions livrées : pays et rectangle (ouest, sud, est, nord). */
const ZONES = [{ id: 'sarre', land: 'de' as const, box: [6.58, 49.1, 7.1, 49.38] }];
/** Taille d'une case (degrés), comme dans tools/voisins/emit.py. */
const LA = 0.02, LO = 0.03;

export interface Zone { id: string; land: 'de'; tiles: Set<string>; edge: [number, number][] }

const files = new Map<string, Promise<{ tiles: string[]; edge: [number, number][] } | undefined>>();
function index(id: string) {
  let f = files.get(id);
  if (!f) { f = fetch(`./zones/${id}/index.json`).then((r) => (r.ok ? r.json() : undefined)).catch(() => { files.delete(id); return undefined; }); files.set(id, f); }
  return f;
}

/** Photo aérienne du pays voisin pour une case de carte web (Sarre : LVGL, service gratuit et ouvert). `first` : la case est surtout de l'autre côté. */
export async function neighbourPhoto(z: number, x: number, y: number, lat: number, lon: number): Promise<{ url: string; first: boolean } | undefined> {
  const zone = ZONES.find(({ box }) => lon > box[0] - 0.02 && lon < box[2] + 0.02 && lat > box[1] - 0.02 && lat < box[3] + 0.02); if (!zone) return undefined;
  const j = await index(zone.id); if (!j) return undefined;
  const W = 20037508.342789244, s = (2 * W) / 2 ** z, x0 = x * s - W, y1 = W - y * s, first = abroadAt(j, lat, lon);
  // loin à l'intérieur de la France : inutile de demander au voisin
  if (!first && ![[0.01, 0], [-0.01, 0], [0, 0.015], [0, -0.015]].some(([a, b]) => abroadAt(j, lat + a, lon + b))) return undefined;
  return { first, url: `https://geoportal.saarland.de/freewms/truedop2026?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=sl_dop20_rgb&STYLES=&CRS=EPSG:3857&BBOX=${x0},${y1 - s},${x0 + s},${y1}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg` };
}

/** Région livrée que traverse le parcours, s'il y en a une. */
export async function zoneOf(route: Route): Promise<Zone | undefined> {
  const z = ZONES.find(({ box }) => { for (let d = 0; d <= route.lengthM; d += 400) { const p = positionAt(route, d); if (p.lon > box[0] && p.lon < box[2] && p.lat > box[1] && p.lat < box[3]) return true; } return false; });
  if (!z) return undefined;
  const j = await index(z.id);
  return j && { id: z.id, land: z.land, tiles: new Set(j.tiles), edge: j.edge };
}

/** Le parcours est-il passé de l'autre côté de la frontière, à cette distance ? */
export function abroad(z: Zone, route: Route, d: number) {
  const { lat, lon } = positionAt(route, d);
  return abroadAt(z, lat, lon);
}

/** Case d'une carte web dont le centre est de l'autre côté de la frontière. */
export function abroadAt(z: Pick<Zone, 'edge'>, lat: number, lon: number) {
  const E = z.edge; let on = false;
  for (let i = 0, j = E.length - 1; i < E.length; j = i++) if (E[i][0] > lat !== E[j][0] > lat && lon < ((E[j][1] - E[i][1]) * (lat - E[i][0])) / (E[j][0] - E[i][0]) + E[i][1]) on = !on;
  return on;
}

/** La France se voit-elle depuis ce bout de route, côté voisin ? */
export function beside(z: Zone, route: Route, from: number, to: number) {
  for (let d = from; ; d = Math.min(to, d + 100)) {
    const { lat, lon } = positionAt(route, d), k = kxAt(lat);
    for (const a of [-300, 0, 300]) for (const b of [-300, 0, 300]) if (!abroadAt(z, lat + a / KZ, lon + b / k)) return true;
    if (d >= to) return false;
  }
}

/** hauteur du tablier au-dessus de la route ou de la berge (m) : le passage libre habituel, la vraie cote n'est pas publiée */
const DECK = 5.6;
/** Ponts du pays voisin qui enjambent le parcours, et ceux que l'on voit tout près en longeant la rivière. */
export async function neighbourBridges(route: Route, signal: AbortSignal): Promise<Spans['overs']> {
  const z = await zoneOf(route); if (!z) return [];
  const r = await fetch(`./zones/${z.id}/ponts.json`, { signal }); if (!r.ok) return [];
  const o = route.points[0], k = kxAt(o.lat), S = 300, grid = new Map<string, { x: number; y: number; d: number }[]>(), out: Spans['overs'] = [];
  for (let d = 0; d <= route.lengthM; d += 8) { const p = positionAt(route, d), q = { x: (p.lon - o.lon) * k, y: (p.lat - o.lat) * KZ, d }, g = `${Math.floor(q.x / S)},${Math.floor(q.y / S)}`, l = grid.get(g); if (l) l.push(q); else grid.set(g, [q]); }
  for (const [kind, half, c] of await r.json() as [number, number, number[]][]) {
    const L: [number, number][] = []; for (let i = 0; i < c.length; i += 2) L.push([(c[i + 1] - o.lon) * k, (c[i] - o.lat) * KZ]);
    let len = 0, best = Infinity, d = 0, along = 0, n = 0;
    for (let i = 0; i + 1 < L.length; i++) {
      const [ax, ay] = L[i], [bx, by] = L[i + 1], l = Math.hypot(bx - ax, by - ay); len += l;
      for (let t = 0; t <= l; t += 4) {
        const x = ax + ((bx - ax) * t) / l, y = ay + ((by - ay) * t) / l, a = Math.floor(x / S), b = Math.floor(y / S); let near = Infinity;
        for (let i2 = -1; i2 <= 1; i2++) for (let j = -1; j <= 1; j++) for (const p of grid.get(`${a + i2},${b + j}`) ?? []) { const m = Math.hypot(p.x - x, p.y - y); if (m < near) near = m; if (m < best) { best = m; d = p.d; } }
        n++; if (near < 9) along++;
      }
    }
    // le pont que l'on emprunte soi-même n'est pas au-dessus de la tête
    if (best > (len > 40 ? 260 : 7) || along > n * 0.6 && along * 4 > half / 5 + 24) continue;
    const p: [number, number, number][] = []; for (let i = 0; i < c.length; i += 2) p.push([c[i], c[i + 1], 0]);
    out.push({ p, half: half / 10, rail: kind === 5, d, up: DECK, ramp: true });
  }
  return out;
}

/** Objets posés : jusqu'où ils comptent (dm). */
const REACH: Record<string, number> = { crossing: 80, traffic_signals: 220, stop: 90, give_way: 90, street_lamp: 400, bus_stop: 140, bench: 250, fountain: 400, fire_hydrant: 150, post_box: 150, water_tower: 4000, communication_tower: 4000, recycling: 250, tree: 600 };

/** Ce que l'on voit de la route entre deux distances, case par case. */
export async function neighbours(z: Zone, route: Route, from: number, to: number, signal: AbortSignal): Promise<RealData[]> {
  const path: [number, number][] = [], want = new Set<string>();
  for (let d = from; ; d = Math.min(to, d + 20)) {
    const p = positionAt(route, d), k = kxAt(p.lat);
    path.push([p.lat, p.lon]);
    for (const a of [-450, 0, 450]) for (const b of [-450, 0, 450]) { const t = `${Math.floor((p.lat + a / KZ) / LA)}_${Math.floor((p.lon + b / k) / LO)}`; if (z.tiles.has(t)) want.add(t); }
    if (d >= to) break;
  }
  const got = await Promise.all([...want].map(async (t) => {
    const r = await fetch(`./zones/${z.id}/${t}.json`, { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
    if (!r.ok) throw new Error(`case ${t} : ${r.status}`);
    return along(await r.json() as RealData, path);
  }));
  return got.map((c) => ({ ...c, land: z.land, from, to }));
}

/** Garde ce qui borde la route : le reste de la case ne se verrait pas. */
function along(c: RealData, path: [number, number][]): RealData {
  const k = kxAt(c.lat) * 10, S = 400, grid = new Map<string, [number, number][]>();
  for (const [lat, lon] of path) { const p: [number, number] = [(lon - c.lon) * k, (lat - c.lat) * KZ * 10], g = `${Math.floor(p[0] / S)},${Math.floor(p[1] / S)}`, l = grid.get(g); if (l) l.push(p); else grid.set(g, [p]); }
  /** distance au parcours (dm), ou l'infini au-delà de `m` */
  const far = (x: number, y: number, m: number) => {
    const a = Math.floor(x / S), b = Math.floor(y / S), n = Math.ceil(m / S); let best = Infinity;
    for (let i = a - n; i <= a + n; i++) for (let j = b - n; j <= b + n; j++) for (const p of grid.get(`${i},${j}`) ?? []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
    return best <= m ? best : Infinity;
  };
  const corners = (r: number[]) => { const o: [number, number][] = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) o.push([(x += r[i]), (y += r[i + 1])]); return o; };
  /** une ligne ou un contour passe-t-il à moins de `m` du parcours ? */
  const touches = (r: number[], m: number, closed = false) => {
    const q = corners(r); if (closed) q.push(q[0]);
    for (let i = 0; i + 1 < q.length; i++) { const [a, b] = q[i], [e, f] = q[i + 1], n = Math.max(1, Math.ceil(Math.hypot(e - a, f - b) / Math.max(200, m / 2))); for (let t = 0; t <= n; t++) if (far(a + ((e - a) * t) / n, b + ((f - b) * t) / n, m) < Infinity) return true; }
    return false;
  };
  /** le parcours passe au milieu d'une grande surface, loin de ses bords */
  const holds = (r: number[]) => { const q = corners(r); return path.some(([lat, lon], n) => { if (n % 5) return false; const x = (lon - c.lon) * k, y = (lat - c.lat) * KZ * 10; let on = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) on = !on; return on; }); };
  const size = (r: number[]) => { const q = corners(r); let s = 0; for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return Math.abs(s) / 200; };
  return {
    ...c,
    b: c.b.filter((b) => { const d = far(b[5][0], b[5][1], b[0] === 'c' ? 4200 : 1700); return d < Infinity && (d < 1000 || size(b[5]) > 70); }),
    w: c.w.filter((w) => touches(w[2], w[0] < 3 ? 1350 : 800)),
    a: c.a.filter((a) => touches(a[1], a[0] === AREA.paved ? 1350 : 4300, true) || holds(a[1])),
    l: c.l.filter((l) => touches(l[1], l[0] === 'river' || l[0] === 'stream' ? 1100 : 600)),
    n: c.n.filter((n) => far(n[1], n[2], REACH[n[0]] ?? 200) < Infinity),
    p: c.p.filter((p) => far(p[2], p[3], 900) < Infinity),
  };
}

// Vraies rues : bâtiments, voies, feux, commerces… le long du parcours, et relief réel.
// Trois sources : fichiers livrés avec l'appli (public/real), OpenStreetMap par Overpass pour les autres parcours,
// et le relief EU-DEM publié par Mapzen. Tout est ramené au même format compact.
import { positionAt, type Route } from './route';

/** Suite de points en décimètres depuis l'origine (x vers l'est, y vers le nord), codés en écarts successifs. */
type Ring = number[];
export type PlaceKind = 'mairie' | 'pompiers' | 'gendarmerie' | 'police' | 'gare' | 'essence' | 'pharmacie' | 'ecole' | 'hotel' | 'banque' | 'boulangerie' | 'cafe' | 'restaurant' | 'commerce';
export interface RealData {
  lat: number; lon: number;
  /** partie du parcours couverte (m) ; absent : tout */
  from?: number; to?: number;
  /** bâtiments : genre, hauteur (dm), toit, couleur du toit, couleur des murs, contour ;
   *  puis, si l'IGN les donne : hauteur du toit au-dessus des murs (dm, -1 inconnue ; la hauteur est alors celle des murs), étages (0 inconnu), style (voir STYLE) */
  b: [string | 0, number, string | 0, string | 0, string | 0, Ring, number?, number?, number?][];
  /** voies : 2 grande route, 1 rue, 0 desserte, 3 chemin, 4 piste ou trottoir, 5 rail */
  w: [number, string | 0, Ring][];
  /** surfaces : genre (voir AREA), contour puis trous */
  a: [number, ...Ring[]][];
  l: [string, Ring][];
  n: [string, number, number][];
  p: [PlaceKind, string, number, number][];
  t: [string, number, number][];
  /** cols : nom, altitude (m, 0 si inconnue) */
  c?: [string, number, number, number][];
  /** monuments modélisés à part (landmarks.ts) : nom, position, hauteurs et contours (dm) */
  m?: [string, number, number, number[], ...Ring[]][];
}
export const STYLE = { modern: 1, arcade: 2, stone: 3 } as const;
export const AREA = { built: 0, industry: 1, forest: 2, meadow: 3, field: 4, vineyard: 5, orchard: 6, water: 7, grass: 8, paved: 9, cemetery: 10, scrub: 11, square: 12, city: 13 } as const;

export const KZ = 110540;
export const kxAt = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);

export const realOn = () => localStorage.getItem('decor') !== 'invente';

// ---------- Relief ----------

const Z = 12, TILE = 256;
const tileX = (lon: number) => ((lon + 180) / 360) * 2 ** Z;
const tileY = (lat: number) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z; };

/** Altitudes réelles autour du parcours. */
export class Dem {
  private tiles = new Map<string, Float32Array>();
  static async load(route: Route): Promise<Dem | undefined> {
    const want = new Set<string>(), k = kxAt(route.points[0].lat);
    for (let d = 0; d <= route.lengthM; d += 600) {
      const p = positionAt(route, d);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) want.add(`${Math.floor(tileX(p.lon + (a * 1300) / k))}/${Math.floor(tileY(p.lat + (b * 1300) / KZ))}`);
    }
    if (want.size > 90) return undefined; // parcours immense : trop à télécharger
    const dem = new Dem();
    const list = [...want];
    try {
      await Promise.all(Array.from({ length: 6 }, async () => {
        for (let key = list.pop(); key; key = list.pop()) dem.tiles.set(key, await tile(key));
      }));
    } catch { return undefined; }
    return dem;
  }
  private px(x: number, y: number) {
    const t = this.tiles.get(`${Math.floor(x / TILE)}/${Math.floor(y / TILE)}`);
    return t ? t[(((y % TILE) + TILE) % TILE) * TILE + (((x % TILE) + TILE) % TILE)] : NaN;
  }
  at(lat: number, lon: number) {
    const x = tileX(lon) * TILE - 0.5, y = tileY(lat) * TILE - 0.5, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    return (this.px(i, j) * (1 - u) + this.px(i + 1, j) * u) * (1 - v) + (this.px(i, j + 1) * (1 - u) + this.px(i + 1, j + 1) * u) * v;
  }
}
async function tile(key: string) {
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${key}.png`);
  if (!r.ok) throw new Error('relief indisponible');
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = c.height = TILE;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0);
  const p = x.getImageData(0, 0, TILE, TILE).data, out = new Float32Array(TILE * TILE);
  for (let i = 0; i < out.length; i++) out[i] = p[i * 4] * 256 + p[i * 4 + 1] + p[i * 4 + 2] / 256 - 32768;
  return out;
}

// ---------- Données livrées ----------

let index: Promise<Record<string, { lat: number; lon: number; len: number; via: [number, number][] }>> | undefined;
/** Parcours livré avec ses rues : reconnu à son départ, sa longueur et ses points de passage (dans un sens ou l'autre). */
async function shipped(route: Route): Promise<RealData | undefined> {
  if (route.real) { const f = await fetch(`./real/${route.real}.json`); if (f.ok) return f.json(); }
  index ??= fetch('./real/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => { index = undefined; return {}; });
  const all = await index, p = route.points[0], k = kxAt(p.lat);
  for (const [id, r] of Object.entries(all)) {
    if (Math.hypot((r.lon - p.lon) * k, (r.lat - p.lat) * KZ) > 40 || Math.abs(r.len - route.lengthM) > r.len * 0.015) continue;
    if (!r.via.every(([lat, lon]) => route.points.some((q) => Math.hypot((lon - q.lon) * k, (lat - q.lat) * KZ) < 120))) continue;
    const f = await fetch(`./real/${id}.json`);
    if (f.ok) return f.json();
  }
  return undefined;
}

// ---------- OpenStreetMap (Overpass) ----------

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const CHUNK = 3000;
const CACHE = 'vraies-rues-1';

interface El { type: string; id: number; tags?: Record<string, string>; lat?: number; lon?: number; geometry?: ({ lat: number; lon: number } | null)[]; members?: { type: string; role: string; geometry?: ({ lat: number; lon: number } | null)[] }[] }

function query(route: Route, from: number, to: number) {
  const pts: string[] = [];
  for (let d = from; d < to; d += 100) { const p = positionAt(route, d); pts.push(`${p.lat.toFixed(5)},${p.lon.toFixed(5)}`); }
  const e = positionAt(route, to); pts.push(`${e.lat.toFixed(5)},${e.lon.toFixed(5)}`);
  const near = (m: number) => `(around:${m},${pts.join(',')})`;
  return `[out:json][timeout:25];(
way["building"]${near(110)};
way["highway"]${near(110)};way["railway"~"^(rail|light_rail|tram)$"]${near(70)};
node["highway"~"^(crossing|traffic_signals|street_lamp|bus_stop)$"]${near(40)};node["natural"="tree"]${near(50)};node["amenity"="bench"]${near(25)};
way["barrier"~"^(hedge|wall|fence)$"]${near(40)};way["natural"="tree_row"]${near(60)};way["waterway"~"^(stream|river|canal)$"]${near(90)};
way["landuse"]${near(300)};way["natural"~"^(wood|scrub|water|grassland|heath)$"]${near(300)};
relation["natural"~"^(wood|water)$"]${near(300)};relation["landuse"="forest"]${near(300)};
way["leisure"~"^(park|pitch|garden)$"]${near(150)};way["amenity"="parking"]${near(110)};
nwr["amenity"~"^(townhall|fire_station|police|fuel|pharmacy|school|bank|cafe|bar|restaurant|fast_food)$"]${near(60)};nwr["shop"]${near(45)};nwr["tourism"="hotel"]${near(45)};nwr["railway"="station"]${near(120)};
node["place"~"^(village|town|city)$"]${near(1500)};
node["mountain_pass"="yes"]["name"]${near(130)};way["building"~"^(church|cathedral)$"]${near(400)};
);out geom;`;
}

const WAYS: Record<string, number> = { primary: 2, secondary: 2, tertiary: 2, trunk: 2, motorway: 2, residential: 1, unclassified: 1, living_street: 1, service: 0, pedestrian: 0, track: 3, footway: 4, cycleway: 4 };
const LAND: Record<string, number> = {
  residential: AREA.built, commercial: AREA.built, retail: AREA.built, industrial: AREA.industry, railway: AREA.industry, farmyard: AREA.industry, forest: AREA.forest, wood: AREA.forest,
  meadow: AREA.meadow, grassland: AREA.meadow, farmland: AREA.field, vineyard: AREA.vineyard, orchard: AREA.orchard, water: AREA.water, grass: AREA.grass, park: AREA.grass, pitch: AREA.grass,
  garden: AREA.grass, village_green: AREA.grass, recreation_ground: AREA.grass, allotments: AREA.grass, cemetery: AREA.cemetery, scrub: AREA.scrub, heath: AREA.scrub,
};
function buildingKind(t: Record<string, string>): string | 0 {
  const b = t.building;
  if (/^(garages?|shed|service|carport|outbuilding|toilets|hut|kiosk)$/.test(b)) return 'd';
  if (/^(house|detached|residential|semidetached_house|terrace|bungalow|farm|cabin)$/.test(b)) return 'h';
  if (/^(apartments|dormitory|hotel)$/.test(b)) return 'a';
  if (/^(church|chapel|cathedral)$/.test(b) || t.amenity === 'place_of_worship') return 'c';
  if (b === 'roof') return 'r';
  if (b === 'fire_station') return 'f';
  if (b === 'train_station') return 'g';
  if (/^(retail|commercial|supermarket)$/.test(b)) return 's';
  if (/^(school|kindergarten|college|university)$/.test(b)) return 'e';
  if (/^(industrial|warehouse|barn|stable|greenhouse|hangar|farm_auxiliary|cowshed)$/.test(b)) return 'i';
  if (/^(civic|public|government|hospital|office)$/.test(b)) return 'p';
  return 0;
}
function placeKind(t: Record<string, string>): PlaceKind | undefined {
  if (t.amenity === 'townhall') return 'mairie';
  if (t.amenity === 'fire_station') return 'pompiers';
  if (t.amenity === 'police') return /gendarm/i.test(`${t.name ?? ''} ${t.operator ?? ''} ${t['police:FR'] ?? ''}`) ? 'gendarmerie' : 'police';
  if (t.railway === 'station') return 'gare';
  if (t.amenity === 'fuel') return 'essence';
  if (t.amenity === 'pharmacy') return 'pharmacie';
  if (t.amenity === 'school') return 'ecole';
  if (t.tourism === 'hotel') return 'hotel';
  if (t.amenity === 'bank') return 'banque';
  if (t.shop === 'bakery') return 'boulangerie';
  if (t.amenity === 'cafe' || t.amenity === 'bar') return 'cafe';
  if (t.amenity === 'restaurant' || t.amenity === 'fast_food') return 'restaurant';
  if (t.shop && t.shop !== 'vacant') return 'commerce';
  return undefined;
}

/** Réponse d'Overpass → format de l'appli. */
export function fromOverpass(els: El[], lat: number, lon: number): RealData {
  const k = kxAt(lat), out: RealData = { lat, lon, b: [], w: [], a: [], l: [], n: [], p: [], t: [], c: [] };
  type P = { lat: number; lon: number };
  const xy = (p: P): [number, number] => [Math.round((p.lon - lon) * k * 10), Math.round((p.lat - lat) * KZ * 10)];
  const enc = (g: P[]) => { const o: number[] = []; let a = 0, b = 0; for (const p of g) { const [x, y] = xy(p); o.push(x - a, y - b); a = x; b = y; } return o; };
  const closed = (g: P[]) => g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;
  const same = (a: P, b: P) => a.lat === b.lat && a.lon === b.lon;
  /** Contours d'un multipolygone : ses morceaux mis bout à bout. */
  const rings = (e: El, role: string) => {
    const parts = (e.members ?? []).filter((m) => m.type === 'way' && (m.role || 'outer') === role).map((m) => (m.geometry ?? []).filter((p): p is P => !!p)).filter((g) => g.length > 1);
    const done: P[][] = [];
    while (parts.length) {
      let r = parts.pop()!;
      for (let found = true; found && !same(r[0], r[r.length - 1]);) {
        found = false;
        for (let i = 0; i < parts.length; i++) {
          const q = parts[i], end = r[r.length - 1];
          if (same(q[0], end)) r = [...r, ...q.slice(1)]; else if (same(q[q.length - 1], end)) r = [...r, ...q.slice(0, -1).reverse()]; else continue;
          parts.splice(i, 1); found = true; break;
        }
      }
      if (r.length > 3) done.push(r);
    }
    return done;
  };
  const hex = (c?: string) => (c && /^#[0-9a-f]{3,6}$/i.test(c) ? c : 0);
  for (const e of els) {
    const t = e.tags ?? {}, g = (e.geometry ?? []).filter((p): p is P => !!p);
    const pk = placeKind(t);
    if (pk) {
      const all = e.type === 'node' ? [e as P] : g.length ? g : (e.members ?? []).flatMap((m) => (m.geometry ?? []).filter((p): p is P => !!p));
      if (all.length) {
        const c = { lat: 0, lon: 0 };
        for (const p of all) { c.lat += p.lat / all.length; c.lon += p.lon / all.length; }
        out.p.push([pk, (t.name ?? '').slice(0, 32), ...xy(c)]);
      }
    }
    if (e.type === 'node') {
      const at = xy(e as P);
      if (t.mountain_pass === 'yes' && t.name) { out.c!.push([t.name, Math.round(parseFloat(t.ele)) || 0, ...at]); continue; }
      if (t.place && t.name) out.t.push([t.name, ...at]);
      if (t.natural === 'tree') out.n.push(['tree', ...at]);
      if (t.amenity === 'bench') out.n.push(['bench', ...at]);
      if (t.highway === 'crossing' ? t.crossing !== 'unmarked' && t['crossing:markings'] !== 'no' : t.highway && !t.railway) out.n.push([t.highway, ...at]);
      if (t.highway === 'crossing' && (t.crossing === 'traffic_signals' || t['crossing:signals'] === 'yes')) out.n.push(['traffic_signals', ...at]);
      continue;
    }
    if (e.type === 'relation') {
      const kind = LAND[t.natural] ?? LAND[t.landuse];
      if (kind === undefined) continue;
      const holes = rings(e, 'inner').map(enc);
      rings(e, 'outer').forEach((r, i) => out.a.push([kind, enc(r), ...(i ? [] : holes)]));
      continue;
    }
    if (g.length < 2) continue;
    if (t.building && t.building !== 'no') {
      if (g.length < 4 || t.location === 'underground') continue;
      const h = parseFloat(t.height) || (parseFloat(t['building:levels']) || 0) * 3;
      out.b.push([buildingKind(t), Math.round(h * 10), t['roof:shape'] ?? 0, hex(t['roof:colour']), hex(t['building:colour']), enc(closed(g) ? g.slice(0, -1) : g)]);
    } else if (t.highway || t.railway) {
      const kind = t.railway ? 5 : WAYS[t.highway.replace('_link', '')];
      if (kind === undefined || t.tunnel === 'yes' || Number(t.layer ?? 0) !== 0 || t.area === 'yes') continue;
      out.w.push([kind, t.name ?? 0, enc(g)]);
    } else if (t.barrier) out.l.push([t.barrier, enc(g)]);
    else if (t.natural === 'tree_row') out.l.push(['treerow', enc(g)]);
    else if (t.waterway) out.l.push([t.waterway === 'stream' ? 'stream' : 'river', enc(g)]);
    else if (closed(g)) {
      const kind = t.amenity === 'parking' ? AREA.paved : LAND[t.natural] ?? LAND[t.leisure] ?? LAND[t.landuse];
      if (kind !== undefined) out.a.push([kind, enc(g.slice(0, -1))]);
    }
  }
  return out;
}

let best = 0;
async function ask(q: string, signal: AbortSignal): Promise<El[]> {
  let err: unknown;
  for (let i = 0; i < SERVERS.length; i++) {
    const s = (best + i) % SERVERS.length;
    try {
      const r = await fetch(SERVERS[s], { method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]) });
      if (!r.ok) throw new Error(`Overpass ${r.status}`);
      const j = await r.json() as { elements: El[]; remark?: string };
      if (j.remark && /error|timed out/i.test(j.remark)) throw new Error(j.remark);
      best = s;
      return j.elements;
    } catch (e) { if (signal.aborted) throw e; err = e; }
  }
  throw err;
}
async function hash(s: string) {
  const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Charge les vraies rues du parcours, morceau par morceau, en commençant là où l'on roule. */
export class RealStream {
  private stop = new AbortController();
  /** null : en cours ; vrai : tout est là ; faux : rien n'a pu être chargé */
  state: 'loading' | 'done' | 'failed' = 'loading';
  dem?: Dem;
  readonly chunks: RealData[] = [];
  onChunk?: (c: RealData) => void;
  /** relief et premier morceau (ou leur échec) : le monde peut être construit */
  readonly ready: Promise<void>;
  /** position actuelle sur le parcours (m) */
  d = 0;

  constructor(private route: Route) {
    const dem = Dem.load(route).then((m) => { this.dem = m; }, () => {});
    let first: () => void = () => {};
    const one = new Promise<void>((r) => (first = r));
    void this.run(first).catch(() => { this.state = 'failed'; }).finally(first);
    this.ready = Promise.all([dem, one]).then(() => {});
  }
  cancel() { this.stop.abort(); this.onChunk = undefined; }

  private push(c: RealData) { this.chunks.push(c); this.onChunk?.(c); }

  private async run(first: () => void) {
    const all = await shipped(this.route).catch(() => undefined);
    if (this.stop.signal.aborted) return;
    if (all) { this.push(all); this.state = 'done'; return; }
    const n = Math.max(1, Math.ceil(this.route.lengthM / CHUNK)), todo = new Set(Array.from({ length: n }, (_, i) => i)), fails = new Map<number, number>();
    const store = await caches.open(CACHE).catch(() => undefined);
    while (todo.size && !this.stop.signal.aborted) {
      const here = Math.floor(this.d / CHUNK);
      const i = [...todo].sort((a, b) => (a < here ? 1e6 : 0) + a - (b < here ? 1e6 : 0) - b)[0];
      // assez d'avance : on ne sollicite pas le serveur pour des kilomètres peut-être jamais roulés
      if (i > here + 3) { await new Promise((r) => setTimeout(r, 3000)); continue; }
      const from = i * CHUNK, to = Math.min(this.route.lengthM, from + CHUNK), q = query(this.route, from, to);
      const key = `./vraies-rues/${await hash(q)}`;
      try {
        let c = await store?.match(key).then((r) => r?.json() as Promise<RealData> | undefined);
        if (!c) {
          const p = this.route.points[0];
          c = { ...fromOverpass(await ask(q, this.stop.signal), p.lat, p.lon), from, to };
          await store?.put(key, new Response(JSON.stringify(c))).catch(() => {});
          if (todo.size > 1) await new Promise((r) => setTimeout(r, 1200)); // serveur gratuit et partagé
        }
        if (this.stop.signal.aborted) return;
        todo.delete(i);
        this.push(c);
      } catch {
        const f = (fails.get(i) ?? 0) + 1;
        fails.set(i, f);
        if (f >= 3) todo.delete(i); // ce morceau garde le paysage inventé
        else { first(); await new Promise((r) => setTimeout(r, 8000 * f)); }
      }
      first();
    }
    this.state = this.chunks.length ? 'done' : 'failed';
  }
}

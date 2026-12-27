// Parcours issus d'une trace GPX : distance cumulée, altitude lissée, pente.

export interface RoutePoint {
  lat: number;
  lon: number;
  ele: number;
  /** distance depuis le départ, en mètres */
  d: number;
}

export interface Route {
  name: string;
  points: RoutePoint[];
  lengthM: number;
  climbM: number;
  /** boucle inventée : ses coordonnées ne correspondent à aucune vraie route */
  imaginary?: boolean;
  /** rues livrées à utiliser (public/real), même si le parcours a été prolongé depuis chez soi */
  real?: string;
  /** parcours public d'origine, quand celui-ci part de chez moi : seul lui peut être partagé */
  base?: Route;
  /** trace importée par moi : elle ne quitte pas l'appareil sans mon accord */
  mine?: boolean;
  /** mon point de départ, sur l'appareil seulement */
  start?: { lat: number; lon: number };
}

const R = 6371000;
const rad = (x: number) => (x * Math.PI) / 180;

export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Lit un fichier GPX (traces <trkpt> ou itinéraires <rtept>). */
export function parseGpx(xml: string, fallbackName = 'Parcours'): Route {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Fichier GPX illisible');
  let nodes = Array.from(doc.getElementsByTagName('trkpt'));
  if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('rtept'));
  if (nodes.length < 2) throw new Error('Aucun point trouvé dans le GPX');

  const raw = nodes.map((n) => ({
    lat: Number(n.getAttribute('lat')),
    lon: Number(n.getAttribute('lon')),
    ele: Number(n.getElementsByTagName('ele')[0]?.textContent ?? NaN),
  }));

  // Supprime les points en double (distance < 1 m) qui créent des pentes aberrantes.
  const pts: RoutePoint[] = [];
  for (const p of raw) {
    const prev = pts[pts.length - 1];
    if (!prev) { pts.push({ ...p, d: 0 }); continue; }
    const step = haversine(prev, p);
    if (step >= 1) pts.push({ ...p, d: prev.d + step });
  }

  // Altitude absente : parcours plat. Sinon lissage sur ~50 m pour éviter les pentes en dents de scie.
  const hasEle = pts.some((p) => !Number.isNaN(p.ele));
  if (!hasEle) pts.forEach((p) => (p.ele = 0));
  else {
    let last = pts.find((p) => !Number.isNaN(p.ele))!.ele;
    pts.forEach((p) => (Number.isNaN(p.ele) ? (p.ele = last) : (last = p.ele)));
    const src = pts.map((p) => p.ele);
    let lo = 0, hi = 0, sum = 0;
    for (let i = 0; i < pts.length; i++) {
      while (hi < pts.length && pts[hi].d - pts[i].d <= 25) sum += src[hi++];
      while (pts[i].d - pts[lo].d > 25) sum -= src[lo++];
      pts[i].ele = sum / (hi - lo);
    }
  }

  let climb = 0;
  for (let i = 1; i < pts.length; i++) climb += Math.max(0, pts[i].ele - pts[i - 1].ele);

  const name = doc.getElementsByTagName('name')[0]?.textContent?.trim() || fallbackName;
  const imaginary = doc.documentElement.hasAttribute('data-imaginary');
  const real = doc.documentElement.getAttribute('data-real') ?? undefined;
  return { real, name, points: pts, lengthM: pts[pts.length - 1].d, climbM: Math.round(climb), imaginary };
}

/** Coupe le début et la fin d'une trace : on ne voit plus de quelle maison elle part, ni où elle rentre. */
export function trimEnds(r: Route, m: number): Route {
  const end = r.lengthM - m;
  if (end - m < 500) throw new Error(`trace trop courte pour en cacher le départ et l’arrivée (il faut au moins ${((2 * m + 500) / 1000).toFixed(1).replace('.', ',')} km)`);
  const at = (d: number): RoutePoint => { const p = positionAt(r, d); return { lat: p.lat, lon: p.lon, ele: p.ele, d: d - m }; };
  const points = [at(m), ...r.points.filter((p) => p.d > m + 1 && p.d < end - 1).map((p) => ({ ...p, d: p.d - m })), at(end)];
  let climb = 0;
  for (let i = 1; i < points.length; i++) climb += Math.max(0, points[i].ele - points[i - 1].ele);
  return { name: r.name, points, lengthM: end - m, climbM: Math.round(climb), mine: r.mine };
}

/** Position, altitude, cap et pente à la distance d. */
export function positionAt(route: Route, d: number) {
  const pts = route.points;
  d = Math.max(0, Math.min(route.lengthM, d));
  // recherche dichotomique du segment
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].d <= d) lo = mid; else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const k = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
  return {
    lat: a.lat + (b.lat - a.lat) * k,
    lon: a.lon + (b.lon - a.lon) * k,
    ele: a.ele + (b.ele - a.ele) * k,
    heading: bearing(a, b),
    grade: gradeAt(route, d),
  };
}

/** Pente moyenne (%) sur les 30 m qui suivent la position, comme on la ressent sur le vélo. */
export function gradeAt(route: Route, d: number) {
  const span = 30;
  const d0 = Math.min(d, route.lengthM - span), d1 = d0 + span;
  if (d0 < 0) return 0;
  return ((eleAt(route, d1) - eleAt(route, d0)) / span) * 100;
}

function eleAt(route: Route, d: number) {
  const pts = route.points;
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].d <= d) lo = mid; else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const k = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
  return a.ele + (b.ele - a.ele) * k;
}

/** Boucle virtuelle presque plate (~6 km) pour rouler librement, en ERG, en pente simulée ou en séance. */
export function virtualLoop(): Route {
  const lat0 = 48.69, lon0 = 6.18, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), kz = 110540;
  const pts: RoutePoint[] = [];
  const N = 600;
  let d = 0;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 900 + 180 * Math.sin(3 * a) + 90 * Math.cos(5 * a + 1);
    const x = Math.cos(a) * r * 1.2, z = Math.sin(a) * r;
    const p = { lat: lat0 + z / kz, lon: lon0 + x / kx, ele: 220 + 4 * Math.sin(2 * a) + 2 * Math.sin(7 * a), d: 0 };
    if (pts.length) d += haversine(pts[pts.length - 1], p);
    p.d = d;
    pts.push(p);
  }
  return { name: 'Boucle virtuelle', points: pts, lengthM: d, climbM: 0 };
}

// Relevé laser de l'IGN (LiDAR HD, Licence Ouverte) : hauteur de tout ce qui dépasse du sol, au mètre près.
// On en tire les vrais arbres (place et taille), la vraie forme des toits et la vraie place des clochers.
import { KZ, kxAt, type RealData } from './real';
import { rect } from './rect';
import { flemish, heights } from './flandre';

type XY = [number, number];
/** côté d'un carreau (m), marge pour les arbres à cheval sur deux carreaux, couloir relevé de part et d'autre de la route */
const SIDE = 180, EDGE = 8, REACH = 125, JOBS = 10, SOIL = 50;
export const LIDAR_REACH = REACH;

class Height {
  private tiles = new Map<string, Float32Array>();
  private soil = new Map<string, Float32Array>();
  readonly n: number;
  constructor(readonly px: number) { this.n = Math.round((SIDE + 2 * EDGE) / px); }
  set(a: number, b: number, t: Float32Array) { this.tiles.set(`${a},${b}`, t); }
  setSoil(a: number, b: number, t: Float32Array) { this.soil.set(`${a},${b}`, t); }
  /** altitude du sol, tous les 4 m environ, lissée entre les points */
  ground(x: number, y: number) {
    const a = Math.floor(x / SIDE), b = Math.floor(y / SIDE), t = this.soil.get(`${a},${b}`);
    if (!t) return NaN;
    const c = (SIDE + 2 * EDGE) / SOIL, u = Math.max(0, Math.min(SOIL - 1.001, (x - a * SIDE + EDGE) / c - 0.5)), v = Math.max(0, Math.min(SOIL - 1.001, ((b + 1) * SIDE + EDGE - y) / c - 0.5));
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * SOIL + i;
    return (t[k] * (1 - f) + t[k + 1] * f) * (1 - g) + (t[k + SOIL] * (1 - f) + t[k + SOIL + 1] * f) * g;
  }
  tile(a: number, b: number) { return this.tiles.get(`${a},${b}`); }
  /** x vers l'est, y vers le nord, en mètres depuis le départ */
  at(x: number, y: number) {
    const a = Math.floor(x / SIDE), b = Math.floor(y / SIDE), t = this.tiles.get(`${a},${b}`);
    if (!t) return NaN;
    const i = Math.floor((x - a * SIDE + EDGE) / this.px), j = Math.floor(((b + 1) * SIDE + EDGE - y) / this.px);
    return t[Math.min(this.n - 1, j) * this.n + Math.min(this.n - 1, i)];
  }
}

const within = (p: number[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  return c;
};

/** Meilleure droite h = e + r·f, en écartant ce qui n'est pas le toit (branche, cheminée, antenne). */
function fit(pts: { h: number; f: number }[]) {
  let use = pts, e = 0, r = 0, rms = 99;
  for (let pass = 0; pass < 3; pass++) {
    let sf = 0, sh = 0, sff = 0, sfh = 0; const n = use.length;
    if (n < 6) break;
    for (const p of use) { sf += p.f; sh += p.h; sff += p.f * p.f; sfh += p.f * p.h; }
    const d = n * sff - sf * sf;
    r = Math.abs(d) < 1e-6 ? 0 : (n * sfh - sf * sh) / d; e = (sh - r * sf) / n;
    const err = use.map((p) => Math.abs(p.h - e - r * p.f)).sort((a, b) => a - b);
    rms = Math.sqrt(err.reduce((a, v) => a + v * v, 0) / n);
    const cut = Math.max(0.5, err[Math.floor(n * 0.85)] * 1.3);
    use = pts.filter((p) => Math.abs(p.h - e - r * p.f) < cut);
  }
  return { e, r, rms, part: use.length / pts.length };
}

/**
 * Rend les pans plats et les arêtes nettes : chaque point rejoint, parmi les plans qui passent par ses voisins,
 * celui qui colle le mieux au relevé. Une arête ou une marche garde ainsi ses deux côtés distincts.
 */
function facets(g: number[], nu: number, nv: number) {
  for (let pass = 0; pass < 4; pass++) {
    const o = g.slice();
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (!g[j * nu + i]) continue;
      let best = 1e9, val = g[j * nu + i];
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        const ci = i + a, cj = j + b;
        if ((a * a + b * b !== 4 && a * a + b * b !== 2 && a + b !== 0) || ci < 1 || cj < 1 || ci > nu - 2 || cj > nv - 2) continue;
        // plan moyen des 5 x 5 points autour du centre, pondéré par rien d'autre que leur présence
        let n = 0, m = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0, xh = 0, yh = 0;
        const R = 2;
        for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const p = ci + u, q = cj + v; if (p < 0 || q < 0 || p >= nu || q >= nv) continue; const h = g[q * nu + p]; if (!h) continue; n++; m += h; sx += u; sy += v; xx += u * u; yy += v * v; xy += u * v; xh += u * h; yh += v * h; }
        if (n < 9) continue;
        m /= n; sx /= n; sy /= n; xx -= n * sx * sx; yy -= n * sy * sy; xy -= n * sx * sy; xh -= n * sx * m; yh -= n * sy * m;
        const D = xx * yy - xy * xy; if (D < 1e-6) continue;
        const A = (xh * yy - yh * xy) / D, B = (yh * xx - xh * xy) / D;
        let e = 0;
        for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const p = ci + u, q = cj + v; if (p < 0 || q < 0 || p >= nu || q >= nv) continue; const h = g[q * nu + p]; if (h) e += (h - m - A * (u - sx) - B * (v - sy)) ** 2; }
        e = e / n + 0.0004 * (a * a + b * b);
        if (e < best) { best = e; val = m + A * (-a - sx) + B * (-b - sy); }
      }
      o[j * nu + i] = Math.max(0.1, Math.min(g[j * nu + i] + 2.5, Math.max(g[j * nu + i] - 2.5, val)));
    }
    g = o;
  }
  return g;
}

/** Forme du toit d'après les hauteurs relevées sur l'emprise. Coordonnées de town.ts : z vers le sud. */
function shapeRoof(b: RealData['b'][number], map: Height) {
  const p: number[] = []; let x = 0, y = 0;
  for (let i = 0; i < b[5].length; i += 2) { x += b[5][i]; y += b[5][i + 1]; p.push(x / 10, -y / 10); }
  if (p.length < 6) return;
  const R = rect(p), step = Math.max(map.px, Math.sqrt(R.a) / 28), pts: { u: number; v: number; h: number }[] = [];
  let area = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; area += (p[i] * p[j + 1] - p[j] * p[i + 1]) / 2; } area = Math.abs(area);
  if (area < 16) return;
  // le relevé donne la hauteur au-dessus du sol juste dessous : en pente, un toit droit y paraîtrait penché
  let low = 1e9; for (let i = 0; i < p.length; i += 2) low = Math.min(low, map.ground(p[i], -p[i + 1]));
  if (!(low < 1e8)) return;
  const above = (X: number, Z: number) => { const h = map.at(X, -Z); return h > 1.6 && h < 150 ? h + map.ground(X, -Z) - low : NaN; }; // sinon cour, ou trou du relevé
  let top = 0, tx = 0, tz = 0;
  for (let u = -R.l + 0.5; u <= R.l - 0.4; u += step) for (let v = -R.w + 0.5; v <= R.w - 0.4; v += step) {
    const X = R.cx + R.ux * u - R.uz * v, Z = R.cz + R.uz * u + R.ux * v;
    if (!within(p, X, Z)) continue;
    const h = above(X, Z);
    if (!(h === h)) continue;
    pts.push({ u, v, h });
    if (h > top) { top = h; tx = X; tz = Z; }
  }
  if (pts.length < 8 || pts.length * step * step < area * 0.45) return; // bâtiment récent, ou absent du relevé
  const hs = pts.map((q) => q.h).sort((a, c) => a - c), q = (t: number) => hs[Math.min(hs.length - 1, Math.floor(hs.length * t))];
  const boxy = area / R.a > 0.8, dm = (v: number) => Math.round(v * 10);
  // cathédrale, basilique, grande église : le relevé tout entier, avec ses tours et ses coupoles
  const grand = b[0] === 'c' && area > 550;
  if (b[0] === 'c' && !grand && top > q(0.6) + 4) b[10] = [dm(tx), dm(tz), dm(top)]; // le clocher est là où c'est le plus haut
  const { l, w } = R, lin = (f: (u: number, v: number) => number) => fit(pts.map((e) => ({ h: e.h, f: f(e.u, e.v) })));
  const forms = [
    { k: 'gabled', turn: 0, ...lin((_, v) => 1 - Math.abs(v) / w) }, { k: 'gabled', turn: 1, ...lin((u) => 1 - Math.abs(u) / l) },
    { k: 'hipped', turn: 0, ...lin((u, v) => Math.min(1 - Math.abs(v) / w, (l - Math.abs(u)) / w)) },
    { k: 'shed', turn: 0, ...lin((_, v) => (v / w + 1) / 2) }, { k: 'shed', turn: 1, ...lin((u) => (u / l + 1) / 2) },
  ].filter((f) => (f.k === 'shed' ? Math.abs(f.r) / (2 * (f.turn ? l : w)) < 0.6 && f.rms < 0.5 : f.r > 0) && f.e > 1.2);
  const flat = q(0.92) - q(0.12) < 0.85;
  const angle = (turn: number, flip: boolean) => { const a = Math.atan2(turn ? R.ux : R.uz, turn ? -R.uz : R.ux) + (flip ? Math.PI : 0); return Math.round(((a * 180) / Math.PI + 720) % 360); };
  if (flat) { b[1] = dm(q(0.5)); b[2] = 'flat'; b[6] = 0; return; }
  if (boxy && !grand) {
    // un pan coupé ou une simple pente ne l'emportent que s'ils sont nettement meilleurs
    const best = forms.map((f) => ({ ...f, s: f.rms * (f.k === 'gabled' ? 1 : f.k === 'hipped' ? 1.12 : 1.4) + (1 - f.part) * 0.8 })).sort((a, c) => a.s - c.s)[0];
    if (best && best.rms < Math.max(0.7, best.r * 0.3) && Math.abs(best.r) < 25) {
      b[1] = dm(Math.max(2, best.r < 0 ? best.e + best.r : best.e)); b[6] = dm(Math.min(20, Math.abs(best.r))); b[2] = best.k; b[9] = angle(best.k === 'shed' ? 1 - best.turn : best.turn, best.r < 0); return;
    }
  }
  // forme compliquée : on garde le relevé lui-même
  if (grand || (area > 140 && b[0] !== 'c')) {
    const s = Math.max(1, Math.sqrt(R.a) / (grand ? 60 : 34)), nu = Math.ceil((2 * l) / s) + 1, nv = Math.ceil((2 * w) / s) + 1, g: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = Math.max(-l + 0.6, Math.min(l - 0.6, -l + i * s)), v = Math.max(-w + 0.6, Math.min(w - 0.6, -w + j * s)), X = R.cx + R.ux * u - R.uz * v, Z = R.cz + R.uz * u + R.ux * v;
      const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, c]) => above(X + a * s * 0.45, Z + c * s * 0.45)).filter((h) => h === h).sort((a, c) => a - c);
      g.push(near.length ? Math.max(0, near[near.length >> 1]) : 0);
    }
    // un étage technique ou une tour au milieu d'un grand immeuble donnerait un toit hérissé de pointes : on l'écrête
    const roofTop = grand ? Infinity : q(0.8) + 2.5;
    const most = Math.min(roofTop, q(0.99)), clean = facets(g.map((h) => Math.min(h, roofTop)), nu, nv); if (!grand) clean.forEach((h, i) => { if (h > most) clean[i] = most; });
    if (!grand) { // terrasses à plusieurs niveaux d'un immeuble moderne : des dalles, pas une nappe froissée
      let level = 0, all = 0;
      for (let j = 0; j + 1 < nv; j++) for (let i = 0; i + 1 < nu; i++) { const k = j * nu + i; if (!g[k] || !g[k + 1] || !g[k + nu]) continue; all++; if (Math.hypot(clean[k + 1] - clean[k], clean[k + nu] - clean[k]) / s < 0.13) level++; }
      if (level > all * (area > 400 ? 0.24 : 0.45)) { b[1] = dm(Math.max(2.5, q(0.6))); b[2] = 'flat'; b[6] = 0; return; }
    }
    // les murs montent jusqu'au bord du toit, relevé juste derrière la façade
    const rim: number[] = []; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, ux = p[j] - p[i], uz = p[j + 1] - p[i + 1], d = Math.hypot(ux, uz); for (let t = 1; t < d; t += 2) for (const s of [-1.3, 1.3]) { const X = p[i] + (ux * t - uz * s) / d, Z = p[i + 1] + (uz * t + ux * s) / d; if (within(p, X, Z)) { const h = above(X, Z); if (h === h) rim.push(h); } } }
    rim.sort((a, c) => a - c);
    const eave = Math.max(q(0.12), rim.length > 5 ? rim[Math.floor(rim.length * 0.4)] : 0);
    // un pylône ou une antenne sur un petit bâtiment n'est pas un toit
    if (!grand && q(0.97) - eave > Math.max(6, 0.6 * Math.sqrt(area))) { b[1] = dm(Math.max(2.5, q(0.4))); b[2] = 'flat'; b[6] = 0; return; }
    // murs d'une maison : une seule hauteur, sans dents là où le relevé attrape un arbre ou un pan plus haut
    if (!grand) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = -l + i * s, v = -w + j * s, X = R.cx + R.ux * u - R.uz * v, Z = R.cz + R.uz * u + R.ux * v, k = j * nu + i;
      if (clean[k] > eave + 1.2 && [0, 1, 2, 3, 4, 5, 6, 7].some((n) => !within(p, X + Math.cos(n * 0.785) * 1.8, Z + Math.sin(n * 0.785) * 1.8))) clean[k] = eave + 1.2;
    }
    b[1] = dm(Math.max(2, eave)); b[2] = 'mesh'; b[6] = dm(Math.max(0, Math.min(roofTop, q(0.97)) - eave));
    b[11] = [Math.round(R.cx * 100), Math.round(R.cz * 100), Math.round(R.ux * 10000), Math.round(R.uz * 10000), Math.round(s * 100), nu, nv, Math.round(l * 100), Math.round(w * 100), ...clean.map(dm)];
    return;
  }
  b[1] = dm(Math.max(2, q(0.15))); b[6] = dm(Math.max(0, q(0.93) - q(0.15)));
}

/** Arbres d'un carreau : sommets du relevé hors des maisons, espacés selon la taille des couronnes. */
function trees(t: Float32Array, map: Height, a: number, b: number, solid: (x: number, y: number) => boolean, off: (x: number, y: number) => number, out: RealData['n']) {
  const n = map.n, px = map.px, m = Math.round(EDGE / px), s = new Float32Array(n * n);
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; s[k] = (t[k] * 2 + t[k - 1] + t[k + 1] + t[k - n] + t[k + n]) / 6; }
  const tops: { x: number; y: number; h: number }[] = [];
  for (let j = m; j < n - m; j++) for (let i = m; i < n - m; i++) {
    const k = j * n + i, h = s[k];
    if (!(h > 3 && h < 55) || h < s[k - 1] || h < s[k + 1] || h < s[k - n] || h < s[k + n] || h < s[k - n - 1] || h < s[k - n + 1] || h < s[k + n - 1] || h < s[k + n + 1]) continue;
    // un feuillage est irrégulier ; un toit, un pont ou un camion est lisse, un poteau est isolé
    let lo = 99, sum = 0, dev = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const e = t[k + v * n + u]; lo = Math.min(lo, e); sum += e; }
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) dev += Math.abs(t[k + v * n + u] - sum / 9);
    if (dev / 9 < 0.12 || sum / 9 < h * 0.45) continue;
    const x = a * SIDE - EDGE + (i + 0.5) * px, y = (b + 1) * SIDE + EDGE - (j + 0.5) * px;
    tops.push({ x, y, h: Math.max(h, t[k]) });
  }
  tops.sort((p, q) => q.h - p.h);
  const C = 6, grid = new Map<number, { x: number; y: number }[]>(), key = (x: number, y: number) => Math.floor((x - a * SIDE) / C) * 1000 + Math.floor((y - b * SIDE) / C);
  for (const p of tops) {
    const d = off(p.x, p.y);
    if (d > REACH || solid(p.x, p.y)) continue;
    const gap = Math.min(9, 1.8 + p.h * 0.13) * (d < 45 ? 1 : d < 80 ? 1.3 : 1.7), r = Math.ceil(gap / C), kx = Math.floor((p.x - a * SIDE) / C), ky = Math.floor((p.y - b * SIDE) / C);
    let ok = true;
    for (let u = -r; ok && u <= r; u++) for (let v = -r; ok && v <= r; v++) for (const e of grid.get((kx + u) * 1000 + ky + v) ?? []) if (Math.hypot(e.x - p.x, e.y - p.y) < gap) { ok = false; break; }
    if (!ok) continue;
    const g = key(p.x, p.y); (grid.get(g) ?? grid.set(g, []).get(g)!).push(p);
    out.push(['tree', Math.round(p.x * 10), Math.round(p.y * 10), Math.round(p.h * 10)]);
  }
}

/** Complète un morceau de parcours avec le relevé laser ; faux s'il n'y en a pas ici. */
export async function scan(c: RealData, path: XY[], signal: AbortSignal, coarse: boolean): Promise<boolean> {
  const k = kxAt(c.lat), px = coarse ? 1.5 : 1, map = new Height(px), want = new Map<string, XY>();
  for (const [x, y] of path) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const a = Math.floor((x + u * REACH) / SIDE), b = Math.floor((y + v * REACH) / SIDE); want.set(`${a},${b}`, [a, b]); }
  const list = [...want.values()], total = list.length;
  const homes = new Set<string>(); // carreaux bâtis : les seuls où le sol sert
  for (const b of c.b) { let x = 0, y = 0; for (let i = 0; i < b[5].length; i += 2) { x += b[5][i]; y += b[5][i + 1]; homes.add(`${Math.floor(x / 10 / SIDE)},${Math.floor(y / 10 / SIDE)}`); } }
  let good = 0;
  await Promise.all(Array.from({ length: JOBS }, async () => {
    for (let t = list.pop(); t && !signal.aborted; t = list.pop()) {
      const [a, b] = t, x0 = a * SIDE - EDGE, x1 = (a + 1) * SIDE + EDGE, y0 = b * SIDE - EDGE, y1 = (b + 1) * SIDE + EDGE, n = map.n;
      const get = async (what: string, m: number) => {
        if (flemish(c.lat, c.lon)) { // Flandre : sol et surface, la hauteur est leur écart
          const box = [c.lon + x0 / k, c.lat + y0 / KZ, c.lon + x1 / k, c.lat + y1 / KZ], ask = (w: 'DTM' | 'DSM') => heights(w, 'EPSG:4326', box, m, m, AbortSignal.any([signal, AbortSignal.timeout(12000)])).catch(() => undefined);
          if (what === 'MNT') return ask('DTM');
          const [top, low] = await Promise.all([ask('DSM'), ask('DTM')]); return top && low ? top.map((v, i) => v - low[i]) : undefined;
        }
        const u = `https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=IGNF_LIDAR-HD_${what}_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G&STYLES=&CRS=EPSG:4326&BBOX=${c.lat + y0 / KZ},${c.lon + x0 / k},${c.lat + y1 / KZ},${c.lon + x1 / k}&WIDTH=${m}&HEIGHT=${m}&FORMAT=image/x-bil;bits=32`;
        for (let go = 0; go < 2 && !signal.aborted; go++) {
          try {
            const r = await fetch(u, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
            if (!r.ok) continue;
            const d = new Float32Array(await r.arrayBuffer());
            if (d.length !== m * m) return;
            for (let i = 0; i < d.length; i++) if (!(d[i] > -50 && d[i] < 5000)) d[i] = NaN;
            return d;
          } catch { /* on réessaie une fois */ }
        }
      };
      const [h, g] = await Promise.all([get('MNH', n), homes.has(`${a},${b}`) ? get('MNT', SOIL) : undefined]);
      if (g) map.setSoil(a, b, g);
      if (h?.some((v) => v > 0.3)) { map.set(a, b, h); good++; }
    }
  }));
  if (signal.aborted || good < total * 0.6) return false;

  // maisons rangées par case, pour ne pas planter d'arbre dessus
  const cell = 20, built = new Map<string, { p: number[]; x0: number; x1: number; y0: number; y1: number }[]>();
  let work = 0; const breathe = async () => { if (++work % 60 === 0) await new Promise((r) => setTimeout(r, 0)); };
  for (const b of c.b) {
    const p: number[] = []; let x = 0, y = 0; for (let i = 0; i < b[5].length; i += 2) { x += b[5][i]; y += b[5][i + 1]; p.push(x / 10, y / 10); }
    const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2), h = { p, x0: Math.min(...xs) - 1.5, x1: Math.max(...xs) + 1.5, y0: Math.min(...ys) - 1.5, y1: Math.max(...ys) + 1.5 };
    for (let u = Math.floor(h.x0 / cell); u <= h.x1 / cell; u++) for (let v = Math.floor(h.y0 / cell); v <= h.y1 / cell; v++) { const q = `${u},${v}`; (built.get(q) ?? built.set(q, []).get(q)!).push(h); }
    shapeRoof(b, map); await breathe();
  }
  const solid = (x: number, y: number) => (built.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`) ?? []).some((h) => x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1 && [[0, 0], [1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]].some(([u, v]) => within(h.p, x + u, y + v)));
  const off = (x: number, y: number) => { let m = 1e9; for (const q of path) m = Math.min(m, Math.hypot(q[0] - x, q[1] - y)); return m; };
  for (const [a, b] of want.values()) { const t = map.tile(a, b); if (t) { trees(t, map, a, b, solid, off, c.n); await new Promise((r) => setTimeout(r, 0)); } }
  c.scan = true;
  return true;
}

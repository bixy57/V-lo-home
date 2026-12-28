// Vraie couleur des façades, d'après les photos de rue libres de Panoramax (Licence Ouverte ou CC BY-SA 4.0).
// Les photos sont regardées sur l'appareil puis oubliées : seule la couleur moyenne de chaque mur est gardée.
import { KZ, kxAt, type RealData } from './real';

type XY = [number, number];
interface Wall { b: number; x: number; y: number; dx: number; dy: number; len: number; nx: number; ny: number; h: number }
interface Photo { x: number; y: number; az: number; fov: number; url: string; see: { w: Wall; s: number }[] }
interface Hue { r: number; g: number; b: number; s: number }

const SEARCH = 'https://api.panoramax.xyz/api/search', EYE = 2.2, FAR = 26, STRETCH = 700;
const CARS = 67; // champ d'un téléphone ou d'une caméra de bord, quand la photo ne le dit pas

const crosses = (a: XY, b: XY, p: number[], skip: number) => {
  for (let i = 0; i < p.length; i += 2) {
    if (i === skip) continue;
    const j = (i + 2) % p.length, x = p[i], y = p[i + 1], u = p[j] - x, v = p[j + 1] - y, dx = b[0] - a[0], dy = b[1] - a[1], d = dx * v - dy * u;
    if (Math.abs(d) < 1e-9) continue;
    const t = ((x - a[0]) * v - (y - a[1]) * u) / d, s = ((x - a[0]) * dy - (y - a[1]) * dx) / d;
    if (t > 0 && t < 0.97 && s >= 0 && s <= 1) return true;
  }
  return false;
};

/** Couleur dominante d'un mur dans une photo ; rien si l'on y voit surtout autre chose. */
function hue(img: ImageData, ph: Photo, w: Wall): Hue | undefined {
  const pix: XYZ[] = [], bins = new Map<number, XYZ[]>(), full = ph.fov >= 300, f = full ? 0 : img.width / 2 / Math.tan((ph.fov * Math.PI) / 360);
  let seen = 0;
  for (let i = 0; i < 26; i++) for (let j = 0; j < 14; j++) {
    const a = (0.12 + (0.76 * (i + 0.5)) / 26 - 0.5) * w.len, up = w.h * (0.32 + (0.58 * (j + 0.5)) / 14) - EYE;
    const X = w.x + w.dx * a - ph.x, Y = w.y + w.dy * a - ph.y, d = Math.hypot(X, Y);
    let t = (Math.atan2(X, Y) * 180) / Math.PI - ph.az; t = ((t % 360) + 540) % 360 - 180;
    let c: number, r: number;
    if (full) { c = (0.5 + t / 360) * img.width; r = (0.5 - Math.atan2(up, d) / Math.PI) * img.height; }
    else { if (Math.abs(t) > 80) continue; const q = (t * Math.PI) / 180; c = img.width / 2 + Math.tan(q) * f; r = img.height / 2 - (up / (d * Math.cos(q))) * f; }
    if (c < 0 || r < 0 || c >= img.width || r >= img.height) continue;
    seen++;
    const o = (Math.floor(r) * img.width + Math.floor(c)) * 4, R = img.data[o], G = img.data[o + 1], B = img.data[o + 2], L = (R * 3 + G * 6 + B) / 10;
    if (L < 45 || (G > R + 4 && G > B + 10) || (B > R + 14 && L > 95) || L > 250) continue; // vitre ou ombre, feuillage, ciel
    const p: XYZ = [R, G, B]; pix.push(p);
    const k = Math.round(L / 26) * 400 + Math.round((R - G) / 14 + 8) * 20 + Math.round((G - B) / 16 + 8); (bins.get(k) ?? bins.set(k, []).get(k)!).push(p);
  }
  if (seen < 120 || pix.length < seen * 0.4) return;
  const best = [...bins.values()].sort((a, b) => b.length - a.length)[0], m = mean(best);
  const near = pix.filter((p) => Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) < 38);
  if (near.length < seen * 0.3) return;
  const [r, g, b] = mean(near);
  return { r, g, b, s: near.length / seen };
}
type XYZ = [number, number, number];
const mean = (l: XYZ[]): XYZ => { const s: XYZ = [0, 0, 0]; for (const p of l) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return [s[0] / l.length, s[1] / l.length, s[2] / l.length]; };

/** Même mur au soleil ou à l'ombre : on rapproche les clartés et on retire le bleu des ombres. */
function paint(c: Hue) {
  const L = Math.max(1, (c.r * 3 + c.g * 6 + c.b) / 10), k = (255 * (0.3 + 0.62 * (L / 255) ** 0.75)) / L; let { r, g, b } = c;
  const hi = Math.max(r, g, b), sat = (hi - Math.min(r, g, b)) / hi; if (sat > 0.5) { const q = 1 - 0.5 / sat; r += (hi - r) * q; g += (hi - g) * q; b += (hi - b) * q; } // enseigne ou reflet criard
  if (b > r) { const m = (r + g + b) / 3; r += (m - r) * 0.85 + 3; g += (m - g) * 0.85 + 1; b += (m - b) * 0.85 - 3; }
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(250, Math.round(v * k))).toString(16).padStart(2, '0')).join('');
}

async function load(url: string, signal: AbortSignal): Promise<ImageData | undefined> {
  const r = await fetch(url, { signal }); if (!r.ok) return;
  const im = await createImageBitmap(await r.blob()), k = Math.min(1, 1600 / im.width), w = Math.round(im.width * k), h = Math.round(im.height * k);
  const c = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D; g.drawImage(im, 0, 0, w, h); im.close();
  return g.getImageData(0, 0, w, h);
}

/** Couleur des bâtiments vus en photo le long de la route, par numéro ; rien si le service n'a pas répondu. `most` : photos à 360° au plus, les autres étant dix fois plus légères. */
export async function facades(c: RealData, path: XY[], signal: AbortSignal, most: number): Promise<Map<number, string> | undefined> {
  const k = kxAt(c.lat), cell = 30, grid = new Map<string, number[][]>(), walls: Wall[] = [], spans = new Set<number>();
  c.b.forEach((b, n) => {
    const p: number[] = []; let x = 0, y = 0, area = 0;
    for (let i = 0; i < b[5].length; i += 2) { x += b[5][i]; y += b[5][i + 1]; p.push(x / 10, y / 10); }
    if (p.length < 6) return;
    for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; area += (p[i] * p[j + 1] - p[j] * p[i + 1]) / 2; }
    let near = 1e9, at = 0; path.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < near) { near = d; at = i; } });
    if (near > 90) return;
    const keys = new Set<string>(); for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, m = Math.ceil(Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) / 10) + 1; for (let t = 0; t <= m; t++) keys.add(`${Math.floor((p[i] + ((p[j] - p[i]) * t) / m) / cell)},${Math.floor((p[i + 1] + ((p[j + 1] - p[i + 1]) * t) / m) / cell)}`); }
    for (const q of keys) (grid.get(q) ?? grid.set(q, []).get(q)!).push(p);
    if (near > 55 || Math.abs(area) < 35) return;
    spans.add(Math.floor((at * 15) / STRETCH));
    const h = b[1] > 25 ? Math.min(12, b[1] / 10) : 5, o = Math.sign(area);
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], len = Math.hypot(ux, uy); if (len < 3.5) continue;
      walls.push({ b: n, x: (p[i] + p[j]) / 2, y: (p[i + 1] + p[j + 1]) / 2, dx: ux / len, dy: uy / len, len, nx: (uy / len) * o, ny: (-ux / len) * o, h });
    }
  });
  const out = new Map<number, string>(); if (!walls.length) return out;

  // photos prises près de la route, dans les seuls endroits habités
  const photos = new Map<string, Photo>(); let mute = 0;
  await Promise.all([...spans].map(async (s) => {
    const q = path.slice(Math.floor((s * STRETCH) / 15), Math.ceil(((s + 1) * STRETCH) / 15) + 1); if (!q.length) return;
    const xs = q.map((v) => v[0]), ys = q.map((v) => v[1]), M = 25;
    const box = [c.lon + (Math.min(...xs) - M) / k, c.lat + (Math.min(...ys) - M) / KZ, c.lon + (Math.max(...xs) + M) / k, c.lat + (Math.max(...ys) + M) / KZ].map((v) => v.toFixed(5));
    try {
      const r = await fetch(`${SEARCH}?limit=1000&bbox=${box}`, { signal }); if (!r.ok) throw new Error(String(r.status));
      for (const f of ((await r.json()) as { features: Item[] }).features) {
        const pr = f.properties, az = pr['view:azimuth'], fov = pr['pers:interior_orientation']?.field_of_view ?? CARS, url = f.assets?.[fov >= 300 ? 'sd' : 'thumb']?.href;
        if (az === undefined || !url || (fov < 300 && fov > 110)) continue;
        photos.set(f.id, { x: (f.geometry.coordinates[0] - c.lon) * k, y: (f.geometry.coordinates[1] - c.lat) * KZ, az, fov, url, see: [] });
      }
    } catch { mute++; }
  }));
  if (mute === spans.size) return;

  // ce que chaque photo voit : murs tournés vers elle, assez proches, sans maison devant
  for (const ph of photos.values()) for (const w of walls) {
    const X = w.x - ph.x, Y = w.y - ph.y, d = Math.hypot(X, Y); if (d > FAR || d < 2.5) continue;
    const face = -(X * w.nx + Y * w.ny) / d; if (face < 0.3) continue;
    if (ph.fov < 300) { const t = (((Math.atan2(X, Y) * 180) / Math.PI - ph.az) % 360 + 540) % 360 - 180; if (Math.abs(t) > ph.fov / 2 - 6) continue; }
    const from: XY = [ph.x, ph.y], to: XY = [w.x + w.nx * 0.2, w.y + w.ny * 0.2]; let hid = false;
    for (let u = Math.floor(Math.min(ph.x, w.x) / cell); !hid && u <= Math.max(ph.x, w.x) / cell; u++) for (let v = Math.floor(Math.min(ph.y, w.y) / cell); !hid && v <= Math.max(ph.y, w.y) / cell; v++) hid = (grid.get(`${u},${v}`) ?? []).some((p) => crosses(from, to, p, -1));
    if (!hid) ph.see.push({ w, s: (face * Math.min(1, w.len / d)) * (d < 5 ? 0.6 : 1) * (ph.fov >= 300 ? 1 : 0.7) });
  }
  // les photos les plus utiles d'abord : chaque maison en veut deux ou trois
  const have = new Map<number, number>(), left = [...photos.values()].filter((p) => p.see.length), pick: Photo[] = []; let spent = 0;
  const worth = (p: Photo) => { const m = new Map<number, number>(); for (const e of p.see) m.set(e.w.b, Math.max(m.get(e.w.b) ?? 0, e.s)); let t = 0; for (const [b, s] of m) t += s * [1, 0.45, 0.2, 0][Math.min(3, have.get(b) ?? 0)]; return t / (p.fov >= 300 ? 1.6 : 1); };
  while (spent < most && left.length) {
    let bi = -1, bs = 0.12; left.forEach((p, i) => { const v = worth(p); if (v > bs) { bs = v; bi = i; } });
    if (bi < 0) break;
    const [p] = left.splice(bi, 1); pick.push(p); spent += p.fov >= 300 ? 1 : 0.1; for (const b of new Set(p.see.map((e) => e.w.b))) have.set(b, (have.get(b) ?? 0) + 1);
  }
  const found = new Map<number, Hue[]>(), todo = pick.slice();
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let p = todo.shift(); p && !signal.aborted; p = todo.shift()) {
      try {
        const img = await load(p.url, signal); if (!img) continue;
        for (const { w, s } of p.see) { const h = hue(img, p, w); if (h) (found.get(w.b) ?? found.set(w.b, []).get(w.b)!).push({ ...h, s: h.s * s }); }
      } catch { /* photo suivante */ }
    }
  }));
  // couleur retenue : celle qui s'accorde le mieux avec les autres vues de la même maison
  for (const [b, l] of found) {
    const tone = (h: Hue) => { const L = h.r + h.g + h.b; return [h.r / L, h.g / L, h.b / L]; };
    const best = l.map((h) => ({ h, v: h.s + l.reduce((a, q) => a + (q === h ? 0 : q.s * Math.exp(-Math.hypot(...tone(h).map((x, i) => x - tone(q)[i])) * 30)), 0) })).sort((a, q) => q.v - a.v)[0];
    if (best.v > 0.12) out.set(b, paint(best.h));
  }
  return out;
}
interface Item { id: string; geometry: { coordinates: number[] }; properties: { 'view:azimuth'?: number; 'pers:interior_orientation'?: { field_of_view?: number } }; assets?: Record<string, { href: string }> }

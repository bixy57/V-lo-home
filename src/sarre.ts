// Sarre : lieux dessinés à la main le long de la frontière. Emprises d'OpenStreetMap et photos aériennes du LVGL ; hauteurs approchées.
import { KZ, kxAt } from './real';
import { SMOOTH, Site, type Ground } from './landmarks';
import type { V3 } from './buf';

export const SARRE = [
  { id: 'platanes-nassweiler', lat: 49.152, lon: 6.8356, clear: 0 },
  { id: 'huette', lat: 49.249107, lon: 6.844149, clear: 0 },
];

export function sarre(id: string, x: number, z: number, g: Ground): Site | undefined {
  if (id === 'platanes-nassweiler') return planes(x, z, g);
  if (id === 'huette') return huette(x, z, g);
  return undefined;
}

/** Tuyau ou branche entre deux points (u, v, hauteur). */
function pipe(s: Site, a: V3, b: V3, r0: number, r1: number, col: string, n = 6) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w: V3 = [d[0] / l, d[1] / l, d[2] / l];
  const e: V3 = Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], c = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  let i = c(w, e); const il = Math.hypot(...i) || 1; i = [i[0] / il, i[1] / il, i[2] / il]; const j = c(w, i);
  const at = (p: V3, r: number, t: number): V3 => s.p(p[0] + (i[0] * Math.cos(t) + j[0] * Math.sin(t)) * r, p[1] + (i[1] * Math.cos(t) + j[1] * Math.sin(t)) * r, p[2] + (i[2] * Math.cos(t) + j[2] * Math.sin(t)) * r);
  for (let k = 0; k < n; k++) {
    const t = (k / n) * 6.2832, q = ((k + 1) / n) * 6.2832, m = (t + q) / 2;
    s.plain.color(col, 0.92 + 0.08 * (k % 2)).quad(at(a, r0, t), at(a, r0, q), at(b, r1, q), at(b, r1, t), s.dir(i[0] * Math.cos(m) + j[0] * Math.sin(m), i[1] * Math.cos(m) + j[1] * Math.sin(m), i[2] * Math.cos(m) + j[2] * Math.sin(m)));
  }
}
/** Boule à facettes. */
function knob(s: Site, u: number, v: number, h: number, r: number, col: string) { s.cone(u, v, r * 0.5, r, h - r * 0.8, h, 6, col); s.cone(u, v, r, r * 0.35, h, h + r * 0.8, 6, col); }

const rnd = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** Naßweiler : la rangée de platanes taillés en têtard, entre la route et la file de stationnement. */
function planes(x: number, z: number, g: Ground) {
  const s = new Site(x, z, 0), k = kxAt(g.lat), A = [49.151490, 6.834330], B = [49.152582, 6.837062], N = 20;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), lat = A[0] + (B[0] - A[0]) * t, lon = A[1] + (B[1] - A[1]) * t, X = (lon - g.lon) * k, Z = -(lat - g.lat) * KZ;
    if (g.route(X, Z) < 5.2) continue; // jamais sur la chaussée du parcours
    const u = X - x, v = Z - z, y = g.y(X, Z), q = (n: number) => rnd(i * 17 + n), h = 2.7 + q(1) * 0.5, bark = '#8b7d69';
    pipe(s, [u, v, y - 0.3], [u + (q(2) - 0.5) * 0.3, v, y + h], 0.3, 0.24, bark, 7); knob(s, u, v, y + h, 0.38, bark);
    const arms = 6 + Math.floor(q(3) * 3);
    for (let a = 0; a < arms; a++) {
      const w = (a / arms) * 6.2832 + q(a + 9) * 0.6, l = 0.9 + q(a + 20) * 0.6, e: V3 = [u + Math.cos(w) * l, v + Math.sin(w) * l, y + h + 0.6 + q(a + 30) * 0.6], f: V3 = [u + Math.cos(w) * (l + 0.55), v + Math.sin(w) * (l + 0.55), e[2] + 0.7 + q(a + 40) * 0.5];
      pipe(s, [u, v, y + h], e, 0.15, 0.11, bark, 5); pipe(s, e, f, 0.11, 0.08, bark, 5); knob(s, ...e, 0.19, bark); knob(s, ...f, 0.24, bark);
      for (let b = 0; b < 3; b++) knob(s, f[0] + (q(a * 3 + b) - 0.5) * 0.6, f[1] + (q(a * 5 + b) - 0.5) * 0.6, f[2] + 0.22 + q(b + a) * 0.2, 0.17, '#7d9150');
    }
  }
  return s;
}

/** Usine sidérurgique de Völklingen (patrimoine mondial) : six hauts-fourneaux sous leur plate-forme, cowpers, conduites de gaz et monte-charge incliné. */
function huette(x: number, z: number, g: Ground) {
  const s = new Site(x, z, g.y(x, z) - 1.5, 0.794, -0.608), rust = '#6a4c40', dark = '#463a35', deep = '#574239', pale = '#d9d3c4', lift = 27;
  const leg = (u: number, v: number, y0: number, y1: number, w = 0.45) => s.block(u - w, u + w, v - w, v + w, y0, y1, dark, SMOOTH);
  for (let i = 0; i < 6; i++) {
    const u = -86 + i * 34.4, top = 43 + rnd(i + 3) * 3;
    // haut-fourneau : creuset, ventre, cuve, gueulard
    s.cone(u, 0, 5.2, 5.4, -4, 9, 12, deep); s.cone(u, 0, 5.4, 4.2, 9, 24, 12, rust); s.cone(u, 0, 3.2, 2.6, lift, top - 6, 10, rust); s.cone(u, 0, 2.6, 0.9, top - 6, top - 2, 10, deep);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { leg(u + a * 7, b * 7, -4, lift); leg(u + a * 4.6, b * 4.6, lift, top - 5, 0.3); }
    for (const h of [9, 17, top - 9]) s.block(u - 6.6, u + 6.6, -6.6, 6.6, h, h + 0.35, dark, SMOOTH);
    // prises de gaz qui se rejoignent, puis grande conduite descendante vers l'épurateur
    for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) pipe(s, [u + a, b, top - 7], [u + a * 0.5, b * 0.6, top + 5], 0.85, 0.8, rust, 8);
    pipe(s, [u, 0, top + 5], [u + 3, -17, 21], 1.35, 1.35, rust, 9); s.cone(u + 3, -18, 1.2, 4, 9, 14, 10, deep); s.cone(u + 3, -18, 4, 4, 14, 22, 10, rust); s.cone(u + 3, -18, 4, 1.2, 22, 26, 10, deep); for (const a of [-3, 3]) for (const b of [-21, -15]) leg(u + 3 + a, b, -4, 13, 0.3);
    // cowpers : trois cylindres à dôme
    for (let q = 0; q < 3; q++) { const w = u + 11 + q * 7.4, v = 13; if (i === 5 && q > 1) continue; const h = 29 + rnd(i * 3 + q) * 3; s.cone(w, v, 3.2, 3.2, -4, h, 12, q % 2 ? rust : deep); s.cone(w, v, 3.2, 2.3, h, h + 1.9, 12, rust); s.cone(w, v, 2.3, 0.4, h + 1.9, h + 3, 12, rust); }
    // cabine claire sur la plate-forme
    s.block(u + 9, u + 17, -5, 1, lift + 0.5, lift + 5.5, pale, SMOOTH); s.gable(u + 8.6, u + 17.4, -5.4, 1.4, lift + 5.5, 1.1, '#c5c1b6');
  }
  // plate-forme de chargement, d'un bout à l'autre
  s.block(-104, 104, -7, 7, lift - 0.8, lift + 0.5, dark, SMOOTH); for (const v of [-7, 7]) for (const h of [0.95, 1.5]) s.block(-104, 104, v - 0.05, v + 0.05, lift + h, lift + h + 0.09, dark, SMOOTH);
  for (let u = -103; u < 104; u += 8.6) for (const v of [-6.6, 6.6]) { leg(u, v, lift - 7, lift - 0.8, 0.22); pipe(s, [u, v, lift - 6.5], [u + 8.6, v, lift - 1], 0.18, 0.18, dark, 4); }
  for (const v of [-6.6, 6.6]) s.block(-104, 104, v - 0.25, v + 0.25, lift - 7.2, lift - 6.6, dark, SMOOTH);
  // grandes conduites de vent et de gaz le long des fourneaux
  pipe(s, [-104, 20, 12], [110, 20, 12], 1.5, 1.5, rust, 10); pipe(s, [-104, -26, 17], [118, -26, 17], 1.8, 1.8, deep, 10); for (let u = -100; u < 115; u += 18) { leg(u, 20, -4, 10.6, 0.3); leg(u, -26, -4, 15.4, 0.35); }
  // halle aux minerais, longue, au toit sombre, et halle d'agglomération
  s.block(-78, 52, 28, 62, -4, 14, '#6b5347', SMOOTH); s.gable(-79, 53, 27, 63, 14, 5, '#4c4440'); s.block(58, 96, 34, 78, -4, 20, '#80604f', SMOOTH); s.gable(57, 97, 33, 79, 20, 3.5, '#4f4843');
  // monte-charge incliné, en treillis, du bout de la plate-forme jusqu'au sol
  const foot: V3 = [-86, 92, 3], head: V3 = [-106, 0, lift];
  for (const o of [-4, 4]) for (const h of [0, 4.5]) pipe(s, [foot[0] + o, foot[1], foot[2] + h], [head[0] + o, head[1], head[2] + h], 0.32, 0.32, dark, 5);
  for (let q = 0; q < 14; q++) { const f = (t: number, h: number, o: number): V3 => [foot[0] + (head[0] - foot[0]) * t + o, foot[1] + (head[1] - foot[1]) * t, foot[2] + (head[2] - foot[2]) * t + h], a = q / 14, b = (q + 1) / 14; for (const o of [-4, 4]) { pipe(s, f(a, 0, o), f(b, 4.5, o), 0.18, 0.18, rust, 4); pipe(s, f(a, 0, o), f(a, 4.5, o), 0.18, 0.18, dark, 4); } if (q % 4 === 3) for (const o of [-4, 4]) { const p = f(a, 0, o); leg(p[0], p[1], -4, p[2], 0.35); } }
  // cheminées de briques
  for (const [u, v, h] of [[104, 60, 78], [112, 38, 62], [-60, -44, 55]]) { s.cone(u, v, 3.1, 1.9, -4, h, 14, '#7d5647'); s.cone(u, v, 2.15, 2.15, h - 2, h, 14, '#5d453b'); }
  return s;
}

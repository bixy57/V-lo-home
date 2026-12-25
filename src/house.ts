// « Ma maison » : apparence choisie dans l'appli, gardée seulement sur l'appareil, et dessinée sur le bâtiment du départ enregistré.
import type { Buf, V3 } from './buf';
import { rect } from './rect';
import type { Bld, TownGround } from './town';

export interface HouseLook {
  /** plain-pied, à étage, ou demi-niveau */
  type: 'plain' | 'etage' | 'demi';
  walls: string; roof: string; porch: string; garage: string;
  /** côté du garage vu de la rue */
  side: 'gauche' | 'droite' | 'non';
  tree: 'non' | 'vert' | 'pourpre';
}
export const LOOK0: HouseLook = { type: 'etage', walls: '#efe6d6', roof: '#a5674f', porch: '#c9b79b', garage: '#8a6a4c', side: 'droite', tree: 'vert' };
const KEY = 'homeLook';
export const loadLook = (): HouseLook | undefined => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<HouseLook> | null; return v ? clean(v) : undefined; } catch { return undefined; } };
export const saveLook = (l: HouseLook | undefined) => (l ? localStorage.setItem(KEY, JSON.stringify(l)) : localStorage.removeItem(KEY));
const hex = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
const one = <T extends string>(v: unknown, of: readonly T[], d: T) => (of.includes(v as T) ? (v as T) : d);
export function clean(v: Partial<HouseLook>): HouseLook {
  return { type: one(v.type, ['plain', 'etage', 'demi'] as const, LOOK0.type), walls: hex(v.walls, LOOK0.walls), roof: hex(v.roof, LOOK0.roof), porch: hex(v.porch, LOOK0.porch), garage: hex(v.garage, LOOK0.garage), side: one(v.side, ['gauche', 'droite', 'non'] as const, LOOK0.side), tree: one(v.tree, ['non', 'vert', 'pourpre'] as const, LOOK0.tree) };
}
/** Réglage partagé par lien privé (après le #, donc jamais envoyé au serveur). */
export function lookFromHash(hash: string): HouseLook | undefined {
  const m = /[#&]maison=([\w-]+)/.exec(hash); if (!m) return undefined;
  const [type, walls, roof, porch, garage, side, tree] = m[1].split('-');
  return clean({ type: type as HouseLook['type'], walls: `#${walls}`, roof: `#${roof}`, porch: `#${porch}`, garage: `#${garage}`, side: side as HouseLook['side'], tree: tree as HouseLook['tree'] });
}

/** Départ joint au même lien privé : #…&depart=latitude,longitude */
export function startFromHash(hash: string) {
  const m = /[#&]depart=(-?\d+\.\d+),(-?\d+\.\d+)/.exec(hash);
  return m && Math.abs(+m[1]) < 90 && Math.abs(+m[2]) < 180 ? { lat: +m[1], lon: +m[2], label: 'Chez moi' } : undefined;
}

export function ownHouse(b: Bld, L: HouseLook, lo: number, _walls: Buf, roof: Buf, prop: Buf, trees: { k: number; x: number; z: number; s: number; o: number }[], bushes: { x: number; z: number; s: number; y?: number }[], g: TownGround) {
  const R = rect(b.pts), m = g.at(b.n.d);
  // façade : le côté du rectangle tourné vers la route
  const dx = m.x - R.cx, dz = m.z - R.cz; let nx = R.ux, nz = R.uz, best = -1e9, ld = R.l, la = R.w;
  for (const [x, z, d, a] of [[R.ux, R.uz, R.l, R.w], [-R.ux, -R.uz, R.l, R.w], [-R.uz, R.ux, R.w, R.l], [R.uz, -R.ux, R.w, R.l]]) { const s = x * dx + z * dz; if (s > best) { best = s; nx = x; nz = z; ld = d; la = a; } }
  const rx = nz, rz = -nx; // vers la droite, vu de la rue
  const y0 = Math.max(lo + 0.1, g.y(R.cx + nx * (ld + 1), R.cz + nz * (ld + 1)) + 0.1);
  const P = (a: number, d: number, h: number): V3 => [R.cx + rx * a + nx * d, y0 + h, R.cz + rz * a + nz * d];
  const N: V3 = [nx, 0, nz], S: V3 = [rx, 0, rz], neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
  const box = (a0: number, a1: number, d0: number, d1: number, h0: number, h1: number, c: string, k = 1) => { const p = P((a0 + a1) / 2, (d0 + d1) / 2, h0); prop.color(c, k).box(p[0], p[1], p[2], Math.abs(a1 - a0) / 2, h1 - h0, Math.abs(d1 - d0) / 2, rx, rz); };
  const face = (a0: number, a1: number, d: number, h0: number, h1: number, c: string) => prop.color(c).quad(P(a0, d, h0), P(a1, d, h0), P(a1, d, h1), P(a0, d, h1), N);
  const win = (a: number, d: number, w: number, h0: number, h: number, panes = 2) => {
    face(a - w / 2 - 0.05, a + w / 2 + 0.05, d + 0.02, h0 - 0.05, h0 + h + 0.05, '#fafaf8'); face(a - w / 2 + 0.06, a + w / 2 - 0.06, d + 0.04, h0 + 0.06, h0 + h - 0.06, '#55697a');
    for (let i = 1; i < panes; i++) face(a - w / 2 + (i * w) / panes - 0.05, a - w / 2 + (i * w) / panes + 0.05, d + 0.06, h0, h0 + h, '#fafaf8');
    box(a - w / 2 - 0.12, a + w / 2 + 0.12, d, d + 0.16, h0 - 0.12, h0 - 0.05, '#3e4247');
  };
  /** corps de bâtiment, faîte parallèle à la rue, gouttière en zinc */
  const wing = (a0: number, a1: number, d0: number, d1: number, h0: number, eave: number, rise: number) => {
    const c = (d0 + d1) / 2, w = (d1 - d0) / 2, o = 0.35, sl = rise / w, l = Math.hypot(1, sl);
    box(a0, a1, d0, d1, h0, eave, L.walls);
    for (const [a, n] of [[a0, neg(S)], [a1, S]] as [number, V3][]) prop.color(L.walls, 0.98).tri(P(a, d0, eave), P(a, d1, eave), P(a, c, eave + rise), n);
    for (const k of [1, -1]) { const e = c + k * (w + o), nn: V3 = [(nx * k * sl) / l, 1 / l, (nz * k * sl) / l]; roof.color(L.roof, k > 0 ? 1 : 0.92).quad(P(a0 - 0.18, e, eave - o * sl + 0.12), P(a1 + 0.18, e, eave - o * sl + 0.12), P(a1 + 0.18, c, eave + rise + 0.12), P(a0 - 0.18, c, eave + rise + 0.12), nn, [0, 0, (a1 - a0) / 2.6, 0, (a1 - a0) / 2.6, (w * l) / 2.6, 0, (w * l) / 2.6]); }
    box(a0 - 0.18, a1 + 0.18, d1 + o - 0.05, d1 + o + 0.08, eave - o * sl - 0.02, eave - o * sl + 0.12, '#9aa2a6'); box(a0 - 0.1, a1 + 0.1, d1, d1 + o, eave - o * sl - 0.14, eave - o * sl - 0.02, '#f4f3ef');
    box(a1 - 0.14, a1 - 0.05, d1, d1 + 0.1, h0, eave - 0.1, '#a7afb2');
  };
  const door = (a: number, d: number) => { face(a - 0.5, a + 0.5, d + 0.03, 0, 2.15, '#f5f5f2'); for (let i = 0; i < 4; i++) face(a + 0.04, a + 0.24, d + 0.05, 0.45 + i * 0.4, 0.65 + i * 0.4, '#4a5157'); };
  /** renfoncement d'entrée, plus sombre */
  const porch = (a0: number, a1: number, d: number, h: number) => { face(a0, a1, d + 0.015, 0, h, L.porch); prop.color(L.porch, 0.7).quad(P(a0, d + 0.02, h), P(a1, d + 0.02, h), P(a1, d + 0.5, h + 0.02), P(a0, d + 0.5, h + 0.02), [0, -1, 0]); door(a0 + Math.min(0.85, (a1 - a0) * 0.35), d); if (a1 - a0 > 2.2) win(a1 - 0.7, d, 0.5, 1.15, 0.7, 1); };
  const garage = (a: number, d: number, h0: number, w = 2.6) => { face(a - w / 2, a + w / 2, d + 0.03, h0, h0 + 2.1, L.garage); for (let i = 1; i < 4; i++) box(a - w / 2, a + w / 2, d + 0.03, d + 0.045, h0 + i * 0.52, h0 + i * 0.52 + 0.03, L.garage, 0.6); };
  const k = L.side === 'gauche' ? -1 : 1, rise = Math.min(2.6, ld * 0.46);
  const span = (a: number, b2: number): [number, number] => [Math.min(k * a, k * b2), Math.max(k * a, k * b2)]; // repère : garage du côté positif
  if (L.type === 'demi') {
    const cut = la * 0.08, [l0, l1] = span(-la, cut), [g0, g1] = span(cut, la), gw = la - cut;
    wing(l0, l1, -ld, ld - 0.3, -1.2, 2.75, rise * 0.9); wing(g0, g1, -ld, ld, -1.6, 4.55, rise);
    win(k * (-la + (la + cut) * 0.38), ld - 0.3, 1.5, 0.95, 1.15); const [p0, p1] = span(cut - Math.min(2.5, (la + cut) * 0.42), cut - 0.12); porch(p0, p1, ld - 0.3, 2.45);
    garage(k * (cut + gw * 0.5), ld, -0.55, Math.min(3.1, gw * 1.2)); win(k * (cut + gw * 0.27), ld, 0.62, 1.95, 1.95, 1); win(k * (cut + gw * 0.72), ld, 0.95, 2.6, 1.15, 2);
  } else {
    const two = L.type === 'etage', has = L.side !== 'non' && la > 4.5, cut = has ? la - Math.min(3.6, la * 0.7) : la, [m0, m1] = span(-la, cut);
    wing(m0, m1, -ld, ld, -1.2, two ? 5.3 : 2.75, rise);
    const at = (t: number) => k * (-la + (la + cut) * t); win(at(0.22), ld, 1.5, 0.95, 1.2); if (!has || cut + la > 6) win(at(0.85), ld, 1.1, 0.95, 1.2); const c = at(0.55); porch(c - 0.9, c + 0.9, ld, 2.4);
    if (two) for (const t of [0.2, 0.52, 0.84]) win(at(t), ld, 1.1, 3.55, 1.2);
    if (has) { const [g0, g1] = span(cut, la); wing(g0, g1, -ld * 0.5, ld - 0.4, -1.2, 2.6, rise * 0.55); garage(k * ((cut + la) / 2), ld - 0.4, 0, Math.min(2.6, la - cut - 0.5)); }
  }
  // jardin de devant : allée pavée, bordure de graviers clairs, arbre et arbustes
  const free = Math.max(0, Math.min(9, b.min - 5.6));
  if (free > 1.5) {
    const strip = (a0: number, a1: number, d0: number, d1: number, c: string, up: number) => { const n = 4; for (let i = 0; i < n; i++) { const e0 = d0 + ((d1 - d0) * i) / n, e1 = d0 + ((d1 - d0) * (i + 1)) / n, q = (a: number, d: number): V3 => { const p = P(a, d, 0); return [p[0], g.y(p[0], p[2]) + up, p[2]]; }; prop.color(c, i % 2 ? 1 : 0.95).quad(q(a0, e0), q(a1, e0), q(a1, e1), q(a0, e1), [0, 1, 0]); } };
    const [a0, a1] = L.side === 'non' ? [-1.2, 1.2] : span(la * 0.1, la); strip(a0, a1, ld - 0.2, ld + free, '#a9a7a2', 0.1);
    const [b0, b1] = L.side === 'non' ? [-la, -1.4] : span(-la, la * 0.1 - 0.2); strip(b0, b1, ld + free - 0.7, ld + free, '#d9dcdd', 0.12);
    for (let i = 0; i < 5; i++) { const p = P(b0 + ((b1 - b0) * (i + 0.5)) / 5, ld + free - 0.35, 0); bushes.push({ x: p[0], z: p[2], s: 0.3 + (i % 3) * 0.08 }); }
    if (L.tree !== 'non') {
      const p = P(k * -la * 0.25, ld + free * 0.45, 0), y = g.y(p[0], p[2]);
      if (L.tree === 'vert') trees.push({ k: 0, x: p[0], z: p[2], s: 0.45, o: b.min });
      else { prop.color('#5b4636').pole(p[0], y - 0.1, p[2], 0.07, 1); for (let i = 0; i < 5; i++) for (let j = 0; j < 10; j++) { const t0 = (j / 10) * 6.283, t1 = t0 + 0.628, h = [0.35, 0.85, 1.35, 1.75, 2, 2.08], r = [1.05, 1.3, 1.2, 0.85, 0.42, 0.02], w = (q: number) => 1 + 0.08 * Math.sin(q * 5 + i), A = (q: number, e: number): V3 => [p[0] + Math.cos(q) * r[e] * w(q), y + h[e], p[2] + Math.sin(q) * r[e] * w(q)]; prop.color('#8c2f3f', 0.75 + ((i * 3 + j * 7) % 5) * 0.1).quad(A(t0, i), A(t1, i), A(t1, i + 1), A(t0, i + 1), [Math.cos(t0 + 0.3) * 0.8, 0.6, Math.sin(t0 + 0.3) * 0.8]); } }
    }
  }
}

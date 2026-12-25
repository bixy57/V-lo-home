// Monuments de Gand : beffroi, trois églises en ligne, château des Comtes, Graslei, halle, stade… Volumes et hauteurs : OpenStreetMap.
// Fenêtres, matières et ornements sont dessinés d'après ce que l'on sait de chaque édifice, sans relevé de façade.
import { C, GLASS, Site, SMOOTH, type Pt } from './landmarks';
import { edges, inset, Wall } from './nancy';
import { PLANS, type Plan } from './ganddata';

const TOURNAI = '#b9b7ad', SAND = '#ddd2b8', LEDE = '#cfc4a8', BRICK = '#96604e', SLATE = '#434a52', TILE = '#6f4a40', GOLD = '#d9a93a', WHITE = '#e9ebe9';
interface Land { y: (x: number, z: number) => number; /** distance au parcours (m) */ route: (x: number, z: number) => number }
interface Skin { wall: string; roof: string; /** image du haut des murs, et du bas */ top: number; low?: number; /** largeur d'une travée (m) */ bay: number }
const mid = (r: Pt[]): Pt => { let a = 0, x = 0, y = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length], c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; }); return a ? [x / 3 / a, y / 3 / a] : r[0]; };
const span = (r: Pt[], k: 0 | 1): Pt => [Math.min(...r.map((p) => p[k])), Math.max(...r.map((p) => p[k]))];

/** Murs d'un contour, de y0 à y1. */
function walls(s: Site, r: Pt[], y0: number, y1: number, cell: number, col: string, bay = 5) { for (const e of edges(r)) if (e.l > 0.3) s.wall(e.a, e.b, y0, y1, e.l < 1.6 && cell !== SMOOTH ? C.blank : cell, col, Math.max(1, Math.round(e.l / bay)), e.o); }
/** Bandeau de pierre tout autour. */
function belt(s: Site, r: Pt[], y: number, h: number, d: number, col: string) { for (const e of edges(r)) if (e.l > 0.8) new Wall(s, e.a, e.b, e.o).band(-d, e.l + d, y, y + h, d, col); }
/** Créneaux tout autour. */
function merlons(s: Site, r: Pt[], y: number, col: string, step = 2.4, h = 1.1) { for (const e of edges(r)) { const n = Math.round(e.l / step); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; s.bar(e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, y, step * 0.29, h, step * 0.29, col); } } }
function peak(s: Site, r: Pt[], y: number, h: number, col: string) { const c = s.p(...mid(r), y + h); for (const e of edges(r)) s.tri(s.p(...e.a, y), s.p(...e.b, y), c, s.dir(e.o[0] * h, e.o[1] * h, 2.5), col); }
/** Toit d'un volume : deux pans dans sa longueur, croupes, pointe, appentis ou terrasse. */
function roof(s: Site, r: Pt[], y: number, h: number, kind: string, col: string, wall: string) {
  const [u0, u1] = span(r, 0), [v0, v1] = span(r, 1), along = u1 - u0 >= v1 - v0;
  if (kind === 'pyramidal') { peak(s, r, y, h, col); return; }
  if (kind === 'gabled') {
    s.gable(u0, u1, v0, v1, y, h, col, along ? 'u' : 'v');
    for (const k of [0, 1]) if (along) { const u = k ? u1 : u0; s.tri(s.p(u, v0, y), s.p(u, v1, y), s.p(u, (v0 + v1) / 2, y + h), s.dir(k ? 1 : -1, 0), wall); } else { const v = k ? v1 : v0; s.tri(s.p(u0, v, y), s.p(u1, v, y), s.p((u0 + u1) / 2, v, y + h), s.dir(0, k ? 1 : -1), wall); }
    return;
  }
  if (kind === 'hipped') {
    const w = (along ? v1 - v0 : u1 - u0) / 2, P = (a: number, b: number, z: number) => (along ? s.p(a, b, z) : s.p(b, a, z)), D = (a: number, b: number) => (along ? s.dir(a, b, w) : s.dir(b, a, w)), [a0, a1] = along ? [u0, u1] : [v0, v1], [b0, b1] = along ? [v0, v1] : [u0, u1], m = (b0 + b1) / 2;
    for (const [b, k] of [[b0, -1], [b1, 1]]) s.plain.color(col, k > 0 ? 1 : 0.94).quad(P(a0, b, y), P(a1, b, y), P(a1 - w, m, y + h), P(a0 + w, m, y + h), D(0, k * h));
    for (const [a, k] of [[a0, 1], [a1, -1]]) s.tri(P(a, b0, y), P(a, b1, y), P(a + k * w, m, y + h), D(-k * h, 0), col);
    return;
  }
  if (kind === 'skillion') { // bas-côté : la pente monte vers la nef, au milieu du monument
    const up = Math.abs(v0) < Math.abs(v1) ? 0 : 1, lo = up ? v0 : v1, hi = up ? v1 : v0;
    s.plain.color(col).quad(s.p(u0, lo, y), s.p(u1, lo, y), s.p(u1, hi, y + h), s.p(u0, hi, y + h), s.dir(0, (up ? -1 : 1) * h, Math.abs(v1 - v0)));
    for (const [u, k] of [[u0, -1], [u1, 1]]) s.tri(s.p(u, lo, y), s.p(u, hi, y), s.p(u, hi, y + h), s.dir(k, 0), wall);
    return;
  }
  s.poly(r, y, col);
}
/** Un volume : soubassement, fenêtres, corniche, toit. */
function volume(s: Site, r: Pt[], H: number, kind: string, rise: number, k: Skin) {
  const y = H - (kind === 'flat' ? 0 : rise), tower = y > 45, split = tower ? y - 16 : k.low === undefined ? 0 : y * 0.5;
  if (split) walls(s, r, -4, split, k.low ?? C.blank, k.wall, k.bay);
  walls(s, r, split || -4, y, k.top, k.wall, k.bay); belt(s, r, y - 0.5, 0.5, 0.3, k.wall); if (tower) belt(s, r, split, 0.5, 0.3, k.wall);
  roof(s, r, y, kind === 'flat' ? 0 : rise, kind, kind === 'flat' ? '#8d8f8c' : k.roof, k.wall);
}
/** Contreforts le long d'un contour. */
function piers(s: Site, r: Pt[], h: number, step: number, col: string) { for (const e of edges(r)) { const n = Math.floor(e.l / step); if (e.l < step * 1.6) continue; for (let i = 0; i <= n; i++) { const t = (i / n) * e.l, u = e.a[0] + ((e.b[0] - e.a[0]) * t) / e.l + e.o[0] * 0.5, v = e.a[1] + ((e.b[1] - e.a[1]) * t) / e.l + e.o[1] * 0.5; s.bar(u, v, -4, 0.42, h + 4, 0.42, col, 0.93); s.cone(u, v, 0.55, 0.04, h, h + 2.4, 4, col, 0.785); } } }
function clock(s: Site, a: Pt, o: Pt, y: number, R: number) { // cadran doré, posé sur une face
  const N = s.dir(o[0], o[1]), T: Pt = [-o[1], o[0]], P = (t: number, k: number, d: number) => s.p(a[0] + T[0] * Math.cos(t) * R * k + o[0] * d, a[1] + T[1] * Math.cos(t) * R * k + o[1] * d, y + Math.sin(t) * R * k);
  for (let i = 0; i < 20; i++) { const p = (i / 20) * 6.2832, q = ((i + 1) / 20) * 6.2832; s.tri(P(0, 0, 0.12), P(p, 1, 0.12), P(q, 1, 0.12), N, '#23303c'); s.plain.color(GOLD).quad(P(p, 0.9, 0.16), P(q, 0.9, 0.16), P(q, 1.05, 0.16), P(p, 1.05, 0.16), N); }
  for (const [t, l] of [[1.2, 0.8], [2.6, 0.55]]) s.plain.color(GOLD).quad(P(t - 0.05, l, 0.18), P(t + 0.05, l, 0.18), P(t + 3.1, 0.12, 0.18), P(t - 3.1, 0.12, 0.18), N);
}
const all = (s: Site, p: Plan, pick: (H: number, kind: string, r: Pt[]) => Skin) => { for (const [H, kind, rise, r] of p.vol ?? []) volume(s, r, H, kind, rise, pick(H, kind, r)); };

const gothic = (wall: string, slate = SLATE): ((H: number) => Skin) => (H) => ({ wall, roof: slate, top: H > 60 ? C.belfry : C.lancet, low: H > 30 ? C.blank : undefined, bay: 5 });
function belfry(s: Site, p: Plan) {
  const body = p.ring; walls(s, body, -4, 8, C.blank, TOURNAI, 4); walls(s, body, 8, 34, C.blank, TOURNAI, 4); for (const e of edges(body)) { const w = new Wall(s, e.a, e.b, e.o); for (const y of [11, 24]) w.win(e.l / 2, 2.2, y, y + 6, 1.8, SAND, '#2c3238'); } walls(s, body, 34, 52, C.belfry, TOURNAI, 6);
  for (const y of [8, 21, 34, 51.4]) belt(s, body, y, 0.6, 0.35, SAND); piers(s, body, 50, 11, TOURNAI);
  all(s, { ...p, vol: p.vol?.filter((v) => v[0] !== 52) }, (H) => ({ wall: TOURNAI, roof: H > 90 ? '#59615f' : SLATE, top: H > 60 ? C.belfry : C.lancet, bay: 5 }));
  for (const e of edges(body)) clock(s, [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], e.o, 46, 2.1);
  // le dragon doré, girouette de la ville
  s.bar(0, 0, 94, 0.08, 3.4, 0.08, '#3a3a36'); s.strut([-1.7, 0, 96.8], [1.3, 0, 97.3], 0.22, 0.55, GOLD); s.strut([1.2, 0, 97.4], [2, 0, 98.2], 0.16, 0.4, GOLD); s.strut([-1.6, 0, 96.9], [-2.7, 0, 97.8], 0.08, 0.2, GOLD);
  for (const k of [-1, 1]) s.tri(s.p(-0.6, 0, 97.3), s.p(0.8, 0, 97.4), s.p(-0.5, k * 1.4, 98.8), [0, 1, 0], GOLD);
}
function bavo(s: Site, p: Plan) {
  all(s, p, (H) => ({ wall: H < 27 ? SAND : H > 50 ? SAND : '#c9a58c', roof: SLATE, top: H > 60 ? C.belfry : C.lancet, low: H > 55 ? C.blank : undefined, bay: 5.4 }));
  piers(s, p.ring, 15, 6.4, SAND); const t: Pt = [-51, 0.9];
  s.wall([t[0] - 6.4, t[1] - 3.4], [t[0] - 6.4, t[1] + 3.4], 0, 13, C.portal, SAND, 1, [-1, 0]); s.wall([t[0] - 6.4, t[1] - 3.2], [t[0] - 6.4, t[1] + 3.2], 15, 32, C.great, SAND, 1, [-1, 0]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.pin(t[0] + a * 5.4, t[1] + b * 5.4, 76, 12, 1.5, SAND);
}
function nicholas(s: Site, p: Plan) {
  all(s, p, gothic(TOURNAI)); piers(s, p.ring, 14, 5.6, TOURNAI);
  s.wall([-41.7, -3.2], [-41.7, 2.4], 0, 9, C.romanDoor, TOURNAI, 1, [-1, 0]); s.wall([-41.7, -4], [-41.7, 3], 10, 30, C.great, TOURNAI, 1, [-1, 0]);
  for (const k of [-1, 1]) s.wall([-3, k * 15.4], [3, k * 15.4], 9, 30, C.great, TOURNAI, 1, [0, k]);
}
function michael(s: Site, p: Plan) {
  // bas-côtés : la carte ne donne que la nef, le transept et la tour restée inachevée
  walls(s, p.ring, -4, 12.6, C.aisle, SAND, 5.4); s.poly(p.ring, 12.6, SLATE); piers(s, p.ring, 13, 5.6, SAND);
  all(s, p, gothic(SAND)); merlons(s, p.vol?.find((v) => v[0] === 24)?.[3] ?? [], 24, SAND, 2.6, 0.9);
}
function castle(s: Site, p: Plan) {
  const G = '#aaa89c', [keep] = p.vol!.filter((v) => v[0] === 30);
  for (const [H, kind, rise, r] of p.vol!) { const y = H - rise; walls(s, r, -2, y * 0.55, C.blank, G, 6); walls(s, r, y * 0.55, y, C.roman, G, 7); if (kind === 'flat') { s.poly(r, y, '#8b8a80'); merlons(s, r, y, G); } else { merlons(s, r, y, G, 1.8, 0.8); roof(s, inset(r, 0.6), y, rise, kind, TILE, G); } }
  for (const e of edges(keep[3])) if (e.l > 8) { const n = Math.round(e.l / 5); for (let i = 1; i < n; i++) { const t = i / n; s.bar(e.a[0] + (e.b[0] - e.a[0]) * t + e.o[0] * 0.3, e.a[1] + (e.b[1] - e.a[1]) * t + e.o[1] * 0.3, -2, 0.7, 28, 0.7, G, 0.93); } }
  // enceinte : le tracé de la carte suit chaque tourelle en encorbellement
  const w = p.wall ?? []; for (let i = 0; i + 1 < w.length; i++) { const a = w[i], b = w[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), o: Pt = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = m[0] * o[0] + m[1] * o[1] > 0 ? 1 : -1; s.wall(a, b, -5, 10, C.blank, G, Math.max(1, Math.round(l / 5)), [o[0] * k, o[1] * k]); s.wall(a, b, -5, 10, C.blank, G, 1, [-o[0] * k, -o[1] * k]); if (l > 1.4) for (let q = 0.7; q < l; q += 2) s.bar(a[0] + ((b[0] - a[0]) * q) / l, a[1] + ((b[1] - a[1]) * q) / l, 10, 0.55, 1, 0.4, G); }
}
/** Halle municipale : deux grands toits de bois et de verre côte à côte, posés sur quatre pieds de béton. */
function market(s: Site) {
  for (const [v0, v1] of [[-8.4, 0], [0, 8.4]]) {
    s.gable(-19.9, 19.9, v0, v1, 10, 10, '#8a7360'); const m = (v0 + v1) / 2;
    for (const k of [-1, 1]) { s.tri(s.p(k * 19.9, v0, 10), s.p(k * 19.9, v1, 10), s.p(k * 19.9, m, 20), s.dir(k, 0), '#6b5444'); for (let i = 1; i < 6; i++) { const f = i / 6; s.bar(k * 19.95, v0 + (v1 - v0) * f, 10, 0.04, 10 * (1 - Math.abs(2 * f - 1)), 0.05, '#c9d6d8'); } }
    s.wall([-19.9, v0], [19.9, v0], 5, 10, SMOOTH, '#6b5444', 1, [0, -1]); s.wall([-19.9, v1], [19.9, v1], 5, 10, SMOOTH, '#6b5444', 1, [0, 1]);
    for (let i = 0; i < 26; i++) { const u = -19 + i * 1.52; s.bar(u, m, 19.6, 0.05, 0.5, 0.05, '#c9d6d8'); }
  }
  s.poly([[-19.9, -8.4], [19.9, -8.4], [19.9, 8.4], [-19.9, 8.4]], 5, '#7d6552'); for (const a of [-14, 14]) for (const b of [-5.4, 5.4]) s.bar(a, b, -2, 2.6, 7, 1.3, '#b8b6b0');
}
function post(s: Site, p: Plan) {
  walls(s, p.ring, -3, 7, C.aisle, SAND, 5); s.poly(p.ring, 7, '#8d8f8c'); all(s, p, (H) => ({ wall: SAND, roof: SLATE, top: H > 30 ? C.belfry : C.oneWin, low: C.arcade, bay: 4 }));
  const t = p.vol!.find((v) => v[0] === 36)!, y = 21; for (const e of edges(t[3])) clock(s, [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], e.o, y - 1.5, 1.5); for (const q of t[3]) s.pin(...q, 23, 7, 0.8, SAND);
}
/** Halle aux viandes : longue salle au toit raide percé de lucarnes à redents. */
function meat(s: Site, p: Plan) {
  const [u0, u1] = span(p.ring, 0), [v0, v1] = span(p.ring, 1); walls(s, p.ring, -3, 5.6, C.roman, '#bcb8ab', 5); roof(s, p.ring, 5.6, 10.4, 'gabled', '#5f463e', '#bcb8ab');
  for (const k of [-1, 1]) for (let u = u0 + 7; u < u1 - 5; u += 9) { const v = k > 0 ? v1 : v0; steps(s, [u - 2, v], [u + 2, v], [0, k], 5, 7.6, 3, '#bcb8ab', 3); s.gable(u - 1.9, u + 1.9, k > 0 ? 1.5 : v0, k > 0 ? v1 : -1.5, 7.6, 2.4, '#5f463e', 'v'); }
}
/** Pignon à redents, de y (naissance) à y + h, sur la face a-b. */
function steps(s: Site, a: Pt, b: Pt, o: Pt, y0: number, y: number, h: number, col: string, n = 5) {
  const w = new Wall(s, a, b, o); w.pane(0, w.L, y0, y, 0, col); for (let i = 0; i < n; i++) { const m = (w.L / 2) * (i / n), top = y + (h * (i + 1)) / n; w.pane(m, w.L - m, y + (h * i) / n, top, 0, col); w.band(m - 0.08, m + w.L / 2 / n + 0.08, top - 0.05, top + 0.18, 0.16, SAND); w.band(w.L - m - w.L / 2 / n - 0.08, w.L - m + 0.08, top - 0.05, top + 0.18, 0.16, SAND); }
}
/** Maison des quais : la façade sur l'eau porte le pignon, le toit part en arrière. */
const QUAY: Record<string, { h: number; col: string; quay: -1 | 1; form?: 'redents' | 'cloche' | 'droit' }> = {
  g0: { h: 13, col: SAND, quay: -1, form: 'droit' }, g1: { h: 11, col: LEDE, quay: -1 }, g2: { h: 13, col: LEDE, quay: -1 }, g3: { h: 5, col: SAND, quay: -1 }, g4: { h: 10, col: '#8f8b80', quay: -1 }, g5: { h: 12, col: BRICK, quay: -1 }, g6: { h: 12.5, col: SAND, quay: -1 },
  g7: { h: 13, col: LEDE, quay: -1, form: 'cloche' }, g8: { h: 12, col: BRICK, quay: -1 }, g9: { h: 12, col: SAND, quay: -1 }, g10: { h: 9, col: WHITE, quay: -1 }, g11: { h: 14, col: '#cfd0c8', quay: 1, form: 'droit' }, g12: { h: 13, col: WHITE, quay: 1, form: 'droit' }, g13: { h: 13, col: '#d9b98f', quay: 1, form: 'droit' },
  g14: { h: 11, col: BRICK, quay: 1, form: 'cloche' }, g15: { h: 11, col: '#e3d3a4', quay: 1, form: 'cloche' }, g16: { h: 11, col: BRICK, quay: 1 }, g17: { h: 10.5, col: WHITE, quay: 1, form: 'cloche' }, g18: { h: 11, col: BRICK, quay: 1 }, g19: { h: 9.5, col: '#d8c39a', quay: 1 }, g20: { h: 9, col: '#9a7461', quay: -1 },
};
function house(s: Site, p: Plan, q: (typeof QUAY)[string]) {
  // façade : le plus long côté tourné vers la Lys (ouest pour le Graslei, est pour le Korenlei)
  const E = edges(p.ring), f = E.reduce((a, e) => (e.o[0] * q.quay * e.l > a.o[0] * q.quay * a.l ? e : a)), n = Math.max(2, Math.round(f.l / 2.7)), m = f.l / n, w = new Wall(s, f.a, f.b, f.o), fl = Math.max(2, Math.round(q.h / 3.4)), fh = q.h / fl;
  walls(s, p.ring, -3, q.h, C.blank, q.col, 5);
  w.pane(0, f.l, 0, q.h, 0.04, q.col);
  for (let j = 0; j < fl; j++) { for (let i = 0; i < n; i++) w.win((i + 0.5) * m, Math.min(1.5, m * 0.55), j * fh + (j ? 0.8 : 0.3), (j + 1) * fh - 0.8, j === fl - 1 || q.form !== 'droit' ? 0.35 : 0, SAND, '#3f4c55', '#e9e6dc'); w.band(0, f.l, (j + 1) * fh - 0.18, (j + 1) * fh, 0.14, SAND); }
  // toit : faîte perpendiculaire à la façade
  const depth = Math.max(...p.ring.map((r) => -((r[0] - f.a[0]) * f.o[0] + (r[1] - f.a[1]) * f.o[1]))), h = q.form === 'droit' ? Math.min(5, f.l * 0.3) : Math.min(9, f.l * 0.72), X = (t: number, d: number, y: number) => s.p(f.a[0] + w.t[0] * t - f.o[0] * d, f.a[1] + w.t[1] * t - f.o[1] * d, y);
  if (q.form === 'droit') { s.poly(p.ring, q.h, '#7c8084'); const D = Math.min(depth, 11); s.plain.color(SLATE).quad(X(0, 0, q.h), X(f.l, 0, q.h), X(f.l, D / 2, q.h + h), X(0, D / 2, q.h + h), s.dir(f.o[0] * h, f.o[1] * h, D / 2)); s.plain.color(SLATE, 0.94).quad(X(0, D, q.h), X(f.l, D, q.h), X(f.l, D / 2, q.h + h), X(0, D / 2, q.h + h), s.dir(-f.o[0] * h, -f.o[1] * h, D / 2)); for (const t of [0, f.l]) s.tri(X(t, 0, q.h), X(t, D, q.h), X(t, D / 2, q.h + h), s.dir(w.t[0] * (t ? 1 : -1), w.t[1] * (t ? 1 : -1)), q.col); w.band(0, f.l, q.h - 0.3, q.h + 0.25, 0.45, SAND); return; }
  for (const k of [0, 1]) { const t = k * f.l, o = s.dir(w.t[0] * (k ? 1 : -1) * h, w.t[1] * (k ? 1 : -1) * h, f.l / 2); s.plain.color(TILE, k ? 1 : 0.94).quad(X(t, 0.2, q.h), X(t, depth, q.h), X(f.l / 2, depth, q.h + h - 0.4), X(f.l / 2, 0.2, q.h + h - 0.4), o); }
  s.tri(X(0, depth, q.h), X(f.l, depth, q.h), X(f.l / 2, depth, q.h + h - 0.4), s.dir(-f.o[0], -f.o[1]), q.col);
  if (q.form === 'cloche') { const S: Pt[] = [[0, 0], [0.1, 0.1], [0.16, 0.42], [0.26, 0.7], [0.34, 0.86], [0.5, 1]]; for (let i = 0; i + 1 < S.length; i++) { const [a, b] = S[i], [c, d] = S[i + 1]; s.plain.color(q.col).quad(w.p(a * f.l, q.h + b * h, 0.05), w.p((1 - a) * f.l, q.h + b * h, 0.05), w.p((1 - c) * f.l, q.h + d * h, 0.05), w.p(c * f.l, q.h + d * h, 0.05), w.N); } w.band(0.3 * f.l, 0.7 * f.l, q.h + h * 0.84, q.h + h * 0.9, 0.2, SAND); }
  else steps(s, f.a, f.b, f.o, q.h - 0.1, q.h, h, q.col, Math.max(4, Math.round(h / 1.1)));
  for (let j = 0; j < 2; j++) for (const k of j ? [0] : [-1, 0, 1]) { const y = q.h + 0.7 + j * h * 0.36; if (Math.abs(k) * 1.7 + 0.8 < (f.l / 2) * (1 - (y + 1.5 - q.h) / h)) w.win(f.l / 2 + k * 1.7, 0.95, y, y + 1.3, 0.35, SAND, '#3f4c55'); }
}
/** Hôtel de ville : au nord la dentelle gothique, à l'est les colonnes de la Renaissance. */
function townHall(s: Site, p: Plan) {
  walls(s, p.ring, -3, 8, C.lancet, LEDE, 4.2); walls(s, p.ring, 8, 16, C.lancet, LEDE, 4.2); belt(s, p.ring, 7.8, 0.5, 0.35, SAND); belt(s, p.ring, 15.6, 0.6, 0.4, SAND); s.poly(p.ring, 16, SLATE); piers(s, p.ring, 15.5, 4.2, SAND);
  const q = inset(p.ring, 2.6); q.forEach((b, i) => { const j = (i + 1) % q.length, a = p.ring[i], c = p.ring[j], o = edges(p.ring)[i].o; s.plain.color(SLATE, 0.92 + 0.08 * (i % 2)).quad(s.p(...a, 16.1), s.p(...c, 16.1), s.p(...q[j], 20.5), s.p(...b, 20.5), s.dir(o[0], o[1], 1)); }); s.poly(q, 20.5, '#5a6067'); s.cone(26, -20, 2.4, 2.4, 0, 21, 8, SAND, 0.39, C.lancet); s.cone(26, -20, 2.7, 0.05, 21, 30, 8, SLATE, 0.39);
}
/** Sint-Pieterskerk : façade baroque sur la place, coupole sur la croisée. */
function peter(s: Site, p: Plan) {
  walls(s, p.ring, -3, 13, C.roman, SAND, 6); s.poly(p.ring, 13, SLATE); belt(s, p.ring, 12.4, 0.7, 0.5, LEDE);
  s.block(-42, 44, -6.8, 6.8, 12, 21, SAND, C.roman, 8); s.gable(-42, 44, -7.2, 7.2, 21, 5, SLATE); s.block(-27, -9, -15.6, 15.6, 12, 21, SAND, C.roman, 3);
  s.block(-45.4, -42, -17, 16, -3, 16, SAND, C.blank, 4); s.block(-45.4, -42, -8.4, 8.2, 16, 29, SAND, C.blank, 2); for (const y of [15.2, 28.2]) s.bar(-44, 0, y, 2.2, 0.9, y > 20 ? 9 : 17.6, LEDE);
  for (const v of [-14, -8.6, -3.4, 3.4, 8.6, 13.4]) { s.cone(-45.8, v, 0.8, 0.7, 0, 15, 10, LEDE); if (Math.abs(v) < 9) s.cone(-45.8, v * 0.88, 0.65, 0.6, 16.4, 28, 10, LEDE); } s.tri(s.p(-45.6, -9, 29), s.p(-45.6, 9, 29), s.p(-45.6, 0, 35), s.dir(-1, 0), SAND); s.gable(-45.6, -42, -9, 9, 29, 6, SLATE);
  s.wall([-45.5, -2.4], [-45.5, 2.4], 0, 9, C.romanDoor, SAND, 1, [-1, 0]); s.wall([-45.5, -2.4], [-45.5, 2.4], 17, 27, C.romanDoor, SAND, 1, [-1, 0]);
  const u = -18; s.cone(u, 0, 8.6, 8.6, 18, 36, 16, SAND, 0, C.roman); s.cone(u, 0, 9.2, 9.2, 35.4, 36.3, 16, LEDE); let r = 8.8, y = 36.3; for (let i = 1; i <= 6; i++) { const a = (i / 6) * 1.4, R = 8.8 * Math.cos(a), Y = 36.3 + 10 * Math.sin(a); s.cone(u, 0, r, R, y, Y, 16, SLATE); r = R; y = Y; } s.cone(u, 0, 1.5, 1.5, y, y + 5, 8, SAND); s.cone(u, 0, 1.9, 0.05, y + 5, y + 10, 8, SLATE);
}
/** Sint-Jacobskerk : deux clochers romans à l'ouest, tour octogonale sur la croisée. */
function james(s: Site, p: Plan) {
  walls(s, p.ring, -3, 9, C.aisle, TOURNAI, 5.6); s.poly(p.ring, 9, SLATE); piers(s, p.ring, 9.5, 5.8, TOURNAI);
  s.block(-31, 27, -6, 6, 8, 17, TOURNAI, C.lancet, 9); s.gable(-31, 27, -6.4, 6.4, 17, 7, SLATE); s.block(4, 16, -17, 14, 8, 17, TOURNAI, C.lancet, 2); s.gable(3.6, 16.4, -17.4, 14.4, 17, 7, SLATE, 'v'); for (const [v, k] of [[-17, -1], [14, 1]]) s.tri(s.p(4, v, 17), s.p(16, v, 17), s.p(10, v, 24), s.dir(0, k), TOURNAI);
  for (const [v, c] of [[-13, '#b9b7ad'], [11.6, SLATE]] as [number, string][]) { s.block(-38, -31.6, v - 3.2, v + 3.2, -3, 14, TOURNAI, C.blank, 1); s.block(-38, -31.6, v - 3.2, v + 3.2, 14, 27, TOURNAI, C.roman, 1); s.cone(-34.8, v, 4.5, 0.05, 27, 45, 4, c, 0.785); }
  s.cone(10, -1.4, 4.6, 4.6, 16, 34, 8, TOURNAI, 0.39, C.belfry); s.cone(10, -1.4, 5, 0.05, 34, 52, 8, SLATE, 0.39); s.wall([-38.2, -3], [-38.2, 3], 0, 9, C.portal, TOURNAI, 1, [-1, 0]);
}
function anne(s: Site, p: Plan) { // Sint-Annakerk : brique et pierre, néo-romane
  walls(s, p.ring, -3, 11, C.roman, '#c8b79a', 5.6); s.poly(p.ring, 11, SLATE); s.block(-34, 32, -7, 7, 10, 22, '#c8b79a', C.roman, 9); s.gable(-34, 32, -7.4, 7.4, 22, 6, SLATE); s.block(-9, 14, -14, 14, 10, 20, '#c8b79a', C.roman, 3);
  for (const v of [-11, 11]) { s.block(-37, -30, v - 3.4, v + 3.4, -3, 24, '#c8b79a', C.roman, 1); s.cone(-33.5, v, 4.8, 0.05, 24, 33, 4, SLATE, 0.785); } s.wall([-37.2, -3], [-37.2, 3], 0, 9, C.romanDoor, '#c8b79a', 1, [-1, 0]);
}
/** Stade de La Gantoise : couronne vitrée bleue et blanche, gradins et pelouse. */
function arena(s: Site, p: Plan, g: Land) {
  const H = 18, a = p.ring.flatMap((q, i): Pt[] => { const r = p.ring[(i + 1) % p.ring.length], n = Math.max(1, Math.round(Math.hypot(r[0] - q[0], r[1] - q[1]) / 6)); return Array.from({ length: n }, (_, k): Pt => [q[0] + ((r[0] - q[0]) * k) / n, q[1] + ((r[1] - q[1]) * k) / n]); }), b = inset(a, 9), c = inset(a, 26), d = inset(a, 38), E = edges(a);
  // le marathon traverse le stade : un passage s'ouvre dans la façade et les gradins là où passe la course
  const free = (i: number) => { const j = (i + 1) % a.length; for (let f = 0; f <= 1; f += 0.1) { const q = s.p((a[i][0] + a[j][0]) / 2 * (1 - f) + (d[i][0] + d[j][0]) / 2 * f, (a[i][1] + a[j][1]) / 2 * (1 - f) + (d[i][1] + d[j][1]) / 2 * f, 0); if (g.route(q[0], q[2]) < 7) return true; } return false; }, open = a.map((_, i) => free(i));
  for (const [k, e] of E.entries()) { if (open[k]) { new Wall(s, e.a, e.b, e.o).pane(0, e.l, 7, H, 0, '#1f5fae'); continue; } const w = new Wall(s, e.a, e.b, e.o), n = Math.max(1, Math.round(e.l / 3.4)); w.pane(0, e.l, 0, 4.6, 0, '#3d4a58'); for (let i = 0; i < n; i++) w.pane((i / n) * e.l + 0.1, ((i + 1) / n) * e.l - 0.1, 4.9, H - 1, 0.1, i % 3 ? '#e6ebf0' : '#1f5fae'); w.pane(0, e.l, 4.6, H, 0, '#c9d2da'); }
  a.forEach((q, i) => { const j = (i + 1) % a.length, o = E[i].o; s.plain.color('#dfe4e8').quad(s.p(...q, H), s.p(...a[j], H), s.p(...c[j], H + 2.4), s.p(...c[i], H + 2.4), [0, 1, 0]); if (!open[i]) s.plain.color('#2b66b4', 0.92 + 0.08 * (i % 2)).quad(s.p(...b[i], 14), s.p(...b[j], 14), s.p(...d[j], 1), s.p(...d[i], 1), s.dir(-o[0], -o[1], 1.6)); });
  const [u0, u1] = [-52.5, 52.5], [v0, v1] = [-34, 34]; s.poly([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], 0.1, '#5d8a45'); for (let i = 0; i < 10; i += 2) s.poly([[u0 + i * 10.5, v0], [u0 + (i + 1) * 10.5, v0], [u0 + (i + 1) * 10.5, v1], [u0 + i * 10.5, v1]], 0.13, '#4d7a38');
  for (const [x0, x1, y0, y1] of [[u0, u1, v0, v0 + 0.2], [u0, u1, v1 - 0.2, v1], [u0, u0 + 0.2, v0, v1], [u1 - 0.2, u1, v0, v1], [-0.1, 0.1, v0, v1]]) s.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 0.16, '#f4f6f2');
}
function sportHall(s: Site, p: Plan) { const H = 10; for (const e of edges(p.ring)) { const w = new Wall(s, e.a, e.b, e.o); w.pane(0, e.l, -2, 3.4, 0, '#59636b'); w.pane(0, e.l, 3.4, H, 0, '#cfd4d6'); if (e.l > 20) for (let t = 2; t + 3 < e.l; t += 4) w.pane(t, t + 3, 0.6, 3, 0.06, '#7d97a6'); w.pane(0, e.l, H - 0.8, H, 0.08, '#e0a526'); } s.poly(p.ring, H, '#b3b7b8'); }
function library(s: Site, p: Plan) { for (let i = 0; i < 6; i++) { const r = i > 3 ? inset(p.ring, 4) : p.ring, y = i * 4.4; walls(s, r, y - (i ? 0 : 3), y + 3.7, GLASS, '#8d9aa0', 6); belt(s, r, y + 3.5, 0.9, 0.7, '#4c4f52'); } s.poly(inset(p.ring, 4), 26.4, '#5b5e60'); s.poly(p.ring, 17.7, '#5b5e60'); }
function rabot(s: Site) { for (const u of [-8, 7.4]) { walls(s, Array.from({ length: 12 }, (_, i): Pt => [u + Math.cos(i / 1.91) * 4.4, Math.sin(i / 1.91) * 4.4]), -4, 13, C.roman, LEDE, 4); s.cone(u, 0, 5, 0.05, 13, 26, 12, SLATE); } s.block(-4.6, 4, -2.6, 3.4, -4, 11, LEDE, C.arcade, 2); s.gable(-4.6, 4, -2.8, 3.6, 11, 6, SLATE); for (const [v, k] of [[-2.8, -1], [3.6, 1]]) steps(s, [-4.4, v], [3.8, v], [0, k], 10.8, 11, 7, LEDE, 5); }

const MAKE: Record<string, (s: Site, p: Plan, g: Land) => void> = {
  beffroi: belfry, bavon: bavo, nicolas: nicholas, michel: michael, gravensteen: castle, stadshal: market, poste: post, boucherie: meat, stadhuis: townHall, pierre: peter, jacques: james, anne, arena, topsporthal: sportHall, krook: library, rabot,
  draps: (s, p) => { walls(s, p.ring, -3, 6, C.arcade, SAND, 4.6); walls(s, p.ring, 6, 11, C.lancet, SAND, 4.6); belt(s, p.ring, 5.7, 0.5, 0.3, LEDE); piers(s, p.ring, 11, 4.6, SAND); s.poly(p.ring, 11, SLATE); roof(s, inset(p.ring, 0.4), 11, 7, 'hipped', '#59524a', SAND); },
};
/** Construit un lieu de Gand, ou rien si ce n'en est pas un. */
export function gand(id: string, x: number, z: number, g: Land): Site | undefined {
  const k = id.startsWith('gand-') ? id.slice(5) : '', p = PLANS[k]; if (!p) return undefined;
  const [ux, uz] = p.axis, s = new Site(x, z, g.y(x, z), ux, uz);
  if (QUAY[k]) house(s, p, QUAY[k]); else MAKE[k]?.(s, p, g);
  return s;
}
/** Monuments éclairés la nuit : le centre ancien. */
export const isLit = (id: string) => id.startsWith('gand-') && !/arena|topsporthal|krook|anne|rabot/.test(id);

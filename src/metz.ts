// Monuments de Metz modélisés à la main : gare, porte des Allemands, porte Serpenoise, Saint-Pierre-aux-Nonnains,
// chapelle des Templiers. Emprises : BD TOPO de l'IGN ; hauteurs : LiDAR HD de l'IGN.
import type { V3 } from './buf';
import { C, SMOOTH, type Pt, type Site } from './landmarks';

const JAUMONT = '#d9c69c', AGED = '#c4b086', SLATE = '#565b62', TILE = '#b56d4c';

/** Créneaux le long d'un mur de a à b. */
function merlons(s: Site, a: Pt, b: Pt, y: number, col: string, t = 0.35) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(L / 1.9)), alongU = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
  for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; s.bar(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, y, alongU ? (L / n) * 0.3 : t, 1.1, alongU ? t : (L / n) * 0.3, col); }
}
/** Tour ronde à mâchicoulis et créneaux. */
function keep(s: Site, u: number, v: number, r: number, y0: number, y1: number, col: string) {
  s.cone(u, v, r * 1.05, r, y0, y0 + 3, 20, col, 0, C.blank); s.cone(u, v, r, r, y0 + 3, y1 - 2.4, 20, col, 0, C.blank);
  for (let i = 0; i < 20; i++) { const a = ((i + 0.5) / 20) * 6.2832; s.bar(u + Math.cos(a) * (r + 0.3), v + Math.sin(a) * (r + 0.3), y1 - 3.2, 0.2, 0.9, 0.2, AGED, 0.8); }
  s.cone(u, v, r + 0.65, r + 0.65, y1 - 2.4, y1 - 1, 20, col, 0, C.blank); s.cone(u, v, r + 0.65, 0.1, y1 - 1.05, y1 - 1, 20, '#a89c84');
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832; s.cone(u + Math.cos(a) * (r + 0.3), v + Math.sin(a) * (r + 0.3), 0.72, 0.72, y1 - 1, y1 + 0.3, 4, col, a + 0.785); }
  // archères
  for (let i = 0; i < 6; i++) for (const y of [y0 + (y1 - y0) * 0.35, y0 + (y1 - y0) * 0.65]) { const a = (i / 6) * 6.2832 + y; s.bar(u + Math.cos(a) * (r + 0.01), v + Math.sin(a) * (r + 0.01), y, 0.11, 1.3, 0.11, '#2c2822'); }
}
/** Arc plein cintre percé dans un mur : tympan au-dessus de l'ouverture et voûte. Le mur va de u0 à u1 en v0, la voûte jusqu'en v1. */
export function archway(s: Site, u0: number, u1: number, v0: number, v1: number, spring: number, top: number, col: string, y0 = 0) {
  const c = (u0 + u1) / 2, r = (u1 - u0) / 2, n = 14, at = (i: number): Pt => [c - Math.cos((i / n) * Math.PI) * r, spring + Math.sin((i / n) * Math.PI) * r];
  for (let i = 0; i < n; i++) {
    const [a, ya] = at(i), [b, yb] = at(i + 1);
    for (const [v, k] of [[v0, -1], [v1, 1]]) { s.plain.color(col).quad(s.p(a, v, ya), s.p(b, v, yb), s.p(b, v, top), s.p(a, v, top), s.dir(0, k)); s.plain.color(col, 0.86).quad(s.p(c + (a - c) * 1.12, v + k * 0.08, spring + (ya - spring) * 1.12), s.p(c + (b - c) * 1.12, v + k * 0.08, spring + (yb - spring) * 1.12), s.p(b, v + k * 0.08, yb), s.p(a, v + k * 0.08, ya), s.dir(0, k)); }
    s.plain.color(col, 0.7).quad(s.p(a, v0, ya), s.p(b, v0, yb), s.p(b, v1, yb), s.p(a, v1, ya), s.dir(c - (a + b) / 2, 0, spring - (ya + yb) / 2));
  }
  s.wall([u0, v0], [u0, v1], y0, spring, C.blank, col, 2, [1, 0]); s.wall([u1, v0], [u1, v1], y0, spring, C.blank, col, 2, [-1, 0]);
}
/** Grande baie en plein cintre : encadrement clair, verrière sombre à meneaux. (nu, nv) : vers l'extérieur ; along : direction du mur. */
function bay(s: Site, u: number, v: number, along: 'u' | 'v', k: number, w: number, y0: number, spring: number, col: string) {
  const r = w / 2, n = 12, P = (t: number, y: number, d: number) => (along === 'u' ? s.p(u + t, v + k * d, y) : s.p(u + k * d, v + t, y)), N = along === 'u' ? s.dir(0, k) : s.dir(k, 0);
  s.plain.color('#33424c').quad(P(-r, y0, 0.05), P(r, y0, 0.05), P(r, spring, 0.05), P(-r, spring, 0.05), N);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI, A = [-Math.cos(a), Math.sin(a)], B = [-Math.cos(b), Math.sin(b)], q = 1 + 0.45 / r;
    s.plain.color('#33424c').tri(P(0, spring, 0.05), P(A[0] * r, spring + A[1] * r, 0.05), P(B[0] * r, spring + B[1] * r, 0.05), N);
    s.plain.color(col, 1.08).quad(P(A[0] * r, spring + A[1] * r, 0.22), P(B[0] * r, spring + B[1] * r, 0.22), P(B[0] * r * q, spring + B[1] * r * q, 0.22), P(A[0] * r * q, spring + A[1] * r * q, 0.22), N);
  }
  for (const e of [-1, 1]) s.plain.color(col, 1.08).quad(P(e * r, y0, 0.22), P(e * (r + 0.45), y0, 0.22), P(e * (r + 0.45), spring, 0.22), P(e * r, spring, 0.22), N);
  const m = Math.max(1, Math.round(w / 1.6)); s.plain.color(col, 0.9);
  for (let i = 1; i < m; i++) { const t = -r + (w * i) / m, h = spring + Math.sqrt(Math.max(0, r * r - t * t)); s.plain.quad(P(t - 0.09, y0, 0.14), P(t + 0.09, y0, 0.14), P(t + 0.09, h, 0.14), P(t - 0.09, h, 0.14), N); }
  for (let y = y0 + 2.4; y < spring + 0.2; y += 2.4) s.plain.quad(P(-r, y, 0.13), P(r, y, 0.13), P(r, y + 0.14, 0.13), P(-r, y + 0.14, 0.13), N);
}
/** Volume à toit en croupe. */
function hip(s: Site, u0: number, u1: number, v0: number, v1: number, y: number, rise: number, col: string) {
  const w = Math.min(u1 - u0, v1 - v0) / 2, along = u1 - u0 > v1 - v0, o = 0.5; u0 -= o; u1 += o; v0 -= o; v1 += o;
  const a = along ? s.p(u0 + w, (v0 + v1) / 2, y + rise) : s.p((u0 + u1) / 2, v0 + w, y + rise), b = along ? s.p(u1 - w, (v0 + v1) / 2, y + rise) : s.p((u0 + u1) / 2, v1 - w, y + rise);
  const A = s.p(u0, v0, y), B = s.p(u1, v0, y), D = s.p(u1, v1, y), E = s.p(u0, v1, y); s.plain.color(col);
  if (along) { s.plain.quad(A, B, b, a, s.dir(0, -rise, w)); s.plain.color(col, 0.94).quad(E, D, b, a, s.dir(0, rise, w)); s.tri(A, E, a, s.dir(-rise, 0, w), col); s.tri(B, D, b, s.dir(rise, 0, w), col); }
  else { s.plain.quad(A, E, b, a, s.dir(-rise, 0, w)); s.plain.color(col, 0.94).quad(B, D, b, a, s.dir(rise, 0, w)); s.tri(A, B, a, s.dir(0, -rise, w), col); s.tri(E, D, b, s.dir(0, rise, w), col); }
}

/** Gare de Metz : longue façade néo-romane en grès clair ; u vers le nord-est, v vers les voies. */
export function gare(s: Site) {
  const G = '#cfc6b4', G2 = '#b9b0a0', R = SLATE;
  const body = (u0: number, u1: number, v0: number, v1: number, h: number, n: number) => { s.block(u0, u1, v0, v1, -3, 1.4, G2, C.blank, n); s.block(u0 + 0.2, u1 - 0.2, v0 + 0.2, v1 - 0.2, 1.4, h, G, C.blank, n); s.block(u0 - 0.15, u1 + 0.15, v0 - 0.15, v1 + 0.15, h - 0.7, h, G2, C.blank, n); };
  // grand hall des départs : pignon monumental à trois hautes baies
  body(-0.5, 16, -29, -3, 15, 4);
  for (const [v, k] of [[-29, -1], [-3, 1]]) s.tri(s.p(-0.5, v, 15), s.p(16, v, 15), s.p(7.7, v, 24.2), s.dir(0, k), G);
  s.gable(-1, 16.5, -28.8, -3.2, 14.8, 8.9, R, 'v');
  for (const q of [-5, 0, 5]) bay(s, 7.7 + q, -28.8, 'u', -1, 3.6, 5.2, q ? 11 : 12.2, G);
  for (const q of [-1.6, 0, 1.6]) bay(s, 7.7 + q, -28.95, 'u', -1, 1, 17, q ? 18 : 19, G);
  for (const q of [-5, 0, 5]) { s.bar(7.7 + q, -28.95, 0, 1.3, 3.2, 0.12, '#3a3029'); }
  s.bar(7.7, -30.6, 3.7, 8, 0.35, 1.7, '#5d655f'); // marquise
  for (const e of [-0.2, 15.6]) s.block(e - 0.9, e + 0.9, -30, -28.4, -3, 17.5, G2);
  // salle voisine, toit bas
  body(16, 36, -27, -3, 13.2, 4); hip(s, 16, 36, -27, -3, 13.2, 4.6, R);
  for (const q of [19.5, 24, 28.5, 33]) bay(s, q, -26.8, 'u', -1, 2.9, 4, 9.4, G);
  // tour de l'horloge
  s.block(-7.6, -0.6, -32, -25, -3, 27, G, C.blank, 2); s.block(-8, -0.2, -32.4, -24.6, 26.6, 27.6, G2); s.block(-7.2, -1, -31.6, -25.4, 27.6, 33, G, C.belfry);
  s.block(-7.9, -0.3, -32.3, -24.7, 32.8, 33.5, G2); s.cone(-4.1, -28.5, 5.3, 0.1, 33.5, 40.5, 4, '#6f8f84', 0.785);
  for (const [a, b] of [[-7.6, -32], [-0.6, -32], [-7.6, -25], [-0.6, -25]]) s.pin(a, b, 33.4, 3.4, 0.7, G2);
  for (const y of [6, 12, 18]) for (const q of [-5.4, -2.8]) bay(s, q, -32, 'u', -1, 0.9, y, y + 2.2, G);
  const face = (u: number, v: number, du: number, dv: number) => { for (const [r, col, d] of [[2, '#4a443b', 0.1], [1.8, '#f3efe2', 0.16]] as [number, string, number][]) for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, b = ((i + 1) / 24) * 6.2832, P = (t: number, l: number) => s.p(u + du * Math.cos(t) * l + dv * d, v + dv * Math.cos(t) * l + -du * d * 1, 23.6 + Math.sin(t) * l); s.tri(P(0, 0), P(a, r), P(b, r), s.dir(dv, -du), col); } s.bar(u + dv * 0.22 + du * 0.25, v - du * 0.22 + dv * 0.25, 23.5, du ? 0.4 : 0.05, 0.16, du ? 0.05 : 0.4, '#1f1c18'); s.bar(u + dv * 0.22, v - du * 0.22, 23.5, 0.07, 1.4, 0.07, '#1f1c18'); };
  face(-4.1, -32, 1, 0); face(-0.6, -28.5, 0, 1); face(-7.6, -28.5, 0, -1);
  // galerie basse entre les deux halls, puis hall des arrivées et ses deux ailes
  body(-21, -0.5, -24, -16, 6.4, 5); for (let q = -18.6; q < -8; q += 3.6) bay(s, q, -23.8, 'u', -1, 2.4, 0.4, 3.4, G); hip(s, -21, -0.5, -24, -16, 6.4, 2.4, R);
  body(-67, -20, -23, -11, 12.4, 9); hip(s, -67, -20, -23, -11, 12.4, 5, R);
  for (let q = -64; q < -21; q += 4.4) { bay(s, q, -22.8, 'u', -1, 2.3, 5.4, 8.8, G); s.bar(q, -22.85, 0.4, 1.1, 2.7, 0.08, '#4c4a46'); }
  body(-67, -56, -12, 2, 12, 3); hip(s, -67, -56, -12, 2, 12, 4.6, R); body(-32, -20, -12, 3, 11.5, 3); hip(s, -32, -20, -12, 3, 11.5, 4, R);
  // pignon du hall des arrivées
  s.wall([-63, -23.6], [-53, -23.6], -1, 14, C.blank, G, 2, [0, -1]); s.wall([-63, -23.6], [-63, -22], -1, 14, C.blank, G, 1, [-1, 0]); s.wall([-53, -23.6], [-53, -22], -1, 14, C.blank, G, 1, [1, 0]); s.tri(s.p(-63, -23.6, 14), s.p(-53, -23.6, 14), s.p(-58, -23.6, 20), s.dir(0, -1), G); s.gable(-63.4, -52.6, -23.8, -17, 14, 6, R, 'v'); bay(s, -58, -23.6, 'u', -1, 6, 4.6, 10.4, G);
  // pavillon impérial, au sud
  body(-78, -67, -20, -4, 6, 3); hip(s, -78, -67, -20, -4, 6, 2, R);
  body(-96, -78, -24, 8, 10.5, 4); hip(s, -96, -78, -24, 8, 10.5, 5, R);
  for (const q of [-92, -87, -82]) bay(s, q, -23.8, 'u', -1, 2.4, 3.6, 7, G);
  for (let q = -19; q < 6; q += 4.8) bay(s, -95.8, q, 'v', -1, 2.2, 3.6, 7, G);
  s.block(-98, -93.4, -26, -21.4, -3, 13.5, G, C.blank); s.cone(-95.7, -23.7, 3.6, 0.1, 13.5, 20, 4, R, 0.785);
  // longue aile nord et halle le long des quais
  body(36, 118, -18, -4, 12, 16); hip(s, 36, 118, -18, -4, 12, 4.8, R);
  for (let q = 39.5; q < 117; q += 4.5) { bay(s, q, -17.8, 'u', -1, 1.9, 6.6, 8.8, G); s.bar(q, -17.85, 1.6, 0.9, 2.6, 0.08, '#3c474e'); }
  s.block(66, 76, -22, -17, -3, 14, G, C.blank, 2); s.gable(65.6, 76.4, -22.3, -11, 14, 5, R, 'v'); s.tri(s.p(66, -22, 14), s.p(76, -22, 14), s.p(71, -22, 18.7), s.dir(0, -1), G); bay(s, 71, -22, 'u', -1, 4, 5, 9.6, G);
  s.block(-78, 60, -3, 4, -3, 4.6, G2, C.plainWin, 30); s.bar(-9, 5.5, 4.6, 69, 0.4, 4.5, '#6d7174');
  s.sign('GARE DE METZ', '#26303a', '#ffffff', [2.7, -32.4], [12.7, -32.4], 4.1, 5.2);
}

/** Porte des Allemands : deux tours rondes à toit conique côté ville, pont fortifié, deux grosses tours crénelées côté campagne. */
export function allemands(s: Site) {
  const J = JAUMONT;
  for (const [u, v, r] of [[-17, -6.2, 3.5], [-17, 5, 3.7]]) { s.cone(u, v, r, r, -6, 10.4, 18, J, 0, C.blank); s.cone(u, v, r + 0.3, r + 0.3, 10, 10.6, 18, AGED); s.cone(u, v, r + 0.55, 0.05, 10.6, 17.6, 18, SLATE); s.bar(u, v, 17.4, 0.05, 1.3, 0.05, '#55524a'); for (let i = 0; i < 5; i++) { const a = 2 + i * 0.6; s.bar(u + Math.cos(a) * r, v + Math.sin(a) * r, 6.8, 0.17, 1, 0.17, '#2c2822'); } }
  // porte entre les deux tours, passage dans l'axe du pont
  const g = -18.4;
  for (const [v0, v1] of [[-3, -2.4], [1.2, 1.8]]) s.block(g - 0.6, -14.6, v0, v1, -4, 4, J);
  s.wall([g - 0.6, -3], [g - 0.6, 1.8], 4.6, 9.4, C.blank, J, 1, [-1, 0]); s.wall([-14.6, -3], [-14.6, 1.8], 4.6, 9.4, C.blank, J, 1, [1, 0]); s.bar(-16.8, -0.6, 3.9, 2.2, 0.75, 1.9, AGED, 0.8); s.gable(g - 1, -14.2, -3.2, 2, 9.4, 4.4, SLATE, 'v');
  for (const v of [-1.9, -0.6, 0.7]) s.bar(g - 0.62, v, 6.4, 0.05, 1.3, 0.2, '#2c2822');
  // pont : deux murs percés d'archères, chemin de ronde crénelé
  const wall = (a: Pt, b: Pt, h: number) => { s.wall(a, b, -6, h, C.blank, J, 3, [0, -1]); const c: Pt = [a[0], a[1] + 1.6], d: Pt = [b[0], b[1] + 1.6]; s.wall(c, d, -6, h, C.blank, J, 3, [0, 1]); s.plain.color(AGED).quad(s.p(...a, h), s.p(...b, h), s.p(...d, h), s.p(...c, h), [0, 1, 0]); merlons(s, a, b, h, J, 0.25); merlons(s, c, d, h, J, 0.25); for (let i = 1; i < 8; i++) for (const q of [a, c]) s.bar(q[0] + ((b[0] - q[0]) * i) / 8, q[1] + ((b[1] - a[1]) * i) / 8, 2.4, 0.12, 1.3, 0.04, '#2c2822'); };
  wall([-14.5, -9.6], [9.5, -11.6], 6.4); wall([-13.6, 3.6], [7, 4.2], 6);
  s.block(-14.6, 12, -9, 4, -6, 0, AGED, C.arcade, 5);
  // grosses tours
  keep(s, 14, -10.2, 5, -6, 16.5, J); keep(s, 11.4, 7.4, 5.3, -6, 16.5, J);
  // porte extérieure et barbacane
  s.wall([12, -5.4], [12, -3.6], -4, 11, C.blank, J, 1, [1, 0]); s.wall([12, 0.6], [12, 2.6], -4, 11, C.blank, J, 1, [1, 0]); s.wall([12, -3.6], [12, 0.6], 4.4, 11, C.blank, J, 1, [1, 0]); s.wall([10.6, -5.4], [10.6, 2.6], 4.4, 11, C.blank, J, 2, [-1, 0]); merlons(s, [12, -5.4], [12, 2.6], 11, J);
  const o: Pt[] = [[17, -6.4], [23.4, -2.6], [22, 2.4], [16, 5]]; for (let i = 0; i < 3; i++) s.wall(o[i], o[i + 1], -5, 5.6, C.blank, J, 2, [i === 0 ? 0.3 : i === 1 ? 1 : 0.4, i === 0 ? -1 : i === 1 ? 0.2 : 1]);
  s.plain.color(TILE).quad(s.p(16.6, -6.9, 5.4), s.p(24, -2.8, 5.4), s.p(20.5, -0.4, 8), s.p(14.8, -0.8, 8), s.dir(0.4, -0.7, 1)); s.plain.color(TILE, 0.95).quad(s.p(24, -2.8, 5.4), s.p(22.5, 2.9, 5.4), s.p(20.5, -0.4, 8), s.p(20.5, -0.4, 8), s.dir(1, 0, 1)); s.plain.color(TILE, 0.9).quad(s.p(22.5, 2.9, 5.4), s.p(15.6, 5.6, 5.4), s.p(14.8, -0.8, 8), s.p(20.5, -0.4, 8), s.dir(0.2, 0.8, 1));
}

/** Porte Serpenoise : arc massif en pierre de Jaumont, quatre échauguettes aux angles. */
export function serpenoise(s: Site) {
  const J = JAUMONT, T = 14.6;
  for (const [a, b] of [[-6.6, -2.6], [6.6, 10.8]]) { s.wall([a, -5], [b, -5], -1, T, C.blank, J, 1, [0, -1]); s.wall([a, 5], [b, 5], -1, T, C.blank, J, 1, [0, 1]); }
  s.wall([-6.6, -5], [-6.6, 5], -1, T, C.blank, J, 2, [-1, 0]); s.wall([10.8, -5], [10.8, 5], -1, T, C.blank, J, 2, [1, 0]);
  archway(s, -2.6, 6.6, -5, 5, 5.4, T, J, -1);
  for (const v of [-5.12, 5.12]) { s.bar(2.1, v, 11.2, 8.7, 0.4, 0.14, AGED); s.bar(2.1, v, T - 0.5, 8.9, 0.7, 0.3, AGED); for (const u of [-4.6, 8.7]) s.bar(u, v, 6.6, 1.1, 2.8, 0.06, '#e8dcc0'); merlons(s, [-5, v], [9.2, v], T, J, 0.3); }
  for (const u of [-6.6, 10.8]) merlons(s, [u, -4], [u, 4], T, J, 0.3);
  s.poly([[-6.6, -5], [10.8, -5], [10.8, 5], [-6.6, 5]], T, '#8e9a62');
  for (const u of [-6.6, 10.8]) for (const v of [-5, 5]) { s.cone(u, v, 0.3, 1.15, 9.4, 11, 10, AGED); s.cone(u, v, 1.15, 1.15, 11, 16, 10, J, 0, C.blank); s.cone(u, v, 1.35, 1.35, 15.7, 16.1, 10, AGED); s.cone(u, v, 1.3, 0.05, 16.1, 18.6, 10, AGED); }
}

/** Saint-Pierre-aux-Nonnains : haute nef presque nue, petites baies en plein cintre, toit de tuiles. */
export function nonnains(s: Site) {
  const W = '#cdb48a';
  s.block(-13.6, 15, -5.4, 9.4, -2, 15, W, C.blank, 4); s.gable(-14, 15.4, -5.9, 9.9, 14.9, 4.4, TILE);
  for (const u of [-13.6, 15]) { s.tri(s.p(u, -5.4, 15), s.p(u, 9.4, 15), s.p(u, 2, 19), s.dir(u < 0 ? -1 : 1, 0), W); for (const v of [-1.6, 2, 5.6]) bay(s, u, v, 'v', u < 0 ? -1 : 1, 1.3, 8.6, 11, W); }
  for (let u = -10.6; u < 14; u += 4.6) { bay(s, u, -5.4, 'u', -1, 1.4, 9.6, 12, W); bay(s, u, -5.4, 'u', -1, 1.2, 3.4, 5, W); bay(s, u, 9.4, 'u', 1, 1.4, 10.6, 12.6, W); }
  // cordons de brique, héritage romain
  for (const y of [2.6, 6.8, 7.3]) for (const v of [-5.44, 9.44]) s.bar(0.7, v, y, 14.3, 0.16, 0.04, '#a9634a');
  s.block(-13.6, 15, 9.4, 14, -2, 6.4, W, C.blank, 4); s.plain.color(TILE).quad(s.p(-14, 14.5, 6.2), s.p(15.4, 14.5, 6.2), s.p(15.4, 9.4, 8.8), s.p(-14, 9.4, 8.8), s.dir(0, 2.6, 5)); for (let u = -10.6; u < 14; u += 4.6) bay(s, u, 14, 'u', 1, 1.1, 2.6, 4, W);
  bay(s, -13.6, 2, 'v', -1, 2.4, 0, 2.6, W);
}

/** Chapelle des Templiers : octogone roman, petite abside à l'est. */
export function templiers(s: Site) {
  const J = JAUMONT, r = 5.7; s.cone(0, 0, r + 0.25, r + 0.25, -2, 0.8, 8, AGED, 0.3927); s.cone(0, 0, r, r, 0.8, 10.4, 8, J, 0.3927, C.blank); s.cone(0, 0, r + 0.35, r + 0.35, 10, 10.6, 8, AGED, 0.3927); s.cone(0, 0, r + 0.7, 0.05, 10.6, 17.6, 8, TILE, 0.3927);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832, k = r * 0.924 + 0.04, c = Math.cos(a), d = Math.sin(a), P = (t: number, y: number) => s.p(c * k - d * t, d * k + c * t, y), N = s.dir(c, d); if (i === 0) continue; for (const [w, y0, y1] of [[0.55, 6, 8.2]]) { s.plain.color('#e9d6a6').quad(P(-w - 0.3, y0 - 0.2), P(w + 0.3, y0 - 0.2), P(w + 0.3, y1 + 0.6), P(-w - 0.3, y1 + 0.6), N); const Q = (t: number, y: number) => s.p(c * (k + 0.04) - d * t, d * (k + 0.04) + c * t, y); s.plain.color('#2f3a42').quad(Q(-w, y0), Q(w, y0), Q(w, y1), Q(-w, y1), N); } }
  s.block(4.6, 8.4, -2.8, 2.8, -2, 6.4, J, C.blank); s.gable(4.6, 8.8, -3.2, 3.2, 6.4, 3, TILE); s.cone(8.4, 0, 2.7, 2.7, -2, 6, 10, J, 0, C.blank); s.cone(8.4, 0, 3, 0.05, 6, 8.6, 10, TILE); s.bar(-r * 0.93, 0, 0, 0.12, 2.9, 0.9, '#4a3526');
}

// ---------- Églises : un même gabarit, réglé d'après le laser ----------

interface Church { nave: [number, number]; w: number; v: number; H: number; R: number; a: number; h: number; hr: number; /** transept : u0, u1, demi-largeur, égout */ t?: [number, number, number, number]; apse: number; ha?: number; /** u, v, demi-côté, corniche, sommet, pans */ towers: [number, number, number, number, number, number][]; stone: string; roof?: string; front: 'gothique' | 'classique' | 'aucune'; win?: 'ogive' | 'rond' }
export const CHURCHES: Record<string, Church> = {
  // Saint-Joseph (Montigny) et Saint-Jean d'Augny
  joseph: { nave: [-32, 16], w: 6, v: -1.5, H: 18, R: 25.4, a: 10.6, h: 9, hr: 11.4, t: [-8, 4, 17, 17.4], apse: 6, ha: 15.6, towers: [[-34.5, 0, 4.2, 41, 50, 4]], stone: '#d6c08e', front: 'gothique', win: 'rond' },
  augny: { nave: [-17, 13], w: 4, v: -2.2, H: 10, R: 12.2, a: 7.4, h: 8, hr: 9.9, t: [2, 9.5, 10.6, 8.4], apse: 4.4, ha: 8.6, towers: [[-14.6, -2.4, 2.6, 19.4, 28.6, 4]], stone: '#d8cdb0', front: 'gothique' },
  segolene: { nave: [-20, 16], w: 5, v: 0.6, H: 19.5, R: 25, a: 12.6, h: 11, hr: 13.4, apse: 5, towers: [[-19.5, -6.6, 3.9, 25, 43.8, 8], [-19.5, 7.6, 3.9, 25, 43.8, 8]], stone: '#d8c08c', front: 'gothique' },
  vincent: { nave: [-31, 30], w: 6.3, v: 2.4, H: 21.5, R: 28, a: 14, h: 11.5, hr: 13.6, t: [7.5, 19, 20, 22], apse: 6.3, towers: [[24, -6.6, 3.9, 35, 46.4, 4], [24, 11.6, 3.9, 35, 46.4, 4]], stone: '#d6c194', front: 'classique' },
  notredame: { nave: [-21, 19], w: 6.4, v: 0.4, H: 20.5, R: 25, a: 13.5, h: 11, hr: 13.4, t: [0.5, 9, 13.5, 19.5], apse: 6, towers: [[17.5, 0.4, 1.9, 29, 36.7, 8]], stone: '#d9c493', front: 'classique', win: 'rond' },
  martin: { nave: [-17, 20], w: 5.2, v: 1, H: 17, R: 21.4, a: 10.8, h: 9.6, hr: 12.4, t: [11, 18.5, 11, 18.6], apse: 4.6, towers: [[-21, 0.6, 4, 31, 44.9, 8]], stone: '#d3bd8c', front: 'gothique' },
  maximin: { nave: [-16, 11], w: 4.4, v: 0, H: 11.6, R: 14.4, a: 11, h: 7, hr: 9.4, apse: 3.8, ha: 7, towers: [[14.4, 0.2, 4, 28.5, 37, 4]], stone: '#d1bb8b', front: 'gothique', win: 'rond' },
  eucaire: { nave: [-13, 9], w: 4.4, v: 0.4, H: 13.6, R: 16.8, a: 10, h: 7, hr: 10, t: [8, 15.6, 11.4, 10.6], apse: 3.4, ha: 10, towers: [[12.4, 0, 3.9, 27, 35.3, 4]], stone: '#cbb585', front: 'gothique' },
};
export function church(s: Site, c: Church) {
  const J = c.stone, R = c.roof ?? SLATE, [u0, u1] = c.nave, V = (x: number) => c.v + x, arch = c.win === 'rond' ? C.roman : C.lancet, n = Math.max(3, Math.round((u1 - u0) / 4.8)), step = (u1 - u0) / n, low = c.win === 'rond' ? C.roman : C.aisle;
  for (const k of [-1, 1]) {
    s.wall([u0, V(k * c.w)], [u1, V(k * c.w)], c.hr, c.H, arch, J, n, [0, k]);
    s.wall([u0, V(k * c.a)], [u1, V(k * c.a)], -4, 0.8, C.blank, AGED, n, [0, k]); s.wall([u0, V(k * c.a)], [u1, V(k * c.a)], 0.8, c.h, low, J, n, [0, k]);
    s.plain.color(R, 0.95).quad(s.p(u0, V(k * (c.a + 0.4)), c.h - 0.1), s.p(u1, V(k * (c.a + 0.4)), c.h - 0.1), s.p(u1, V(k * c.w), c.hr + 0.4), s.p(u0, V(k * c.w), c.hr + 0.4), s.dir(0, k * (c.hr - c.h), c.a - c.w));
    for (const [u, o] of [[u0, -1], [u1, 1]]) { s.wall([u, V(k * c.w)], [u, V(k * c.a)], -4, c.h, C.blank, J, 1, [o, 0]); s.tri(s.p(u, V(k * c.w), c.h), s.p(u, V(k * c.a), c.h), s.p(u, V(k * c.w), c.hr + 0.3), s.dir(o, 0), J); }
    // contreforts, et arcs-boutants quand la nef est haute
    for (let i = 0; i <= n; i++) { const u = u0 + i * step, b = V(k * (c.a + 0.45)); s.bar(u, b, -4, 0.42, c.h + 3.2, 0.5, J, 0.94); s.cone(u, b, 0.62, 0.05, c.h - 0.8, c.h + 1.4, 4, AGED, 0.785); if (c.H - c.hr > 6 && i && i < n) s.strut([u, V(k * c.a), c.h + 0.6], [u, V(k * c.w), c.H - 2.4], 0.24, 0.6, J); }
  }
  s.gable(u0, u1, V(-c.w - 0.5), V(c.w + 0.5), c.H - 0.1, c.R - c.H, R); s.tri(s.p(u1, V(-c.w), c.H), s.p(u1, V(c.w), c.H), s.p(u1, c.v, c.R), s.dir(1, 0), J);
  if (c.t) {
    const [a, b, k, e] = c.t, m = (a + b) / 2, rise = Math.min(c.R - e, (b - a) * 0.55);
    s.block(a, b, V(-k), V(k), -4, e, J, C.blank, 3); s.gable(a - 0.4, b + 0.4, V(-k - 0.3), V(k + 0.3), e - 0.1, rise, R, 'v');
    for (const o of [-1, 1]) { s.tri(s.p(a, V(o * k), e), s.p(b, V(o * k), e), s.p(m, V(o * k), e + rise), s.dir(0, o), J); s.wall([a + (b - a) * 0.22, V(o * (k + 0.06))], [b - (b - a) * 0.22, V(o * (k + 0.06))], e * 0.3, e * 0.92, arch, J, 1, [0, o]); }
  }
  const ha = c.ha ?? c.H; s.cone(u1, c.v, c.apse, c.apse, -4, ha * 0.25, 10, AGED, 0, C.blank); s.cone(u1, c.v, c.apse, c.apse, ha * 0.25, ha, 10, J, 0, arch); s.cone(u1, c.v, c.apse + 0.5, 0.05, ha - 0.1, Math.min(c.R - 0.4, ha + 5), 10, R);
  for (let i = -2; i <= 2; i++) { const a = i * 0.62; s.bar(u1 + Math.cos(a) * (c.apse + 0.4), c.v + Math.sin(a) * (c.apse + 0.4), -4, 0.35, ha + 1.5, 0.35, J, 0.94); }
  // façade
  if (c.front === 'gothique') {
    s.wall([u0, V(-c.w)], [u0, V(c.w)], -4, c.H, C.blank, J, 2, [-1, 0]); s.tri(s.p(u0, V(-c.w), c.H), s.p(u0, V(c.w), c.H), s.p(u0, c.v, c.R), s.dir(-1, 0), J);
    if (!c.towers.some((t) => t[0] < u0 && Math.abs(t[1] - c.v) < 2)) { s.wall([u0 - 0.08, V(-c.w * 0.6)], [u0 - 0.08, V(c.w * 0.6)], 0, c.H * 0.42, C.portal, J, 1, [-1, 0]); s.wall([u0 - 0.08, V(-c.w * 0.62)], [u0 - 0.08, V(c.w * 0.62)], c.H * 0.5, c.H * 0.5 + c.w * 1.24, C.rose, J, 1, [-1, 0]); }
  } else if (c.front === 'classique') {
    const W = c.a - 2.6, h1 = c.H * 0.62, h2 = c.R + 1.6, x = u0 - 2.4;
    s.block(x, u0 + 1, V(-W), V(W), -4, h1, J, C.blank, 4); s.block(x, u0 + 1, V(-c.w - 0.6), V(c.w + 0.6), h1, h2, J, C.blank, 2);
    for (const [y, k] of [[h1, W + 0.3], [h1 - 1.3, W + 0.1], [h2, c.w + 0.9], [h2 - 1.2, c.w + 0.7]]) s.bar(x + 0.2, c.v, y, 0.75, 0.45, k, AGED);
    const p = [s.p(x - 0.1, V(-c.w - 0.9), h2 + 0.4), s.p(x - 0.1, V(c.w + 0.9), h2 + 0.4), s.p(x - 0.1, c.v, h2 + 4)]; s.tri(p[0], p[1], p[2], s.dir(-1, 0), J); s.gable(x - 0.2, u0 + 1, V(-c.w - 1.1), V(c.w + 1.1), h2 + 0.4, 3.8, R);
    for (const q of [-W + 0.7, -c.w - 0.1, -2.6, 2.6, c.w + 0.1, W - 0.7]) { s.cone(x - 0.1, V(q), 0.55, 0.5, 0, h1 - 1.3, 10, J); if (Math.abs(q) < c.w + 0.5) s.cone(x - 0.1, V(q), 0.5, 0.45, h1 + 0.5, h2 - 1.2, 10, J); }
    for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const f = i / 6, g = (i + 1) / 6, z = (t: number) => c.w + 0.6 + (W - c.w - 0.6) * t, y = (t: number) => h1 + 0.4 + 5 * (1 - t) ** 2; s.plain.color(J).quad(s.p(x + 0.3, V(e * z(f)), h1), s.p(x + 0.3, V(e * z(g)), h1), s.p(x + 0.3, V(e * z(g)), y(g)), s.p(x + 0.3, V(e * z(f)), y(f)), s.dir(-1, 0)); }
    s.wall([x - 0.06, V(-1.9)], [x - 0.06, V(1.9)], 0, h1 * 0.62, C.romanDoor, J, 1, [-1, 0]); bay(s, x, c.v, 'v', -1, 3.4, h1 + 2, h1 + (h2 - h1) * 0.55, J); for (const q of [-c.w - 2.2, c.w + 2.2]) bay(s, x, V(q), 'v', -1, 1.5, h1 * 0.3, h1 * 0.55, J);
  }
  for (const [u, v, r, y, top, k] of c.towers) {
    if (r > 2.5) { s.block(u - r, u + r, v - r, v + r, -4, y - 8, J, C.blank, 2); s.block(u - r + 0.15, u + r - 0.15, v - r + 0.15, v + r - 0.15, y - 8, y, J, C.belfry, 1); for (const q of [y * 0.35, y - 8.2, y - 0.3]) s.block(u - r - 0.25, u + r + 0.25, v - r - 0.25, v + r + 0.25, q, q + 0.45, AGED); for (const a of [-1, 1]) for (const b of [-1, 1]) { s.pin(u + a * r, v + b * r, y, 4.2, 0.55, J); s.bar(u + a * r, v + b * r, -4, 0.6, y * 0.7 + 4, 0.6, J, 0.95); } }
    else { s.cone(u, v, r, r, y - 8, y, 8, J, 0.39, C.belfry); s.cone(u, v, r + 0.3, r + 0.3, y - 0.2, y + 0.2, 8, AGED, 0.39); }
    s.cone(u, v, k === 4 ? r * 1.38 : r * 0.98, 0.06, y + 0.1, top - 1.6, k, R, Math.PI / k); s.bar(u, v, top - 1.8, 0.06, 1.8, 0.06, '#4a4a46'); s.bar(u, v, top - 0.7, 0.45, 0.1, 0.06, '#4a4a46');
  }
}

// ---------- Place Saint-Louis : maisons médiévales à arcades ----------

/** y(u, v) : sol à cet endroit, par rapport au repère. Façades avancées sur des arcades, créneaux en haut. */
export function saintLouis(s: Site, y: (u: number, v: number) => number) {
  const lines: Pt[][] = [[[-29.6, -61], [-34.6, -31], [-35.6, -24.5]], [[-37.4, -17], [-40.6, 0], [-41.6, 10], [-42.6, 26], [-43.2, 42]]], D = 2.3;
  const tint = ['#dcc48c', '#d2b47a', '#e3d3a8', '#cfae78', '#d9bd86', '#e0c99a']; let id = 0;
  for (const L of lines) for (let q = 0; q + 1 < L.length; q++) {
    const [A, B] = [L[q], L[q + 1]], len = Math.hypot(B[0] - A[0], B[1] - A[1]), m = Math.max(1, Math.round(len / 5.6)), t: Pt = [(B[0] - A[0]) / len, (B[1] - A[1]) / len], o: Pt = [t[1], -t[0]];
    for (let i = 0; i < m; i++) {
      const col = tint[(id * 5 + 2) % 6], w = len / m, a = i * w, H = [13.2, 14.4, 12.6, 15, 13.8][id % 5]; id++;
      const P = (d: number, k: number): Pt => [A[0] + t[0] * d + o[0] * k, A[1] + t[1] * d + o[1] * k], g = y(...P(a + w / 2, D)), X = (d: number, k: number, h: number) => s.p(...P(d, k), g + h), N = s.dir(...o), F = s.dir(-t[0], -t[1]);
      const n = 12, r = w / 2 - 0.55, c = a + w / 2, sp = 2.5;
      for (let j = 0; j < n; j++) { const e = (j / n) * Math.PI, f = ((j + 1) / n) * Math.PI, x0 = c - Math.cos(e) * r, x1 = c - Math.cos(f) * r, h0 = sp + Math.sin(e) * r * 0.86, h1 = sp + Math.sin(f) * r * 0.86; s.plain.color(col, 0.95).quad(X(x0, D, h0), X(x1, D, h1), X(x1, D, 5.1), X(x0, D, 5.1), N); s.plain.color(col, 0.62).quad(X(x0, D, h0), X(x1, D, h1), X(x1, 0, h1), X(x0, 0, h0), [0, -1, 0]); s.plain.color(AGED, 1.08).quad(X(c + (x0 - c) * 1.1, D + 0.06, sp + (h0 - sp) * 1.1), X(c + (x1 - c) * 1.1, D + 0.06, sp + (h1 - sp) * 1.1), X(x1, D + 0.06, h1), X(x0, D + 0.06, h0), N); }
      for (const [x0, x1] of [[a, c - r], [c + r, a + w]]) { s.wall(P(x0, D), P(x1, D), g - 2, g + 5.1, C.blank, col, 1, o); s.plain.color(col, 0.75).quad(X(x0, D, -2), X(x0, D - 0.9, -2), X(x0, D - 0.9, sp), X(x0, D, sp), F); s.plain.quad(X(x1, D, -2), X(x1, D - 0.9, -2), X(x1, D - 0.9, sp), X(x1, D, sp), F); }
      s.wall(P(a, 0.12), P(a + w, 0.12), g - 1, g + 4.4, C.shop, '#f0e6cf', 1, o); s.plain.color('#cbb68c', 0.6).quad(X(a, 0, 4.9), X(a + w, 0, 4.9), X(a + w, D, 4.9), X(a, D, 4.9), [0, -1, 0]);
      const fl = Math.round((H - 5.1) / 2.9), k = (H - 5.1) / fl; for (let j = 0; j < fl; j++) s.wall(P(a, D), P(a + w, D), g + 5.1 + j * k, g + 5.1 + (j + 1) * k, C.oneWin, col, 2, o);
      s.wall(P(a, 0), P(a, D), g + 4.9, g + H + 0.8, C.blank, col, 1, [-t[0], -t[1]]); s.wall(P(a + w, 0), P(a + w, D), g + 4.9, g + H + 0.8, C.blank, col, 1, t);
      // profondeur de la maison, toit de tuiles derrière un mur-pignon crénelé
      const Z = -13; s.wall(P(a, Z), P(a + w, Z), g - 1, g + H, C.oneWin, col, 2, [-o[0], -o[1]]); s.wall(P(a, Z), P(a, D), g - 1, g + H, C.blank, col, 3, [-t[0], -t[1]]); s.wall(P(a + w, Z), P(a + w, D), g - 1, g + H, C.blank, col, 3, t);
      const cr = id % 3 !== 0, e0 = cr ? D - 0.4 : D + 0.45, m0 = (Z + D) / 2; s.plain.color(TILE).quad(X(a, e0, H - 0.1), X(a + w, e0, H - 0.1), X(a + w, m0, H + 3.4), X(a, m0, H + 3.4), s.dir(o[0], o[1], 2)); s.plain.color(TILE, 0.92).quad(X(a, Z - 0.4, H - 0.1), X(a + w, Z - 0.4, H - 0.1), X(a + w, m0, H + 3.4), X(a, m0, H + 3.4), s.dir(-o[0], -o[1], 2));
      for (const [x, f] of [[a, -1], [a + w, 1]]) s.plain.color(col).tri(X(x, Z, H - 0.1), X(x, D - 0.4, H - 0.1), X(x, m0, H + 3.4), s.dir(t[0] * f, t[1] * f));
      if (cr) { s.wall(P(a, D), P(a + w, D), g + H, g + H + 0.8, C.blank, col, 1, o); s.plain.color(col, 0.9).quad(X(a, D - 0.4, H), X(a + w, D - 0.4, H), X(a + w, D - 0.4, H + 0.8), X(a, D - 0.4, H + 0.8), s.dir(-o[0], -o[1])); for (let j = 0; j < 4; j++) { const e = P(a + (w * (j + 0.5)) / 4, D - 0.2), z = s.p(...e, 0), q = s.dir(...o); s.plain.color(col).box(z[0], s.y + g + H + 0.8, z[2], 0.2, 0.75, w * 0.075, q[0], q[2]); } }
    }
  }
}

// ---------- Stade Saint-Symphorien ----------

export function stade(s: Site) {
  const G = '#7a1f35', W = '#e9ebec', B = '#c9cccd';
  s.plain.color('#4f8f3d').quad(s.p(-55, -37, 0.35), s.p(59, -37, 0.35), s.p(59, 37, 0.35), s.p(-55, 37, 0.35), [0, 1, 0]);
  for (let i = 0; i < 9; i++) if (i % 2) s.plain.color('#5b9d47').quad(s.p(-50.5 + i * 11.67, -34, 0.38), s.p(-38.8 + i * 11.67, -34, 0.38), s.p(-38.8 + i * 11.67, 34, 0.38), s.p(-50.5 + i * 11.67, 34, 0.38), [0, 1, 0]);
  for (const [u, v, a, b] of [[2, -34, 52.5, 0.07], [2, 34, 52.5, 0.07], [-50.5, 0, 0.07, 34], [54.5, 0, 0.07, 34], [2, 0, 0.07, 34], [-34, 0, 0.07, 20.1], [38, 0, 0.07, 20.1]]) s.bar(u, v, 0.36, a, 0.06, b, '#f4f6f2');
  for (const e of [-50.5, 54.5]) { for (const v of [-3.7, 3.7]) s.bar(e, v, 0.3, 0.07, 2.5, 0.07, '#fff'); s.bar(e, 0, 2.7, 0.07, 0.12, 3.7, '#fff'); }
  /** Tribune : a → b le long du terrain, vers l'arrière d ; gradins, mur de fond, toit en porte-à-faux. */
  const stand = (a: Pt, b: Pt, d: Pt, deep: number, h: number, tiers: number, cover: number, seat: string) => {
    const Q = (t: number, k: number, y: number) => s.p(a[0] + (b[0] - a[0]) * t + d[0] * k, a[1] + (b[1] - a[1]) * t + d[1] * k, y), L = Math.hypot(b[0] - a[0], b[1] - a[1]), top = h - 5, F = s.dir(-d[0], -d[1]), K = s.dir(...d), rows = Math.round(deep / 1.6);
    for (let i = 0; i < rows; i++) { const k0 = (deep * i) / rows, k1 = (deep * (i + 1)) / rows, gap = i >= Math.round(rows * 0.5) && tiers > 1 ? 2.6 : 0, y = (n: number) => 1.6 + ((top - 1.6 - (tiers > 1 ? 2.6 : 0)) * (n / rows) ** 1.12) + gap; s.plain.color(seat, 0.95).quad(Q(0, k0, y(i)), Q(1, k0, y(i)), Q(1, k0, y(i + 1)), Q(0, k0, y(i + 1)), F); s.plain.color(seat, i % 2 ? 1.12 : 1).quad(Q(0, k0, y(i + 1)), Q(1, k0, y(i + 1)), Q(1, k1, y(i + 1)), Q(0, k1, y(i + 1)), [0, 1, 0]); }
    for (let i = 1; i < L / 12; i++) { const t = (i * 12) / L, w = 0.7 / L; for (let j = 0; j < rows; j++) { const y = (n: number) => 1.64 + ((top - 1.6 - (tiers > 1 ? 2.6 : 0)) * (n / rows) ** 1.12) + (j >= Math.round(rows * 0.5) && tiers > 1 ? 2.6 : 0); s.plain.color(B).quad(Q(t - w, (deep * j) / rows, y(j + 1)), Q(t + w, (deep * j) / rows, y(j + 1)), Q(t + w, (deep * (j + 1)) / rows, y(j + 1)), Q(t - w, (deep * (j + 1)) / rows, y(j + 1)), [0, 1, 0]); } }
    s.plain.color(W).quad(Q(0, deep, -2), Q(1, deep, -2), Q(1, deep, h - 0.6), Q(0, deep, h - 0.6), K); s.plain.color('#55616b').quad(Q(0.01, deep + 0.06, 3), Q(0.99, deep + 0.06, 3), Q(0.99, deep + 0.06, 7), Q(0.01, deep + 0.06, 7), K); s.plain.color(G).quad(Q(0, deep + 0.06, h - 4), Q(1, deep + 0.06, h - 4), Q(1, deep + 0.06, h - 1.4), Q(0, deep + 0.06, h - 1.4), K);
    for (const t of [0, 1]) { const N = s.dir((b[0] - a[0]) * (t ? 1 : -1), (b[1] - a[1]) * (t ? 1 : -1)); s.plain.color(B).quad(Q(t, 0, -2), Q(t, deep, -2), Q(t, deep, top), Q(t, 0, 1.6), N); }
    const r0 = deep * (1 - cover); for (const [y, n] of [[h, 1], [h - 0.9, -1]]) s.plain.color(n > 0 ? W : '#aeb4b8').quad(Q(-0.01, r0, y + 1.2), Q(1.01, r0, y + 1.2), Q(1.01, deep + 1, y), Q(-0.01, deep + 1, y), [0, n, 0]); s.plain.color(W).quad(Q(-0.01, r0, h + 0.2), Q(1.01, r0, h + 0.2), Q(1.01, r0, h + 1.2), Q(-0.01, r0, h + 1.2), F);
    for (let i = 0; i <= L / 9; i++) { const t = Math.min(1, (i * 9) / L), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; s.strut([p[0] + d[0] * deep, p[1] + d[1] * deep, h + 0.6], [p[0] + d[0] * (r0 + 2), p[1] + d[1] * (r0 + 2), h + 1.6], 0.14, 0.7, B); }
  };
  stand([-54, 41], [53, 41], [0, 1], 35, 32, 2, 0.98, G); stand([-51, -42], [46, -42], [0, -1], 21, 21, 1, 0.95, G);
  stand([-63, -38], [-63, 40], [-1, 0], 28, 30, 2, 0.98, G); stand([64, -38], [64, 44], [1, 0], 21, 28.5, 1, 0.98, G);
  s.block(-90, -56, 42, 76, -2, 24, W, SMOOTH); s.sign('STADE SAINT-SYMPHORIEN', '#7a1f35', '#ffffff', [-30, -63.4], [24, -63.4], 12, 16); s.sign('FC METZ', '#7a1f35', '#ffffff', [-91.6, -12], [-91.6, 14], 14, 20);
}

// ---------- Marly et Cuvry ----------

/** NEC de Marly : grande salle blanche posée sur un socle bas dont le plan s'ouvre vers la ville. */
export function nec(s: Site) {
  const W = '#eef0ef', M = '#c3c8ca', base: Pt[] = [[-38, -26], [-22, -24], [47, -22], [42, 16], [30, 14], [18, 12], [7, 11], [-3, 11], [-13, 11], [-19, 11]];
  base.forEach((a, i) => { const b = base[(i + 1) % base.length], n: Pt = [-(a[1] - b[1]), -(b[0] - a[0])], o: Pt = n[0] * ((a[0] + b[0]) / 2 - 8) + n[1] * ((a[1] + b[1]) / 2 + 6) < 0 ? [-n[0], -n[1]] : n, L = Math.hypot(b[0] - a[0], b[1] - a[1]), glass = i === 9 || i > 5; s.wall(a, b, -2, glass ? 6 : 7.9, glass ? 100 + C.shop : SMOOTH, glass ? '#dbe6ea' : W, Math.max(1, Math.round(L / 7)), o); if (glass) s.wall(a, b, 6, 7.9, SMOOTH, W, 1, o); });
  s.poly(base, 7.9, '#f4f5f4'); s.block(-14, 27, -21.4, 9.4, 7.9, 10, M, SMOOTH); for (let u = -12.5; u < 27; u += 1.5) for (const v of [-21.45, 9.45]) s.bar(u, v, 7.9, 0.06, 2.1, 0.04, '#9da4a7');
  s.sign('LE NEC', '#e9ecec', '#b3262e', [-30.4, -4.5], [-24.6, 3.6], 6.1, 7.8);
}
/** Mairie : inscription et drapeaux posés sur la façade du vrai bâtiment. a → b : façade, out : vers la rue. */
export function mairie(s: Site, a: Pt, b: Pt, out: Pt, h: number) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], P = (d: number, k: number): Pt => [(a[0] + b[0]) / 2 + t[0] * d + out[0] * k, (a[1] + b[1]) / 2 + t[1] * d + out[1] * k];
  s.sign('MAIRIE', '#efe9da', '#3a342a', P(-2.6, 0.3), P(2.6, 0.3), h - 0.9, h);
  for (let i = -1; i <= 1; i++) { const p = P(i * 0.7, 0.3), q = P(i * 1.5, 1.9); s.strut([p[0], p[1], h + 0.1], [q[0], q[1], h + 1.7], 0.025, 0.05, '#d9d9d9'); const col = i ? ['#1f3f8f', '#f4f4f2', '#c8313a'] : ['#1f3f8f', '#2a4c9e', '#1f3f8f']; for (let j = 0; j < 3; j++) { const e = P(i * 1.5 + (j - 1) * 0.42, 1.9), f = P(i * 1.5 + j * 0.42, 1.9); s.plain.color(col[j]).quad(s.p(...e, h + 0.7), s.p(...f, h + 0.7), s.p(...f, h + 1.7), s.p(...e, h + 1.7), s.dir(...out)); } }
}
/** Mairie de Cuvry : bâtiment récent, deux toits clairs légèrement inclinés et une aile basse. */
export function mairieCuvry(s: Site) {
  const W = '#efece4', slab = (u0: number, u1: number, v0: number, v1: number, h0: number, h1: number) => {
    for (const [v, k, h] of [[v0, -1, h0], [v1, 1, h1]]) { s.wall([u0, v], [u1, v], -1.5, h, SMOOTH, W, 1, [0, k]); }
    for (const [u, k] of [[u0, -1], [u1, 1]]) s.plain.color(W, 0.96).quad(s.p(u, v0, -1.5), s.p(u, v1, -1.5), s.p(u, v1, h1), s.p(u, v0, h0), s.dir(k, 0));
    s.plain.color('#dfe2e3').quad(s.p(u0 - 0.6, v0 - 0.6, h0 + 0.3), s.p(u1 + 0.6, v0 - 0.6, h0 + 0.3), s.p(u1 + 0.6, v1 + 0.6, h1 + 0.3), s.p(u0 - 0.6, v1 + 0.6, h1 + 0.3), s.dir(0, h0 - h1, v1 - v0)); s.bar((u0 + u1) / 2, v0 - 0.6, h0 - 0.05, (u1 - u0) / 2 + 0.6, 0.35, 0.05, '#8d9498');
  };
  slab(-3.5, 15, -10, -1.5, 5.8, 5); slab(-3.5, 15, -1.5, 7.6, 6.4, 5.4); slab(-8.8, -3.5, -8, 7, 3.6, 3.4);
  for (let u = -1.6; u < 14; u += 3.1) for (const [v, k] of [[-10.03, -1], [7.63, 1]]) if (k > 0 || u < 3 || u > 7) s.bar(u + 0.6, v, 1, 1, 1.9, 0.04, '#46545e');
  s.bar(5.7, -10.03, 0, 1.9, 3, 0.05, '#33424c'); mairie(s, [1, -10], [11, -10], [0, -1], 4.6);
}
/** Gymnase de Cuvry : grande salle bardée de métal, aile basse des vestiaires au nord-est, lanterneaux blancs. u : le long de la salle, vers le parvis. */
export function gymnase(s: Site) {
  const B = '#dcdcd6', M = '#8d9da8', R = '#8396a2', D = '#5d6b75', ridge = 10.5, eave = 9, V = -24.7, U = -56;
  // grande salle : soubassement clair, bardage nervuré, bandeau translucide
  for (const [a, b, o] of [[[U, 0], [0, 0], [0, 1]], [[U, V], [0, V], [0, -1]], [[U, V], [U, 0], [-1, 0]], [[0, V], [0, 0], [1, 0]]] as [Pt, Pt, Pt][]) { s.wall(a, b, -2, 3, SMOOTH, B, 1, o); s.wall(a, b, 3, eave, SMOOTH, M, 1, o); }
  for (const u of [U, 0]) s.tri(s.p(u, V, eave), s.p(u, 0, eave), s.p(u, V / 2, ridge), s.dir(u ? -1 : 1, 0), M);
  for (let u = U + 0.8; u < 0; u += 0.8) { s.bar(u, 0.03, 3, 0.05, eave - 3, 0.03, '#7c8c97'); if (u < -6) s.bar(u, V - 0.03, 5, 0.05, eave - 5, 0.03, '#7c8c97'); }
  for (let v = V + 0.8; v < 0; v += 0.8) for (const u of [U - 0.03, 0.03]) s.bar(u, v, 3, 0.03, eave - 3, 0.05, '#7c8c97');
  s.bar(U / 2, 0.06, 6.4, -U / 2 - 2, 1.5, 0.05, '#dfe8ea'); for (let u = U + 5; u < -3; u += 3) s.bar(u, 0.1, 6.4, 0.05, 1.5, 0.05, '#9aa6ad');
  for (const u of [-50, -28, -6]) s.bar(u, 0.05, 0, 0.95, 2.3, 0.06, D);
  s.gable(U - 0.4, 0.4, V - 0.3, 0.3, eave, ridge - eave + 0.05, R);
  for (const v of [V - 0.3, 0.3]) s.bar(U / 2, v, eave - 0.22, -U / 2 + 0.4, 0.26, 0.12, D);
  // aile basse
  const W = -37.2, h0 = 3.9, h1 = 4.7, q = (a: Pt, b: Pt, o: Pt) => s.wall(a, b, -2, h0, SMOOTH, B, 1, o);
  q([-64.6, W], [-6, W], [0, -1]); q([-64.6, W], [-64.6, -12.2], [-1, 0]); q([-64.6, -12.2], [U, -12.2], [0, 1]); q([-6, W], [-6, V], [1, 0]);
  s.plain.color(R, 0.97).quad(s.p(-65, W - 0.4, h0), s.p(-5.6, W - 0.4, h0), s.p(-5.6, V, h1), s.p(-65, V, h1), s.dir(0, h0 - h1, -V + W));
  s.plain.quad(s.p(-65, V, h1), s.p(U, V, h1), s.p(U, -11.8, h0), s.p(-65, -11.8, h0), s.dir(0, 0, 1));
  s.bar(-35.3, W - 0.4, h0 - 0.3, 29.7, 0.36, 0.1, D); s.bar(-5.6, (W + V) / 2, h0 - 0.3, 0.1, 0.5, 6.4, D); s.bar(-65, (W - 12) / 2, h0 - 0.3, 0.1, 0.36, 12.6, D);
  for (const u of [-46, -27]) s.bar(u, V - 2, h1 - 0.1, 7.5, 0.5, 0.9, '#f2f5f5');
  // fenêtres hautes des vestiaires, portes côté terrain, entrée vitrée sur le parvis
  for (let u = -61; u < -9; u += 4.2) { const k = Math.round((u + 61) / 4.2) % 4 === 2; s.bar(u, W - 0.03, k ? 0 : 2, k ? 0.95 : 1.3, k ? 2.25 : 0.85, 0.05, k ? D : '#4b5a64'); if (!k) s.bar(u, W - 0.05, 2, 0.04, 0.85, 0.06, '#e8eaea'); }
  s.bar(-5.97, -31.3, 0, 0.05, 2.7, 3.6, '#4d626f'); for (let v = -34.9; v < -27.6; v += 1.2) s.bar(-5.9, v, 0, 0.06, 2.75, 0.05, '#eef0f0'); s.bar(-4.9, -31.3, 2.75, 1.2, 0.16, 4.2, '#e9ebea');
  for (const v of [-35, -27.6]) s.bar(-3.9, v, 0, 0.07, 2.75, 0.07, D);
  s.sign('GYMNASE', '#e9ebea', '#34424c', [-3.65, -28.6], [-3.65, -34], 2.95, 3.75);
}
/** Halle de toile blanche à côté du gymnase : voûte légère sur arceaux, ouverte aux deux bouts. */
export function halle(s: Site) {
  const N = 10, A = 8.6, P = (i: number): [number, number] => { const t = -1 + (2 * i) / N; return [1 + t * A, 3 + 2.6 * (1 - t * t)]; };
  for (let i = 0; i < N; i++) { const [u0, h0] = P(i), [u1, h1] = P(i + 1); s.plain.color('#f5f6f4', 0.94 + 0.06 * Math.sin((i / N) * 3.1)).quad(s.p(u0, -11.5, h0), s.p(u1, -11.5, h1), s.p(u1, 12, h1), s.p(u0, 12, h0), s.dir(h0 - h1, 0, u1 - u0)); }
  for (let v = -11.5; v < 12.1; v += 4.7) { for (const u of [1 - A, 1 + A]) s.bar(u, v, -1, 0.1, 4, 0.1, '#c9ced0'); for (let i = 0; i < N; i++) { const [u0, h0] = P(i), [u1, h1] = P(i + 1); s.strut([u0, v, h0 - 0.22], [u1, v, h1 - 0.22], 0.06, 0.12, '#c9ced0'); } }
  for (const u of [1 - A, 1 + A]) s.bar(u, 0.2, 0, 0.04, 1.1, 11.7, '#eceeed');
}
/** Rangée de fenêtres rectangulaires encadrées, posées sur un mur parallèle à u ou à v. k : côté extérieur. */
function windows(s: Site, along: 'u' | 'v', at: number, k: number, a: number, b: number, step: number, y: number, w: number, h: number, frame: string, pediment = false) {
  const n = Math.max(1, Math.round((b - a) / step));
  for (let i = 0; i < n; i++) {
    const t = a + ((i + 0.5) * (b - a)) / n, bar = (d: number, dt: number, y0: number, hw: number, hh: number, col: string) => (along === 'u' ? s.bar(t + dt, at + k * d, y0, hw, hh, 0.05, col) : s.bar(at + k * d, t + dt, y0, 0.05, hh, hw, col));
    bar(0.04, 0, y - 0.18, w / 2 + 0.2, h + 0.38, frame); bar(0.09, 0, y, w / 2, h, '#3a464f'); bar(0.13, 0, y, 0.045, h, '#ece8dc'); bar(0.13, 0, y + h * 0.6, w / 2, 0.07, '#ece8dc');
    if (pediment) bar(0.16, 0, y + h + 0.3, w / 2 + 0.35, 0.2, frame);
  }
}
/** L'Arsenal : ancien arsenal militaire en U, longues ailes de pierre blonde à arcades, cour ouverte sur Saint-Pierre-aux-Nonnains. */
export function arsenal(s: Site) {
  const J = '#ddcba2', R = '#b9b19d';
  const wing = (u0: number, u1: number, v0: number, v1: number) => { s.block(u0, u1, v0, v1, -3, 13.2, J, C.blank, Math.max(1, Math.round(Math.max(u1 - u0, v1 - v0) / 8))); s.block(u0 - 0.18, u1 + 0.18, v0 - 0.18, v1 + 0.18, 6.9, 7.25, '#cfbc92', SMOOTH); s.block(u0 - 0.4, u1 + 0.4, v0 - 0.4, v1 + 0.4, 12.8, 13.4, '#cfbc92', SMOOTH); };
  wing(-45.5, 0, 0, 17); wing(-46, 0, 73.3, 90); wing(-12.9, -0.4, 17, 73.3);
  hip(s, -45.5, 0, 0, 17, 13.4, 3, R); hip(s, -46, 0, 73.3, 90, 13.4, 3, R); s.gable(-13.3, 0, 12, 78, 13.4, 2.6, R, 'v');
  const run = (along: 'u' | 'v', at: number, k: number, a: number, b: number) => { const n = Math.round((b - a) / 4.6); for (let i = 0; i < n; i++) { const t = a + ((i + 0.5) * (b - a)) / n; bay(s, along === 'u' ? t : at, along === 'u' ? at : t, along, k, 2.7, 0.4, 4.2, J); bay(s, along === 'u' ? t : at, along === 'u' ? at : t, along, k, 1.7, 8.1, 10.6, J); } };
  run('u', 0, -1, -45, -0.5); run('u', 90, 1, -45.5, -0.5); run('u', 17, 1, -45, -13.5); run('u', 73.3, -1, -45.5, -13.5); run('v', -12.9, -1, 17.5, 73); run('v', 0, 1, 0.5, 89.5); run('v', -45.5, -1, 1, 16); run('v', -46, -1, 74, 89.5);
  for (let i = 0; i < 4; i++) s.block(-42 + i * 1.2, -17 - i * 1.2, 22 + i * 1.2, 68 - i * 1.2, -0.6, 0.25 + i * 0.16, '#e6e1d4', SMOOTH); // toit-terrasse de la salle, en gradins
  s.sign('ARSENAL', '#d8c79e', '#4a3f2c', [0.25, 48.5], [0.25, 41.5], 11.1, 12.4);
}
/** Palais de justice : ancien palais du gouverneur militaire (XVIIIe siècle), quatre ailes autour d'une cour, pierre blonde et toits d'ardoise. */
export function justice(s: Site) {
  const J = '#d6c49a', K = '#c6b388', R = '#7b858d';
  const wing = (u0: number, u1: number, v0: number, v1: number, h: number, rise: number) => {
    s.block(u0, u1, v0, v1, -3, h, J, C.blank, Math.max(1, Math.round(Math.max(u1 - u0, v1 - v0) / 8))); s.block(u0 - 0.3, u1 + 0.3, v0 - 0.3, v1 + 0.3, -3, 1, K, SMOOTH);
    for (const y of [6.6, h - 0.8]) if (y < h) s.block(u0 - 0.35, u1 + 0.35, v0 - 0.35, v1 + 0.35, y, y + (y > 7 ? 0.8 : 0.35), K, SMOOTH);
    if (rise) hip(s, u0, u1, v0, v1, h, rise, R);
  };
  wing(0, 21, 0, 71, 20.4, 5.2); wing(0, 74, 52, 71, 20.4, 5.2); wing(20, 66, 8, 19, 18.6, 4.6); wing(62, 75, -1, 19.5, 20.4, 5); wing(64, 75, 19, 52.5, 9.2, 0);
  const floors = (along: 'u' | 'v', at: number, k: number, a: number, b: number) => { windows(s, along, at, k, a, b, 4.4, 2, 1.6, 3, K); windows(s, along, at, k, a, b, 4.4, 8, 1.7, 3.9, K, true); windows(s, along, at, k, a, b, 4.4, 14.6, 1.6, 2.6, K); };
  floors('v', 0, -1, 1, 70); floors('u', 71, 1, 1, 73); floors('u', 0, -1, 1, 20); floors('u', 8, -1, 27, 61); floors('v', 74, 1, 53, 70); floors('v', 75, 1, 0, 19); floors('u', -1, -1, 63, 74); floors('v', 21, 1, 20, 51); floors('u', 52, -1, 22, 63); floors('u', 19, 1, 22, 61);
  // entrée : portail à arcades et terrasse entre les deux pavillons
  for (let i = 0; i < 5; i++) bay(s, 75, 24.5 + i * 5.6, 'v', 1, 3, 0, 4.6, J); for (let v = 20.5; v < 52; v += 0.75) s.bar(75, v, 9.2, 0.1, 0.9, 0.12, K); s.bar(75, 36, 10.1, 0.18, 0.2, 16, K);
  s.sign('PALAIS DE JUSTICE', '#c9b78c', '#3a342a', [75.4, 41.5], [75.4, 30.5], 7, 8.3);
}
/** Palais du Gouverneur : château néo-Renaissance flamande, pignons à redents, hauts toits d'ardoise et tourelle. */
export function gouverneur(s: Site) {
  const J = '#dcc894', K = '#cbb681', R = '#4f565e';
  const part = (cx: number, cz: number, ux: number, uz: number, fn: (q: Site) => void) => { const l = Math.hypot(ux, uz), P = s.p(cx, cz, 0), q = Object.assign(Object.create(Object.getPrototypeOf(s)) as Site, s, { X: P[0], Z: P[2], ux: ux / l, uz: uz / l }); fn(q); };
  const block = (q: Site, L: number, w: number, eave: number, rise: number, ends: number[]) => {
    q.block(-L, L, -w, w, -3, eave, J, C.blank, Math.round(L / 3)); q.block(-L - 0.2, L + 0.2, -w - 0.2, w + 0.2, 4.7, 5, K, SMOOTH); q.gable(-L, L, -w - 0.4, w + 0.4, eave, rise, R);
    for (const e of [-1, 1]) { q.tri(q.p(e * L, -w, eave), q.p(e * L, w, eave), q.p(e * L, 0, eave + rise), q.dir(e, 0), J); if (!ends.includes(e)) continue;
      for (let i = 0; i < 6; i++) { const h = eave + (rise * i) / 6, half = w * (1 - i / 6) + 0.35; q.bar(e * L, 0, h, 0.3, rise / 6 + 0.55, half, J); q.bar(e * L, 0, h + rise / 6 + 0.55, 0.38, 0.14, half + 0.08, K); } q.pin(e * L, 0, eave + rise + 0.6, 2.4, 0.35, K); windows(q, 'v', e * L + e * 0.3, e, -1.2, 1.2, 2.4, eave + 0.8, 1.3, 2.1, K); windows(q, 'v', e * L, e, -w + 0.6, w - 0.6, 3, 1, 1.4, 2.6, K); windows(q, 'v', e * L, e, -w + 0.6, w - 0.6, 3, 6, 1.4, 2.5, K); }
    for (const k of [-1, 1]) { windows(q, 'u', k * w, k, -L + 0.8, L - 0.8, 3.2, 1, 1.4, 2.6, K); windows(q, 'u', k * w, k, -L + 0.8, L - 0.8, 3.2, 6, 1.4, 2.5, K); const m = Math.max(1, Math.round(L / 3.5)); for (let i = 0; i < m; i++) { const u = -L + ((i + 0.5) * 2 * L) / m; q.bar(u, k * w * 0.72, eave + 0.2, 0.75, 2.1, w * 0.26, J); q.bar(u, k * (w * 0.98 + 0.03), eave + 0.6, 0.45, 1.2, 0.04, '#3a464f'); q.cone(u, k * w * 0.72, 1.35, 0.05, eave + 2.3, eave + 4, 4, R, 0.785); } }
    for (const u of [-L * 0.5, L * 0.45]) q.bar(u, 0.6, eave + rise - 1.2, 0.5, 3, 0.35, '#a8583f');
  };
  part(-7, 18, -0.36, 0.93, (q) => block(q, 11, 4.4, 9.4, 6.4, [-1])); part(-1.5, 36, 0.42, 0.91, (q) => block(q, 14, 6, 10, 7.6, [])); part(12.5, 57, 0.9, 0.42, (q) => block(q, 9, 7, 10, 8, [-1, 1])); part(3.5, 29.5, 0.91, -0.42, (q) => block(q, 6.5, 4.8, 10, 7.2, [1]));
  s.cone(-0.5, 17, 2.3, 2.2, -3, 14, 14, J, 0, C.blank); s.cone(-0.5, 17, 2.7, 2.7, 13.6, 14.1, 14, K); s.cone(-0.5, 17, 2.7, 0.05, 14.1, 21.5, 14, R); s.cone(-0.5, 17, 0.1, 0.02, 21.3, 23.4, 6, '#c9a64a');
  for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.75; for (const y of [2.5, 7, 11]) s.bar(-0.5 + Math.cos(a) * 2.2, 17 + Math.sin(a) * 2.2, y, 0.28, 1.6, 0.28, '#3a464f'); }
}

// ---------- Montigny-lès-Metz, Sablon, Augny ----------

/** Saint-Joseph de Montigny : gabarit commun, plus la grosse tour de façade, la tour octogonale de la croisée et la sacristie. */
export function saintJoseph(s: Site, c: Church) {
  church(s, c);
  const J = c.stone, u = -1, v = -2.5;
  s.cone(u, v, 7.2, 7.2, 17, 31, 8, J, 0.3927, C.blank); s.cone(u, v, 7.28, 7.28, 24.5, 30.4, 8, J, 0.3927, C.roman);
  for (const y of [24, 30.7]) s.cone(u, v, 7.6, 7.6, y, y + 0.5, 8, AGED, 0.3927);
  s.cone(u, v, 7.9, 0.1, 31.2, 36.6, 8, SLATE, 0.3927); s.pin(u, v, 36.2, 2.4, 0.4, J);
  // portail au pied de la tour, tourelles d'escalier de chaque côté
  s.wall([-38.76, -2.6], [-38.76, 2.6], 0, 8.4, C.romanDoor, J, 1, [-1, 0]); s.wall([-38.76, -2.2], [-38.76, 2.2], 11, 15.4, C.rose, J, 1, [-1, 0]);
  for (const [a, h] of [[-9.6, 16], [10.4, 18]]) { s.block(-37, -31, a - 3, a + 3, -4, h, J, C.blank, 2); s.wall([-37.05, a - 1.8], [-37.05, a + 1.8], h * 0.42, h * 0.9, C.roman, J, 2, [-1, 0]); s.cone(-34, a, 4.5, 0.1, h, h + 4.5, 4, SLATE, 0.785); }
  s.block(7, 15.5, 8.5, 19, -4, 8.4, J, C.blank, 3); s.gable(6.6, 15.9, 8.4, 19.4, 8.4, 3.4, SLATE, 'v');
}

/** Sainte-Jeanne-d'Arc de Montigny : un seul grand toit de tuiles sur la nef, chœur arrondi, tour carrée à terrasse. u : de la façade vers le chœur. */
export function jeanneDArc(s: Site) {
  const W = '#ddd0b2', R = '#8d5a42', K = '#c9bb9b', v0 = -12.6, v1 = 6.8, m = (v0 + v1) / 2, a = -22, b = 26, H = 14, T = 23.4;
  for (const [v, k] of [[v0, -1], [v1, 1]]) { s.wall([a, v], [b, v], -3, 1, C.blank, K, 8, [0, k]); s.wall([a, v], [b, v], 1, H, C.lancet, W, 10, [0, k]); for (let i = 0; i <= 10; i++) s.bar(a + ((b - a) * i) / 10, v + k * 0.4, -3, 0.45, H + 2, 0.5, W, 0.94); }
  s.gable(a, b, v0 - 0.6, v1 + 0.6, H, T - H, R);
  // chœur en demi-cercle, toit en éventail
  const r = (v1 - v0) / 2, n = 12;
  for (let i = 0; i < n; i++) {
    const p = (q: number, k: number): Pt => [b + Math.cos(-Math.PI / 2 + (q / n) * Math.PI) * k, m + Math.sin(-Math.PI / 2 + (q / n) * Math.PI) * k], A = p(i, r), B = p(i + 1, r), C0 = p(i, r + 0.6), D = p(i + 1, r + 0.6), o = p(i + 0.5, 1);
    s.wall(A, B, -3, H, i % 2 ? C.lancet : C.blank, W, 1, [o[0] - b, o[1] - m]); s.plain.color(R, 0.94 + 0.06 * (i % 2)).quad(s.p(...C0, H), s.p(...D, H), s.p(b, m, T), s.p(b, m, T), s.dir(o[0] - b, o[1] - m, 1));
  }
  s.block(b + 6, b + 13.5, -17, 6, -3, 8, '#e6e2d8', C.plainWin, 4);
  // chapelles du transept
  for (const [k, e] of [[-1, v0], [1, v1]]) { const q = e + k * 4.4; s.block(12.5, 20, Math.min(e, q), Math.max(e, q), -3, 12, W, C.blank, 2); s.wall([14, q + k * 0.06], [18.5, q + k * 0.06], 2.5, 11, C.lancet, W, 2, [0, k]); s.gable(12, 20.5, Math.min(m, q + k * 0.5), Math.max(m, q + k * 0.5), 12, 6.4, R, 'v'); s.tri(s.p(12.5, q, 12), s.p(20, q, 12), s.p(16.25, q, 17.6), s.dir(0, k), W); }
  // façade : pignon, trois hautes baies, porche
  s.wall([a, v0], [a, v1], -3, H, C.blank, W, 4, [-1, 0]); s.tri(s.p(a, v0, H), s.p(a, v1, H), s.p(a, m, T), s.dir(-1, 0), W);
  s.wall([a - 0.08, m - 4.2], [a - 0.08, m + 4.2], 6.5, 17, C.lancet, W, 3, [-1, 0]); s.wall([a - 0.08, m - 3.6], [a - 0.08, m + 3.6], 0, 5.2, C.portal, W, 3, [-1, 0]);
  for (let i = 0; i < 9; i++) for (const k of [-1, 1]) s.bar(a + 0.3, m + k * r * (1 - i / 9), H + ((T - H) * i) / 9, 0.45, 1.4, 0.55, K);
  // tour
  const tu = -18, tv = 10, h = 3.4; s.block(tu - h, tu + h, tv - h, tv + h, -3, 22, W, C.blank, 2); s.block(tu - h + 0.1, tu + h - 0.1, tv - h + 0.1, tv + h - 0.1, 22, 29.6, W, C.belfry, 1); for (const y of [9, 21.6, 29.4]) s.block(tu - h - 0.25, tu + h + 0.25, tv - h - 0.25, tv + h + 0.25, y, y + 0.5, K);
  for (const p of [-1, 1]) for (const q of [-1, 1]) s.pin(tu + p * h, tv + q * h, 29.9, 2.6, 0.5, W);
}

/** Sainte-Thérèse, au Sablon : haute nef de béton voûtée de cuivre vert, bas-côtés larges et bas, flèche de 69 m détachée. u : du chœur vers le parvis. */
export function sainteTherese(s: Site) {
  const B = '#cfcabd', D = '#b7b2a4', G = '#7f9c8c', c = 0.4, u0 = -13, u1 = 39, hw = 5.4;
  const roof = (u: number, k: number, y0: number, y1: number, w: number): V3 => s.p(u, c + Math.sin(k) * w, y0 + (y1 - y0) * Math.cos(k));
  s.block(-20, 37, -11.6, 13.2, -3, 11.4, B, C.blank, 9); s.block(-20.3, 37.3, -11.9, 13.5, 11.2, 11.7, G);
  for (const [v, k] of [[-11.66, -1], [13.26, 1]]) s.wall([-18, v], [36, v], 2, 10.4, C.lancet, B, 13, [0, k]);
  for (const k of [-1, 1]) {
    const v = c + k * hw; s.wall([u0, v], [u1, v], 11, 25.4, C.blank, B, 6, [0, k]); s.wall([u0 + 1, v + k * 0.06], [u1 - 1, v + k * 0.06], 13, 25, C.lancet, B, 13, [0, k]);
    for (let i = 0; i <= 13; i++) { const u = u0 + 1 + ((u1 - u0 - 2) * i) / 13; s.bar(u, v + k * 0.3, 11, 0.28, 14.6, 0.35, D); }
  }
  const N = 10; s.plain.color(G); s.plain.sheet([u0, u1 + 1.6].map((u) => Array.from({ length: N + 1 }, (_, i) => roof(u, -Math.PI / 2 + (i / N) * Math.PI, 25.2, 30.4, hw + 0.5))), true);
  // chœur arrondi
  s.cone(u0, c, hw, hw, 0, 25.4, 16, B, 0, C.blank); for (let i = 0; i < 4; i++) { const f = (q: number): [number, number] => [(hw + 0.5) * Math.cos((q / 4) * 1.5708), 25.2 + 5.2 * Math.sin((q / 4) * 1.5708)], [r0, y0] = f(i), [r1, y1] = f(i + 1); s.cone(u0, c, r0, r1, y0, y1, 16, G); }
  s.block(-27, -19, -9, 14, -3, 12.4, B, C.blank, 4);
  // façade : grande verrière en arc et porche
  const fan = (w: number, y0: number, y1: number, o: number, col: string) => { s.plain.color(col); for (let i = 0; i < N; i++) { const a = roof(u1 + o, -Math.PI / 2 + (i / N) * Math.PI, y0, y1, w), b = roof(u1 + o, -Math.PI / 2 + ((i + 1) / N) * Math.PI, y0, y1, w); s.plain.quad(a, b, s.p(u1 + o, c, y0), s.p(u1 + o, c, y0), s.dir(1, 0)); } };
  s.wall([u1, c - hw], [u1, c + hw], -3, 25.2, C.blank, B, 2, [1, 0]); fan(hw, 25.2, 30.2, 0.02, B);
  s.wall([u1 + 0.08, c - 3.6], [u1 + 0.08, c + 3.6], 8.5, 27, C.great, B, 1, [1, 0]); s.wall([u1 + 0.08, c - 3.4], [u1 + 0.08, c + 3.4], 0, 5.6, C.portal, B, 2, [1, 0]); s.bar(u1 + 1.6, c, 6.2, 1.8, 0.5, 5.6, G);
  // flèche : quatre nervures qui se rejoignent
  const x = 41.6, z = 18.8; for (let i = 0; i < 4; i++) { const a = 0.785 + i * 1.5708, w = 2.3; s.plain.color(B, 0.94 + 0.04 * (i % 2)); for (let q = 0; q < 6; q++) { const r = (t: number) => w * (1 - t) ** 1.3 + 0.35, y = (t: number) => -2 + 64 * t, t0 = q / 6, t1 = (q + 1) / 6, P = (t: number, e: number) => s.p(x + Math.cos(a) * r(t) - Math.sin(a) * e, z + Math.sin(a) * r(t) + Math.cos(a) * e, y(t)), I = (t: number, e: number) => s.p(x + Math.cos(a) * r(t) * 0.45 - Math.sin(a) * e, z + Math.sin(a) * r(t) * 0.45 + Math.cos(a) * e, y(t)); for (const e of [-0.32, 0.32]) s.plain.quad(P(t0, e), P(t1, e), I(t1, e), I(t0, e), s.dir(-Math.sin(a) * e, Math.cos(a) * e)); s.plain.quad(P(t0, -0.32), P(t0, 0.32), P(t1, 0.32), P(t1, -0.32), s.dir(Math.cos(a), Math.sin(a))); } }
  s.cone(x, z, 1.1, 0.8, -2, 40, 8, D); for (const y of [12, 24, 36, 48]) s.cone(x, z, 1.9 * (1 - y / 70) + 0.5, 1.9 * (1 - y / 70) + 0.5, y, y + 0.5, 8, D); s.cone(x, z, 0.35, 0.06, 61, 69, 6, '#8fa79a'); s.bar(x, z, 66, 0.9, 0.2, 0.12, '#8fa79a');
}

// Monuments de Nancy modélisés à la main : place Stanislas, arc Héré, place de la Carrière, rue Saint-Jean, place Carnot, cours Léopold,
// Pépinière, parc Sainte-Marie, Nancy Thermal, campus Artem. Emprises et hauteurs : IGN ; façades d'après des photos de rue libres (Panoramax).
import { C, Site, type Pt } from './landmarks';
import { church } from './metz';
import { onSaintJean, PLANS, soilAt } from './nancydata';
import { KZ, kxAt } from './real';

const EUVILLE = '#e6dcc6', EUV2 = '#d3c7ad', ZINC = '#8f979c', SLATE = '#5a6067', GOLD = '#d9a93a', IRON = '#1f2422', GLASS = '#43525d', BRONZE = '#2f4038', GREEN = '#7fae97';
type Out = Pt;
/** Points au bord du parcours : un tous les `every` échantillons de 8 m, à `off` m de l'axe, d'un côté puis de l'autre (ou toujours du même). */
export type Path = (every: number, off: number, same?: boolean) => Pt[];
interface Ground { y: (x: number, z: number) => number; route: (x: number, z: number) => number }

/** Repère d'un mur : t le long du mur (m), y en hauteur, d vers l'extérieur. */
export class Wall {
  readonly L: number; readonly t: Pt; readonly N: [number, number, number];
  constructor(readonly s: Site, readonly a: Pt, readonly b: Pt, readonly o: Out) { this.L = Math.hypot(b[0] - a[0], b[1] - a[1]); this.t = [(b[0] - a[0]) / this.L, (b[1] - a[1]) / this.L]; this.N = s.dir(o[0], o[1]); }
  p(t: number, y: number, d = 0) { return this.s.p(this.a[0] + this.t[0] * t + this.o[0] * d, this.a[1] + this.t[1] * t + this.o[1] * d, y); }
  /** panneau plat */
  pane(t0: number, t1: number, y0: number, y1: number, d: number, col: string, k = 1) { this.s.plain.color(col, k).quad(this.p(t0, y0, d), this.p(t1, y0, d), this.p(t1, y1, d), this.p(t0, y1, d), this.N); }
  /** bandeau en saillie, avec son dessus et son dessous */
  band(t0: number, t1: number, y0: number, y1: number, d: number, col: string) {
    this.pane(t0, t1, y0, y1, d, col); const q = this.s.plain;
    q.color(col, 1.04).quad(this.p(t0, y1, 0), this.p(t1, y1, 0), this.p(t1, y1, d), this.p(t0, y1, d), [0, 1, 0]); q.color(col, 0.6).quad(this.p(t0, y0, 0), this.p(t1, y0, 0), this.p(t1, y0, d), this.p(t0, y0, d), [0, -1, 0]);
    for (const [t, k] of [[t0, -1], [t1, 1]]) q.color(col, 0.85).quad(this.p(t, y0, 0), this.p(t, y0, d), this.p(t, y1, d), this.p(t, y1, 0), this.s.dir(this.t[0] * k, this.t[1] * k));
  }
  /** fenêtre : encadrement, vitrage, croisée ; rise > 0 : arc au-dessus de la naissance (rise = demi-largeur : plein cintre) */
  win(c: number, w: number, y0: number, spring: number, rise: number, frame: string, glass = GLASS, sash = '#e9e6dc') {
    const r = w / 2, e = 0.24, n = rise ? 8 : 1, top = (f: number) => spring + rise * Math.sqrt(Math.max(0, 1 - f * f));
    this.pane(c - r - e, c - r, y0 - 0.15, spring, 0.12, frame, 1.06); this.pane(c + r, c + r + e, y0 - 0.15, spring, 0.12, frame, 1.06); this.pane(c - r, c + r, y0, spring, 0.04, glass);
    if (rise) for (let i = 0; i < n; i++) {
      const f = -Math.cos((i / n) * Math.PI), g = -Math.cos(((i + 1) / n) * Math.PI), q = this.s.plain, X = 1 + e / r;
      q.color(glass).quad(this.p(c + f * r, spring, 0.04), this.p(c + g * r, spring, 0.04), this.p(c + g * r, top(g), 0.04), this.p(c + f * r, top(f), 0.04), this.N);
      q.color(frame, 1.06).quad(this.p(c + f * r, top(f), 0.12), this.p(c + g * r, top(g), 0.12), this.p(c + g * r * X, top(g) + e, 0.12), this.p(c + f * r * X, top(f) + e, 0.12), this.N);
    } else this.pane(c - r - e, c + r + e, spring, spring + e, 0.14, frame, 1.06);
    this.pane(c - 0.05, c + 0.05, y0, spring + rise, 0.07, sash); for (let y = y0 + 0.9; y < spring; y += 0.9) this.pane(c - r, c + r, y, y + 0.05, 0.06, sash);
  }
  /** garde-corps en fer forgé doré */
  rail(c: number, w: number, y: number, gold = GOLD) {
    this.band(c - w / 2, c + w / 2, y - 0.16, y, 0.55, EUV2); const q = this.s.plain;
    for (let t = c - w / 2; t <= c + w / 2 + 0.01; t += 0.24) q.color(IRON).quad(this.p(t - 0.025, y, 0.5), this.p(t + 0.025, y, 0.5), this.p(t + 0.025, y + 0.9, 0.5), this.p(t - 0.025, y + 0.9, 0.5), this.N);
    this.pane(c - w / 2, c + w / 2, y + 0.88, y + 0.95, 0.51, IRON); this.pane(c - w * 0.2, c + w * 0.2, y + 0.32, y + 0.62, 0.52, gold);
  }
}
/** Balustrade de pierre, avec un vase à chaque travée. */
function balustrade(w: Wall, y: number, step: number, col: string, d = 0.1, vase = true) {
  const n = Math.max(1, Math.round(w.L / step));
  w.pane(0, w.L, y, y + 0.22, d + 0.1, col); w.pane(0, w.L, y + 0.86, y + 1.04, d + 0.1, col); w.s.plain.color(col, 1.05).quad(w.p(0, y + 1.04, d + 0.1), w.p(w.L, y + 1.04, d + 0.1), w.p(w.L, y + 1.04, d - 0.25), w.p(0, y + 1.04, d - 0.25), [0, 1, 0]);
  for (let t = 0.3; t < w.L; t += 0.42) w.pane(t - 0.09, t + 0.09, y + 0.2, y + 0.88, d, col, 0.94);
  for (let i = 0; i <= n; i++) { const t = (i / n) * w.L, u = w.a[0] + w.t[0] * t, v = w.a[1] + w.t[1] * t; w.s.bar(u, v, y, 0.4, 1.2, 0.4, col); if (vase) urn(w.s, u, v, y + 1.2, 1, EUV2); }
}
function urn(s: Site, u: number, v: number, y: number, k: number, col: string) { s.cone(u, v, 0.2 * k, 0.12 * k, y, y + 0.35 * k, 7, col); s.cone(u, v, 0.14 * k, 0.46 * k, y + 0.35 * k, y + 0.9 * k, 7, col); s.cone(u, v, 0.46 * k, 0.34 * k, y + 0.9 * k, y + 1.15 * k, 7, col); s.cone(u, v, 0.26 * k, 0.05 * k, y + 1.15 * k, y + 1.75 * k, 7, col); }
/** Côtés d'un contour (u, v), avec la normale vers l'extérieur. */
export function edges(r: Pt[]): { a: Pt; b: Pt; o: Out; l: number }[] {
  let A = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; A += p[0] * q[1] - q[0] * p[1]; }); const k = A > 0 ? 1 : -1;
  return r.map((a, i) => { const b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { a, b, l, o: [(k * (b[1] - a[1])) / l, (-k * (b[0] - a[0])) / l] as Out }; });
}
export const inset = (r: Pt[], d: number): Pt[] => { const E = edges(r), n = r.length; return r.map((p, i) => { const e = E[(i + n - 1) % n].o, f = E[i].o, k = 1 + e[0] * f[0] + e[1] * f[1]; const q = d / Math.max(0.35, k); return [p[0] - (e[0] + f[0]) * q, p[1] - (e[1] + f[1]) * q]; }); };
/** Toit à brisis : pente raide puis dessus presque plat. */
function mansard(s: Site, r: Pt[], y: number, h: number, d: number, col: string, flat = ZINC) {
  const q = inset(r, d); r.forEach((a, i) => { const j = (i + 1) % r.length, o = edges(r)[i].o; s.plain.color(col, 0.92 + 0.08 * (i % 2)).quad(s.p(...a, y), s.p(...r[j], y), s.p(...q[j], y + h), s.p(...q[i], y + h), s.dir(o[0] * h, o[1] * h, d)); }); s.poly(q, y + h, flat);
}

/** Façade d'Emmanuel Héré : rez-de-chaussée à arcades, étage noble à hautes baies et balcons, attique, pilastres, balustrade à vases. */
function here(s: Site, a: Pt, b: Pt, o: Out, H: number, rich = true) {
  const w = new Wall(s, a, b, o), n = Math.max(1, Math.round(w.L / 4.4)), m = w.L / n, g = H * 0.29, u1 = H * 0.36, u2 = H * 0.6, u3 = H * 0.72;
  s.wall(a, b, -3, H, C.blank, EUVILLE, Math.max(1, Math.round(w.L / 7)), o);
  if (w.L < 3) { balustrade(w, H, 4.4, EUVILLE); return; }
  for (let y = 0.6; y < g; y += 0.62) w.pane(0, w.L, y, y + 0.07, 0.03, EUV2, 0.72); // refends
  w.band(0, w.L, g + 0.1, g + 0.5, 0.35, EUV2); w.band(0, w.L, H - 1.5, H - 1.1, 0.35, EUV2); w.band(0, w.L, H - 0.5, H, 0.75, EUVILLE);
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * m; w.win(c, Math.min(2, m * 0.5), 0.2, g - 1.5, Math.min(1, m * 0.25), EUV2);
    w.win(c, Math.min(1.8, m * 0.46), u1, u2 - 0.4, Math.min(0.9, m * 0.23), EUV2); if (rich) w.rail(c, Math.min(2.9, m * 0.72), g + 0.5);
    w.win(c, Math.min(1.5, m * 0.4), u3, u3 + (H - u3) * 0.42, 0.3, EUV2);
  }
  for (let i = 0; i <= n; i++) { const t = Math.min(w.L - 0.45, Math.max(0.45, i * m)); w.band(t - 0.42, t + 0.42, g + 0.5, H - 2.3, 0.22, '#ece3d0'); w.band(t - 0.6, t + 0.6, H - 2.3, H - 1.5, 0.34, '#efe7d6'); }
  balustrade(w, H, m, EUVILLE);
}
function pavilion(s: Site, r: Pt[], H: number, roof = ZINC) { for (const e of edges(r)) here(s, e.a, e.b, e.o, H, e.l > 8); s.poly(inset(r, 0.3), H + 0.1, ZINC); mansard(s, inset(r, 2.4), H + 0.1, 2.6, 3.4, roof); }

/** Silhouette de bronze sur son socle : jambes, manteau, buste, tête, bras tendu. */
function statue(s: Site, u: number, v: number, y: number, h: number, col: string, arm = 1) {
  const k = h / 5; s.cone(u, v, 0.95 * k, 0.62 * k, y, y + 2.6 * k, 9, col); s.cone(u, v, 0.62 * k, 0.8 * k, y + 2.6 * k, y + 3.7 * k, 9, col); s.cone(u, v, 0.8 * k, 0.26 * k, y + 3.7 * k, y + 4.15 * k, 9, col);
  s.cone(u, v, 0.24 * k, 0.36 * k, y + 4.1 * k, y + 4.5 * k, 8, col); s.cone(u, v, 0.36 * k, 0.12 * k, y + 4.5 * k, y + 5 * k, 8, col); if (arm) s.strut([u, v, y + 3.5 * k], [u + 1.5 * k * arm, v - 0.5 * k, y + 3.7 * k], 0.15 * k, 0.32 * k, col);
}

/** Grille de Jean Lamour : portique de fer noir et or. */
function lamour(s: Site, a: Pt, b: Pt, o: Out, fountain?: string) {
  const w = new Wall(s, a, b, o), n = 5, m = w.L / n;
  for (let i = 0; i <= n; i++) {
    const t = i * m, u = a[0] + w.t[0] * t, v = a[1] + w.t[1] * t, big = i === 2 || i === 3, h = big ? 9.5 : 7.4;
    s.bar(u, v, -0.5, 0.45, 1.3, 0.45, EUV2); for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) s.bar(u + x, v + z, 0.8, 0.06, h - 0.8, 0.06, IRON);
    for (let y = 1.6; y < h; y += 1.3) s.bar(u, v, y, 0.36, 0.1, 0.36, y % 2.6 < 1.3 ? GOLD : IRON); s.bar(u, v, h, 0.5, 0.25, 0.5, GOLD); s.cone(u, v, 0.42, 0.05, h + 0.2, h + 1.6, 6, GOLD);
  }
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * m, big = i === 2, h = big ? 7.6 : 5.6, W = m * 0.42;
    for (const y of [0.4, 2.2, h]) for (const d of [0, 0.08]) w.pane(c - W, c + W, y, y + 0.12, d, d ? GOLD : IRON);
    for (let t = c - W; t <= c + W; t += 0.28) for (const d of [-0.02, 0.02]) w.pane(t - 0.03, t + 0.03, 0, h, d, IRON);
    // couronnement : volutes dorées en éventail
    for (let j = 0; j < 9; j++) { const f = (j / 8) * Math.PI, r = big ? 2 : 1.3, A: [number, number, number] = [a[0] + w.t[0] * c, a[1] + w.t[1] * c, h], B: [number, number, number] = [a[0] + w.t[0] * (c - Math.cos(f) * r), a[1] + w.t[1] * (c - Math.cos(f) * r), h + Math.sin(f) * r + 0.1]; if (Math.hypot(B[0] - A[0], B[1] - A[1]) > 0.05) s.strut(A, B, 0.05, 0.16, j % 2 ? GOLD : IRON); }
    for (const t of [c - W * 0.6, c, c + W * 0.6]) w.pane(t - 0.28, t + 0.28, 2.5, 3.1, 0.06, GOLD);
  }
  if (fountain) { // fontaine de plomb sous l'arche centrale : vasque, rocaille et dieu marin
    const c: Pt = [(a[0] + b[0]) / 2 + o[0] * 2.4, (a[1] + b[1]) / 2 + o[1] * 2.4]; s.cone(...c, 3.6, 3.6, -0.6, 0.7, 14, EUV2); s.cone(...c, 3.3, 3.3, 0.5, 0.6, 14, '#7fb0bd'); s.cone(...c, 3.3, 0.1, 0.6, 0.62, 14, '#8fc0cc');
    s.cone(...c, 1.7, 0.8, 0.4, 2.4, 7, '#6f7a78'); statue(s, ...c, 2.3, 2.9, fountain); for (const e of [-1.5, 1.5]) s.cone(c[0] + w.t[0] * e, c[1] + w.t[1] * e, 0.5, 0.1, 0.6, 1.9, 6, '#6f7a78');
  }
}

export function stanislas(s: Site, g: Ground) {
  const P = PLANS.stan.rings, y0 = (u: number, v: number) => { const c = s.p(u, v, 0); return g.y(c[0], c[2]) - s.y; };
  // hôtel de ville : 98 m de façade, avant-corps central à fronton
  const box: Pt[] = [[-54, 48.1], [42.4, 48.1], [42.4, 97.5], [-54, 97.5]];
  pavilion(s, box, 19, GREEN);
  here(s, [-18, 46.9], [6.4, 46.9], [0, -1], 19); for (const u of [-18, 6.4]) s.wall([u, 46.9], [u, 48.2], -3, 19, C.blank, EUVILLE, 1, [u < -6 ? -1 : 1, 0]);
  const c = -5.8; s.tri(s.p(-18.4, 46.2, 19.1), s.p(6.8, 46.2, 19.1), s.p(c, 46.2, 23.6), s.dir(0, -1), '#efe6d3'); for (const e of [-1, 1]) s.plain.color(EUV2).quad(s.p(c + e * 12.8, 45.8, 19.1), s.p(c, 45.8, 23.9), s.p(c, 50, 23.9), s.p(c + e * 12.8, 50, 19.1), s.dir(e * 0.35, 0, 1));
  s.block(c - 1.9, c + 1.9, 45.9, 48, 22.4, 26.2, EUVILLE); clock(s, c, 45.8, 24.4, 1.25); s.cone(c, 47, 1.5, 0.3, 26.2, 27.4, 10, EUV2); s.bar(c, 47, 27.3, 0.05, 4, 0.05, '#ddd'); ['#2b4a9b', '#f5f5f2', '#d2313a'].forEach((f, i) => s.bar(c + 0.4 + i * 0.65, 47, 29.8, 0.33, 1.35, 0.03, f));
  for (const e of [-9, 9]) statue(s, c + e, 47, 20.4, 3.4, EUV2);
  // quatre pavillons : Opéra, Grand Hôtel, musée des Beaux-Arts, pavillon Jacquet
  pavilion(s, [[55.6, -33.6], [55.6, -4], [84, -4], [84, -33.6]], 19); pavilion(s, P.hotel, 19); pavilion(s, [[-61, -37], [-61, -8.2], [-77, -8.2], [-77, -37]], 19); pavilion(s, P.jacquet, 19);
  const plain = (r: Pt[], H: number, rise: number) => { for (const e of edges(r)) { const w = new Wall(s, e.a, e.b, e.o), n = Math.max(1, Math.round(e.l / 4.2)), fl = Math.max(1, Math.round(H / 4)); s.wall(e.a, e.b, -3, H, C.blank, EUVILLE, Math.max(1, Math.round(e.l / 7)), e.o); if (e.l > 3) for (let f = 0; f < fl; f++) for (let i = 0; i < n; i++) w.win(((i + 0.5) * e.l) / n, 1.3, f * (H / fl) + 0.9, f * (H / fl) + H / fl - 1.1, 0.25, EUV2); w.band(0, e.l, H - 0.4, H, 0.4, EUV2); } mansard(s, r, H, rise, 2.6, SLATE); };
  plain(P.opera.filter((p) => p[0] > 60).concat([[84, -32], [84, -5]] as Pt[]).sort((p, q) => Math.atan2(p[1] + 18, p[0] - 115) - Math.atan2(q[1] + 18, q[0] - 115)), 17, 3.4); plain(P.hotel2, 15.5, 2.6);
  plain([[-77, -34], [-77, -19.6], [-114, -21], [-113, -53], [-94, -52], [-94, -34]], 13.5, 0.6);
  // basses faces, de part et d'autre de la rue Héré : un seul étage, arcades et balustrade
  for (const r of [[[-41, -48.6], [-6.4, -48.6], [-6.4, -93], [-41, -93]], [[8, -48.2], [44.4, -48.2], [44.4, -92], [8, -92]]] as Pt[][]) {
    for (const q of edges(r)) { const w = new Wall(s, q.a, q.b, q.o), n = Math.round(q.l / 4.2), m = q.l / n; s.wall(q.a, q.b, -3, 8.7, C.blank, EUVILLE, Math.round(q.l / 7), q.o); for (let i = 0; i < n; i++) { const t = (i + 0.5) * m; w.win(t, 2.3, 0.2, 3.7, 1.15, EUV2); w.win(t, 1.5, 6.1, 7.2, 0.25, EUV2); w.band(t + m / 2 - 0.4, t + m / 2 + 0.4, 0, 7.9, 0.2, '#ece3d0'); } w.band(0, q.l, 5.3, 5.6, 0.3, EUV2); w.band(0, q.l, 8.2, 8.7, 0.6, EUVILLE); balustrade(w, 8.7, m, EUVILLE); }
    mansard(s, inset(r, 1), 8.6, 2.2, 4, ZINC);
  }
  // grilles d'or aux quatre angles, fontaines de Neptune et d'Amphitrite au nord
  lamour(s, [-60.5, -40], [-43, -50.5], [0.5, 0.86], '#3d4f49'); lamour(s, [46.5, -49.5], [56, -36], [-0.82, 0.57], '#3d4f49');
  lamour(s, [-63, 40], [-56, 47], [0.7, -0.7]); lamour(s, [53, 43], [45, 48], [-0.53, -0.85]);
  // statue de Stanislas sur son emmarchement
  const U = -1, W = 1; for (let i = 0; i < 4; i++) s.cone(U, W, 6.4 - i * 0.7, 6.4 - i * 0.7, y0(U, W) - 0.6 + (i ? 0.6 + (i - 1) * 0.17 : 0), y0(U, W) + 0.17 * (i + 1), 8, i % 2 ? '#e7e1d2' : '#d8d1c0', 0.39);
  const b = y0(U, W) + 0.68; s.block(U - 1.7, U + 1.7, W - 1.7, W + 1.7, b, b + 0.9, '#e2ddd0'); s.block(U - 1.3, U + 1.3, W - 1.3, W + 1.3, b + 0.9, b + 4.4, '#efebe0'); s.block(U - 1.65, U + 1.65, W - 1.65, W + 1.65, b + 4.4, b + 4.9, '#e2ddd0'); statue(s, U, W, b + 4.9, 5.2, BRONZE);
  // lanternes
  for (const [u, v] of [[-30, 38], [20, 38], [-48, -4], [44, -4], [-24, -38], [22, -38]] as Pt[]) lamp(s, u, v, y0(u, v), true);
  // terrasses de cafés, le long des pavillons ouest
  for (let i = 0; i < 12; i++) { const u = -52 + (i % 2) * 4.2, v = -30 + Math.floor(i / 2) * 5, y = y0(u, v); s.bar(u, v, y, 0.05, 2.5, 0.05, '#777'); s.cone(u, v, 2.7, 0.1, y + 2.3, y + 3, 4, '#f6f3ea', 0.785); for (const e of [-1, 1]) s.bar(u + e, v, y, 0.4, 0.74, 0.4, '#7d5b3f'); }
}
function clock(s: Site, u: number, v: number, y: number, r: number) { for (const [q, col, d] of [[r, GOLD, 0.03], [r * 0.86, '#f6f1e2', 0.06]] as [number, string, number][]) for (let i = 0; i < 18; i++) { const P = (a: number, l: number) => s.p(u + Math.cos(a) * l, v - d, y + Math.sin(a) * l), a = (i / 18) * 6.2832, b = ((i + 1) / 18) * 6.2832; s.tri(P(0, 0), P(a, q), P(b, q), s.dir(0, -1), col); } s.bar(u, v - 0.1, y, 0.05, r * 0.7, 0.03, '#222'); s.bar(u + r * 0.22, v - 0.1, y - 0.05, r * 0.24, 0.1, 0.03, '#222'); }
function lamp(s: Site, u: number, v: number, y: number, gold = false) { s.cone(u, v, 0.28, 0.12, y, y + 0.9, 8, IRON); s.cone(u, v, 0.09, 0.06, y + 0.9, y + 4, 6, IRON); if (gold) s.cone(u, v, 0.16, 0.16, y + 3, y + 3.15, 6, GOLD); s.cone(u, v, 0.14, 0.26, y + 4, y + 4.6, 4, '#fff2cf', 0.785); s.cone(u, v, 0.32, 0.04, y + 4.6, y + 4.95, 4, gold ? GOLD : IRON, 0.785); }

/** Baie en plein cintre percée dans un mur épais (v0 → v1), et ses piédroits. */
function arch(s: Site, u0: number, u1: number, v0: number, v1: number, spring: number, top: number, col: string, y0 = -1) {
  const c = (u0 + u1) / 2, r = (u1 - u0) / 2, n = 12, at = (i: number): Pt => [c - Math.cos((i / n) * Math.PI) * r, spring + Math.sin((i / n) * Math.PI) * r];
  for (let i = 0; i < n; i++) { const [a, ya] = at(i), [b, yb] = at(i + 1); for (const [v, k] of [[v0, -1], [v1, 1]]) { s.plain.color(col).quad(s.p(a, v, ya), s.p(b, v, yb), s.p(b, v, top), s.p(a, v, top), s.dir(0, k)); s.plain.color(EUV2).quad(s.p(c + (a - c) * 1.13, v + k * 0.1, spring + (ya - spring) * 1.13), s.p(c + (b - c) * 1.13, v + k * 0.1, spring + (yb - spring) * 1.13), s.p(b, v + k * 0.1, yb), s.p(a, v + k * 0.1, ya), s.dir(0, k)); } s.plain.color(col, 0.68).quad(s.p(a, v0, ya), s.p(b, v0, yb), s.p(b, v1, yb), s.p(a, v1, ya), [0, -1, 0]); }
  s.wall([u0, v0], [u0, v1], y0, spring, C.blank, col, 1, [1, 0]); s.wall([u1, v0], [u1, v1], y0, spring, C.blank, col, 1, [-1, 0]);
}
/** Arc de triomphe à trois passages : gates = [centre, largeur, naissance], colonnes entre les passages, attique. */
function triumph(s: Site, U0: number, U1: number, v0: number, v1: number, gates: [number, number, number][], H: number, attic: [number, number, number], col: string, cols: number[], relief = EUV2) {
  let u = U0; for (const [c, w, sp] of gates) { for (const [v, k] of [[v0, -1], [v1, 1]]) s.wall([u, v], [c - w / 2, v], -2, H, C.blank, col, 1, [0, k]); arch(s, c - w / 2, c + w / 2, v0, v1, sp, H, col); u = c + w / 2; }
  for (const [v, k] of [[v0, -1], [v1, 1]]) {
    s.wall([u, v], [U1, v], -2, H, C.blank, col, 1, [0, k]); const w = new Wall(s, [U0, v], [U1, v], [0, k]); w.band(0, w.L, H - 1.6, H - 1.1, 0.5, relief); w.band(0, w.L, H - 0.5, H, 0.95, col);
    for (const q of cols) { s.bar(q, v + k * 0.55, -0.5, 0.75, 1.9, 0.6, col); s.cone(q, v + k * 0.6, 0.5, 0.42, 1.4, H - 2.4, 12, '#efe6d2'); s.cone(q, v + k * 0.6, 0.44, 0.68, H - 2.4, H - 1.6, 8, relief); }
    const [a, b, h] = attic; s.wall([a, v], [b, v], H, H + h, C.blank, col, 2, [0, k]); const x = new Wall(s, [a, v], [b, v], [0, k]); x.band(0, x.L, H + h - 0.4, H + h, 0.4, col); x.band(x.L * 0.28, x.L * 0.72, H + 0.5, H + h - 0.8, 0.12, relief);
    for (const [c, w2, sp] of gates) if (sp < H * 0.45) w.band(c - U0 - w2 * 0.45, c - U0 + w2 * 0.45, sp + w2 / 2 + 1, sp + w2 / 2 + 2.6, 0.14, relief);
  }
  for (const [x, k] of [[U0, -1], [U1, 1]]) s.wall([x, v0], [x, v1], -2, H, C.blank, col, 1, [k, 0]); for (const [x, k] of [[attic[0], -1], [attic[1], 1]]) s.wall([x, v0], [x, v1], H, H + attic[2], C.blank, col, 1, [k, 0]);
  s.poly([[U0, v0], [U1, v0], [U1, v1], [U0, v1]], H + 0.01, ZINC); s.poly([[attic[0], v0], [attic[1], v0], [attic[1], v1], [attic[0], v1]], H + attic[2], ZINC);
}

/** Arc Héré : trois arches entre la rue Héré et la place de la Carrière, deux ailes en portique. */
export function arcHere(s: Site) {
  const E = EUVILLE; triumph(s, -11, 11, -5, 5, [[-7.4, 3, 3.1], [0, 6.6, 5.2], [7.4, 3, 3.1]], 11, [-7.5, 7.5, 3.2], E, [-10.2, -4.6, 4.6, 10.2]);
  for (const q of [-9.6, 9.6]) for (const v of [-4.6, 4.6]) statue(s, q, v, 11, 2.6, EUV2, 0);
  statue(s, 0, -4, 14.2, 2.8, GOLD); for (const e of [-3.4, 3.4]) statue(s, e, -4, 14.2, 2, EUV2, 0);
  for (const k of [-1, 1]) { const a = k * 11, b = k * 32; for (const [v, o] of [[-6.2, -1], [6.2, 1]]) { const w = new Wall(s, [Math.min(a, b), v], [Math.max(a, b), v], [0, o]), n = 5, m = w.L / n; s.wall(w.a, w.b, -2, 7.4, C.blank, E, 3, [0, o]); for (let i = 0; i < n; i++) w.win((i + 0.5) * m, 2.4, 0.1, 3.7, 1.2, EUV2, '#3a3f42'); for (let i = 0; i <= n; i++) { const t = Math.min(w.L - 0.4, Math.max(0.4, i * m)); w.band(t - 0.36, t + 0.36, 0, 6.6, 0.26, '#ece3d0'); } w.band(0, w.L, 6.9, 7.4, 0.6, E); balustrade(w, 7.4, m, E); } s.wall([b, -6.2], [b, 6.2], -2, 7.4, C.blank, E, 2, [k, 0]); s.poly([[a, -6.2], [b, -6.2], [b, 6.2], [a, 6.2]], 7.5, '#b9b5aa'); }
}

/** Place de la Carrière et palais du Gouverneur : murets à vases, hémicycles à colonnes, long palais à colonnade. */
export function carriere(s: Site, g: Ground) {
  const y = (u: number, v: number) => { const c = s.p(u, v, 0); return g.y(c[0], c[2]) - s.y; }, far = (u: number, v: number) => { const c = s.p(u, v, 0); return g.route(c[0], c[2]); };
  const u0 = -62, u1 = -9.6, f = -0.4, c = (u0 + u1) / 2, H = 14.2, w = new Wall(s, [u0, f], [u1, f], [0, 1]), n = 13, m = w.L / n;
  s.block(u0, u1, -17, f, -2, H, EUVILLE, C.blank, 6); mansard(s, [[u0, -17], [u1, -17], [u1, f], [u0, f]], H, 3.6, 3, SLATE);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) * m; w.win(t, 2, 0.1, 3.7, 1, EUV2); w.win(t, 1.7, 6.6, 9.2, 0.85, EUV2); w.win(t, 1.3, 11, 12.2, 0.2, EUV2); w.rail(t, 2.6, 5.9, IRON); }
  w.band(0, w.L, 5.3, 5.8, 1.4, EUV2); w.band(0, w.L, H - 0.5, H, 0.7, EUVILLE); balustrade(w, H, m, EUVILLE);
  for (let i = 0; i <= n; i++) { const t = i * m; s.cone(u0 + t, f + 1.1, 0.38, 0.33, -0.5, 5.3, 10, '#efe6d2'); w.band(Math.max(0, t - 0.35), Math.min(w.L, t + 0.35), 5.9, H - 1, 0.2, '#ece3d0'); }
  // hémicycles : colonnade ionique ouverte, bustes entre les colonnes
  for (const k of [-1, 1]) {
    const cx = c + k * 26, R = 19, N = 16; let last: Pt | undefined;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI, u = cx + k * Math.sin(a) * R, v = f + 19 - Math.cos(a) * 19, q: Pt = [u, v], h = y(u, v); if (far(u, v) < 5.5) { last = undefined; continue; }
      s.bar(u, v, h - 0.5, 0.55, 1, 0.55, EUV2); s.cone(u, v, 0.36, 0.31, h + 0.5, h + 5.2, 10, '#efe6d2'); s.cone(u, v, 0.34, 0.55, h + 5, h + 5.4, 8, EUV2);
      if (last) { const l = Math.hypot(u - last[0], v - last[1]), o: Out = [(v - last[1]) / l, -(u - last[0]) / l]; for (const e of [-1, 1]) { const x = new Wall(s, last, q, [o[0] * e, o[1] * e]); x.pane(0, l, h + 5.4, h + 6.6, 0.45, EUVILLE); x.pane(0, l, h + 6.4, h + 6.7, 0.6, EUV2); } s.plain.color(EUV2).quad(s.p(last[0] - o[0] * 0.6, last[1] - o[1] * 0.6, h + 6.7), s.p(u - o[0] * 0.6, v - o[1] * 0.6, h + 6.7), s.p(u + o[0] * 0.6, v + o[1] * 0.6, h + 6.7), s.p(last[0] + o[0] * 0.6, last[1] + o[1] * 0.6, h + 6.7), [0, 1, 0]); if (i % 2) urn(s, u, v, h + 6.7, 1.1, EUV2); }
      last = q;
    }
  }
  // terre-plein central : murets de pierre et vases, comme sur la place
  for (const [a, b] of [[[-49, 60], [-46.5, 196]], [[-24, 60], [-20.5, 196]]] as [Pt, Pt][]) for (let i = 0; i < 34; i++) {
    const P = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p = P(i / 34), q = P((i + 0.96) / 34), M = P((i + 0.5) / 34), h = y(...M); if (far(...M) < 4.6) continue;
    for (const o of [-1, 1]) s.wall(p, q, h - 0.6, h + 0.95, C.blank, EUV2, 1, [o, 0]); s.bar(...M, h + 0.95, 0.3, 0.14, 2.1, EUVILLE); if (i % 4 === 0) { s.bar(...p, h - 0.4, 0.55, 2, 0.55, EUVILLE); urn(s, ...p, h + 1.6, 1.25, EUV2); }
  }
}

/** Porte Désilles, au bout du cours Léopold : un grand passage, deux petits, colonnes ioniques. */
export function desilles(s: Site) { triumph(s, -8, 8, -1.9, 1.9, [[-5.6, 2, 2.9], [0, 4.4, 4.9], [5.6, 2, 2.9]], 9.8, [-6.4, 6.4, 2.6], EUVILLE, [-7.3, -3.4, 3.4, 7.3]); for (const e of [-5, 5]) statue(s, e, 0, 12.4, 1.6, EUV2, 0); ['#2b4a9b', '#f5f5f2', '#d2313a'].forEach((f, i) => s.bar(-0.5 + i * 0.5, -2.6, 8, 0.25, 1.1, 0.03, f)); }
/** Porte Sainte-Catherine : colonnes doriques, trophées sur l'attique. */
export function catherine(s: Site) { triumph(s, -7, 7, -1.8, 1.8, [[-4.7, 1.9, 2.5], [0, 4, 4.6], [4.7, 1.9, 2.5]], 9.2, [-6.7, 6.7, 1.8], '#e2d5b8', [-6.3, -3, 3, 6.3]); for (const e of [-4.6, 4.6]) { s.cone(e, 0, 1.6, 0.4, 11, 12.5, 7, EUV2); s.strut([e - 1.6, 0, 11.2], [e + 1.4, 0, 12.6], 0.1, 0.3, EUV2); } }

/** Obélisque de la place Carnot, bronzes au pied. Faculté de droit au sud, statue du général Drouot sur le cours Léopold. */
export function carnot(s: Site, g: Ground) {
  const y = (u: number, v: number) => { const c = s.p(u, v, 0); return g.y(c[0], c[2]) - s.y; }, R = '#a89488', h = y(0, 0);
  for (let i = 0; i < 3; i++) s.block(-4.2 + i * 0.6, 4.2 - i * 0.6, -4.2 + i * 0.6, 4.2 - i * 0.6, h - 1 + i * 0.25, h + 0.25 * (i + 1), '#c9c2b6'); s.block(-2, 2, -2, 2, h + 0.7, h + 4.4, R); s.block(-2.3, 2.3, -2.3, 2.3, h + 4.4, h + 4.8, '#b9a79b');
  s.cone(0, 0, 2.05, 1.2, h + 4.8, h + 21.5, 4, R, 0.785); s.cone(0, 0, 1.2, 0.03, h + 21.5, h + 23.6, 4, '#b9a79b', 0.785); statue(s, 0, -2.7, h + 0.9, 3, BRONZE); s.bar(0, -2.04, h + 5.6, 0.7, 1.4, 0.06, BRONZE);
  // palais de l'Université : façade de pierre, frontons et arcades
  const D = PLANS.carnot.rings.droit, H = 17;
  for (const e of edges(D)) {
    const w = new Wall(s, e.a, e.b, e.o), n = Math.max(1, Math.round(e.l / 4.4)), m = e.l / n; s.wall(e.a, e.b, -4, H, C.blank, EUVILLE, Math.max(1, Math.round(e.l / 7)), e.o); if (e.l < 3) continue;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) * m; w.win(t, 1.9, 0.6, 3.6, 0.95, EUV2); w.win(t, 1.6, 6.6, 9.6, 0, EUV2); w.win(t, 1.3, 12.4, 14.4, 0, EUV2); }
    w.band(0, e.l, 5.3, 5.8, 0.3, EUV2); w.band(0, e.l, H - 0.7, H, 0.7, EUVILLE); if (e.l > 40) { const c = e.l / 2; for (const q of [-6.6, -2.2, 2.2, 6.6]) w.band(c + q - 0.5, c + q + 0.5, 5.8, H - 0.8, 0.5, '#efe6d2'); const A = (t: number, h2: number, d: number) => w.p(c + t, h2, d); s.plain.color('#efe6d2').tri(A(-8, H, 0.7), A(8, H, 0.7), A(0, H + 3.4, 0.7), w.N); }
  }
  s.poly(D, H, ZINC); mansard(s, inset(D, 0.6), H, 2.6, 3, SLATE);
  // Drouot, au milieu du cours
  const [a, b]: Pt = [-2.4, -157]; const q = y(a, b); for (let i = 0; i < 2; i++) s.block(a - 2.6 + i * 0.6, a + 2.6 - i * 0.6, b - 2.6 + i * 0.6, b + 2.6 - i * 0.6, q - 1 + i * 0.3, q + 0.3 * (i + 1), '#cbc5b8'); s.block(a - 1.2, a + 1.2, b - 1.2, b + 1.2, q + 0.6, q + 4, '#d9d3c6'); s.block(a - 1.5, a + 1.5, b - 1.5, b + 1.5, q + 4, q + 4.35, '#cbc5b8'); statue(s, a, b, q + 4.35, 3.8, BRONZE);
}

/** Kiosque à musique : pans, colonnettes de fonte, toit à lambrequin et lanternon. */
export function kiosque(s: Site, cu: number, cv: number, r: number, n: number, y: number, h: number, iron: string, roof: string, base: string) {
  s.cone(cu, cv, r, r, y - 1, y + 1.1, n, base, 0.39); s.cone(cu, cv, r, 0.1, y + 1.1, y + 1.12, n, '#b8ab93', 0.39);
  for (let i = 0; i < n; i++) {
    const a = 0.39 + (i / n) * 6.2832, b = 0.39 + ((i + 1) / n) * 6.2832, k = r * 0.94, A: Pt = [cu + Math.cos(a) * k, cv + Math.sin(a) * k], B: Pt = [cu + Math.cos(b) * k, cv + Math.sin(b) * k]; s.cone(...A, 0.12, 0.08, y + 1.1, y + h, 8, iron); s.cone(...A, 0.1, 0.34, y + h - 0.6, y + h, 6, iron);
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]), o: Out = [Math.cos((a + b) / 2), Math.sin((a + b) / 2)], w = new Wall(s, A, B, o);
    w.pane(0, l, y + h - 0.35, y + h + 0.1, 0.25, iron); for (let t = 0.15; t < l; t += 0.45) s.plain.color(roof, 1.1).tri(w.p(t - 0.15, y + h - 0.3, 0.3), w.p(t + 0.3, y + h - 0.3, 0.3), w.p(t + 0.07, y + h - 0.75, 0.3), w.N);
    if (i !== 1) { w.pane(0, l, y + 2, y + 2.08, 0, iron); w.pane(0, l, y + 1.25, y + 1.31, 0, iron); for (let t = 0.12; t < l; t += 0.2) w.pane(t - 0.02, t + 0.02, y + 1.2, y + 2, 0, iron); }
  }
  s.cone(cu, cv, r + 0.7, r * 0.34, y + h, y + h + 1.7, n, roof, 0.39); s.cone(cu, cv, r * 0.3, r * 0.3, y + h + 1.6, y + h + 2.2, n, iron, 0.39); s.cone(cu, cv, r * 0.42, 0.05, y + h + 2.2, y + h + 3.4, n, roof, 0.39); s.bar(cu, cv, y + h + 3.3, 0.04, 0.9, 0.04, GOLD);
}
/** Massif de fleurs bombé : bordure de buis, anneaux de couleur. */
function flowers(s: Site, u: number, v: number, ru: number, y: number, cols: string[]) { s.cone(u, v, ru + 0.25, ru + 0.1, y - 0.3, y + 0.35, 14, '#4b6b35'); cols.forEach((c, i) => { const a = ru * (1 - i / cols.length), b = ru * (1 - (i + 1) / cols.length); s.cone(u, v, a, b, y + 0.3 + i * 0.14, y + 0.44 + i * 0.14, 14, c); for (let k = 0; k < a * 8; k++) { const t = k * 2.4 + i; s.cone(u + Math.cos(t) * (a + b) * 0.5, v + Math.sin(t) * (a + b) * 0.5, 0.17, 0.03, y + 0.36 + i * 0.14, y + 0.72 + i * 0.14, 5, c); } }); }
function bench(s: Site, u: number, v: number, y: number, along: boolean) { const c = '#5b7a4b'; for (const [h, d] of [[0.42, 0], [0.42, 0.22], [0.72, 0.36], [0.92, 0.4]]) s.bar(u + (along ? 0 : d), v + (along ? d : 0), y + h, along ? 0.95 : 0.09, 0.06, along ? 0.09 : 0.95, c); for (const e of [-0.8, 0.8]) s.bar(u + (along ? e : 0.2), v + (along ? 0.2 : e), y - 0.2, 0.06, 1, 0.06, IRON); }

/** Parc de la Pépinière : kiosque Mozart, roseraie, statue de Claude Gelée, lampadaires et bancs le long des allées. */
export function pepiniere(s: Site, g: Ground, path: Path) {
  const y = (u: number, v: number) => { const c = s.p(u, v, 0); return g.y(c[0], c[2]) - s.y; };
  kiosque(s, 4, 3.4, 5.2, 8, y(4, 3.4), 4.8, '#3f6354', '#6d7f86', '#d8cdb8');
  // roseraie : trois parterres ovales dans une allée claire, comme sur la photo aérienne
  for (const [u, v] of [[33.5, -122], [53.5, -131], [73, -138]] as Pt[]) for (const [du, dv, col] of [[0, 0, '#d8436a'], [3.6, 6.2, '#f0b7c0'], [-3.6, -6.2, '#e9dc7a'], [-2.6, 4.4, '#c62f3c'], [2.6, -4.4, '#f4efe6']] as [number, number, string][]) flowers(s, u + du, v + dv, 1.9, y(u + du, v + dv), [col, col, '#fff3d8']);
  for (const [u, v] of [[-24, 42], [-38, 60], [20, 52]] as Pt[]) { const c = s.p(u, v, 0); if (g.route(c[0], c[2]) > 7) flowers(s, u, v, 2.8, y(u, v), ['#e0563f', '#f2c230', '#7a4fa8', '#f7f2e6']); }
  { const u = -14, v = -85, h = y(u, v); s.block(u - 1.6, u + 1.6, v - 1.6, v + 1.6, h - 0.6, h + 3.4, '#e6dfd0'); s.block(u - 1.9, u + 1.9, v - 1.9, v + 1.9, h + 3.4, h + 3.8, EUV2); for (const e of [-1, 1]) { s.cone(u + e * 1.1, v + 1.7, 0.7, 0.2, h + 1, h + 2.4, 7, '#efe9dc'); } statue(s, u, v, h + 3.8, 3.6, BRONZE); }
  for (const [i, [u, v]] of path(3, 4.9).entries()) { const h = y(u, v); if (i % 2) lamp(s, u, v, h); else bench(s, u, v, h, true); }
}

/** Parc Sainte-Marie : kiosque, bassin et jet d'eau, maison alsacienne, massifs. */
export function sainteMarie(s: Site, g: Ground, path: Path) {
  const y = (u: number, v: number) => { const c = s.p(u, v, 0); return g.y(c[0], c[2]) - s.y; };
  kiosque(s, 23, -120, 5.3, 8, y(23, -120), 5, '#5a7466', '#4d565c', '#cfc4ae');
  { const u = 17.5, v = 17, h = y(u, v); s.cone(u, v, 4.6, 4.6, h - 0.6, h + 0.45, 18, '#d6cfbf'); s.cone(u, v, 4.25, 0.1, h + 0.3, h + 0.32, 18, '#6fb4c4'); for (let i = 0; i < 9; i++) { const a = (i / 8) * 6.2832, r = i === 8 ? 0 : 1.1; for (let j = 0; j < 6; j++) { const f = j / 6, e = (j + 1) / 6, q = (t: number): [number, number, number] => [u + Math.cos(a) * r * (0.4 + t * 1.6), v + Math.sin(a) * r * (0.4 + t * 1.6), h + 0.3 + (i === 8 ? t * 4 : 9 * t * (1 - t))]; if (i === 8) s.bar(u, v, q(f)[2], 0.09 - 0.012 * j, 0.7, 0.09 - 0.012 * j, '#eef6f8'); else s.strut(q(f), q(e), 0.05, 0.1, '#e6f1f4'); } } }
  { // maison à colombages, souvenir de l'exposition de 1909
    const u0 = 95, u1 = 109, v0 = -26, v1 = -16.5, h = y(102, -21), W = '#f0e6d2', T = '#5a3a26'; s.block(u0, u1, v0, v1, h - 1, h + 0.8, '#b98f78'); s.block(u0, u1, v0, v1, h + 0.8, h + 5.4, W); s.gable(u0 - 0.8, u1 + 0.8, v0 - 0.9, v1 + 0.9, h + 5.2, 5.4, '#9c4f38');
    for (const [u, e] of [[u0, -1], [u1, 1]]) s.tri(s.p(u, v0, h + 5.3), s.p(u, v1, h + 5.3), s.p(u, (v0 + v1) / 2, h + 10.3), s.dir(e, 0), W);
    for (const e of edges([[u0, v0], [u1, v0], [u1, v1], [u0, v1]])) { const w = new Wall(s, e.a, e.b, e.o), n = Math.round(e.l / 2.3), m = e.l / n; for (const q of [0.8, 3, 5.15]) w.pane(0, e.l, h + q, h + q + 0.22, 0.05, T); for (let i = 0; i <= n; i++) { const t = Math.min(e.l - 0.11, Math.max(0.11, i * m)); w.pane(t - 0.11, t + 0.11, h + 0.8, h + 5.3, 0.06, T); if (i < n) for (const f of [1, -1]) s.plain.color(T).quad(w.p((i + (f > 0 ? 0 : 1)) * m, h + 0.9, 0.055), w.p((i + (f > 0 ? 0 : 1)) * m + 0.16, h + 0.9, 0.055), w.p((i + (f > 0 ? 1 : 0)) * m + 0.16, h + 3, 0.055), w.p((i + (f > 0 ? 1 : 0)) * m, h + 3, 0.055), w.N); if (i < n && i % 2) { w.win((i + 0.5) * m, 1, h + 3.5, h + 4.6, 0, T); w.pane((i + 0.5) * m - 0.6, (i + 0.5) * m + 0.6, h + 3.2, h + 3.45, 0.3, '#d24a4a'); } } }
  }
  for (const [u, v] of [[44, -58], [30, -28], [58, 2], [72, 34], [26, 70], [-20, -62]] as Pt[]) { const c = s.p(u, v, 0); if (g.route(c[0], c[2]) > 6) flowers(s, u, v, 2.4, y(u, v), ['#e0563f', '#f2c230', '#8a56b0', '#f7f2e6']); }
  for (const [i, [u, v]] of path(3, 4.9).entries()) { const h = y(u, v); if (i % 2) lamp(s, u, v, h); else bench(s, u, v, h, true); }
}

/** Nancy Thermal : longue façade blanche de 1913, coupoles d'ardoise à lucarnes rondes, verrière du bassin. */
export function thermal(s: Site) {
  const W = '#ece5d5', R = PLANS.thermal.rings.bains, H = 10.6;
  for (const e of edges(R)) { const w = new Wall(s, e.a, e.b, e.o), n = Math.max(1, Math.round(e.l / 4.6)), m = e.l / n; s.wall(e.a, e.b, -3, H, C.blank, W, Math.max(1, Math.round(e.l / 7)), e.o); if (e.l > 3.4) for (let i = 0; i < n; i++) { w.win((i + 0.5) * m, Math.min(2.7, m * 0.62), 1.2, 5.6, Math.min(1.35, m * 0.31), '#dcd2bc'); } w.band(0, e.l, 7.9, 8.3, 0.3, '#dcd2bc'); w.band(0, e.l, H - 0.5, H + 0.5, 0.6, W); }
  s.poly(R, H, '#575d61');
  const K = PLANS.thermal, kx = 111320 * Math.cos((K.lat * Math.PI) / 180), l = Math.hypot(...K.axis), U = (la: number, lo: number): Pt => { const x = (lo - K.lon) * kx, z = -(la - K.lat) * 110540; return [(x * K.axis[0] + z * K.axis[1]) / l, (z * K.axis[0] - x * K.axis[1]) / l]; };
  const dome = (c: Pt, r: number, y: number, h: number) => {
    s.cone(...c, r + 0.5, r + 0.5, H - 0.2, y, 28, W); s.cone(...c, r + 0.9, r + 0.9, y - 0.4, y, 28, '#dcd2bc'); const N = 7, P = (i: number): Pt => { const a = (i / N) * 1.42; return [Math.cos(a) * r, y + Math.sin(a) * h]; };
    for (let i = 0; i < N; i++) s.cone(...c, P(i)[0], P(i + 1)[0], P(i)[1], P(i + 1)[1], 28, i % 2 ? '#7d8a92' : '#87949c'); s.cone(...c, r * 0.16, r * 0.16, P(N)[1] - 0.2, P(N)[1] + 1.5, 12, '#cfe0e6'); s.cone(...c, r * 0.2, 0.05, P(N)[1] + 1.5, P(N)[1] + 2.6, 12, SLATE);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, q = r * 0.93; const u = c[0] + Math.cos(a) * q, v = c[1] + Math.sin(a) * q; s.cone(u, v, r * 0.1, r * 0.1, y + h * 0.12, y + h * 0.36, 8, W); s.cone(u, v, r * 0.12, 0.05, y + h * 0.36, y + h * 0.48, 8, SLATE); }
  };
  const Z: [number, number] = [48.6806, 6.1705], q = (E: number, N: number): Pt => U(Z[0] + N / 110540, Z[1] + E / kx);
  dome(q(-111.7, -142.6), 13.4, 11.6, 7); dome(q(-142, -156), 8.4, 11.6, 5); dome(q(-173, -170), 11, 11.6, 6); dome(q(-86.5, -105), 5.6, 13.6, 4.6); s.cone(...q(-86.5, -105), 6.1, 6.1, -2, 11, 20, W);
  // pavillon d'entrée à fronton cintré, au nord
  const c = q(-139, -132), a = 7.4; s.block(c[0] - a, c[0] + a, c[1] - 3, c[1] + 6, -2, 13.4, W); const w = new Wall(s, [c[0] - a, c[1] - 3], [c[0] + a, c[1] - 3], [0, -1]); w.win(a, 7.4, 0.2, 5.6, 3.7, '#dcd2bc'); w.band(0, 2 * a, 12.6, 13.4, 0.6, '#dcd2bc'); for (let i = 0; i < 10; i++) { const t = (k: number) => a - Math.cos((k / 10) * Math.PI) * a, h = (k: number) => 13.4 + Math.sin((k / 10) * Math.PI) * 3; s.plain.color(W).quad(w.p(t(i), 13.4, 0.3), w.p(t(i + 1), 13.4, 0.3), w.p(t(i + 1), h(i + 1), 0.3), w.p(t(i), h(i), 0.3), w.N); }
  s.sign('NANCY THERMAL', '#ece5d5', '#5b4a30', [c[0] - 5.4, c[1] - 3.7], [c[0] + 5.4, c[1] - 3.7], 10.6, 12);
}

/** Campus Artem : pavillons de métal aux toits pliés, École des Mines dorée, et la grande galerie de verre coloré sur ses poteaux. */
export function artem(s: Site, g: Ground) {
  const y = (u: number, v: number) => { const c = s.p(u, v, 0); return g.y(c[0], c[2]) - s.y; }, far = (u: number, v: number) => { const c = s.p(u, v, 0); return g.route(c[0], c[2]); };
  const px = (x: number, q: number): Pt => [(x - 700) * 0.3286, (q - 700) * 0.3286]; // relevé sur la photo aérienne de l'IGN
  const block = (r: Pt[], H: number, col: string, glass: string, fold: number, roof = col) => {
    const m = r.reduce((q, p) => [q[0] + p[0] / r.length, q[1] + p[1] / r.length], [0, 0]) as Pt, b = y(...m), top = (i: number) => b + H + (fold ? ((i * 7) % 5) * fold * 0.25 : 0), fl = Math.round(H / 3.7);
    edges(r).forEach((e, i) => {
      const w = new Wall(s, e.a, e.b, e.o), y1 = top(i), y2 = top((i + 1) % r.length); s.plain.color(col, 0.94 + 0.03 * (i % 3)).quad(w.p(0, b - 3, 0), w.p(e.l, b - 3, 0), w.p(e.l, y2, 0), w.p(0, y1, 0), w.N);
      if (e.l > 4 && far((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2) > 2) for (let f = 0; f < fl; f++) { const h = b + 0.7 + f * (H / fl); w.pane(0.8, e.l - 0.8, h, h + H / fl - 1.3, 0.05, glass, 0.94 + 0.1 * (f % 2)); for (let t = 0.8 + ((f * 0.7) % 1.6); t < e.l - 0.8; t += 1.6) w.pane(t - 0.05, t + 0.05, h, h + H / fl - 1.3, 0.1, col); }
      s.plain.color(roof, 0.9 + 0.05 * (i % 4)).tri(s.p(...e.a, y1), s.p(...e.b, y2), s.p(...m, b + H + fold * 1.4), s.dir(e.o[0] * 0.2, e.o[1] * 0.2, 1));
    });
  };
  const N = '#e4e8ea', GL = '#6f8796', MOSS = '#93a07a', B = (H: number, col: string, fold: number, roof: string | undefined, ...q: number[]) => { const r: Pt[] = []; for (let i = 0; i < q.length; i += 2) r.push(px(q[i], q[i + 1])); block(r, H, col, col === '#d8b25a' ? '#7d6a3f' : col === '#c4212f' ? '#7c2a33' : GL, fold, roof); };
  B(15, '#d9dee1', 0, MOSS, 653, 325, 840, 235, 865, 308, 680, 375); B(12, N, 3, undefined, 785, 438, 925, 390, 910, 330, 835, 350, 790, 390, 715, 358); B(12.5, '#dfe5e8', 3, undefined, 802, 468, 945, 425, 952, 460, 860, 490, 880, 570, 830, 580);
  B(15, '#d9dee1', 0, MOSS, 775, 597, 995, 522, 1015, 572, 792, 655); B(9.5, '#c9d0d4', 3.4, undefined, 880, 665, 920, 645, 985, 672, 1055, 650, 1070, 690, 960, 722); B(15.5, N, 2.4, undefined, 586, 655, 658, 618, 695, 618, 712, 685, 715, 792, 665, 817);
  B(12.5, '#dde2e4', 3, undefined, 977, 750, 1080, 712, 1098, 775, 980, 830); B(12.8, '#d9dee1', 0, MOSS, 782, 890, 980, 822, 1095, 785, 1110, 830, 990, 865, 800, 935); B(11, N, 3.4, undefined, 1060, 860, 1150, 832, 1162, 880, 1030, 925); B(14.8, '#dfe5e8', 1.6, undefined, 675, 842, 728, 820, 780, 890, 812, 990, 762, 1015);
  // volume rouge, et pavillons dorés de l'École des Mines
  B(9.5, '#c4212f', 2.4, '#cf2737', 1095, 935, 1175, 908, 1200, 965, 1110, 985); B(4.5, '#c7ccce', 0, undefined, 1112, 987, 1200, 967, 1236, 1018, 1198, 1050); B(19, '#d8b25a', 0, '#efe2bd', 998, 1055, 1050, 984, 1104, 1025, 1060, 1084); B(19, '#d8b25a', 0, '#efe2bd', 1115, 1036, 1169, 1072, 1120, 1134, 1072, 1100);
  // la galerie : toit de verre plié en dents de scie, bleu, blanc et rouge, porté par des poteaux ; la course passe dessous
  const L0 = [px(862, 285), px(1262, 1045)] as [Pt, Pt], R0 = [px(912, 262), px(1296, 1052)] as [Pt, Pt], K = 66, at = (e: [Pt, Pt], t: number): Pt => [e[0][0] + (e[1][0] - e[0][0]) * t, e[0][1] + (e[1][1] - e[0][1]) * t], tint = ['#4f8ae8', '#b9d8fa', '#e4f0f8', '#6aa4f0', '#e0404f', '#eef5fa', '#3a70d0', '#9cc6f4'];
  const wide = (t: number) => 0.55 + 0.75 * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 0.6;
  for (let i = 0; i < K; i++) {
    const t0 = i / K, t1 = (i + 1) / K, tm = (t0 + t1) / 2, r = at(R0, t0), r1 = at(R0, t1), rm = at(R0, tm), l0 = at(L0, t0), l1 = at(L0, t1), mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], a = mix(r, l0, wide(t0)), b = mix(r1, l1, wide(t1)), am = mix(a, b, 0.5), h = y(...am), lo = h + 9.4, hi = h + 12.6, c = tint[(i * 5) % 8], d = tint[(i * 3 + 4) % 8];
    s.plain.color(c).tri(s.p(...a, lo), s.p(...am, hi), s.p(...rm, hi - 1), s.dir(-0.3, -0.3, 1)); s.plain.color(c, 0.93).tri(s.p(...a, lo), s.p(...r, lo), s.p(...rm, hi - 1), s.dir(-0.3, -0.3, 1)); s.plain.color(d).tri(s.p(...b, lo), s.p(...am, hi), s.p(...rm, hi - 1), s.dir(0.3, 0.3, 1)); s.plain.color(d, 0.93).tri(s.p(...b, lo), s.p(...r1, lo), s.p(...rm, hi - 1), s.dir(0.3, 0.3, 1));
    for (const [p, q, e] of [[a, am, 0], [am, b, 1], [r, rm, 0], [rm, r1, 1]] as [Pt, Pt, number][]) s.strut([p[0], p[1], e ? (p === rm ? hi - 1 : hi) : lo], [q[0], q[1], e ? lo : q === rm ? hi - 1 : hi], 0.09, 0.2, '#e9edf0');
    // façade de verre côté rue, ouverte là où passe la course
    const open = far(...r) < 6.5 || far(...r1) < 6.5; s.plain.color(d).tri(s.p(...r, lo), s.p(...r1, lo), s.p(...rm, hi - 1), s.dir(1, -0.5));
    if (!open) { const w = new Wall(s, r, r1, [0.9, -0.44]); w.pane(0, w.L, lo - 5.6, lo, 0, c, 1.02); w.pane(0, w.L * 0.5, lo - 5.6, lo - 2.8, 0.03, d); w.pane(0, w.L, lo - 5.7, lo - 5.5, 0.05, '#e9edf0'); w.pane(0, 0.12, h, lo, 0.06, '#e9edf0'); }
    if (i % 3 === 0) for (const p of [r, a]) if (far(...p) > 4.6) s.cone(...p, 0.2, 0.16, y(...p) - 0.6, lo, 8, '#dfe4e7');
  }
}

/** Tour Thiers, au bout de la rue Saint-Jean : 78 m, bandes blanches et vitrages sombres, sur un socle bas. */
export function thiers(s: Site) {
  const R = PLANS.thiers.rings.tour, c = '#e6e7e4'; for (const e of edges(R)) s.wall(e.a, e.b, -3, 9, C.blank, '#cfcdc6', 2, e.o); s.poly(R, 9, '#9a9c9c');
  const T: Pt[] = [[-0.9, -29.8], [13.2, -36.4], [25.3, -10.8], [11, -4.2]];
  for (const e of edges(T)) { const w = new Wall(s, e.a, e.b, e.o); w.pane(0, e.l, 4, 78, 0, '#4a5a68'); for (let y = 9; y < 78; y += 3.1) w.band(0, e.l, y, y + 1.35, 0.25, c); for (let t = 0; t <= e.l + 0.1; t += e.l / Math.round(e.l / 3.4)) w.pane(Math.max(0, t - 0.22), Math.min(e.l, t + 0.22), 5, 78, 0.32, c, 0.93); }
  s.poly(T, 78, '#8b8f90'); s.block(6, 16, -24, -14, 78, 81.5, '#c9cbc9'); s.bar(11, -19, 81.5, 0.15, 9, 0.15, '#c8372d');
}

/** Rue Saint-Jean : façade à pointes de diamant, jardinières, lanternes suspendues ; path donne les bords de la rue. */
export function saintJean(s: Site, g: Ground, path: Path) {
  const y = (u: number, v: number) => { const c = s.p(u, v, 0); return g.y(c[0], c[2]) - s.y; };
  for (const [i, [u, v]] of path(4, 5.4).entries()) {
    const h = y(u, v); s.cone(u, v, 1.75, 1.75, h - 0.3, h + 0.55, 8, '#6b655c', 0.39); s.cone(u, v, 1.6, 1.2, h + 0.55, h + 0.95, 8, '#5f7f3c', 0.39);
    for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.4 + (k % 3) * 0.42; s.cone(u + Math.cos(a) * r, v + Math.sin(a) * r, 0.34, 0.05, h + 0.7, h + 1.5, 6, ['#6f9145', '#52742f', '#87a556'][(k + i) % 3]); }
  }
  // fils et lanternes suspendus en travers de la rue
  const A = path(5, 7.6, true), B = path(5, -7.6, true); for (let i = 0; i < Math.min(A.length, B.length); i++) { const a = A[i], b = B[i], m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h = y(...m); s.strut([...a, h + 8.4], [...m, h + 7.5], 0.02, 0.05, '#333'); s.strut([...m, h + 7.5], [...b, h + 8.4], 0.02, 0.05, '#333'); s.cone(...m, 0.36, 0.12, h + 7.05, h + 7.45, 10, '#555c60'); s.cone(...m, 0.3, 0.34, h + 6.95, h + 7.05, 10, '#fff4d2'); }
}
/** Ancien grand magasin de la rue Saint-Jean : casiers blancs en pointe de diamant au-dessus des vitrines. */
export function diamants(s: Site, r: Pt[], H: number) {
  for (const e of edges(r)) {
    const w = new Wall(s, e.a, e.b, e.o); s.wall(e.a, e.b, -2, 4.2, C.blank, '#3b3f42', 1, e.o); if (e.l > 4) { const k = Math.round(e.l / 4); s.wall(e.a, e.b, 0, 3.9, C.shop, '#ffffff', k, e.o); } w.pane(0, e.l, 4.2, H, 0, '#c9cac6'); w.band(0, e.l, 4, 4.5, 1, '#e8e6df');
    if (e.l < 5) continue; const n = Math.round(e.l / 1.9), m = e.l / n, f = Math.round((H - 4.8) / 1.8), h = (H - 4.8) / f, q = s.plain;
    for (let i = 0; i < n; i++) for (let j = 0; j < f; j++) { const a = i * m + 0.06, b = (i + 1) * m - 0.06, c0 = 4.7 + j * h, c1 = c0 + h - 0.1, M = w.p((a + b) / 2, (c0 + c1) / 2 - 0.1, 0.62), t = w.t, o = e.o; q.color('#f3f3ef', 0.78).tri(w.p(a, c0, 0.05), w.p(b, c0, 0.05), M, s.dir(o[0], o[1], -1)); q.color('#f7f7f4', 1.04).tri(w.p(a, c1, 0.05), w.p(b, c1, 0.05), M, s.dir(o[0], o[1], 1)); q.color('#f1f1ed', 0.95).tri(w.p(a, c0, 0.05), w.p(a, c1, 0.05), M, s.dir(o[0] - t[0], o[1] - t[1])); q.color('#e9e9e4', 0.88).tri(w.p(b, c0, 0.05), w.p(b, c1, 0.05), M, s.dir(o[0] + t[0], o[1] + t[1])); }
  }
  s.poly(r, H, '#a9abaa');
}

// ---------- Deux églises, sur le gabarit commun ----------

const HOUSES: Record<string, Parameters<typeof church>[1]> = {
  'cathedrale-nancy': { nave: [-26, 28], w: 7, v: -8, H: 21, R: 26, a: 19, h: 12, hr: 15, t: [8, 22, 23, 21], apse: 7, towers: [[-25, -20.5, 5, 45, 47, 4], [-25, 4.5, 5, 45, 47, 4]], stone: '#dccfb2', front: 'classique', win: 'rond' },
  epvre: { nave: [-30, 28], w: 6.5, v: -4.6, H: 23, R: 30, a: 13.6, h: 11, hr: 14, t: [7.4, 20.8, 19, 23], apse: 6.5, towers: [[-32, -4.6, 5, 47, 87, 8]], stone: '#e0d6bf', front: 'gothique' },
};
/** Cathédrale : au-dessus des deux tours carrées, lanternes à dôme jusqu'à 78 m. */
function lanterns(s: Site) {
  const W = '#dccfb2'; for (const v of [-20.5, 4.5]) { s.cone(-25, v, 3.9, 3.9, 44, 55, 8, W, 0.39); s.cone(-25, v, 4.5, 4.5, 54.6, 55.4, 8, '#c9b992', 0.39); s.cone(-25, v, 4.2, 3.4, 55.4, 60, 8, SLATE, 0.39); s.cone(-25, v, 3.4, 1.7, 60, 63, 8, SLATE, 0.39); s.cone(-25, v, 1.6, 1.6, 63, 69, 8, W, 0.39); s.cone(-25, v, 2, 0.1, 69, 77, 8, SLATE, 0.39); for (let i = 0; i < 4; i++) { const a = i * 1.5708; s.bar(-25 + Math.cos(a) * 3.65, v + Math.sin(a) * 3.65, 46.5, i % 2 ? 1 : 0.06, 6, i % 2 ? 0.06 : 1, '#4b463d'); } }
}

/** Points répartis sur les bords du parcours, dans le repère du lieu, là où `keep` le dit. */
function pathOf(s: Site, g: Land, keep: (lat: number, lon: number) => boolean): Path {
  const kx = kxAt(g.lat), P = g.line();
  return (every, off, same) => {
    const out: Pt[] = []; let n = 0;
    P.forEach((p, i) => {
      if (i % every || !keep(g.lat - p.z / KZ, g.lon + p.x / kx)) return;
      const k = same || n++ % 2 ? off : -off, x = p.x - p.dirZ * k - s.X, z = p.z + p.dirX * k - s.Z;
      // parcours qui revient sur ses pas : rien au milieu de l'autre passage
      if (same || g.route(x + s.X, z + s.Z) > Math.abs(off) - 0.6) out.push([x * s.ux + z * s.uz, z * s.ux - x * s.uz]);
    });
    return out;
  };
}
interface Land extends Ground { lat: number; lon: number; line: () => { x: number; z: number; dirX: number; dirZ: number }[] }

/** Axe u de chaque lieu (est, sud) et point où l'on prend la hauteur du sol. */
const PLACES: Record<string, { axis?: Pt; at?: Pt; make: (s: Site, g: Land) => void }> = {
  stanislas: { axis: [0.899, -0.438], make: stanislas }, archere: { axis: [0.899, -0.438], make: arcHere }, carriere: { axis: [0.9, -0.436], make: carriere },
  desilles: { axis: [0.886, -0.464], make: desilles }, catherine: { axis: [0.379, 0.925], make: catherine }, carnot: { axis: [0.9, -0.436], make: carnot },
  thermal: { axis: [0.9, -0.436], make: thermal }, artem: { make: artem }, thiers: { make: thiers },
  pepiniere: { make: (s, g) => pepiniere(s, g, pathOf(s, g, (a, o) => !!soilAt(a, o)?.park && a > 48.69)) },
  saintemarie: { make: (s, g) => sainteMarie(s, g, pathOf(s, g, (a, o) => !!soilAt(a, o)?.park && a < 48.69)) },
  saintjean: { make: (s, g) => saintJean(s, g, pathOf(s, g, (a, o) => onSaintJean(a, o))) },
  diamants: { at: [-4, 6], make: (s) => diamants(s, [[-18.1, -4.8], [8.2, -17.5], [10.9, -16.7], [14.7, -9], [9.3, -6.4], [13.6, 2.5], [4.8, 6.6], [5.4, 8.3], [-8.5, 15]], 13) },
  'cathedrale-nancy': { axis: [0.436, 0.9], at: [-32, -8], make: (s) => { church(s, HOUSES['cathedrale-nancy']); lanterns(s); } }, epvre: { axis: [0.436, 0.9], at: [-40, -5], make: (s) => church(s, HOUSES.epvre) },
};
/** Construit un lieu de Nancy, ou rien si ce n'en est pas un. */
export function nancy(id: string, x: number, z: number, g: Land): Site | undefined {
  const p = PLACES[id]; if (!p) return undefined;
  const [a, b] = p.axis ?? [1, 0], l = Math.hypot(a, b), ux = a / l, uz = b / l, [u, v] = p.at ?? [0, 0], s = new Site(x, z, g.y(x + ux * u - uz * v, z + uz * u + ux * v), ux, uz);
  p.make(s, g);
  return s;
}

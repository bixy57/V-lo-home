// Ligne suivie sur la route 3D. Une trace GPX est une suite de segments droits : à chaque angle, le cycliste
// changeait de direction d'un coup. Ici les angles deviennent des virages, que l'on prend à vitesse régulière.

/** m entre deux points de la ligne */
const FINE = 2;
/** arrondi des angles (m) : un angle droit est coupé de 3,5 m environ */
const ROUND = 6;
/** les écarts de longueur dus à l'arrondi sont étalés sur cette distance (m) : pas de ralentissement au milieu du virage */
const SPREAD = 25;
/** rotation du cycliste (m) */
const TURN = 3;
/** crochet : la trace part sur le côté et revient au même endroit, en moins de cette longueur (m) */
const SPUR = 40;

export interface RidePoint { x: number; z: number; dirX: number; dirZ: number }

/** Moyenne pondérée (gaussienne). Au-delà des bouts, la suite est prolongée par symétrie : le départ et l'arrivée ne bougent pas. */
function blur(v: Float64Array, sigma: number) {
  const n = v.length - 1, r = Math.min(n, Math.ceil(sigma * 3)), w = Array.from({ length: r + 1 }, (_, k) => Math.exp(-(k * k) / (2 * sigma * sigma)));
  const total = w.reduce((a, b) => a + 2 * b, -w[0]);
  const get = (i: number) => (i < 0 ? 2 * v[0] - v[-i] : i > n ? 2 * v[n] - v[2 * n - i] : v[i]);
  return v.map((c, i) => { let s = c * w[0]; for (let k = 1; k <= r; k++) s += (get(i - k) + get(i + k)) * w[k]; return s / total; });
}

/** Efface les crochets de quelques mètres (point posé à côté de la route). Un vrai demi-tour, suivi du retour par la même route, reste. */
function dropSpurs(x: Float64Array, z: Float64Array, step: number) {
  const n = x.length, gap = (i: number, j: number) => Math.hypot(x[i] - x[j], z[i] - z[j]), past = Math.round(8 / step);
  for (let i = past; i < n; i++) for (let j = Math.min(n - 1 - past, i + Math.round(SPUR / step)); j >= i + Math.round(6 / step); j--) {
    if (gap(i, j) > 2.5 || gap(i - past, j + past) < 6) continue;
    for (let k = i + 1; k < j; k++) { const t = (k - i) / (j - i); x[k] = x[i] + (x[j] - x[i]) * t; z[k] = z[i] + (z[j] - z[i]) * t; }
    i = j; break;
  }
}

export class RidePath {
  private x: Float64Array;
  private z: Float64Array;
  private dx: Float64Array;
  private dz: Float64Array;
  private step: number;

  /** at : position brute de la trace, en mètres. loop : boucle fermée, déjà lisse. */
  constructor(at: (d: number) => { x: number; z: number }, private length: number, private loop: boolean) {
    const n = Math.max(2, Math.ceil(length / FINE)), step = (this.step = length / n);
    let x = new Float64Array(n + 1), z = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) { const p = at(i * step); x[i] = p.x; z[i] = p.z; }
    if (loop) { x[n] = x[0]; z[n] = z[0]; } else {
      dropSpurs(x, z, step);
      x = blur(x, ROUND / step); z = blur(z, ROUND / step);
      // allure régulière : la distance réellement parcourue sur la ligne arrondie avance sans à-coup
      const s = new Float64Array(n + 1);
      for (let i = 1; i <= n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
      const goal = blur(s, SPREAD / step), nx = new Float64Array(n + 1), nz = new Float64Array(n + 1);
      for (let i = 0, k = 0; i <= n; i++) {
        while (k < n - 1 && s[k + 1] < goal[i]) k++;
        const t = Math.max(0, Math.min(1, (goal[i] - s[k]) / (s[k + 1] - s[k] || 1)));
        nx[i] = x[k] + (x[k + 1] - x[k]) * t; nz[i] = z[k] + (z[k + 1] - z[k]) * t;
      }
      x = nx; z = nz;
    }
    this.x = x; this.z = z;
    // cap : suivi sans saut de tour ; au demi-tour, on tourne par la gauche, côté route
    let h = new Float64Array(n + 1), known = false;
    for (let i = 0; i <= n; i++) {
      const [a, b] = loop ? [(i - 1 + n) % n, (i + 1) % n] : [Math.max(0, i - 1), Math.min(n, i + 1)], ex = x[b] - x[a], ez = z[b] - z[a];
      if (Math.hypot(ex, ez) < 0.05) { h[i] = i ? h[i - 1] : 0; continue; }
      const c = Math.atan2(ex, ez);
      if (!known) { h.fill(c, 0, i + 1); known = true; continue; }
      let t = c - h[i - 1]; t -= Math.round(t / (2 * Math.PI)) * 2 * Math.PI;
      h[i] = h[i - 1] + (t < -2.6 ? t + 2 * Math.PI : t);
    }
    if (!loop) h = blur(h, TURN / step);
    this.dx = h.map(Math.sin); this.dz = h.map(Math.cos);
  }

  at(d: number): RidePoint {
    const n = this.x.length - 1, f = Math.max(0, Math.min(this.length, d)) / this.step, i = Math.min(n - 1, Math.floor(f)), t = f - i;
    // courbe qui passe par les points : aucun angle entre deux
    const curve = (v: Float64Array) => {
      const a = v[i], b = v[i + 1], o = i > 0 ? v[i - 1] : this.loop ? v[n - 1] : 2 * a - b, e = i + 2 <= n ? v[i + 2] : this.loop ? v[1] : 2 * b - a;
      return a + 0.5 * t * (b - o + t * (2 * o - 5 * a + 4 * b - e + t * (3 * (a - b) + e - o)));
    };
    const dx = this.dx[i] + (this.dx[i + 1] - this.dx[i]) * t, dz = this.dz[i] + (this.dz[i + 1] - this.dz[i]) * t, l = Math.hypot(dx, dz) || 1;
    return { x: curve(this.x), z: curve(this.z), dirX: dx / l, dirZ: dz / l };
  }
}

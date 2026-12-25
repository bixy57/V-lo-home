// Géométrie accumulée : tout un quartier ou un monument en un seul maillage, donc un seul dessin.
import * as THREE from 'three';

const tmpC = new THREE.Color();
export type V3 = [number, number, number];
export class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  /** par sommet : milieu du bâtiment (x, z) et rayon où prendre la vraie teinte de son toit */
  mid?: number[];
  private c: V3 = [1, 1, 1];
  /** Donne le même milieu à tous les sommets ajoutés depuis le dernier appel. */
  anchor(x: number, z: number, r: number) { const m = (this.mid ??= []); while (m.length < this.pos.length) m.push(x, z, r); }
  color(c: string | number, k = 1) { tmpC.set(c); this.c = [tmpC.r * k, tmpC.g * k, tmpC.b * k]; return this; }
  private v(p: V3, n: V3, u: number, v: number) { this.pos.push(...p); this.nor.push(...n); this.uv.push(u, v); this.col.push(...this.c); return this.pos.length / 3 - 1; }
  /** Quadrilatère a-b-c-d tourné vers la normale donnée. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: [number, number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0, 0]) {
    const i = this.v(a, n, uv[0], uv[1]); this.v(b, n, uv[2], uv[3]); this.v(c, n, uv[4], uv[5]); this.v(d, n, uv[6], uv[7]);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const f = (uy * wz - uz * wy) * n[0] + (uz * wx - ux * wz) * n[1] + (ux * wy - uy * wx) * n[2] >= 0;
    if (f) this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  tri(a: V3, b: V3, c: V3, n: V3, u = 0, v = 0) { this.quad(a, b, c, c, n, [u, v, u, v, u, v, u, v]); }
  /** Boîte orientée : centre au sol, demi-largeurs le long de (ux,uz) et de sa perpendiculaire. */
  box(x: number, y: number, z: number, hu: number, h: number, hv: number, ux = 1, uz = 0) {
    const p = (a: number, b: number, c: number): V3 => [x + ux * a * hu - uz * b * hv, y + c * h, z + uz * a * hu + ux * b * hv];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), [0, 1, 0]);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n: V3 = [ux * a - uz * b, 0, uz * a + ux * b];
      if (a) this.quad(p(a, -1, 0), p(a, 1, 0), p(a, 1, 1), p(a, -1, 1), n); else this.quad(p(-1, b, 0), p(1, b, 0), p(1, b, 1), p(-1, b, 1), n);
    }
  }
  /** Nappe de points (rangées puis colonnes), à l'éclairage lissé ; `up` : tournée vers le ciel ou vers le sol. */
  sheet(P: V3[][], up = true, uv: (i: number, j: number) => [number, number] = () => [0, 0]) {
    const N = P.map((r) => r.map((): V3 => [0, 0, 0])), F: [number, number][][] = [];
    const face = (...k: [number, number][]) => {
      const [a, b, c] = k.map(([i, j]) => P[i][j]), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (Math.hypot(n[0], n[1], n[2]) < 1e-9) return;
      if (n[1] > 0 !== up) { n = n.map((v) => -v); [k[1], k[2]] = [k[2], k[1]]; }
      for (const [i, j] of k) for (let q = 0; q < 3; q++) N[i][j][q] += n[q];
      F.push(k);
    };
    for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j + 1 < P[i].length; j++) { face([i, j], [i, j + 1], [i + 1, j + 1]); face([i, j], [i + 1, j + 1], [i + 1, j]); }
    const id = P.map((r, i) => r.map((p, j) => { const n = N[i][j], l = Math.hypot(...n) || 1; return this.v(p, [n[0] / l, n[1] / l, n[2] / l], ...uv(i, j)); }));
    for (const k of F) for (const [i, j] of k) this.idx.push(id[i][j]);
  }
  pole(x: number, y: number, z: number, r: number, h: number) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283, b = ((i + 1) / 6) * 6.283, m = (a + b) / 2;
      this.quad([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(b) * r * 0.8, y + h, z + Math.sin(b) * r * 0.8], [x + Math.cos(a) * r * 0.8, y + h, z + Math.sin(a) * r * 0.8], [Math.cos(m), 0, Math.sin(m)]);
    }
  }
  poly(pts: number[], y: (i: number) => number) {
    const v2: THREE.Vector2[] = [];
    for (let i = 0; i < pts.length; i += 2) v2.push(new THREE.Vector2(pts[i], pts[i + 1]));
    const base = this.pos.length / 3;
    v2.forEach((p, i) => this.v([p.x, y(i), p.y], [0, 1, 0], p.x / 4, p.y / 4));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2, [])) {
      const up = (v2[b].x - v2[a].x) * (v2[c].y - v2[a].y) - (v2[b].y - v2[a].y) * (v2[c].x - v2[a].x) < 0;
      if (up) this.idx.push(base + a, base + b, base + c); else this.idx.push(base + a, base + c, base + b);
    }
  }
  mesh(mat: THREE.Material, order = 0) {
    if (!this.idx.length) return undefined;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    if (this.mid) { this.anchor(0, 0, 0); g.setAttribute('mid', new THREE.BufferAttribute(new Float32Array(this.mid), 3)); }
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = order; m.receiveShadow = true;
    return m;
  }
}

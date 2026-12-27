// Sculpte le corps du cycliste (volumes fondus les uns dans les autres), le maille en deux finesses et écrit
// src/riderbody.ts. À relancer après tout changement de src/riderpose.ts : voir LISEZMOI.md.
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { ATLAS, BIND, BONES, BoneName, makeBones, setPose, Swatch, SWATCHES, v3 } from '../../src/riderpose';

type P = [number, number, number];
type Sdf = (p: P) => number;
const bones = makeBones(() => new THREE.Object3D());
setPose(bones, BIND);
for (const n of BONES) bones[n].updateMatrixWorld(true);
const inv = Object.fromEntries(BONES.map((n) => [n, bones[n].matrixWorld.clone().invert().elements])) as Record<BoneName, number[]>;
const local = (n: BoneName, p: P): P => {
  const e = inv[n], [x, y, z] = p;
  return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
};
const len = (n1: BoneName, n2: BoneName) => bones[n1].position.distanceTo(bones[n2].position);
const UPPER = len('armL', 'foreL'), THIGH = len('thighL', 'shinL');
const SHIN = 0.44, FORE = 0.27;

// ---- Briques ----
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** Fuseau de a vers b ; les rayons peuvent varier par paliers le long de l'axe. */
const cone = (p: P, a: P, b: P, r: number[]) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  const f = t * (r.length - 1), i = Math.min(r.length - 2, Math.floor(f)), u = f - i, s = u * u * (3 - 2 * u);
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (r[i] + (r[i + 1] - r[i]) * s);
};
const ell = (p: P, c: P, r: P) => {
  const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2];
  const k0 = Math.hypot(x, y, z), k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
};

// ---- Buste : sections ovales le long d'une ligne de dos courbe ----
const pel = bones.pelvis.position, che = bones.chest.position;
const neckP = v3(0, 0.27, -0.01).applyMatrix4(bones.chest.matrixWorld);
const tail = v3(0, -0.065, 0.0).applyMatrix4(bones.pelvis.matrixWorld);
const spine = new THREE.CatmullRomCurve3([tail, pel.clone(), che.clone().add(v3(0, 0.012, 0)), neckP]).getSpacedPoints(60);
const SPINE_L = spine.slice(1).reduce((s, p, i) => s + p.distanceTo(spine[i]), 0);
// position le long du dos (0 = fesses, 1 = cou), demi-largeur, demi-épaisseur
const SECT = [[0, 0.1, 0.075], [0.18, 0.138, 0.1], [0.36, 0.138, 0.1], [0.5, 0.142, 0.101], [0.68, 0.168, 0.115], [0.84, 0.178, 0.112], [0.94, 0.15, 0.09], [1, 0.1, 0.07]];
const sect = (t: number, k: number) => {
  let i = 0; while (i < SECT.length - 2 && t > SECT[i + 1][0]) i++;
  const u = clamp((t - SECT[i][0]) / (SECT[i + 1][0] - SECT[i][0])), s = u * u * (3 - 2 * u);
  return SECT[i][k] + (SECT[i + 1][k] - SECT[i][k]) * s;
};
/** Repère du dos : t le long du dos, x de côté, n vers l'extérieur du dos, e = dépassement aux extrémités. */
const along = (p: P) => {
  let best = 1e9, bt = 0, bn = 0, be = 0;
  for (let i = 0; i < 60; i++) {
    const a = spine[i], b = spine[i + 1], dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dy, dz);
    const q = ((p[1] - a.y) * dy + (p[2] - a.z) * dz) / (L * L), u = clamp(q);
    const ey = p[1] - a.y - dy * u, ez = p[2] - a.z - dz * u, d = ey * ey + ez * ez;
    if (d < best) { best = d; bt = (i + u) / 60; bn = (ey * dz - ez * dy) / L; be = (q - u) * L; }
  }
  return { t: bt, n: bn, e: be };
};
const trunk = (p: P, grow = 0) => {
  const { t, n, e } = along(p), a = sect(t, 1) + grow, b = sect(t, 2) + grow, x = p[0];
  // section entre l'ovale et le rectangle arrondi : un dos large et plat
  const q = Math.pow(Math.pow(Math.abs(x) / a, 2.4) + Math.pow(Math.abs(n) / b, 2.4), 1 / 2.4);
  const d = (q - 1) * Math.min(a, b);
  return Math.abs(e) > 1e-6 ? Math.hypot(Math.max(d, 0), e) + Math.min(d, 0) - 0.0 : d;
};
const mir = (p: P): P => [Math.abs(p[0]), p[1], p[2]];

// ---- Vêtements et peau, demi-corps gauche répété à droite ----
const upperArm = (p: P, grow: number) => {
  const l = local('armL', p);
  let d = cone(l, [0, 0, 0], [0, -UPPER, 0], [0.06, 0.055, 0.047, 0.041, 0.04].map((r) => r + grow));
  d = smin(d, ell(l, [0.004, -0.1, 0.018], [0.04 + grow, 0.09, 0.036 + grow]), 0.03); // biceps
  return smin(d, ell(l, [0.004, -0.12, -0.02], [0.038 + grow, 0.1, 0.034 + grow]), 0.03); // triceps
};
const jersey: Sdf = (q) => {
  const p = mir(q), { t, n } = along(p), c = local('chest', p);
  let d = trunk(p, 0.006);
  d = smin(d, ell(c, [0.085, 0.13, -0.062], [0.062, 0.1, 0.05]), 0.05); // omoplates
  d = smin(d, ell(c, [0.12, 0.215, -0.02], [0.085, 0.06, 0.07]), 0.06); // trapèzes et épaules
  d += 0.007 * Math.exp(-((p[0] / 0.016) ** 2)) * sst(0.3, 0.5, t) * (1 - sst(0.85, 0.95, t)) * (n > 0 ? 1 : 0); // sillon du dos
  d = smin(d, upperArm(p, 0.007), 0.055);
  // poches dans le dos, un peu garnies
  const pocket = sst(0.265, 0.3, t) * (1 - sst(0.445, 0.465, t)) * (1 - sst(0.1, 0.125, p[0])) * (n > 0 ? 1 : 0);
  d -= pocket * (0.009 - 0.005 * Math.exp(-(((p[0] - 0.042) / 0.006) ** 2)));
  // plis du tissu : à la taille et sous le bras
  d += 0.0018 * Math.sin(t * 95 + p[0] * 22) * (1 - sst(0.42, 0.62, t)) * sst(0.27, 0.32, t) * sst(0.125, 0.145, p[0]);
  const l = local('armL', p);
  d += 0.0016 * Math.sin(l[1] * 150 + l[0] * 60) * sst(0.05, 0.1, -l[1]) * (1 - sst(0.14, 0.17, -l[1]));
  // bas du maillot, manches, col
  d = smax(d, (0.255 - t) * SPINE_L, 0.008);
  d = smax(d, sst(0.06, 0.12, Math.hypot(l[0], l[2])) > 0.99 ? -1 : -l[1] - 0.185, 0.004);
  return smax(d, c[1] - 0.285, 0.01);
};
const thighShape = (p: P, grow: number) => {
  const l = local('thighL', p);
  let d = cone(l, [0, 0, 0], [0, -THIGH, 0], [0.072, 0.077, 0.071, 0.06, 0.049].map((r) => r + grow));
  d = smin(d, ell(l, [0.022, -0.27, 0.028], [0.042 + grow, 0.13, 0.042 + grow]), 0.035); // vaste externe
  d = smin(d, ell(l, [-0.024, -0.34, 0.022], [0.034 + grow, 0.075, 0.036 + grow]), 0.03); // vaste interne
  return smin(d, ell(l, [0, -0.24, -0.034], [0.046 + grow, 0.15, 0.042 + grow]), 0.04); // ischios
};
const shorts: Sdf = (q) => {
  const p = mir(q), { t } = along(p), b = local('pelvis', p);
  let d = trunk(p, 0.0);
  d = smin(d, ell(b, [0.062, -0.022, -0.04], [0.067, 0.088, 0.067]), 0.04); // fessiers
  d = smin(d, thighShape(p, 0.004), 0.045);
  d += 0.006 * Math.exp(-((p[0] / 0.012) ** 2)) * (1 - sst(0.12, 0.2, t));
  d += 0.014 * sst(0.22, 0.29, t); // rentré sous le maillot
  const l = local('thighL', p);
  d = smax(d, t > 0.12 ? (t - 0.4) * SPINE_L : -1, 0.01);
  return smax(d, -l[1] - 0.305, 0.006);
};
const legSkin: Sdf = (q) => {
  const p = mir(q), l = local('thighL', p), s = local('shinL', p);
  let d = smax(thighShape(p, -0.001), l[1] + 0.27, 0.01);
  d = smin(d, ell(s, [0, 0.012, 0.012], [0.045, 0.055, 0.048]), 0.03); // genou
  let c = cone(s, [0, 0, 0], [0, -SHIN, 0], [0.05, 0.046, 0.044, 0.034, 0.028, 0.029]);
  c = smin(c, ell(s, [0.017, -0.13, -0.03], [0.036, 0.095, 0.036]), 0.022); // mollet
  c = smin(c, ell(s, [-0.018, -0.145, -0.028], [0.034, 0.1, 0.036]), 0.022);
  d = smin(d, c, 0.03);
  return smax(d, -s[1] - 0.33, 0.004);
};
const sock: Sdf = (q) => {
  const p = mir(q), s = local('shinL', p);
  let c = cone(s, [0, 0, 0], [0, -SHIN, 0], [0.054, 0.05, 0.048, 0.038, 0.032, 0.033]);
  c = smin(c, ell(s, [0.017, -0.13, -0.03], [0.04, 0.099, 0.04]), 0.022);
  c = smin(c, ell(s, [-0.018, -0.145, -0.028], [0.038, 0.104, 0.04]), 0.022);
  return smax(c, s[1] + 0.262, 0.006);
};
const armSkin: Sdf = (q) => {
  const p = mir(q), l = local('armL', p), f = local('foreL', p);
  let d = smax(upperArm(p, -0.001), l[1] + 0.15, 0.01);
  let c = cone(f, [0, 0, 0], [0, -FORE, 0], [0.039, 0.041, 0.035, 0.027, 0.024]);
  c = smin(c, ell(f, [0.012, -0.075, 0.01], [0.031, 0.075, 0.034]), 0.02);
  return smin(d, c, 0.022);
};
const glove: Sdf = (q) => {
  const h = local('handL', mir(q)), o = h;
  let d = cone(o, [0, 0.03, -0.085], [0.004, 0.034, -0.03], [0.026, 0.03]);
  d = smin(d, ell(o, [0.004, 0.032, -0.01], [0.039, 0.021, 0.048]), 0.02); // paume sur la cocotte
  for (let i = 0; i < 4; i++) { // doigts repliés autour de la cocotte, vers le levier
    const z = 0.034 - i * 0.021, k = i === 0 ? 0.012 : 0;
    d = smin(d, cone(o, [0.03, 0.03, z], [0.036, -0.004, z + 0.012 + k], [0.0115, 0.0105]), 0.008);
    d = smin(d, cone(o, [0.036, -0.004, z + 0.012 + k], [0.014, -0.026, z + 0.018 + k], [0.0105, 0.009]), 0.006);
  }
  return smin(d, cone(o, [-0.02, 0.03, -0.012], [-0.031, 0.008, 0.032], [0.014, 0.0105]), 0.012); // pouce
};
const footShape = (f: P) => {
  let d = ell(f, [0.002, 0.03, 0.022], [0.041, 0.029, 0.076]);
  d = smin(d, cone(f, [0, 0.04, 0.02], [0, 0.056, -0.13], [0.028, 0.032, 0.029]), 0.03);
  return smin(d, ell(f, [0, 0.03, -0.14], [0.028, 0.034, 0.038]), 0.025);
};
const shoe: Sdf = (q) => {
  const f = local('footL', mir(q));
  let d = smin(footShape(f), cone(f, [0, 0.055, -0.115], [0, 0.094, -0.125], [0.037, 0.036]), 0.025);
  d = smax(d, f[1] - 0.098 - (f[2] + 0.125) * 0.25, 0.008);
  return smax(d, 0.014 - f[1], 0.006);
};
const sole: Sdf = (q) => { const f = local('footL', mir(q)); return smax(footShape([f[0], 0.036, f[2]]) - 0.004, Math.abs(f[1] - 0.012) - 0.007, 0.004); };
const dial: Sdf = (q) => { const f = local('footL', mir(q)); return ell(f, [0.036, 0.062, -0.055], [0.011, 0.012, 0.012]); };

// ---- Tête ----
const head = (g: (h: P) => number): Sdf => (q) => g(local('head', mir(q)));
const skull = (h: P, g = 0) => ell(h, [0, 0.022, -0.012], [0.076 + g, 0.092 + g, 0.095 + g]);
const face = head((h) => {
  let d = skull(h);
  d = smin(d, ell(h, [0, -0.045, 0.03], [0.054, 0.058, 0.054]), 0.045); // mâchoire
  d = smin(d, ell(h, [0, -0.085, 0.062], [0.02, 0.016, 0.018]), 0.03); // menton
  d = smin(d, cone(h, [0, 0.008, 0.083], [0, -0.022, 0.101], [0.007, 0.0125]), 0.014); // nez
  return smin(d, ell(h, [0.079, -0.006, -0.012], [0.009, 0.03, 0.018]), 0.006); // oreilles
});
const neck: Sdf = (q) => {
  const p = mir(q), h = bones.head.position, n = neckP;
  return cone(p, [0, n.y - 0.03, n.z - 0.03], [0, h.y - 0.035, h.z - 0.03], [0.064, 0.055, 0.054]);
};
const skinHead: Sdf = (q) => smin(face(q), neck(q), 0.03);
const hair = head((h) => smax(smax(skull(h, 0.005), h[2] - 0.004 + Math.max(0, h[1]) * 0.2, 0.01), -0.062 - h[1] - h[2] * 0.15, 0.014));
const domeOut = (h: P, g = 0) => {
  let d = ell(h, [0, 0.04, -0.016], [0.1 + g, 0.092 + g, 0.138 + g]);
  d = smin(d, ell(h, [0, 0.03, -0.115], [0.062 + g, 0.055 + g, 0.055 + g]), 0.04); // arrière fuyant
  return smax(d, (0.026 - h[1] + clamp(h[2] * 0.12, -0.02, 0.02) - 0.045 * sst(0.02, -0.06, h[2])), 0.01);
};
const slots = (h: P) => {
  const a = Math.atan2(h[2] + 0.016, h[1] - 0.0); // 0 au sommet, positif vers l'avant
  const slot = (x0: number, w: number, from: number, to: number, lean = 0) => {
    const m = (from + to) / 2, half = (to - from) / 2, s = Math.abs(a - m) / half;
    return smax(Math.abs(h[0] - x0 - lean * a) - w * Math.sqrt(Math.max(0, 1 - s ** 3)), (s - 1) * half * 0.11, 0.004);
  };
  return Math.min(slot(0, 0.0115, 0.42, 1.2), slot(0.037, 0.0105, -0.1, 1.1, 0.004), slot(0.069, 0.009, 0.0, 0.95, -0.008),
    slot(0.0, 0.0085, -1.5, -0.45), slot(0.03, 0.0085, -1.45, -0.35, -0.004), slot(0.06, 0.008, -1.25, -0.25, 0.0));
};
const shell = head((h) => smax(domeOut(h), -slots(h), 0.005));
const inner = head((h) => domeOut(h, -0.011));
const trim = head((h) => smax(domeOut(h, 0.0035), Math.abs(h[1] - 0.012 + sst(0.02, -0.06, h[2]) * 0.034 - clamp(h[2] * 0.12, -0.02, 0.02) - 0.02) - 0.0055, 0.003));
const lens = head((h) => smax(ell(h, [0, 0.0, -0.006], [0.086, 0.12, 0.112]), Math.max(Math.abs(h[1] - 0.002) - 0.025 + Math.max(0, 0.05 - h[2]) * 0.12, 0.018 - h[2]), 0.006));
const collar: Sdf = (q) => { const c = local('chest', mir(q)); return smax(neck(q) - 0.007, Math.abs(c[1] - 0.283) - 0.017, 0.005); };

// ---- Peau du squelette : quel os entraîne quel point ----
type W = [BoneName, number][];
const side = (p: P) => (p[0] >= 0 ? 'L' : 'R');
const armW = (p: P): W => {
  const s = side(p), l = local('armL', mir(p)), f = local('foreL', mir(p));
  const e = sst(-0.045, 0.045, -f[1]), a = sst(-0.045, 0.075, -l[1]) * sst(0.1, 0.17, Math.abs(p[0]));
  return e > 0 && a > 0.99 ? [[`fore${s}`, e], [`arm${s}`, 1 - e]] : [[`arm${s}`, a], ['chest', 1 - a]];
};
const trunkW = (p: P): W => { const t = along(p).t, c = sst(0.34, 0.62, t); return [['chest', c], ['pelvis', 1 - c]]; };
const jerseyW = (p: P): W => { const a = armW(p); return a[1][0] === 'chest' && a[0][1] < 0.01 ? trunkW(p) : a; };
const legW = (p: P): W => {
  const s = side(p), k = local('shinL', mir(p)), e = sst(-0.05, 0.05, -k[1]);
  return [[`shin${s}`, e], [`thigh${s}`, 1 - e]];
};
const shortsW = (p: P): W => {
  const s = side(p), l = local('thighL', mir(p)), e = sst(-0.03, 0.15, -l[1] + l[2] * 0.25) * sst(0.0, 0.035, Math.abs(p[0]));
  return e > 0.004 ? [[`thigh${s}`, e], ['pelvis', 1 - e]] : trunkW(p);
};
const rigid = (n: string) => (p: P): W => [[(/hand|foot/.test(n) ? n + side(p) : n) as BoneName, 1]];
const neckW = (p: P): W => { const h = local('head', p), e = sst(-0.17, -0.06, h[1]); return [['head', e], ['chest', 1 - e]]; };

// ---- Couleurs : zone de l'atlas de chaque triangle ----
type Uv = (p: P) => [number, number];
interface Chart { rect: readonly number[]; f: Uv } // f : angle (0..1, bouclé) et hauteur (0..1)
const sw = (s: Swatch): Chart => ({ rect: [SWATCHES.indexOf(s) * ATLAS.swatch + 32, ATLAS.swatchY + 32, 0, 0], f: () => [0.5, 0.5] });
const torsoC: Chart = { rect: ATLAS.torso, f: (p) => { const { t, n } = along(p); return [0.5 + Math.atan2(-p[0], n) / (2 * Math.PI), 1 - t]; } };
const turn = (bone: BoneName, from: number, to: number): Uv => (p) => { const l = local(bone, mir(p)); return [0.5 + Math.atan2(-l[2], l[0]) / (2 * Math.PI), clamp((-l[1] - from) / (to - from))]; };
const sleeveC = [ATLAS.sleeve, ATLAS.sleeveR].map((rect): Chart => ({ rect, f: turn('armL', 0, 0.2) }));
const shortsC: Chart = { rect: ATLAS.shorts, f: turn('thighL', 0, 0.31) };
const sockC: Chart = { rect: ATLAS.sock, f: turn('shinL', 0.25, 0.44) };

interface Part { f: Sdf; cell: number; lo: number; w: (p: P) => W; chart: (p: P) => Chart; box: [P, P]; err?: number }
const one = (c: Chart) => () => c;
const around = (n: BoneName, r: number, dy = 0): [P, P] => { const c = v3(0, dy, 0).applyMatrix4(bones[n].matrixWorld), x = Math.abs(c.x) + r; return [[-x, c.y - r, c.z - r], [x, c.y + r, c.z + r]]; };
const parts: Part[] = [
  { f: jersey, cell: 0.0145, lo: 0.0035, w: jerseyW, box: [[-0.36, 0.85, -0.5], [0.36, 1.5, 0.4]], chart: (p) => (armW(p)[0][0].startsWith('fore') || (armW(p)[0][0].startsWith('arm') && armW(p)[0][1] > 0.6) ? sleeveC[p[0] < 0 ? 1 : 0] : torsoC) },
  { f: collar, cell: 0.01, lo: 0.003, w: () => [['chest', 1]], box: [[-0.12, 1.1, 0.0], [0.12, 1.45, 0.35]], chart: one(sw('collar')) },
  { f: shorts, cell: 0.0155, lo: 0.0035, w: shortsW, box: [[-0.26, 0.6, -0.6], [0.26, 1.35, 0.3]], chart: (p) => (-local('thighL', mir(p))[1] > 0.1 ? shortsC : sw('black')) },
  { f: legSkin, cell: 0.0125, lo: 0.003, w: legW, box: [[-0.24, 0.2, -0.45], [0.24, 1.1, 0.35]], chart: one(sw('skin')) },
  { f: sock, cell: 0.0125, lo: 0.003, w: (p) => [[`shin${side(p)}`, 1]], box: [[-0.24, 0.1, -0.5], [0.24, 0.7, 0.3]], chart: one(sockC) },
  { f: armSkin, cell: 0.0115, lo: 0.003, w: armW, box: [[-0.42, 0.8, -0.1], [0.42, 1.35, 0.55]], chart: one(sw('skin')) },
  { f: glove, cell: 0.007, lo: 0.004, w: rigid('hand'), box: around('handL', 0.13), chart: one(sw('glove')) },
  { f: shoe, cell: 0.0095, lo: 0.0035, w: rigid('foot'), box: around('footL', 0.21), chart: one(sw('shoe')) },
  { f: sole, cell: 0.0075, lo: 0.004, w: rigid('foot'), box: around('footL', 0.21), chart: one(sw('sole')) },
  { f: dial, cell: 0.006, lo: 0, w: rigid('foot'), box: around('footL', 0.12), chart: one(sw('accent')) },
  { f: skinHead, cell: 0.0095, lo: 0.0035, w: neckW, box: around('head', 0.23, -0.06), chart: one(sw('skin')) },
  { f: hair, cell: 0.0095, lo: 0.004, w: rigid('head'), box: around('head', 0.15), chart: one(sw('hair')) },
  { f: inner, cell: 0.012, lo: 0.004, w: rigid('head'), box: around('head', 0.2), chart: one(sw('dark')) },
  { f: shell, cell: 0.0062, lo: 0.003, w: rigid('head'), box: around('head', 0.2), chart: one(sw('helmet')) },
  { f: trim, cell: 0.0062, lo: 0, w: rigid('head'), box: around('head', 0.2), chart: one(sw('helmetTrim')) },
  { f: lens, cell: 0.0075, lo: 0.003, w: rigid('head'), box: around('head', 0.16), chart: one(sw('lens')) },
];
const allSolid = [jersey, shorts, legSkin, armSkin, skinHead, shell, glove, shoe, sock];

// ---- Maillage (surface nets), sommets ramenés sur la vraie surface ----
function mesh(f: Sdf, cell: number, [lo, hi]: [P, P]) {
  const nx = 2 * Math.ceil(hi[0] / cell) + 2, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const x0 = -((nx - 1) / 2) * cell, D = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // le modèle est symétrique : on ne calcule que la moitié
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = nx >> 1; i < nx; i++) D[id(i, j, k)] = D[id(nx - 1 - i, j, k)] = f([x0 + i * cell, lo[1] + j * cell, lo[2] + k * cell]);
  const vid = new Int32Array(D.length).fill(-1), V: P[] = [], tris: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, u = e & 1, v = (e >> 1) & 1;
      const o0 = [0, 0, 0]; o0[(ax + 1) % 3] = u; o0[(ax + 2) % 3] = v;
      const o1 = [...o0]; o1[ax] = 1;
      const a = D[id(i + o0[0], j + o0[1], k + o0[2])], b = D[id(i + o1[0], j + o1[1], k + o1[2])];
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b); n++;
      sx += o0[0] + (o1[0] - o0[0]) * t; sy += o0[1] + (o1[1] - o0[1]) * t; sz += o0[2] + (o1[2] - o0[2]) * t;
    }
    if (!n) continue;
    vid[id(i, j, k)] = V.length;
    V.push([x0 + (i + sx / n) * cell, lo[1] + (j + sy / n) * cell, lo[2] + (k + sz / n) * cell]);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) for (let ax = 0; ax < 3; ax++) {
    const o = [i, j, k], n = [...o]; n[ax]++;
    const a = D[id(i, j, k)] < 0, b = D[id(n[0], n[1], n[2])] < 0;
    if (a === b) continue;
    const c = (u: number, v: number) => { const q = [...o]; q[(ax + 1) % 3] -= u; q[(ax + 2) % 3] -= v; return vid[id(q[0], q[1], q[2])]; };
    const q = [c(1, 1), c(0, 1), c(0, 0), c(1, 0)];
    if (q.includes(-1)) continue;
    if (a) tris.push(q[0], q[1], q[2], q[0], q[2], q[3]); else tris.push(q[0], q[2], q[1], q[0], q[3], q[2]);
  }
  const h = 0.0012, N: P[] = [];
  const grad = (p: P): P => {
    const g: P = [f([p[0] + h, p[1], p[2]]) - f([p[0] - h, p[1], p[2]]), f([p[0], p[1] + h, p[2]]) - f([p[0], p[1] - h, p[2]]), f([p[0], p[1], p[2] + h]) - f([p[0], p[1], p[2] - h])];
    const l = Math.hypot(...g) || 1; return [g[0] / l, g[1] / l, g[2] / l];
  };
  for (const p of V) {
    const from: P = [...p];
    for (let s = 0; s < 3; s++) { const d = clamp(f(p), -cell * 0.4, cell * 0.4), g = grad(p); p[0] -= g[0] * d; p[1] -= g[1] * d; p[2] -= g[2] * d; }
    if (Math.hypot(p[0] - from[0], p[1] - from[1], p[2] - from[2]) > cell * 0.8) { p[0] = from[0]; p[1] = from[1]; p[2] = from[2]; }
    N.push(grad(p));
  }
  straighten(V, N, tris);
  return { V, N, tris };
}
/** Là où le volume a un pli de calcul (dos arrondi), la normale part de travers : on reprend celle des triangles voisins. */
function straighten(V: P[], N: P[], tris: number[]) {
  const G: P[] = V.map(() => [0, 0, 0]);
  for (let q = 0; q < tris.length; q += 3) {
    const [a, b, c] = [V[tris[q]], V[tris[q + 1]], V[tris[q + 2]]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) G[tris[q + k]][e] += n[e];
  }
  let bad = 0;
  G.forEach((g, i) => { const l = Math.hypot(...g); if (!l) return; const n = g.map((x) => x / l) as P; if (n[0] * N[i][0] + n[1] * N[i][1] + n[2] * N[i][2] < 0.94) { N[i] = n; bad++; } });
  console.log('normales redressées', bad, '/', V.length);
}

/** Retire les triangles inutiles là où la surface est plate, à une erreur (m) près. */
await MeshoptSimplifier.ready;
function lighten(m: ReturnType<typeof mesh>, err: number) {
  const [idx] = MeshoptSimplifier.simplify(new Uint32Array(m.tris), new Float32Array(m.V.flat()), 3, 0, err, ['ErrorAbsolute']);
  m.tris = [...idx];
}
const memo = new Map<Sdf, ReturnType<typeof mesh>>();

const pack: { v: number; t: number; bytes: Uint8Array[] }[] = [];
for (const lod of ['cell', 'lo'] as const) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ao: number[] = [], bi: number[] = [], bw: number[] = [], idx: number[] = [];
  for (const part of parts) {
    if (!part[lod]) continue;
    const m = { ...(memo.get(part.f) ?? mesh(part.f, part.cell, part.box)) }, before = idx.length;
    memo.set(part.f, { ...m });
    lighten(m, lod === 'cell' ? part.err ?? 0.0009 : part.lo);
    const seen = new Map<string, number>();
    for (let q = 0; q < m.tris.length; q += 3) {
      const t = [m.tris[q], m.tris[q + 1], m.tris[q + 2]], c = [0, 1, 2].map((a) => t.reduce((s, i) => s + m.V[i][a], 0) / 3) as P;
      const chart = part.chart(c), mid = chart.f(c)[0];
      for (const i of t) {
        const p = m.V[i]; let [u, v] = chart.f(p);
        u -= Math.round(u - mid); u = clamp(u, 0.004, 0.996); v = clamp(v, 0.006, 0.994); // couture de l'atlas
        const X = Math.round(((chart.rect[0] + u * chart.rect[2]) / 1024) * 65535), Y = Math.round(((chart.rect[1] + v * chart.rect[3]) / 1024) * 65535);
        const key = `${i},${X},${Y}`;
        let k = seen.get(key);
        if (k === undefined) {
          k = pos.length / 3; seen.set(key, k);
          const n = m.N[i];
          pos.push(...p); nor.push(...n); uv.push(X, Y);
          let occ = 0;
          for (const [r, w] of [[0.012, 1], [0.03, 0.8], [0.065, 0.55], [0.12, 0.35]]) {
            const s: P = [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
            occ += w * clamp((r - Math.min(...allSolid.map((g) => g(s)))) / r);
          }
          ao.push(Math.round(255 * clamp(1 - occ * 0.36, 0.3, 1)));
          const w = part.w(p).slice(0, 2);
          const a = Math.round(w[0][1] * 255);
          bi.push(BONES.indexOf(w[0][0]), BONES.indexOf((w[1] ?? w[0])[0])); bw.push(a);
        }
        idx.push(k);
      }
    }
    console.log(lod, parts.indexOf(part), (idx.length - before) / 3, 'triangles');
  }
  const nv = pos.length / 3;
  if (nv > 65535) throw new Error('trop de sommets');
  // boîte fixe −1..1,6 m : positions sur 16 bits (≈ 0,04 mm)
  const P16 = new Uint16Array(pos.map((x) => Math.round(((x + 1) / 2.6) * 65535)));
  const bytes = [P16, new Int8Array(nor.map((x) => Math.round(clamp(x, -1, 1) * 127))), new Uint16Array(uv), new Uint8Array(ao), new Uint8Array(bi), new Uint8Array(bw), new Uint16Array(idx)].map((a) => new Uint8Array(a.buffer));
  pack.push({ v: nv, t: idx.length / 3, bytes });
  console.log(lod, nv, 'sommets', idx.length / 3, 'triangles');
}
const b64 = (p: (typeof pack)[0]) => Buffer.concat(p.bytes).toString('base64');
writeFileSync('src/riderbody.ts', `// Fichier produit par tools/cycliste/sculpte.ts : ne pas modifier à la main.
export const BODY = {
  hi: { v: ${pack[0].v}, t: ${pack[0].t}, data: '${b64(pack[0])}' },
  lo: { v: ${pack[1].v}, t: ${pack[1].t}, data: '${b64(pack[1])}' },
};
`);

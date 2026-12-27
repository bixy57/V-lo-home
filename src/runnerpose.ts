// Squelette du coureur : cotes, foulée et pose des os. La pose de repos doit
// rester celle du corps sculpté (runnerbody.ts). Mêmes os et même atlas de couleurs que le cycliste (riderpose.ts).
import * as THREE from 'three';

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---- Cotes (m), +z = vers l'avant, +x = côté gauche du coureur, origine au sol sous le bassin ----
export const HIP_X = 0.085, SHOULDER_X = 0.172;
export const THIGH = 0.45, SHIN = 0.44, UPPER_ARM = 0.285, FOREARM = 0.26;
const LOW_BACK = 0.25, UP_BACK = 0.27, FOOT_X = 0.075;
/** Cheville et poignet, dans le repère de la chaussure (origine sous l'avant du pied) et de la main. */
const ANKLE = v3(0, 0.1, -0.125), WRIST = v3(0, 0.028, -0.075);

/** Ordre des os : les indices sont enregistrés dans le maillage. */
export const BONES = ['pelvis', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] as const;
export type BoneName = (typeof BONES)[number];
export type Bones = Record<BoneName, THREE.Object3D>;

/** Gauche puis droite pour les membres. */
export interface Pose {
  hipY: number; hipZ: number;
  lean: number;
  /** rotation du bassin et des épaules autour de la verticale */
  twist: number; shoulders: number;
  /** bascule du bassin vers la jambe en l'air */
  drop: number;
  /** avant du pied : hauteur, position vers l'avant ; pointe vers le bas si l'angle est positif */
  feet: [Foot, Foot];
  /** bras : balancement (vers l'avant) et flexion du coude */
  arms: [[number, number], [number, number]];
  headPitch: number; headYaw: number;
}
export interface Foot { y: number; z: number; pitch: number }

const still: Foot = { y: 0, z: 0.13, pitch: 0 };
/** Pose de repos du maillage : genoux et coudes à mi-course, membres écartés du corps, symétrique. */
export const BIND: Pose = { hipY: 0.9, hipZ: -0.06, lean: 0.06, twist: 0, shoulders: 0, drop: 0, feet: [still, still], arms: [[0.1, 1], [0.1, 1]], headPitch: 0, headYaw: 0 };

const X = v3(0, 0, 0), Y = v3(0, 0, 0), Z = v3(0, 0, 0), B = new THREE.Matrix4();
/** Os de a vers b : +y remonte vers a, x reste sur l'axe de la charnière. */
function aim(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, hinge: THREE.Vector3) {
  Y.copy(a).sub(b).normalize();
  X.copy(hinge).addScaledVector(Y, -hinge.dot(Y)).normalize();
  Z.crossVectors(X, Y);
  o.position.copy(a);
  o.quaternion.setFromRotationMatrix(B.makeBasis(X, Y, Z));
}
const SIDE = v3(1, 0, 0);

export function setPose(b: Bones, p: Pose) {
  const hip = v3(0, p.hipY, p.hipZ);
  b.pelvis.position.copy(hip);
  b.pelvis.rotation.set(p.lean * 0.8, p.twist, p.drop);
  const mid = v3(0, LOW_BACK, 0).applyQuaternion(b.pelvis.quaternion).add(hip);
  b.chest.position.copy(mid);
  b.chest.rotation.set(p.lean * 1.15, p.shoulders, -p.drop * 0.6);
  const chest = (x: number, y: number, z: number) => v3(x, y, z).applyQuaternion(b.chest.quaternion).add(mid);
  b.head.position.copy(chest(0, UP_BACK + 0.145, 0.022));
  b.head.rotation.set(p.headPitch, p.headYaw, 0);

  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R', f = p.feet[s > 0 ? 0 : 1], [swing, flex] = p.arms[s > 0 ? 0 : 1];
    // ---- jambe : le pied est donné, le genou se déduit ----
    const foot = b[`foot${k}`], hipJ = v3(s * HIP_X, 0, 0).applyQuaternion(b.pelvis.quaternion).add(hip);
    foot.rotation.set(f.pitch, s * 0.08, 0);
    const back = ANKLE.clone().applyQuaternion(foot.quaternion), ankle = v3(s * FOOT_X, f.y, f.z).add(back);
    const leg = ankle.clone().sub(hipJ), full = (THIGH + SHIN) * 0.992;
    if (leg.length() > full) ankle.copy(hipJ).add(leg.setLength(full)); // jambe tendue : le pied suit, il ne s'étire pas
    foot.position.copy(ankle).sub(back);
    const d = ankle.distanceTo(hipJ), dir = ankle.clone().sub(hipJ).normalize(), along = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d);
    const pole = v3(s * 0.04, 0.25, 1); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const knee = hipJ.clone().addScaledVector(dir, along).addScaledVector(pole, Math.sqrt(Math.max(0, THIGH * THIGH - along * along)));
    aim(b[`thigh${k}`], hipJ, knee, SIDE);
    aim(b[`shin${k}`], knee, ankle, SIDE);
    // ---- bras : angles donnés, la main croise un peu devant le buste quand elle avance ----
    const sh = chest(s * SHOULDER_X, UP_BACK - 0.048, 0), out = 0.2 - swing * 0.05, a = swing, q = b.chest.quaternion;
    const elbow = v3(s * Math.sin(out), -Math.cos(out) * Math.cos(a), Math.cos(out) * Math.sin(a)).multiplyScalar(UPPER_ARM).applyQuaternion(q).add(sh);
    const g = a + flex, fore = v3(-s * (0.12 + Math.max(0, swing) * 0.35) * Math.min(1, flex), -Math.cos(g), Math.sin(g)).normalize().applyQuaternion(q);
    const wrist = elbow.clone().addScaledVector(fore, FOREARM);
    const hinge = SIDE.clone().applyQuaternion(q);
    aim(b[`arm${k}`], sh, elbow, hinge);
    aim(b[`fore${k}`], elbow, wrist, hinge);
    // main fermée, paume vers la cuisse, pouce au-dessus
    const hand = b[`hand${k}`];
    Z.copy(fore); Y.set(s, 0, 0).applyQuaternion(q); Y.addScaledVector(Z, -Y.dot(Z)).normalize(); X.crossVectors(Y, Z);
    hand.quaternion.setFromRotationMatrix(B.makeBasis(X, Y, Z));
    hand.position.copy(wrist).sub(WRIST.clone().applyQuaternion(hand.quaternion));
  }
}

export function makeBones(create: () => THREE.Object3D): Bones {
  return Object.fromEntries(BONES.map((n) => { const o = create(); o.name = n; return [n, o]; })) as Bones;
}

// ---------- Foulée ----------
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Cadence (pas par minute) et part du cycle passée au sol, selon la vitesse : marche puis course vers 7 km/h. */
export function stride(v: number) {
  const run = sst(1.7, 2.2, v);
  return { run, steps: mix(70 + 34 * v, 148 + 7 * v, run), duty: mix(0.62, clamp(0.44 - 0.036 * v, 0.22, 0.4), run) };
}

/**
 * Pose à la phase ph (0 à 1, un cycle = deux pas) et à la vitesse v (m/s).
 * Au sol, le pied recule exactement à la vitesse du décor : il ne glisse pas sur la route.
 */
export function gait(ph: number, v: number, slope: number, t: number): Pose {
  const { run, steps, duty } = stride(v), amp = sst(0, 0.8, v), cycle = 120 / steps, L = v * cycle * duty, T2 = Math.PI * 2;
  const lift = amp * mix(0.05, 0.13 + 0.035 * v, run), front = 0.07 + L * mix(0.52, 0.42, run), back = front - L;
  const foot = (p: number): Foot => {
    p -= Math.floor(p);
    const land = -0.16 * amp, off = mix(0.62, 0.85, run) * amp;
    if (p < duty) { const u = p / duty; return { y: 0, z: front - L * u, pitch: land * (1 - sst(0, 0.18, u)) + off * sst(0.5, 1, u) }; }
    // en l'air : le talon remonte vers la fesse, puis le genou passe devant ; départ et arrivée à la vitesse du sol
    const u = (p - duty) / (1 - duty), m = -v * cycle * (1 - duty), u2 = u * u, u3 = u2 * u;
    const z = (2 * u3 - 3 * u2 + 1) * back + (u3 - 2 * u2 + u) * m + (-2 * u3 + 3 * u2) * front + (u3 - u2) * m * 0.5;
    const e = Math.pow(u, 0.75);
    return { y: lift * Math.sin(Math.PI * e) * (1.15 - 0.3 * u), z, pitch: mix(off + amp * run * 0.75 * Math.sin(Math.PI * clamp(u / 0.75)), land, sst(0.25, 0.95, u)) };
  };
  const right = ph + 0.5, c = Math.cos(ph * T2 - duty * Math.PI), mid = Math.cos((ph - duty / 2) * T2 * 2);
  const bob = amp * mix(0.014 * mid, -0.034 * mid, run), arm = amp * mix(0.38, 0.52 + 0.03 * v, run), flex = mix(0.35, 1.55, run);
  // sur une pente, la route est inclinée mais le corps reste d'aplomb, un peu penché dans la côte
  const tilt = Math.atan(slope), lean = mix(0.03, 0.09 + 0.012 * v, run) * amp + tilt * 1.15;
  const swing = (k: number): [number, number] => [-0.08 * run + arm * k, flex + amp * 0.22 * k];
  return {
    hipY: mix(0.965, 0.915, run * amp) - amp * (1 - run) * 0.02 + bob, hipZ: -0.035 + tilt * 0.75, lean,
    twist: -0.11 * amp * c, shoulders: 0.16 * amp * c, drop: 0.045 * amp * Math.sin(ph * T2 - duty * Math.PI) * -1,
    feet: [foot(ph), foot(right)], arms: [swing(-c), swing(c)],
    headPitch: 0.03 + tilt * 0.5, headYaw: Math.sin(t * 0.4) * 0.06,
  };
}

// ---- Atlas de couleurs (repère 1024 × 1024, origine en haut à gauche) ----
export const ATLAS = { size: 1024, torso: [0, 0, 1024, 512], sleeve: [0, 512, 512, 192], shorts: [512, 512, 512, 256], sock: [0, 704, 512, 128], swatchY: 960, swatch: 64 } as const;
export const SWATCHES = ['skin', 'hair', 'shoe', 'sole', 'dark', 'accent', 'black', 'collar'] as const;
export type Swatch = (typeof SWATCHES)[number];

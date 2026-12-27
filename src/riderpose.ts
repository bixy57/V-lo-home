// Squelette du cycliste : cotes, cinématique inverse et pose des os. Partagé par l'appli (src/rider3d.ts)
// et par l'outil qui sculpte le corps (tools/cycliste/sculpte.ts) : les deux doivent voir la même pose de repos.
import * as THREE from 'three';

export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---- Cotes (m), +z = vers l'avant, +x = côté gauche du cycliste, origine au sol sous le vélo ----
export const BB = v3(0, 0.27, -0.08);
export const CRANK = 0.17;
export const HOOD = v3(0.2, 0.9, 0.52); // cocotte de gauche
const HIP_Y = 1.045, HIP_Z = -0.3, HIP_X = 0.085, SHOULDER_X = 0.172;
const THIGH = 0.45, SHIN = 0.44, UPPER_ARM = 0.285, FOREARM = 0.27;
const LOW_BACK = 0.25, UP_BACK = 0.27;
/** Cheville et poignet, dans le repère de la chaussure et de la main. */
const ANKLE = v3(0, 0.1, -0.125), WRIST = v3(0, 0.028, -0.075);

/** Ordre des os, gauche puis droite pour les membres : les indices sont enregistrés dans le maillage. */
export const BONES = ['pelvis', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] as const;
export type BoneName = (typeof BONES)[number];
export type Bones = Record<BoneName, THREE.Object3D>;

export interface Pose {
  /** Angle du pédalier pour chaque pied (gauche, droite). */
  feet: [number, number];
  /** Inclinaison du dos depuis la verticale (rad). */
  lean: number;
  stand: number;
  sway: number;
  rock: number;
  breath: number;
  headPitch: number;
  headYaw: number;
}

/** Pose de repos du maillage : jambes au milieu de leur course, symétriques. */
export const BIND: Pose = { feet: [0.75, 0.75], lean: 1.16, stand: 0, sway: 0, rock: 0, breath: 0, headPitch: -0.12, headYaw: 0 };

/** Cinématique inverse à deux segments : renvoie l'articulation du milieu et le bout réellement atteint. */
function ik(a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const ac = c.clone().sub(a);
  // membre presque tendu : on freine l'extension au lieu de la bloquer d'un coup, sinon le genou claque
  const full = l1 + l2, soft = full * 0.96, room = full * 0.036, len = ac.length();
  const d = len <= soft ? len : soft + room * (1 - Math.exp(-(len - soft) / room));
  const dir = ac.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return a.clone().addScaledVector(dir, x).addScaledVector(side, h);
}

const X = v3(0, 0, 0), Y = v3(0, 0, 0), Z = v3(0, 0, 0), B = new THREE.Matrix4();
/** Os de a vers b : +y remonte vers a, x reste sur l'axe de la charnière. */
function aim(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, hinge: THREE.Vector3) {
  Y.copy(a).sub(b).normalize();
  X.copy(hinge).addScaledVector(Y, -hinge.dot(Y)).normalize();
  Z.crossVectors(X, Y);
  o.position.copy(a);
  o.quaternion.setFromRotationMatrix(B.makeBasis(X, Y, Z));
}

export function setPose(b: Bones, p: Pose) {
  // bassin : sur la selle, ou relevé et avancé en danseuse
  const hip = v3(p.sway, HIP_Y + p.stand * 0.02, HIP_Z + p.stand * 0.17);
  const low = p.lean - 0.24, up = p.lean + 0.22; // dos arrondi : le haut est plus couché que le bas
  b.pelvis.position.copy(hip);
  b.pelvis.rotation.set(low, 0, -p.sway * 3);
  const mid = hip.clone().add(v3(p.sway * -1.5, Math.cos(low) * LOW_BACK, Math.sin(low) * LOW_BACK));
  b.chest.position.copy(mid);
  b.chest.rotation.set(up + p.breath, p.sway * 3, -p.rock * 0.08);
  const chest = (x: number, y: number, z: number) => v3(x, y, z).applyQuaternion(b.chest.quaternion).add(mid);

  b.head.position.copy(chest(0, UP_BACK + 0.1, -0.135));
  b.head.rotation.set(p.headPitch, p.headYaw, -p.rock * 0.1);

  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R', a = p.feet[s > 0 ? 0 : 1];
    // jambe : la cheville suit la pédale, le talon descend un peu en bas de course
    const foot = b[`foot${k}`];
    foot.position.set(s * 0.115, BB.y - Math.cos(a) * CRANK, BB.z - Math.sin(a) * CRANK);
    foot.rotation.set(0.2 - Math.cos(a) * 0.14 + Math.sin(a) * 0.1, s * 0.06, 0);
    const ankle = ANKLE.clone().applyQuaternion(foot.quaternion).add(foot.position);
    const hipJ = v3(s * HIP_X, 0, 0).applyQuaternion(b.pelvis.quaternion).add(hip);
    const knee = ik(hipJ, ankle, THIGH, SHIN, v3(s * 0.05, 0.2, 1));
    aim(b[`thigh${k}`], hipJ, knee, v3(1, 0, 0));
    aim(b[`shin${k}`], knee, ankle, v3(1, 0, 0));
    // bras : mains sur les cocottes, coudes souples et rentrés
    const hand = b[`hand${k}`];
    hand.position.set(s * HOOD.x, HOOD.y, HOOD.z);
    hand.rotation.set(0, s * 0.08, 0);
    const wrist = WRIST.clone().applyQuaternion(hand.quaternion).add(hand.position);
    const sh = chest(s * SHOULDER_X, UP_BACK - 0.03, 0.015);
    const elbow = ik(sh, wrist, UPPER_ARM, FOREARM, v3(s * 0.75, -1, -0.35));
    aim(b[`arm${k}`], sh, elbow, v3(1, 0, 0));
    aim(b[`fore${k}`], elbow, wrist, v3(1, 0, 0));
  }
}

export function makeBones(create: () => THREE.Object3D): Bones {
  return Object.fromEntries(BONES.map((n) => { const o = create(); o.name = n; return [n, o]; })) as Bones;
}

// ---- Atlas de couleurs du cycliste (repère 1024 × 1024, origine en haut à gauche) ----
export const ATLAS = {
  size: 1024,
  torso: [0, 0, 1024, 512],
  sleeve: [0, 512, 512, 192],
  /** manche droite à part, pour les maillots à deux couleurs */
  sleeveR: [512, 768, 512, 192],
  shorts: [512, 512, 512, 256],
  sock: [0, 704, 512, 128],
  swatchY: 960,
  swatch: 64,
} as const;
export const SWATCHES = ['skin', 'hair', 'shoe', 'sole', 'helmet', 'helmetTrim', 'lens', 'glove', 'dark', 'accent', 'black', 'collar'] as const;
export type Swatch = (typeof SWATCHES)[number];

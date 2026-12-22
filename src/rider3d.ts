// Cycliste 3D réaliste (modèle procédural original) : vélo de route complet, posture,
// pédalage par cinématique inverse, danseuse en montée, roues et pédalier animés.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Kit } from './avatar';

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---- Cotes du vélo (m), +z = vers l'avant, origine au sol sous le pédalier ----
const WHEEL_R = 0.336;
const REAR = v3(0, WHEEL_R, -0.5), FRONT = v3(0, WHEEL_R, 0.5);
const BB = v3(0, 0.27, -0.08);
const SEAT_TOP = v3(0, 0.8, -0.27);
const SADDLE = v3(0, 0.915, -0.31);
const HEAD_TOP = v3(0, 0.81, 0.36), HEAD_BOT = v3(0, 0.66, 0.4);
const BAR = v3(0, 0.85, 0.45);
const CRANK = 0.17;
const THIGH = 0.45, SHIN = 0.44, UPPER_ARM = 0.29, FOREARM = 0.28;

/** Matériaux partagés (créés une seule fois). */
const M = {
  tire: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }),
  rim: new THREE.MeshStandardMaterial({ color: '#2a2e33', roughness: 0.35, metalness: 0.6 }),
  metal: new THREE.MeshStandardMaterial({ color: '#c7ccd2', roughness: 0.3, metalness: 0.85 }),
  black: new THREE.MeshStandardMaterial({ color: '#1a1c1f', roughness: 0.55 }),
  tape: new THREE.MeshStandardMaterial({ color: '#202225', roughness: 0.8 }),
  skin: new THREE.MeshStandardMaterial({ color: '#d7a17a', roughness: 0.75 }),
  shoe: new THREE.MeshStandardMaterial({ color: '#f1f2f4', roughness: 0.45 }),
  sole: new THREE.MeshStandardMaterial({ color: '#202225', roughness: 0.6 }),
  lens: new THREE.MeshStandardMaterial({ color: '#0d0f12', roughness: 0.1, metalness: 0.9 }),
  spoke: new THREE.LineBasicMaterial({ color: '#9aa1a8', transparent: true, opacity: 0.6 }),
};

function texture(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 128, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Maillot : couleur de base + motif ; v = 0 en bas (taille), v = 1 en haut (épaules). */
function jerseyMaterial(kit: Kit) {
  const stripe = !kit.stripe || kit.stripe.startsWith('rgba') ? '#ffffff' : kit.stripe;
  const map = texture((ctx, w, h) => {
    ctx.fillStyle = kit.base; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = stripe;
    switch (kit.pattern) {
      case 'stripes': for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 12, h); break;
      case 'halves': ctx.fillRect(0, 0, w, h * 0.45); break;
      case 'chevron':
        ctx.beginPath(); ctx.moveTo(0, h * 0.35); ctx.lineTo(w / 2, h * 0.55); ctx.lineTo(w, h * 0.35);
        ctx.lineTo(w, h * 0.45); ctx.lineTo(w / 2, h * 0.65); ctx.lineTo(0, h * 0.45); ctx.fill(); break;
      default: ctx.fillRect(0, h * 0.42, w, h * 0.12);
    }
    // col et bas du maillot plus sombres, fermeture éclair
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, 0, w, h * 0.06); ctx.fillRect(0, h * 0.94, w, h * 0.06);
  });
  return new THREE.MeshStandardMaterial({ map, roughness: 0.62 });
}

/** Cuissard noir en haut, peau en bas (v = 1 côté hanche). */
const thighMat = new THREE.MeshStandardMaterial({ roughness: 0.7, map: texture((ctx, w, h) => {
  ctx.fillStyle = '#d7a17a'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#16181b'; ctx.fillRect(0, 0, w, h * 0.62);
  ctx.fillStyle = '#2b2f35'; ctx.fillRect(0, h * 0.6, w, h * 0.04);
}, 32, 64) });
/** Mollet : peau, chaussette blanche en bas (v = 0 côté cheville). */
const shinMat = new THREE.MeshStandardMaterial({ roughness: 0.75, map: texture((ctx, w, h) => {
  ctx.fillStyle = '#d7a17a'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(0, h * 0.8, w, h * 0.2);
}, 32, 64) });

function helmetMaterial(color: string) {
  const map = texture((ctx, w, h) => {
    ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    for (let i = 0; i < 5; i++) ctx.fillRect(10 + i * 24, h * 0.25, 9, h * 0.4); // aérations
  }, 128, 64);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.1 });
}

function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, r2 = r) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, len, 10), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  return m;
}

/** Membre (capsule) dont l'axe +y pointe de b vers a. */
function limb(len: number, r: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), mat);
  m.castShadow = true;
  return m;
}
function placeLimb(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, a.clone().sub(b).normalize());
}

/** Cinématique inverse à deux segments : renvoie l'articulation du milieu. */
function ik(a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const ac = c.clone().sub(a);
  // jambe presque tendue : on freine l'extension au lieu de la bloquer d'un coup, sinon le genou claque
  const full = l1 + l2, soft = full * 0.95, room = full * 0.045, len = ac.length();
  const d = len <= soft ? len : soft + room * (1 - Math.exp(-(len - soft) / room));
  const dir = ac.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  return a.clone().add(dir.multiplyScalar(x)).add(side.multiplyScalar(h));
}

/** Fusionne les pièces fixes d'un groupe qui partagent un matériau : beaucoup moins d'appels de dessin (peloton de 20). */
function mergeStatic(g: THREE.Object3D, keep: THREE.Object3D[] = []) {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of g.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || m.children.length || keep.includes(m) || Array.isArray(m.material) || m.name) continue;
    const list = byMat.get(m.material as THREE.Material) ?? [];
    list.push(m);
    byMat.set(m.material as THREE.Material, list);
  }
  for (const [mat, list] of byMat) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      m.updateMatrix();
      const geo = m.geometry.clone().applyMatrix4(m.matrix);
      return geo.index ? geo.toNonIndexed() : geo;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((x) => x.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = list.some((m) => m.castShadow);
    for (const m of list) { g.remove(m); m.geometry.dispose(); }
    g.add(mesh);
  }
}

function wheel(): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R - 0.014, 0.014, 10, 48), M.tire);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R - 0.05, 0.022, 6, 48), M.rim);
  rim.scale.z = 0.55;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 10), M.metal);
  hub.rotation.x = Math.PI / 2;
  const pts: number[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, side = i % 2 ? 0.035 : -0.035;
    pts.push(0, 0, side, Math.cos(a) * (WHEEL_R - 0.07), Math.sin(a) * (WHEEL_R - 0.07), 0);
  }
  const spokes = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), M.spoke);
  // tout ce qui tourne est dans « spin » (un tore qui tourne sur son axe ne se voit pas : ce sont les rayons
  // et la valve qui montrent la vitesse)
  const valve = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.012), M.metal);
  valve.position.set(0, WHEEL_R - 0.075, 0);
  const spin = new THREE.Group();
  spokes.name = 'spokes'; valve.name = 'valve';
  spin.add(tire, rim, spokes, valve);
  // à vive allure l'œil ne distingue plus les rayons : voile de flou qui apparaît avec la vitesse
  const blur = new THREE.Mesh(new THREE.CircleGeometry(WHEEL_R - 0.06, 32), new THREE.MeshBasicMaterial({ color: '#9aa3ab', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  g.add(spin, hub, blur);
  spin.name = 'spin'; blur.name = 'blur';
  mergeStatic(spin);
  tire.castShadow = rim.castShadow = true;
  g.rotation.y = Math.PI / 2; // axe de la roue = x
  const holder = new THREE.Group();
  holder.add(g);
  return holder;
}

export interface Rider3D {
  group: THREE.Group;
  /** Vélo + cycliste, incliné en danseuse. */
  body: THREE.Group;
  label?: THREE.Sprite;
  update(dt: number, cadence: number, speedMs: number, gradePct: number): void;
  dispose(): void;
  /** Affiche ou masque les petits détails (cyclistes lointains). */
  setDetail(on: boolean): void;
  /** Version simplifiée d'un seul tenant (cyclistes lointains) : 1 appel de dessin au lieu de ~30. */
  setFar(on: boolean): void;
  /** Angles cumulés (rad) du pédalier et des roues : sert aux mesures de cohérence. */
  angles(): { crank: number; wheel: number };
}

export function createRider(kit: Kit, opts: { frame?: string; name?: string } = {}): Rider3D {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const frameMat = new THREE.MeshStandardMaterial({ color: opts.frame ?? '#20252c', roughness: 0.28, metalness: 0.35 });
  const jersey = jerseyMaterial(kit);
  const helmet = helmetMaterial(kit.helmet ?? '#f7f7f7');

  // ---------- Vélo ----------
  const bike = new THREE.Group();
  body.add(bike);
  const rearW = wheel(), frontW = wheel();
  rearW.position.copy(REAR); frontW.position.copy(FRONT);
  bike.add(rearW, frontW);
  const frame = [
    tube(SEAT_TOP, HEAD_TOP, 0.022, frameMat, 0.019),
    tube(BB, HEAD_BOT, 0.028, frameMat, 0.024),
    tube(BB, SEAT_TOP, 0.022, frameMat),
    tube(HEAD_BOT, HEAD_TOP.clone().add(v3(0, 0.02, -0.01)), 0.026, frameMat),
    tube(SEAT_TOP, SADDLE.clone().add(v3(0, -0.03, 0.01)), 0.014, M.black),
  ];
  for (const s of [-1, 1]) {
    frame.push(tube(BB.clone().setX(s * 0.03), REAR.clone().setX(s * 0.065), 0.012, frameMat, 0.01));
    frame.push(tube(SEAT_TOP.clone().add(v3(s * 0.02, -0.03, 0)), REAR.clone().setX(s * 0.065), 0.011, frameMat, 0.009));
    frame.push(tube(HEAD_BOT.clone().setX(s * 0.015), FRONT.clone().setX(s * 0.05), 0.014, frameMat, 0.01));
  }
  frame.forEach((m) => { m.castShadow = true; bike.add(m); });
  // selle
  const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), M.black);
  saddle.scale.set(0.7, 0.22, 1.35); saddle.position.copy(SADDLE); saddle.castShadow = true;
  bike.add(saddle);
  // potence + cintre route
  bike.add(tube(HEAD_TOP.clone().add(v3(0, 0.02, -0.01)), BAR, 0.016, M.black));
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.4, 8), M.tape);
  bar.rotation.z = Math.PI / 2; bar.position.copy(BAR); bike.add(bar);
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      v3(s * 0.2, BAR.y, BAR.z), v3(s * 0.2, BAR.y + 0.01, BAR.z + 0.08), v3(s * 0.2, BAR.y - 0.06, BAR.z + 0.12),
      v3(s * 0.2, BAR.y - 0.13, BAR.z + 0.06), v3(s * 0.2, BAR.y - 0.14, BAR.z - 0.04),
    ]);
    const drop = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.013, 6), M.tape);
    const hood = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.05, 3, 8), M.black);
    hood.rotation.x = Math.PI / 2 - 0.3; hood.position.set(s * 0.2, BAR.y + 0.03, BAR.z + 0.09);
    drop.castShadow = true;
    bike.add(drop, hood);
  }
  // pédalier
  const crank = new THREE.Group();
  crank.position.copy(BB);
  bike.add(crank);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.008, 6, 32), M.metal);
  ring.rotation.y = Math.PI / 2; ring.position.x = 0.055; crank.add(ring);
  const arms: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, CRANK, 0.03), M.rim);
    arm.position.set(s * 0.075, (s > 0 ? -1 : 1) * CRANK / 2, 0);
    crank.add(arm); arms.push(arm);
  }
  const chain = tube(v3(0.055, BB.y + 0.1, BB.z), v3(0.055, REAR.y + 0.035, REAR.z), 0.004, M.metal);
  const chain2 = tube(v3(0.055, BB.y - 0.1, BB.z), v3(0.055, REAR.y - 0.035, REAR.z), 0.004, M.metal);
  bike.add(chain, chain2);
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10), new THREE.MeshStandardMaterial({ color: '#e9eef3', roughness: 0.4 }));
  bottle.position.copy(BB.clone().lerp(HEAD_BOT, 0.45)).add(v3(0, 0.05, 0));
  bottle.quaternion.setFromUnitVectors(UP, HEAD_BOT.clone().sub(BB).normalize());
  bike.add(bottle);

  // ---------- Cycliste ----------
  const rider = new THREE.Group();
  body.add(rider);
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), M.black);
  pelvis.scale.set(1.1, 0.8, 1); pelvis.castShadow = true;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.34, 6, 16), jersey);
  torso.scale.set(1.3, 1, 0.85); torso.castShadow = true;
  const neck = limb(0.05, 0.045, M.skin);
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), M.skin);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), helmet);
  shell.scale.set(0.95, 0.9, 1.3); shell.position.set(0, 0.03, -0.015); shell.castShadow = true;
  const glasses = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.016, 6, 20, Math.PI * 0.9), M.lens);
  glasses.rotation.set(Math.PI / 2, 0, Math.PI * 0.05 + Math.PI); glasses.position.set(0, 0.01, 0.01);
  head.add(skull, shell, glasses);
  rider.add(pelvis, torso, neck, head);
  const legs = [-1, 1].map((s) => {
    const thigh = limb(THIGH, 0.068, thighMat), shin = limb(SHIN, 0.05, shinMat);
    const shoe = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.17, 4, 10), M.shoe);
    upper.rotation.x = Math.PI / 2; upper.position.set(0, 0.02, 0.03); upper.castShadow = true;
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.015, 0.25), M.sole);
    sole.position.set(0, -0.015, 0.03);
    shoe.add(upper, sole);
    rider.add(thigh, shin, shoe);
    return { s, thigh, shin, shoe };
  });
  const arms2 = [-1, 1].map((s) => {
    const up = limb(UPPER_ARM, 0.045, jersey), fore = limb(FOREARM, 0.036, M.skin);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), M.black);
    rider.add(up, fore, hand);
    return { s, up, fore, hand };
  });

  let label: THREE.Sprite | undefined;
  if (opts.name) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(10,14,20,.7)';
    ctx.beginPath(); ctx.roundRect(4, 8, 248, 48, 24); ctx.fill();
    ctx.fillStyle = kit.base; ctx.beginPath(); ctx.arc(32, 32, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 28px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(opts.name.slice(0, 14), 140, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    label = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    label.scale.set(1.3, 0.33, 1);
    label.position.set(0, 2.05, 0);
    label.renderOrder = 10;
    group.add(label);
  }

  let crankA = Math.random() * 6, stand = 0, wantStand = 0, aero = 0, t = 0, wheelA = 0;
  // rayons propres à ce vélo : ils s'effacent avec la vitesse
  const spokeMat = (M.spoke as THREE.Material).clone();
  spokeMat.transparent = true;
  const spinning = [rearW, frontW].map((w) => ({ spokes: w.getObjectByName('spokes')!, valve: w.getObjectByName('valve')! }));
  for (const s of spinning) (s.spokes as THREE.LineSegments).material = spokeMat;
  let coast = 0, cad = -1;
  const update = (dt: number, target: number, speedMs: number, gradePct: number) => {
    t += dt;
    // la cadence arrive une fois par seconde : on passe de l'une à l'autre en douceur
    cad = cad < 0 ? target : cad + (target - cad) * Math.min(1, dt * 3);
    if (Math.abs(cad - target) < 0.2) cad = target;
    const cadence = cad;
    // au-delà d'environ 14 km/h, des rayons nets semblent sauter ou tourner à l'envers à l'écran
    const seen = Math.max(0, 1 - Math.max(0, speedMs - 2) / 2.2);
    spokeMat.opacity = seen * 0.6;
    for (const s of spinning) { s.spokes.visible = seen > 0.02; s.valve.visible = seen > 0.3; }
    crankA += (cadence / 60) * Math.PI * 2 * dt;
    wheelA += (speedMs / WHEEL_R) * dt;
    for (const w of [rearW, frontW]) {
      w.getObjectByName('spin')!.rotation.z = -wheelA;
      ((w.getObjectByName('blur') as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.min(0.4, Math.max(0, (speedMs - 1.5) / 4) * 0.4);
    }
    crank.rotation.x = crankA;
    // danseuse dans les fortes pentes, à cadence modérée
    // on se lève au-dessus de 7,5 % et on se rassoit sous 6 % : pas d'hésitation autour du seuil
    if (gradePct > 7.5 && cadence > 30 && cadence < 80) wantStand = 1;
    else if (gradePct < 6 || cadence < 25 || cadence > 86) wantStand = 0;
    stand += (wantStand - stand) * Math.min(1, dt * 2);
    const rock = Math.sin(crankA) * stand;
    body.rotation.z = rock * 0.13;

    // bassin : sur la selle, ou relevé et avancé en danseuse ; léger roulis au pédalage
    const sway = Math.sin(crankA) * 0.012 * (1 - stand);
    const hip = v3(sway, 0.985 + stand * 0.05 + Math.cos(crankA) ** 2 * 0.006, -0.3 + stand * 0.2);
    // relevé quand on flâne, couché sur le vélo quand on file
    aero += (Math.min(1, Math.max(0, (speedMs - 5) / 8)) - aero) * Math.min(1, dt * 1.2);
    coast += ((cadence > 5 ? 0 : 1) - coast) * Math.min(1, dt * 2.5);
    const lean = 0.92 + aero * 0.33 * (1 - stand) - stand * 0.2 + coast * 0.1; // angle du dos (rad depuis la verticale)
    const backLen = 0.5;
    const breath = Math.sin(t * 2.2) * 0.004;
    const shoulder = hip.clone().add(v3(-rock * 0.05, Math.cos(lean) * backLen + breath, Math.sin(lean) * backLen));
    pelvis.position.copy(hip).add(v3(0, 0.02, 0));
    pelvis.rotation.z = -sway * 3;
    placeLimb(torso, shoulder.clone().add(v3(0, -0.03, 0)), hip.clone().add(v3(0, 0.05, 0)));
    torso.rotateY(sway * 4);
    const neckBase = shoulder.clone().add(v3(0, 0.05, 0.04));
    const headP = neckBase.clone().add(v3(0, 0.1, 0.1));
    placeLimb(neck, headP, neckBase);
    head.position.copy(headP);
    head.rotation.set(-0.28 - aero * 0.22 * (1 - stand) + stand * 0.15, Math.sin(t * 0.4) * 0.05, rock * -0.1);

    // jambes : la cheville suit la pédale
    for (const l of legs) {
      const a = crankA + (l.s > 0 ? Math.PI : 0);
      const pedal = BB.clone().add(v3(l.s * 0.105, -Math.cos(a) * CRANK, -Math.sin(a) * CRANK));
      // la pédale suit l'inclinaison du vélo en danseuse
      const ankle = pedal.clone().add(v3(0, 0.07, -0.06 + Math.sin(a) * 0.015));
      const hipJ = hip.clone().add(v3(l.s * 0.09, 0, 0));
      const knee = ik(hipJ, ankle, THIGH, SHIN, v3(l.s * 0.12, 0.2, 1));
      placeLimb(l.thigh, hipJ, knee);
      placeLimb(l.shin, knee, ankle);
      l.shoe.position.copy(pedal).add(v3(0, 0.025, 0.0));
      l.shoe.rotation.set(-0.15 + Math.cos(a) * 0.18, 0, 0);
    }
    // bras : mains sur les cocottes
    for (const ar of arms2) {
      const sh = shoulder.clone().add(v3(ar.s * 0.19, -0.02, -0.02));
      const hand = v3(ar.s * 0.2, BAR.y + 0.05, BAR.z + 0.08);
      const elbow = ik(sh, hand, UPPER_ARM, FOREARM, v3(ar.s * 0.8, -0.4, -0.5));
      placeLimb(ar.up, sh, elbow);
      placeLimb(ar.fore, elbow, hand);
      ar.hand.position.copy(hand);
    }
  };
  const details: THREE.Object3D[] = [bottle, chain, chain2, glasses, ...legs.map((l) => l.shoe.children[1]), ...arms2.map((a) => a.hand), ...arms];
  for (const w of [rearW, frontW]) w.traverse((o) => { if ((o as THREE.LineSegments).isLineSegments || o.name === 'blur') details.push(o); });
  mergeStatic(bike, [bottle, chain, chain2]);
  mergeStatic(crank, arms);
  mergeStatic(head, [glasses]);
  update(0, 0, 0, 0);

  const dispose = () => {
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    spokeMat.dispose(); farMat.dispose(); jersey.map?.dispose(); jersey.dispose(); helmet.map?.dispose(); helmet.dispose(); frameMat.dispose();
  };
  // ---- version lointaine : tout le cycliste figé en un seul maillage à couleurs par sommet ----
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const parts: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name === 'blur' || details.includes(m)) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    col.set(mat === jersey ? kit.base : mat === helmet ? (kit.helmet ?? '#f7f7f7') : (mat.color ?? col.set('#888')));
    let g = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld));
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(g);
  });
  const farGeo = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const far = new THREE.Mesh(farGeo ?? new THREE.BufferGeometry(), farMat);
  far.visible = false;
  far.castShadow = true;
  group.add(far);
  let isFar = false;
  const setFar = (on: boolean) => { if (on === isFar) return; isFar = on; far.visible = on; body.visible = !on; };

  let detail = true;
  const setDetail = (on: boolean) => { if (on === detail) return; detail = on; for (const d of details) d.visible = on; };
  return { group, body, label, update, dispose, setDetail, setFar, angles: () => ({ crank: crankA, wheel: wheelA }) };
}

/** Couleur de maillot stable pour un identifiant (adversaires). */
const PALETTE: Kit[] = [
  { base: '#1f8a4c', stripe: '#ffffff', pattern: 'band', helmet: '#ffffff' },
  { base: '#e3b505', stripe: '#1a1a1a', pattern: 'halves', helmet: '#1a1a1a' },
  { base: '#7b3fe4', stripe: '#ffd23f', pattern: 'chevron', helmet: '#f2f2f2' },
  { base: '#d7263d', stripe: '#ffffff', pattern: 'stripes', helmet: '#d7263d' },
  { base: '#1b98e0', stripe: '#0b2545', pattern: 'band', helmet: '#0b2545' },
  { base: '#f5f5f5', stripe: '#e4572e', pattern: 'chevron', helmet: '#e4572e' },
  { base: '#0b3954', stripe: '#bfd7ea', pattern: 'halves', helmet: '#bfd7ea' },
  { base: '#ff8c42', stripe: '#2d3047', pattern: 'stripes', helmet: '#2d3047' },
];
const FRAMES = ['#20252c', '#e9edf1', '#b3202a', '#1d4e89', '#2f2f2f', '#c9a227'];
export function hashId(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function kitFor(id: string): Kit { return PALETTE[hashId(id) % PALETTE.length]; }
export function frameFor(id: string) { return FRAMES[(hashId(id) >> 4) % FRAMES.length]; }

// Monde 3D généré à partir de la trace GPX : route, relief, arbres, cyclistes animés.
// Style « low poly » original, rendu avec three.js.
import * as THREE from 'three';
import type { Route } from './route';
import type { Kit } from './avatar';

interface Sample { x: number; y: number; z: number; d: number; dirX: number; dirZ: number }

const STEP = 10; // m entre deux points de la route 3D
const ROAD_W = 7;

/** Bruit pseudo-aléatoire déterministe et doux (somme de sinus), pour les collines. */
function hill(a: number, b: number) {
  return Math.sin(a * 0.013 + b * 0.007) * 0.6 + Math.sin(a * 0.031 - b * 0.019) * 0.3 + Math.sin(a * 0.071 + b * 0.043) * 0.1;
}

function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export interface Rider3D {
  group: THREE.Group;
  legs: { thigh: THREE.Mesh; shin: THREE.Mesh; side: number }[];
  wheels: THREE.Object3D[];
  label?: THREE.Sprite;
}

function riderModel(kit: Kit, name?: string): Rider3D {
  const g = new THREE.Group();
  const mat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
  const skin = mat('#d9a37e'), dark = mat('#1e2329'), frameM = mat('#c9d1d9');
  const wheels: THREE.Object3D[] = [];
  for (const z of [-0.5, 0.5]) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 6, 20), mat('#151515'));
    w.rotation.y = Math.PI / 2;
    w.position.set(0, 0.34, z);
    g.add(w);
    wheels.push(w);
  }
  const bar = (len: number, r: number, m: THREE.Material) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), m);
  const top = bar(0.6, 0.02, frameM); top.rotation.x = Math.PI / 2; top.position.set(0, 0.78, 0.05); g.add(top);
  const down = bar(0.62, 0.025, frameM); down.rotation.x = Math.PI / 2 - 0.8; down.position.set(0, 0.56, 0.2); g.add(down);
  const seat = bar(0.5, 0.02, frameM); seat.rotation.x = -0.3; seat.position.set(0, 0.6, -0.18); g.add(seat);
  // torse penché vers l'avant
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.62), mat(kit.base));
  torso.position.set(0, 1.12, 0.12); torso.rotation.x = 0.35; g.add(torso);
  if (kit.stripe) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.205, 0.08), mat(kit.stripe.startsWith('rgba') ? '#ffffff' : kit.stripe));
    band.position.set(0, 1.12, 0.12); band.rotation.x = 0.35; g.add(band);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(kit.helmet ?? '#f7f7f7'));
  head.position.set(0, 1.32, 0.5); head.scale.set(1, 0.85, 1.25); g.add(head);
  for (const side of [-1, 1]) {
    const arm = bar(0.5, 0.04, skin);
    arm.position.set(side * 0.2, 1.08, 0.48); arm.rotation.x = 0.9; g.add(arm);
  }
  const legs: Rider3D['legs'] = [];
  for (const side of [-1, 1]) {
    const thigh = bar(0.44, 0.065, dark); g.add(thigh);
    const shin = bar(0.44, 0.045, skin); g.add(shin);
    legs.push({ thigh, shin, side });
  }
  let label: THREE.Sprite | undefined;
  if (name) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.roundRect(0, 8, 256, 48, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '600 30px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, 128, 33);
    label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    label.scale.set(1.6, 0.4, 1);
    label.position.set(0, 1.9, 0);
    g.add(label);
  }
  return { group: g, legs, wheels, label };
}

/** Pose des jambes : la hanche est fixe, le pied suit la manivelle. */
function pedal(r: Rider3D, angle: number) {
  const hip = new THREE.Vector3(0, 0.98, -0.12);
  const crank = new THREE.Vector3(0, 0.34, 0.12);
  for (const l of r.legs) {
    const a = angle + (l.side > 0 ? Math.PI : 0);
    const foot = new THREE.Vector3(l.side * 0.1, crank.y + Math.sin(a) * 0.17, crank.z + Math.cos(a) * 0.17);
    const h = hip.clone().setX(l.side * 0.1);
    const dist = h.distanceTo(foot);
    const L = 0.44;
    const mid = h.clone().add(foot).multiplyScalar(0.5);
    const bend = Math.sqrt(Math.max(0, L * L - (dist / 2) ** 2));
    // le genou part vers l'avant, perpendiculaire à la ligne hanche-pied
    const dir = foot.clone().sub(h).normalize();
    const perp = new THREE.Vector3(0, -dir.z, dir.y).normalize();
    if (perp.z < 0) perp.negate();
    const knee = mid.add(perp.multiplyScalar(bend));
    placeBar(l.thigh, h, knee);
    placeBar(l.shin, knee, foot);
  }
}

function placeBar(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
}

export class World3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2500);
  private samples: Sample[] = [];
  private me?: Rider3D;
  private others = new Map<string, Rider3D>();
  private worldGroup = new THREE.Group();
  private angle = 0;
  private last = performance.now();
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private running = false;
  d = 0;
  cadence = 0;
  kit: Kit = { base: '#ff7a1a', stripe: '#ffffff', helmet: '#f7f7f7' };
  otherStates: { id: string; name: string; d: number }[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    const sky = new THREE.Color('#9fd3f5');
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 150, 900);
    this.scene.add(new THREE.HemisphereLight('#dff1ff', '#4f7a37', 1.1));
    const sun = new THREE.DirectionalLight('#fff4dc', 1.4);
    sun.position.set(-300, 500, 200);
    this.scene.add(sun);
    this.scene.add(this.worldGroup);
  }

  build(route: Route) {
    this.worldGroup.clear();
    this.others.forEach((o) => this.scene.remove(o.group));
    this.others.clear();
    // projection locale (mètres) autour du départ
    const lat0 = route.points[0].lat, lon0 = route.points[0].lon;
    const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), kz = 110540;
    const interp = (d: number) => {
      const pts = route.points;
      let lo = 0, hi = pts.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
      const a = pts[lo], b = pts[hi], t = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
      return { x: (a.lon + (b.lon - a.lon) * t - lon0) * kx, z: -(a.lat + (b.lat - a.lat) * t - lat0) * kz, y: a.ele + (b.ele - a.ele) * t };
    };
    const raw: { x: number; y: number; z: number; d: number }[] = [];
    for (let d = 0; d <= route.lengthM; d += STEP) raw.push({ ...interp(d), d });
    raw.push({ ...interp(route.lengthM), d: route.lengthM });
    const y0 = raw[0].y;
    // direction lissée sur ±30 m pour des virages doux
    this.samples = raw.map((p, i) => {
      const a = raw[Math.max(0, i - 3)], b = raw[Math.min(raw.length - 1, i + 3)];
      const dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1;
      return { x: p.x, y: p.y - y0, z: p.z, d: p.d, dirX: dx / n, dirZ: dz / n };
    });

    // ---- Route et terrain (profils en travers) ----
    const offsets = [-260, -120, -50, -18, -8, -ROAD_W / 2 - 0.7, -ROAD_W / 2 - 0.5, -ROAD_W / 2 - 0.3, -ROAD_W / 2, ROAD_W / 2, ROAD_W / 2 + 0.3, ROAD_W / 2 + 0.5, ROAD_W / 2 + 0.7, 8, 18, 50, 120, 260];
    const cols = offsets.length;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const grassA = new THREE.Color('#6f9e4c'), grassB = new THREE.Color('#4f7f36'), road = new THREE.Color('#4d545b'), edge = new THREE.Color('#d9d9d9'), field = new THREE.Color('#b9a75a');
    this.samples.forEach((s, i) => {
      const nx = -s.dirZ, nz = s.dirX; // normale à gauche
      offsets.forEach((o, j) => {
        const ao = Math.abs(o);
        let h = 0;
        if (ao > ROAD_W / 2 + 0.6) {
          const far = Math.min(1, (ao - 6) / 200);
          h = -0.25 + hill(s.d + o * 3, o * 7) * 45 * far * far + far * 10;
        }
        pos.push(s.x + nx * o, s.y + h, s.z + nz * o);
        const c = ao <= ROAD_W / 2 ? road : ao <= ROAD_W / 2 + 0.55 ? (ao <= ROAD_W / 2 + 0.35 ? edge : road)
          : (Math.floor(s.d / 180) + j) % 5 === 0 && ao > 20 ? field
          : grassA.clone().lerp(grassB, (hill(s.d, o) + 1) / 2);
        col.push(c.r, c.g, c.b);
      });
      if (i > 0) {
        const r0 = (i - 1) * cols, r1 = i * cols;
        for (let j = 0; j < cols - 1; j++) idx.push(r0 + j, r1 + j, r0 + j + 1, r0 + j + 1, r1 + j, r1 + j + 1);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.worldGroup.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    // ---- Pointillés au centre ----
    const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.02, 3), new THREE.MeshBasicMaterial({ color: '#f2f2f2' }), Math.ceil(this.samples.length / 1));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    this.samples.forEach((s, i) => {
      if (i % 1) return;
      q.setFromAxisAngle(up, Math.atan2(s.dirX, s.dirZ));
      m4.compose(new THREE.Vector3(s.x, s.y + 0.03, s.z), q, new THREE.Vector3(1, 1, 1));
      dashes.setMatrixAt(n++, m4);
    });
    dashes.count = n;
    this.worldGroup.add(dashes);

    // ---- Arbres, maisons et bornes ----
    const nTrees = Math.min(9000, Math.round(route.lengthM / 6));
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 2, 5), new THREE.MeshLambertMaterial({ color: '#6b4a2b' }), nTrees);
    const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 6, 7), new THREE.MeshLambertMaterial({ color: '#2f6b3a' }), nTrees);
    const round = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.4, 0), new THREE.MeshLambertMaterial({ color: '#5c8f3a', flatShading: true }), nTrees);
    let nc = 0, nr = 0;
    for (let k = 0; k < nTrees; k++) {
      const s = this.samples[Math.floor(rand(k + 1) * this.samples.length)];
      const side = rand(k + 7) < 0.5 ? -1 : 1;
      const o = side * (9 + rand(k + 3) ** 2 * 160);
      const nx = -s.dirZ, nz = s.dirX;
      const ao = Math.abs(o), far = Math.min(1, (ao - 6) / 200);
      const h = -0.25 + hill(s.d + o * 3, o * 7) * 45 * far * far + far * 10;
      const x = s.x + nx * o, z = s.z + nz * o, y = s.y + h;
      const sc = 0.7 + rand(k + 11) * 0.8;
      m4.compose(new THREE.Vector3(x, y + 1 * sc, z), q.identity(), new THREE.Vector3(sc, sc, sc));
      trunk.setMatrixAt(k, m4);
      const conifer = s.y > 150 || rand(k + 5) < 0.45; // plus de sapins en altitude
      if (conifer) { m4.compose(new THREE.Vector3(x, y + 4.5 * sc, z), q, new THREE.Vector3(sc, sc, sc)); crown.setMatrixAt(nc++, m4); }
      else { m4.compose(new THREE.Vector3(x, y + 3.4 * sc, z), q, new THREE.Vector3(sc, sc * 0.9, sc)); round.setMatrixAt(nr++, m4); }
    }
    crown.count = nc; round.count = nr;
    this.worldGroup.add(trunk, crown, round);

    const nHouses = Math.min(600, Math.round(route.lengthM / 250));
    const house = new THREE.InstancedMesh(new THREE.BoxGeometry(8, 5, 10), new THREE.MeshLambertMaterial({ color: '#efe6d6' }), nHouses);
    const roof = new THREE.InstancedMesh(new THREE.ConeGeometry(7.5, 3.5, 4), new THREE.MeshLambertMaterial({ color: '#b5533c', flatShading: true }), nHouses);
    for (let k = 0; k < nHouses; k++) {
      const s = this.samples[Math.floor(rand(k + 101) * this.samples.length)];
      const side = rand(k + 103) < 0.5 ? -1 : 1;
      const o = side * (16 + rand(k + 107) * 30);
      const x = s.x - s.dirZ * o, z = s.z + s.dirX * o;
      const far = Math.min(1, (Math.abs(o) - 6) / 200);
      const y = s.y - 0.25 + hill(s.d + o * 3, o * 7) * 45 * far * far + far * 10;
      q.setFromAxisAngle(up, Math.atan2(s.dirX, s.dirZ));
      m4.compose(new THREE.Vector3(x, y + 2.5, z), q, new THREE.Vector3(1, 1, 1)); house.setMatrixAt(k, m4);
      const q2 = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 4));
      m4.compose(new THREE.Vector3(x, y + 6.7, z), q2, new THREE.Vector3(1, 1, 1.35)); roof.setMatrixAt(k, m4);
    }
    this.worldGroup.add(house, roof);

    // arche d'arrivée
    const end = this.samples[this.samples.length - 1];
    const arch = new THREE.Group();
    const postM = new THREE.MeshLambertMaterial({ color: '#ff6a13' });
    for (const side of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 0.5), postM); p.position.set(side * 5, 3, 0); arch.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.2, 0.5), postM); beam.position.y = 6; arch.add(beam);
    arch.position.set(end.x, end.y, end.z);
    arch.rotation.y = Math.atan2(end.dirX, end.dirZ);
    this.worldGroup.add(arch);

    if (this.me) this.scene.remove(this.me.group);
    this.me = riderModel(this.kit);
    this.scene.add(this.me.group);
    this.camPos.set(0, 0, 0);
  }

  setKit(k: Kit) {
    this.kit = k;
    if (this.me) { this.scene.remove(this.me.group); this.me = riderModel(k); this.scene.add(this.me.group); }
  }

  private at(d: number) {
    const s = this.samples;
    const i = Math.max(0, Math.min(s.length - 2, Math.floor(d / STEP)));
    const a = s[i], b = s[i + 1], t = Math.max(0, Math.min(1, (d - a.d) / ((b.d - a.d) || 1)));
    const dirX = a.dirX + (b.dirX - a.dirX) * t, dirZ = a.dirZ + (b.dirZ - a.dirZ) * t;
    const n = Math.hypot(dirX, dirZ) || 1;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, dirX: dirX / n, dirZ: dirZ / n, slope: (b.y - a.y) / STEP };
  }

  private place(r: Rider3D, d: number, lateral: number) {
    const p = this.at(d);
    r.group.position.set(p.x - p.dirZ * lateral, p.y, p.z + p.dirX * lateral);
    r.group.rotation.set(0, Math.atan2(p.dirX, p.dirZ), 0);
    r.group.rotateX(-Math.atan(p.slope));
    return p;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  stop() { this.running = false; }

  private frame(dt: number) {
    if (!this.samples.length || !this.me) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.angle += (this.cadence / 60) * 2 * Math.PI * dt;
    const p = this.place(this.me, this.d, 1.6);
    pedal(this.me, this.angle);
    this.me.wheels.forEach((wh) => (wh.rotation.x -= dt * 8 * (this.cadence > 0 ? 1 : 0)));

    // autres cyclistes
    const seen = new Set<string>();
    this.otherStates.forEach((o, i) => {
      if (Math.abs(o.d - this.d) > 800) return;
      seen.add(o.id);
      let r = this.others.get(o.id);
      if (!r) {
        const colors = ['#3ad07a', '#e6c229', '#c86bff', '#ff4f7b', '#2bb3ff'];
        r = riderModel({ base: colors[i % colors.length], stripe: '#ffffff', helmet: '#22262b' }, o.name.split(' · ')[0]);
        this.others.set(o.id, r);
        this.scene.add(r.group);
      }
      this.place(r, o.d, i % 2 ? 0.4 : 2.6);
      pedal(r, this.angle * 0.95 + i);
    });
    for (const [id, r] of this.others) if (!seen.has(id)) { this.scene.remove(r.group); this.others.delete(id); }

    // caméra de poursuite, lissée
    const back = 7.5, height = 3.2;
    const target = new THREE.Vector3(p.x - p.dirZ * 1.6 - p.dirX * back, p.y + height, p.z + p.dirX * 1.6 - p.dirZ * back);
    const ahead = this.at(this.d + 25);
    const look = new THREE.Vector3(ahead.x - ahead.dirZ * 1.6, ahead.y - 1.2, ahead.z + ahead.dirX * 1.6);
    if (this.camPos.lengthSq() === 0) { this.camPos.copy(target); this.camLook.copy(look); }
    const k = 1 - Math.exp(-dt * 4);
    this.camPos.lerp(target, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }
}

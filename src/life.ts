// Vie autour de la route : cyclistes d'en face, oiseaux, montgolfières, éoliennes. Peu d'objets, tous recyclés.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitFor, frameFor } from './kits';
import { createRider, Rider3D } from './rider3d';

interface RoadPoint { x: number; y: number; z: number; dirX: number; dirZ: number; slope: number }
export interface LifeView {
  d: number;
  at: (d: number) => RoadPoint;
  /** hauteur du sol par rapport à la route, à cette distance et ce décalage */
  ground: (d: number, o: number) => number;
  /** vraies rues : pas d'éoliennes inventées */
  real?: boolean;
  /** route bouclée : pas de début ni de fin */
  loop: boolean;
  length: number;
  /** nuit, pluie ou brouillard : ni oiseaux ni ballons */
  grim: boolean;
  /** course : route fermée, personne en face */
  race: boolean;
}

const BIRDS = 12;
const TURBINE_EVERY = 1300;

export class Life {
  readonly group = new THREE.Group();
  private t = 0;
  private birds: THREE.InstancedMesh;
  private flock = new THREE.Vector3(1e9, 0, 0);
  private heading = 0.6;
  private balloons: { g: THREE.Group; phase: number }[] = [];
  private turbines: { g: THREE.Group; rotor: THREE.Object3D; k: number }[] = [];
  private oncoming: { r: Rider3D; d: number; v: number }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor() {
    // oiseau : deux ailes en V, le battement vient de l'échelle verticale
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.35, 1.1, 0.5, -0.15, 0, 0, -0.35, 0, 0, 0.35, -1.1, 0.5, -0.15], 3));
    this.birds = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#2b3138', side: THREE.DoubleSide }), BIRDS);
    this.birds.frustumCulled = false;
    this.group.add(this.birds);

    for (const [a, b] of [['#e5484d', '#fff3df'], ['#2b7de9', '#ffc914'], ['#1f9e6e', '#ffffff']]) {
      const env = new THREE.SphereGeometry(9, 24, 16);
      const p = env.getAttribute('position'), col = new Float32Array(p.count * 3), ca = new THREE.Color(a), cb = new THREE.Color(b);
      for (let i = 0; i < p.count; i++) {
        const c = Math.floor(((Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) + 0.5) * 12) + 0.01) % 2 ? ca : cb;
        col.set([c.r, c.g, c.b], i * 3);
        if (p.getY(i) < 0) { const k = 1 + p.getY(i) / 16; p.setXYZ(i, p.getX(i) * k, p.getY(i) * 1.35, p.getZ(i) * k); }
      }
      env.setAttribute('color', new THREE.BufferAttribute(col, 3));
      env.computeVertexNormals();
      const b3 = new THREE.Group();
      const basket = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 2).translate(0, -16.5, 0), new THREE.MeshLambertMaterial({ color: '#7a5432' }));
      b3.add(new THREE.Mesh(env, new THREE.MeshLambertMaterial({ vertexColors: true })), basket);
      b3.visible = false;
      this.balloons.push({ g: b3, phase: this.balloons.length * 2.1 });
      this.group.add(b3);
    }

    const white = new THREE.MeshLambertMaterial({ color: '#f2f4f5' });
    const mast = new THREE.CylinderGeometry(0.7, 1.4, 52, 10).translate(0, 26, 0);
    const blade = mergeGeometries([0, 1, 2].map((i) => new THREE.BoxGeometry(1.1, 22, 0.25).translate(0, 11, 0).rotateZ((i * Math.PI * 2) / 3)))!;
    for (let i = 0; i < 4; i++) {
      const g3 = new THREE.Group(), rotor = new THREE.Mesh(blade, white);
      rotor.position.set(0, 52, 1.6);
      g3.add(new THREE.Mesh(mast, white), rotor);
      g3.visible = false;
      this.turbines.push({ g: g3, rotor, k: NaN });
      this.group.add(g3);
    }
  }

  /** Nouveau parcours : tout est à replacer. */
  reset() {
    this.flock.x = 1e9;
    for (const b of this.balloons) b.g.visible = false;
    for (const t of this.turbines) t.k = NaN;
    for (const o of this.oncoming) { this.group.remove(o.r.group); o.r.dispose(); }
    this.oncoming = [];
  }

  update(dt: number, v: LifeView) {
    this.t += dt;
    const here = v.at(v.d);
    this.updateBirds(dt, v, here);
    this.updateBalloons(dt, v, here);
    this.updateTurbines(dt, v);
    this.updateOncoming(dt, v);
  }

  private updateBirds(dt: number, v: LifeView, here: RoadPoint) {
    this.birds.visible = !v.grim;
    if (v.grim) return;
    if (Math.hypot(this.flock.x - here.x, this.flock.z - here.z) > 420) {
      const side = Math.random() < 0.5 ? -1 : 1, f = v.at(v.d + 170);
      this.flock.set(f.x - f.dirZ * side * 90, here.y + 34 + Math.random() * 16, f.z + f.dirX * side * 90);
      this.heading = Math.atan2(-side * -here.dirZ, -side * here.dirX) + (Math.random() - 0.5); // traverse la route
    }
    this.heading += Math.sin(this.t * 0.23) * 0.25 * dt;
    this.flock.x += Math.sin(this.heading) * 9 * dt;
    this.flock.z += Math.cos(this.heading) * 9 * dt;
    this.q.setFromAxisAngle(this.up, this.heading);
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < BIRDS; i++) {
      const row = Math.ceil(i / 2), sd = i % 2 ? 1 : -1; // vol en V
      p.set(sd * row * 2.1 + Math.sin(this.t * 0.7 + i) * 0.5, Math.sin(this.t * 0.9 + i * 1.7) * 0.7, -row * 1.9).applyQuaternion(this.q).add(this.flock);
      s.set(1, Math.sin(this.t * 7.5 + i * 0.9) * 1.3, 1);
      this.birds.setMatrixAt(i, this.m.compose(p, this.q, s));
    }
    this.birds.instanceMatrix.needsUpdate = true;
  }

  private updateBalloons(dt: number, v: LifeView, here: RoadPoint) {
    this.balloons.forEach((b, i) => {
      if (v.grim || v.real) { b.g.visible = false; return; } // jamais au-dessus de vraies rues
      const far = Math.hypot(b.g.position.x - here.x, b.g.position.z - here.z);
      if (!b.g.visible || far > 1100) {
        const side = i % 2 ? 1 : -1, f = 380 + i * 170, o = side * (110 + i * 70);
        b.g.position.set(here.x + here.dirX * f - here.dirZ * o, here.y + 95 + i * 22, here.z + here.dirZ * f + here.dirX * o);
        b.g.visible = true;
      }
      b.g.position.x += 1.4 * dt; b.g.position.z += 0.6 * dt;
      b.g.position.y += Math.sin(this.t * 0.35 + b.phase) * 0.8 * dt;
      b.g.rotation.y += 0.05 * dt;
    });
  }

  private updateTurbines(dt: number, v: LifeView) {
    const k0 = Math.floor((v.d - 200) / TURBINE_EVERY);
    this.turbines.forEach((t, i) => {
      const k = k0 + ((i - (k0 % 4) + 8) % 4);
      if (k !== t.k) {
        t.k = k;
        const d = (k + 0.45) * TURBINE_EVERY;
        t.g.visible = !v.real && d > 0 && (v.loop || d < v.length);
        if (t.g.visible) {
          const o = (k % 2 ? 1 : -1) * (170 + ((k * 37) % 90)), p = v.at(d);
          t.g.position.set(p.x - p.dirZ * o, p.y + v.ground(d, o) - 1, p.z + p.dirX * o);
          t.g.rotation.y = 0.7;
        }
      }
      t.rotor.rotation.z -= dt * 1.1;
    });
  }

  private updateOncoming(dt: number, v: LifeView) {
    if (!this.oncoming.length) {
      for (let i = 0; i < 3; i++) {
        const id = `face-${i}`, r = createRider(kitFor(id), { frame: frameFor(id) });
        this.group.add(r.group);
        this.oncoming.push({ r, d: v.d + 130 + i * 210, v: 6.5 + i * 0.9 });
      }
    }
    for (const o of this.oncoming) {
      o.d -= o.v * dt;
      const gap = o.d - v.d;
      if (gap < -25 || gap > 900) { o.d = v.d + 260 + Math.random() * 480; o.v = 6 + Math.random() * 3.5; }
      o.r.group.visible = !v.race && gap < 420 && (v.loop || (o.d > 0 && o.d < v.length));
      if (!o.r.group.visible) continue;
      const p = v.at(o.d), lat = -2.65;
      o.r.group.position.set(p.x - p.dirZ * lat, p.y + 0.02, p.z + p.dirX * lat);
      o.r.group.rotation.set(0, Math.atan2(-p.dirX, -p.dirZ), 0);
      o.r.group.rotateX(Math.atan(p.slope));
      const far = gap > 45;
      o.r.setFar(far); o.r.setDetail(!far && gap < 25);
      if (!far) o.r.update(dt, 84, o.v, -p.slope * 100);
    }
  }
}

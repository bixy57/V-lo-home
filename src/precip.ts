// Pluie et neige : gouttes et flocons fixes dans le monde, repliés autour de la caméra. On les traverse donc
// vraiment en roulant, et tout le mouvement est calculé par la carte graphique.
import * as THREE from 'three';

const BOX = 22; // m : côté du cube recyclé autour de la caméra
const WRAP = `uniform vec3 uShift; uniform float uSize;
  vec3 near(vec3 seed){ return mod(seed * ${BOX}.0 + uShift, ${BOX}.0) - ${BOX / 2}.0; }`;

export class Precip {
  readonly group = new THREE.Group();
  private shift = { value: new THREE.Vector3() };
  private streak = { value: new THREE.Vector3(0, -0.4, 0) };
  private light = { value: new THREE.Color('#ffffff') };
  private time = { value: 0 };
  private px = { value: 600 };
  private rain: THREE.LineSegments;
  private snow: THREE.Points;
  private fall = new THREE.Vector3();
  private last = new THREE.Vector3();
  private rainMax: number;
  private snowMax: number;
  private rate = { rain: 0, snow: 0, windX: 0, windZ: 0 };

  constructor(light: boolean) {
    this.rainMax = light ? 700 : 2600; this.snowMax = light ? 800 : 5200;
    const seeds = (n: number, twice: boolean) => {
      const a = new Float32Array(n * (twice ? 6 : 3)), e = new Float32Array(twice ? n * 2 : 0);
      for (let i = 0; i < n; i++) {
        const s = [Math.random(), Math.random(), Math.random()];
        if (twice) { a.set([...s, ...s], i * 6); e[i * 2 + 1] = 1; } else a.set(s, i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(a, 3));
      if (twice) g.setAttribute('tail', new THREE.BufferAttribute(e, 1));
      return g;
    };
    const base = { transparent: true, depthWrite: false, fog: false };
    this.rain = new THREE.LineSegments(seeds(this.rainMax, true), new THREE.ShaderMaterial({
      ...base, uniforms: { uShift: this.shift, uStreak: this.streak, uLight: this.light },
      vertexShader: `${WRAP.replace('uniform float uSize;', '')} uniform vec3 uStreak; attribute float tail; varying float vA;
        void main(){ vec3 p = near(position); float r = length(p); vA = smoothstep(1.0, 3.0, r) * (1.0 - smoothstep(8.0, 11.0, r)) * (1.0 - 0.75 * tail);
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + p + uStreak * tail, 1.0); }`,
      fragmentShader: 'uniform vec3 uLight; varying float vA; void main(){ gl_FragColor = vec4(uLight, vA * 0.62);\n#include <colorspace_fragment>\n}',
    }));
    this.snow = new THREE.Points(seeds(this.snowMax, false), new THREE.ShaderMaterial({
      ...base, uniforms: { uShift: this.shift, uSize: this.px, uTime: this.time, uLight: this.light },
      vertexShader: `${WRAP} uniform float uTime; varying float vA;
        void main(){ vec3 p = near(position); float ph = position.x * 40.0 + position.z * 23.0;
          p.x += sin(uTime * 1.1 + ph) * 0.35; p.z += cos(uTime * 0.9 + ph * 1.7) * 0.35;
          float r = length(p); vA = smoothstep(0.8, 2.6, r) * (1.0 - smoothstep(8.0, 11.0, r));
          vec4 v = viewMatrix * vec4(cameraPosition + p, 1.0); gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(uSize * (0.02 + 0.03 * fract(ph)) / max(0.5, -v.z), 1.5, 26.0); }`,
      fragmentShader: `uniform vec3 uLight; varying float vA;
        void main(){ float a = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5)); if (a * vA < 0.01) discard; gl_FragColor = vec4(uLight, a * vA * 0.9);
        #include <colorspace_fragment>
        }`,
    }));
    for (const o of [this.rain, this.snow]) { o.frustumCulled = false; o.visible = false; this.group.add(o); }
  }

  /** Quantités en mm/h ; le vent (m/s) incline la chute. */
  set(rain: number, snow: number, windX: number, windZ: number, light: THREE.Color) {
    this.rate = { rain, snow, windX, windZ };
    this.light.value.copy(light);
  }

  /** detail : 0 à 1, selon ce que l'appareil sait dessiner. */
  update(dt: number, cam: THREE.Vector3, pixelH: number, detail: number) {
    const { rain, snow, windX, windZ } = this.rate;
    // forte pluie = plus de gouttes, sans que la vue ne se bouche
    const share = (v: number, full: number) => (v < 0.05 ? 0 : Math.min(1, 0.15 + 0.85 * Math.sqrt(v / full)));
    const nr = Math.round(this.rainMax * share(rain, 8) * detail), ns = Math.round(this.snowMax * share(snow, 4) * detail);
    this.rain.visible = nr > 0; this.snow.visible = ns > 0;
    if (!nr && !ns) { this.last.copy(cam); return; }
    this.rain.geometry.setDrawRange(0, nr * 2); this.snow.geometry.setDrawRange(0, ns);
    this.time.value = (this.time.value + dt) % 6283;
    this.px.value = pixelH;
    // pluie et neige mêlées partagent la même chute : la pluie l'emporte
    this.fall.set(windX, nr ? -9 : -1.3, windZ);
    const s = this.shift.value, moved = this.last.distanceToSquared(cam) < 400;
    for (const k of ['x', 'y', 'z'] as const) {
      const step = moved ? cam[k] - this.last[k] : 0;
      s[k] = (((s[k] + this.fall[k] * dt - step) % BOX) + BOX) % BOX;
      // une goutte laisse la trace de son mouvement vu depuis le vélo
      if (dt > 0) this.streak.value[k] += (-(this.fall[k] - step / dt) * 0.045 - this.streak.value[k]) * Math.min(1, dt * 6);
    }
    this.last.copy(cam);
  }
}

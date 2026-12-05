// Monde 3D généré à partir de la trace GPX : relief, route bitumée, végétation, villages,
// ciel et lumière du jour, ombres temps réel. Style original, rendu avec three.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Route } from './route';
import type { Kit } from './avatar';
import { createRider, kitFor, frameFor, Rider3D } from './rider3d';

interface Sample { x: number; y: number; z: number; d: number; dirX: number; dirZ: number }

const STEP = 8; // m entre deux points de la route 3D
const ROAD_W = 6.2;
const HORIZON = '#d9e8f1';
const DASH = 13; // m : marquage axial français T1 = trait de 3 m, vide de 10 m

/** Bruit pseudo-aléatoire déterministe et doux (somme de sinus), pour les collines. */
function hill(a: number, b: number) {
  return Math.sin(a * 0.013 + b * 0.007) * 0.6 + Math.sin(a * 0.031 - b * 0.019) * 0.3 + Math.sin(a * 0.071 + b * 0.043) * 0.1;
}
function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
/** Hauteur du terrain par rapport à la route, à une distance latérale o. */
function terrainH(d: number, o: number) {
  const ao = Math.abs(o);
  if (ao < ROAD_W / 2 + 0.9) return -0.06;
  const far = Math.min(1, (ao - 4) / 220);
  return -0.12 + hill(d + o * 3, o * 7) * 55 * far * far + far * 14 + Math.sin(d * 0.21 + o) * 0.08;
}

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, colors: string[], size: [number, number]) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[i % colors.length];
    const s = size[0] + Math.random() * (size[1] - size[0]);
    ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

/** Bitume avec lignes de rive continues et axe discontinu (u : travers, v : long de la route). */
function roadTexture() {
  return canvasTex(256, 512, (ctx) => {
    ctx.fillStyle = '#55595e'; ctx.fillRect(0, 0, 256, 512);
    speckle(ctx, 256, 512, 16000, ['#474b50', '#62676d', '#4d5156', '#6e7378', '#3f4247'], [1, 2.2]);
    // reprises d'enrobé et taches
    for (let i = 0; i < 5; i++) { ctx.fillStyle = `rgba(30,32,35,${0.05 + Math.random() * 0.06})`; ctx.fillRect(30 + Math.random() * 180, Math.random() * 512, 20 + Math.random() * 60, 30 + Math.random() * 90); }
    ctx.strokeStyle = 'rgba(25,25,28,.35)'; ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); let x = 40 + Math.random() * 170, y = Math.random() * 512; ctx.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 18; y += 8 + Math.random() * 10; ctx.lineTo(x, y); } ctx.stroke(); }
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0.18, 'rgba(0,0,0,0)'); g.addColorStop(0.26, 'rgba(0,0,0,.12)'); g.addColorStop(0.34, 'rgba(0,0,0,0)');
    g.addColorStop(0.66, 'rgba(0,0,0,0)'); g.addColorStop(0.74, 'rgba(0,0,0,.12)'); g.addColorStop(0.82, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(8, 0, 6, 512); ctx.fillRect(242, 0, 6, 512);
    ctx.fillRect(125, 0, 6, Math.round((3 / DASH) * 512));
  });
}
function grassTexture() {
  return canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#7a9a52'; ctx.fillRect(0, 0, 256, 256);
    speckle(ctx, 256, 256, 14000, ['#6b8c45', '#86a65c', '#5f7f3e', '#93b066', '#718f4a'], [1, 3]);
    speckle(ctx, 256, 256, 60, ['#d9d27a', '#e9e3a8', '#c9a3d6'], [1.5, 2.5]);
  });
}
function cloudTexture() {
  return canvasTex(256, 128, (ctx) => {
    for (let i = 0; i < 14; i++) {
      const x = 40 + Math.random() * 176, y = 50 + Math.random() * 40, r = 18 + Math.random() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
    }
  }, false);
}

const NEAR_SEGS = 22; // 220 m de détails autour du cycliste

/** Deux plans croisés (touffe vue de tous les côtés). */
function crossQuads(w: number, h: number) {
  const a = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  return mergeGeometries([a, b]);
}
function tuftTexture() {
  const t = canvasTex(256, 192, (ctx) => {
    for (let i = 0; i < 90; i++) {
      const x = 20 + Math.random() * 216, h = 50 + Math.random() * 136, lean = (Math.random() - 0.5) * 60;
      ctx.strokeStyle = ['#5c7f35', '#6f9640', '#4c6d2b', '#87a94f', '#9bb85e', '#b7c27a'][i % 6];
      ctx.lineWidth = 2 + Math.random() * 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, 192); ctx.quadraticCurveTo(x + lean * 0.2, 192 - h * 0.6, x + lean, 192 - h); ctx.stroke();
    }
  }, false);
  return t;
}
function flowerTexture() {
  return canvasTex(64, 48, (ctx) => {
    ctx.strokeStyle = '#5f8a3a'; ctx.lineWidth = 1.5;
    const cols = ['#f4f1e8', '#f2d34a', '#c98ad6', '#e8534a'];
    for (let i = 0; i < 7; i++) {
      const x = 6 + Math.random() * 52, y = 8 + Math.random() * 22;
      ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x + (Math.random() - 0.5) * 6, y); ctx.stroke();
      ctx.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }, false);
}

let skyMat: THREE.ShaderMaterial;
function skyDome() {
  const geo = new THREE.SphereGeometry(4000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#3f82cc') }, mid: { value: new THREE.Color('#93c3ea') }, bottom: { value: new THREE.Color(HORIZON) }, sun: { value: new THREE.Vector3(-0.45, 0.55, 0.3).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sun; varying vec3 vDir;
      void main(){ float h = vDir.y; vec3 c = mix(bottom, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h));
        float s = max(dot(vDir, sun), 0.0); c += vec3(1.0,0.92,0.75) * (pow(s, 600.0) * 1.5 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  skyMat = mat;
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -1;
  m.frustumCulled = false;
  return m;
}

/** Donne une couleur (légèrement variée) à chaque pièce puis les fusionne. */
function colorize(parts: THREE.BufferGeometry[], colors: string[]) {
  const flat = parts.map((g, i) => {
    const ng = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(colors[Math.min(i, colors.length - 1)]);
    const n = ng.getAttribute('position').count, arr = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { const f = 0.88 + Math.random() * 0.2; arr[k * 3] = c.r * f; arr[k * 3 + 1] = c.g * f; arr[k * 3 + 2] = c.b * f; }
    ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'color'].includes(name)) ng.deleteAttribute(name);
    return ng;
  });
  return mergeGeometries(flat)!;
}
/** Boule de feuillage irrégulière (sommets bruités), pour des houppiers moins « jeu vidéo ». */
function blob(r: number, seed: number, squash = 0.85) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 2.1 + seed) * Math.sin(v.y * 2.7 - seed * 1.3) * Math.sin(v.z * 2.3 + seed * 0.7);
    v.multiplyScalar(1 + n * 0.22 + (rand(seed * 31 + i) - 0.5) * 0.12);
    v.y *= squash;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
/** Teinte avec un dégradé vertical (le bas du feuillage est plus sombre : occlusion simulée). */
function shadeByHeight(g: THREE.BufferGeometry, dark = 0.62) {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); }
  for (let i = 0; i < p.count; i++) {
    const k = dark + (1 - dark) * ((p.getY(i) - lo) / (hi - lo || 1)) ** 0.8;
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}
/** Sapin : tronc et cinq étages de branches tombantes, irréguliers. */
function coniferGeo() {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.12, 0.24, 2, 7).translate(0, 1, 0)];
  const tiers = [[2.5, 2.6, 2.2], [2.15, 2.4, 3.4], [1.8, 2.2, 4.5], [1.4, 2.0, 5.5], [0.95, 1.8, 6.5], [0.5, 1.4, 7.4]];
  tiers.forEach(([r, h, y], t) => {
    const c = new THREE.ConeGeometry(r, h, 11, 2, true);
    const p = c.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), yy = p.getY(i);
      const a = Math.atan2(z, x), jag = 1 + 0.16 * Math.sin(a * 5 + t * 1.7) + 0.08 * Math.sin(a * 11 + t);
      p.setXYZ(i, x * jag, yy - (yy < 0 ? 0.25 * Math.sin(a * 7 + t) ** 2 : 0), z * jag);
    }
    c.computeVertexNormals();
    parts.push(c.translate(0, y, 0));
  });
  return shadeByHeight(colorize(parts, ['#4a3423', '#244d2d', '#285532', '#2c5c36', '#2f633a', '#336a3d', '#37703f']), 0.55);
}
function broadleafGeo() {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.16, 0.3, 3, 7).translate(0, 1.5, 0),
    new THREE.CylinderGeometry(0.07, 0.12, 1.6, 5).rotateZ(0.7).translate(0.55, 3.1, 0), new THREE.CylinderGeometry(0.07, 0.12, 1.5, 5).rotateZ(-0.6).translate(-0.5, 3.1, 0.1)];
  [[0, 4.1, 0, 2.0], [1.3, 3.7, 0.4, 1.45], [-1.2, 3.8, -0.3, 1.55], [0.2, 5.3, -0.2, 1.45], [-0.4, 4.0, 1.2, 1.35], [0.5, 4.2, -1.2, 1.3], [-0.8, 5.0, 0.6, 1.1]].forEach(([x, y, z, r], k) =>
    parts.push(blob(r, k * 3.7 + 1).translate(x, y, z)));
  return shadeByHeight(colorize(parts, ['#5e452c', '#5e452c', '#5e452c', '#4f7f34', '#5a8c3b', '#4b7a31', '#62953f', '#55873a', '#4d7c33', '#5c903d']), 0.5);
}
function houseGeo(wall: string, roof: string) {
  const walls = new THREE.BoxGeometry(8, 5, 11).translate(0, 2.5, 0);
  const shape = new THREE.Shape([new THREE.Vector2(-4.6, 0), new THREE.Vector2(4.6, 0), new THREE.Vector2(0, 3.4)]);
  const roofG = new THREE.ExtrudeGeometry(shape, { depth: 11.8, bevelEnabled: false }).translate(0, 5, -5.9);
  const chimney = new THREE.BoxGeometry(0.8, 2, 0.8).translate(2, 7, 2);
  const door = new THREE.BoxGeometry(1.2, 2.2, 0.1).translate(0, 1.1, 5.52);
  const win = [-2.5, 2.5].flatMap((x) => [new THREE.BoxGeometry(1.3, 1.2, 0.1).translate(x, 3, 5.52), new THREE.BoxGeometry(1.3, 1.2, 0.1).translate(x, 3, -5.52)]);
  const side = [-2.5, 2.5].map((z) => new THREE.BoxGeometry(0.1, 1.2, 1.3).translate(4.02, 3, z));
  return colorize([walls, roofG, chimney, door, ...win, ...side], [wall, roof, '#9b4a35', '#5a3b28', '#2d3a46']);
}

type Other = Rider3D & { shownD: number; lat: number; shadow: boolean; absGap: number; skip?: number; acc?: number; far?: boolean; casters: THREE.Object3D[] };

export interface Marker { d: number; kind: 'finish' | 'sprint' | 'climb'; label: string }
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night';
export type Weather = 'clear' | 'cloudy' | 'rain' | 'fog';
const AMBIENCE: Record<TimeOfDay, { top: string; mid: string; bottom: string; cloud: string; sun: [number, number, number]; sunColor: string; sunI: number; hemiColor: string; hemi: number; fog: number; exposure: number }> = {
  morning: { top: '#5a86c4', mid: '#f0c6a4', bottom: '#f6dcc2', cloud: '#ffe6d2', sun: [40, 14, 30], sunColor: '#ffd2a0', sunI: 2.0, hemiColor: '#ffe7d0', hemi: 1.2, fog: 1.3, exposure: 1.1 },
  day: { top: '#3f82cc', mid: '#93c3ea', bottom: '#d9e8f1', cloud: '#ffffff', sun: [-30, 45, 20], sunColor: '#fff1d6', sunI: 2.6, hemiColor: '#e2f1ff', hemi: 1.45, fog: 1, exposure: 1.15 },
  evening: { top: '#34508a', mid: '#d6a585', bottom: '#ead2bb', cloud: '#ffd2b0', sun: [-45, 11, -35], sunColor: '#ffc08a', sunI: 2.1, hemiColor: '#ffe6d0', hemi: 1.15, fog: 1.1, exposure: 1.12 },
  night: { top: '#04081a', mid: '#0d1830', bottom: '#1b2640', cloud: '#56607a', sun: [20, 40, -30], sunColor: '#b8c8ff', sunI: 0.55, hemiColor: '#8fa8d8', hemi: 0.42, fog: 1.4, exposure: 0.95 },
};
const WEATHER: Record<Weather, { grey: number; sun: number; hemi: number; fog: number }> = {
  clear: { grey: 0, sun: 1, hemi: 1, fog: 1 },
  cloudy: { grey: 0.45, sun: 0.45, hemi: 1.1, fog: 1.4 },
  rain: { grey: 0.7, sun: 0.3, hemi: 0.95, fog: 2.4 },
  fog: { grey: 0.55, sun: 0.4, hemi: 1.1, fog: 5.5 },
};
/** Heure du jour d'après l'heure réelle (lever/coucher moyens en Lorraine selon le mois). */
export function realTimeOfDay(d = new Date()): TimeOfDay {
  const rise = [8.3, 7.8, 7.0, 7.0, 6.1, 5.5, 5.7, 6.4, 7.2, 8.0, 7.6, 8.2][d.getMonth()];
  const set = [17.1, 17.9, 18.7, 20.4, 21.1, 21.6, 21.5, 20.8, 19.8, 18.7, 17.1, 16.7][d.getMonth()];
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < rise - 0.5 || h > set + 0.6) return 'night';
  if (h < rise + 1.2) return 'morning';
  if (h > set - 1.3) return 'evening';
  return 'day';
}

export class World3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
  private samples: Sample[] = [];
  me?: Rider3D;
  private others = new Map<string, Other>();
  /** nombre de cyclistes qui projettent une ombre (les plus proches) */
  shadowRiders = 6;
  drawCalls = 0;
  /** temps de calcul moyen d'une image (ms, côté processeur) */
  cpuMs = 0;
  renderMs = 0;
  private worldGroup = new THREE.Group();
  private sun: THREE.DirectionalLight;
  private sky!: THREE.ShaderMaterial;
  private hemi!: THREE.HemisphereLight;
  private cloudMat?: THREE.SpriteMaterial;
  private rain?: THREE.LineSegments;
  private sunDir = new THREE.Vector3(-30, 45, 20);
  ambience: { time: TimeOfDay; weather: Weather } = { time: 'day', weather: 'clear' };
  private last = performance.now();
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private running = false;
  private loop = false;
  private length = 0;
  shownD = 0;
  private pr = 1;
  private perf = { t: 0, n: 0 };
  private near?: THREE.InstancedMesh[];
  private nearKey = NaN;
  d = 0;
  cadence = 0;
  speedMs = 0;
  kit: Kit = { base: '#ff7a1a', stripe: '#ffffff', helmet: '#f7f7f7' };
  camMode: 'chase' | 'side' | 'drone' | 'bars' = (localStorage.getItem('camMode') as 'chase') || 'chase';
  otherStates: { id: string; name: string; d: number; speed?: number; kit?: Kit; lane?: number }[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.pr = Math.min(2, devicePixelRatio);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(HORIZON);
    this.scene.fog = new THREE.FogExp2(HORIZON, 0.00105); // perspective aérienne : le lointain bleuit
    this.scene.add(skyDome());
    this.sky = skyMat;
    this.hemi = new THREE.HemisphereLight('#e2f1ff', '#6b7a45', 1.45);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 3;
    const sc = this.sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.worldGroup);
  }

  /** loop : parcours virtuel bouclé (la distance repart à zéro). */
  build(route: Route, loop = false) {
    this.loop = loop;
    this.length = route.lengthM;
    this.worldGroup.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
    this.worldGroup.clear();
    this.others.forEach((o) => { this.scene.remove(o.group); o.dispose(); });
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
    // boucle : lissage « circulaire » pour que la fin raccorde exactement le départ (pas de marche ni de trou)
    const n = raw.length - 1;
    const wi = (i: number) => (loop ? ((i % n) + n) % n : Math.max(0, Math.min(raw.length - 1, i)));
    const ys = raw.map((_, i) => {
      let s = 0;
      for (let k = -3; k <= 3; k++) s += raw[wi(i + k)].y;
      return s / 7;
    });
    if (loop) ys[n] = ys[0];
    this.samples = raw.map((p, i) => {
      const a = raw[wi(i - 3)], b = raw[wi(i + 3)];
      const dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1;
      return { x: p.x, y: ys[i] - y0, z: p.z, d: p.d, dirX: dx / n, dirZ: dz / n };
    });
    const S = this.samples;

    // ---- Terrain (profils en travers) ----
    const offsets = [-420, -260, -150, -90, -50, -28, -16, -9, -5.5, -ROAD_W / 2 - 0.9, -ROAD_W / 2 - 0.1, ROAD_W / 2 + 0.1, ROAD_W / 2 + 0.9, 5.5, 9, 16, 28, 50, 90, 150, 260, 420];
    const cols = offsets.length;
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const grassA = new THREE.Color('#ffffff'), grassB = new THREE.Color('#c9d8b4'), gravel = new THREE.Color('#b7ad98');
    const wheat = new THREE.Color('#f6dc86'), plough = new THREE.Color('#c9a27a'), meadow = new THREE.Color('#e6f2c8');
    S.forEach((s, i) => {
      const nx = -s.dirZ, nz = s.dirX; // normale à gauche
      offsets.forEach((o) => {
        const x = s.x + nx * o, z = s.z + nz * o;
        pos.push(x, s.y + terrainH(s.d, o), z);
        uv.push(x / 7, z / 7);
        const ao = Math.abs(o);
        const parcel = Math.floor(s.d / 160 + (o > 0 ? 0.5 : 0)) * 7 + (ao > 40 ? 3 : 0);
        const kind = rand(parcel + (o > 0 ? 1 : 2));
        const c = ao <= ROAD_W / 2 + 1 ? gravel
          : ao > 20 && kind < 0.18 ? wheat : ao > 20 && kind < 0.28 ? plough : ao > 20 && kind < 0.4 ? meadow
          : grassA.clone().lerp(grassB, (hill(s.d * 2, o) + 1) / 2);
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
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: grassTexture(), roughness: 1, side: THREE.DoubleSide }));
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    // sol sous le départ et l'arrivée (derrière la caméra au départ)
    for (const e of loop ? [] : [S[0], S[S.length - 1]]) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(160, 32), new THREE.MeshStandardMaterial({ color: '#7d9a58', roughness: 1 }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(e.x, e.y - 0.35, e.z); disc.receiveShadow = true;
      this.worldGroup.add(disc);
    }

    // ---- Route bitumée ----
    const rp: number[] = [], ruv: number[] = [], ri: number[] = [];
    S.forEach((s, i) => {
      const nx = -s.dirZ, nz = s.dirX;
      for (const [o, u] of [[-ROAD_W / 2, 0], [0, 0.5], [ROAD_W / 2, 1]] as const) {
        rp.push(s.x + nx * o, s.y + 0.02, s.z + nz * o);
        ruv.push(u, s.d / DASH);
      }
      if (i > 0) { const a = (i - 1) * 3, b = i * 3; ri.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
    });
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
    rg.setIndex(ri);
    rg.computeVertexNormals();
    const road = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));
    road.receiveShadow = true;
    this.worldGroup.add(road);

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    const placeAt = (s: Sample, o: number, yOff = 0) => new THREE.Vector3(s.x - s.dirZ * o, s.y + terrainH(s.d, o) + yOff, s.z + s.dirX * o);
    // grille des points de route : rien (arbre, maison) ne doit tomber sur une autre portion de la route
    const CELL = 25, grid = new Map<string, Sample[]>();
    for (const s of S) { const k = `${Math.floor(s.x / CELL)},${Math.floor(s.z / CELL)}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(s); }
    const clear = (v: THREE.Vector3, min: number) => {
      const cx = Math.floor(v.x / CELL), cz = Math.floor(v.z / CELL), r = Math.ceil(min / CELL);
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++)
        for (const s of grid.get(`${cx + i},${cz + j}`) ?? []) if ((s.x - v.x) ** 2 + (s.z - v.z) ** 2 < min * min) return false;
      return true;
    };

    // ---- Balises de bord de route (tous les 50 m) ----
    const nPosts = Math.ceil(route.lengthM / 50) * 2 + 2;
    const post = new THREE.InstancedMesh(colorize([new THREE.BoxGeometry(0.14, 1, 0.14).translate(0, 0.5, 0), new THREE.BoxGeometry(0.15, 0.2, 0.15).translate(0, 0.82, 0)], ['#f2f2f2', '#1a1a1a']),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), nPosts);
    let np = 0;
    for (let d = 25; d < route.lengthM && np < nPosts - 1; d += 50) {
      const s = S[Math.min(S.length - 1, Math.round(d / STEP))];
      q.setFromAxisAngle(up, Math.atan2(s.dirX, s.dirZ));
      for (const side of [-1, 1]) {
        const at = placeAt(s, side * (ROAD_W / 2 + 0.6));
        if (!clear(at, ROAD_W / 2 + 0.3)) continue;
        m4.compose(at, q, new THREE.Vector3(1, 1, 1)); post.setMatrixAt(np++, m4);
      }
    }
    post.count = np;
    this.worldGroup.add(post);

    // ---- Arbres, bosquets et haies ----
    const nTrees = Math.min(7000, Math.round(route.lengthM / 5));
    const vegMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const conifers = new THREE.InstancedMesh(coniferGeo(), vegMat, nTrees);
    const leafy = new THREE.InstancedMesh(broadleafGeo(), vegMat, nTrees);
    let nc = 0, nl = 0;
    for (let k = 0; k < nTrees; k++) {
      const s = S[Math.floor(rand(k + 1) * S.length)];
      const grove = hill(s.d * 1.7, k % 2 ? 50 : -50) > 0.1;
      if (!grove && rand(k + 9) < 0.5) continue;
      const side = rand(k + 7) < 0.5 ? -1 : 1;
      const o = side * (7.5 + rand(k + 3) ** (grove ? 1.6 : 2.4) * 300);
      const sc = 0.75 + rand(k + 11) * 0.7;
      const at = placeAt(s, o, -0.1);
      if (!clear(at, ROAD_W / 2 + 3 * sc)) continue;
      q.setFromAxisAngle(up, rand(k + 13) * 6.28);
      m4.compose(at, q, new THREE.Vector3(sc, sc * (0.9 + rand(k + 17) * 0.3), sc));
      tint.setHSL(0.27 + rand(k + 19) * 0.08, 0.3, 0.75 + rand(k + 29) * 0.25);
      if (s.y > 120 || rand(k + 5) < 0.4) { conifers.setMatrixAt(nc, m4); conifers.setColorAt(nc++, tint); }
      else { leafy.setMatrixAt(nl, m4); leafy.setColorAt(nl++, tint); }
    }
    conifers.count = nc; leafy.count = nl;
    this.worldGroup.add(conifers, leafy);
    const nBush = Math.min(5000, Math.round(route.lengthM / 4));
    const bush = new THREE.InstancedMesh(colorize([blob(0.9, 5, 0.6).scale(1.4, 1, 1)], ['#4f7a35']), vegMat, nBush);
    for (let k = 0; k < nBush; k++) {
      const s = S[Math.floor(rand(k + 401) * S.length)];
      const o = (rand(k + 403) < 0.5 ? -1 : 1) * (5 + rand(k + 407) * 5);
      const sc = 0.6 + rand(k + 409) * 0.9;
      const at = placeAt(s, o, 0.2);
      if (!clear(at, ROAD_W / 2 + 1.4 * sc)) { m4.makeScale(0, 0, 0); bush.setMatrixAt(k, m4); continue; }
      m4.compose(at, q.setFromAxisAngle(up, rand(k + 411) * 6), new THREE.Vector3(sc, sc, sc));
      bush.setMatrixAt(k, m4);
      bush.setColorAt(k, tint.setHSL(0.25 + rand(k + 413) * 0.07, 0.3, 0.75 + rand(k + 417) * 0.3));
    }
    this.worldGroup.add(bush);

    // ---- Villages : maisons groupées, crépis et toits variés ----
    const styles = [['#f1e8d8', '#a9472f'], ['#e9d9bf', '#8f3b2a'], ['#f4efe6', '#5b6066'], ['#e2cfb0', '#b8583a'], ['#d9dfe3', '#7a3a2a']];
    const nHouses = Math.min(700, Math.round(route.lengthM / 140));
    const houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const houseSets = styles.map(([w, r]) => new THREE.InstancedMesh(houseGeo(w, r), houseMat, nHouses));
    const counts = styles.map(() => 0);
    let nh = 0;
    for (let v = 0; nh < nHouses && v < 200; v++) {
      const centre = rand(v + 501) * route.lengthM;
      const count = 3 + Math.floor(rand(v + 503) * 8);
      for (let k = 0; k < count && nh < nHouses; k++, nh++) {
        const s = S[Math.min(S.length - 1, Math.max(0, Math.round((centre + (k - count / 2) * 22) / STEP)))];
        const side = (k + v) % 2 ? 1 : -1;
        const o = side * (13 + rand(nh + 509) * 18);
        q.setFromAxisAngle(up, Math.atan2(s.dirX, s.dirZ) + Math.PI / 2 * side + (rand(nh + 511) - 0.5) * 0.3);
        const sc = 0.8 + rand(nh + 513) * 0.4;
        const at = placeAt(s, o, -0.3);
        if (!clear(at, ROAD_W / 2 + 7.5 * sc)) continue;
        m4.compose(at, q, new THREE.Vector3(sc, sc, sc));
        const set = Math.floor(rand(nh + 517) * styles.length);
        houseSets[set].setMatrixAt(counts[set]++, m4);
      }
    }
    houseSets.forEach((h, i) => { h.count = counts[i]; this.worldGroup.add(h); });

    // ---- Montagnes à l'horizon et nuages ----
    let cx = 0, cz = 0, rMax = 0;
    S.forEach((s) => { cx += s.x; cz += s.z; }); cx /= S.length; cz /= S.length;
    S.forEach((s) => { rMax = Math.max(rMax, Math.hypot(s.x - cx, s.z - cz)); });
    const mounts = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshLambertMaterial({ color: '#ffffff', fog: false, flatShading: true }), 48);
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2 + rand(k + 601) * 0.1, r = rMax + 1900 + rand(k + 603) * 500;
      const h = 160 + rand(k + 607) * 320;
      m4.compose(new THREE.Vector3(cx + Math.cos(a) * r, -40, cz + Math.sin(a) * r), q.identity(), new THREE.Vector3(h * 2.2 + 200, h, h * 2.2 + 200));
      mounts.setMatrixAt(k, m4);
      mounts.setColorAt(k, tint.setHSL(0.57, 0.18, 0.6 + rand(k + 609) * 0.12));
    }
    this.worldGroup.add(mounts);
    const cloudMat = (this.cloudMat = new THREE.SpriteMaterial({ map: cloudTexture(), fog: false, transparent: true, depthWrite: false, opacity: 0.75 }));
    for (let k = 0; k < 26; k++) {
      const a = rand(k + 701) * Math.PI * 2, r = 600 + rand(k + 703) * (rMax + 1600);
      const c = new THREE.Sprite(cloudMat);
      c.position.set(cx + Math.cos(a) * r, 380 + rand(k + 707) * 260, cz + Math.sin(a) * r);
      const w = 300 + rand(k + 709) * 400;
      c.scale.set(w, w / 2, 1);
      this.worldGroup.add(c);
    }

    // ---- Arches de départ et d'arrivée ----
    const archAt = (s: Sample, text: string) => {
      const arch = new THREE.Group();
      const postM = new THREE.MeshStandardMaterial({ color: '#ff6a13', roughness: 0.5 });
      for (const side of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 6.5, 12), postM); p.position.set(side * (ROAD_W / 2 + 0.8), 3.25, 0); arch.add(p); }
      const banner = canvasTex(512, 96, (ctx) => {
        ctx.fillStyle = '#ff6a13'; ctx.fillRect(0, 0, 512, 96);
        for (let x = 0; x < 512; x += 32) { ctx.fillStyle = (x / 32) % 2 ? '#111' : '#fff'; ctx.fillRect(x, 0, 32, 12); ctx.fillStyle = (x / 32) % 2 ? '#fff' : '#111'; ctx.fillRect(x, 84, 32, 12); }
        ctx.fillStyle = '#fff'; ctx.font = '900 56px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 50);
      }, false);
      const bm = new THREE.MeshStandardMaterial({ map: banner });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W + 2.6, 1.3, 0.4), [postM, postM, postM, postM, bm, bm]);
      beam.position.y = 6.3; arch.add(beam);
      arch.position.set(s.x, s.y, s.z);
      arch.rotation.y = Math.atan2(s.dirX, s.dirZ);
      this.worldGroup.add(arch);
    };
    if (!loop) { archAt(S[Math.min(2, S.length - 1)], 'DÉPART'); archAt(S[S.length - 1], 'ARRIVÉE'); }

    // ---- Détails proches (touffes d'herbe, fleurs, cailloux) : recyclés autour du cycliste ----
    this.near?.forEach((m) => { this.scene.remove(m); m.geometry.dispose(); });
    const grassMat = new THREE.MeshStandardMaterial({ map: tuftTexture(), alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, vertexColors: false });
    const tuft = new THREE.InstancedMesh(crossQuads(0.7, 0.42), grassMat, NEAR_SEGS * 34);
    const flowerMat = new THREE.MeshStandardMaterial({ map: flowerTexture(), alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1 });
    const flowers = new THREE.InstancedMesh(crossQuads(0.45, 0.3), flowerMat, NEAR_SEGS * 6);
    const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ color: '#9a958a', roughness: 1, flatShading: true }), NEAR_SEGS * 4);
    this.near = [tuft, flowers, stones];
    for (const m of this.near) { m.frustumCulled = false; m.receiveShadow = true; this.scene.add(m); }
    tuft.castShadow = false;
    this.nearKey = NaN;
    this.buildCrowd();
    this.setMarkers(this.markers);

    if (!this.me) { this.me = createRider(this.kit, { frame: this.kit.frame }); this.scene.add(this.me.group); }
    this.camPos.set(0, 0, 0);
    this.shownD = this.d;
  }

  setKit(k: Kit) {
    this.kit = k;
    if (this.me) { this.scene.remove(this.me.group); this.me.dispose(); }
    this.me = createRider(k, { frame: k.frame });
    this.scene.add(this.me.group);
  }

  /** Replace les détails proches tous les 10 m : positions déterministes, donc rien ne « saute ». */
  private updateNear() {
    if (!this.near) return;
    const seg0 = Math.floor((this.shownD - 30) / 10);
    if (seg0 === this.nearKey) return;
    this.nearKey = seg0;
    const [tuft, flowers, stones] = this.near;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const tint = new THREE.Color();
    let nt = 0, nf = 0, ns = 0;
    for (let j = 0; j < NEAR_SEGS; j++) {
      const seg = seg0 + j;
      const n = (k: number, salt: number) => rand(seg * 97.13 + k * 7.31 + salt);
      const put = (mesh: THREE.InstancedMesh, i: number, k: number, salt: number, oMin: number, oMax: number, size: number) => {
        const d = seg * 10 + n(k, salt) * 10;
        const side = n(k, salt + 1) < 0.5 ? -1 : 1;
        const o = side * (oMin + n(k, salt + 2) ** 1.6 * (oMax - oMin));
        const p = this.at(d);
        v.set(p.x - p.dirZ * o, p.y + terrainH(this.wrap(d), o) - 0.02, p.z + p.dirX * o);
        q.setFromAxisAngle(up, n(k, salt + 3) * 6.28);
        const s = size * (0.6 + n(k, salt + 4) * 0.9);
        sc.set(s, s * (0.8 + n(k, salt + 5) * 0.5), s);
        m4.compose(v, q, sc);
        mesh.setMatrixAt(i, m4);
        return n(k, salt + 6);
      };
      for (let k = 0; k < 34; k++) {
        const r = put(tuft, nt, k, 1, ROAD_W / 2 + 0.7, 16, 1);
        tuft.setColorAt(nt++, tint.setHSL(0.2 + r * 0.08, 0.35 + r * 0.2, 0.62 + r * 0.25));
      }
      for (let k = 0; k < 6; k++) put(flowers, nf++, k, 51, ROAD_W / 2 + 1.2, 12, 1);
      for (let k = 0; k < 4; k++) put(stones, ns++, k, 91, ROAD_W / 2 + 0.25, ROAD_W / 2 + 1.4, 1);
    }
    for (const m of this.near) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  /** Résolution adaptative : vise 55–60 images/s sur téléphone en baissant la définition si besoin. */
  private adapt(dt: number) {
    this.perf.t += dt; this.perf.n++;
    if (this.perf.t < 2) return;
    const fps = this.perf.n / this.perf.t;
    this.perf = { t: 0, n: 0 };
    const max = Math.min(2, devicePixelRatio);
    const next = fps < 42 ? Math.max(0.75, this.pr - 0.25) : fps > 57 && this.pr < max ? Math.min(max, this.pr + 0.25) : this.pr;
    if (next !== this.pr) { this.pr = next; this.renderer.setPixelRatio(next); }
  }

  private wrap(d: number) { return this.loop && this.length ? ((d % this.length) + this.length) % this.length : d; }

  private at(d: number) {
    const s = this.samples;
    d = this.wrap(d);
    const i = Math.max(0, Math.min(s.length - 2, Math.floor(d / STEP)));
    const a = s[i], b = s[i + 1], t = Math.max(0, Math.min(1, (d - a.d) / ((b.d - a.d) || 1)));
    const dirX = a.dirX + (b.dirX - a.dirX) * t, dirZ = a.dirZ + (b.dirZ - a.dirZ) * t;
    const n = Math.hypot(dirX, dirZ) || 1;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, dirX: dirX / n, dirZ: dirZ / n, slope: (b.y - a.y) / ((b.d - a.d) || STEP) };
  }

  private place(r: Rider3D, d: number, lateral: number) {
    const p = this.at(d);
    r.group.position.set(p.x - p.dirZ * lateral, p.y + 0.02, p.z + p.dirX * lateral);
    r.group.rotation.set(0, Math.atan2(p.dirX, p.dirZ), 0);
    r.group.rotateX(-Math.atan(p.slope));
    return p;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      const t0 = performance.now();
      this.frame(Math.min(0.25, (now - this.last) / 1000)); // au-delà, on « saute » plutôt que de ralentir le temps
      this.cpuMs += (performance.now() - t0 - this.cpuMs) * 0.2;
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  stop() { this.running = false; }

  private markers: Marker[] = [];
  private markerGroup = new THREE.Group();
  private crowd?: { body: THREE.InstancedMesh; head: THREE.InstancedMesh; legs: THREE.InstancedMesh; spots: { d: number; m: THREE.Matrix4; h: THREE.Matrix4; phase: number }[] };

  /** Arches (arrivée, sprint, grimpeur) avec banderoles, et spectateurs autour. */
  setMarkers(ms: Marker[]) {
    this.markers = ms;
    this.markerGroup.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
    this.markerGroup.clear();
    if (!this.samples.length) return;
    if (!this.markerGroup.parent) this.scene.add(this.markerGroup);
    const post = new THREE.CylinderGeometry(0.12, 0.14, 4.6, 8);
    for (const mk of ms) {
      const p = this.at(mk.d);
      const col = mk.kind === 'finish' ? '#f2f2f2' : mk.kind === 'sprint' ? '#2fbf71' : '#e5484d';
      const g = new THREE.Group();
      const postMat = new THREE.MeshStandardMaterial({ color: '#2a2f36', roughness: 0.6 });
      const half = ROAD_W / 2 + 0.5;
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(post, postMat);
        m.position.set(side * half, 2.3, 0); m.castShadow = true; g.add(m);
      }
      const tex = canvasTex(1024, 128, (ctx) => {
        if (mk.kind === 'finish') { for (let x = 0; x < 1024; x += 32) for (let y = 0; y < 128; y += 32) { ctx.fillStyle = ((x + y) / 32) % 2 ? '#111' : '#f5f5f5'; ctx.fillRect(x, y, 32, 32); } ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(200, 22, 624, 84); }
        else if (mk.kind === 'climb') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1024, 128); ctx.fillStyle = '#e5484d'; for (let x = 20; x < 1024; x += 60) for (let y = 20; y < 128; y += 50) { ctx.beginPath(); ctx.arc(x + ((y / 50) % 2) * 30, y, 13, 0, 7); ctx.fill(); } ctx.fillStyle = 'rgba(160,20,30,.88)'; ctx.fillRect(200, 22, 624, 84); }
        else { ctx.fillStyle = '#1f9d57'; ctx.fillRect(0, 0, 1024, 128); ctx.fillStyle = '#16804a'; ctx.fillRect(200, 22, 624, 84); }
        ctx.fillStyle = '#fff'; ctx.font = 'bold 64px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(mk.label.toUpperCase().slice(0, 22), 512, 66);
      }, false);
      const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.4, 1.0, 0.18), [postMat, postMat, postMat, postMat, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })]);
      banner.position.set(0, 4.3, 0); banner.castShadow = true; g.add(banner);
      // petites banderoles le long de la route avant la ligne
      const flagMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, side: THREE.DoubleSide });
      for (let k = 1; k <= 6; k++) {
        const q = this.at(mk.d - k * 14);
        for (const side of [-1, 1]) {
          const f = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), flagMat);
          const lat = side * (ROAD_W / 2 + 0.35);
          f.position.set(q.x - q.dirZ * lat, q.y + 0.55, q.z + q.dirX * lat);
          f.rotation.y = Math.atan2(q.dirX, q.dirZ) + Math.PI / 2;
          this.markerGroup.add(f);
        }
      }
      g.position.set(p.x, p.y, p.z);
      // l'arche est perpendiculaire à la route : l'axe Z du groupe suit la route
      g.lookAt(p.x + p.dirX, p.y, p.z + p.dirZ);
      this.markerGroup.add(g);
    }
    this.buildCrowd();
  }

  /** Spectateurs dans les montées raides et autour des arches. */
  private buildCrowd() {
    if (this.crowd) { this.scene.remove(this.crowd.body, this.crowd.head, this.crowd.legs); this.crowd.body.dispose(); this.crowd.head.dispose(); this.crowd.legs.dispose(); this.crowd = undefined; }
    const s = this.samples;
    if (!s.length) return;
    const spots: { d: number; lat: number }[] = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i + 4 < s.length && spots.length < 360; i++) {
      const sl = (s[i + 4].y - s[i].y) / ((s[i + 4].d - s[i].d) || 1);
      if (sl > 0.055 && rnd() < 0.55) spots.push({ d: s[i].d, lat: (rnd() < 0.5 ? -1 : 1) * (ROAD_W / 2 + 0.9 + rnd() * 1.6) });
    }
    for (const mk of this.markers) for (let k = 0; k < 40 && spots.length < 420; k++) spots.push({ d: mk.d - 4 - rnd() * 90, lat: (k % 2 ? -1 : 1) * (ROAD_W / 2 + 0.9 + rnd() * 1.4) });
    if (!spots.length) return;
    // un spectateur : maillot (buste + bras levés), jambes, tête ; origine aux pieds
    const cap = (r: number, l: number, x: number, y: number, rz = 0) => { const g = new THREE.CapsuleGeometry(r, l, 3, 8); g.rotateZ(rz); g.translate(x, y, 0); return g; };
    const shirtG = mergeGeometries([cap(0.17, 0.36, 0, 1.08), cap(0.055, 0.42, -0.27, 1.5, 0.5), cap(0.055, 0.42, 0.27, 1.5, -0.5)])!;
    const legsG = mergeGeometries([cap(0.075, 0.62, -0.09, 0.42), cap(0.075, 0.62, 0.09, 0.42)])!;
    const headG = new THREE.SphereGeometry(0.12, 12, 10); headG.translate(0, 1.5, 0);
    const body = new THREE.InstancedMesh(shirtG, new THREE.MeshLambertMaterial(), spots.length);
    const legs = new THREE.InstancedMesh(legsG, new THREE.MeshLambertMaterial({ color: '#2c3440' }), spots.length);
    const head = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial({ color: '#e7b996' }), spots.length);
    const cols = ['#e5484d', '#2b7de9', '#f2c94c', '#3ad07a', '#ffffff', '#ff7a1a', '#7b3fb8', '#1fb5a8'];
    const out: { d: number; m: THREE.Matrix4; h: THREE.Matrix4; phase: number }[] = [];
    const c = new THREE.Color();
    const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    spots.forEach((sp, i) => {
      const p = this.at(sp.d);
      const x = p.x - p.dirZ * sp.lat, z = p.z + p.dirX * sp.lat, y = p.y + 0.05;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(p.dirX, p.dirZ) + (sp.lat > 0 ? -Math.PI / 2 : Math.PI / 2)); // face à la route
      const sc = 0.92 + rnd() * 0.16;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, one.clone().multiplyScalar(sc));
      body.setMatrixAt(i, m); legs.setMatrixAt(i, m); head.setMatrixAt(i, m);
      body.setColorAt(i, c.set(cols[Math.floor(rnd() * cols.length)]));
      out.push({ d: sp.d, m, h: m, phase: rnd() * 6 });
    });
    body.castShadow = legs.castShadow = true;
    body.frustumCulled = head.frustumCulled = legs.frustumCulled = false;
    this.scene.add(body, legs, head);
    this.crowd = { body, head, legs, spots: out };
  }

  /** Les spectateurs proches sautillent et applaudissent quand tu passes. */
  private animateCrowd(t: number) {
    const cr = this.crowd;
    if (!cr) return;
    const tmp = new THREE.Matrix4();
    let dirty = false;
    cr.spots.forEach((sp, i) => {
      const gap = Math.abs(sp.d - this.shownD);
      if (gap > 60) return;
      const hop = Math.max(0, Math.sin(t * 9 + sp.phase)) * 0.18 * (1 - gap / 60);
      tmp.copy(sp.m); tmp.elements[13] += hop; cr.body.setMatrixAt(i, tmp); cr.head.setMatrixAt(i, tmp); cr.legs.setMatrixAt(i, tmp);
      dirty = true;
    });
    if (dirty) { cr.body.instanceMatrix.needsUpdate = true; cr.head.instanceMatrix.needsUpdate = true; cr.legs.instanceMatrix.needsUpdate = true; }
  }

  /** Heure du jour et météo : ciel, lumières, brouillard, nuages, pluie. */
  setAmbience(time: TimeOfDay, weather: Weather) {
    this.ambience = { time, weather };
    const P = AMBIENCE[time];
    const W = WEATHER[weather];
    const grey = new THREE.Color('#8f99a3');
    const mixC = (c: string, k: number) => new THREE.Color(c).lerp(grey, k);
    this.sky.uniforms.top.value = mixC(P.top, W.grey);
    this.sky.uniforms.mid.value = mixC(P.mid, W.grey);
    const horizon = mixC(P.bottom, W.grey * 0.8);
    if (weather === 'fog') horizon.lerp(new THREE.Color('#d8dde0'), 0.6);
    this.sky.uniforms.bottom.value = horizon;
    this.sunDir.set(P.sun[0], P.sun[1], P.sun[2]).normalize().multiplyScalar(55);
    this.sky.uniforms.sun.value = this.sunDir.clone().normalize().multiplyScalar(W.grey > 0.4 ? -1 : 1); // soleil caché par mauvais temps
    (this.scene.background as THREE.Color).copy(horizon);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(horizon);
    fog.density = 0.00105 * P.fog * W.fog;
    this.hemi.color.set(P.hemiColor);
    this.hemi.intensity = P.hemi * W.hemi;
    this.sun.color.set(P.sunColor);
    this.sun.intensity = P.sunI * W.sun;
    this.renderer.toneMappingExposure = P.exposure;
    if (this.cloudMat) { this.cloudMat.opacity = Math.min(1, 0.75 + W.grey); this.cloudMat.color = mixC(P.cloud, W.grey * 0.6); }
    if (weather === 'rain' && !this.rain) {
      const N = 1400, pos = new Float32Array(N * 6);
      for (let i = 0; i < N; i++) {
        const x = (Math.random() - 0.5) * 36, y = Math.random() * 22 - 2, z = (Math.random() - 0.5) * 36;
        pos.set([x, y, z, x + 0.03, y + 0.45, z], i * 6);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c9d6e3', transparent: true, opacity: 0.45, fog: false }));
      this.rain.frustumCulled = false;
      this.scene.add(this.rain);
    } else if (weather !== 'rain' && this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); this.rain = undefined; }
  }

  private frame(dt: number) {
    if (!this.samples.length || !this.me) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    // la position arrive une fois par seconde : on avance en continu entre deux mises à jour
    this.shownD += this.speedMs * dt;
    if (Math.abs(this.d - this.shownD) > 30) this.shownD = this.d;
    else this.shownD += (this.d - this.shownD) * Math.min(1, dt * 1.5);
    const myLane = 1.2;
    this.updateNear();
    this.adapt(dt);
    const p = this.place(this.me, this.shownD, myLane);
    this.me.update(dt, this.cadence, this.speedMs, p.slope * 100);

    // autres cyclistes (positions lissées, chacun dans sa file)
    const seen = new Set<string>();
    for (const o of this.otherStates) {
      let gap = o.d - this.d;
      if (this.loop && this.length) gap = ((gap % this.length) + this.length * 1.5) % this.length - this.length / 2;
      if (Math.abs(gap) > 900) continue;
      seen.add(o.id);
      let r = this.others.get(o.id);
      if (!r) {
        r = Object.assign(createRider(o.kit ?? kitFor(o.id), { frame: frameFor(o.id), name: o.name.split(' · ')[0] }), { shownD: o.d, lat: o.lane ?? laneOf(o.id), shadow: true, absGap: 0, casters: [] as THREE.Object3D[] });
        r.group.traverse((m) => { if (m.castShadow) r!.casters.push(m); });
        this.others.set(o.id, r);
        this.scene.add(r.group);
      }
      const spd = (o.speed ?? 0) / 3.6;
      r.shownD += spd * dt;
      if (Math.abs(o.d - r.shownD) > 40) r.shownD = o.d; else r.shownD += (o.d - r.shownD) * Math.min(1, dt * 1.5);
      // changement de file en douceur (dépassements dans le peloton)
      r.lat += ((o.lane ?? laneOf(o.id)) - r.lat) * Math.min(1, dt * 1.2);
      r.absGap = Math.abs(r.shownD - this.shownD);
      const q = this.place(r, r.shownD, r.lat);
      // les cyclistes lointains s'animent moins souvent (ils sont tout petits à l'écran)
      r.skip = r.far ? 1 : 0; // au loin : version figée, pas d'animation à calculer
      r.acc = (r.acc ?? 0) + dt;
      if (!r.skip) { r.update(r.acc, spd > 0.5 ? 82 + (o.id.length % 7) : 0, spd, q.slope * 100); r.acc = 0; }
    }
    // ombres seulement pour les plus proches
    [...this.others.values()].sort((a, b) => a.absGap - b.absGap).forEach((r, i) => {
      const on = i < this.shadowRiders && r.absGap < 80;
      if (on !== r.shadow) { r.shadow = on; for (const m of r.casters) m.castShadow = on; }
      // détails fins (rayons, lunettes, gourde…) et étiquette seulement pour les plus proches
      r.setDetail(i < 8 && r.absGap < 45);
      // un coureur collé à la caméra (juste derrière toi) boucherait la vue : on le masque
      r.group.visible = r.group.position.distanceTo(this.camera.position) > 3.3;
      r.far = r.absGap > 30 || (i >= 8 && r.absGap > 12);
      r.setFar(r.far);
      if (r.label) r.label.visible = i < 8 || r.absGap < 40;
    });
    for (const [id, r] of this.others) if (!seen.has(id)) { this.scene.remove(r.group); r.dispose(); this.others.delete(id); }

    // soleil et ombres qui suivent le cycliste
    const rp = this.me.group.position;
    this.sun.position.set(rp.x + this.sunDir.x, rp.y + this.sunDir.y, rp.z + this.sunDir.z);
    this.animateCrowd(performance.now() / 1000);
    if (this.rain) {
      // pluie : un bloc de gouttes qui suit la caméra
      const a = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      const arr = a.array as Float32Array;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= 22 * dt; arr[i + 4] -= 22 * dt;
        if (arr[i + 1] < -2) { arr[i + 1] += 22; arr[i + 4] += 22; }
      }
      a.needsUpdate = true;
      this.rain.position.copy(this.camera.position);
    }
    this.sun.target.position.copy(rp);

    // caméra de poursuite, lissée, un peu plus proche quand on accélère
    const back = 3.6 - Math.min(1, this.speedMs / 14) * 0.4, height = 1.65;
    const lat = myLane * 0.75;
    // vues : poursuite (défaut), de côté, drone, à hauteur de guidon
    const cm = this.camMode;
    const off = (fwd: number, side: number, up: number) => new THREE.Vector3(p.x + p.dirX * fwd - p.dirZ * side, p.y + up, p.z + p.dirZ * fwd + p.dirX * side);
    const target = cm === 'side' ? off(0.6, myLane + 4.2, 1.25) : cm === 'drone' ? off(-9, myLane * 0.5, 9.5) : cm === 'bars' ? off(0.55, myLane, 1.32)
      : new THREE.Vector3(p.x - p.dirZ * lat - p.dirX * back, p.y + height, p.z + p.dirX * lat - p.dirZ * back);
    const ahead = this.at(this.shownD + (cm === 'drone' ? 14 : cm === 'bars' ? 25 : 10));
    const look = cm === 'side' ? off(0.3, myLane, 0.95) : new THREE.Vector3(ahead.x - ahead.dirZ * myLane, ahead.y + (cm === 'bars' ? 1.1 : 0.2), ahead.z + ahead.dirX * myLane);
    this.me.group.visible = cm !== 'bars';
    // lissage relatif au cycliste : pas de retard de la caméra quand la vitesse augmente
    const base = new THREE.Vector3(p.x, p.y, p.z);
    target.sub(base); look.sub(base);
    if (this.camPos.lengthSq() === 0) { this.camPos.copy(target); this.camLook.copy(look); }
    const k = 1 - Math.exp(-dt * 3);
    this.camPos.lerp(target, k);
    this.camLook.lerp(look, k);
    const camAbs = this.camPos.clone().add(base), lookAbs = this.camLook.clone().add(base);
    if (cm !== 'bars') camAbs.y = Math.max(camAbs.y, p.y + 1.2);
    this.camera.position.copy(camAbs);
    this.camera.lookAt(lookAbs);
    const tr = performance.now();
    this.renderer.render(this.scene, this.camera);
    this.renderMs += (performance.now() - tr - this.renderMs) * 0.2;
    this.drawCalls = this.renderer.info.render.calls;
  }
}

/** File (décalage latéral, m) stable pour un adversaire. */
function laneOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return [-1.6, -0.4, 0.4, 2.2, -2.4][h % 5];
}

/** Cyclistes 3D sur fond transparent, posés par-dessus Street View. */
export class RiderStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  private me: Rider3D;
  private others = new Map<string, Rider3D & { shownGap: number }>();
  private running = false;
  private last = performance.now();
  cadence = 0;
  speedMs = 0;
  grade = 0;
  otherStates: { id: string; name: string; gap: number; kit?: Kit }[] = [];

  constructor(private canvas: HTMLCanvasElement, kit: Kit) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setClearColor(0x000000, 0);
    this.scene.add(new THREE.HemisphereLight('#e6f2ff', '#6b6b5a', 1.4));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
    sun.position.set(-4, 10, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    this.scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 200), new THREE.ShadowMaterial({ opacity: 0.22 }));
    ground.rotation.x = -Math.PI / 2; ground.position.z = 60; ground.receiveShadow = true;
    this.scene.add(ground);
    this.me = createRider(kit, { frame: kit.frame });
    this.scene.add(this.me.group);
    // à peu près la hauteur et l'inclinaison de la caméra Street View (≈ 2,3 m, légèrement vers le bas)
    this.camera.position.set(-0.5, 2.3, -4.8);
    this.camera.lookAt(-0.5, 1.2, 12);
    this.me.group.position.x = -0.9;
  }

  setKit(k: Kit) {
    this.scene.remove(this.me.group); this.me.dispose();
    this.me = createRider(k, { frame: k.frame }); this.scene.add(this.me.group);
    this.me.group.position.x = -0.9;
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame(Math.min(0.25, (now - this.last) / 1000)); // au-delà, on « saute » plutôt que de ralentir le temps
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  stop() { this.running = false; this.renderer.clear(); }

  private frame(dt: number) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.me.update(dt, this.cadence, this.speedMs, this.grade);
    const seen = new Set<string>();
    for (const o of this.otherStates) {
      if (o.gap < -3 || o.gap > 120) continue;
      seen.add(o.id);
      let r = this.others.get(o.id);
      if (!r) {
        r = Object.assign(createRider(o.kit ?? kitFor(o.id), { frame: frameFor(o.id), name: o.name.split(' · ')[0] }), { shownGap: o.gap });
        this.others.set(o.id, r);
        this.scene.add(r.group);
      }
      r.shownGap += (o.gap - r.shownGap) * Math.min(1, dt * 1.5);
      r.group.position.set(laneOf(o.id) - 1.2, 0, r.shownGap);
      r.update(dt, this.speedMs > 0.5 ? 85 : 0, this.speedMs, this.grade);
    }
    for (const [id, r] of this.others) if (!seen.has(id)) { this.scene.remove(r.group); r.dispose(); this.others.delete(id); }
    this.renderer.render(this.scene, this.camera);
  }
}

// Monde 3D généré à partir de la trace GPX : relief, route bitumée, végétation, villages,
// ciel et lumière du jour, ombres temps réel. Style original, rendu avec three.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Route } from './route';
import type { Kit } from './avatar';
import { broadleaf, conifer, shrub, grassTuft, floraMaterial, restyleFlora, breakTiling, hayBale, fence, cow, wind } from './flora';
import { kitFor, frameFor } from './kits';
import { createFigure, outdated, Figure } from './figure';
import { Life, LifeView } from './life';
import { Glide } from './glide';
import { RidePath } from './path';
import { SV_PITCH, SV_ZOOM } from './streetview';
import { CURVED, Town, type Near } from './town';
import { KNOWN, Landmarks } from './landmarks';
import { Ortho } from './ortho';
import type { Spans, Way3 } from './spans';
import { Buf, type V3 } from './buf';
import type { HouseLook } from './house';
import { DRAWN_ROUTES, DRAWN_SKY, PALETTE, drawn, leafTint, paintedClouds } from './drawn';
import { enrich, lamplit, night as lights, photo, Post, sky as look } from './look';
import { dropWeatherEffects, ground, lookOf, weatherizeAll, type TimeOfDay, type Weather } from './sky';
import { Precip } from './precip';
import type { LiveSky } from './weather';
import { AREA, covered, KZ, kxAt, type Dem, type RealData } from './real';

export type { TimeOfDay, Weather } from './sky';

interface Sample { x: number; y: number; z: number; d: number; dirX: number; dirZ: number }

const STEP = 8; // m entre deux points de la route 3D
const ROAD_W = 6.2;
const BASE = 72, MESH = 45; // fond de relief : 72 mailles de 45 m
const HORIZON = '#d9e8f1';
const SNOWY = new THREE.Color('#e9eef4');
const DASH = 13; // m : marquage axial français T1 = trait de 3 m, vide de 10 m

/** Bruit pseudo-aléatoire déterministe et doux (somme de sinus), pour les collines. */
function hill(a: number, b: number) {
  return Math.sin(a * 0.013 + b * 0.007) * 0.6 + Math.sin(a * 0.031 - b * 0.019) * 0.3 + Math.sin(a * 0.071 + b * 0.043) * 0.1;
}
function rand(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
/** Paysage inventé : hauteur du terrain par rapport à la route, à une distance latérale o. */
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
    ctx.fillStyle = '#7d9650'; ctx.fillRect(0, 0, 256, 256);
    // larges nuances, répétables sur les bords, puis brins
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 14 + Math.random() * 34, c = i % 2 ? '150,172,96' : '92,118,60';
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(${c},.34)`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g; ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    for (let i = 0; i < 9000; i++) { ctx.fillStyle = ['rgba(92,116,58,.5)', 'rgba(160,180,106,.45)', 'rgba(118,143,76,.6)', 'rgba(178,184,122,.35)'][i % 4]; ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 2 + Math.random() * 4); }
  });
}
/** Cumulus : base plate et grisée, sommets clairs. */
function cloudTexture() {
  return canvasTex(512, 256, (ctx) => {
    const puffs = Array.from({ length: 46 }, () => { const u = Math.random() * 2 - 1, top = (1 - u * u) * 120; return { x: 256 + u * 175, y: 178 - Math.random() * top, r: 22 + Math.random() * 30 * (1.2 - Math.abs(u)) }; }).sort((p, q) => q.y - p.y);
    for (const [dy, k, c] of [[7, 1, '176,190,206'], [0, 0.92, '236,241,246'], [-5, 0.62, '255,255,255']] as const) for (const p of puffs) {
      const y = Math.min(178, p.y) + dy, r = p.r * k, g = ctx.createRadialGradient(p.x, y, r * 0.25, p.x, y, r);
      g.addColorStop(0, `rgba(${c},.62)`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.fillRect(p.x - r, y - r, r * 2, r * 2);
    }
    // base plate, fondue
    ctx.globalCompositeOperation = 'destination-out';
    const g = ctx.createLinearGradient(0, 176, 0, 214); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = g; ctx.fillRect(0, 176, 512, 80);
  }, false);
}

const NEAR_TUFTS = 110;
const NEAR_SEGS = 22; // 220 m de détails autour du cycliste

/** Deux plans croisés (touffe vue de tous les côtés). */
function crossQuads(w: number, h: number) {
  const a = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  return mergeGeometries([a, b]);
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
    uniforms: { drawnSky: { value: 0 }, tDrawn: { value: null }, gain: { value: 1 }, tCloud: { value: photo(Math.min(screen.width, screen.height) < 700 ? 'clouds-s' : 'clouds', false, (t) => { t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.anisotropy = 1; mat.uniforms.cloudOn.value = 1; mat.uniforms.tCloud.value = t; }) }, cloudOn: { value: 0 }, cloudC: { value: new THREE.Color('#fff') }, cloudO: { value: 0.75 }, drift: { value: 0 }, top: { value: new THREE.Color('#3f82cc') }, mid: { value: new THREE.Color('#93c3ea') }, bottom: { value: new THREE.Color(HORIZON) }, sun: { value: new THREE.Vector3(-0.45, 0.55, 0.3).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float drawnSky; uniform sampler2D tDrawn; uniform sampler2D tCloud; uniform float gain; uniform float cloudOn; uniform vec3 cloudC; uniform float cloudO; uniform float drift; uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sun; varying vec3 vDir;
      void main(){ float h = vDir.y; vec3 c = mix(bottom, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h));
        float s = max(dot(vDir, sun), 0.0); c += vec3(1.0,0.92,0.75) * (pow(s, 600.0) * 1.5 + pow(s, 12.0) * 0.18);
        if (drawnSky < 0.5 && cloudOn > 0.0 && h > 0.0) { // vrais nuages photographiés (Poly Haven), éclairés par le ciel du moment
          vec2 q = vec2(atan(vDir.z, vDir.x) / 6.28318 + drift, asin(clamp(h, 0.0, 1.0)) / 1.5708);
          vec2 t = texture2D(tCloud, q).rg; float m = smoothstep(0.0, 1.0, clamp(t.r * (0.45 + cloudO * 0.9), 0.0, 1.0)) * smoothstep(0.02, 0.14, h) * min(1.0, cloudO * 1.3);
          vec3 lit = cloudC * mix(0.62, 1.12, smoothstep(0.45, 0.95, t.g)) + vec3(1.0, 0.9, 0.7) * pow(s, 9.0) * 0.25 * (1.0 - t.r * 0.5);
          float veil = smoothstep(0.86, 1.0, cloudO) * smoothstep(0.0, 0.1, h); // ciel couvert : une nappe grise, à peine modelée
          c = mix(c, lit, m); c = mix(c, cloudC * (0.5 + 0.2 * t.g * t.r), veil * 0.85);
        }
        ${DRAWN_SKY}
        gl_FragColor = vec4(c * gain, 1.0);
        #include <colorspace_fragment>
      }`,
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

type Other = Figure & { glide: Glide; shownD: number; lat: number; shadow: boolean; absGap: number; skip?: number; acc?: number; far?: boolean; casters: THREE.Object3D[] };

export interface Marker { d: number; kind: 'finish' | 'sprint' | 'climb'; label: string }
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

/** Le navigateur dessine-t-il sans carte graphique ? (accélération matérielle coupée, pilote bloqué…) */
function softwareGpu() {
  try {
    const g = document.createElement('canvas').getContext('webgl2');
    if (!g) return false;
    const e = g.getExtension('WEBGL_debug_renderer_info');
    const name = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER));
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch { return false; }
}

export type Quality = 'auto' | 'light' | 'high';
/** Paliers de qualité, du plus léger au plus beau : ombres, densité d'herbe, distance du décor. */
const TIERS = [
  { shadow: 0, grass: 0.3, far: 0.45 },
  { shadow: 1024, grass: 0.55, far: 0.7 },
  { shadow: 2048, grass: 1, far: 1 },
  { shadow: 4096, grass: 1, far: 1 }, // ordinateur et télé : ombres jusqu'au bout de la rue, image étalonnée (look.ts)
];

/** Distance d'un point à une ligne brisée, et hauteur de la ligne à cet endroit. */
function away(L: V3[], x: number, z: number) {
  let d = Infinity, y = 0;
  for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))), e = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z); if (e < d) { d = e; y = a[1] + (b[1] - a[1]) * t; } }
  return { d, y };
}

export class World3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 12000);
  private samples: Sample[] = [];
  /** ligne lisse que suivent les cyclistes et la caméra */
  private path!: RidePath;
  me?: Figure;
  private others = new Map<string, Other>();
  /** nombre de cyclistes qui projettent une ombre (les plus proches) */
  shadowRiders = 6;
  /** définition minimale quand l'appareil est lent */
  minPr = 0.7;
  drawCalls = 0;
  /** temps de calcul moyen d'une image (ms, côté processeur) */
  cpuMs = 0;
  renderMs = 0;
  private worldGroup = new THREE.Group();
  private sun: THREE.DirectionalLight;
  private dome: THREE.Mesh;
  private sky!: THREE.ShaderMaterial;
  private hemi!: THREE.HemisphereLight;
  private cloudMat?: THREE.SpriteMaterial;
  private ridges: { mat: THREE.MeshBasicMaterial; base: THREE.Color; k: number }[] = [];
  private precip?: Precip;
  /** allure du balancement des arbres */
  private breeze = 0.6;
  private sunDir = new THREE.Vector3(-30, 45, 20);
  ambience: { time: TimeOfDay; weather: Weather } = { time: 'day', weather: 'clear' };
  private last = performance.now();
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private running = false;
  private loop = false;
  private length = 0;
  private glide = new Glide(0);
  get shownD() { return this.glide.shown; }
  set shownD(d: number) { this.glide = new Glide(d); }
  /** images par seconde mesurées */
  fps = 0;
  private quality: Quality = 'auto';
  private tier = 2;
  private get lod() { return Math.min(2, this.tier); }
  private post?: Post;
  /** Un téléphone garde la version légère : ni ombres lointaines ni passes d'image. */
  private noPost = false;
  private get top() { return !this.noPost && !this.soft && Math.min(screen.width, screen.height) >= 700 && !(matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 1000) && Post.ok(this.renderer) ? 3 : 2; }
  private puffs: THREE.Object3D[] = [];
  private haze = new THREE.Color(HORIZON);
  private slowT = 0;
  private fastT = 0;
  private lastUp = -1e9;
  private holdUp = 0;
  private pr = 1;
  private perf: { t: number; dts: number[]; skip: number } = { t: 0, dts: [], skip: 1 };
  /** durée réelle de la dernière image (s), sans plafond */
  private rawDt = 0;
  /** décor découpé par carrés : seuls les proches sont dessinés */
  private tiles: { m: THREE.InstancedMesh; x: number; z: number; far: number }[] = [];
  private flora?: THREE.Material;
  private near?: THREE.InstancedMesh[];
  private town?: Town;
  private homeLook?: Parameters<World3D['flyover']>[0];
  private tour?: { x: number; z: number; y: number; r: number; up: number; aim: number; a0: number; a1: number; near?: boolean; t: number; out: number };
  private marks?: Landmarks;
  private ortho?: Ortho;
  /** fond de relief sous le décor : comble les vides loin de la route */
  private base?: { mesh: THREE.Mesh; alt: (x: number, z: number) => number; x: number; z: number };
  /** maison du cycliste, lue sur son appareil : jamais envoyée ni enregistrée ailleurs */
  private home?: { lat: number; lon: number; look?: HouseLook };
  private origin = { lat: 0, lon: 0, y0: 0 };
  private posts?: THREE.InstancedMesh;
  /** points où la route passe sur un pont, au-dessus d'une tranchée du terrain (1), et ses abords (2) */
  private deck = new Uint8Array(0);
  /** sol tel qu'il est dessiné : écarts latéraux des profils, hauteurs par rapport à la route, surface à recolorer */
  private relief!: { off: number[]; eo: Float32Array; h: Float32Array; pos: THREE.BufferAttribute; col: THREE.BufferAttribute };
  /** point de route le plus proche, sur une grille */
  private field!: { x0: number; z0: number; w: number; h: number; s: number; idx: Int32Array };
  private nearKey = NaN;
  d = 0;
  cadence = 0;
  speedMs = 0;
  kit: Kit = { base: '#ff7a1a', stripe: '#ffffff', helmet: '#f7f7f7' };
  camMode: 'chase' | 'side' | 'drone' | 'bars' = (localStorage.getItem('camMode') as 'chase') || 'chase';
  otherStates: { id: string; name: string; d: number; speed?: number; kit?: Kit; lane?: number }[] = [];

  /** dessiné par le processeur : image réduite et matières simples, sinon c'est un diaporama */
  readonly soft = softwareGpu();
  private life?: Life;
  /** course : route fermée, personne en face */
  race = false;
  /** sortie de groupe */
  friends = false;
  private wide = 0;
  private turn = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.soft, powerPreference: 'high-performance' });
    this.pr = Math.min(1.4, devicePixelRatio);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.toneMapping = THREE.CustomToneMapping; // ACES étalonné, voir look.ts
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // un effet refusé par la carte graphique ne doit jamais coûter le décor entier
    this.renderer.debug.onShaderError = (gl, prog, vs, fs) => {
      const log = [gl.getProgramInfoLog(prog), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 300);
      this.noPost = true; // retour à l'image directe dès la prochaine vue
      const first = dropWeatherEffects(this.scene);
      this.onNote?.(`Effet 3D refusé par la carte graphique${first ? ', décor simplifié' : ''} : ${log || 'sans détail'}`);
    };
    this.scene.background = new THREE.Color(HORIZON);
    this.scene.fog = new THREE.FogExp2(HORIZON, 0.00105); // perspective aérienne : le lointain bleuit
    this.scene.add((this.dome = skyDome()));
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
    if (this.soft) this.setQuality('auto');
  }

  /** loop : parcours virtuel bouclé (la distance repart à zéro). */
  build(route: Route, loop = false, real?: { dem?: Dem; chunks: RealData[]; home?: { lat: number; lon: number; look?: HouseLook } }) {
    this.loop = loop;
    this.home = real?.home;
    this.length = route.lengthM;
    this.restyle(DRAWN_ROUTES.has(route.real ?? ''));
    this.warming = true; // jusqu'à la fin de la préparation, plus bas
    this.worldGroup.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
    this.worldGroup.clear();
    this.town?.dispose(); this.town = undefined; this.tour = undefined; this.homeLook = undefined;
    this.marks?.dispose(); this.marks = undefined;
    this.ortho?.dispose(); this.ortho = undefined; this.base = undefined;
    this.others.forEach((o) => { this.scene.remove(o.group); o.dispose(); });
    this.others.clear();
    this.life?.reset();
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
    const path = (this.path = new RidePath(interp, route.lengthM, loop));
    const raw: Sample[] = [];
    for (let d = 0; d <= route.lengthM; d += STEP) raw.push({ ...path.at(d), y: interp(d).y, d });
    raw.push({ ...path.at(route.lengthM), y: interp(route.lengthM).y, d: route.lengthM });
    const y0 = raw[0].y;
    this.origin = { lat: lat0, lon: lon0, y0 };
    // boucle : lissage « circulaire » pour que la fin raccorde exactement le départ (pas de marche ni de trou)
    const n = raw.length - 1;
    const wi = (i: number) => (loop ? ((i % n) + n) % n : Math.max(0, Math.min(raw.length - 1, i)));
    const ys = raw.map((_, i) => {
      let s = 0;
      for (let k = -3; k <= 3; k++) s += raw[wi(i + k)].y;
      return s / 7;
    });
    if (loop) ys[n] = ys[0];
    else if (n > 2) ys[n] = ys[n - 1] + ((ys[n - 1] - ys[n - 2]) * (raw[n].d - raw[n - 1].d)) / STEP; // dernier tronçon, parfois de quelques centimètres : même pente, pas de marche
    this.twin = this.levelTwins(raw, ys);
    this.samples = raw.map((p, i) => ({ ...p, y: ys[i] - y0 }));
    const S = this.samples;

    this.indexRoute();

    // ---- Terrain (profils en travers) ----
    const dem = real?.dem;
    const offsets = [-420, -260, -150, -90, -50, -28, -16, -9, -5.5, -ROAD_W / 2 - 0.9, -ROAD_W / 2 - 0.1, ROAD_W / 2 + 0.1, ROAD_W / 2 + 0.9, 5.5, 9, 16, 28, 50, 90, 150, 260, 420];
    if (dem) { offsets.unshift(-1150, -720); offsets.push(720, 1150); } // vrai relief : la vallée se voit de plus loin
    const cols = offsets.length;
    const heights = this.shapeGround(offsets, dem && ((x: number, z: number) => dem.at(lat0 - z / kz, lon0 + x / kx)), dem?.spans);
    const groundH = (d: number, o: number) => this.hAt(d, o);
    // raccords : là où deux tronçons ne se rejoignent pas tout à fait, chacun déborde un peu sous le terrain de l'autre au lieu de laisser un trou
    const tail = new Float32Array(S.length * cols).fill(NaN), tailH = new Float32Array(S.length * cols), half = offsets.findIndex((o) => o > 0);
    if (dem) S.forEach((s, i) => {
      for (const side of [1, -1]) {
        const at = (j: number) => i * cols + (side > 0 ? half + j : half - 1 - j), n = side > 0 ? cols - half : half, E = this.relief.eo; let j = 1;
        while (j < n && Math.abs(E[at(j)]) > Math.abs(E[at(j - 1)])) j++;
        if (j >= n) continue;
        const lim = Math.abs(E[at(j - 1)]), top = s.y + heights[at(j - 1)]; let far = lim, y = top, open = true;
        for (const step of [2, 5, 7, 9, 10, 12]) {
          if (j >= n - 1 || !open) break;
          const o = far + step, gx = s.x - s.dirZ * o * side, gz = s.z + s.dirX * o * side, q = this.nearest(gx, gz), g = this.groundY(gx, gz, q);
          if (step > 2 && q && Math.abs(q.o) < 9) { open = false; break; } // plus loin, il passerait par-dessus l'autre route
          if (Math.abs(g - 0.45 - y) > step * 0.3 + 0.4) { open = false; break; } // lacets : l'autre route est trop haut ou trop bas
          far = o; y = g - 0.45; tail[at(j)] = far * side; tailH[at(j)] = y - s.y; j++;
        }
        for (; j < n; j++) { tail[at(j)] = far * side; tailH[at(j)] = y - s.y - 5; }
      }
    });
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const grassA = new THREE.Color('#ffffff'), grassB = new THREE.Color('#c9d8b4'), gravel = new THREE.Color('#b7ad98');
    const wheat = new THREE.Color('#f6dc86'), plough = new THREE.Color('#c9a27a'), meadow = new THREE.Color('#e6f2c8');
    S.forEach((s, i) => {
      const nx = -s.dirZ, nz = s.dirX; // normale à gauche
      offsets.forEach((_, j) => {
        const o = tail[i * cols + j] === tail[i * cols + j] ? tail[i * cols + j] : this.relief.eo[i * cols + j];
        const x = s.x + nx * o, z = s.z + nz * o;
        pos.push(x, s.y + (tail[i * cols + j] === tail[i * cols + j] ? tailH[i * cols + j] : heights[i * cols + j]), z);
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
    // dans les virages serrés le terrain se replie : ses normales restent vers le ciel
    const gn = geo.getAttribute('normal');
    for (let i = 0; i < gn.count; i++) if (gn.getY(i) < 0) gn.setXYZ(i, -gn.getX(i), -gn.getY(i), -gn.getZ(i));
    // découpé en tronçons d'environ 500 m : ceux qui sont hors champ ne coûtent rien
    const groundMat = enrich(breakTiling(new THREE.MeshStandardMaterial({ vertexColors: true, map: grassTexture(), roughness: 1, side: THREE.DoubleSide })), 'grass', { flat: true, rock: true });
    // vraies photos aériennes, sauf sans carte graphique ou si l'appareil demande d'économiser les données
    if (real && !drawn.on && !this.soft && covered(lat0, lon0) && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) {
      this.ortho = new Ortho(this.renderer, lat0, lon0, this.quality === 'light' || Math.min(screen.width, screen.height) < 600);
      this.ortho.drape(groundMat);
      if (dem) {
        const g = new THREE.PlaneGeometry(BASE * MESH, BASE * MESH, BASE, BASE).rotateX(-Math.PI / 2), n = g.getAttribute('position').count;
        g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(0.85), 3));
        const mesh = new THREE.Mesh(g, groundMat); mesh.frustumCulled = false; mesh.receiveShadow = true;
        this.base = { mesh, alt: (x, z) => dem.at(lat0 - z / kz, lon0 + x / kx), x: NaN, z: NaN };
        this.worldGroup.add(mesh);
      }
    }
    this.relief.pos = geo.getAttribute('position') as THREE.BufferAttribute; this.relief.col = geo.getAttribute('color') as THREE.BufferAttribute;
    const LEN = 60, perRow = (cols - 1) * 6;
    for (let from = 0; from < S.length - 1; from += LEN) {
      const to = Math.min(S.length - 1, from + LEN), part = new THREE.BufferGeometry();
      for (const n of ['position', 'normal', 'color', 'uv']) part.setAttribute(n, geo.getAttribute(n));
      part.setIndex(idx.slice(from * perRow, to * perRow));
      const box = new THREE.Box3(), v = new THREE.Vector3(), all = geo.getAttribute('position');
      for (let k = from * cols; k < (to + 1) * cols; k++) box.expandByPoint(v.fromBufferAttribute(all, k));
      part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const ground = new THREE.Mesh(part, groundMat);
      ground.receiveShadow = true;
      this.worldGroup.add(ground);
    }

    // sol sous le départ et l'arrivée (derrière la caméra au départ)
    // demi-tours : la route s'arrête net au point où l'on fait demi-tour, le sol aussi
    const turns: Sample[] = [];
    for (let i = 5; i < S.length - 5; i++) {
      const a = S[i - 4], b = S[i + 4]; if (a.dirX * b.dirX + a.dirZ * b.dirZ > -0.8 || Math.hypot(a.x - b.x, a.z - b.z) > 14) continue;
      let far = i; for (let q = i - 4; q <= i + 4; q++) if ((S[q].x - a.x) * a.dirX + (S[q].z - a.z) * a.dirZ > (S[far].x - a.x) * a.dirX + (S[far].z - a.z) * a.dirZ) far = q;
      turns.push({ ...S[far], dirX: a.dirX, dirZ: a.dirZ }); i += 12;
    }
    for (const e of [...(loop ? [] : [S[0], S[S.length - 1]]), ...turns]) {
      // éventail tourné vers l'extérieur du parcours : il suit le terrain et s'enfonce là où passe une autre partie de la route
      const out = e === S[0] ? -1 : 1, A = 44, R = [0, 4, 8, 14, 24, 36, 50, 66, 84, 105, 130, 160, 195, 240, 300, 360, 420], away: boolean[] = [], P: number[] = [], C: number[] = [], U: number[] = [], I: number[] = [];
      for (const [j, r] of R.entries()) for (let a = 0; a <= A; a++) {
        const t = ((a / A) * 2 - 1) * 1.62, x = e.x + (e.dirX * Math.cos(t) - e.dirZ * Math.sin(t)) * out * r, z = e.z + (e.dirZ * Math.cos(t) + e.dirX * Math.sin(t)) * out * r, q = this.nearest(x, z);
        away.push(!!q && Math.abs(q.d - e.d) > 20 && (Math.abs(q.d - e.d) > r * 1.3 + 20 || Math.abs(q.o) < 30)); // là, le terrain d'une autre partie du parcours est déjà posé
        P.push(x, this.groundY(x, z, q) - (q && Math.abs(q.d - e.d) > 20 ? 4 : 0.02), z); C.push(0.89, 0.91, 0.76); U.push(x / 7, z / 7);
        if (j && a) { const k = j * (A + 1) + a, i = k - A - 1; for (const f of [[i - 1, i, k], [i - 1, k, k - 1]]) if (!f.some((v) => away[v])) I.push(...f); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setIndex(I); g.computeVertexNormals();
      const no = g.getAttribute('normal'); for (let i = 0; i < no.count; i++) if (no.getY(i) < 0) no.setXYZ(i, -no.getX(i), -no.getY(i), -no.getZ(i));
      const m = new THREE.Mesh(g, groundMat); m.receiveShadow = true; m.userData.fan = true;
      this.worldGroup.add(m);
    }

    // ---- Route bitumée ----
    const rp: number[] = [], ruv: number[] = [], ri: number[] = [];
    const row = (s: { x: number; y: number; z: number; dirX: number; dirZ: number }, d: number) => {
      const b = rp.length / 3, a = b - 3;
      for (const [o, u] of [[-ROAD_W / 2, 0], [0, 0.5], [ROAD_W / 2, 1]] as const) {
        rp.push(s.x - s.dirZ * o, s.y + 0.02, s.z + s.dirX * o);
        ruv.push(u, d / DASH);
      }
      if (b) ri.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    };
    S.forEach((s, i) => {
      const e = S[i - 1];
      // virage : quatre fois plus de points, la chaussée suit la ligne des cyclistes
      if (e && e.dirX * s.dirX + e.dirZ * s.dirZ < CURVED) for (const t of [0.25, 0.5, 0.75]) { const d = e.d + (s.d - e.d) * t; row(this.ride(d), d); }
      row(s, s.d);
    });
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
    rg.setIndex(ri);
    rg.computeVertexNormals();
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
    enrich(roadMat, 'road', { flat: true, worn: ['(vMapUv.x - 0.5) * 2.0', `vMapUv.y * ${DASH.toFixed(1)}`] });
    const road = new THREE.Mesh(rg, roadMat);
    road.receiveShadow = true;
    this.worldGroup.add(road);
    this.bridges(dem?.spans);

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    const placeAt = (s: Sample, o: number, yOff = 0) => new THREE.Vector3(s.x - s.dirZ * o, s.y + groundH(s.d, o) + yOff, s.z + s.dirX * o);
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
        const at = placeAt(s, side * (ROAD_W / 2 + 0.6)); if (this.onDeck(d)) continue;
        if (!clear(at, ROAD_W / 2 + 0.3)) continue;
        m4.compose(at, q, new THREE.Vector3(1, 1, 1)); post.setMatrixAt(np++, m4);
      }
    }
    post.count = np;
    this.worldGroup.add(post);
    this.posts = post;

    // ---- Bornes kilométriques : chapeau jaune des départementales, avec le vrai kilomètre ----
    const kms = Math.min(120, Math.floor((route.lengthM - 1) / 1000));
    if (kms > 0) {
      const shape = new THREE.Shape();
      shape.moveTo(-0.3, 0); shape.lineTo(-0.3, 0.55); shape.absarc(0, 0.55, 0.3, Math.PI, 0, true); shape.lineTo(0.3, 0); shape.closePath();
      const bodyG = new THREE.ExtrudeGeometry(shape, { depth: 0.26, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 14 }).translate(0, 0, -0.13);
      const stone = new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.85 });
      const plate = new THREE.PlaneGeometry(0.6, 0.85).translate(0, 0.425, 0);
      for (let km = 1; km <= kms; km++) {
        const s = S[Math.min(S.length - 1, Math.round((km * 1000) / STEP))];
        const at = placeAt(s, ROAD_W / 2 + 0.95); if (this.onDeck(s.d)) at.y = s.y + 0.2;
        if (!clear(at, ROAD_W / 2 + 0.4)) continue;
        const tex = canvasTex(128, 182, (ctx) => {
          ctx.beginPath(); ctx.moveTo(0, 182); ctx.lineTo(0, 64); ctx.arc(64, 64, 64, Math.PI, 0); ctx.lineTo(128, 182); ctx.closePath(); ctx.clip();
          ctx.fillStyle = '#f7f5ef'; ctx.fillRect(0, 0, 128, 182);
          ctx.fillStyle = '#ffc914'; ctx.fillRect(0, 0, 128, 62);
          ctx.fillStyle = '#17191b'; ctx.textAlign = 'center';
          ctx.font = "700 30px 'Barlow Condensed', sans-serif"; ctx.fillText('km', 64, 48);
          ctx.font = "700 74px 'Barlow Condensed', sans-serif"; ctx.fillText(String(km), 64, 142);
        }, false);
        const g = new THREE.Group();
        const body = new THREE.Mesh(bodyG, stone); body.castShadow = true;
        const face = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, roughness: 0.8 }));
        face.position.z = 0.15;
        g.add(body, face);
        g.position.copy(at);
        g.rotation.y = Math.atan2(-s.dirX, -s.dirZ) + 0.35; // tournée vers le cycliste qui arrive
        g.scale.setScalar(1.25);
        this.worldGroup.add(g);
      }
    }

    // ---- Arbres, bosquets et haies ----
    const nTrees = Math.min(8000, Math.round(route.lengthM / 3.6));
    const vegMat = (this.flora ??= floraMaterial(this.top < 3)); restyleFlora(vegMat);
    (vegMat as THREE.MeshLambertMaterial).color.set(this.ortho ? '#c3c4ae' : '#ffffff'); // à côté de vraies photos, un feuillage moins vif
    // deux silhouettes par essence : une forêt n'est pas un tampon répété
    const conifers = [3, 8].map((k) => new THREE.InstancedMesh(conifer(k), vegMat, nTrees));
    const leafy = [5, 12].map((k) => new THREE.InstancedMesh(broadleaf(k, k === 5 ? 1 : 1.22), vegMat, nTrees));
    const nc = [0, 0], nl = [0, 0];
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
      const v = rand(k + 23) < 0.5 ? 0 : 1;
      if (s.y > 120 || rand(k + 5) < 0.4) { conifers[v].setMatrixAt(nc[v], m4); conifers[v].setColorAt(nc[v]++, drawn.on ? leafTint(tint, rand(k + 19), rand(k + 29), true) : tint.setHSL(0.24 + rand(k + 19) * 0.1, 0.16, 0.56 + rand(k + 29) * 0.22)); }
      else { leafy[v].setMatrixAt(nl[v], m4); leafy[v].setColorAt(nl[v]++, drawn.on ? leafTint(tint, rand(k + 19), rand(k + 29), false) : tint.setHSL(0.2 + rand(k + 19) * 0.13, 0.4, 0.56 + rand(k + 29) * 0.24)); }
    }
    conifers.forEach((m, i) => (m.count = nc[i])); leafy.forEach((m, i) => (m.count = nl[i]));
    this.worldGroup.add(...conifers, ...leafy);
    const blobs = new THREE.InstancedMesh(new THREE.CircleGeometry(2.7, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1d2a14', transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), nc[0] + nc[1] + nl[0] + nl[1]);
    const tp = new THREE.Vector3(), ts = new THREE.Vector3(), tq = new THREE.Quaternion();
    let nb = 0;
    for (const mesh of [...conifers, ...leafy]) for (let k = 0; k < mesh.count; k++) {
      mesh.getMatrixAt(k, m4); m4.decompose(tp, tq, ts);
      tp.y += 0.22; tp.x += 0.7 * ts.x;
      m4.compose(tp, q.identity(), ts); blobs.setMatrixAt(nb++, m4);
    }
    this.worldGroup.add(blobs);
    const nBush = Math.min(5000, Math.round(route.lengthM / 4));
    const bush = new THREE.InstancedMesh(shrub(21), vegMat, nBush);
    for (const m of [...conifers, ...leafy, bush]) m.castShadow = this.leafy;
    blobs.visible = this.top < 3;
    for (let k = 0; k < nBush; k++) {
      const s = S[Math.floor(rand(k + 401) * S.length)];
      const o = (rand(k + 403) < 0.5 ? -1 : 1) * (5 + rand(k + 407) * 5);
      const sc = 0.6 + rand(k + 409) * 0.9;
      const at = placeAt(s, o, -0.05);
      if (!clear(at, ROAD_W / 2 + 1.4 * sc)) { m4.makeScale(0, 0, 0); bush.setMatrixAt(k, m4); continue; }
      m4.compose(at, q.setFromAxisAngle(up, rand(k + 411) * 6), new THREE.Vector3(sc, sc, sc));
      bush.setMatrixAt(k, m4);
      bush.setColorAt(k, drawn.on ? leafTint(tint, rand(k + 413), rand(k + 417) * 0.88, false) : tint.setHSL(0.22 + rand(k + 413) * 0.12, 0.38, 0.52 + rand(k + 417) * 0.24));
    }
    this.worldGroup.add(bush);

    // ---- Prés : clôtures, meules, vaches ----
    const farmMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const nF = Math.min(2400, Math.round(route.lengthM / 7)), fences = new THREE.InstancedMesh(fence(), farmMat, nF);
    const nM = Math.min(500, Math.round(route.lengthM / 60)), bales = new THREE.InstancedMesh(hayBale(), farmMat, nM), cows = new THREE.InstancedMesh(cow(), farmMat, nM);
    let kf = 0, kb = 0, kc = 0;
    const one = new THREE.Vector3(1, 1, 1);
    for (let run = 0; run * 170 < route.lengthM; run++) {
      const kind = rand(run + 801), side = rand(run + 803) < 0.5 ? -1 : 1, from = run * 170 + rand(run + 805) * 40;
      if (kind < 0.55) for (let d = from; d < from + 110 && kf < nF; d += 4) { // clôture le long du pré
        const s = S[Math.floor(d / STEP)], b = S[Math.floor(d / STEP) + 1];
        if (!b) break;
        const t = (d - s.d) / STEP, o = side * 6.4;
        const p = placeAt(s, o).lerp(placeAt(b, o), t);
        if (!clear(p, ROAD_W / 2 + 1.5)) continue;
        q.setFromAxisAngle(up, Math.atan2(b.x - s.x, b.z - s.z));
        fences.setMatrixAt(kf++, m4.compose(p, q, one));
      }
      const herd = kind < 0.3 ? 'cow' : kind > 0.62 ? 'bale' : '';
      for (let k = 0; herd && k < 4 + rand(run + 807) * 5; k++) {
        const s = S[Math.min(S.length - 1, Math.floor((from + rand(run * 9 + k + 809) * 110) / STEP))];
        const p = placeAt(s, side * (10 + rand(run * 9 + k + 811) * 26), -0.05);
        if (!clear(p, ROAD_W / 2 + 4)) continue;
        q.setFromAxisAngle(up, rand(run * 9 + k + 813) * 6.28);
        m4.compose(p, q, one);
        if (herd === 'cow' && kc < nM) cows.setMatrixAt(kc++, m4); else if (herd === 'bale' && kb < nM) bales.setMatrixAt(kb++, m4);
      }
    }
    fences.count = kf; bales.count = kb; cows.count = kc;
    this.worldGroup.add(fences, bales, cows);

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

    this.tiles = [];
    for (const m of [...conifers, ...leafy, ...houseSets]) this.split(m, 1700);
    for (const m of [bush, blobs, fences, bales, cows]) this.split(m, 600);

    // ---- Montagnes à l'horizon et nuages ----
    this.ridges = [];
    // pas de montagnes derrière une ville de plaine
    const hs = S.map((s) => s.y), tall = this.ortho ? Math.min(1, Math.max(0.15, (hs.reduce((m, y) => Math.max(m, y), -1e9) - hs.reduce((m, y) => Math.min(m, y), 1e9)) / 260)) : 1;
    let cx = 0, cz = 0, rMax = 0;
    S.forEach((s) => { cx += s.x; cz += s.z; }); cx /= S.length; cz /= S.length;
    S.forEach((s) => { rMax = Math.max(rMax, Math.hypot(s.x - cx, s.z - cz)); });
    // trois plans de crêtes arrondies, de plus en plus pâles : le relief des Vosges vu de loin
    [[1300, 150, '#5f7a72'], [1900, 270, '#7f9aa0'], [2600, 400, '#a3b9c4']].forEach(([dist, height, color], k) => {
      const N = 180, rp2: number[] = [], ri2: number[] = [], r = rMax + (dist as number);
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const f = 0.5 + 0.26 * Math.sin(a * 5 + k * 1.9) + 0.16 * Math.sin(a * 11 + k * 4.1) + 0.06 * Math.sin(a * 23 + k * 2.3);
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        rp2.push(x, -160, z, x, 20 + (height as number) * tall * Math.max(0.12, f), z);
        if (i) { const b = i * 2; ri2.push(b - 2, b - 1, b, b, b - 1, b + 1); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(rp2, 3));
      g.setIndex(ri2);
      const mat = new THREE.MeshBasicMaterial({ color: color as string, fog: false, side: THREE.DoubleSide });
      this.ridges.push({ mat, base: new THREE.Color(color as string), k });
      if (tall === 1) this.worldGroup.add(new THREE.Mesh(g, mat));
    });
    const cloudMat = (this.cloudMat = new THREE.SpriteMaterial({ map: cloudTexture(), fog: false, transparent: true, depthWrite: false, opacity: 0.75 }));
    this.puffs = [];
    for (let k = 0; k < 26; k++) {
      const a = rand(k + 701) * Math.PI * 2, r = 600 + rand(k + 703) * (rMax + 1600);
      const c = new THREE.Sprite(cloudMat);
      c.position.set(cx + Math.cos(a) * r, 380 + rand(k + 707) * 260, cz + Math.sin(a) * r);
      const w = 300 + rand(k + 709) * 400;
      c.scale.set(w, w / 2, 1);
      this.worldGroup.add(c); this.puffs.push(c);
    }

    // ---- Arches de départ et d'arrivée ----
    const archAt = (s: Sample, text: string) => {
      const arch = new THREE.Group();
      const postM = new THREE.MeshStandardMaterial({ color: '#ffc914', roughness: 0.5 });
      for (const side of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 6.5, 12), postM); p.position.set(side * (ROAD_W / 2 + 0.8), 3.25, 0); arch.add(p); }
      const banner = canvasTex(512, 96, (ctx) => {
        ctx.fillStyle = '#ffc914'; ctx.fillRect(0, 0, 512, 96);
        for (let x = 0; x < 512; x += 32) { ctx.fillStyle = (x / 32) % 2 ? '#111' : '#fff'; ctx.fillRect(x, 0, 32, 12); ctx.fillStyle = (x / 32) % 2 ? '#fff' : '#111'; ctx.fillRect(x, 84, 32, 12); }
        ctx.fillStyle = '#17191b'; ctx.font = "700 64px 'Barlow Condensed', sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 50);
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
    const tuft = new THREE.InstancedMesh(grassTuft(), vegMat, NEAR_SEGS * NEAR_TUFTS);
    const flowerMat = new THREE.MeshStandardMaterial({ map: flowerTexture(), alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1 });
    const flowers = new THREE.InstancedMesh(crossQuads(0.45, 0.3), flowerMat, NEAR_SEGS * 6);
    const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ color: '#9a958a', roughness: 1, flatShading: true }), NEAR_SEGS * 4);
    this.near = [tuft, flowers, stones];
    for (const m of this.near) { m.frustumCulled = false; m.receiveShadow = true; this.scene.add(m); }
    this.nearKey = NaN;
    this.buildCrowd();
    this.setMarkers(this.markers);
    for (const c of real?.chunks ?? []) this.addReal(c);
    if (this.soft) this.simplify();
    weatherizeAll(this.worldGroup, road.material as THREE.Material);
    for (const m of this.near) weatherizeAll(m);

    if (!this.me) { this.me = createFigure(this.kit, { frame: this.kit.frame, fine: true }); this.scene.add(this.me.group); }
    this.camPos.set(0, 0, 0);
    this.shownD = this.d;
    void this.compile(this.scene).then(() => { this.warming = false; this.warmed?.removeFromParent(); this.warmed = undefined; this.perf = { t: 0, dts: [], skip: 1 }; });
  }

  /** pour chaque point de route : point d'un passage précédent au même endroit, ou -1 */
  private twin = new Int32Array(0);
  /** Route empruntée deux fois (aller-retour) : même hauteur aux deux passages, sinon l'un recouvre l'autre. */
  private levelTwins(p: { x: number; z: number }[], ys: number[]) {
    const n = p.length, twin = new Int32Array(n).fill(-1), used = new Uint8Array(n), C = 16, grid = new Map<number, number[]>();
    const key = (a: number, b: number) => (a + 65536) * 262144 + b + 65536;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(p[i].x / C), b = Math.floor(p[i].z / C);
      let bd = 15 * 15;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of grid.get(key(a + u, b + v)) ?? []) { const d = (p[j].x - p[i].x) ** 2 + (p[j].z - p[i].z) ** 2; if (j < i - 30 && d < bd) { bd = d; twin[i] = j; } }
      if (twin[i] >= 0) used[twin[i]] = 1; else { const k = key(a, b); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); }
    }
    const delta = new Float32Array(n);
    for (let i = 0; i < n; i++) if (twin[i] >= 0) {
      // hauteur au droit du point, entre deux points du premier passage
      const j = twin[i], u = Math.max(0, j - 1), v = Math.min(n - 1, j + 1), a = p[u], b = p[v], l = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((p[i].x - a.x) * (b.x - a.x) + (p[i].z - a.z) * (b.z - a.z)) / l)), f = u + t * (v - u), k = Math.min(n - 2, Math.floor(f));
      delta[i] = ys[k] + (ys[k + 1] - ys[k]) * (f - k) - ys[i];
    }
    // raccord progressif, sans marche à l'entrée du tronçon commun
    const fade = (i: number, from: number) => { if (from >= 0 && from < n && twin[i] < 0 && !used[i] && Math.abs(delta[from] * 0.93) > Math.abs(delta[i])) delta[i] = delta[from] * 0.93; };
    for (let i = 0; i < n; i++) fade(i, i - 1);
    for (let i = n - 1; i >= 0; i--) fade(i, i + 1);
    for (let i = 0; i < n; i++) ys[i] += delta[i];
    // à plus de 7 m, c'est une autre chaussée : même hauteur, mais son propre trottoir
    for (let i = 0; i < n; i++) if (twin[i] >= 0 && Math.hypot(p[twin[i]].x - p[i].x, p[twin[i]].z - p[i].z) > 7) twin[i] = -1;
    // simple croisement : pas un tronçon commun
    for (let i = 0; i < n;) { let j = i; while (j < n && twin[j] >= 0) j++; if (j > i && j - i < 5) twin.fill(-1, i, j); i = Math.max(j, i + 1); }
    return twin;
  }

  /** Grille grossière qui donne, partout, le point de route le plus proche (propagation de proche en proche). */
  private indexRoute() {
    const S = this.samples, M = 1500;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of S) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    x0 -= M; z0 -= M;
    const s = Math.max(30, Math.sqrt(((x1 + M - x0) * (z1 + M - z0)) / 1.2e6)), w = Math.ceil((x1 + M - x0) / s), h = Math.ceil((z1 + M - z0) / s);
    const idx = new Int32Array(w * h).fill(-1), dist = new Float32Array(w * h).fill(1e12);
    const tryIt = (c: number, cx: number, cz: number, i: number) => { if (i < 0) return; const d = (S[i].x - cx) ** 2 + (S[i].z - cz) ** 2; if (d < dist[c]) { dist[c] = d; idx[c] = i; } };
    S.forEach((p, i) => { const a = Math.floor((p.x - x0) / s), b = Math.floor((p.z - z0) / s); tryIt(b * w + a, x0 + (a + 0.5) * s, z0 + (b + 0.5) * s, i); });
    for (let pass = 0; pass < 4; pass++) {
      const f = pass % 2 ? -1 : 1;
      for (let q = 0; q < h; q++) for (let r = 0; r < w; r++) {
        const b = f > 0 ? q : h - 1 - q, a = f > 0 ? r : w - 1 - r, c = b * w + a, cx = x0 + (a + 0.5) * s, cz = z0 + (b + 0.5) * s;
        for (const [da, db] of [[-f, 0], [0, -f], [-f, -f], [f, -f]]) if (a + da >= 0 && a + da < w && b + db >= 0 && b + db < h) tryIt(c, cx, cz, idx[(b + db) * w + a + da]);
      }
    }
    this.field = { x0, z0, w, h, s, idx };
  }
  /** Point de route le plus proche d'un endroit du monde, avec l'écart latéral (droite positive). */
  private nearest(x: number, z: number): Near | undefined {
    const f = this.field, S = this.samples, a = Math.floor((x - f.x0) / f.s), b = Math.floor((z - f.z0) / f.s);
    if (a < 0 || b < 0 || a >= f.w || b >= f.h) return undefined;
    const d2 = (i: number) => (S[i].x - x) ** 2 + (S[i].z - z) ** 2;
    let best = -1, bd = 1e18, last = -1;
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
      if (a + p < 0 || a + p >= f.w || b + q < 0 || b + q >= f.h) continue;
      let i = f.idx[(b + q) * f.w + a + p];
      if (i < 0 || i === last) continue;
      last = i;
      let d = d2(i);
      for (const dir of [1, -1]) for (let k = i + dir, miss = 0; k >= 0 && k < S.length && miss < 4; k += dir) { const e = d2(k); if (e < d) { d = e; i = k; miss = 0; } else miss++; }
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return undefined;
    // projeté sur le tronçon voisin le plus proche
    let r: Near | undefined, rd = 1e18;
    for (const i of [best - 1, best]) {
      if (i < 0 || i + 1 >= S.length) continue;
      const p = S[i], q = S[i + 1], dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / l2)), l = Math.sqrt(l2);
      const ex = x - p.x - dx * t, ez = z - p.z - dz * t, e = ex * ex + ez * ez;
      if (e < rd) { rd = e; r = { i: t > 0.5 ? i + 1 : i, d: p.d + (q.d - p.d) * t, o: Math.sqrt(e) * (-ex * dz + ez * dx >= 0 ? 1 : -1), dirX: dx / l, dirZ: dz / l }; }
    }
    return r;
  }
  /** Hauteur du sol dessiné par rapport à la route (entre deux profils) : rien ne flotte ni ne s'enterre. */
  private hAt(d: number, o: number) {
    const { off, eo, h } = this.relief, n = off.length, S = this.samples;
    d = this.wrap(d);
    const i = Math.max(0, Math.min(S.length - 2, Math.floor(d / STEP))), u = Math.max(0, Math.min(1, (d - S[i].d) / ((S[i + 1].d - S[i].d) || 1)));
    const at = (k: number) => {
      const r = k * n; let j = 1;
      while (j < n - 1 && eo[r + j] <= eo[r + j - 1]) j++; // au-delà du terrain de ce tronçon : la hauteur de son bord, pas celle de la jupe qui descend dessous
      while (j < n - 1 && eo[r + j] < o && eo[r + j + 1] > eo[r + j]) j++;
      const a = eo[r + j - 1], b = eo[r + j], t = b > a ? Math.max(0, Math.min(1, (o - a) / (b - a))) : 1;
      return h[r + j - 1] * (1 - t) + h[r + j] * t;
    };
    return at(i) * (1 - u) + at(i + 1) * u;
  }
  private groundY(x: number, z: number, n = this.nearest(x, z)) {
    if (!n) return 0;
    const p = this.at(n.d), end = n.d <= 0.01 ? -1 : n.d >= this.length - 0.01 ? 1 : 0;
    if (end && !this.loop) { // au-delà du départ ou de l'arrivée : raccord progressif entre les deux côtés
      const ex = x - p.x, ez = z - p.z, r = Math.abs(n.o);
      if ((ex * n.dirX + ez * n.dirZ) * end > 0 && r > 0.5) { const t = Math.max(0, Math.min(1, ((-ex * n.dirZ + ez * n.dirX) / r + 1) / 2)); return p.y + this.hAt(n.d, -r) * (1 - t) + this.hAt(n.d, r) * t; }
    }
    return p.y + this.hAt(n.d, n.o);
  }

  /** Ponts de la route du parcours : tablier, garde-corps, culées et pile centrale. */
  private bridges(spans?: Spans) {
    const S = this.samples, B = new Buf(), W = ROAD_W / 2 + 0.95, k0 = kxAt(this.origin.lat);
    // ponts au-dessus du parcours : dalle, rives, garde-corps et appuis de part et d'autre de la route
    for (const v of spans?.overs ?? []) {
      const s0 = S[Math.min(S.length - 1, Math.round(v.d / STEP))], base = s0.y + v.up - v.p[0][2], L = v.p.map(([la, lo, z]): V3 => [(lo - this.origin.lon) * k0, base + z, -(la - this.origin.lat) * KZ]);
      for (let i = 0; i + 1 < L.length; i++) {
        const [a, b] = [L[i], L[i + 1]], len = Math.hypot(b[0] - a[0], b[2] - a[2]); if (len < 0.3) continue;
        const ux = (b[0] - a[0]) / len, uz = (b[2] - a[2]) / len, P = (q: V3, o: number, up: number): V3 => [q[0] - uz * o, q[1] + up, q[2] + ux * o], h = v.half + 0.5;
        B.color('#a9a59b', 0.7).quad(P(a, -h, -1), P(a, h, -1), P(b, h, -1), P(b, -h, -1), [0, -1, 0]); B.color(v.rail ? '#8d857b' : '#62666b').quad(P(a, -h, 0), P(a, h, 0), P(b, h, 0), P(b, -h, 0), [0, 1, 0]);
        for (const sg of [-1, 1]) { const N: V3 = [-uz * sg, 0, ux * sg]; B.color('#c9c5bb').quad(P(a, h * sg, -1), P(b, h * sg, -1), P(b, h * sg, 0.25), P(a, h * sg, 0.25), N); B.quad(P(a, h * sg - 0.2 * sg, 0), P(b, h * sg - 0.2 * sg, 0), P(b, h * sg - 0.2 * sg, 0.25), P(a, h * sg - 0.2 * sg, 0.25), [-N[0], 0, -N[2]]); const m = P([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], (h - 0.1) * sg, 0.25); B.color('#7f8b90'); for (const y of [0.4, 0.85]) B.box(m[0], m[1] + y, m[2], len / 2, 0.06, 0.03, ux, uz); for (let t = 0; t < len; t += 2) { const f = t / len, q = P([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], (h - 0.1) * sg, 0.2); B.box(q[0], q[1], q[2], 0.03, 0.9, 0.03, ux, uz); } }
      }
      if (v.ramp) { // piles tous les 30 m environ, jamais sur la route, puis rampes qui rejoignent le sol
        const long = L.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - L[i][0], q[2] - L[i][2]), 0), gap = long / Math.max(1, Math.round(long / 30)); let next = gap, run = 0;
        for (let i = 0; i + 1 < L.length; i++) {
          const [a, b] = [L[i], L[i + 1]], len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ux = (b[0] - a[0]) / len, uz = (b[2] - a[2]) / len;
          for (; next < run + len && next < long - 5; next += gap) { const x = a[0] + ux * (next - run), z = a[2] + uz * (next - run), n = this.nearest(x, z); if (n && Math.abs(n.o) < ROAD_W / 2 + 2.5) continue; B.color('#b4b0a6').box(x, a[1] - v.up - 7, z, 0.6, v.up + 6.1, Math.max(0.8, v.half - 0.6), ux, uz); }
          run += len;
        }
        for (const [q, r] of [[L[0], L[1]], [L[L.length - 1], L[L.length - 2]]]) {
          const l = Math.hypot(q[0] - r[0], q[2] - r[2]) || 1, ux = (q[0] - r[0]) / l, uz = (q[2] - r[2]) / l, h = v.half + 0.5, at = (t: number, o: number, y: number): V3 => [q[0] + ux * t - uz * o, y, q[2] + uz * t + ux * o];
          const free = [0, 12, 24, 36, 48].every((t) => { const n = this.nearest(q[0] + ux * t, q[2] + uz * t); return !n || Math.abs(n.o) > h + 9; }); if (!free) continue;
          const end = this.groundY(q[0] + ux * 48, q[2] + uz * 48) + 0.1; if (!(q[1] - end > 1.2)) continue;
          for (let t = 0; t < 48; t += 8) {
            const y0 = q[1] + (end - q[1]) * (t / 48), y1 = q[1] + (end - q[1]) * ((t + 8) / 48), s = (y: number) => h + Math.max(0, y - end) * 1.3; // talus herbeux de chaque côté
            B.color(v.rail ? '#8d857b' : '#62666b').quad(at(t, -h, y0), at(t, h, y0), at(t + 8, h, y1), at(t + 8, -h, y1), [0, 1, 0]);
            for (const g of [-1, 1]) B.color('#7d8a55').quad(at(t, g * h, y0), at(t + 8, g * h, y1), at(t + 8, g * s(y1), end - 0.6), at(t, g * s(y0), end - 0.6), [-uz * g * 0.6, 0.8, ux * g * 0.6]);
          }
        }
      }
      for (const [q, r] of [[L[0], L[1]], [L[L.length - 1], L[L.length - 2]]]) { const l = Math.hypot(r[0] - q[0], r[2] - q[2]) || 1, n = this.nearest(q[0], q[2]); if (n && Math.abs(n.o) < ROAD_W / 2 + 1.2) continue; B.color('#b4b0a6').box(q[0], q[1] - v.up - 6, q[2], 0.5, v.up + 5.2, v.half + 0.5, (r[0] - q[0]) / l, (r[2] - q[2]) / l); }
    }
    for (let i = 1; i < S.length - 1; i++) {
      if (this.deck[i] !== 1) continue;
      let j = i; while (j < S.length - 1 && this.deck[j] === 1) j++;
      const a = Math.max(0, i - 1), P = (k: number, o: number, up: number): V3 => { const s = S[k]; return [s.x - s.dirZ * o, s.y + up, s.z + s.dirX * o]; };
      for (let k = a; k < j; k++) {
        const s = S[k], n = S[k + 1], len = Math.hypot(n.x - s.x, n.z - s.z) || 1, ux = (n.x - s.x) / len, uz = (n.z - s.z) / len;
        B.color('#b9b5ab', 0.72).quad(P(k, -W, -0.85), P(k, W, -0.85), P(k + 1, W, -0.85), P(k + 1, -W, -0.85), [0, -1, 0]);
        for (const sg of [-1, 1]) {
          const N: V3 = [-uz * sg, 0, ux * sg], at = (t: number, o: number, up: number): V3 => { const p = P(k, o * sg, up), q = P(k + 1, o * sg, up); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; };
          B.color('#c9c5bb').quad(at(0, W, -0.85), at(1, W, -0.85), at(1, W, 0.2), at(0, W, 0.2), N);
          B.color('#bdb9af').quad(at(0, ROAD_W / 2 - 0.02, 0.17), at(1, ROAD_W / 2 - 0.02, 0.17), at(1, W, 0.2), at(0, W, 0.2), [0, 1, 0]); B.quad(at(0, ROAD_W / 2 - 0.02, 0), at(1, ROAD_W / 2 - 0.02, 0), at(1, ROAD_W / 2 - 0.02, 0.17), at(0, ROAD_W / 2 - 0.02, 0.17), [-N[0], 0, -N[2]]);
          const c = at(0.5, W - 0.12, 0); B.color('#7f8b90'); for (const h of [0.45, 0.72, 0.99, 1.24]) B.box(c[0], c[1] + h, c[2], len / 2, h > 1.2 ? 0.07 : 0.035, h > 1.2 ? 0.04 : 0.02, ux, uz);
          for (let t = 0; t < len; t += 1.6) { const p = at(t / len, W - 0.12, 0.15); B.box(p[0], p[1], p[2], 0.035, 1.1, 0.035, ux, uz); }
        }
      }
      // culées aux deux bouts, pile au milieu si le pont est long
      for (const [k, d] of [[a, 1], [j, -1]]) { const s = S[k]; B.color('#aaa69c').quad(P(k, -W, -0.85), P(k, W, -0.85), P(k, W, -9), P(k, -W, -9), [s.dirX * d, 0, s.dirZ * d]); }
      if ((j - a) * STEP > 26) { const s = S[Math.round((a + j) / 2)]; B.color('#b4b0a6').box(s.x, s.y - 10, s.z, 0.35, 9.2, W - 0.6, s.dirX, s.dirZ); }
      i = j;
    }
    const m = B.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })); if (m) { m.castShadow = true; this.worldGroup.add(m); }
  }
  /** Sur un pont : rien ne pousse ni ne se pose au bord de la route. */
  private onDeck(d: number) { return this.deck[Math.round(this.wrap(d) / STEP)] === 1; }

  /** Recentre le fond de relief. Il reste toujours sous la route et sous le terrain détaillé. */
  private moveBase(p: { x: number; y: number; z: number }) {
    const b = this.base;
    if (!b || Math.hypot(p.x - b.x, p.z - b.z) < MESH * 6) return;
    const cx = Math.round(p.x / MESH) * MESH, cz = Math.round(p.z / MESH) * MESH, n = BASE + 1, half = (BASE / 2) * MESH, here = b.alt(p.x, p.z);
    b.x = cx; b.z = cz;
    if (here !== here) return;
    const bias = here - p.y, h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = cx - half + i * MESH, z = cz - half + j * MESH, q = this.nearest(x, z), a = b.alt(x, z);
      h[j * n + i] = q && Math.abs(q.o) < 420 ? this.groundY(x, z, q) : a === a ? a - bias : p.y - 6;
    }
    const pos = b.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, uv = b.mesh.geometry.getAttribute('uv') as THREE.BufferAttribute, low = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let m = Infinity;
      for (let v = Math.max(0, j - 1); v <= Math.min(n - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(n - 1, i + 1); u++) m = Math.min(m, h[v * n + u]);
      low[j * n + i] = m - 1.5;
    }
    for (const s of this.samples) {
      const i = Math.floor((s.x - cx + half) / MESH), j = Math.floor((s.z - cz + half) / MESH);
      if (i < 0 || j < 0 || i >= BASE || j >= BASE) continue;
      for (const k of [j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1]) low[k] = Math.min(low[k], s.y - 2.5);
    }
    for (let k = 0; k < n * n; k++) {
      const x = cx - half + (k % n) * MESH, z = cz - half + Math.floor(k / n) * MESH;
      pos.setXYZ(k, x, low[k], z); uv.setXY(k, x / 7, z / 7);
    }
    pos.needsUpdate = uv.needsUpdate = true;
    b.mesh.geometry.computeVertexNormals();
  }

  /** Hauteurs du terrain : relief réel si on l'a, collines inventées sinon. */
  private shapeGround(off: number[], alt?: (x: number, z: number) => number, spans?: Spans) {
    const S = this.samples, n = off.length, h = new Float32Array(S.length * n), eo = new Float32Array(S.length * n);
    S.forEach((_, i) => eo.set(off, i * n));
    this.relief = { off, eo, h } as World3D['relief']; this.deck = new Uint8Array(S.length);
    if (!alt) { S.forEach((s, i) => off.forEach((o, j) => { h[i * n + j] = terrainH(s.d, o); })); return h; }
    // la trace et le relief n'ont pas la même altitude : on ne garde que les différences avec la route
    const raw = S.map((s) => alt(s.x, s.z));
    // passage sous une voie ferrée ou une autoroute : le modèle de terrain donne le haut du remblai, que la trace n'a pas ; sans cela le quartier autour tombe dans un trou
    const bump = (f: (i: number) => number) => {
      const slide = (g: (i: number) => number, pick: (...v: number[]) => number) => S.map((s, i) => { let v = g(i); for (const t of [-1, 1]) for (let q = i + t; q >= 0 && q < S.length && Math.abs(S[q].d - s.d) <= 38; q += t) v = pick(v, g(q)); return v; });
      const low = slide(f, Math.min), open = slide((i) => low[i], Math.max);
      return S.map((_, i) => f(i) - open[i]);
    };
    const over = bump((i) => raw[i]), climb = bump((i) => S[i].y);
    raw.forEach((v, i) => { const e = over[i] - climb[i]; if (e > 2.5) raw[i] = v - e; });
    // la route est sur un pont : le terrain garde dessous la tranchée des voies qu'elle enjambe
    const k0 = kxAt(this.origin.lat), flat = (w: Way3) => w.p.map(([la, lo, z]): V3 => [(lo - this.origin.lon) * k0, z, -(la - this.origin.lat) * KZ]);
    const cuts = (spans?.decks ?? []).flatMap(({ line, under }) => {
      const L = flat(line), m = L[L.length >> 1], c = this.nearest(m[0], m[2]); if (!c || Math.abs(c.o) > 25) return [];
      S.forEach((s, i) => { if (Math.abs(s.x - m[0]) < 400 && Math.abs(s.z - m[2]) < 400 && away(L, s.x, s.z).d < 7) this.deck[i] = 1; });
      return under.map((w) => ({ L: flat(w).map(([x, z, y]): V3 => [x, S[c.i].y + z - m[1], y]), half: w.half, x: m[0], z: m[2] }));
    });
    if (cuts.length) { const dig = bump((i) => -raw[i]); raw.forEach((v, i) => { for (let q = -5; q <= 5; q++) if (this.deck[i + q] === 1) { raw[i] = v + dig[i]; break; } }); }
    /** fond de tranchée au point donné, par rapport au terrain v (hauteurs absolues) */
    const carve = (x: number, z: number, v: number) => {
      for (const c of cuts) { if (Math.hypot(c.x - x, c.z - z) > 320) continue; const a = away(c.L, x, z), t = Math.max(0, Math.min(1, (c.half + 11 - a.d) / 9)); if (t > 0) v = Math.min(v, v + (a.y - v) * t * t * (3 - 2 * t)); }
      return v;
    };
    const road = raw.map((_, i) => { let t = 0, k = 0; for (let q = -5; q <= 5; q++) { const v = raw[i + q]; if (v === v && v !== undefined) { t += v; k++; } } return k ? t / k : NaN; });
    // dans un virage serré en pente, le sol dessiné par tronçons dépasserait un peu de la chaussée : on le creuse dessous
    const bend = S.map((_, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)]; return Math.min(0.3, (1 - a.dirX * b.dirX - a.dirZ * b.dirZ) * 0.35); });
    const shape = (i: number, o: number, x: number, z: number) => {
      const ao = Math.abs(o);
      if (ao < ROAD_W / 2 + 0.95) return this.deck[i] ? Math.min(-0.95, carve(x, z, S[i].y) - S[i].y) : -0.06 - bend[i];
      const e = alt(x, z) - road[i];
      if (e !== e) return terrainH(S[i].d, o);
      const b = Math.min(1, (ao - 4) / 40), lim = (ao - 3) * 0.75; // talus : jamais plus raides que nature au bord de la route
      const v = -0.12 + Math.max(-lim, Math.min(lim, e * b * b * (3 - 2 * b))) + Math.sin(S[i].d * 0.21 + o) * 0.05;
      return cuts.length ? carve(x, z, S[i].y + v) - S[i].y : v;
    };
    // chaque tronçon s'arrête à mi-chemin du tronçon voisin (lacet, virage, retour) : le terrain ne recouvre jamais une autre route
    const mine = (i: number, o: number) => { const s = S[i], q = this.nearest(s.x - s.dirZ * o, s.z + s.dirX * o); return !q || Math.abs(q.o) > Math.abs(o) - 1.5; };
    const mid = off.findIndex((o) => o > 0);
    S.forEach((s, i) => {
      for (const side of [1, -1]) {
        let limit = Infinity, prev = ROAD_W / 2 + 0.9;
        for (let j = side > 0 ? mid : mid - 1; j >= 0 && j < n; j += side) {
          const ao = Math.abs(off[j]);
          if (limit === Infinity && ao > 5 && !mine(i, off[j])) {
            let a = prev, b = ao;
            for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (mine(i, side * m)) a = m; else b = m; }
            limit = a + Math.min(2.5, a * 0.15);
          }
          prev = ao;
          eo[i * n + j] = side * Math.min(ao, limit);
        }
        // au bord commun, les deux tronçons visent la même hauteur moyenne : ils se rejoignent en talus
        let edge = NaN;
        if (limit < Infinity) {
          const at = (o: number) => [s.x - s.dirZ * o, s.z + s.dirX * o] as const, [x, z] = at(side * limit), q = this.nearest(...at(side * (limit + 2)));
          const own = shape(i, side * limit, x, z);
          edge = q ? (own + S[q.i].y - s.y + shape(q.i, q.o, x, z)) / 2 : own;
        }
        let past = 0;
        for (let j = side > 0 ? mid : mid - 1; j >= 0 && j < n; j += side) {
          const o = eo[i * n + j], ao = Math.abs(o);
          let v = shape(i, o, s.x - s.dirZ * o, s.z + s.dirX * o);
          if (edge === edge && ao > 5) { const t = Math.min(1, (ao - 4.5) / Math.max(1, limit - 4.5)); v += (edge - shape(i, side * limit, s.x - s.dirZ * side * limit, s.z + s.dirX * side * limit)) * t * t * (3 - 2 * t); }
          if (Math.abs(off[j]) > limit && past++) v -= 5; // jupe : aucun jour entre les deux terrains
          h[i * n + j] = v;
        }
      }
    });
    return h;
  }

  /** le monde vient d'être construit : image retenue tant que la carte graphique se prépare */
  private warming = false;
  private warmed?: THREE.Group;
  private dummy?: THREE.WebGLRenderTarget;
  /** des rues viennent d'arriver : on n'en juge pas la fluidité avant cet instant */
  private settled = 0;
  /**
   * Fait préparer les matières par la carte graphique sans rester bloqué dessus : sinon la première image qui s'en
   * sert reste figée, parfois plusieurs secondes sous Windows. Au bout de 6 s, on continue quand même.
   */
  private compile(what: THREE.Object3D) {
    const r = this.renderer, was = r.getRenderTarget();
    // au palier 4 l'image passe par un tampon, et les matières s'y préparent autrement
    if (this.tier === 3) r.setRenderTarget((this.dummy ??= new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })));
    let wait: THREE.Material[] = [];
    try { wait = [...r.compile(what, this.camera, this.scene)]; } catch { /* préparées à la première image, comme avant */ }
    r.setRenderTarget(was);
    // compileAsync de three plante si une matière est jetée pendant l'attente (parcours changé) : on interroge nous-mêmes
    const end = performance.now() + 6000, props = r.properties as { get(m: unknown): { currentProgram?: { isReady(): boolean } } };
    return new Promise<void>((ok) => {
      const look = () => {
        wait = wait.filter((m) => { const g = props.get(m).currentProgram; return !!g && !g.isReady(); });
        if (!wait.length || performance.now() > end) ok(); else setTimeout(look, 10);
      };
      setTimeout(look, 10);
    });
  }

  /** Vraies rues d'une partie du parcours : elles remplacent le décor inventé. */
  addReal(data: RealData) {
    this.settled = performance.now() + 3000;
    const town = (this.town ??= this.newTown());
    if (data.tint) { town.paint(data); return; }
    town.add(data);
    if (data.m?.length || KNOWN.some((k) => Math.abs(this.nearest((k.lon - this.origin.lon) * kxAt(this.origin.lat), -(k.lat - this.origin.lat) * KZ)?.o ?? 999) < 900)) {
      if (!this.marks) { this.marks = new Landmarks({ lat: this.origin.lat, lon: this.origin.lon, y: (x, z) => this.groundY(x, z), route: (x, z) => Math.abs(this.nearest(x, z)?.o ?? 999), line: () => this.samples }, this.soft || this.quality === 'light'); this.marks.setNight(this.ambience.time); this.scene.add(this.marks.group); }
      this.marks.add(data);
    }
    const S = this.samples, { off, eo, h, pos, col } = this.relief, n = off.length, c = new THREE.Color();
    const tone: Record<number, string> = {
      [AREA.built]: '#dfe6cf', [AREA.industry]: '#cfcabd', [AREA.forest]: '#8f8f62', [AREA.meadow]: '#ecf5cf', [AREA.vineyard]: '#d9c9a0', [AREA.orchard]: '#e4efc8',
      [AREA.water]: '#8d9a8a', [AREA.grass]: '#ffffff', [AREA.paved]: '#c4c1b8', [AREA.cemetery]: '#d9d5ca', [AREA.scrub]: '#cdd1a2', [AREA.square]: '#d8cfbe', [AREA.city]: '#cfc6b6',
    };
    const from = Math.max(0, Math.floor((data.from ?? 0) / STEP)), to = Math.min(S.length - 1, data.to === undefined ? S.length - 1 : Math.ceil(data.to / STEP));
    for (let i = from; i <= to; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j, ao = Math.abs(eo[k]);
      if (ao < ROAD_W / 2 + 1) { if (town.urban[i]) col.setXYZ(k, 0.72, 0.71, 0.68); continue; }
      const x = pos.getX(k), z = pos.getZ(k), a = town.area(x, z);
      // les champs changent de culture de l'un à l'autre
      if (a === AREA.field) { const r = rand(Math.floor(x / 140) * 7 + Math.floor(z / 140) * 13); c.set(r < 0.35 ? '#ffd985' : r < 0.6 ? '#d3a27a' : '#c3dd8c'); } else c.set(tone[a] ?? '#f1f4e2');
      const f = 0.94 + rand(k) * 0.1; col.setXYZ(k, c.r * f, c.g * f, c.b * f);
      if (a === AREA.water && ao > 6) { const y = pos.getY(k), w = town.waterAt(x, z), down = Math.max(1.3, w === undefined ? 0 : y - w + 1.6); h[k] -= down; pos.setY(k, y - down); }
    }
    col.needsUpdate = pos.needsUpdate = true;
    // décor inventé : retiré là où l'on connaît le vrai
    const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const cull = (mesh: THREE.InstancedMesh, gone: (q: Near) => boolean) => {
      let hit = false;
      for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); if (!m.elements[0] && !m.elements[5] && !m.elements[8]) continue; const q = this.nearest(m.elements[12], m.elements[14]); if (q && gone(q)) { mesh.setMatrixAt(i, zero); hit = true; } }
      if (hit) mesh.instanceMatrix.needsUpdate = true;
    };
    for (const t of this.tiles) cull(t.m, (q) => town.isCovered(q.i));
    this.tiles = this.tiles.filter((t) => { for (let i = 0; i < t.m.count; i++) { t.m.getMatrixAt(i, m); if (m.elements[0] || m.elements[5]) return true; } t.m.removeFromParent(); t.m.dispose(); return false; });
    if (this.posts) cull(this.posts, (q) => town.urban[q.i] === 1 || town.bare(q.i) > 0);
    this.nearKey = NaN;
  }
  private newTown() {
    const S = this.samples, { lat, lon, y0 } = this.origin;
    const t = new Town({
      n: S.length, step: STEP, near: (x, z) => this.nearest(x, z), y: (x, z, n) => this.groundY(x, z, n), at: (d) => this.ride(d), sample: (i) => S[i],
      alt: (i) => S[i].y + y0, twin: this.twin, lat, lon, home: this.home, drape: this.ortho && ((m) => this.ortho!.drape(m, true)), deck: (i) => this.deck[i] === 1, floraMat: (this.flora ??= floraMaterial(this.top < 3)), rich: this.top === 3, shade: () => this.leafy, bare: (x, z) => !!this.ortho?.bare(x, z),
    }, this.soft || this.quality === 'light');
    this.scene.add(t.group);
    const s = t.samples();
    if (this.warming) this.scene.add((this.warmed = s)); else { t.ready = false; void this.compile(s).then(() => { t.ready = true; }); }
    t.setDetail([0.35, 0.65, 1][this.lod]);
    t.setNight(this.ambience.time);
    return t;
  }

  /** Survol d'un monument : la caméra tourne autour, puis revient derrière le cycliste. */
  flyover(l?: { lat: number; lon: number; r: number; up: number; aim: number; a0: number; a1: number; home?: boolean }) {
    this.homeLook = undefined;
    if (!l) { if (this.tour) this.tour.out = Math.max(this.tour.out, 0.001); return; }
    if (!this.samples.length || this.loop) return;
    const kx = 111320 * Math.cos((this.origin.lat * Math.PI) / 180), x = (l.lon - this.origin.lon) * kx, z = -(l.lat - this.origin.lat) * 110540;
    const own = l.home ? this.town?.homeSpot() : undefined;
    if (own) { // vue de la rue : on tourne devant la façade
      const q = this.at(own.d), a = Math.atan2(q.z - own.z, q.x - own.x);
      this.tour = { ...l, x: own.x, z: own.z, y: this.groundY(own.x, own.z), a0: a + THREE.MathUtils.degToRad(l.a0), a1: a + THREE.MathUtils.degToRad(l.a1), near: true, t: 0, out: 0 };
      return;
    }
    if (l.home) { this.homeLook = l; return; } // ma rue n'est pas encore chargée : le survol commencera avec elle
    this.tour = { ...l, x, z, y: this.groundY(x, z), a0: THREE.MathUtils.degToRad(l.a0), a1: THREE.MathUtils.degToRad(l.a1), t: 0, out: 0 };
  }

  /** Découpe un décor répété en carrés de 500 m, masqués quand ils sont loin ou hors champ. */
  private split(src: THREE.InstancedMesh, far: number) {
    const CELL = 500, cells = new Map<string, number[]>(), m4 = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < src.count; i++) {
      src.getMatrixAt(i, m4);
      if (m4.elements[0] === 0 && m4.elements[5] === 0) continue; // emplacement laissé vide
      const k = `${Math.floor(m4.elements[12] / CELL)},${Math.floor(m4.elements[14] / CELL)}`;
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(i);
    }
    for (const [k, ids] of cells) {
      const m = new THREE.InstancedMesh(src.geometry, src.material, ids.length);
      ids.forEach((id, i) => { src.getMatrixAt(id, m4); m.setMatrixAt(i, m4); if (src.instanceColor) { src.getColorAt(id, c); m.setColorAt(i, c); } });
      m.computeBoundingSphere();
      const [x, z] = k.split(',').map((v) => (Number(v) + 0.5) * CELL);
      m.castShadow = src.castShadow; m.receiveShadow = true;
      this.tiles.push({ m, x, z, far: far + CELL * 0.7 });
      this.worldGroup.add(m);
    }
    this.worldGroup.remove(src);
    src.dispose();
  }

  setKit(k: Kit) {
    this.kit = k;
    if (this.me) { this.scene.remove(this.me.group); this.me.dispose(); }
    this.me = createFigure(k, { frame: k.frame, fine: true });
    this.scene.add(this.me.group);
  }

  /** Replace les détails proches tous les 10 m : positions déterministes, donc rien ne « saute ». */
  private updateNear() {
    if (!this.near) return;
    const seg0 = Math.floor((this.shownD - 30) / 10);
    if (seg0 === this.nearKey) return;
    this.nearKey = seg0;
    this.gatherCrowd();
    const here = this.at(this.shownD);
    for (const t of this.tiles) t.m.visible = Math.hypot(t.x - here.x, t.z - here.z) < t.far * TIERS[this.tier].far + 150;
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
        v.set(p.x - p.dirZ * o, p.y + this.hAt(d, o) - 0.02, p.z + p.dirX * o);
        if (this.onDeck(d) || (this.town && !this.grows(v.x, v.z, d, o)) || (mesh !== stones && n(k, salt + 7) > 0.06 && this.ortho?.bare(v.x, v.z))) { m4.makeScale(0, 0, 0); mesh.setMatrixAt(i, m4); return n(k, salt + 6); }
        q.setFromAxisAngle(up, n(k, salt + 3) * 6.28);
        const s = size * (0.6 + n(k, salt + 4) * 0.9);
        sc.set(s, s * (0.8 + n(k, salt + 5) * 0.5), s);
        m4.compose(v, q, sc);
        mesh.setMatrixAt(i, m4);
        return n(k, salt + 6);
      };
      for (let k = 0; k < NEAR_TUFTS * TIERS[this.tier].grass; k++) {
        const r = put(tuft, nt, k, 1, ROAD_W / 2 + 0.7, 18, 0.85);
        tuft.setColorAt(nt++, drawn.on ? tint.setHSL(0.235 + r * 0.05, 0.72, 0.2 + r * 0.07) : tint.setHSL(0.22 + r * 0.08, 0.34, 0.54 + r * 0.2));
      }
      for (let k = 0; k < 6; k++) put(flowers, nf++, k, 51, ROAD_W / 2 + 1.2, 12, 1);
      for (let k = 0; k < 4; k++) put(stones, ns++, k, 91, ROAD_W / 2 + 0.25, ROAD_W / 2 + 1.4, 1);
    }
    tuft.count = nt;
    for (const m of this.near) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  /** Herbe et cailloux : ni sur un trottoir, ni dans une rue, ni sous une maison. */
  private grows(x: number, z: number, d: number, o: number) {
    const t = this.town!, i = Math.round(this.wrap(d) / STEP);
    if (Math.abs(o) < 45 && t.stony(i)) return false;
    if (Math.abs(this.nearest(x, z)?.o ?? 99) < ROAD_W / 2 + 1.3) return false; // dans un virage serré, le bord d'un côté tombe sur la route de l'autre
    return Math.abs(o) > t.walk(Math.min(this.samples.length - 1, i), o > 0) && !t.blocked(x, z) && t.area(x, z) !== AREA.city;
  }

  // filets d'air sur les bords, à partir d'environ 30 km/h
  private streaks?: THREE.LineSegments;
  private streakD = 0;
  private updateStreaks(rush: number, v: number, dt: number) {
    const on = rush > 0.42 && cm0(this.camMode) && !calmMotion.matches;
    const N = 46, SPAN = 26;
    if (!this.streaks) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
      this.streaks = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, fog: false, depthWrite: false }));
      this.streaks.frustumCulled = false;
      this.scene.add(this.streaks);
    }
    this.streaks.visible = on;
    if (!on) return;
    this.streakD += v * dt * 1.25;
    const p = this.at(this.shownD), a = this.streaks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < N; i++) {
      const side = i % 2 ? 1 : -1, lat = side * (1.9 + rand(i + 31) * 3.2) + 0.9, y = 0.4 + rand(i + 71) * 2.6;
      const f = SPAN - 5 - ((this.streakD + rand(i + 11) * SPAN) % SPAN), len = 0.5 + rush * 1.5;
      a.setXYZ(i * 2, p.x + p.dirX * f - p.dirZ * lat, p.y + y, p.z + p.dirZ * f + p.dirX * lat);
      a.setXYZ(i * 2 + 1, p.x + p.dirX * (f + len) - p.dirZ * lat, p.y + y, p.z + p.dirZ * (f + len) + p.dirX * lat);
    }
    a.needsUpdate = true;
    (this.streaks.material as THREE.LineBasicMaterial).opacity = (rush - 0.42) * 0.55 * (this.ambience.time === 'night' ? 0.4 : 1);
  }

  /** Choix de l'utilisateur : automatique, léger (batterie, vieux appareils) ou beau. */
  setQuality(q: Quality) {
    this.quality = q;
    const max = Math.min(2, devicePixelRatio);
    this.pr = q === 'light' ? Math.min(max, 1) : q === 'high' ? max : Math.min(max, this.top === 3 ? 1.5 : 1.4); // téléphone : un rien moins fin au départ, pour payer la lumière et les ombres
    let tier = q === 'light' ? 0 : this.top;
    if (q === 'auto') { // on repart de ce qui était fluide la dernière fois sur cet appareil
      try {
        const g = JSON.parse(localStorage.getItem('gfxAuto2') ?? 'null') as { t: number; pr: number } | null;
        if (g && TIERS[g.t] && g.pr > 0) { tier = Math.min(this.top, g.t); this.pr = Math.min(max, Math.max(this.floor, g.pr)); }
      } catch { /* réglages de départ */ }
    }
    if (this.soft && q !== 'high') { tier = 0; this.pr = Math.min(max, this.floor); }
    this.renderer.setPixelRatio(this.pr);
    this.slowT = this.fastT = this.holdUp = 0;
    this.setTier(tier);
  }
  private patch?: THREE.Mesh;
  /** Les arbres font de l'ombre : seulement là où cela se voit (de jour, ou sur grand écran) et si l'appareil suit. */
  private leafy = false;
  private shadeTrees() {
    const on = !this.soft && (this.tier === 3 || (this.tier === 2 && this.ambience.time !== 'night'));
    if (on === this.leafy) return;
    this.leafy = on;
    const go = (o: THREE.Object3D) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh && m.material === this.flora) m.castShadow = on; };
    this.worldGroup.traverse(go); this.town?.group.traverse(go);
  }
  /** Nuit : lampadaires proches et phare du vélo éclairent la route, les façades et les feuillages (look.ts). */
  private updateLights(p: { x: number; z: number; dirX: number; dirZ: number }) {
    const on = this.ambience.time === 'night';
    lights.uNight.value = on ? 1 : 0;
    if (!on) return;
    const g = this.me!.group;
    lights.uBeam.value.set(0, 1.0, 0.75).applyQuaternion(g.quaternion).add(g.position);
    lights.uBeamD.value.set(0, -0.09, 1).normalize().applyQuaternion(g.quaternion);
    if (this.town) this.town.lampsNear(p.x + p.dirX * 14, p.z + p.dirZ * 14, lights.uLamp.value); else for (const l of lights.uLamp.value) l.w = 0;
  }
  private setTier(t: number) {
    this.tier = t;
    // sans ombres calculées, une tache sombre garde le vélo posé sur la route
    if (!this.patch) {
      this.patch = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2).scale(0.36, 1, 1.7), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.26, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
      this.scene.add(this.patch);
    }
    this.patch.visible = t === 0;
    const q = TIERS[t];
    this.sun.castShadow = q.shadow > 0;
    if (q.shadow && this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    }
    this.nearKey = NaN;
    this.town?.setDetail([0.35, 0.65, 1][this.lod]);
    if (t < 3) { this.post?.dispose(); this.post = undefined; }
  }
  private get floor() { return this.soft ? Math.min(0.5, 640 / (this.canvas.clientWidth || 1280)) : Math.min(this.minPr, 0.5); }
  get graphics() { return `${this.soft ? 'sans carte graphique · ' : ''}${Math.round(this.fps)} images/s · définition ×${this.pr.toFixed(2)} · détail ${this.tier + 1}/${TIERS.length} · ${this.drawCalls} objets`; }

  /**
   * Garde l'image fluide : si l'appareil peine, on baisse la définition puis le détail ; s'il est à l'aise
   * pendant longtemps, on remonte. Une remontée qui échoue n'est pas retentée avant 2 min (pas de va-et-vient).
   */
  private adapt() {
    const dt = this.rawDt, p = this.perf;
    if (dt > 3) { this.perf = { t: 0, dts: [], skip: 1 }; return; } // retour d'arrière-plan : mesure faussée
    p.t += dt; p.dts.push(dt);
    if (p.t < 1 || (p.dts.length < 4 && p.t < 3)) return;
    // sans les deux images les plus lentes : un accroc isolé (chargement, notification) ne fait pas baisser la qualité
    const kept = p.dts.sort((a, b) => a - b).slice(0, Math.max(2, p.dts.length - 2));
    const fps = kept.length / kept.reduce((a, b) => a + b, 0), now = performance.now();
    this.fps = p.dts.length / p.t;
    this.perf = { t: 0, dts: [], skip: 0 };
    if (p.skip || this.quality !== 'auto' || this.soft) return; // première seconde : le décor se met en place
    // le décor arrive : ses à-coups ne disent rien de l'appareil. On ne baisse que si même une image ordinaire est lente.
    if (now < this.settled || this.town?.busy) {
      this.fastT = 0;
      if (1 / p.dts[p.dts.length >> 1] > 24) { this.slowT = 0; return; }
      if (++this.slowT < 3) return;
    }
    const max = Math.min(2, devicePixelRatio), low = Math.min(max, Math.max(this.floor, 1));
    if (fps < 50) { this.slowT++; this.fastT = 0; } else if (fps > 56) { this.fastT++; this.slowT = 0; } else this.slowT = this.fastT = 0;
    if (this.slowT >= 2 || fps < 30) {
      this.slowT = 0;
      if (now - this.lastUp < 15000) this.holdUp = now + 120000;
      if (fps < 18 && (this.tier > 0 || this.pr > low)) { this.setPr(low); this.setTier(0); } // très lent : tout de suite au plus léger
      else if (this.pr > low) this.setPr(Math.max(low, this.pr - (fps < 35 ? 0.5 : 0.25)));
      else if (this.tier > 0) this.setTier(this.tier - 1);
      else if (this.pr > this.floor) this.setPr(Math.max(this.floor, this.pr - 0.25));
      else return;
    } else if (this.fastT >= 12 && now > this.holdUp) {
      this.fastT = 0;
      if (this.pr < low) this.setPr(Math.min(low, this.pr + 0.25));
      else if (this.tier < this.top) this.setTier(this.tier + 1);
      else if (this.pr < max) this.setPr(Math.min(max, this.pr + 0.25));
      else return;
      this.lastUp = now;
    } else return;
    localStorage.setItem('gfxAuto2', JSON.stringify({ t: this.tier, pr: this.pr }));
  }
  private setPr(v: number) { this.pr = v; this.renderer.setPixelRatio(v); }

  private wrap(d: number) { return this.loop && this.length ? ((d % this.length) + this.length) % this.length : d; }

  /** Pente à un point de la route (moyenne des deux côtés) : interpolée, elle ne change plus par à-coups tous les 8 m. */
  private slopeAt(i: number) {
    const s = this.samples, a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
    return (b.y - a.y) / ((b.d - a.d) || STEP);
  }

  private at(d: number) {
    const s = this.samples;
    d = this.wrap(d);
    const i = Math.max(0, Math.min(s.length - 2, Math.floor(d / STEP)));
    const a = s[i], b = s[i + 1], t = Math.max(0, Math.min(1, (d - a.d) / ((b.d - a.d) || 1)));
    const dirX = a.dirX + (b.dirX - a.dirX) * t, dirZ = a.dirZ + (b.dirZ - a.dirZ) * t;
    const n = Math.hypot(dirX, dirZ) || 1;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, dirX: dirX / n, dirZ: dirZ / n, slope: this.slopeAt(i) * (1 - t) + this.slopeAt(i + 1) * t };
  }

  /** Comme at(), mais sur la ligne lisse : entre deux points de la route dessinée, la direction ne casse pas. */
  private ride(d: number) { return { ...this.at(d), ...this.path.at(this.wrap(d)) }; }

  /** Sans carte graphique : matières simples, deux à trois fois moins de calcul par point. */
  private simplify() {
    const made = new Map<THREE.Material, THREE.Material>();
    const swap = (m: THREE.Material) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      let l = made.get(m);
      if (!l) made.set(m, (l = new THREE.MeshLambertMaterial({ color: m.color, map: m.map, vertexColors: m.vertexColors, side: m.side, alphaTest: m.alphaTest, transparent: m.transparent, opacity: m.opacity, flatShading: m.flatShading })));
      // vu d'un côté ou de l'autre, un sol ou une feuille garde la même lumière
      if (m.side === THREE.DoubleSide) l.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', `${THREE.ShaderChunk.normal_fragment_begin}\nif (dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) < 0.0) normal = -normal;`); };
      return l;
    };
    const go = (o: THREE.Object3D) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material); };
    this.worldGroup.traverse(go);
    this.near?.forEach(go);
  }
  private addLife() { const l = new Life(); this.scene.add(l.group); return l; }
  private lifeView(): LifeView {
    return {
      d: this.shownD, at: (d) => this.ride(d), ground: (d, o) => this.hAt(d, o), real: !!this.town, loop: this.loop, length: this.length, race: this.race || this.friends,
      grim: this.ambience.time === 'night' || this.ambience.weather === 'rain' || this.ambience.weather === 'snow' || this.ambience.weather === 'fog',
    };
  }

  private place(r: Figure, d: number, lateral: number) {
    const p = this.ride(d);
    r.group.position.set(p.x - p.dirZ * lateral, p.y + 0.02, p.z + p.dirX * lateral);
    r.group.rotation.set(0, Math.atan2(p.dirX, p.dirZ), 0);
    r.group.rotateX(-Math.atan(p.slope));
    return p;
  }

  onNote?: (text: string) => void;
  /** dessin impossible plusieurs fois de suite */
  onFail?: (e: Error) => void;
  private fails = 0;
  private run = 0;
  start() {
    if (this.running) return;
    this.running = true;
    const run = ++this.run; // arrêt puis reprise dans la même image : une seule boucle survit
    this.perf = { t: 0, dts: [], skip: 1 };
    let prev = 0, skipped = 0, every = 1, gaps: number[] = [];
    const loop = (now: number) => {
      if (!this.running || run !== this.run) return;
      requestAnimationFrame(loop);
      // écran rapide (120 Hz et plus) : une image sur deux ou plus, toujours au même rythme pour ne pas saccader
      if (prev) gaps.push(now - prev);
      prev = now;
      if (gaps.length >= 40) { const g = gaps.sort((a, b) => a - b)[8]; every = Math.max(1, Math.floor(1000 / g / 60 + 0.1)); gaps = []; }
      if (++skipped < every) return;
      skipped = 0;
      const t0 = performance.now();
      this.rawDt = (now - this.last) / 1000;
      try {
        this.frame(Math.min(0.25, (now - this.last) / 1000)); // au-delà, on « saute » plutôt que de ralentir le temps
        this.fails = 0;
      } catch (e) { if (++this.fails === 10) this.onFail?.(e as Error); }
      this.cpuMs += (performance.now() - t0 - this.cpuMs) * 0.2;
      this.last = now;
    };
    requestAnimationFrame(loop);
  }
  stop() { this.running = false; }

  private markers: Marker[] = [];
  private markerGroup = new THREE.Group();
  private crowd?: { body: THREE.InstancedMesh; head: THREE.InstancedMesh; legs: THREE.InstancedMesh; spots: { d: number; m: THREE.Matrix4; c: THREE.Color; phase: number }[]; near: { d: number; m: THREE.Matrix4; c: THREE.Color; phase: number }[] };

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
        ctx.fillStyle = '#fff'; ctx.font = "700 72px 'Barlow Condensed', sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
    const part = (g: THREE.BufferGeometry, hex = '#ffffff') => { const n = g.getAttribute('position').count, c = new THREE.Color(hex); g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3)); return g; };
    const cap = (r: number, l: number, x: number, y: number, rz = 0, z = 0, rx = 0, hex?: string) => { const g = new THREE.CapsuleGeometry(r, l, 3, 9); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return part(g, hex); };
    // buste en forme, épaules, une main levée et l'autre qui applaudit ; pantalon et chaussures ; visage, cou, cheveux et mains
    const chest = part(new THREE.CylinderGeometry(0.2, 0.155, 0.5, 12, 2).scale(1, 1, 0.62).translate(0, 1.17, 0)), yoke = part(new THREE.SphereGeometry(0.2, 12, 6, 0, 6.3, 0, 1.57).scale(1, 0.4, 0.62).translate(0, 1.42, 0));
    const shirtG = mergeGeometries([chest, yoke, cap(0.052, 0.2, -0.25, 1.52, 0.55), cap(0.052, 0.2, 0.235, 1.28, 0.28)])!;
    const legsG = mergeGeometries([part(new THREE.CylinderGeometry(0.158, 0.165, 0.2, 12).scale(1, 1, 0.66).translate(0, 0.88, 0)), cap(0.078, 0.6, -0.085, 0.46, 0.02), cap(0.078, 0.6, 0.085, 0.46, -0.03, 0.03),
      part(new THREE.BoxGeometry(0.1, 0.08, 0.26).translate(-0.09, 0.05, 0.05), '#d8d8d4'), part(new THREE.BoxGeometry(0.1, 0.08, 0.26).translate(0.1, 0.05, 0.08), '#d8d8d4')].map((g) => (g.index ? g.toNonIndexed() : g)))!;
    const headG = mergeGeometries([part(new THREE.SphereGeometry(0.105, 12, 10).scale(0.88, 1.15, 0.98).translate(0, 1.64, 0.01)), part(new THREE.CylinderGeometry(0.05, 0.055, 0.12, 8).translate(0, 1.5, 0)),
      part(new THREE.SphereGeometry(0.113, 12, 8, 0, 6.3, 0, 1.75).scale(0.92, 1.12, 1).rotateX(-0.35).translate(0, 1.655, -0.012), '#4a3628'), cap(0.04, 0.24, -0.37, 1.76, 0.25), cap(0.04, 0.22, 0.22, 1.12, -0.35, 0.14, -1.1)])!;
    const body = new THREE.InstancedMesh(shirtG, new THREE.MeshLambertMaterial({ vertexColors: true }), spots.length);
    const legs = new THREE.InstancedMesh(legsG, new THREE.MeshLambertMaterial({ color: '#4a5566', vertexColors: true }), spots.length);
    const head = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial({ color: '#e7b996', vertexColors: true }), spots.length);
    const cols = ['#e5484d', '#2b7de9', '#f2c94c', '#3ad07a', '#ffffff', '#ff7a1a', '#7b3fb8', '#1fb5a8'];
    const out: { d: number; m: THREE.Matrix4; c: THREE.Color; phase: number }[] = [];
    const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    spots.forEach((sp, i) => {
      const p = this.at(sp.d);
      const x = p.x - p.dirZ * sp.lat, z = p.z + p.dirX * sp.lat, y = p.y + 0.05;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(p.dirX, p.dirZ) + (sp.lat > 0 ? -Math.PI / 2 : Math.PI / 2)); // face à la route
      const sc = 0.92 + rnd() * 0.16;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, one.clone().multiplyScalar(sc));
      const c = new THREE.Color(cols[Math.floor(rnd() * cols.length)]);
      body.setColorAt(i, c); // réserve la place des couleurs
      out.push({ d: sp.d, m, c, phase: rnd() * 6 });
    });
    body.castShadow = legs.castShadow = true;
    body.frustumCulled = head.frustumCulled = legs.frustumCulled = false;
    this.scene.add(body, legs, head);
    this.crowd = { body, head, legs, spots: out, near: [] };
    this.gatherCrowd();
  }

  /** Ne garde à dessiner que les spectateurs des 400 m alentour. */
  private gatherCrowd() {
    const cr = this.crowd;
    if (!cr) return;
    const here = this.wrap(this.shownD), reach = 400 * TIERS[this.tier].far;
    cr.near = cr.spots.filter((sp) => sp.d > here - 40 && sp.d < here + reach);
    cr.near.forEach((sp, i) => { cr.body.setMatrixAt(i, sp.m); cr.legs.setMatrixAt(i, sp.m); cr.head.setMatrixAt(i, sp.m); cr.body.setColorAt(i, sp.c); });
    for (const m of [cr.body, cr.legs, cr.head]) { m.count = cr.near.length; m.instanceMatrix.needsUpdate = true; }
    if (cr.body.instanceColor) cr.body.instanceColor.needsUpdate = true;
  }

  /** Les spectateurs proches sautillent et applaudissent quand tu passes. */
  private animateCrowd(t: number) {
    const cr = this.crowd;
    if (!cr) return;
    const tmp = new THREE.Matrix4();
    let dirty = false;
    cr.near.forEach((sp, i) => {
      const gap = Math.abs(sp.d - this.shownD);
      if (gap > 60) return;
      const hop = Math.max(0, Math.sin(t * 9 + sp.phase)) * 0.18 * (1 - gap / 60);
      tmp.copy(sp.m); tmp.elements[13] += hop; cr.body.setMatrixAt(i, tmp); cr.head.setMatrixAt(i, tmp); cr.legs.setMatrixAt(i, tmp);
      dirty = true;
    });
    if (dirty) { cr.body.instanceMatrix.needsUpdate = true; cr.head.instanceMatrix.needsUpdate = true; cr.legs.instanceMatrix.needsUpdate = true; }
  }

  /** Heure du jour et météo : ciel, lumières, brouillard, nuages, pluie, neige. live : le vrai temps du parcours, à la place des réglages. */
  /** l'heure suit la vraie : personne ne l'a choisie à la main */
  autoSky = false;
  private asked?: [TimeOfDay, Weather, LiveSky | undefined];
  /** Passe du rendu habituel au style dessiné, ou l'inverse : les matières déjà prêtes sont refaites. */
  private restyle(on: boolean) {
    if (on === drawn.on) return;
    drawn.on = on;
    this.renderer.toneMapping = on ? THREE.CineonToneMapping : THREE.CustomToneMapping; // courbes de drawn.ts et de look.ts
    this.sun.shadow.radius = on ? 1.3 : 3; // ombres découpées
    if (on) this.sky.uniforms.tDrawn.value ??= paintedClouds();
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true; });
    if (this.asked) this.setAmbience(...this.asked);
  }
  setAmbience(time: TimeOfDay, weather: Weather, live?: LiveSky) {
    this.asked = [time, weather, live];
    // essai du style dessiné : le ciel du moment (gris ou nuit d'hiver) le cacherait, on roule donc par beau temps ; une heure choisie à la main reste respectée
    if (drawn.on && this.autoSky) { time = 'day'; weather = 'clear'; live = undefined; }
    const K = lookOf(time, weather, live), before = this.ambience, P = drawn.on ? PALETTE[K.time] : undefined;
    this.sky.uniforms.drawnSky.value = P && K.kind === 'clear' ? 1 : 0;
    if (P && K.kind === 'clear') {
      K.top.set(P.top); K.mid.set(P.mid); K.horizon.set(P.horizon); K.sunColor.set(P.sunColor); K.hemiColor.set(P.hemi); K.cloudColor.set(P.cloud);
      K.sunI = P.sunI; K.hemi = P.hemiI; K.fog *= 0.55; K.exposure = 1;
    }
    this.ambience = { time: K.time, weather: K.kind };
    this.sky.uniforms.top.value = K.top;
    this.sky.uniforms.mid.value = K.mid;
    this.sky.uniforms.bottom.value = K.horizon;
    this.sky.uniforms.sun.value = K.disc;
    this.sunDir.copy(K.light).multiplyScalar(55);
    (this.scene.background as THREE.Color).copy(K.horizon);
    const fog = this.scene.fog as THREE.FogExp2;
    this.haze.copy(K.horizon);
    this.sky.uniforms.cloudC.value.copy(K.cloudColor).multiplyScalar(K.time === 'night' ? 0.22 : 1); this.sky.uniforms.cloudO.value = K.cloudOpacity;
    look.uTop.value.copy(K.top); look.uLow.value.copy(K.horizon); look.uSun.value.copy(K.light).normalize(); look.uSunC.value.copy(K.sunColor).multiplyScalar(K.sunI / 2.6);
    fog.density = K.fog;
    // les crêtes prennent la lumière du moment et se fondent dans l'horizon ; enneigées, elles blanchissent
    const white = K.cover[3];
    for (const r of this.ridges) r.mat.color.copy(r.base).lerp(SNOWY, white * 0.5).multiplyScalar(K.ridgeDim).lerp(K.horizon, Math.min(0.96, 0.12 + r.k * 0.17 + K.ridgeFade));
    this.hemi.color.copy(K.hemiColor);
    this.hemi.intensity = K.hemi;
    this.sun.color.copy(K.sunColor);
    this.sun.intensity = K.sunI; this.lit = [K.sunI, K.hemi];
    this.renderer.toneMappingExposure = K.exposure;
    if (before.time !== K.time) { this.town?.setNight(K.time); this.marks?.setNight(K.time); }
    if (this.cloudMat) { this.cloudMat.opacity = K.cloudOpacity; this.cloudMat.color.copy(K.cloudColor); }
    // sol : la blancheur suit l'altitude, donc un col peut être blanc au-dessus d'une vallée verte
    const [y0, c0, y1, c1] = K.cover;
    ground.uCover.value.set(y0 - this.origin.y0, c0, y1 - this.origin.y0, c1);
    ground.uWet.value = K.wet;
    ground.uDust.value = Math.min(0.55, K.snow * 0.22);
    ground.uSkyLow.value.copy(K.horizon);
    if (this.near) this.near[1].visible = c0 < 0.25; // pas de fleurs dans la neige
    const air = live?.air, a = air ? THREE.MathUtils.degToRad(air.fromDeg) : 0, w = air ? Math.min(12, air.windKmh / 3.6 * 0.6) : 0.8;
    this.breeze = 0.5 + w / 6;
    if (K.rain + K.snow > 0 && !this.precip) { this.precip = new Precip(this.soft); this.scene.add(this.precip.group); }
    this.precip?.set(K.rain, K.snow, -Math.sin(a) * w, Math.cos(a) * w, K.horizon.clone().lerp(new THREE.Color('#ffffff'), K.time === 'night' ? 0.25 : 0.6));
  }

  private frame(dt: number) {
    if (!this.samples.length || !this.me) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || this.warming) return;
    this.shadeTrees();
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    // la position arrive une fois par seconde : on avance en continu entre deux mises à jour
    this.glide.step(this.d, this.speedMs, dt);
    const vis = this.glide.v;
    const myLane = 1.2;
    wind.value += dt * this.breeze;
    this.updateNear();
    this.adapt();
    (this.life ??= this.addLife()).update(dt, this.lifeView());
    if (outdated(this.me, this.kit)) this.setKit(this.kit);
    const p = this.place(this.me, this.shownD, myLane);
    this.me.update(dt, this.cadence, vis, p.slope * 100);

    // rues : en roulant, on ne prend que quelques millisecondes par image pour en construire de nouvelles
    this.town?.step(p.x, p.z, [380, 560, 760][this.lod], dt, vis < 0.5 ? 7 : 3.5);
    this.marks?.step(p.x, p.z, dt, TIERS[this.tier].far);
    // pendant un survol, les photos fines sont entre la caméra et le monument
    if (this.tour) this.ortho?.step((this.tour.x + this.camera.position.x) / 2, (this.tour.z + this.camera.position.z) / 2); else this.ortho?.step(p.x, p.z);
    this.moveBase(p);

    this.updateLights(p);
    if (this.patch?.visible) { this.patch.position.copy(this.me.group.position); this.patch.position.y += 0.02; this.patch.quaternion.copy(this.me.group.quaternion); }

    // autres cyclistes (positions lissées, chacun dans sa file)
    const seen = new Set<string>();
    for (const o of this.otherStates) {
      let gap = o.d - this.d;
      if (this.loop && this.length) gap = ((gap % this.length) + this.length * 1.5) % this.length - this.length / 2;
      if (Math.abs(gap) > 900) continue;
      seen.add(o.id);
      let r = this.others.get(o.id);
      if (r && outdated(r, o.kit)) { this.scene.remove(r.group); r.dispose(); this.others.delete(o.id); r = undefined; } // passé du vélo au tapis, ou l'inverse
      if (!r) {
        r = Object.assign(createFigure(o.kit ?? kitFor(o.id), { frame: o.kit?.frame ?? frameFor(o.id), name: o.name.split(' · ')[0] }), { glide: new Glide(o.d), shownD: o.d, lat: o.lane ?? laneOf(o.id), shadow: true, absGap: 0, casters: [] as THREE.Object3D[] });
        r.group.traverse((m) => { if (m.castShadow) r!.casters.push(m); });
        this.others.set(o.id, r);
        this.scene.add(r.group);
      }
      const spd = (o.speed ?? 0) / 3.6;
      r.glide.step(o.d, spd, dt);
      r.shownD = r.glide.shown;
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
      // au loin, une version figée : assez loin pour qu'on ne voie pas les jambes arrêtées
      r.far = r.absGap > [30, 50, 75][this.lod] || (i >= [6, 9, 12][this.lod] && r.absGap > 12);
      r.setFar(r.far);
      if (r.label) r.label.visible = i < 8 || r.absGap < 40;
    });
    for (const [id, r] of this.others) if (!seen.has(id)) { this.scene.remove(r.group); r.dispose(); this.others.delete(id); }

    // soleil et ombres qui suivent le cycliste
    const rp = this.me.group.position;
    this.sun.position.set(rp.x + this.sunDir.x, rp.y + this.sunDir.y, rp.z + this.sunDir.z);
    this.animateCrowd(performance.now() / 1000);
    this.sun.target.position.copy(rp);
    // en ville, les maisons font de l'ombre sur la chaussée : la zone d'ombre s'élargit et avance devant le cycliste
    // de nuit, sur téléphone, la lune ne vaut pas le prix de ses ombres lointaines
    const far = this.tier === 3, wide = far || (this.tier === 2 && this.ambience.time !== 'night'), sc = this.sun.shadow.camera;
    const span = far ? 72 : wide ? 40 : this.town && this.town.urban[Math.min(this.samples.length - 1, Math.round(this.wrap(this.shownD) / STEP))] ? 30 : 14;
    if (sc.right !== span) { sc.left = sc.bottom = -span; sc.right = sc.top = span; sc.near = wide ? -160 : span > 14 ? -40 : 1; sc.far = wide ? 260 : 120; this.sun.shadow.normalBias = wide ? 0.04 : 0.02; this.sun.shadow.bias = wide ? -0.00012 : -0.0005; /* part de la profondeur couverte : 5 cm */ sc.updateProjectionMatrix(); }
    const lead = wide ? (this.tour ? 0 : far ? 52 : 25) : span > 14 ? 14 : 0;
    if (wide) { // la zone avance par pas entiers de sa grille, sinon le bord des ombres scintille
      const T = this.sun.target.position.set(rp.x + p.dirX * lead, rp.y, rp.z + p.dirZ * lead);
      if (this.tour) T.set(this.tour.x, rp.y, this.tour.z);
      const D = this.sunDir.clone().normalize(), X = new THREE.Vector3(0, 1, 0).cross(D).normalize(), Y = D.clone().cross(X), px = (span * 2) / TIERS[this.tier].shadow;
      T.addScaledVector(X, Math.round(T.dot(X) / px) * px - T.dot(X)).addScaledVector(Y, Math.round(T.dot(Y) / px) * px - T.dot(Y));
      this.sun.position.copy(T).add(this.sunDir);
    } else if (lead) { this.sun.position.x += p.dirX * lead; this.sun.position.z += p.dirZ * lead; this.sun.target.position.x += p.dirX * lead; this.sun.target.position.z += p.dirZ * lead; }

    // caméra de poursuite, lissée, un peu plus proche quand on accélère
    // la vitesse se lit à l'écran : plus on va vite, plus le champ s'ouvre, plus la caméra s'abaisse
    const rush = Math.min(1, Math.max(0, (vis - 3) / 12)); // 0 à 11 km/h, 1 à 54 km/h
    // en groupe, on recule assez pour voir celui qui roule à côté ou juste derrière : sinon le premier croit être seul
    let rear = 0;
    if (this.friends) for (const r of this.others.values()) { const g = r.shownD - this.shownD; if (g > -10 && g < 3) rear = Math.max(rear, 2.4 - g); }
    this.wide += (rear - this.wide) * Math.min(1, dt * 1.2);
    const back = 4.1 - rush * 1.1 + this.wide, height = 1.85 - rush * 0.5 + this.wide * 0.1;
    const fov = (cm0(this.camMode) ? 52 + rush * 28 : 58);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 1.6); this.camera.updateProjectionMatrix(); }
    const lat = myLane * 0.75;
    // vues : poursuite (défaut), de côté, drone, à hauteur de guidon
    const cm = this.camMode;
    const off = (fwd: number, side: number, up: number) => new THREE.Vector3(p.x + p.dirX * fwd - p.dirZ * side, p.y + up, p.z + p.dirZ * fwd + p.dirX * side);
    const target = cm === 'side' ? off(0.6, myLane + 4.2, 1.25) : cm === 'drone' ? off(-9, myLane * 0.5, 9.5) : cm === 'bars' ? off(0.55, myLane, 1.32)
      : new THREE.Vector3(p.x - p.dirZ * lat - p.dirX * back, p.y + height, p.z + p.dirX * lat - p.dirZ * back);
    const ahead = this.ride(this.shownD + (cm === 'drone' ? 14 : cm === 'bars' ? 25 : 10));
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
    this.keepMates(camAbs, lookAbs, dt);
    this.camera.position.copy(camAbs);
    this.camera.lookAt(lookAbs);
    if (this.homeLook && this.town?.homeSpot()) this.flyover(this.homeLook);
    if (this.tour) {
      const T = this.tour, LAST = 11; T.t += Math.min(dt, 0.1);
      if (T.t > LAST && !T.out) T.out = 0.001;
      if (T.out) T.out += Math.min(dt, 0.1) / 1.6;
      if (T.out >= 1) this.tour = undefined;
      else {
        const u = Math.min(1, T.t / LAST), a = T.a0 + (T.a1 - T.a0) * (calmMotion.matches ? 0.5 : u * u * (3 - 2 * u)), e = T.out * T.out * (3 - 2 * T.out), wide = this.camera.aspect >= 1 ? 1 : T.near ? 1.15 : 1.5;
        const from = new THREE.Vector3(T.x + Math.cos(a) * T.r * wide, T.y + T.up * wide, T.z + Math.sin(a) * T.r * wide);
        from.y = Math.max(from.y, this.groundY(from.x, from.z) + 4);
        camAbs.lerpVectors(from, camAbs, e); lookAbs.lerpVectors(new THREE.Vector3(T.x, T.y + T.aim, T.z), lookAbs, e);
        this.camera.position.copy(camAbs); this.camera.lookAt(lookAbs);
      }
    }
    this.sky.uniforms.drift.value += dt * 0.00006 * (1 + this.breeze);
    if (this.sky.uniforms.cloudOn.value) for (const c of this.puffs) c.visible = false; // la photo remplace les nuages dessinés
    this.dome.position.copy(camAbs); // sinon le ciel reste au départ et disparaît sur les longs parcours
    this.updateStreaks(rush, vis, dt);
    this.precip?.update(dt, camAbs, this.canvas.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))), calmMotion.matches ? 0.4 : [0.45, 0.7, 1][this.lod]);
    const tr = performance.now();
    if (this.tier === 3 && this.noPost) this.setTier(2);
    if (this.tier === 3) {
      this.air(1.3);
      this.drawCalls = (this.post ??= new Post(this.renderer)).render(this.scene, this.camera);
      if (this.post.broken) this.noPost = true;
    } else { this.air(1); this.renderer.render(this.scene, this.camera); this.drawCalls = this.renderer.info.render.calls; }
    this.renderMs += (performance.now() - tr - this.renderMs) * 0.2;
  }
  /** Sortie de groupe : dans un virage, un écran de téléphone est trop étroit pour deux. On tourne la caméra juste ce qu'il faut. */
  private keepMates(cam: THREE.Vector3, look: THREE.Vector3, dt: number) {
    let turn = 0;
    if (this.friends && this.camMode === 'chase') {
      const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect);
      const yaw = Math.atan2(look.x - cam.x, look.z - cam.z);
      let lo = Infinity, hi = -Infinity;
      const near = [...this.others.values()].filter((r) => r.shownD - this.shownD > -10 && r.shownD - this.shownD < 20);
      for (const { group: { position: q } } of near.length ? [this.me!, ...near] : []) {
        const dx = q.x - cam.x, dz = q.z - cam.z, a = Math.atan2(dx, dz) - yaw;
        const rel = Math.atan2(Math.sin(a), Math.cos(a)), room = Math.atan(0.6 / Math.max(1, Math.hypot(dx, dz))); // la largeur d'un cycliste
        lo = Math.min(lo, rel - room); hi = Math.max(hi, rel + room);
      }
      if (near.length) turn = hi - lo > 2 * half ? (hi + lo) / 2 : hi > half ? hi - half : lo < -half ? lo + half : 0;
    }
    this.turn += (turn - this.turn) * Math.min(1, dt * 3);
    if (Math.abs(this.turn) > 1e-4) look.sub(cam).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.turn).add(cam);
  }
  /** Ciel et brume : l'étalonnage les assombrit, on les calcule donc plus lumineux. */
  private air(gain: number) {
    const f = this.scene.fog as THREE.FogExp2;
    f.color.copy(this.haze).multiplyScalar(gain); (this.scene.background as THREE.Color).copy(f.color); this.sky.uniforms.gain.value = drawn.on ? 1 : gain; if (this.sky.uniforms.drawnSky.value) this.sky.uniforms.drawnSky.value = this.tier === 3 ? 2 : 1;
    // plus de soleil, moins de lumière d'ambiance : les volumes ressortent
    this.sun.intensity = this.lit[0] * 1.3; this.hemi.intensity = this.lit[1] * (gain > 1 ? 1 : 0.88); this.hemi.groundColor.set(drawn.on ? PALETTE[this.ambience.time]?.ground ?? '#4a5078' : '#8d8877');
    this.town?.halo(0.28); // les lampadaires proches éclairent déjà pour de vrai
  }
  private lit: [number, number] = [2.6, 1.45];
}

const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
/** Vues où l'on roule « dans » la scène : la vitesse agit sur la caméra. */
const cm0 = (m: string) => m === 'chase' || m === 'bars';

/** File (décalage latéral, m) stable pour un adversaire. */
function laneOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return [-1.6, -0.4, 0.4, 2.2, -2.4][h % 5];
}

/** Cyclistes 3D sur fond transparent, posés par-dessus Street View. */
/**
 * Grain de la route par-dessus les photos Street View : des grains de bitume et des repères au sol défilent
 * à la vraie vitesse, avec le même cadrage que la photo, donc dans sa perspective.
 */
class RoadRush {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.3, 80);
  private static N = 240;
  private static LONG = 18; // pas plus loin : en côte ou en descente, le grain décollerait de la route
  private mesh: THREE.InstancedMesh;
  private mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, vertexColors: true });
  private at: { x: number; z: number; w: number; l: number }[] = [];
  private v = 0;
  private m = new THREE.Matrix4();

  constructor() {
    // la caméra des voitures Google est à environ 2,5 m du sol
    this.camera.position.set(0, 2.5, 0);
    this.camera.rotation.set(THREE.MathUtils.degToRad(SV_PITCH), Math.PI, 0, 'YXZ');
    // bouts transparents : les grains n'ont pas de bord franc
    const geo = new THREE.PlaneGeometry(1, 1, 1, 2).rotateX(-Math.PI / 2);
    const rgba = new Float32Array(geo.attributes.position.count * 4).fill(1);
    for (let i = 0; i < geo.attributes.position.count; i++) rgba[i * 4 + 3] = Math.abs(geo.attributes.position.getZ(i)) > 0.4 ? 0 : 1;
    geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    this.mesh = new THREE.InstancedMesh(geo, this.mat, RoadRush.N);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < RoadRush.N; i++) {
      this.at.push({ x: (Math.random() - 0.5) * 6.4, z: Math.random() * RoadRush.LONG, w: 0.016 + Math.random() * 0.036, l: 0.04 + Math.random() * 0.1 });
      this.mesh.setColorAt(i, c.set(i % 3 ? '#23262a' : '#f1efe8'));
    }
    this.scene.add(this.mesh);
  }

  /** Même champ que Google : 180° / 2^zoom en largeur. */
  resize(aspect: number) {
    const half = THREE.MathUtils.degToRad(90 / 2 ** SV_ZOOM);
    this.camera.aspect = aspect;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / aspect));
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, speedMs: number) {
    this.v += (speedMs - this.v) * Math.min(1, dt * 2.5);
    this.mat.opacity = Math.max(0, Math.min(0.62, (this.v - 1) * 0.085));
    this.mesh.visible = this.mat.opacity > 0.01;
    if (!this.mesh.visible) return;
    const e = this.m.elements;
    for (let i = 0; i < this.at.length; i++) {
      const p = this.at[i];
      p.z -= this.v * dt;
      if (p.z < 0) { p.z += RoadRush.LONG; p.x = (Math.random() - 0.5) * 6.4; }
      // étirés par la vitesse, comme sur une photo prise en roulant
      e[0] = p.w * Math.min(1, (RoadRush.LONG - p.z) / 7); // naissent sans surgir au loin
      e[5] = 1; e[10] = p.l + this.v * 0.035; e[12] = p.x; e[13] = 0; e[14] = p.z;
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class RiderStage {
  private rush = new RoadRush();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  private me: Figure;
  private others = new Map<string, Figure & { shownGap: number }>();
  private running = false;
  private last = performance.now();
  cadence = 0;
  speedMs = 0;
  grade = 0;
  otherStates: { id: string; name: string; gap: number; kit?: Kit }[] = [];

  constructor(private canvas: HTMLCanvasElement, private kit: Kit) {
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
    this.me = createFigure(kit, { frame: kit.frame, fine: true });
    this.scene.add(this.me.group);
    // à peu près la hauteur et l'inclinaison de la caméra Street View (≈ 2,3 m, légèrement vers le bas)
    this.camera.position.set(-0.5, 2.3, -4.8);
    this.camera.lookAt(-0.5, 1.2, 12);
    this.me.group.position.x = -0.9;
  }

  setKit(k: Kit) {
    this.kit = k;
    this.scene.remove(this.me.group); this.me.dispose();
    this.me = createFigure(k, { frame: k.frame, fine: true }); this.scene.add(this.me.group);
    this.me.group.position.x = -0.9;
  }

  private run = 0;
  start() {
    if (this.running) return;
    this.running = true;
    const run = ++this.run; // arrêt puis reprise dans la même image : une seule boucle survit
    const loop = (now: number) => {
      if (!this.running || run !== this.run) return;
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
      this.rush.resize(w / h);
      this.camera.aspect = w / h;
      // écran large : le bas droit est pris par le panneau d'effort, on décale le cycliste pour le voir en entier
      if (w / h > 1.3) this.camera.setViewOffset(w, h, w * 0.1, h * 0.05, w, h); else this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
    }
    this.rush.update(dt, calmMotion.matches ? 0 : this.speedMs);
    if (outdated(this.me, this.kit)) this.setKit(this.kit);
    this.me.update(dt, this.cadence, this.speedMs, this.grade);
    const seen = new Set<string>();
    for (const o of this.otherStates) {
      if (o.gap < -3 || o.gap > 120) continue;
      seen.add(o.id);
      let r = this.others.get(o.id);
      if (r && outdated(r, o.kit)) { this.scene.remove(r.group); r.dispose(); this.others.delete(o.id); r = undefined; } // passé du vélo au tapis, ou l'inverse
      if (!r) {
        r = Object.assign(createFigure(o.kit ?? kitFor(o.id), { frame: o.kit?.frame ?? frameFor(o.id), name: o.name.split(' · ')[0] }), { shownGap: o.gap });
        this.others.set(o.id, r);
        this.scene.add(r.group);
      }
      r.shownGap += (o.gap - r.shownGap) * Math.min(1, dt * 1.5);
      r.group.position.set(laneOf(o.id) - 1.2, 0, r.shownGap);
      r.update(dt, this.speedMs > 0.5 ? 85 : 0, this.speedMs, this.grade);
    }
    for (const [id, r] of this.others) if (!seen.has(id)) { this.scene.remove(r.group); r.dispose(); this.others.delete(id); }
    // le grain d'abord, le cycliste et son ombre par-dessus
    this.renderer.autoClear = false;
    this.renderer.clear();
    this.renderer.render(this.rush.scene, this.rush.camera);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
  }
}

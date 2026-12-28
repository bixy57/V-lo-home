// Végétation et vie des champs du monde 3D : feuillages en « cartes » de feuilles éclairées comme un
// volume (normales vers l'extérieur), balancement au vent, meules, clôtures et vaches.
import * as THREE from 'three';
import { lamplit, sky } from './look';
import { drawn, paintedFoliage } from './drawn';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Tirage déterministe : mêmes arbres à chaque visite. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Planche de textures 2 × 2 : écorce, bouquet de feuilles, branche de sapin, herbe haute.
 * Le fond transparent garde la couleur du feuillage, sinon un liseré noir apparaît au loin.
 */
function atlas(): HTMLCanvasElement {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const x = c.getContext('2d', { willReadFrequently: true })!, r = rng(11);
  const pick = (a: string[]) => a[Math.floor(r() * a.length)];
  // écorce (haut gauche)
  x.fillStyle = '#8a7a68'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 700; i++) { x.fillStyle = pick(['#6f6152', '#9c8b77', '#7b6c5b', '#a89985']); x.fillRect(r() * S, r() * S, 3 + r() * 6, 20 + r() * 70); }
  // bouquet de feuilles (haut droite) : sombre au fond, clair devant
  x.save(); x.translate(S, 0); x.beginPath(); x.rect(0, 0, S, S); x.clip();
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 230; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * (222 - layer * 14) * (0.82 + 0.18 * Math.sin(a * 5 + 1));
    x.save();
    x.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); x.rotate(r() * 6.283);
    x.fillStyle = pick([['#6f8f47', '#66863f', '#7a9a50'], ['#86a857', '#7da04e', '#92b260'], ['#a3c26c', '#97b861', '#b1cc7a']][layer]);
    x.beginPath(); x.ellipse(0, 0, 9 + r() * 7, 17 + r() * 10, 0, 0, 6.283); x.fill();
    x.restore();
  }
  x.restore();
  // branche de sapin vue de face, qui retombe (bas gauche)
  x.save(); x.translate(0, S); x.beginPath(); x.rect(0, 0, S, S); x.clip();
  for (let i = 0; i < 1500; i++) {
    const v = r(), half = 26 + v * 214, px = 256 + (r() * 2 - 1) * half, py = 14 + v * 440;
    x.strokeStyle = pick(v < 0.5 ? ['#587a4a', '#658852', '#4e7044'] : ['#6d9058', '#7c9f62', '#5d804b', '#88a96c']);
    x.lineWidth = 3 + r() * 3; x.lineCap = 'round';
    const lean = ((px - 256) / 240) * 30;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + lean + (r() - 0.5) * 10, py + 24 + r() * 26); x.stroke();
  }
  x.restore();
  // herbe haute (bas droite)
  x.save(); x.translate(S, S); x.beginPath(); x.rect(0, 0, S, S); x.clip();
  for (let i = 0; i < 150; i++) {
    const px = 40 + r() * 432, h = 140 + r() * 330 * (1 - Math.abs(px - 256) / 420), lean = (px - 256) * 0.35 + (r() - 0.5) * 90;
    const w = 5 + r() * 6;
    x.fillStyle = pick(['#8fa75c', '#7f9a50', '#a3b56c', '#b9bf80', '#88a256']);
    x.beginPath(); x.moveTo(px - w, 512); x.quadraticCurveTo(px + lean * 0.25, 512 - h * 0.6, px + lean, 512 - h); x.quadraticCurveTo(px + lean * 0.25 + w, 512 - h * 0.55, px + w, 512); x.fill();
  }
  x.restore();
  // fond : même teinte que la case, opacité nulle
  const img = x.getImageData(0, 0, S * 2, S * 2), p = img.data;
  const base = [[138, 122, 104], [134, 168, 87], [101, 136, 82], [143, 167, 92]];
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] < 8) {
    const k = i / 4, b = base[(k % (S * 2) >= S ? 1 : 0) + (k >= S * 2 * S ? 2 : 0)];
    p[i] = b[0]; p[i + 1] = b[1]; p[i + 2] = b[2]; p[i + 3] = 1;
  }
  x.putImageData(img, 0, 0);
  // même disposition que la planche photo : feuillages, écorce ; sapin, cime, herbe, buisson
  const d = document.createElement('canvas'); d.width = S * 4; d.height = S * 2; const y = d.getContext('2d')!;
  const put = (i: number, sx: number, sy: number, flip = false) => { y.save(); y.translate((i % 4) * S, Math.floor(i / 4) * S); if (flip) { y.translate(0, S); y.scale(1, -1); } y.drawImage(c, sx * S, sy * S, S, S, 0, 0, S, S); y.restore(); };
  for (const i of [0, 1, 2, 7]) put(i, 1, 0);
  put(3, 0, 0); put(4, 0, 1, true); put(5, 0, 1); put(6, 1, 1);
  return d;
}
/** Vraies feuilles : planche rendue d'après des modèles d'arbres Poly Haven (CC0). Le dessin ne sert que si elle n'arrive pas. */
let painted: THREE.Texture | undefined;
/** Passe la matière des feuillages d'un style à l'autre. */
export function restyleFlora(m: THREE.Material) {
  const f = m as THREE.MeshLambertMaterial;
  f.userData.photo ??= f.map;
  if (drawn.on && !painted) { painted = new THREE.CanvasTexture(paintedFoliage()); painted.colorSpace = THREE.SRGBColorSpace; painted.anisotropy = 4; }
  f.map = drawn.on ? painted! : (f.userData.photo as THREE.Texture);
}
function foliage(small: boolean) {
  const t = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const img = new Image(); img.onload = () => { t.image = img; t.needsUpdate = true; }; img.onerror = () => { t.image = atlas(); t.needsUpdate = true; };
  img.src = `./tex/flora${small ? '-s' : ''}.webp`;
  return t;
}
type Cell = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; // trois feuillages, écorce, branche de sapin, cime, herbe, buisson
const CELLS = Array.from({ length: 8 }, (_, i): [number, number] => [(i % 4) / 4, i < 4 ? 0.5 : 0]);
const M = 0.006; // marge : les cases ne bavent pas les unes sur les autres

/** Prépare une pièce : case de la planche, teinte, normales au choix. */
function piece(g: THREE.BufferGeometry, cell: Cell, shade: (p: THREE.Vector3) => number, normal?: (p: THREE.Vector3) => THREE.Vector3) {
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv') as THREE.BufferAttribute, nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3), v = new THREE.Vector3(), [u0, v0] = CELLS[cell];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    col.fill(shade(v), i * 3, i * 3 + 3);
    uv.setXY(i, u0 + M + uv.getX(i) * (0.25 - 2 * M), v0 + M + uv.getY(i) * (0.5 - 2 * M));
    if (normal) { const n = normal(v); nor.setXYZ(i, n.x, n.y, n.z); }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const trunk = (r0: number, r1: number, h: number) => piece(new THREE.CylinderGeometry(r0, r1, h, 9, 1, true).translate(0, h / 2, 0), 3, () => 0.8);

/** Feuillu : cartes de feuilles réparties dans plusieurs boules, éclairées comme un seul houppier. */
export function broadleaf(seed: number, tall = 1) {
  const r = rng(seed), parts = [trunk(0.1, 0.24, 3 * tall)];
  const centre = new THREE.Vector3(0, 3.5 * tall, 0), n = new THREE.Vector3();
  const lobes = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 7) * 6.283 + r(), low = i % 2;
    return { c: i === 0 ? new THREE.Vector3(0, 5.2 * tall, 0) : new THREE.Vector3(Math.cos(a) * (low ? 1.5 : 1.05), (low ? 2.5 + r() * 0.5 : 3.9 + r() * 0.7) * tall, Math.sin(a) * (low ? 1.5 : 1.05)), s: 1.15 + r() * 0.45 };
  });
  for (let i = 0; i < 92; i++) {
    const l = lobes[i % lobes.length];
    const dir = new THREE.Vector3(r() * 2 - 1, r() * 1.8 - 0.8, r() * 2 - 1).normalize();
    const at = l.c.clone().addScaledVector(dir, l.s * (0.45 + r() * 0.4));
    const w = 1.55 + r() * 0.75;
    const g = new THREE.PlaneGeometry(w, w).rotateZ(r() * 6.283);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5)).normalize()));
    g.translate(at.x, at.y, at.z);
    parts.push(piece(g, (tall > 1 ? 2 : i % 2) as Cell,
      (p) => { const out = Math.min(1, p.distanceTo(centre) / 2.6), up = THREE.MathUtils.clamp((p.y / tall - 1.2) / 5, 0, 1); return 0.3 + 0.3 * out + 0.42 * up; },
      (p) => n.copy(p).sub(centre).multiply(new THREE.Vector3(1, 0.8, 1)).add(new THREE.Vector3(0, 0.7, 0)).normalize()));
  }
  return mergeGeometries(parts)!;
}
/** Sapin des Vosges : étages de branches qui retombent autour du tronc. */
export function conifer(seed: number) {
  const r = rng(seed), parts = [trunk(0.05, 0.24, 7.6)], n = new THREE.Vector3();
  const tiers = 15;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), y = 1.3 + f ** 0.92 * 6.8, len = (2.7 - f * 2.15) * (0.9 + r() * 0.2), k = f > 0.85 ? 5 : 7, a0 = r() * 6.283;
    for (let i = 0; i < k; i++) {
      const a = a0 + (i / k) * 6.283 + (r() - 0.5) * 0.3;
      // la branche part du tronc (haut de l'image) et descend vers l'extérieur
      const g = new THREE.PlaneGeometry(len * 1.45, -len * 1.25).translate(0, -len * 0.62, 0).rotateX(-1.02 - r() * 0.18).rotateY(a).translate(0, y + 0.35, 0);
      parts.push(piece(g, 4,
        (p) => 0.36 + 0.42 * Math.min(1, Math.hypot(p.x, p.z) / (len || 1)) + 0.24 * f,
        (p) => n.set(p.x, 0.55 * Math.hypot(p.x, p.z) + 0.35, p.z).normalize()));
    }
  }
  // flèche
  for (const a of [0, 1.57]) parts.push(piece(new THREE.PlaneGeometry(1.7, 2.2).rotateY(a).translate(0, 8.35, 0), 5, () => 0.95, () => n.set(0, 1, 0)));
  return mergeGeometries(parts)!;
}
/** Buisson ou morceau de haie. */
export function shrub(seed: number) {
  const r = rng(seed), parts: THREE.BufferGeometry[] = [], n = new THREE.Vector3();
  for (let i = 0; i < 11; i++) {
    const a = r() * 6.283, d = r() * 0.75, w = 0.95 + r() * 0.5;
    const g = new THREE.PlaneGeometry(w, w).rotateZ(r() * 6.283).rotateX((r() - 0.7) * 0.9).rotateY(a).translate(Math.cos(a) * d * 1.3, 0.35 + r() * 0.5, Math.sin(a) * d);
    parts.push(piece(g, i % 3 ? 7 : 0, (p) => 0.42 + 0.5 * THREE.MathUtils.clamp(p.y / 1.2, 0, 1), (p) => n.set(p.x, p.y + 0.5, p.z).normalize()));
  }
  return mergeGeometries(parts)!;
}
/** Touffe d'herbe : trois plans, éclairée comme le sol pour s'y fondre. */
export function grassTuft() {
  const up = new THREE.Vector3(0, 1, 0);
  return mergeGeometries([0, 1.05, 2.1].map((a) => piece(new THREE.PlaneGeometry(0.8, 0.8).translate(0, 0.36, 0).rotateY(a), 6, (p) => 0.62 + 0.38 * Math.max(0, p.y / 0.42), () => up)))!;
}

/** Les deux faces reçoivent la même lumière. */
const ONE_SIDED = THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0');
export const wind = { value: 0 };
/** Matière des feuillages : une seule planche, ondulation au vent, pas de face sombre au revers. */
export function floraMaterial(small = false) {
  const m = new THREE.MeshLambertMaterial({ map: foliage(small), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind;
    s.vertexShader = `uniform float uWind;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.17;
        float sway = max(0.0, position.y) * 0.012;
        transformed.x += sin(uWind * 1.3 + ph) * sway + sin(uWind * 3.1 + position.x * 2.0 + ph) * 0.02 * min(1.0, position.y);
        transformed.z += cos(uWind * 1.1 + ph) * sway;
      #endif`);
    Object.assign(s.uniforms, sky);
    s.fragmentShader = `uniform vec3 uSun; uniform vec3 uSunC;\n${s.fragmentShader}`.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.7;\n#ifdef DRAWN \n diffuseColor.rgb *= 1.25;\n#endif').replace('#include <normal_fragment_begin>', ONE_SIDED)
      // au loin la feuille garde sa surface, et son bord reste net
      .replace('#include <alphatest_fragment>', `
        { vec2 q = vMapUv * vec2(textureSize(map, 0)); float lod = max(0.0, 0.5 * log2(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q)))));
          diffuseColor.a = clamp((diffuseColor.a * (1.0 + lod * 0.28) - 0.42) / max(fwidth(diffuseColor.a), 0.0001) + 0.5, 0.0, 1.0); }
        #include <alphatest_fragment>`)
      // à contre-jour, le soleil traverse le feuillage
      .replace('#include <opaque_fragment>', `
        { vec3 V = normalize(vViewPosition), S = (viewMatrix * vec4(uSun, 0.0)).xyz; float back = pow(clamp(dot(-V, S) * 0.5 + 0.5, 0.0, 1.0), 4.0);
          outgoingLight += diffuseColor.rgb * uSunC * vec3(0.95, 1.05, 0.45) * back * 0.22; }
        #include <opaque_fragment>`);
  };
  return lamplit(m, 0, 0.8, true);
}

/** Casse la répétition de l'herbe : la même image relue à deux autres échelles. */
export function breakTiling(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', ONE_SIDED).replace('#include <map_fragment>', `#include <map_fragment>
      vec3 wide = texture2D( map, vMapUv * 0.137 ).rgb, macro = texture2D( map, vMapUv * 0.021 + 0.37 ).rgb;
      diffuseColor.rgb *= mix( 0.72, 1.3, smoothstep( 0.18, 0.42, wide.g ) ) * mix( vec3( 0.86, 0.92, 0.84 ), vec3( 1.14, 1.06, 0.98 ), smoothstep( 0.2, 0.36, macro.g ) );`);
  };
  return m;
}

function tinted(parts: [THREE.BufferGeometry, string][]) {
  return mergeGeometries(parts.map(([g0, hex]) => {
    const g = g0.index ? g0.toNonIndexed() : g0, c = new THREE.Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
    return g;
  }))!;
}
/** Meule de foin ronde, couchée. */
export const hayBale = () => tinted([[new THREE.CylinderGeometry(0.75, 0.75, 1.25, 18).rotateZ(Math.PI / 2).translate(0, 0.72, 0), '#d8b968'],
  [new THREE.CylinderGeometry(0.42, 0.42, 1.27, 14).rotateZ(Math.PI / 2).translate(0, 0.72, 0), '#c19f50']]);
/** Travée de clôture de pré, 4 m : deux piquets, trois fils. */
export const fence = () => tinted([[new THREE.CylinderGeometry(0.05, 0.06, 1.25, 6).translate(0, 0.55, 0), '#8a7760'],
  ...[0.45, 0.75, 1.05].map((y): [THREE.BufferGeometry, string] => [new THREE.BoxGeometry(0.014, 0.014, 4).translate(0, y, 2), '#9aa0a0'])]);
/** Vache vosgienne : robe noire et blanche, dos blanc. */
export const cow = () => tinted([
  [new THREE.CapsuleGeometry(0.42, 1.05, 4, 10).rotateX(Math.PI / 2).translate(0, 1.0, 0), '#2a2624'],
  [new THREE.CapsuleGeometry(0.3, 1.2, 3, 8).rotateX(Math.PI / 2).scale(0.8, 0.6, 1).translate(0, 1.27, 0), '#f1ede4'],
  [new THREE.CapsuleGeometry(0.17, 0.3, 3, 8).rotateX(0.7).translate(0, 0.98, 1.12), '#2a2624'],
  [new THREE.CapsuleGeometry(0.14, 0.26, 3, 8).rotateX(2.3).translate(0, 0.68, 1.38), '#f1ede4'],
  ...[[-0.24, 0.55], [0.24, 0.55], [-0.24, -0.55], [0.24, -0.55]].map(([x, z]): [THREE.BufferGeometry, string] => [new THREE.CylinderGeometry(0.08, 0.06, 0.8, 6).translate(x, 0.4, z), '#e8e2d6']),
]);

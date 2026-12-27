// Cycliste 3D (modèle original) : corps sculpté d'un seul tenant et animé par un squelette, tenue peinte
// aux couleurs du maillot choisi, vélo de route aéro, danseuse en montée, roues et pédalier animés.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Kit } from './avatar';
import { lamplit } from './look';
import { BODY } from './riderbody';
import { ATLAS, BB, BIND, BONES, CRANK, HOOD, makeBones, setPose, Swatch, SWATCHES, v3 } from './riderpose';

// ---- Cotes du vélo (m), +z = vers l'avant, +x = à gauche du cycliste ----
const WHEEL_R = 0.336;
const REAR = v3(0, WHEEL_R, -0.5), FRONT = v3(0, WHEEL_R, 0.5);
const SEAT_TOP = v3(0, 0.775, -0.254), SADDLE = v3(0, 0.945, -0.315);
const HEAD_TOP = v3(0, 0.8, 0.345), HEAD_BOT = v3(0, 0.655, 0.388);
const BAR = v3(0, 0.868, 0.445);

const PI2 = Math.PI * 2;

// ---------- Corps ----------
/** Géométrie du corps, partagée par tous les cyclistes : « hi » pour toi, « lo » pour les autres. */
const bodies: Partial<Record<'hi' | 'lo', THREE.BufferGeometry>> = {};
function bodyGeometry(lod: 'hi' | 'lo') {
  if (bodies[lod]) return bodies[lod]!;
  const { v, t, data } = BODY[lod], buf = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
  let o = 0;
  const take = (n: number) => { const at = o; o += n; return buf.slice(at, o); };
  const p16 = new Uint16Array(take(v * 6)), nor = new Int8Array(take(v * 3)), uv = new Uint16Array(take(v * 4)), ao = new Uint8Array(take(v)), bi = new Uint8Array(take(v * 2)), bw = new Uint8Array(take(v)), idx = new Uint16Array(take(t * 6));
  const pos = new Float32Array(v * 3), nn = new Int8Array(v * 4), col = new Uint8Array(v * 4), si = new Uint8Array(v * 4), wt = new Uint8Array(v * 4);
  for (let i = 0; i < v * 3; i++) pos[i] = (p16[i] / 65535) * 2.6 - 1;
  for (let i = 0; i < v; i++) {
    for (let k = 0; k < 3; k++) { nn[i * 4 + k] = nor[i * 3 + k]; col[i * 4 + k] = ao[i]; }
    col[i * 4 + 3] = 255;
    si[i * 4] = bi[i * 2]; si[i * 4 + 1] = bi[i * 2 + 1];
    wt[i * 4] = bw[i]; wt[i * 4 + 1] = 255 - bw[i];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return (bodies[lod] = g);
}

// ---------- Tenue ----------
type Ctx = CanvasRenderingContext2D;
const mix = (a: string, b: string, t: number) => '#' + new THREE.Color(a).lerpColors(new THREE.Color(a), new THREE.Color(b), t).getHexString();
const luma = (c: string) => { const k = new THREE.Color(c).convertLinearToSRGB(); return k.r * 0.3 + k.g * 0.59 + k.b * 0.11; };
/** Seconde couleur du maillot (les anciens réglages la donnent parfois presque transparente). */
const accentOf = (kit: Kit) => (!kit.stripe || kit.stripe.startsWith('rgba') ? '#ffffff' : kit.stripe);

/** Ligne de crête, symétrique autour du milieu du dos : un grand sommet au centre, des plus petits vers les flancs. */
const PEAKS = [[0, 1], [0.045, 0.52], [0.07, 0.66], [0.125, 0.12], [0.165, 0.42], [0.2, 0.2], [0.24, 0.34], [0.3, 0.05], [0.36, 0.3], [0.42, 0.08], [0.5, 0.22]];
function ridge(ctx: Ctx, x0: number, w: number, y: number, amp: number, down: number) {
  ctx.beginPath(); ctx.moveTo(x0, down);
  for (const [t, h] of [...PEAKS].reverse()) ctx.lineTo(x0 + w * (0.5 - t), y - h * amp);
  for (const [t, h] of PEAKS) ctx.lineTo(x0 + w * (0.5 + t * (t < 0.05 ? 1.25 : 1)), y - h * amp * (t ? 0.92 : 1));
  ctx.lineTo(x0 + w, down); ctx.closePath();
}

/** Tache de couleur aux bords fondus, pleine jusqu'à la fraction `core` de son rayon. */
function cloud(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, alpha = 1, core = 0) {
  const c = new THREE.Color(color).convertLinearToSRGB(), rgb = [c.r, c.g, c.b].map((v) => Math.round(v * 255)).join();
  ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(core, `rgba(${rgb},${alpha})`); g.addColorStop(core + (1 - core) * 0.45, `rgba(${rgb},${alpha * 0.7})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
}
/** Bleu nuit des maillots à deux couleurs. */
const NIGHT = '#131d2e';

function paintKit(ctx: Ctx, kit: Kit) {
  const fade = kit.pattern === 'fade', duo = kit.pattern === 'duo', plain = fade || duo;
  const base = kit.base, accent = accentOf(kit), dark = fade ? accent : duo ? NIGHT : mix(base, '#0b0e14', 0.62), ink = luma(base) > 0.62 ? '#14181f' : '#ffffff';
  const [, , w, h] = ATLAS.torso;
  // ---- buste : le milieu du dos est au centre, la fermeture éclair sur les bords, le cou en haut ----
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  // courbes de niveau ton sur ton
  ctx.strokeStyle = luma(base) > 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.12)'; ctx.lineWidth = 2.5;
  if (!plain) for (let k = 0; k < 15; k++) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const a = (x / w) * PI2, y = 40 + k * 21 + Math.sin(a * 2 + 1) * 26 + Math.sin(a * 3 + k * 0.22) * 15 + Math.sin(a * 7 + k * 0.5) * 5;
      if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  switch (kit.pattern) {
    case 'stripes': // cerceaux fins qui s'épaississent vers le bas
      ctx.fillStyle = accent;
      for (let i = 0; i < 5; i++) ctx.fillRect(0, 178 + i * 22, w, 4 + i * 2.6);
      break;
    case 'halves': // bas du maillot dans la seconde couleur, séparé par une crête
      ctx.fillStyle = mix(base, accent, 0.5); ridge(ctx, 0, w, 238, 62, h); ctx.fill();
      ctx.fillStyle = accent; ridge(ctx, 0, w, 256, 62, h); ctx.fill();
      break;
    case 'chevron':
      ctx.strokeStyle = accent; ctx.lineJoin = 'miter';
      for (let i = 0; i < 3; i++) {
        ctx.lineWidth = 26 - i * 8;
        ctx.beginPath(); ctx.moveTo(w / 2 - 300, 150 + i * 32); ctx.lineTo(w / 2, 206 + i * 32); ctx.lineTo(w / 2 + 300, 150 + i * 32); ctx.stroke();
      }
      break;
    case 'fade': { // haut clair, bas sombre, reliés par de fines hachures qui s'épaississent
      const y0 = 172, y1 = 300, g = ctx.createLinearGradient(0, y0 + 30, 0, y1);
      g.addColorStop(0, base); g.addColorStop(1, accent);
      ctx.fillStyle = g; ctx.fillRect(0, y0 + 30, w, h);
      ctx.fillStyle = accent; ctx.fillRect(0, y1, w, h);
      ctx.fillStyle = accent; ctx.globalAlpha = 0.85;
      for (let x = -160; x < w; x += 13) { // hachure : un long triangle penché, pointe en haut
        ctx.beginPath(); ctx.moveTo(x + 150, y0); ctx.lineTo(x + 11, y1 + 6); ctx.lineTo(x, y1 + 6); ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'duo': // deux couleurs fondues, une par épaule, sur un bas sombre
      ctx.fillStyle = dark; ctx.fillRect(0, 0, w, h);
      for (const o of [-w, 0, w]) { // l'image boucle autour du buste
        // le tour des manches (rayon 60 autour de ces deux points) garde la couleur pleine, sinon la couture se voit
        cloud(ctx, o + 198, 58, 300, 270, accent, 1, 0.3); cloud(ctx, o + 826, 58, 300, 290, base, 1, 0.3);
        cloud(ctx, o + 700, 235, 170, 80, base, 0.7); cloud(ctx, o + 350, 150, 110, 70, mix(accent, '#ffffff', 0.45), 0.55);
        cloud(ctx, o + 690, 120, 100, 60, mix(base, accent, 0.5), 0.6); cloud(ctx, o + 60, 160, 90, 60, mix(accent, '#ffffff', 0.45), 0.5);
      }
      break;
    default: // trois crêtes l'une derrière l'autre
      ctx.fillStyle = accent; ridge(ctx, 0, w, 236, 62, h); ctx.fill();
      ctx.fillStyle = mix(base, dark, 0.35); ridge(ctx, 0, w, 247, 62, h); ctx.fill();
      ctx.fillStyle = dark; ridge(ctx, 0, w, 266, 62, h); ctx.fill();
  }
  // flancs plus sombres : la taille paraît plus fine
  for (const x of [w * 0.235, w * 0.765]) {
    const g = ctx.createLinearGradient(x - 62, 0, x + 62, 0);
    g.addColorStop(0, 'rgba(8,10,14,0)'); g.addColorStop(0.5, 'rgba(8,10,14,.5)'); g.addColorStop(1, 'rgba(8,10,14,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 62, 110, 124, h);
  }
  // nom de l'appli dans le haut du dos
  ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = "700 46px 'Barlow Condensed', 'Arial Narrow', sans-serif";
  ctx.fillText('VÉLO MAISON', w / 2, 146, 250);
  // coutures : poches, fermeture éclair, ourlet et liseré réfléchissant
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(w / 2 - 128, 278); ctx.lineTo(w / 2 + 128, 278);
  for (const x of [-128, -47, 47, 128]) { ctx.moveTo(w / 2 + x, 278); ctx.lineTo(w / 2 + x, 380); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(w / 2 - 34, 287, 68, 5);
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, 5, h); ctx.fillRect(w - 5, 0, 5, h);
  if (fade) { ctx.fillStyle = '#c2262e'; ctx.fillRect(w / 2 - 128, 274, 256, 5); } // liseré rouge des poches
  if (!plain) { ctx.fillStyle = accent; ctx.fillRect(0, 369, w, 6); }
  ctx.restore();
  // ---- manches : ourlet souligné ----
  for (const [mx, my, mw, mh] of [ATLAS.sleeve, ATLAS.sleeveR]) {
    const own = duo && mx === 0 ? accent : base; // à deux couleurs : la gauche dans la seconde
    ctx.save(); ctx.beginPath(); ctx.rect(mx, my, mw, mh); ctx.clip();
    ctx.fillStyle = own; ctx.fillRect(mx, my, mw, mh);
    if (!plain) { ctx.fillStyle = accent; ctx.fillRect(mx, my + mh * 0.68, mw, 9); }
    ctx.fillStyle = dark; ctx.fillRect(mx, my + mh * (plain ? 0.72 : 0.77), mw, mh);
    ctx.restore();
  }
  // ---- cuissard : élastique souligné en bas ----
  const [cx, cy, cw, ch] = ATLAS.shorts, side = mix(base, '#ffffff', luma(base) < 0.25 ? 0.18 : 0);
  ctx.save(); ctx.beginPath(); ctx.rect(cx, cy, cw, ch); ctx.clip();
  ctx.fillStyle = '#15181d'; ctx.fillRect(cx, cy, cw, ch);
  if (plain) { ctx.fillStyle = '#23272e'; ctx.fillRect(cx, cy + ch * 0.82, cw, ch); }
  else { ctx.fillStyle = side; ctx.fillRect(cx, cy + ch * 0.84, cw, ch * 0.075); ctx.fillRect(cx, cy + ch * 0.79, cw, ch * 0.02); }
  ctx.restore();
  // ---- chaussettes ----
  const [sx, sy, sw, sh] = ATLAS.sock;
  ctx.fillStyle = '#f3f4f5'; ctx.fillRect(sx, sy, sw, sh);
  if (!plain) { ctx.fillStyle = side; ctx.fillRect(sx, sy + 16, sw, 11); ctx.fillRect(sx, sy + 34, sw, 5); }
  // ---- aplats ----
  const helmet = kit.helmet ?? '#f7f7f7';
  const flat: Record<Swatch, string> = {
    skin: '#dba681', hair: kit.hair ?? '#3a2a20', shoe: '#f4f5f6', sole: '#1b1d21', helmet, helmetTrim: plain ? '#23272e' : helmet.toLowerCase() === base.toLowerCase() ? accent : base,
    lens: kit.lens ?? '#10131a', glove: kit.glove ?? '#1b1e23', dark: '#121418', accent: fade ? accent : base, black: '#15181d', collar: fade ? base : dark,
  };
  SWATCHES.forEach((s, i) => { ctx.fillStyle = flat[s]; ctx.fillRect(i * ATLAS.swatch, ATLAS.swatchY, ATLAS.swatch, ATLAS.swatch); });
}

function atlas(size: number, paint: (ctx: Ctx) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: size <= 512 })!;
  ctx.scale(size / ATLAS.size, size / ATLAS.size);
  paint(ctx);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

/** Brillance de chaque zone : tissu mat, casque, chaussures et lunettes brillants. */
let gloss: THREE.CanvasTexture | undefined;
const glossMap = () => (gloss ??= atlas(256, (ctx) => {
  ctx.fillStyle = 'rgb(0,200,0)'; ctx.fillRect(0, 0, 1024, 1024);
  const r: Partial<Record<Swatch, number>> = { skin: 150, hair: 190, shoe: 70, sole: 120, helmet: 62, helmetTrim: 80, lens: 16, accent: 80 };
  SWATCHES.forEach((s, i) => { ctx.fillStyle = `rgb(0,${r[s] ?? 200},0)`; ctx.fillRect(i * 64, 960, 64, 64); });
}));

// les tenues servent à plusieurs cyclistes (peloton) : une seule image par tenue
const outfits = new Map<string, { mat: THREE.MeshStandardMaterial; used: number }>();
function wear(kit: Kit, size: number) {
  const key = JSON.stringify([size, kit.base, kit.stripe, kit.pattern, kit.helmet, kit.hair, kit.lens, kit.glove]);
  let o = outfits.get(key);
  if (!o) {
    const map = atlas(size, (ctx) => paintKit(ctx, kit));
    map.colorSpace = THREE.SRGBColorSpace;
    o = { mat: lamplit(new THREE.MeshStandardMaterial({ map, roughnessMap: glossMap(), roughness: 1, vertexColors: true }), 0.3), used: 0 };
    outfits.set(key, o);
  }
  o.used++;
  return { mat: o.mat, release: () => { if (--o!.used) return; o!.mat.map!.dispose(); o!.mat.dispose(); outfits.delete(key); } };
}

// ---------- Vélo ----------
const M = {
  parts: lamplit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), 0.3),
  paint: lamplit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.12 }), 0.3),
  far: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
  light: new THREE.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false }),
  spoke: new THREE.LineBasicMaterial({ color: '#aab1b8', transparent: true, opacity: 0.6 }),
};
const C = { carbon: '#1a1c20', black: '#101215', metal: '#aeb4bb', steel: '#d4d8dc', gum: '#b98a56', bottle: '#eef2f5' };

/** Couleur d'une pièce : unie, ou selon l'endroit du vélo (et `up`, si la surface regarde vers le haut). */
type Paint = string | ((p: THREE.Vector3, up: number) => THREE.Color);
const sst = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Assemble des pièces colorées en un seul maillage (un appel de dessin). */
class Assembly {
  private geos: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: Paint, place?: (m: THREE.Object3D) => void) {
    if (place) { const o = new THREE.Object3D(); place(o); o.updateMatrix(); g.applyMatrix4(o.matrix); }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count, a = new Float32Array(n * 3), one = typeof color === 'string' ? new THREE.Color(color) : null, p = v3(0, 0, 0);
    for (let i = 0; i < n; i++) (one ?? (color as Exclude<Paint, string>)(p.fromBufferAttribute(g.attributes.position, i), g.attributes.normal.getY(i))).toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.geos.push(g);
    return this;
  }
  /** Tube profilé qui suit une ligne ; w = demi-largeur, d = demi-profondeur à chaque point. */
  tube(pts: THREE.Vector3[], w: number[], d: number[], color: Paint, sides = 10) {
    if (typeof color !== 'string') { // un dégradé a besoin de points intermédiaires
      const N = 5, cut = <T,>(l: T[], mid: (a: T, b: T, t: number) => T) => l.flatMap((a, i) => (i + 1 < l.length ? Array.from({ length: N }, (_, j) => mid(a, l[i + 1], j / N)) : [a]));
      const num = (a: number, b: number, t: number) => a + (b - a) * t;
      pts = cut(pts, (a, b, t) => a.clone().lerp(b, t)); w = cut(w, num); d = cut(d, num);
    }
    const pos: number[] = [], idx: number[] = [], n = pts.length, T = v3(0, 0, 0), S = v3(0, 0, 0), D = v3(0, 0, 0);
    const ring = (i: number, k: number) => {
      T.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
      S.set(1, 0, 0).addScaledVector(T, -T.x);
      if (S.lengthSq() < 0.02) S.set(0, 1, 0).addScaledVector(T, -T.y);
      S.normalize(); D.crossVectors(T, S);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * PI2, x = Math.cos(a) * w[i] * k, y = Math.sin(a) * d[i] * k;
        pos.push(pts[i].x + S.x * x + D.x * y, pts[i].y + S.y * x + D.y * y, pts[i].z + S.z * x + D.z * y);
      }
    };
    ring(0, 0.01); for (let i = 0; i < n; i++) ring(i, 1); ring(n - 1, 0.01);
    for (let i = 0; i <= n; i++) for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + ((j + 1) % sides);
      idx.push(a, b, a + sides, b, b + sides, a + sides);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return this.add(g, color);
  }
  bar(a: THREE.Vector3, b: THREE.Vector3, w: number, color: string, d = w, w2 = w, d2 = d) { return this.tube([a, b], [w, w2], [d, d2], color); }
  build(mat: THREE.Material) {
    const g = mergeGeometries(this.geos, false)!;
    this.geos.forEach((x) => x.dispose());
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    return m;
  }
}
const smooth = (pts: THREE.Vector3[], n: number) => new THREE.CatmullRomCurve3(pts).getPoints(n);
const ramp = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * (i / n));
/** Anneau tourné autour de l'axe de la roue ; profil = [demi-largeur, rayon]. */
const lathe = (profile: [number, number][], seg: number) => new THREE.LatheGeometry(profile.map(([x, r]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);

interface Wheel { group: THREE.Group; spin: THREE.Group; spokes: THREE.LineSegments; blur: THREE.Mesh; blurMat: THREE.MeshBasicMaterial }
function wheel(accent: string, seg: number, spokeMat: THREE.Material, wall = C.gum): Wheel {
  const R = WHEEL_R, a = new Assembly();
  a.add(lathe([[-0.0125, R - 0.018], [-0.0115, R - 0.007], [-0.006, R - 0.001], [0, R], [0.006, R - 0.001], [0.0115, R - 0.007], [0.0125, R - 0.018]], seg), '#17181a'); // pneu
  for (const s of [-1, 1]) {
    const flip = (p: [number, number][]) => (s > 0 ? p.reverse() : p).map(([x, r]) => [x * s, r] as [number, number]);
    a.add(lathe(flip([[0.0135, R - 0.021], [0.0128, R - 0.01]]), seg), wall); // flanc couleur gomme
    a.add(lathe(flip([[0.003, R - 0.079], [0.009, R - 0.072], [0.0145, R - 0.045], [0.0135, R - 0.021]]), seg), C.carbon); // jante haute
    a.add(lathe(flip([[0.0128, R - 0.0605], [0.0148, R - 0.052]]), seg), accent); // filet de couleur
    a.add(lathe(flip([[0.0245, 0.048], [0.0245, 0.07]]), 24), C.metal); // disque de frein
  }
  a.add(new THREE.CylinderGeometry(0.017, 0.017, 0.1, 10).rotateZ(Math.PI / 2), C.black);
  const pts: number[] = [];
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * PI2, t0 = t + (i % 4 < 2 ? 1.1 : -1.1), x = i % 2 ? 0.036 : -0.036;
    pts.push(x, Math.cos(t0) * 0.019, Math.sin(t0) * 0.019, 0, Math.cos(t) * (R - 0.077), Math.sin(t) * (R - 0.077));
  }
  const spokes = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), spokeMat);
  const spin = new THREE.Group();
  spin.add(a.build(M.parts), spokes);
  // à vive allure l'œil ne distingue plus les rayons : voile de flou qui apparaît avec la vitesse
  const blurMat = new THREE.MeshBasicMaterial({ color: '#8d959d', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const blur = new THREE.Mesh(new THREE.RingGeometry(0.02, R - 0.077, 28).rotateY(Math.PI / 2), blurMat);
  const group = new THREE.Group();
  group.add(spin, blur);
  return { group, spin, spokes, blur, blurMat };
}

function buildBike(frameColor: Paint, accent: string, fine: boolean, look: Pick<Kit, 'fade' | 'bottles'> = {}) {
  const paint = new Assembly(), parts = new Assembly(), tip: Paint = look.fade ? frameColor : accent;
  // cadre : tubes profilés, haubans abaissés, pointes de fourche et bases à la couleur du maillot
  const down = [BB.clone().add(v3(0, 0.005, 0.01)), BB.clone().lerp(HEAD_BOT, 0.5).add(v3(0, -0.006, 0.006)), HEAD_BOT.clone().add(v3(0, 0.02, -0.012))];
  paint.tube(down, [0.027, 0.022, 0.02], [0.036, 0.032, 0.034], frameColor);
  paint.tube([SEAT_TOP.clone().add(v3(0, -0.01, 0)), SEAT_TOP.clone().lerp(HEAD_TOP, 0.55), HEAD_TOP.clone().add(v3(0, -0.018, -0.005))], [0.015, 0.016, 0.02], [0.017, 0.019, 0.025], frameColor);
  paint.tube([BB, BB.clone().lerp(SEAT_TOP, 0.45).add(v3(0, 0, 0.012)), SEAT_TOP.clone().add(v3(0, 0.014, -0.004))], [0.024, 0.015, 0.015], [0.03, 0.032, 0.024], frameColor);
  paint.tube([HEAD_BOT.clone().add(v3(0, -0.012, 0.003)), HEAD_BOT.clone().lerp(HEAD_TOP, 0.5), HEAD_TOP.clone().add(v3(0, 0.012, -0.003))], [0.023, 0.019, 0.022], [0.033, 0.029, 0.03], frameColor);
  paint.add(new THREE.CylinderGeometry(0.03, 0.03, 0.075, 14).rotateZ(Math.PI / 2), frameColor, (o) => o.position.copy(BB));
  for (const s of [-1, 1]) {
    const x = (v: THREE.Vector3, k: number) => v.clone().setX(s * k), low = SEAT_TOP.clone().lerp(BB, 0.24);
    const cs = [x(BB, 0.026).add(v3(0, 0, -0.02)), x(BB.clone().lerp(REAR, 0.45), 0.034), x(REAR, 0.058)];
    paint.tube([cs[0], cs[1]], [0.011, 0.009], [0.019, 0.013], frameColor);
    paint.tube([cs[1], cs[2]], [0.009, 0.008], [0.013, 0.011], tip);
    paint.tube([x(low, 0.012), x(low.clone().lerp(REAR, 0.35), 0.034), x(REAR, 0.058)], [0.009, 0.007, 0.007], [0.015, 0.012, 0.011], frameColor);
    const crown = x(HEAD_BOT, 0.02).add(v3(0, -0.012, 0.004)), knee = x(HEAD_BOT.clone().lerp(FRONT, 0.55), 0.044).add(v3(0, 0, -0.006));
    paint.tube([crown, x(HEAD_BOT.clone().lerp(FRONT, 0.2), 0.037), knee], [0.016, 0.012, 0.009], [0.027, 0.023, 0.018], frameColor);
    paint.tube([knee, x(FRONT, 0.052)], [0.009, 0.007], [0.018, 0.01], tip);
    parts.add(new THREE.BoxGeometry(0.018, 0.05, 0.03), C.black, (o) => { if (s > 0) o.position.set(0.035, REAR.y + 0.055, REAR.z + 0.055); else { o.position.set(0.035, FRONT.y + 0.06, FRONT.z - 0.045); } }); // étriers de frein
  }
  // tige et selle : bec étroit, arrière large et creusé
  parts.tube([SEAT_TOP.clone().add(v3(0, 0.0, 0)), SADDLE.clone().add(v3(0, -0.03, 0.008))], [0.011, 0.011], [0.021, 0.019], C.carbon);
  const sad = new THREE.SphereGeometry(1, 16, 10), sp = sad.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const z = sp.getZ(i), back = Math.min(1, Math.max(0, (0.35 - z) / 1.1)), y = sp.getY(i);
    sp.setXYZ(i, sp.getX(i) * (0.021 + 0.052 * back * back * (3 - 2 * back)), y * 0.017 + (y > 0 ? 0 : -0.008 * back) + 0.012 * back * back - 0.008 * z * z, z * 0.132);
  }
  sad.computeVertexNormals();
  parts.add(sad, C.black, (o) => o.position.copy(SADDLE).add(v3(0, 0, 0.02)));
  for (const s of [-1, 1]) parts.bar(SADDLE.clone().add(v3(s * 0.02, -0.022, 0.09)), SADDLE.clone().add(v3(s * 0.024, -0.02, -0.06)), 0.0035, C.metal);
  // potence et cintre d'un seul tenant, cocottes et leviers
  parts.tube([HEAD_TOP.clone().add(v3(0, 0.014, -0.004)), HEAD_TOP.clone().add(v3(0, 0.046, 0.012)), BAR.clone().add(v3(0, 0, 0.004))], [0.02, 0.019, 0.024], [0.024, 0.02, 0.013], C.carbon);
  for (const s of [-1, 1]) {
    parts.tube(smooth([BAR, BAR.clone().add(v3(s * 0.11, 0.002, 0)), BAR.clone().add(v3(s * 0.185, 0.001, 0.012)), v3(s * 0.2, BAR.y, BAR.z + 0.05), v3(s * 0.202, BAR.y - 0.035, BAR.z + 0.086), v3(s * 0.206, BAR.y - 0.09, BAR.z + 0.07), v3(s * 0.21, BAR.y - 0.122, BAR.z + 0.02), v3(s * 0.212, BAR.y - 0.126, BAR.z - 0.045)], fine ? 22 : 10),
      ramp(0.013, 0.0135, fine ? 22 : 10), ramp(0.0135, 0.0135, fine ? 22 : 10), '#1d1f23', 8);
    const h = v3(s * HOOD.x, HOOD.y, HOOD.z);
    parts.tube([h.clone().add(v3(0, -0.024, -0.05)), h.clone().add(v3(0, -0.004, 0)), h.clone().add(v3(0, 0.008, 0.045)), h.clone().add(v3(0, 0.03, 0.066))], [0.015, 0.0165, 0.016, 0.011], [0.017, 0.019, 0.02, 0.014], C.black);
    parts.tube(smooth([h.clone().add(v3(s * 0.004, 0.0, 0.056)), h.clone().add(v3(s * 0.008, -0.05, 0.062)), h.clone().add(v3(s * 0.014, -0.105, 0.03))], 5), ramp(0.008, 0.006, 5), ramp(0.005, 0.004, 5), C.metal, 6);
  }
  parts.add(new THREE.BoxGeometry(0.05, 0.012, 0.08), C.black, (o) => { o.position.copy(BAR).add(v3(0, 0.016, 0.06)); o.rotation.x = -0.3; }); // compteur
  // deux bidons
  const bottle = (a: THREE.Vector3, b: THREE.Vector3, t: number, off: THREE.Vector3) => {
    const dir = b.clone().sub(a).normalize(), at = a.clone().lerp(b, t).add(off), p = (k: number) => at.clone().addScaledVector(dir, k);
    parts.tube([p(0), p(0.1), p(0.112), p(0.15), p(0.165)], [0.035, 0.035, 0.032, 0.035, 0.022], [0.035, 0.035, 0.032, 0.035, 0.022], C.bottle, 12);
    parts.tube([p(0.165), p(0.19)], [0.016, 0.012], [0.016, 0.012], accent, 8);
    if (look.bottles) ['#6d3fa3', '#ee7b22', '#f3cf2c', '#86bd3e'].forEach((c, i) => parts.tube([p(0.092 - i * 0.02), p(0.072 - i * 0.02)], [0.0357, 0.0357], [0.0357, 0.0357], c, 12));
  };
  bottle(BB, HEAD_BOT, 0.2, v3(0, 0.055, -0.042)); bottle(BB, SEAT_TOP, 0.24, v3(0, 0.02, 0.06));
  // transmission, à droite : cassette, dérailleur, chaîne
  for (let i = 0; i < (fine ? 6 : 3); i++) { const k = i / (fine ? 5 : 2); parts.add(new THREE.CylinderGeometry(0.056 - k * 0.032, 0.056 - k * 0.032, 0.003, 20).rotateZ(Math.PI / 2), i % 2 ? C.metal : C.steel, (o) => o.position.set(-0.03 - k * 0.018, REAR.y, REAR.z)); }
  const x = -0.044, j1 = v3(x, REAR.y - 0.075, REAR.z + 0.018), j2 = v3(x, REAR.y - 0.145, REAR.z + 0.045);
  parts.bar(v3(-0.06, REAR.y - 0.01, REAR.z), j1, 0.011, C.black, 0.014); parts.bar(j1, j2, 0.007, C.carbon, 0.013);
  for (const j of [j1, j2]) parts.add(new THREE.CylinderGeometry(0.019, 0.019, 0.006, 12).rotateZ(Math.PI / 2), C.black, (o) => o.position.copy(j));
  parts.bar(v3(x, BB.y + 0.097, BB.z), v3(x, REAR.y + 0.04, REAR.z), 0.003, C.metal, 0.005);
  parts.bar(v3(x, BB.y - 0.097, BB.z), v3(x, j2.y - 0.018, j2.z), 0.003, C.metal, 0.005);
  // feu arrière sur la tige de selle
  const light = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.022, 3, 8), M.light);
  light.position.copy(SEAT_TOP).lerp(SADDLE, 0.5).add(v3(0, 0, -0.025)); light.rotation.x = -0.35;
  return { paint: paint.build(M.paint), parts: parts.build(M.parts), light };
}

/** Avant du cadre en couleur, arrière noir : le fondu tombe au milieu du tube horizontal et au bas du tube diagonal. */
function faded(color: string, kind: NonNullable<Kit['fade']>): Paint {
  const front = new THREE.Color(color), back = new THREE.Color('#15171b'), c = new THREE.Color();
  const line = v3(0, 0, 0);
  return (p, up) => {
    if (kind === 'front') return c.lerpColors(back, front, sst(-0.02, 0.12, p.z));
    // dessus du tube horizontal et haut de la douille noirs ; dessous, la couleur file presque jusqu'à la selle
    const t = (p.z - SEAT_TOP.z) / (HEAD_TOP.z - SEAT_TOP.z), top = p.y - line.lerpVectors(SEAT_TOP, HEAD_TOP, t).y;
    if (p.z < HEAD_TOP.z + 0.03 && top > -0.07) return c.lerpColors(back, front, (top > 0.004 || up > 0.35 ? 0 : 1) * sst(-0.2, 0.02, p.z));
    return c.lerpColors(back, front, sst(-0.05, 0.13, p.z));
  };
}

/** Monture de lunettes, posée sur le bord du verre (repère de la tête) : le verre lui-même est peint sur le corps. */
function buildRim(color: string) {
  const a = new Assembly(), R = (deg: number) => (deg * Math.PI) / 180;
  const edge = (deg: number, s: 1 | -1) => {
    const t = R(deg), z = -0.006 + 0.1115 * Math.cos(t), nose = s < 0 ? Math.exp(-((deg / 9) ** 2)) : 0;
    return v3(0.0862 * Math.sin(t), 0.002 + s * (0.0255 - Math.max(0, 0.05 - z) * 0.12) + nose * 0.012, z + nose * 0.007);
  };
  for (const s of [1, -1] as const) {
    const l = Array.from({ length: 23 }, (_, i) => edge(-77 + i * 7, s));
    a.tube(l, l.map(() => 0.0034), l.map(() => 0.0032), color, 6);
  }
  for (const s of [-1, 1]) {
    a.tube([edge(77 * s, 1), edge(77 * s, -1)], [0.0034, 0.0034], [0.0036, 0.0036], color, 6);
    a.tube([v3(s * 0.0845, 0.004, 0.02), v3(s * 0.0862, 0.006, -0.028)], [0.0028, 0.0028], [0.006, 0.0045], color, 6);
  }
  const m = a.build(M.parts);
  m.castShadow = false;
  return m;
}

function buildCrank(accent: string) {
  const a = new Assembly(), x = -0.044;
  a.add(lathe([[x - 0.0025, 0.082], [x - 0.0025, 0.1], [x + 0.0025, 0.1], [x + 0.0025, 0.082], [x - 0.0025, 0.082]], 36), C.metal);
  for (let i = 0; i < 4; i++) { const t = (i / 4) * PI2 + 0.5; a.bar(v3(x, 0, 0), v3(x, Math.cos(t) * 0.086, Math.sin(t) * 0.086), 0.004, C.carbon, 0.014, 0.004, 0.008); }
  for (const s of [-1, 1]) {
    const end = s * CRANK; // à l'angle 0, pied droit en bas et pied gauche en haut
    a.bar(v3(s * 0.052, 0, 0), v3(s * 0.066, end, 0), 0.008, C.carbon, 0.018, 0.007, 0.012);
    a.bar(v3(s * 0.066, end, 0), v3(s * 0.15, end, 0), 0.006, C.metal);
    a.add(new THREE.CylinderGeometry(0.011, 0.011, 0.003, 10).rotateZ(Math.PI / 2), accent, (o) => o.position.set(s * 0.075, end, 0));
  }
  a.add(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 10).rotateZ(Math.PI / 2), C.metal);
  return a.build(M.parts);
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


export function createRider(kit: Kit, opts: { frame?: string; name?: string; fine?: boolean } = {}): Rider3D {
  const fine = !!opts.fine;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  // ---------- Vélo ----------
  const frameColor = opts.frame ?? '#20252c';
  // sur le cadre, la couleur du maillot, ou sa seconde couleur si elle se confond avec la peinture
  const near = (a: string, b: string) => { const p = new THREE.Color(a), q = new THREE.Color(b); return Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b) < 0.18; };
  const accent = kit.fade ? C.carbon : [kit.base, accentOf(kit), '#ff7a1a'].find((c) => !near(c, frameColor))!;
  const spokeMat = M.spoke.clone(); // rayons propres à ce vélo : ils s'effacent avec la vitesse
  const wall = kit.fade ? C.carbon : C.gum, rearW = wheel(accent, fine ? 56 : 32, spokeMat, wall), frontW = wheel(accent, fine ? 56 : 32, spokeMat, wall);
  rearW.group.position.copy(REAR); frontW.group.position.copy(FRONT);
  const bike = buildBike(kit.fade ? faded(frameColor, kit.fade) : frameColor, accent, fine, kit);
  const crank = buildCrank(kit.fade ? '#2a2d33' : accent);
  crank.position.copy(BB);
  body.add(rearW.group, frontW.group, bike.paint, bike.parts, bike.light, crank);

  // ---------- Cycliste ----------
  const outfit = wear(kit, fine ? 1024 : 512);
  const rider = new THREE.Group();
  const bones = makeBones(() => new THREE.Bone());
  const skin = new THREE.SkinnedMesh(bodyGeometry(fine ? 'hi' : 'lo'), outfit.mat);
  skin.castShadow = true;
  skin.receiveShadow = fine;
  skin.boundingSphere = new THREE.Sphere(v3(0, 0.85, 0), 1.2);
  rider.add(skin, ...BONES.map((n) => bones[n]));
  body.add(rider);
  setPose(bones, BIND);
  rider.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((n) => bones[n] as THREE.Bone));
  skin.bind(skeleton, new THREE.Matrix4());
  if (kit.rim) bones.head.add(buildRim(kit.rim));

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
    crankA += (cadence / 60) * PI2 * dt;
    wheelA += (speedMs / WHEEL_R) * dt;
    for (const w of [rearW, frontW]) {
      w.spokes.visible = detail && seen > 0.02;
      w.spin.rotation.x = wheelA;
      w.blurMat.opacity = Math.min(0.32, Math.max(0, (speedMs - 1.5) / 4) * 0.32);
    }
    crank.rotation.x = crankA;
    // danseuse dans les fortes pentes, à cadence modérée
    // on se lève au-dessus de 7,5 % et on se rassoit sous 6 % : pas d'hésitation autour du seuil
    if (gradePct > 7.5 && cadence > 30 && cadence < 80) wantStand = 1;
    else if (gradePct < 6 || cadence < 25 || cadence > 86) wantStand = 0;
    stand += (wantStand - stand) * Math.min(1, dt * 2);
    const rock = Math.sin(crankA) * stand;
    body.rotation.z = rock * 0.13;
    // relevé quand on flâne, couché sur le vélo quand on file
    aero += (Math.min(1, Math.max(0, (speedMs - 5) / 8)) - aero) * Math.min(1, dt * 1.2);
    coast += ((cadence > 5 ? 0 : 1) - coast) * Math.min(1, dt * 2.5);
    const tuck = aero * (1 - stand);
    setPose(bones, {
      feet: [crankA + Math.PI, crankA], stand, rock,
      lean: 1.06 + tuck * 0.2 - stand * 0.02 - coast * 0.03 * (1 - tuck),
      sway: Math.sin(crankA) * 0.009 * (1 - stand * 0.5),
      breath: Math.sin(t * 2.2) * 0.008,
      headPitch: -0.06 - tuck * 0.12 + stand * 0.06,
      headYaw: Math.sin(t * 0.4) * 0.05,
    });
  };
  let detail = true;
  const setDetail = (on: boolean) => {
    if (on === detail) return;
    detail = on;
    for (const w of [rearW, frontW]) { w.blur.visible = on; if (!on) w.spokes.visible = false; }
  };
  update(0, 0, 0, 0);

  // ---- version lointaine, construite au premier besoin : tout le cycliste figé en un seul maillage à couleurs par sommet ----
  let far: THREE.Mesh | undefined;
  const buildFar = () => {
    group.updateMatrixWorld(true);
    skeleton.update();
    const inv = group.matrixWorld.clone().invert(), geos: THREE.BufferGeometry[] = [], p = v3(0, 0, 0);
    for (const m of [bike.paint, bike.parts, crank, rearW.spin.children[0], frontW.spin.children[0]] as THREE.Mesh[]) geos.push(m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)));
    const src = skin.geometry, n = src.attributes.position.count, uv = src.attributes.uv, ao = src.attributes.color;
    const canvas = outfit.mat.map!.image as HTMLCanvasElement, S = canvas.width, px = canvas.getContext('2d')!.getImageData(0, 0, S, S).data;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      skin.applyBoneTransform(i, p.fromBufferAttribute(src.attributes.position, i)).toArray(pos, i * 3);
      const k = (Math.min(S - 1, Math.floor(uv.getY(i) * S)) * S + Math.min(S - 1, Math.floor(uv.getX(i) * S))) * 4;
      c.setRGB(px[k] / 255, px[k + 1] / 255, px[k + 2] / 255, THREE.SRGBColorSpace).multiplyScalar(ao.getX(i)).toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(src.index!.clone());
    g.computeVertexNormals();
    g.applyMatrix4(inv.clone().multiply(skin.matrixWorld));
    geos.push(g);
    far = new THREE.Mesh(mergeGeometries(geos, false)!, M.far);
    geos.forEach((x) => x.dispose());
    group.add(far);
  };
  let isFar = false;
  const setFar = (on: boolean) => {
    if (on === isFar) return;
    isFar = on;
    if (on && !far) buildFar();
    far!.visible = on; body.visible = !on;
  };

  const dispose = () => {
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && m !== skin && !(o as THREE.Sprite).isSprite) m.geometry.dispose(); // le corps et les étiquettes sont partagés
    });
    label?.material.map?.dispose(); label?.material.dispose();
    skeleton.dispose(); spokeMat.dispose(); rearW.blurMat.dispose(); frontW.blurMat.dispose();
    outfit.release();
  };
  return { group, body, label, update, dispose, setDetail, setFar, angles: () => ({ crank: crankA, wheel: wheelA }) };
}

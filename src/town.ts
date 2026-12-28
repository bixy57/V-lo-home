// Vraies rues en 3D : à partir des données de real.ts, monte bâtiments, voies, trottoirs, feux, commerces et arbres
// autour du cycliste, par carrés de 200 m construits petit à petit (jamais plus de quelques millisecondes par image).
import { rect } from './rect';
import { enrich, lamplit } from './look';
import { drawn, leafTint } from './drawn';
import { KNOWN } from './landmarks';
import { weatherize } from './sky';
import * as THREE from 'three';
import { Buf, type V3 } from './buf';
import { ownHouse } from './house';
import { broadleaf, conifer, shrub } from './flora';
import { noTree, onSaintJean, soilAt } from './nancydata';
import { AREA, KZ, STYLE, kxAt, type PlaceKind, type RealData } from './real';
import type { HouseLook } from './house';
import { LIDAR_REACH } from './lidar';

/** arbre à planter : essence, place, largeur, écart à la route, et étirement en hauteur s'il est connu */
interface Tree { k: number; x: number; z: number; s: number; o: number; h?: number }

const CELL = 200, HALF = 3.1; // demi-largeur de la route du parcours
const CURB = 0.13;

/** Point du parcours le plus proche : numéro du point de route, distance, écart latéral signé (droite positive). */
export interface Near { i: number; d: number; o: number; dirX: number; dirZ: number }
/** cosinus entre les directions de deux points de route voisins : en dessous, la route tourne */
export const CURVED = 0.997;

export interface TownGround {
  n: number;
  step: number;
  near: (x: number, z: number) => Near | undefined;
  /** hauteur du sol tel qu'il est dessiné */
  y: (x: number, z: number, n?: Near) => number;
  /** pose la photo aérienne sur les toits */
  drape?: (m: THREE.Material) => void;
  /** la route passe ici sur un pont */
  deck?: (i: number) => boolean;
  /** point de la route */
  at: (d: number) => { x: number; y: number; z: number; dirX: number; dirZ: number };
  sample: (i: number) => { x: number; y: number; z: number; d: number; dirX: number; dirZ: number };
  /** altitude réelle au point i (m) */
  alt: (i: number) => number;
  /** même endroit lors d'un passage précédent, ou -1 */
  twin: Int32Array;
  lat: number; lon: number;
  home?: { lat: number; lon: number; look?: HouseLook };
  floraMat: THREE.Material; /** ordinateur ou télé : les arbres aussi font de l'ombre */ rich?: boolean; /** les arbres font de l'ombre */ shade?: () => boolean; /** pierre ou éboulis sur la photo aérienne */ bare?: (x: number, z: number) => boolean;
}

const rnd = (s: number) => { const x = Math.sin(s * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
const key = (x: number, z: number) => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768;

// ---------- Planche des façades : une ligne par sorte d'étage, 8 travées de 3,2 m ----------

const ROW = { blank: 0, houseG: 1, houseU: 2, flatG: 3, flatU: 4, shop: 5, timberG: 6, timberU: 7, metal: 8, stoneG: 9, stoneU: 10, glass: 11, newG: 12, newU: 13, arcade: 14 } as const;
const ROWS = 15, BAYS = 8, BAY = 3.2;

function facades(size: number, night: boolean) {
  const c = document.createElement('canvas'); c.width = size; c.height = Math.round((size * ROWS) / 12);
  const x = c.getContext('2d')!;
  x.scale(size / 2048, size / 2048);
  const H = 2048 / 12, W = 256, HT = H * ROWS;
  const M = W / BAY, V = H / 3; // pixels par mètre
  x.fillStyle = night ? '#000' : '#fff'; x.fillRect(0, 0, 2048, HT);
  const r = (row: number, bay: number, salt: number) => rnd(row * 31 + bay * 7 + salt);
  const box = (col: string, bx: number, y: number, w: number, h: number) => { x.fillStyle = col; x.fillRect(bx, y, w, h); };
  if (!night) for (let i = 0; i < 26000; i++) { x.fillStyle = i % 2 ? 'rgba(90,80,70,.07)' : 'rgba(255,255,255,.25)'; x.fillRect(Math.random() * 2048, Math.random() * HT, 2 + Math.random() * 4, 1 + Math.random() * 3); }
  /** Marque une vitre : la transparence de l'image dit au rendu où refléter le ciel. */
  const glaze = (bx: number, y: number, w: number, h: number) => { if (night) return; x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,.72)'; x.fillRect(bx, y, w, h); x.globalCompositeOperation = 'source-over'; };
  /** Fenêtre centrée sur la travée ; base et hauteur en mètres depuis le sol de l'étage. */
  const win = (row: number, bay: number, w: number, base: number, h: number, o: { shutter?: string; arch?: boolean; frame?: string; lit?: number; dx?: number } = {}) => {
    const cx = (bay + 0.5) * W + (o.dx ?? 0) * M, top = (row + 1) * H - (base + h) * V, pw = w * M, ph = h * V, lit = r(row, bay, 3) < (o.lit ?? 0.4);
    if (night) { if (lit) { const g = x.createLinearGradient(0, top, 0, top + ph); g.addColorStop(0, '#ffd48a'); g.addColorStop(1, '#d98f3c'); x.fillStyle = g; x.fillRect(cx - pw / 2 + 5, top + 5, pw - 10, ph - 10); box('#000', cx - 3, top, 6, ph); } return; }
    if (o.shutter) for (const s of [-1, 1]) {
      const sx = cx + s * (pw / 2 + pw * 0.27) - pw * 0.25;
      box(o.shutter, sx, top, pw * 0.5, ph);
      for (let k = 0; k < 9; k++) box('rgba(0,0,0,.22)', sx + 4, top + 5 + (k * ph) / 9, pw * 0.5 - 8, 3);
    }
    box(o.frame ?? '#d8cfc0', cx - pw / 2 - 9, top - 9, pw + 18, ph + 18);
    box('#f7f7f4', cx - pw / 2, top, pw, ph);
    const g = x.createLinearGradient(0, top, 0, top + ph); g.addColorStop(0, '#56646e'); g.addColorStop(0.5, '#333f48'); g.addColorStop(1, '#222a30');
    x.fillStyle = g; x.fillRect(cx - pw / 2 + 6, top + 6, pw - 12, ph - 12);
    if (lit) box('rgba(240,236,226,.55)', cx - pw / 2 + 6, top + 6, (pw - 12) * 0.28, ph - 12); // rideau
    glaze(cx - pw / 2 + 6, top + 6, pw - 12, ph - 12);
    box('rgba(0,0,0,.3)', cx - pw / 2 + 6, top + 6, pw - 12, 9);
    box('#f7f7f4', cx - 3, top, 6, ph); box('#f7f7f4', cx - pw / 2, top + ph * 0.36, pw, 4);
    box('rgba(0,0,0,.25)', cx - pw / 2 - 9, top - 9, pw + 18, 4); box('#c8bfae', cx - pw / 2 - 14, top + ph + 6, pw + 28, 8);
  };
  const door = (row: number, bay: number, col: string, w = 1, h = 2.2) => {
    const cx = (bay + 0.5) * W, top = (row + 1) * H - h * V;
    if (night) { box('#8a5a22', cx - w * M * 0.3, top + 8, w * M * 0.6, 16); return; }
    box('#cfc5b4', cx - (w * M) / 2 - 9, top - 9, w * M + 18, h * V + 9); box(col, cx - (w * M) / 2, top, w * M, h * V);
    box('rgba(0,0,0,.2)', cx - w * M * 0.36, top + h * V * 0.45, w * M * 0.72, h * V * 0.42); box('#9fb6c4', cx - w * M * 0.3, top + 8, w * M * 0.6, h * V * 0.28);
  };
  const beams = (row: number) => {
    const y0 = row * H, dark = '#5b3a26';
    if (night) return;
    box(dark, 0, y0 + 2, 2048, 15); box(dark, 0, y0 + H - 15, 2048, 13); box(dark, 0, y0 + H * 0.66, 2048, 9);
    for (let b = 0; b < BAYS; b++) {
      box(dark, b * W - 7, y0, 14, H); box(dark, b * W + W * 0.2, y0, 10, H); box(dark, b * W + W * 0.77, y0, 10, H);
      x.strokeStyle = dark; x.lineWidth = 10;
      x.beginPath(); x.moveTo(b * W, y0 + H - 6); x.lineTo(b * W + W * 0.21, y0 + 6); x.moveTo((b + 1) * W, y0 + H - 6); x.lineTo(b * W + W * 0.8, y0 + 6); x.stroke();
    }
  };
  beams(ROW.timberG); beams(ROW.timberU);
  const sh = ['#7a4f33', '#7a4f33', '#5c7a68', '#7a4f33', '#8f8a80', '#5c7a68', '#7a4f33', '#6d7f92'];
  const doors = ['#6b4128', '#34505f', '#7d2f2a', '#4d5a3c'];
  for (let b = 0; b < BAYS; b++) {
    if (b % 4 === 1) door(ROW.houseG, b, doors[b >> 1]); else win(ROW.houseG, b, 1.15, 0.95, 1.3, { shutter: sh[b] });
    win(ROW.houseU, b, 1.05, 0.85, 1.35, { shutter: sh[b], lit: 0.45 });
    if (b % 4 === 2) door(ROW.flatG, b, '#3c4a55', 1.5, 2.3); else win(ROW.flatG, b, 1.4, 0.9, 1.35, { frame: '#e6e3dc' });
    win(ROW.flatU, b, b % 2 ? 1.9 : 1.2, b % 2 ? 0.25 : 0.9, b % 2 ? 2.1 : 1.35, { frame: '#e6e3dc', lit: 0.5 });
    if (b % 2 && !night) { const y = (ROW.flatU + 1) * H - 1.05 * V; box('rgba(60,70,80,.85)', b * W + 18, y, W - 36, 6); for (let k = 0; k < 14; k++) box('rgba(60,70,80,.7)', b * W + 22 + k * 16, y, 4, 1.0 * V); }
    if (b % 4 === 1) door(ROW.timberG, b, '#6b4128'); else win(ROW.timberG, b, 1.05, 0.95, 1.2, { shutter: ['#3f6b4d', '#8a3a2c'][b % 2], frame: '#5b3a26' });
    win(ROW.timberU, b, 1.0, 0.95, 1.2, { shutter: ['#3f6b4d', '#8a3a2c'][b % 2], frame: '#5b3a26', lit: 0.45 });
    if (b % 4 === 1) door(ROW.stoneG, b, '#5a3a26', 1.5, 2.5); else win(ROW.stoneG, b, 1.25, 0.8, 1.75, { frame: '#cbb492', lit: 0.35 });
    win(ROW.stoneU, b, 1.2, 0.6, 1.95, { frame: '#cbb492', lit: 0.3 });
    { // vitrine
      const y = ROW.shop * H, bx = b * W;
      if (night) { const g = x.createLinearGradient(0, y + 0.8 * V, 0, y + H); g.addColorStop(0, '#fff0c8'); g.addColorStop(1, '#c98a3a'); x.fillStyle = g; x.fillRect(bx + 14, y + 0.75 * V, W - 28, 1.75 * V); box('#000', bx + W * 0.66, y, 10, H); }
      else {
        box('#4a5058', bx, y, W, H); const g = x.createLinearGradient(0, y, 0, y + H); g.addColorStop(0, '#a9c2d2'); g.addColorStop(1, '#4c6172');
        x.fillStyle = g; x.fillRect(bx + 14, y + 0.75 * V, W * 0.6, 1.75 * V); x.fillRect(bx + W * 0.7, y + 0.75 * V, W * 0.24, 2.15 * V);
        for (let k = 0; k < 6; k++) box(['#c9563c', '#e2b84a', '#5f8f6a', '#e9e2d2'][k % 4], bx + 26 + k * 23, y + (1.9 + r(1, b * 9 + k, 2) * 0.3) * V, 16, 0.4 * V);
        glaze(bx + 14, y + 0.75 * V, W * 0.6, 1.75 * V); glaze(bx + W * 0.7, y + 0.75 * V, W * 0.24, 2.15 * V);
        box('rgba(0,0,0,.35)', bx, y, W, 10);
      }
    }
    if (!night) for (let k = 0; k < 16; k++) { box('rgba(40,50,60,.16)', b * W + k * 16, ROW.metal * H, 5, H); box('rgba(255,255,255,.3)', b * W + k * 16 + 6, ROW.metal * H, 3, H); }
    if (b % 4 === 1) win(ROW.metal, b, 2.2, 1.9, 0.7, { frame: '#8b949c', lit: 0.5 });
    { // maisons récentes : menuiseries sobres, sans volets, porte de garage foncée
      const y = (ROW.newG + 1) * H, cx = (b + 0.5) * W, gray = ['#f2f2ef', '#5b6268'][b >> 2], sill = (row: number, w: number, base: number) => { if (!night) box('#4a4f54', cx - (w * M) / 2 - 12, (row + 1) * H - base * V + 2, w * M + 24, 7); };
      if (b % 4 === 1) door(ROW.newG, b, ['#eef0f0', '#454c52'][b >> 2], 1, 2.2);
      else if (b % 4 === 3) { if (!night) { box(['#d9dbda', '#6a7177'][b >> 2], cx - 1.25 * M, y - 2.2 * V, 2.5 * M, 2.2 * V); for (let k = 1; k < 4; k++) box('rgba(0,0,0,.25)', cx - 1.25 * M, y - 2.2 * V + k * 0.55 * V, 2.5 * M, 3); } }
      else { win(ROW.newG, b, b % 4 ? 1.9 : 1.4, 0.85, 1.3, { frame: '#fbfbf9' }); sill(ROW.newG, 1.6, 0.85); }
      win(ROW.newU, b, [1.4, 0.7, 1.4, 1.0][b % 4], b % 4 === 1 ? 0.4 : 0.95, b % 4 === 1 ? 1.8 : 1.2, { frame: gray, lit: 0.45 }); sill(ROW.newU, 1.3, 0.95);
    }
    { // arcades : passage couvert sous les étages
      const y = ROW.arcade * H, cx = (b + 0.5) * W, w = 0.41 * W, top = y + 0.12 * H + w * 0.75;
      const shape = (k: number) => { x.beginPath(); x.moveTo(cx - w * k, y + H); x.lineTo(cx - w * k, top); x.ellipse(cx, top, w * k, w * 0.75 * k, 0, Math.PI, 0); x.lineTo(cx + w * k, y + H); x.closePath(); };
      if (night) { shape(0.86); const g = x.createLinearGradient(0, y, 0, y + H); g.addColorStop(0, '#7a5426'); g.addColorStop(1, '#d99a4e'); x.fillStyle = g; x.fill(); }
      else {
        shape(1); x.fillStyle = '#d9c8a2'; x.fill(); shape(0.86); const g = x.createLinearGradient(0, y, 0, y + H); g.addColorStop(0, '#2b2621'); g.addColorStop(1, '#6a5f52'); x.fillStyle = g; x.fill();
        x.save(); shape(0.86); x.clip(); box('#93a9b6', cx - w * 0.6, y + H * 0.45, w * 0.75, H * 0.42); box('#4b3a2c', cx + w * 0.25, y + H * 0.42, w * 0.4, H * 0.58); box(['#8f3b32', '#2f5a4a', '#36506b', '#8a6a2c'][b % 4], cx - w * 0.75, y + H * 0.36, w * 1.5, H * 0.07); x.restore();
        box('#c9b78f', b * W - 3, y, 6, H); box('#e3d4b2', b * W, y, W, 9);
      }
    }
    { // baies vitrées
      const y = ROW.glass * H, bx = b * W;
      if (night) box('#d9b06a', bx + 10, y + 20, W - 20, H - 34);
      else { const g = x.createLinearGradient(0, y, 0, y + H); g.addColorStop(0, '#b4cad8'); g.addColorStop(1, '#5d7484'); x.fillStyle = g; x.fillRect(bx, y, W, H); box('#e8eaec', bx, y, W, 14); box('#e8eaec', bx, y, 9, H); box('#e8eaec', bx + W / 2, y, 6, H); box('#8a9299', bx, y + H - 18, W, 18); }
    }
  }
  // ombre sous l'avant-toit et bandeau entre les étages
  if (!night) for (const row of [ROW.houseU, ROW.timberU, ROW.stoneU, ROW.flatU, ROW.newU]) { const y = row * H, g = x.createLinearGradient(0, y, 0, y + 0.5 * V); g.addColorStop(0, 'rgba(50,42,36,.30)'); g.addColorStop(1, 'rgba(50,42,36,0)'); x.fillStyle = g; x.fillRect(0, y, 2048, 0.5 * V); }
  // pied de mur plus sombre au rez-de-chaussée : le bâtiment pose sur le sol
  if (!night) for (const row of [ROW.houseG, ROW.flatG, ROW.timberG, ROW.stoneG, ROW.metal, ROW.newG]) { const y = (row + 1) * H, g = x.createLinearGradient(0, y - 0.6 * V, 0, y); g.addColorStop(0, 'rgba(70,60,50,0)'); g.addColorStop(1, 'rgba(70,60,50,.34)'); x.fillStyle = g; x.fillRect(0, y - 0.6 * V, 2048, 0.6 * V); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function smallTex(draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256); draw(x);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
const tilesTex = () => smallTex((x) => {
  for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) {
    const g = 205 + Math.random() * 50; x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(i * 21.33 + (j % 2) * 10, j * 32, 20.3, 31);
    x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(i * 21.33 + (j % 2) * 10, j * 32 + 27, 21, 5);
  }
});
const groundTex = () => smallTex((x) => { for (let i = 0; i < 14000; i++) { x.fillStyle = i % 2 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.5)'; x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2); } });
const paveTex = () => smallTex((x) => {
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) { const g = 218 + Math.random() * 36; x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(i * 64 + (j % 2) * 32, j * 32, 62, 30); x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(i * 64 + (j % 2) * 32, j * 32 + 30, 64, 2); x.fillRect(i * 64 + (j % 2) * 32 + 62, j * 32, 2, 32); }
});

// ---------- Contenu d'un carré ----------

export interface Bld { /** garage sur la rue : pied de la porte et sens de la sortie */ gar?: { x: number; z: number; nx: number; nz: number; w: number }; /** faîte ou pente relevés (radians), clocher, toit point par point et son origine */ ang?: number; tw?: { x: number; z: number; h: number }; cloud?: number[]; ox?: number; oz?: number; k: string; h: number; roof: string | 0; rc: string | 0; wc: string | 0; pts: number[]; area: number; cx: number; cz: number; n: Near; min: number; role?: PlaceKind; name?: string; /** en Allemagne */ de?: boolean; home?: boolean; seed: number; rise?: number; fl?: number; st?: number }
interface Piece { k: number; ax: number; az: number; bx: number; bz: number; nax: number; naz: number; nbx: number; nbz: number; w: number; s: number }
interface Area { y?: number; /** part de sapins, si on la connaît */ con?: number; k: number; rings: number[][]; size: number; x0: number; x1: number; z0: number; z1: number }
interface Line { k: string; pts: number[] }
interface Spot { ring?: number[]; k: string; x: number; z: number; n: Near; name?: string; h?: number }
interface Label { text: string; bg: string; fg: string; at: V3; ux: number; uz: number; w: number; h: number; kind?: 'town' | 'end' | 'street' | 'ort' | 'ortsende' }
interface Cell { ix: number; iz: number; b: Bld[]; over: Bld[]; w: Piece[]; a: Area[]; l: Line[]; s: Spot[]; road: number[]; occ?: Uint8Array; group?: THREE.Group; /** ampoules des lampadaires */ lamps?: V3[]; job?: Generator<void>; dirty?: boolean }

const inside = (r: number[], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
};
const inArea = (a: Area, x: number, z: number) => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && inside(a.rings[0], x, z) && !a.rings.some((r, i) => i > 0 && inside(r, x, z));
/** Cases d'une grille (N x N, côté S) dont le centre est dans la surface : ligne par ligne, d'un bord à l'autre, au lieu de tester chaque case. */
function rows(a: Area, X: number, Z: number, S: number, N: number, f: (i: number, j: number) => void) {
  const from = Math.max(0, Math.ceil((a.z0 - Z) / S - 0.5)), to = Math.min(N - 1, Math.floor((a.z1 - Z) / S - 0.5));
  for (let j = from; j <= to; j++) {
    const z = Z + (j + 0.5) * S, cut: number[] = [];
    for (const r of a.rings) for (let i = 0, q = r.length - 2; i < r.length; q = i, i += 2) if (r[i + 1] > z !== r[q + 1] > z) cut.push(((r[q] - r[i]) * (z - r[i + 1])) / (r[q + 1] - r[i + 1]) + r[i]);
    cut.sort((p, q) => p - q);
    for (let k = 0; k + 1 < cut.length; k += 2) for (let i = Math.max(0, Math.ceil((cut[k] - X) / S - 0.5)), e = Math.min(N - 1, Math.floor((cut[k + 1] - X) / S - 0.5)); i <= e; i++) f(i, j);
  }
}
const areaOf = (r: number[]) => { let s = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) s += r[j] * r[i + 1] - r[i] * r[j + 1]; return s / 2; };

/** Contour rétréci de t mètres, ou rien s'il se replie. */
function inset(p: number[], t: number) {
  const n = p.length / 2, out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    const d1x = p[i * 2] - p[a * 2], d1z = p[i * 2 + 1] - p[a * 2 + 1], d2x = p[b * 2] - p[i * 2], d2z = p[b * 2 + 1] - p[i * 2 + 1];
    const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
    // normales vers l'intérieur (contour de surface positive)
    const n1x = -d1z / l1, n1z = d1x / l1, n2x = -d2z / l2, n2z = d2x / l2, dot = 1 + n1x * n2x + n1z * n2z;
    if (dot < 0.15) return undefined;
    out.push(p[i * 2] + ((n1x + n2x) * t) / dot, p[i * 2 + 1] + ((n1z + n2z) * t) / dot);
  }
  for (let i = 0; i < n; i++) { const b = (i + 1) % n; if ((out[b * 2] - out[i * 2]) * (p[b * 2] - p[i * 2]) + (out[b * 2 + 1] - out[i * 2 + 1]) * (p[b * 2 + 1] - p[i * 2 + 1]) <= 0) return undefined; }
  return out;
}

const SIGN: Record<PlaceKind, { bg: string; fg: string; text?: string }> = {
  mairie: { bg: '#efe9dc', fg: '#2b2f36', text: 'MAIRIE' }, pompiers: { bg: '#c8232c', fg: '#fff', text: 'SAPEURS-POMPIERS' }, gendarmerie: { bg: '#1f3f8f', fg: '#fff', text: 'GENDARMERIE' },
  police: { bg: '#1f3f8f', fg: '#fff', text: 'POLICE' }, gare: { bg: '#1d2c5e', fg: '#fff' }, essence: { bg: '#f2f4f5', fg: '#c8232c' }, pharmacie: { bg: '#12934a', fg: '#fff', text: 'PHARMACIE' },
  ecole: { bg: '#e7ddc6', fg: '#2f4a6b', text: 'ÉCOLE' }, hotel: { bg: '#5a2f3e', fg: '#f6e7c8' }, banque: { bg: '#20456b', fg: '#fff' }, boulangerie: { bg: '#7b4a21', fg: '#ffeecb' },
  cafe: { bg: '#24463a', fg: '#f7ecd2' }, restaurant: { bg: '#6d2323', fg: '#fdf0d5' }, commerce: { bg: '#2f4858', fg: '#fff' },
};
const GENERIC: Partial<Record<PlaceKind, string>> = { gare: 'GARE', essence: 'STATION-SERVICE', hotel: 'HÔTEL', banque: 'BANQUE', boulangerie: 'BOULANGERIE', cafe: 'CAFÉ', restaurant: 'RESTAURANT', commerce: 'BOUTIQUE' };
/** De l'autre côté de la frontière, les enseignes sont en allemand. */
const SIGN_DE: Partial<Record<PlaceKind, string>> = { mairie: 'RATHAUS', pompiers: 'FEUERWEHR', police: 'POLIZEI', gendarmerie: 'POLIZEI', pharmacie: 'APOTHEKE', ecole: 'SCHULE' };
const GENERIC_DE: Partial<Record<PlaceKind, string>> = { gare: 'BAHNHOF', essence: 'TANKSTELLE', hotel: 'HOTEL', banque: 'BANK', boulangerie: 'BÄCKEREI', cafe: 'CAFÉ', restaurant: 'RESTAURANT', commerce: 'GESCHÄFT' };
const SHOPS = new Set<PlaceKind>(['pharmacie', 'banque', 'boulangerie', 'cafe', 'restaurant', 'commerce', 'hotel']);

const WALLS = ['#f0e6d2', '#e8d8b8', '#f4efe4', '#ddc9a5', '#ead0b0', '#e6e0d4', '#d9c3a2', '#efdcc4', '#d8d6cf'];
const WALLS_ALSACE = ['#f6efe0', '#f0d9a8', '#e9b99a', '#cfdcc9', '#e8c879', '#f4e4cf', '#c9d8e2', '#dfa48c'];
/** Maisons récentes : enduits blancs, crème ou gris clair. */
const WALLS_NEW = ['#f6f1e6', '#f0e0c0', '#ecebe8', '#f8f5ee', '#e8d3b0', '#d9d4cb', '#f3e6cb', '#ead9c4'];
const TILES = ['#a5674f', '#935641', '#ad7659', '#844b3c', '#9a6852', '#7b4d40'];
const SLATE = ['#5a5f66', '#6b5a50', '#4d5157', '#7a4d3e', '#5f646b'];

/** Ce qui dépasse du mur, par sorte d'étage : mêmes mesures que la planche des façades. */
const SHUT = ['#7a4f33', '#7a4f33', '#5c7a68', '#7a4f33', '#8f8a80', '#5c7a68', '#7a4f33', '#6d7f92'], SHUT2 = ['#3f6b4d', '#8a3a2c'];
const RELIEF: Record<number, { win: (bay: number) => [number, number, number]; door?: number; shut?: string[]; rail?: boolean; band?: boolean }> = {
  [ROW.houseG]: { win: () => [1.15, 0.95, 1.3], door: 1, shut: SHUT }, [ROW.houseU]: { win: () => [1.05, 0.85, 1.35], shut: SHUT },
  [ROW.timberG]: { win: () => [1.05, 0.95, 1.2], door: 1, shut: SHUT2 }, [ROW.timberU]: { win: () => [1, 0.95, 1.2], shut: SHUT2 },
  [ROW.flatG]: { win: () => [1.4, 0.9, 1.35], door: 2 }, [ROW.flatU]: { win: (b) => (b % 2 ? [1.9, 0.25, 2.1] : [1.2, 0.9, 1.35]), rail: true, band: true },
  [ROW.stoneG]: { win: () => [1.25, 0.8, 1.75], door: 1 }, [ROW.stoneU]: { win: () => [1.2, 0.6, 1.95], band: true },
};

class Mats {
  night = { value: 0 };
  walls: THREE.MeshLambertMaterial; roof: THREE.MeshLambertMaterial; pave: THREE.MeshLambertMaterial; slab: THREE.MeshLambertMaterial; asph: THREE.MeshLambertMaterial;
  over: THREE.MeshLambertMaterial; mark: THREE.MeshLambertMaterial; prop: THREE.MeshLambertMaterial; water: THREE.MeshPhongMaterial;
  glow: THREE.MeshBasicMaterial; pool: THREE.MeshBasicMaterial; halo: THREE.PointsMaterial;
  lights = ['#ff3b30', '#ffb020', '#39e07a'].map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
  tree = [broadleaf(5), broadleaf(12, 1.22), conifer(3)];
  bush = shrub(21);
  disc = new THREE.CircleGeometry(0.105, 14);
  car: THREE.BufferGeometry;
  constructor(readonly flora: THREE.Material, small: boolean) {
    const ground = groundTex(), L = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
    const size = small ? 1024 : 2048;
    this.walls = enrich(L({ map: facades(size, false), emissiveMap: facades(size / 2, true), emissive: '#ffffff', emissiveIntensity: 0 }), 'wall', { glass: true }) as THREE.MeshLambertMaterial;
    this.roof = enrich(L({ map: tilesTex(), side: THREE.DoubleSide }), 'tile') as THREE.MeshLambertMaterial;
    const lay = (f: number) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
    this.pave = enrich(L({ map: paveTex(), ...lay(-1) }), 'pave', { flat: true }) as THREE.MeshLambertMaterial;
    this.slab = enrich(L({ map: paveTex(), ...lay(-3) }), 'pave', { flat: true }) as THREE.MeshLambertMaterial; // dalles posées sur la route du parcours
    this.asph = enrich(L({ map: ground, ...lay(-1.6) }), 'road', { flat: true }) as THREE.MeshLambertMaterial;
    this.over = enrich(L({ map: ground, ...lay(-3) }), 'road', { flat: true, worn: ['vMapUv.x - 1.0', 'vMapUv.y * 3.0'] }) as THREE.MeshLambertMaterial;
    this.mark = lamplit(L({ ...lay(-4.5) }));
    this.prop = lamplit(L({ side: THREE.DoubleSide }));
    this.water = new THREE.MeshPhongMaterial({ color: '#5d8ea6', specular: '#cfe6f2', shininess: 70, vertexColors: false });
    this.glow = new THREE.MeshBasicMaterial({ color: '#fff3d6' });
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,205,130,.55)'); g.addColorStop(1, 'rgba(255,190,100,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.pool = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...lay(-6) });
    const hc = document.createElement('canvas'); hc.width = hc.height = 64; // halo : cœur vif, bord qui se perd dans la nuit
    { const h = hc.getContext('2d')!, r = h.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [t, a] of [[0, 1], [0.08, 0.55], [0.2, 0.2], [0.45, 0.06], [0.75, 0.012], [1, 0]]) r.addColorStop(t, `rgba(255,214,160,${a})`); h.fillStyle = r; h.fillRect(0, 0, 64, 64); }
    this.halo = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(hc), toneMapped: false, size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const b = new Buf();
    b.color('#ffffff').box(0, 0.32, 0, 0.86, 0.52, 2.05); b.color('#2a333c').box(0, 0.84, -0.15, 0.74, 0.46, 1.1); b.color('#f4f4f4').box(0, 1.3, -0.15, 0.7, 0.05, 0.95);
    b.color('#16181a'); for (const [a, d] of [[-0.8, 1.25], [0.8, 1.25], [-0.8, -1.25], [0.8, -1.25]]) b.box(a, 0, d, 0.1, 0.62, 0.32);
    b.color('#c92a2a').box(-0.62, 0.6, -2.06, 0.16, 0.13, 0.02); b.box(0.62, 0.6, -2.06, 0.16, 0.13, 0.02);
    this.car = b.mesh(this.prop)!.geometry;
  }
}

interface Monument { x: number; z: number; r: number; any?: number; box?: number[] }
/** Ce point est-il dans l'emprise du monument ? */
function boxed(m: Monument, px: number, pz: number) {
  if (!m.box) return false;
  const [a, b, u0, u1, v0, v1] = m.box, x = px - m.x, z = pz - m.z, u = x * a + z * b, v = z * a - x * b;
  return u > u0 && u < u1 && v > v0 && v < v1;
}

/** Contour sans ses petits décrochements (contreforts, gouttières, marches) : sinon chaque bout de mur est trop court pour une fenêtre. */
function plain(p: number[], tol: number): number[] {
  const n = p.length / 2; if (n < 7) return p;
  let far = 0, fd = 0; for (let i = 1; i < n; i++) { const d = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const out: number[] = [], X = (i: number) => p[(i % n) * 2], Z = (i: number) => p[(i % n) * 2 + 1];
  const cut = (a: number, b: number) => {
    const dx = X(b) - X(a), dz = Z(b) - Z(a), l = Math.hypot(dx, dz) || 1; let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((X(i) - X(a)) * dz - (Z(i) - Z(a)) * dx) / l; if (d > md) { md = d; m = i; } }
    if (m < 0) { out.push(X(a), Z(a)); return; }
    cut(a, m); cut(m, b);
  };
  cut(0, far); cut(far, n);
  return out.length >= 6 ? out : p;
}
export class Town {
  readonly group = new THREE.Group();
  private cells = new Map<number, Cell>();
  private live = new Set<Cell>();
  private mats: Mats;
  private seen = new Set<number>();
  /** le long de la route : façade la plus proche de chaque côté, densité de maisons, agglomération */
  private front: [Float32Array, Float32Array];
  /** immeubles de ville : le trottoir va jusqu'à leur pied */
  private tall: [Uint8Array, Uint8Array];
  private dens: Float32Array;
  urban: Uint8Array;
  private covered: Uint8Array;
  /** débouchés de rues (trottoir coupé), par côté et tous les 2 m */
  private gaps: [Uint8Array, Uint8Array];
  /** maisons récentes (+) ou anciennes (-) au bord de la route, par point */
  private fresh: Int8Array;
  /** importance de la voie suivie : 0 inconnue, 1 rue ou desserte, 2 grande route */
  private rank: Uint8Array;
  /** hors des rues bordées de maisons : 1 allée stabilisée, 2 allée ou petite rue goudronnée, sans lignes peintes */
  plain: Uint8Array;
  private towns: { name: string; x: number; z: number; de: boolean }[] = [];
  /** noms de rues : celui de la rue suivie en chaque point, plaques à poser aux carrefours et au début de chaque rue */
  private own: (string | undefined)[];
  private corners = new Map<number, { d: number; sg: number; name: string }[]>();
  private starts = new Map<number, string>();
  private cols: { i: number; name: string; ele: number }[] = [];
  private home?: { d: number; i: number; sg: number; b?: Bld };
  private signals: { mesh: THREE.Mesh; d: number; x: number; z: number; cell: Cell; phase: number; heads: { p: THREE.Vector3[]; m: THREE.Mesh }[] }[] = [];
  private t = 0;
  private sortT = 0;
  /** bâtiments par premier point de contour (dm), pour les couleurs de façade qui arrivent après coup */
  private byCorner = new Map<string, Bld>();
  /** route dont les abords ont été relevés au laser */
  private scanned: Uint8Array;
  private want: Cell[] = [];
  private night = false;
  private detail = 1;
  private lakes: THREE.Mesh[] = [];
  private sx: number;
  /** places pavées, allées de parc et rues piétonnes sous le parcours */
  private soil: ReturnType<typeof soilAt>[] = [];
  count = 0;

  constructor(private g: TownGround, small: boolean) {
    this.mats = new Mats(g.floraMat, small);
    g.drape?.(this.mats.roof);
    // pluie et neige : posées une fois sur les matières communes, elles valent pour tous les carrés
    for (const k of ['over', 'asph', 'slab'] as const) weatherize(this.mats[k], true);
    for (const k of ['roof', 'pave', 'walls', 'prop'] as const) weatherize(this.mats[k]);
    this.front = [new Float32Array(g.n).fill(99), new Float32Array(g.n).fill(99)]; this.tall = [new Uint8Array(g.n), new Uint8Array(g.n)];
    this.dens = new Float32Array(g.n); this.urban = new Uint8Array(g.n); this.covered = new Uint8Array(g.n);
    this.scanned = new Uint8Array(g.n); this.fresh = new Int8Array(g.n); this.rank = new Uint8Array(g.n); this.plain = new Uint8Array(g.n);
    const m = Math.ceil((g.n * g.step) / 2) + 2;
    this.own = new Array<string | undefined>(g.n);
    this.gaps = [new Uint8Array(m), new Uint8Array(m)];
    this.sx = kxAt(g.lat);
    for (let i = 0; i < g.n; i++) { const s = g.sample(i); this.soil.push(soilAt(g.lat - s.z / KZ, g.lon + s.x / this.sx)); }
  }

  /** Force des taches de lumière sous les lampadaires. */
  /** Les lampadaires les plus proches d'un point ; le dernier s'éteint en douceur avant de céder sa place. */
  lampsNear(x: number, z: number, out: THREE.Vector4[]) {
    const near: { p: V3; d: number }[] = [];
    for (const c of this.live) for (const p of c.lamps ?? []) { const d = Math.hypot(p[0] - x, p[2] - z); if (d < 110) near.push({ p, d }); }
    near.sort((a, b) => a.d - b.d);
    const end = Math.min(110, near[out.length]?.d ?? 110);
    out.forEach((v, i) => { const n = near[i]; if (n) v.set(n.p[0], n.p[1], n.p[2], Math.min(1, (end - n.d) / 14)); else v.set(0, 0, 0, 0); });
  }
  halo(k: number) { this.mats.pool.color.setScalar(k); }
  private cell(k: number) {
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { ix: Math.floor(k / 65536) - 32768, iz: (k % 65536) - 32768, b: [], over: [], w: [], a: [], l: [], s: [], road: [] }));
    return c;
  }
  private overlap(x0: number, x1: number, z0: number, z1: number, f: (c: Cell) => void) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) f(this.cell((i + 32768) * 65536 + j + 32768));
  }

  /** Ajoute des données ; renvoie vrai pour les points de route désormais couverts. */
  add(D: RealData) {
    const g = this.g, X0 = (D.lon - g.lon) * this.sx, sx = this.sx / kxAt(D.lat) / 10, Z0 = -(D.lat - g.lat) * KZ;
    const dec = (r: number[]) => { const o = new Array<number>(r.length); let a = 0, b = 0; for (let i = 0; i < r.length; i += 2) { a += r[i]; b += r[i + 1]; o[i] = X0 + a * sx; o[i + 1] = Z0 - b / 10; } return o; };
    const pt = (x: number, y: number): [number, number] => [X0 + x * sx, Z0 - y / 10];
    const from = Math.floor((D.from ?? 0) / g.step), to = D.to === undefined ? g.n - 1 : Math.min(g.n - 1, Math.ceil(D.to / g.step));
    for (let i = from; i <= to; i++) { this.covered[i] = 1; if (D.scan) this.scanned[i] = 1; }
    // deux morceaux voisins contiennent les mêmes objets à leur frontière
    const once = (tag: number, x: number, z: number) => { const k = ((Math.round(x * 2) + 2 ** 20) * 2 ** 21 + Math.round(z * 2) + 2 ** 20) * 8 + tag; if (this.seen.has(k)) return false; this.seen.add(k); return true; };
    const touched = new Set<Cell>(), de = D.land === 'de';

    const known = this.known;
    const fresh: Bld[] = [];
    for (const [k, hd, roof, rc, wc, ring, rise, fl, st, ang, tw, cloud] of D.b) {
      let pts = plain(dec(ring), 0.75);
      if (pts.length < 6) continue;
      let area = areaOf(pts);
      if (area < 0) { const r: number[] = []; for (let i = pts.length - 2; i >= 0; i -= 2) r.push(pts[i], pts[i + 1]); pts = r; area = -area; }
      if (area < 6 || area > 60000) continue;
      let cx = 0, cz = 0; for (let i = 0; i < pts.length; i += 2) { cx += pts[i]; cz += pts[i + 1]; } cx /= pts.length / 2; cz /= pts.length / 2;
      if (known.some((m) => boxed(m, cx, cz))) continue;
      if (known.some((m) => (k === 'c' || (m.any !== undefined && area >= m.any)) && Math.hypot(m.x - cx, m.z - cz) < m.r)) continue; // monument dessiné à la main
      if (!once(0, cx, cz)) continue;
      const n = g.near(cx, cz);
      if (!n) continue;
      // écart à la route, le long des murs
      let min = 1e9, sides = 0;
      const probes: Near[] = [];
      if (Math.abs(n.o) < 60 + Math.sqrt(area)) for (let i = 0; i < pts.length; i += 2) {
        const j = (i + 2) % pts.length, len = Math.hypot(pts[j] - pts[i], pts[j + 1] - pts[i + 1]), m = Math.max(1, Math.ceil(len / 4));
        for (let q = 0; q < m; q++) { const p = g.near(pts[i] + ((pts[j] - pts[i]) * q) / m, pts[i + 1] + ((pts[j + 1] - pts[i + 1]) * q) / m); if (!p) continue; probes.push(p); sides |= p.o > 0 ? 1 : 2; min = Math.min(min, Math.abs(p.o)); }
      } else min = Math.abs(n.o);
      if (min < 4.4) { // la trace et la carte ne tombent pas toujours juste : on dégage la chaussée
        const push = 4.4 - min;
        if (push > 3.2 || (sides === 3 && min < 2)) continue;
        const sg = Math.sign(n.o) || 1, dx = -n.dirZ * sg * push, dz = n.dirX * sg * push;
        for (let i = 0; i < pts.length; i += 2) { pts[i] += dx; pts[i + 1] += dz; }
        cx += dx; cz += dz; min = 4.4;
        for (const p of probes) p.o += sg * push;
      }
      for (const p of probes) { const f = this.front[p.o > 0 ? 1 : 0], a = Math.abs(p.o); if (a < f[p.i]) { f[p.i] = a; this.tall[p.o > 0 ? 1 : 0][p.i] = hd > 105 && area > 60 ? 1 : 0; } }
      if (area > 35 && min < 32) this.dens[n.i]++;
      const b: Bld = { k: String(k || ''), h: hd / 10, roof, rc, wc, pts, area, cx, cz, n, min, seed: Math.abs(cx * 3.7 + cz * 1.3) % 9973, rise: rise === undefined ? undefined : rise / 10, fl, st, ang: ang === undefined || ang === null ? undefined : (ang * Math.PI) / 180,
        tw: tw ? { x: X0 + tw[0] * sx, z: Z0 + tw[1] / 10, h: tw[2] / 10 } : undefined, cloud, ox: X0, oz: Z0 };
      fresh.push(b); this.byCorner.set(`${ring[0]},${ring[1]}`, b);
      if (de && !b.st && (!k || k === 'h' || k === 'a') && rnd(b.seed + 90) < 0.8) b.st = STYLE.modern; // en Sarre : enduit lisse et volets roulants, rarement des volets battants
      const c = this.cell(key(cx, cz)); c.b.push(b); touched.add(c);
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); z0 = Math.min(z0, pts[i + 1]); z1 = Math.max(z1, pts[i + 1]); }
      this.overlap(x0, x1, z0, z1, (q) => { q.over.push(b); q.occ = undefined; });
    }

    for (const b of fresh) {
      if (b.min > 32 || b.area < 45 || (b.k && b.k !== 'h' && b.k !== 'a')) continue;
      for (let i = Math.max(0, b.n.i - 3); i <= Math.min(g.n - 1, b.n.i + 3); i++) this.fresh[i] = Math.max(-100, Math.min(100, this.fresh[i] + (b.st === STYLE.modern ? 1 : -1)));
      this.garage(b);
    }
    for (const [k, ring] of D.f ?? []) {
      const r = dec(ring), R = rect(r), n = g.near(R.cx, R.cz); if (!n || !once(7, R.cx, R.cz)) continue;
      const c = this.cell(key(R.cx, R.cz)); c.s.push({ k, x: R.cx, z: R.cz, n, ring: r }); touched.add(c);
    }

    const water: Area[] = [];
    for (const [k, name, ring] of D.w) this.way(k, name, dec(ring), once, touched);
    for (const [k0, ...rs] of D.a) {
      const k = k0 === AREA.pine || k0 === AREA.mixed ? AREA.forest : k0;
      const rings = rs.map(dec).filter((r) => r.length >= 6);
      if (!rings.length || !once(2, rings[0][0] + rings[0][2], rings[0][1] + areaOf(rings[0]) * 0.01)) continue;
      const a: Area = { k, con: k0 === AREA.pine ? 0.92 : k0 === AREA.mixed ? 0.5 : undefined, rings, size: Math.abs(areaOf(rings[0])), x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
      for (let i = 0; i < rings[0].length; i += 2) { a.x0 = Math.min(a.x0, rings[0][i]); a.x1 = Math.max(a.x1, rings[0][i]); a.z0 = Math.min(a.z0, rings[0][i + 1]); a.z1 = Math.max(a.z1, rings[0][i + 1]); }
      if (k === AREA.water) water.push(a);
      this.overlap(a.x0, a.x1, a.z0, a.z1, (c) => { c.a.push(a); c.a.sort((p, q) => p.size - q.size); touched.add(c); });
    }
    // lacs et étangs : posés une fois pour toutes, à la hauteur de leurs rives
    const lakes = new Buf();
    for (const a of water) {
      const r = a.rings[0], hs: number[] = [];
      for (let i = 0; i < r.length; i += 2) hs.push(g.y(r[i], r[i + 1]));
      hs.sort((p, q) => p - q);
      let y = hs[Math.floor(hs.length * 0.25)] + 0.05;
      // là où le parcours la franchit, l'eau reste sous le pont
      for (let i = 0; i < g.n; i++) { const p = g.sample(i); if (p.y - 1.1 < y && p.x > a.x0 && p.x < a.x1 && p.z > a.z0 && p.z < a.z1 && inArea(a, p.x, p.z)) y = p.y - 1.1; }
      a.y = y;
      lakes.poly(r, () => y);
    }
    const lake = lakes.mesh(this.mats.water);
    if (lake) { this.group.add(lake); this.lakes.push(lake); }
    for (const [k, ring] of D.l) {
      const pts = dec(ring);
      if (pts.length < 4 || !once(3, pts[0] + pts[2], pts[1] + pts[3])) continue;
      // découpée par carré
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const len = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]), m = Math.max(1, Math.ceil(len / (k === 'treerow' ? 9 : 7)));
        for (let q = 0; q < m; q++) {
          const f = (t: number, o: number) => pts[i + o] + (pts[i + 2 + o] - pts[i + o]) * t;
          const s = [f(q / m, 0), f(q / m, 1), f((q + 1) / m, 0), f((q + 1) / m, 1)], c = this.cell(key((s[0] + s[2]) / 2, (s[1] + s[3]) / 2));
          c.l.push({ k, pts: s }); touched.add(c);
        }
      }
    }
    for (const [k, x, y, high] of D.n) {
      const [px, pz] = pt(x, y);
      if (!once(k === 'traffic_signals' ? 5 : 4, px, pz) || (k === 'tree' && noTree(g.lat - pz / KZ, g.lon + px / this.sx))) continue;
      const n = g.near(px, pz); if (!n) continue;
      const c = this.cell(key(px, pz)); c.s.push({ k, x: px, z: pz, n, h: high ? high / 10 : undefined }); touched.add(c);
    }
    for (const [k, name, x, y] of D.p) {
      const [px, pz] = pt(x, y);
      if (!once(6, px, pz)) continue;
      // commerce ou service : rattaché au bâtiment le plus proche
      let best: Bld | undefined, bd = k === 'mairie' || k === 'gare' ? 45 : 22;
      for (const b of this.around(px, pz)) {
        if (b.role || b.area < 30 || b.k === 'd' || b.k === 'c') continue;
        let d = inside(b.pts, px, pz) ? 0 : Math.hypot(b.cx - px, b.cz - pz) - Math.sqrt(b.area) / 2;
        if ((k === 'pompiers' && b.k === 'f') || (k === 'gare' && b.k === 'g') || (k === 'mairie' && b.k === 'p')) d -= 25;
        if (d < bd) { bd = d; best = b; }
      }
      if (best) { best.role = k; best.name = name; best.de = de; }
      else if (k === 'essence') { const n = g.near(px, pz); if (n && Math.abs(n.o) > 13) { const c = this.cell(key(px, pz)); c.s.push({ k: 'essence', x: px, z: pz, n, name: name || (de ? 'TANKSTELLE' : '') }); touched.add(c); } }
    }
    for (const [name, x, y] of D.t) { const [px, pz] = pt(x, y); if (!this.towns.some((t) => t.name === name)) this.towns.push({ name, x: px, z: pz, de }); }

    for (const [name, ele, x, y] of D.c ?? []) {
      const [px, pz] = pt(x, y);
      let i = 0, bd = 1e9;
      for (let q = 0; q < g.n; q++) { const s = g.sample(q), d = Math.hypot(s.x - px, s.z - pz); if (d < bd - 1) { bd = d; i = q; } }
      if (bd > 140 || this.cols.some((c) => c.name === name)) continue;
      i = Math.max(2, Math.min(g.n - 3, i));
      this.cols.push({ i: g.twin[i] >= 0 ? g.twin[i] : i, name, ele });
    }
    this.zones(); this.streets(); this.findHome();
    for (let i = from; i <= to; i++) { const s = g.sample(i), c = this.cell(key(s.x, s.z)); if (!c.road.includes(i)) c.road.push(i); touched.add(c); }
    for (const c of touched) { c.occ = undefined; if (c.group) c.dirty = true; }
    this.sortT = 0;
  }
  /** Côté du bâtiment tourné vers la route, ou -1. */
  private face(b: Bld) {
    const p = b.pts, n = p.length / 2, m = this.g.at(b.n.d), D = Math.hypot(m.x - b.cx, m.z - b.cz) || 1;
    let fe = -1, fs = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz); if (l < 2.2) continue;
      const f = Math.max(0, ((dz / l) * (m.x - b.cx) - (dx / l) * (m.z - b.cz)) / D) * Math.min(l, 12);
      if (f > fs) { fs = f; fe = i; }
    }
    return fe;
  }
  /** Maison récente au bord de la route : une travée de la façade devient une porte de garage, et le trottoir s'abaisse devant. */
  private garage(b: Bld) {
    if (b.st !== STYLE.modern || b.k === 'a' || b.role || b.home || b.area < 62 || b.area > 380 || b.min < 5.4 || b.min > 28 || rnd(b.seed + 60) > 0.88) return;
    const i = this.face(b); if (i < 0) return;
    const p = b.pts, j = (i + 1) % (p.length / 2), ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, l = Math.hypot(dx, dz), bays = Math.round(l / BAY); if (bays < 2) return;
    const nx = dz / l, nz = -dx / l, k0 = Math.floor(rnd(b.seed + i * 7) * BAYS), end = rnd(b.seed + 61) < 0.5 ? [0, bays - 1] : [bays - 1, 0];
    const q = end.find((e) => (k0 + e) % 4 !== 1); if (q === undefined) return;
    const t = ((q + 0.5) * l) / bays, x = ax + (dx * t) / l, z = az + (dz * t) / l, n = this.g.near(x, z); if (!n) return;
    const sg = Math.sign(n.o) || 1, out = (nx * n.dirZ - nz * n.dirX) * sg, s = sg > 0 ? 1 : 0; // part de la sortie dirigée vers la route
    if (out < 0.8 || Math.abs(n.o) < 6 || this.front[s][n.i] < Math.abs(n.o) - 3) return;
    const go = (Math.abs(n.o) - HALF) / out, e = this.g.near(x + nx * go, z + nz * go); if (!e || Math.abs(Math.abs(e.o) - HALF) > 2.5) return;
    b.gar = { x, z, nx, nz, w: Math.min(1.35, (l / bays) * 0.44) };
    const gp = this.gaps[s]; for (let d = Math.floor((e.d - 1.6) / 2); d <= Math.floor((e.d + 1.6) / 2); d++) if (d >= 0 && d < gp.length) gp[d] ||= 2;
  }
  /** Genre de surface d'un point sans maisons : 0 route ordinaire, 1 allée stabilisée, 2 promenade goudronnée, 3 petite rue de ville. */
  bare(i: number) {
    const k = this.kindAt(i); if (k) return k;
    // un bout de route entre deux morceaux d'allée (petit pont, traversée) reste une allée
    let a = 0, b = 0;
    for (let q = 1; q <= 14 && !a; q++) a = this.kindAt(i - q);
    if (a) for (let q = 1; q <= 14 && !b; q++) b = this.kindAt(i + q);
    return a && b ? Math.min(a, b) : 0;
  }
  private kindAt(i: number) {
    for (let q = 0; q < 13; q++) for (const j of [i - q, i + q]) {
      if (this.rank[j] === 2) return 0;
      if (this.rank[j] === 1) { for (let e = i - 6; e <= i + 6; e++) if (Math.min(this.front[0][e] ?? 99, this.front[1][e] ?? 99) < 60) return 3; return 0; }
      if (this.plain[j]) return this.plain[j];
    }
    return 0;
  }
  private *around(x: number, z: number) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = this.cells.get(key(x + i * CELL, z + j * CELL)); if (c) yield* c.b; }
  }

  /** Couleurs de façade trouvées dans les photos de rue : les carrés concernés sont redessinés. */
  paint(D: RealData) {
    for (const [x, y, hue] of D.tint ?? []) {
      const b = this.byCorner.get(`${x},${y}`); if (!b || b.wc === hue) continue;
      b.wc = hue; const c = this.cell(((Math.floor(b.cx / CELL) + 32768) * 65536) + Math.floor(b.cz / CELL) + 32768);
      if (c.group) c.dirty = true; else c.job = undefined;
    }
  }

  /** Découpe une voie en morceaux de 6 m ; celle du parcours est déjà dessinée, on la saute. */
  private way(k: number, name: string | 0, p: number[], once: (t: number, x: number, z: number) => boolean, touched: Set<Cell>) {
    if (p.length < 4) return;
    const w = [3.4, 5.4, 6.6, 2.6, 1.8, 3][k] ?? 4, q: number[] = [p[0], p[1]];
    for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], len = Math.hypot(p[i] - ax, p[i + 1] - az), m = Math.max(1, Math.round(len / 6)); for (let j = 1; j <= m; j++) q.push(ax + ((p[i] - ax) * j) / m, az + ((p[i + 1] - az) * j) / m); }
    const n = q.length / 2, nx: number[] = [], nz: number[] = [];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = q[b * 2] - q[a * 2], dz = q[b * 2 + 1] - q[a * 2 + 1], l = Math.hypot(dx, dz) || 1; nx.push(-dz / l); nz.push(dx / l); }
    let s = 0;
    for (let i = 0; i + 1 < n; i++) {
      const ax = q[i * 2], az = q[i * 2 + 1], bx = q[i * 2 + 2], bz = q[i * 2 + 3], mx = (ax + bx) / 2, mz = (az + bz) / 2, len = Math.hypot(bx - ax, bz - az) || 1;
      s += len;
      if (!once(1, mx, mz)) continue;
      const r = this.g.near(mx, mz);
      if (!r) continue;
      const ao = Math.abs(r.o), par = Math.abs(((bx - ax) * r.dirX + (bz - az) * r.dirZ) / len);
      if (name && k <= 2 && ao < 4 && par > 0.8) this.own[r.i] = name;
      if (k <= 2 && ao < 4 && par > 0.8) this.rank[r.i] = Math.max(this.rank[r.i], k === 2 ? 2 : 1);
      if ((k === 3 || k === 4) && ao < 5 && par > 0.8 && !this.rank[r.i]) this.plain[r.i] = k === 3 ? 1 : 2;
      // au-delà du départ ou de l'arrivée, la rue continue : elle n'est plus recouverte par la route du parcours
      const tip = r.i < 2 ? 0 : r.i > this.g.n - 3 ? this.g.n - 1 : -1, end = tip < 0 ? undefined : this.g.sample(tip), past = end && ((mx - end.x) * end.dirX + (mz - end.z) * end.dirZ) * (tip ? 1 : -1) > -4;
      const below = par < 0.8 && !!this.g.deck?.(r.i); // elle passe sous le pont du parcours
      if (!past && !below) if ((ao < 7 && par > 0.8 && k !== 5) || (ao < 2.4 && k !== 5) || (k === 4 && ao < 9)) continue; // la route du parcours, ou son propre trottoir
      if (!below && name && k <= 2 && ao < 8 && par < 0.8) this.corner(r, name, w);
      if (!below && ao < 8 && k !== 4) for (const e of [[ax, az], [bx, bz], [mx, mz]]) {
        const u = this.g.near(e[0], e[1]);
        if (!u || Math.abs(u.o) < 1.2) continue;
        const gp = this.gaps[u.o > 0 ? 1 : 0], h = w / 2 + 1.2;
        for (let d = Math.floor((u.d - h) / 2); d <= Math.ceil((u.d + h) / 2); d++) if (d >= 0 && d < gp.length) gp[d] = 1;
      }
      const c = this.cell(key(mx, mz));
      c.w.push({ k, ax, az, bx, bz, nax: nx[i], naz: nz[i], nbx: nx[i + 1], nbz: nz[i + 1], w, s }); touched.add(c);
    }
  }

  /** Rue qui débouche sur le parcours : sa plaque ira au coin, juste après le carrefour. */
  private corner(r: Near, name: string, w: number) {
    let { i, d } = r, sg = Math.sign(r.o) || 1;
    const t = this.g.twin[i];
    if (t >= 0) { const a = this.g.sample(i), b = this.g.sample(t); if (a.dirX * b.dirX + a.dirZ * b.dirZ < 0) sg = -sg; i = t; d = b.d; }
    for (let q = -6; q <= 6; q++) if (this.corners.get(i + q)?.some((e) => e.name === name || (e.sg === sg && Math.abs(e.d - d) < 25))) return;
    const l = this.corners.get(i) ?? []; l.push({ d: d + w / 2 + 2.2, sg, name }); this.corners.set(i, l);
  }
  /** Plaque au début de chaque rue suivie, puis rappel tous les 500 m. */
  private streets() {
    this.starts.clear();
    let last = '', since = 0;
    for (let i = 0; i < this.g.n; i++) {
      if (!this.urban[i]) { last = ''; continue; }
      const name = this.own[i];
      if (!name || (name === last && (i - since) * this.g.step < 500)) continue;
      let k = 0; for (let q = 1; q <= 9; q++) if (this.own[i + q] === name) k++;
      if (k < 4) continue; // simple carrefour
      if (this.g.twin[i] < 0) this.starts.set(i, name);
      last = name; since = i;
    }
  }
  /** Ma maison (centre du bâtiment) et l'endroit de la route devant elle. */
  homeSpot() { const h = this.home; return h?.b && { x: h.b.cx, z: h.b.cz, d: h.b.n.d }; }
  private findHome() {
    const h = this.g.home;
    if (!h) return;
    const x = (h.lon - this.g.lon) * this.sx, z = -(h.lat - this.g.lat) * KZ, n = this.g.near(x, z);
    if (!n || Math.abs(n.o) > 150 || !this.covered[n.i]) return;
    let b: Bld | undefined, bd = 30;
    for (const e of this.around(x, z)) { if (e.area < 35 || (this.g.home?.look && e.area < 70) || e.k === 'd' || e.k === 'c' || e.role) continue; const d = inside(e.pts, x, z) ? 0 : Math.hypot(e.cx - x, e.cz - z) - Math.sqrt(e.area) / 2; if (d < bd) { bd = d; b = e; } }
    if (this.home?.b) this.home.b.home = false;
    if (b) b.home = true;
    // au départ, le panneau est un peu devant : on le voit avant le premier coup de pédale
    const d = Math.max(12, Math.min((this.g.n - 3) * this.g.step, (b?.n ?? n).d));
    this.home = { d, i: Math.round(d / this.g.step), sg: Math.sign((b?.n ?? n).o) || 1, b };
  }

  /** Traversées d'agglomération : là où les maisons se suivent. */
  private zones() {
    const n = this.g.n, u = this.urban, R = Math.round(48 / this.g.step), was = u.slice();
    let s = 0; for (let i = 0; i < Math.min(R, n); i++) s += this.dens[i];
    for (let i = 0; i < n; i++) { if (i + R < n) s += this.dens[i + R]; if (i - R - 1 >= 0) s -= this.dens[i - R - 1]; u[i] = s >= 4 ? 1 : 0; }
    const runs = (v: number, max: number) => { for (let i = 0; i < n;) { let j = i; while (j < n && u[j] === u[i]) j++; if (u[i] === v && (j - i) * this.g.step < max && i > 0 && j < n) u.fill(1 - v, i, j); i = j; } };
    runs(0, 100); runs(1, 90);
    for (let i = 0; i < n; i++) if (this.soil[i]) u[i] = 1;
    for (let i = 0; i < n; i++) if (this.g.twin[i] >= 0) u[i] = u[this.g.twin[i]];
    for (const c of this.live) if (c.group && c.road.some((i) => u[i] !== was[i])) c.dirty = true;
  }
  /** Place de pierre : rien n'y pousse. */
  stony(i: number) { const s = this.soil[i]; return !!s && !s.park; }
  /** Monuments dessinés à la main, dans le repère du parcours. */
  private monuments?: Monument[];
  private get known() { return (this.monuments ??= KNOWN.map((m) => ({ x: (m.lon - this.g.lon) * this.sx, z: -(m.lat - this.g.lat) * KZ, r: m.clear, any: m.any, box: m.box }))); }
  isCovered(i: number) { return this.covered[i] === 1; }

  /** Nature du sol à cet endroit. */
  area(x: number, z: number) {
    const c = this.cells.get(key(x, z));
    if (c) for (const a of c.a) if (inArea(a, x, z)) { this.con = a.con; return a.k; }
    this.con = undefined;
    return -1;
  }
  /** part de sapins de la dernière surface lue */
  private con?: number;

  /** Niveau de l'eau à cet endroit, s'il y en a. */
  waterAt(x: number, z: number) {
    const c = this.cells.get(key(x, z));
    if (c) for (const a of c.a) if (inArea(a, x, z)) return a.y;
    return undefined;
  }

  /** Emplacement pris par un bâtiment, une rue ou de l'eau (grille de 2,5 m). */
  blocked(x: number, z: number) {
    const c = this.cells.get(key(x, z));
    if (!c) return false;
    const N = 80, S = CELL / N, X = c.ix * CELL, Z = c.iz * CELL;
    if (!c.occ) {
      const o = (c.occ = new Uint8Array(N * N));
      const set = (px: number, pz: number) => { const i = Math.floor((px - X) / S), j = Math.floor((pz - Z) / S); if (i >= 0 && j >= 0 && i < N && j < N) o[j * N + i] = 1; };
      for (const b of c.over) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < b.pts.length; i += 2) { x0 = Math.min(x0, b.pts[i]); x1 = Math.max(x1, b.pts[i]); z0 = Math.min(z0, b.pts[i + 1]); z1 = Math.max(z1, b.pts[i + 1]); set(b.pts[i], b.pts[i + 1]); }
        for (let px = Math.max(X, x0 - S); px <= Math.min(X + CELL, x1 + S); px += S) for (let pz = Math.max(Z, z0 - S); pz <= Math.min(Z + CELL, z1 + S); pz += S) if (inside(b.pts, px, pz)) for (const [a, e] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) set(px + a, pz + e);
      }
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of this.cells.get(key(X + 1 + i * CELL, Z + 1 + j * CELL))?.w ?? []) {
        if (p.ax < X - 9 || p.ax > X + CELL + 9 || p.az < Z - 9 || p.az > Z + CELL + 9) continue;
        const h = p.w / 2 + 0.6; for (let t = 0; t <= 1; t += 0.34) for (let e = -h; e <= h + 0.1; e += Math.max(1, h)) set(p.ax + (p.bx - p.ax) * t + p.nax * e, p.az + (p.bz - p.az) * t + p.naz * e);
      }
      for (const a of c.a) if (a.k === AREA.water || a.k === AREA.paved || a.k === AREA.square) rows(a, X, Z, S, N, (i, j) => { o[j * N + i] = 1; });
    }
    return c.occ[Math.floor((z - Z) / S) * N + Math.floor((x - X) / S)] === 1;
  }

  /** Bord extérieur du trottoir à ce point de la route ; 0 : pas de trottoir. */
  private city(i: number, k: 0 | 1) { const t = this.tall[k]; for (let q = -5; q <= 5; q++) if (t[i + q]) return true; return false; }
  walk(i: number, right: boolean) {
    if (!this.urban[i] || this.soil[i]?.half) return 0;
    const t = this.g.twin[i];
    if (t >= 0) { const a = this.g.sample(i), b = this.g.sample(t); if (a.dirX * b.dirX + a.dirZ * b.dirZ < 0) right = !right; i = t; }
    const f = this.front[right ? 1 : 0], m = Math.min(f[i], f[Math.max(0, i - 1)], f[Math.min(this.g.n - 1, i + 1)]);
    return m < (this.g.rich && this.city(i, right ? 1 : 0) ? 17 : 7.5) ? m + 0.25 : this.soil[i] ? 7.8 : 5.4; // pavé jusqu'aux façades quand elles sont proches, comme les usoirs lorrains
  }

  setNight(time: string) {
    const on = (this.night = time === 'night');
    this.mats.walls.emissiveIntensity = on ? 0.95 : time === 'evening' ? 0.5 : 0;
    this.mats.water.color.set(on ? '#16222e' : '#5d8ea6'); this.mats.water.specular.set(on ? '#33414e' : '#cfe6f2');
    this.mats.glow.color.set(on ? '#ffd9a0' : '#e9e6da');
    for (const c of this.live) c.group?.traverse((o) => { if (o.userData.night) o.visible = on; });
  }

  /** Un petit échantillon de chaque matière : prépare la carte graphique avant que les rues n'apparaissent. */
  samples() {
    const G = new THREE.Group(), M = this.mats, b = new Buf(), c = new THREE.Color('#fff');
    b.color('#ffffff').box(0, 0, 0, 0.1, 0.1, 0.1);
    for (const m of [M.walls, M.roof, M.pave, M.slab, M.asph, M.over, M.mark, M.prop, M.water, M.glow, M.pool, M.lights[0]]) G.add(new THREE.Mesh(b.mesh(m)!.geometry, m));
    G.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)), M.halo));
    for (const [g, m] of [[M.tree[0], M.flora], [M.bush, M.flora], [M.car, M.prop]] as const) { const e = new THREE.InstancedMesh(g, m, 1); e.setColorAt(0, c); G.add(e); }
    return G;
  }
  /** faux tant que la carte graphique prépare les matières : on ne construit pas encore */
  ready = true;
  /** des carrés attendent d'être construits autour du cycliste */
  get busy() { return !this.ready || this.want.length > 0; }

  /** À chaque image : construit ce qui approche, retire ce qui est loin, fait vivre les feux. */
  step(x: number, z: number, reach: number, dt: number, ms: number) {
    this.t += dt; this.sortT -= dt;
    const dist = (c: Cell) => Math.hypot((c.ix + 0.5) * CELL - x, (c.iz + 0.5) * CELL - z);
    if (this.sortT <= 0) {
      this.sortT = 0.5;
      const R = Math.ceil(reach / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), w: [Cell, number][] = [];
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
        const c = this.cells.get((cx + i + 32768) * 65536 + cz + j + 32768);
        if (c && dist(c) < reach + 100 && (!c.group || c.dirty)) w.push([c, dist(c)]);
      }
      this.want = w.sort((a, b) => a[1] - b[1]).map((e) => e[0]);
      for (const c of [...this.live]) if (dist(c) > reach + 420) this.drop(c);
    }
    const end = performance.now() + ms;
    while (this.ready && this.want.length && performance.now() < end) {
      const c = this.want[0];
      c.job ??= this.build(c);
      this.live.add(c);
      if (c.job.next().done) { c.job = undefined; this.want.shift(); }
    }
    // feux : ils tournent, et passent au vert quand tu approches (on ne coupe pas ton effort)
    for (const s of this.signals) {
      const gap = Math.hypot(s.x - x, s.z - z), t = (this.t + s.phase) % 26;
      const k = gap < 75 ? 2 : t < 12 ? 0 : t < 23 ? 2 : 1;
      for (const h of s.heads) if (h.m.material !== this.mats.lights[k]) { h.m.material = this.mats.lights[k]; h.m.position.copy(h.p[k]); }
    }
  }
  private drop(c: Cell) {
    c.job = undefined;
    if (c.group) this.clear(c.group);
    c.group = undefined; c.dirty = false;
    this.live.delete(c);
    this.signals = this.signals.filter((s) => s.cell !== c);
  }
  private clear(g: THREE.Group) {
    const m = this.mats, keep = new Set<THREE.BufferGeometry>([...m.tree, m.bush, m.disc, m.car]);
    g.traverse((o) => { const e = o as THREE.Mesh; if (!e.isMesh) return; if (!keep.has(e.geometry)) e.geometry.dispose(); if ((e as THREE.InstancedMesh).isInstancedMesh) (e as THREE.InstancedMesh).dispose(); if (e.userData.own) { const q = e.material as THREE.MeshLambertMaterial; q.map?.dispose(); q.dispose(); } });
    this.group.remove(g);
  }
  dispose() { for (const c of [...this.live]) this.drop(c); for (const l of this.lakes) l.geometry.dispose(); this.group.removeFromParent(); for (const m of Object.values(this.mats)) if (m instanceof THREE.Material && m !== this.mats.flora) { (m as THREE.MeshLambertMaterial).map?.dispose(); m.dispose(); } }

  // ---------- Construction d'un carré, par petites étapes ----------

  private *build(c: Cell): Generator<void> {
    const G = new THREE.Group(), g = this.g, M = this.mats;
    const trim = new Buf(), walls = new Buf(), roof = new Buf(), pave = new Buf(), slab = new Buf(), asph = new Buf(), over = new Buf(), mark = new Buf(), prop = new Buf(), glow = new Buf(), pool = new Buf(), water = new Buf();
    const labels: Label[] = [];
    const at = (s: { x: number; y: number; z: number; dirX: number; dirZ: number }, o: number, up: number): V3 => [s.x - s.dirZ * o, s.y + up, s.z + s.dirX * o];
    let trees: Tree[] = [], bushes: { x: number; z: number; s: number; y?: number }[] = [], cars: { x: number; z: number; a: number; o: number }[] = [];
    const hedge = (x: number, z: number, ux: number, uz: number, len: number, y: number, h: number, w: number, sh: number, leafy = true) => {
      const rich = this.g.rich && leafy;
      prop.color(rich ? '#33451f' : '#66853f', sh).box(x + (ux * len) / 2, y, z + (uz * len) / 2, len / 2 + (rich ? 0 : 0.15), h - (rich ? 0.22 : 0), rich ? w * 0.62 : w, ux, uz);
      if (!leafy) return;
      if (!rich) { for (let q = 0; q < len; q += 1.4) bushes.push({ x: x + ux * q, z: z + uz * q, s: 0.7, y: y + h * 0.36 }); return; }
      // de vraies feuilles sur toute la haie, taillée droit
      for (let q = 0.2; q < len; q += 0.62) for (const t of [0.12, 0.55]) { const o = (rnd(x + q * 7 + t) - 0.5) * w * 0.7; bushes.push({ x: x + ux * q - uz * o, z: z + uz * q + ux * o, s: 0.5 + rnd(z + q) * 0.12, y: y + h * t }); }
    };
    const heads: { d: number; x: number; z: number; p: THREE.Vector3[]; rot: number }[] = [];
    const gy = (x: number, z: number, n?: Near) => g.y(x, z, n);
    // limite de l'Alsace : la Moselle avance vers l'est au nord (Phalsbourg, Bitche)
    const lat = g.lat - ((c.iz + 0.5) * CELL) / KZ, alsace = g.lon + ((c.ix + 0.5) * CELL) / this.sx > (lat > 48.95 ? 7.55 : lat > 48.6 ? 7.31 : 7.05);
    const lift = (n?: Near) => (n ? Math.min(0.22, Math.max(0, Math.abs(n.o) - 8) * 0.005) : 0);

    const lone: { x: number; z: number; n: Near }[] = []; // lampadaires des promenades
    // -- voies --
    let k = 0;
    for (const p of c.w) {
      const na = g.near(p.ax, p.az), nb = g.near(p.bx, p.bz), h = p.w / 2;
      const strip = (B: Buf, half: number, up: number, o0 = -1) => {
        const e = (px: number, pz: number, nx: number, nz: number, s: number, n?: Near): V3 => { const X = px + nx * s, Z = pz + nz * s; return [X, gy(X, Z) + up + lift(n), Z]; };
        const a = e(p.ax, p.az, p.nax, p.naz, half * o0, na), b = e(p.ax, p.az, p.nax, p.naz, half, na), d2 = e(p.bx, p.bz, p.nbx, p.nbz, half, nb), d1 = e(p.bx, p.bz, p.nbx, p.nbz, half * o0, nb);
        B.quad(a, b, d2, d1, [0, 1, 0], [a[0] / 3, a[2] / 3, b[0] / 3, b[2] / 3, d2[0] / 3, d2[2] / 3, d1[0] / 3, d1[2] / 3]);
      };
      const inTown = na && (this.urban[na.i] || this.area(p.ax, p.az) === AREA.built);
      if (p.k <= 2) {
        if (inTown && p.k > 0) { pave.color('#c3b7a5'); strip(pave, h + 1.5, 0.05); }
        asph.color(p.k === 0 ? '#7b7d80' : '#62666b'); strip(asph, h, 0.08);
        if (p.k === 2 && Math.floor(p.s / 6) % 2) { mark.color('#eceae4'); strip(mark, 0.07, 0.1); }
        if (inTown && p.k === 1 && na && Math.abs(na.o) > 16 && rnd(p.ax + p.az) < 0.1) cars.push({ x: p.ax + p.nax * (h - 1), z: p.az + p.naz * (h - 1), a: Math.atan2(p.bx - p.ax, p.bz - p.az), o: Math.abs(na.o) });
      } else if (p.k === 5) {
        pave.color('#8d857b'); strip(pave, 1.7, 0.1);
        prop.color('#7d6f66'); const dx = p.bx - p.ax, dz = p.bz - p.az, l = Math.hypot(dx, dz) || 1;
        for (const s of [-0.72, 0.72]) { const mx = (p.ax + p.bx) / 2 + p.nax * s, mz = (p.az + p.bz) / 2 + p.naz * s; prop.box(mx, gy(mx, mz) + (na && Math.abs(na.o) < 4 ? 0.03 : 0.08), mz, l / 2, 0.1, 0.04, dx / l, dz / l); }
      } else { pave.color(p.k === 3 ? '#a8946f' : '#b9b2a6'); strip(pave, h, 0.05); }
      if (++k % 40 === 0) yield;
    }
    yield;

    // -- repères : cols, maison, panneaux de village au retour --
    for (const e of this.cols) if (c.road.includes(e.i)) {
      const d0 = g.sample(e.i).d, bus = [...this.cells.values()].some((q) => q.s.some((o) => o.k === 'bus_stop' && Math.abs(o.n.d - d0) < 12)); // pas caché par un abribus
      const s = g.at(Math.max(8, d0 - (bus ? 16 : 0))), p = at(s, HALF + 2.6, 0), w = Math.min(3.8, Math.max(2.4, 0.7 + e.name.length * 0.16)), y = Math.max(p[1], gy(p[0], p[2])) + 1.5;
      for (const k of [-1, 1]) prop.color('#6e5034').box(p[0] - s.dirZ * k * (w / 2 + 0.09), y - 2, p[2] + s.dirX * k * (w / 2 + 0.09), 0.09, e.ele ? 3.35 : 2.75, 0.09, -s.dirZ, s.dirX);
      if (e.ele) this.panel(labels, prop, [p[0], y + 0.26, p[2]], s, w, 0.52, `altitude ${e.ele.toLocaleString('fr-FR')} m`, '#f3ead6', '#4a3018', true);
      this.panel(labels, prop, [p[0], y + (e.ele ? 0.86 : 0.33), p[2]], s, w, 0.66, e.name, '#5d3d22', '#fff7e6', true);
    }
    if (this.home && c.road.includes(this.home.i)) { // fanions et panneau au départ
      const H = this.home, s = g.at(H.d), side = this.walk(H.i, H.sg > 0) || HALF + 1.9;
      for (const sg of [1, -1]) { // deux fanions jaunes de part et d'autre de la route
        const p = at(s, sg * (HALF + 0.9), 0); prop.color('#e9e9e6').pole(p[0], p[1] - 0.2, p[2], 0.05, 4.4);
        const f = (a: number, h: number): V3 => [p[0] - s.dirZ * sg * a, p[1] + h, p[2] + s.dirX * sg * a];
        prop.color('#ffc914').quad(f(0.05, 2.3), f(0.75, 2.5), f(0.75, 4.1), f(0.05, 4.1), [-s.dirX, 0, -s.dirZ]);
      }
      const p = at(s, H.sg * (Math.max(side, HALF + 1.9) - 0.1), 0);
      for (const k of [-1, 1]) prop.color('#6e5034').pole(p[0] - s.dirZ * k * 0.7, p[1] - 0.3, p[2] + s.dirX * k * 0.7, 0.05, 2.2);
      this.panel(labels, prop, [p[0], p[1] + 1.65, p[2]], s, 1.9, 0.5, 'CHEZ MOI', '#ffc914', '#17191b', true);
    }
    for (const i of c.road) { const t = g.twin[i]; if (t < 0 || !this.urban[i]) continue; const a = g.sample(i), b = g.sample(t); if (a.dirX * b.dirX + a.dirZ * b.dirZ < 0) this.townSign(i, at, prop, labels); }

    // -- ponts : parapets là où la route passe au-dessus de l'eau --
    for (const i of c.road) {
      if (i + 1 >= g.n || g.twin[i] >= 0) continue;
      const a = g.sample(i), b = g.sample(i + 1);
      for (const sg of [-1, 1]) {
        const w = sg * ((this.walk(i, sg > 0) || HALF + 1.1) + 0.15), q = at(a, w + sg * 5, 0);
        if (this.waterAt(q[0], q[2]) === undefined) continue;
        const p0 = at(a, w, -0.3), p1 = at(b, w, -0.3), len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) || 1, ux = (p1[0] - p0[0]) / len, uz = (p1[2] - p0[2]) / len;
        const lo = (h0: number, h1: number, out: number, k: number, col: string): void => { const f = (p: V3, h: number): V3 => [p[0] - a.dirZ * sg * out, p[1] + h, p[2] + a.dirX * sg * out]; prop.color(col, k).quad(f(p0, h0), f(p1, h0), f(p1, h1), f(p0, h1), [-a.dirZ * sg, 0, a.dirX * sg]); };
        lo(-7, 1.2, 0.16, 0.92, '#c9b991'); lo(-7, 1.2, -0.1, 0.96, '#d6c8a4'); prop.color('#e0d3b2').box((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + 1.2, (p0[2] + p1[2]) / 2, len / 2, 0.14, 0.24, ux, uz);
      }
    }
    yield;

    // -- promenades, quais et petites rues sans maisons : ni lignes de rive ni axe --
    for (const i of c.road) {
      if (i + 1 >= g.n || this.urban[i] || g.twin[i] >= 0 || g.deck?.(i)) continue;
      const kind = this.bare(i); if (!kind) continue;
      const a = g.sample(i), b = g.sample(i + 1), e = (s: typeof a, o: number): V3 => [s.x - s.dirZ * o, s.y + 0.03, s.z + s.dirX * o];
      for (const [a, b] of this.along(i)) {
        over.color(kind === 1 ? '#a8977a' : '#77797c').quad(e(a, -HALF), e(a, HALF), e(b, HALF), e(b, -HALF), [0, 1, 0], [0, a.d / 3, 2, a.d / 3, 2, b.d / 3, 0, b.d / 3]);
        for (const sg of [-1, 1]) pave.color('#d2ccbf').quad(e(a, sg * (HALF - 0.02)), e(a, sg * (HALF + 0.16)), e(b, sg * (HALF + 0.16)), e(b, sg * (HALF - 0.02)), [0, 1, 0]);
      }
      if (i % 4 === 0 && kind !== 3) { const sg = i % 8 ? 1 : -1, x = a.x - a.dirZ * sg * (HALF + 0.9), z = a.z + a.dirX * sg * (HALF + 0.9); if (!this.blocked(x, z) && this.waterAt(x, z) === undefined) lone.push({ x, z, n: { i, d: a.d, o: sg * (HALF + 0.9), dirX: a.dirX, dirZ: a.dirZ } }); }
    }
    yield;

    // -- route du parcours en agglomération : trottoirs, bordures, enrobé sans lignes de rive --
    for (const i of c.road) {
      if (i + 1 >= g.n || !this.urban[i] || g.twin[i] >= 0) continue; // déjà dessinée au premier passage
      const a = g.sample(i), b = g.sample(i + 1);
      const at = (d: number) => g.at(d);
      const e = (s: { x: number; y: number; z: number; dirX: number; dirZ: number }, o: number, up: number): V3 => [s.x - s.dirZ * o, s.y + up, s.z + s.dirX * o];
      const soil = this.soil[i];
      if (soil) { // place pavée, allée de parc ou rue en béton clair : ni ligne ni bordure
        const f = (s: { x: number; y: number; z: number; dirX: number; dirZ: number }, o: number): V3 => { const p = e(s, o, 0.03); if (Math.abs(o) > HALF) p[1] = Math.max(p[1] - 0.5, gy(p[0], p[2]) + 0.04); return p; };
        const w = soil.half, cuts = w ? [-w, ...(w > 6 ? [-6] : []), -HALF, HALF, ...(w > 6 ? [6] : []), w] : [-HALF, HALF];
        const B = soil.park ? over : slab, k = soil.park ? 3 : 2.4; B.color(soil.col); for (const [a, b] of this.along(i)) for (let q = 0; q + 1 < cuts.length; q++) B.quad(f(a, cuts[q]), f(a, cuts[q + 1]), f(b, cuts[q + 1]), f(b, cuts[q]), [0, 1, 0], [cuts[q] / k, a.d / k, cuts[q + 1] / k, a.d / k, cuts[q + 1] / k, b.d / k, cuts[q] / k, b.d / k]);
        if (w) continue;
      } else { over.color('#6a6d71'); for (const [a, b] of this.along(i)) over.quad(e(a, -HALF, 0.03), e(a, HALF, 0.03), e(b, HALF, 0.03), e(b, -HALF, 0.03), [0, 1, 0], [0, a.d / 3, 2, a.d / 3, 2, b.d / 3, 0, b.d / 3]); }
      let rank = this.rank[i]; for (let q = 1; !rank && q < 9; q++) rank = this.rank[i - q] || this.rank[i + q];
      if (!soil && rank !== 1 && Math.floor(a.d / 8) % 2 === 0) { const m = at(a.d + 3); mark.color('#eceae4').quad(e(a, -0.07, 0.045), e(a, 0.07, 0.045), e(m, 0.07, 0.045), e(m, -0.07, 0.045), [0, 1, 0]); }
      for (const right of [false, true]) {
        const sg = right ? 1 : -1, gp = this.gaps[right ? 1 : 0], wa = this.walk(i, right), wb = this.walk(i + 1, right) || wa;
        for (let q = 0; q < 4; q++) {
          const d0 = a.d + q * 2, d1 = Math.min(b.d, d0 + 2);
          if (d1 <= d0) break;
          const low = gp[Math.floor(d0 / 2)], lowN = gp[Math.floor(d0 / 2) + 1], lowP = d0 >= 2 ? gp[Math.floor(d0 / 2) - 1] : 0;
          const p0 = at(d0), p1 = at(d1), w0 = wa + ((wb - wa) * q) / 4, w1 = wa + ((wb - wa) * (q + 1)) / 4;
          if (low) { asph.color(low === 2 ? '#a3a4a4' : '#66696d').quad(e(p0, sg * HALF, 0.03), e(p0, sg * w0, 0.03), e(p1, sg * w1, 0.03), e(p1, sg * HALF, 0.03), [0, 1, 0], [0, d0 / 3, 0.8, d0 / 3, 0.8, d1 / 3, 0, d1 / 3]); continue; }
          const y0 = lowP ? 0.03 : CURB, y1 = lowN ? 0.03 : CURB; // bateau au droit des rues
          pave.color('#d9d4ca').quad(e(p0, sg * HALF, y0), e(p0, sg * (HALF + 0.18), y0), e(p1, sg * (HALF + 0.18), y1), e(p1, sg * HALF, y1), [0, 1, 0]);
          pave.color('#b3aca2').quad(e(p0, sg * HALF, -0.05), e(p0, sg * HALF, y0), e(p1, sg * HALF, y1), e(p1, sg * HALF, -0.05), [p0.dirZ * sg, 0, -p0.dirX * sg]);
          if (this.fresh[i] > 0) asph.color('#a3a4a4').quad(e(p0, sg * (HALF + 0.18), y0), e(p0, sg * w0, y0), e(p1, sg * w1, y1), e(p1, sg * (HALF + 0.18), y1), [0, 1, 0], [0, d0 / 3, (w0 - HALF) / 3, d0 / 3, (w1 - HALF) / 3, d1 / 3, 0, d1 / 3]);
          else pave.color('#c6b8a4').quad(e(p0, sg * (HALF + 0.18), y0), e(p0, sg * w0, y0), e(p1, sg * w1, y1), e(p1, sg * (HALF + 0.18), y1), [0, 1, 0], [0, d0 / 2.4, (w0 - HALF) / 2.4, d0 / 2.4, (w1 - HALF) / 2.4, d1 / 2.4, 0, d1 / 2.4]);
          pave.color('#8f8a80').quad(e(p0, sg * w0, -0.4), e(p0, sg * w0, y0), e(p1, sg * w1, y1), e(p1, sg * w1, -0.4), [-p0.dirZ * sg, 0, p0.dirX * sg]);
        }
      }
      // limites des jardins : muret, haie ou clôture devant chaque maison, avec un passage
      for (const right of [false, true]) {
        const sg = right ? 1 : -1, w = this.walk(i, right), f = this.front[right ? 1 : 0], lot = Math.floor(i / 3), kind = rnd(lot * 5.3 + sg);
        if (!w || w < 5 || this.soil[i] || Math.min(f[i], f[i + 1]) < 7.6 || kind > 0.8 || i % 3 === 2 && rnd(lot * 2.1 + sg) < 0.7) continue;
        let near = false; for (let q = -4; q <= 4; q++) if ((f[i + q] ?? 99) < 32) near = true;
        const d0 = a.d + 0.2, d1 = b.d - 0.2, o = sg * (w + 0.25);
        let open = false; for (let q = Math.floor(d0 / 2) - 1; q <= Math.floor(d1 / 2) + 1; q++) if (this.gaps[right ? 1 : 0][q]) open = true;
        const p0 = e(at(d0), o, 0), p1 = e(at(d1), o, 0), len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]), mx = (p0[0] + p1[0]) / 2, mz = (p0[2] + p1[2]) / 2, y = (p0[1] + p1[1]) / 2 - 0.1;
        if (!near || open || this.area(mx, mz) === AREA.city || this.blocked(mx, mz) || this.blocked(p0[0], p0[2]) || this.blocked(p1[0], p1[2]) || len < 1) continue;
        const ux = (p1[0] - p0[0]) / len, uz = (p1[2] - p0[2]) / len, h = 0.2 + CURB;
        const neat = this.fresh[i] > 0;
        if (kind < (neat ? 0.42 : 0.3)) { hedge(p0[0], p0[2], ux, uz, len, y, h + 0.95, 0.32, 0.85 + rnd(lot) * 0.35); }
        else {
          prop.color((neat ? ['#e9e6de', '#dedbd4', '#efece4'] : ['#d8cfbd', '#c7b89c', '#cfcac0'])[lot % 3]).box(mx, y, mz, len / 2 + 0.2, h + 0.5, 0.11, ux, uz); prop.color('#a9a294').box(mx, y + h + 0.5, mz, len / 2 + 0.2, 0.06, 0.15, ux, uz);
          if (neat && kind < 0.7) { // clôture récente : lames horizontales ou panneaux rigides
            const col = ['#4a5157', '#e8e9e8', '#5b6b60'][lot % 3]; prop.color(col); for (let q = 0; q < 4; q++) prop.box(mx, y + h + 0.6 + q * 0.17, mz, len / 2, 0.12, 0.014, ux, uz); for (let q = 0; q <= len; q += 1.9) prop.box(p0[0] + ux * q, y + h + 0.5, p0[2] + uz * q, 0.035, 0.8, 0.035, ux, uz);
          } else if (kind < 0.62) { prop.color(['#f1f0ec', '#4c5a52', '#6f4e35'][lot % 3]); for (let q = 0.2; q < len; q += 0.28) prop.box(p0[0] + ux * q, y + h + 0.55, p0[2] + uz * q, 0.045, 0.55, 0.02, ux, uz); prop.box(mx, y + h + 0.95, mz, len / 2, 0.05, 0.02, ux, uz); }
          else for (let q = 0.6; q < len; q += 1.9) bushes.push({ x: p0[0] + ux * q - ux * 0, z: p0[2] + uz * q, s: 0.7, y: y + 0.5 });
        }
      }
      // potelets
      for (const right of [false, true]) if (this.walk(i, right) > 0 && rnd(i * 3 + (right ? 1 : 0)) < 0.13 && !this.gaps[right ? 1 : 0][Math.floor(a.d / 2)]) { const p = e(a, (right ? 1 : -1) * (HALF + 0.4), CURB); prop.color('#39424a').pole(p[0], p[1], p[2], 0.06, 0.85); prop.color('#e9e9e6').pole(p[0], p[1] + 0.72, p[2], 0.064, 0.09); }
      this.townSign(i, e, prop, labels);
      const own = this.starts.get(i);
      if (own) this.street(labels, prop, a.d + (this.home && Math.abs(a.d - this.home.d) < 20 ? 34 : i > 1 && !this.urban[i - 2] ? 16 : 1), 1, own); // un peu après le panneau du village
      for (const q of this.corners.get(i) ?? []) if (q.name !== this.own[i] && q.name !== own) this.street(labels, prop, q.d, q.sg, q.name);
      if (i % 12 === 0) yield;
    }
    yield;

    // -- bâtiments --
    k = 0;
    for (const b of c.b) {
      this.trim = trim; this.house(b, walls, roof, prop, glow, labels, bushes, trees, alsace, pave, cars);
      roof.anchor(b.cx, b.cz, b.area < 450 ? Math.sqrt(b.area) * 0.2 : 0);
      // voiture devant la maison
      if (!b.gar && !(b.home && g.home?.look) && b.area > 60 && b.area < 400 && (b.st ?? 0) < 2 && b.min > 9.5 && b.min < 45 && rnd(b.seed + 40) < 0.4) {
        const sg = Math.sign(b.n.o) || 1, p = g.at(b.n.d + (rnd(b.seed + 41) - 0.5) * 9), o = sg * (b.min - 3.2), x = p.x - p.dirZ * o, z = p.z + p.dirX * o;
        if (Math.abs(o) > 8 && !this.blocked(x, z) && !this.blocked(x + 2, z) && !this.blocked(x, z + 2) && !this.blocked(x - 2, z) && !this.blocked(x, z - 2)) cars.push({ x, z, a: Math.atan2(p.dirX, p.dirZ) + 1.57 + (rnd(b.seed) - 0.5) * 0.2, o: Math.abs(o) });
      } if (++k % 6 === 0) yield; }
    yield;

    // -- eau, haies, murs, alignements --
    for (const l of c.l) {
      const [ax, az, bx, bz] = l.pts, mx = (ax + bx) / 2, mz = (az + bz) / 2, len = Math.hypot(bx - ax, bz - az), n = g.near(mx, mz);
      if (!n || len < 0.4) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, ao = Math.abs(n.o);
      if (l.k === 'treerow') { if (ao > 6.5 && !this.blocked(mx, mz)) trees.push({ k: 0, x: mx, z: mz, s: 0.9 + rnd(mx) * 0.4, o: ao }); continue; }
      if (l.k === 'river' || l.k === 'stream') {
        if (ao < HALF + 2) { if (l.k === 'river') for (const s of [-1, 1]) { const p = g.at(n.d); prop.color('#b9b3a6').box(p.x - p.dirZ * s * (HALF + 0.45), p.y, p.z + p.dirX * s * (HALF + 0.45), 4, 0.85, 0.14, p.dirX, p.dirZ); } continue; }
        const h = l.k === 'river' ? 3.4 : 0.8, y = (x: number, z: number) => gy(x, z) + 0.05;
        const q = (x: number, z: number, s: number): V3 => [x - uz * h * s, y(x, z), z + ux * h * s];
        water.quad(q(ax - ux * 0.8, az - uz * 0.8, -1), q(ax - ux * 0.8, az - uz * 0.8, 1), q(bx + ux * 0.8, bz + uz * 0.8, 1), q(bx + ux * 0.8, bz + uz * 0.8, -1), [0, 1, 0]);
        continue;
      }
      if (ao < 4.3 || (this.walk(n.i, n.o > 0) && ao < this.walk(n.i, n.o > 0))) continue;
      const y = Math.min(gy(ax, az), gy(bx, bz)) - 0.15;
      if (l.k === 'hedge') hedge(ax, az, ux, uz, len, y, 1.45, 0.38, 0.8 + rnd(mx + mz) * 0.35, ao < 25);
      else if (l.k === 'wall') prop.color('#b7a78f', 0.85 + rnd(mx) * 0.2).box(mx, y, mz, len / 2, 1.2, 0.16, ux, uz);
      else { prop.color('#7c7466').box(mx, y + 0.95, mz, len / 2, 0.07, 0.025, ux, uz); prop.box(mx, y + 0.5, mz, len / 2, 0.07, 0.025, ux, uz); prop.pole(ax, y, az, 0.05, 1.2); }
    }
    yield;

    // -- équipements de la rue --
    let lamps = 0; const bulbs: V3[] = [];
    const lamp = (x: number, z: number, n: Near) => {
      const sg = Math.sign(n.o) || 1, p = g.at(n.d), ao = Math.max(Math.abs(n.o), HALF + 0.7);
      if (Math.abs(n.o) < HALF + 0.7) { x = p.x - p.dirZ * sg * ao; z = p.z + p.dirX * sg * ao; }
      if (this.blocked(x, z) && ao > 7) return;
      const y = gy(x, z), tx = p.dirZ * sg, tz = -p.dirX * sg; // vers la route
      prop.color('#7d888f').pole(x, y, z, 0.075, 6); prop.box(x + tx * 0.7, y + 5.95, z + tz * 0.7, 0.75, 0.07, 0.05, tx, tz);
      glow.color('#ffffff').box(x + tx * 1.4, y + 5.86, z + tz * 1.4, 0.32, 0.07, 0.12, tx, tz);
      const cx = x + tx * 1.6, cz = z + tz * 1.6, r = 5.5, h = Math.max(gy(cx, cz), p.y - (ao > 9 ? 99 : 0)) + CURB + 0.03;
      pool.quad([cx - r, h, cz - r], [cx + r, h, cz - r], [cx + r, h, cz + r], [cx - r, h, cz + r], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
      bulbs.push([x + tx * 1.4, y + 5.8, z + tz * 1.4]); lamps++;
    };
    for (const q of lone) lamp(q.x, q.z, q.n);
    const lights = new Set<number>();
    for (const s of c.s) {
      const { n } = s, p = g.at(n.d), sg = Math.sign(n.o) || 1, ao = Math.abs(n.o);
      const q = (f: number, o: number, up: number): V3 => [p.x + p.dirX * f - p.dirZ * o, p.y + up, p.z + p.dirZ * f + p.dirX * o];
      if (s.k === 'crossing' && ao < 4) {
        mark.color('#f1efe9');
        for (let o = -HALF + 0.35; o < HALF - 0.3; o += 1) mark.quad(q(-1.3, o, 0.05), q(-1.3, o + 0.5, 0.05), q(1.3, o + 0.5, 0.05), q(1.3, o, 0.05), [0, 1, 0]);
      } else if (s.k === 'traffic_signals' && ao < 16) {
        const zone = Math.round(n.d / 18);
        if (lights.has(zone) || lights.has(zone - 1) || lights.has(zone + 1)) continue;
        lights.add(zone);
        // un feu à droite et son rappel à gauche, juste avant le carrefour
        const f = ao < 4 ? -3 : -7;
        mark.color('#f1efe9').quad(q(f + 0.9, 0.1, 0.05), q(f + 0.9, HALF - 0.1, 0.05), q(f + 1.3, HALF - 0.1, 0.05), q(f + 1.3, 0.1, 0.05), [0, 1, 0]);
        for (const side of [1, -1]) {
          const a = q(f, side * (HALF + 0.6), 0), rot = Math.atan2(-p.dirX, -p.dirZ);
          prop.color('#2d3338').pole(a[0], a[1], a[2], 0.07, 3.1);
          prop.color('#15181b').box(a[0], a[1] + 2.2, a[2], 0.16, 0.95, 0.12, -p.dirZ, p.dirX);
          const face = [2.97, 2.68, 2.39].map((h) => new THREE.Vector3(a[0] - p.dirX * 0.135, a[1] + h, a[2] - p.dirZ * 0.135));
          prop.color('#3a4046'); for (const v of face) prop.quad([v.x + p.dirZ * 0.1, v.y - 0.1, v.z - p.dirX * 0.1], [v.x - p.dirZ * 0.1, v.y - 0.1, v.z + p.dirX * 0.1], [v.x - p.dirZ * 0.1, v.y + 0.1, v.z + p.dirX * 0.1], [v.x + p.dirZ * 0.1, v.y + 0.1, v.z - p.dirX * 0.1], [-p.dirX, 0, -p.dirZ]);
          heads.push({ d: n.d + f, x: a[0], z: a[2], p: face.map((v) => new THREE.Vector3(v.x - p.dirX * 0.012, v.y, v.z - p.dirZ * 0.012)), rot });
        }
      } else if (s.k === 'street_lamp') lamp(s.x, s.z, n);
      else if (s.k === 'tree' && s.h) { // arbre relevé au laser : à sa place et à sa taille
        if (ao < 4.6 || this.blocked(s.x, s.z)) continue;
        if (s.h > 42 || this.known.some((m) => s.h! > 26 && (boxed(m, s.x, s.z) || Math.hypot(m.x - s.x, m.z - s.z) < m.r))) continue; // flèche ou clocher pris pour un arbre
        const kind = this.area(s.x, s.z), pines = this.con, high = g.alt(n.i) > 560, r = rnd(s.x * 1.7 + s.z);
        const k = kind === AREA.forest && r < (pines ?? (high ? 0.78 : alsace ? 0.35 : 0.05)) && ao > 4 + s.h * 0.2 ? 2 : r < 0.55 ? 0 : 1, own = [6.8, 8.2, 9.3][k], w = Math.min(2, 0.35 + (0.62 * s.h) / own);
        trees.push({ k, x: s.x, z: s.z, s: w, o: ao, h: s.h / own / w });
      } else if (s.k === 'tree') { if (!this.scanned[n.i] && ao > 4.4 && !this.blocked(s.x, s.z)) trees.push({ k: rnd(s.x) < 0.6 ? 0 : 1, x: s.x, z: s.z, s: 0.7 + rnd(s.z) * 0.45, o: ao }); }
      else if (s.k === 'bus_stop') {
        const a = q(0, sg * (HALF + 1.7), CURB);
        prop.color('#8fa3b0').box(a[0] - p.dirZ * sg * 0.6, a[1], a[2] + p.dirX * sg * 0.6, 1.7, 2.3, 0.04, p.dirX, p.dirZ); prop.color('#3b444b').box(a[0], a[1] + 2.3, a[2], 1.9, 0.09, 0.75, p.dirX, p.dirZ);
        for (const e of [-1.7, 1.7]) prop.pole(a[0] + p.dirX * e + p.dirZ * sg * 0.5, a[1], a[2] + p.dirZ * e - p.dirX * sg * 0.5, 0.04, 2.3);
        prop.color('#7a5a3a').box(a[0] - p.dirZ * sg * 0.3, a[1] + 0.42, a[2] + p.dirX * sg * 0.3, 1.1, 0.06, 0.18, p.dirX, p.dirZ);
      } else if (s.k === 'bench') { if (ao > 4.2 && !this.blocked(s.x, s.z)) { const y = gy(s.x, s.z) + (ao < 5.4 ? CURB : 0); prop.color('#7a5a3a').box(s.x, y + 0.42, s.z, 0.8, 0.06, 0.2, p.dirX, p.dirZ); prop.box(s.x - p.dirZ * sg * 0.2, y + 0.55, s.z + p.dirX * sg * 0.2, 0.8, 0.35, 0.03, p.dirX, p.dirZ); } }
      else if (s.ring) this.pitch(s, prop, mark);
      else if (s.k === 'essence') this.pumps(s.x, s.z, n, s.name ?? '', prop, glow, labels);
      else if (s.k === 'water_tower') { const y = gy(s.x, s.z); prop.color('#d9d6cd').pole(s.x, y - 2, s.z, 2.4, 26); prop.color('#e6e3da'); prop.box(s.x, y + 23, s.z, 5, 7, 5); prop.box(s.x, y + 23, s.z, 5, 7, 5, 0.707, 0.707); }
      else if (s.k === 'communication_tower') { const y = gy(s.x, s.z); prop.color('#b9443a').pole(s.x, y - 1, s.z, 0.5, 34); }
    }
    // pas de lampadaire connu en agglomération : on en met, il y en a toujours
    if (!lamps) for (const i of c.road) if (this.urban[i] && !this.soil[i]?.half && g.twin[i] < 0 && i % 5 === 0) { const s = g.sample(i), sg = i % 10 ? 1 : -1; if (!this.gaps[sg > 0 ? 1 : 0][Math.floor(s.d / 2)]) lamp(s.x - s.dirZ * sg * 4, s.z + s.dirX * sg * 4, { i, d: s.d, o: sg * 4, dirX: s.dirX, dirZ: s.dirZ }); }
    yield;

    // -- végétation : seulement là où la carte en met --
    const st = 8;
    k = 0;
    for (let i = 0; i < CELL / st; i++) {
      for (let j = 0; j < CELL / st; j++) {
        const seed = (c.ix * 25 + i) * 1.37 + (c.iz * 25 + j) * 2.71, x = (c.ix * CELL) + (i + rnd(seed)) * st, z = (c.iz * CELL) + (j + rnd(seed + 5)) * st;
        const n = g.near(x, z); if (!n || !this.covered[n.i]) continue;
        const ao = Math.abs(n.o);
        if (ao < 6.2 || ao > 330) continue;
        const kind = this.area(x, z), pines = this.con, high = g.alt(n.i) > 560;
        if (kind === AREA.vineyard) {
          if (ao > 70) continue;
          for (let e = 0; e < 4; e++) { const vx = Math.floor(x / 2.4) * 2.4 + (e % 2) * 2.4, vz = z + (e >> 1) * 3.6; if (!this.blocked(vx, vz) && this.area(vx, vz) === AREA.vineyard) prop.color('#6f8f3c', 0.7 + rnd(vx + vz) * 0.4).box(vx, gy(vx, vz) + 0.35, vz, 1.9, 1.0, 0.22, 0, 1); }
          continue;
        }
        const p = kind === AREA.forest ? (ao < 45 ? 0.95 : ao < 120 ? 0.46 : 0.24) : kind === AREA.orchard ? 0.45 : kind === AREA.scrub ? 0.16 : kind === AREA.built ? 0.035 : kind === AREA.city ? 0.012 : kind === AREA.grass || kind === AREA.cemetery ? 0.05 : kind === AREA.field ? 0.0015 : kind === AREA.meadow ? 0.014 : kind === -1 ? 0.045 : 0;
        // là où le relevé donne les vrais arbres, on n'en invente pas
        const real = this.scanned[n.i] && ao < LIDAR_REACH;
        if (real) { if ((kind === AREA.forest && ao < 24 || kind === AREA.scrub) && rnd(seed + 9) < p * 0.7 && !this.blocked(x, z)) bushes.push({ x, z, s: 0.8 + rnd(seed) * 0.7 }); continue; }
        if (rnd(seed + 9) > p || this.blocked(x, z)) continue;
        const con = kind === AREA.cemetery || (kind === AREA.forest && rnd(seed + 13) < (pines ?? (high ? 0.78 : alsace ? 0.35 : 0.12))) ? 2 : rnd(seed + 17) < 0.55 ? 0 : 1;
        trees.push({ k: con, x, z, s: (kind === AREA.forest ? 1.25 : kind === AREA.orchard ? 0.55 : 0.8) * (0.8 + rnd(seed + 21) * 0.5), o: ao });
        if (kind === AREA.forest && ao < 24 || kind === AREA.scrub) bushes.push({ x: x + 2, z: z + 1.5, s: 0.9 + rnd(seed) * 0.8 });
      }
      if (i % 5 === 4) yield;
    }
    // centre-ville : le sol entre les immeubles est pavé, pas en herbe
    if (c.a.some((a) => a.k === AREA.city)) {
      const n = 32, q = CELL / n; pave.color('#bdb3a3');
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const x = (c.ix + (i + 0.5) / n) * CELL, z = (c.iz + (j + 0.5) / n) * CELL; if (this.area(x, z) !== AREA.city) continue;
          const e = g.near(x, z); if (!e || Math.abs(e.o) < 5 || Math.abs(e.o) > 230) continue;
          const f = (a: number, b: number): V3 => { const X = x + (a * q) / 2, Z = z + (b * q) / 2; return [X, gy(X, Z) + 0.03, Z]; }, A = f(-1, -1), B = f(1, -1), D = f(1, 1), E = f(-1, 1);
          pave.quad(A, B, D, E, [0, 1, 0], [A[0] / 4, A[2] / 4, B[0] / 4, B[2] / 4, D[0] / 4, D[2] / 4, E[0] / 4, E[2] / 4]);
        }
        if (i % 6 === 5) yield;
      }
    }
    // places piétonnes : dallage clair, sans voitures
    for (const a of c.a) if (a.k === AREA.square && Math.floor((a.x0 + a.x1) / 2 / CELL) === c.ix && Math.floor((a.z0 + a.z1) / 2 / CELL) === c.iz) { pave.color('#d8cfbe'); pave.poly(a.rings[0], (i) => gy(a.rings[0][i * 2], a.rings[0][i * 2 + 1]) + 0.06); }
    for (const a of c.a) if (a.k === AREA.paved && a.size > 120) {
      for (let e = 0; e < Math.min(14, a.size / 60); e++) { const x = a.x0 + rnd(a.x0 + e) * (a.x1 - a.x0), z = a.z0 + rnd(a.z0 + e * 3) * (a.z1 - a.z0); if (key(x, z) === key(c.ix * CELL + 1, c.iz * CELL + 1) && inArea(a, x, z)) { const n = g.near(x, z); if (n && Math.abs(n.o) > 6.5) cars.push({ x, z, a: Math.atan2(n.dirX, n.dirZ) + 1.57, o: Math.abs(n.o) }); } }
      if (Math.floor((a.x0 + a.x1) / 2 / CELL) === c.ix && Math.floor((a.z0 + a.z1) / 2 / CELL) === c.iz && (g.near((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2)?.i ?? -1) >= 0) { asph.color('#74777b'); asph.poly(a.rings[0], (i) => gy(a.rings[0][i * 2], a.rings[0][i * 2 + 1]) + 0.07); }
    }
    yield;

    // -- maillages --
    const add = (B: Buf, m: THREE.Material, o = 0) => { const e = B.mesh(m, o); if (e) G.add(e); return e; };
    for (const e of [add(walls, M.walls), add(roof, M.roof)]) if (e) e.castShadow = true;
    yield;
    add(pave, M.pave); add(slab, M.slab); add(asph, M.asph); add(over, M.over); add(mark, M.mark); yield;
    add(water, M.water); const pr = add(prop, M.prop); if (pr) pr.castShadow = true; add(trim, M.prop); add(glow, M.glow);
    const pm = add(pool, M.pool, 2); if (pm) { pm.userData.night = true; pm.visible = this.night; pm.receiveShadow = false; }
    if (bulbs.length) { const h = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flat(), 3)), M.halo); h.userData.night = true; h.visible = this.night; G.add(h); }
    this.plates(labels, G);
    yield;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
    const inst = <T extends { x: number; z: number }>(geo: THREE.BufferGeometry, mat: THREE.Material, list: T[], f: (e: T, i: number) => { s: number; a: number; y: number; h?: number; c: THREE.Color }) => {
      if (!list.length) return undefined;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((e, i) => { const r = f(e, i); m.setMatrixAt(i, m4.compose(v.set(e.x, r.y, e.z), q.setFromAxisAngle(up, r.a), s3.set(r.s, r.s * (r.h ?? 1), r.s))); m.setColorAt(i, r.c); });
      m.computeBoundingSphere(); m.castShadow = mat === M.flora ? !!g.shade?.() : !!g.rich; m.receiveShadow = true; G.add(m); return m;
    };
    // du plus proche au plus lointain de la route : un appareil lent n'en dessine que le début
    { // étage alpin : plus de feuillus, puis plus d'arbres du tout (un sommet relevé au laser y est un rocher ou un pylône)
      const y0 = g.alt(0) - g.sample(0).y, line = (g.lat > 43.9 && g.lon > 5.9) || g.lat < 43.2 ? 2250 : 1650; // plus haut dans les Alpes et les Pyrénées
      trees = trees.filter((e) => { const a = gy(e.x, e.z) + y0; if (a > 1400 && e.k !== 2) { e.k = 2; e.s = Math.min(e.s, 0.8); } return a < line && !(a > line - 500 && g.bare?.(e.x, e.z)); });
    }
    trees.sort((a, b) => a.o - b.o);
    M.tree.forEach((geo, i) => { const m = inst(geo, M.flora, trees.filter((e) => e.k === i), (e) => ({ s: e.s, a: rnd(e.x) * 6.28, y: gy(e.x, e.z) - 0.12, h: e.h ?? 0.92 + rnd(e.z) * 0.25, c: drawn.on ? leafTint(col, rnd(e.x + 3), rnd(e.z + 1), i === 2) : i === 2 ? col.setHSL(0.26 + rnd(e.x + 3) * 0.08, 0.16, 0.56 + rnd(e.z + 1) * 0.2) : col.setHSL(0.2 + rnd(e.x + 3) * 0.12, 0.4, 0.56 + rnd(e.z + 1) * 0.22) })); if (m) { m.userData.full = m.count; m.count = Math.ceil(m.count * this.detail); } });
    yield;
    inst(M.bush, M.flora, bushes.slice(0, g.rich ? 1400 : 260), (e) => ({ s: e.s, a: rnd(e.x) * 6.28, y: e.y ?? gy(e.x, e.z) - 0.05, c: drawn.on ? leafTint(col, rnd(e.x), rnd(e.z) * 0.88, false) : col.setHSL(0.2 + rnd(e.x) * 0.12, 0.38, 0.5 + rnd(e.z) * 0.2) }));
    const paint = ['#e8e9ea', '#2d3136', '#8b9299', '#a3262b', '#2f5d8c', '#c8ccd0', '#56606a', '#d9d2c0'];
    inst(M.car, M.prop, cars.sort((a, b) => a.o - b.o).slice(0, 26), (e) => ({ s: 1, a: e.a, y: gy(e.x, e.z) + 0.1, c: col.set(paint[Math.floor(rnd(e.x + e.z) * paint.length)]) }));

    // l'ancien contenu ne disparaît que lorsque le nouveau est prêt
    this.signals = this.signals.filter((s) => s.cell !== c);
    for (const h of heads) {
      const m = new THREE.Mesh(M.disc, M.lights[0]); m.rotation.y = h.rot; m.position.copy(h.p[0]); G.add(m);
      this.signals.push({ mesh: m, d: h.d, x: h.x, z: h.z, cell: c, phase: rnd(Math.round(h.d / 30)) * 26, heads: [{ p: h.p, m }] });
    }
    if (c.group) this.clear(c.group);
    c.group = G; c.lamps = bulbs; c.dirty = false; this.count++;
    G.traverse((o) => { if (o !== G) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
    for (const s of this.signals) if (s.cell === c) s.mesh.matrixAutoUpdate = true;
    this.group.add(G);
  }

  /** Panneau face au cycliste, avec son dos ; lisible des deux côtés si besoin. */
  private panel(labels: Label[], prop: Buf, c: V3, s: { dirX: number; dirZ: number }, w: number, h: number, text: string, bg: string, fg: string, both: boolean, kind?: Label['kind']) {
    prop.color(both ? bg : '#9aa2a8').box(c[0], c[1] - h / 2, c[2], w / 2, h, 0.02, -s.dirZ, s.dirX);
    for (const k of both ? [-1, 1] : [-1]) labels.push({ text, bg, fg, at: [c[0] + s.dirX * k * 0.035, c[1], c[2] + s.dirZ * k * 0.035], ux: s.dirZ * k, uz: -s.dirX * k, w, h, kind });
  }
  /** Plaque de rue bleue sur son poteau, au bord du trottoir. */
  private street(labels: Label[], prop: Buf, d: number, sg: number, name: string) {
    const g = this.g, gp = this.gaps[sg > 0 ? 1 : 0], from = d;
    while (gp[Math.floor(d / 2)] && d < from + 8) d += 2;
    const i = Math.min(g.n - 1, Math.round(d / g.step)), side = this.walk(i, sg > 0);
    if (!side || gp[Math.floor(d / 2)]) return;
    const w = Math.min(2.2, 0.4 + name.length * 0.08), s = g.at(d), o = sg * Math.max(HALF + 0.45, Math.min(side - 0.2, HALF + 0.45 + w / 2)), x = s.x - s.dirZ * o, z = s.z + s.dirX * o;
    prop.color('#5a646c').pole(x, s.y, z, 0.035, CURB + 2.75);
    this.panel(labels, prop, [x, s.y + CURB + 2.5, z], s, w, 0.38, name, '#1c3f94', '#ffffff', true, 'street');
  }

  /** Tronçon de route entre deux points, découpé plus finement dans les virages pour suivre la ligne des cyclistes. */
  private along(i: number) {
    const g = this.g, a = g.sample(i), b = g.sample(i + 1);
    if (a.dirX * b.dirX + a.dirZ * b.dirZ >= CURVED) return [[a, b]];
    const p = [a, ...[0.25, 0.5, 0.75].map((t) => { const d = a.d + (b.d - a.d) * t; return { ...g.at(d), d }; }), b];
    return p.slice(1).map((q, k) => [p[k], q]);
  }

  /** Panneaux d'entrée et de sortie, avec le vrai nom de la commune. */
  private townSign(i: number, e: (s: { x: number; y: number; z: number; dirX: number; dirZ: number }, o: number, up: number) => V3, prop: Buf, labels: Label[]) {
    const u = this.urban, n = this.g.n, start = i > 0 && !u[i - 1], end = i + 1 < n && !u[i + 1];
    if (!start && !end) return;
    let a = i, b = i;
    while (a > 0 && u[a - 1]) a--;
    while (b + 1 < n && u[b + 1]) b++;
    if ((b - a) * this.g.step < 180) return;
    const m = this.g.sample((a + b) >> 1), s = this.g.sample(i);
    let name = '', bd = 1500, de = false;
    for (const t of this.towns) { const d = Math.min(Math.hypot(t.x - m.x, t.z - m.z), Math.hypot(t.x - s.x, t.z - s.z)); if (d < bd) { bd = d; name = t.name; de = t.de; } }
    if (!name) return;
    const p = e(s, HALF + 1.5, 0), w = Math.min(2.4, 0.7 + name.length * 0.13);
    for (const k of [-1, 1]) prop.color('#9aa2a8').pole(p[0] - s.dirZ * k * w * 0.35, p[1] - 0.3, p[2] + s.dirX * k * w * 0.35, 0.035, 2.4);
    this.panel(labels, prop, [p[0] - s.dirX * 0.06, p[1] + 1.75, p[2] - s.dirZ * 0.06], s, w, de ? 0.8 : 0.6, name, de ? '#ffd21a' : '#fbfbf8', '#17191b', false, de ? (start ? 'ort' : 'ortsende') : start ? 'town' : 'end');
  }

  /** Station-service : auvent, pompes et totem. */
  private pumps(x: number, z: number, n: Near, name: string, prop: Buf, glow: Buf, labels: Label[]) {
    const y = this.g.y(x, z, n) + 0.05, ux = n.dirX, uz = n.dirZ, sg = Math.sign(n.o) || 1;
    prop.color('#8b8e91').box(x, y - 0.5, z, 8, 0.56, 5, ux, uz);
    prop.color('#eceeef').box(x, y + 4.4, z, 7, 0.75, 3.8, ux, uz); prop.color('#c8232c').box(x, y + 4.62, z, 7.04, 0.28, 3.84, ux, uz);
    glow.color('#fff').box(x, y + 4.36, z, 5.5, 0.04, 2.4, ux, uz);
    for (const a of [-4, 4]) { const px = x + ux * a, pz = z + uz * a; prop.color('#d5d8da').pole(px, y, pz, 0.18, 4.4); for (const b of [-1.4, 1.4]) { prop.color('#f4f4f2').box(px + ux * b, y, pz + uz * b, 0.45, 1.6, 0.3, ux, uz); prop.color('#c8232c').box(px + ux * b, y + 1.6, pz + uz * b, 0.45, 0.25, 0.3, ux, uz); } }
    const tx = uz * sg, tz = -ux * sg; // vers la route
    labels.push({ text: (name || 'STATION-SERVICE').toUpperCase(), bg: '#c8232c', fg: '#fff', at: [x + tx * 3.88, y + 4.76, z + tz * 3.88], ux: tz, uz: -tx, w: 5, h: 0.62 });
  }

  /** relief des façades sur téléphone (style dessiné), rassemblé quartier par quartier */
  private trim = new Buf();
  private house(b: Bld, walls: Buf, roof: Buf, prop: Buf, glow: Buf, labels: Label[], bushes: { x: number; z: number; s: number }[], trees: Tree[], alsace: boolean, pave: Buf, cars: { x: number; z: number; a: number; o: number }[]) {
    const g = this.g, p = b.pts, n = p.length / 2, s = b.seed, town = this.urban[b.n.i] === 1, high = g.alt(b.n.i) > 520;
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < n; i++) { const y = g.y(p[i * 2], p[i * 2 + 1]); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (hi - lo > 9) hi = lo + 9;
    const base = lo - 0.7, y0 = Math.min(hi, lo + 1.6) + (b.min < 7 && town ? CURB : 0);
    // genre : la carte le dit rarement, la taille et le voisinage le font deviner
    let k = b.k;
    if (b.role === 'mairie' || b.role === 'gendarmerie' || b.role === 'police') k = 'p'; else if (b.role === 'gare') k = 'g'; else if (b.role === 'pompiers') k = 'f'; else if (b.role === 'ecole') k = 'e';
    // cœur de Metz : tout y est en pierre de Jaumont, d'un jaune doré
    const lat = g.lat - b.cz / KZ, lon = g.lon + b.cx / this.sx, jaumont = lat > 49.112 && lat < 49.126 && lon > 6.163 && lon < 6.185; let hall = false;
    if (jaumont && b.area > 38 && b.st !== STYLE.modern) {
      hall = Math.hypot((lon - 6.17661) * this.sx, (lat - 49.11965) * KZ) < 34 && b.area > 1500; // hôtel de ville, place d'Armes : arcades au rez-de-chaussée
      b = { ...b, role: hall ? 'mairie' : b.role, st: hall ? STYLE.arcade : b.st === STYLE.arcade ? b.st : STYLE.stone, wc: `#${new THREE.Color(String(b.wc || '#e6d0a0')).lerp(new THREE.Color('#dfb566'), 0.5).getHexString()}` };
      if (hall || k === 'i' || (k === 's' && b.h > 7)) k = 'p';
    }
    if (!k) {
      const z = this.area(b.cx, b.cz);
      k = b.area < 38 ? 'd' : z === AREA.industry && b.area > 160 ? 'i' : b.area > 900 ? (z === AREA.built ? 'a' : 'i') : b.area > 380 && !(z === AREA.built) ? 'i' : b.area > 420 ? 'a' : 'h';
      if (k === 'i' && b.role && SHOPS.has(b.role)) k = 's';
      if (k === 's' && jaumont && b.h > 7) k = 'p';
      // en ville, un grand bâtiment haut n'est pas un hangar
      if (k === 'i' && (jaumont || z !== AREA.industry) && b.h > 7.5) { if (b.st === STYLE.stone || b.st === STYLE.arcade) k = 'p'; else if (town && b.area < 4000 && (this.city(b.n.i, 0) || this.city(b.n.i, 1))) k = 'a'; }
    }
    // rue Saint-Jean, à Nancy : des boutiques à tous les rez-de-chaussée
    if (!b.role && b.min < 16 && b.area > 45 && k !== 'c' && k !== 'd' && onSaintJean(lat, lon, 45)) { if (k === 'i' || k === 's') k = 'a'; b = { ...b, role: (['commerce', 'commerce', 'cafe', 'commerce', 'boulangerie', 'commerce', 'restaurant', 'banque'] as const)[Math.floor(rnd(b.seed + 61) * 8)] }; }
    if (b.home && g.home?.look) { ownHouse(b, g.home.look, lo, walls, roof, prop, trees, bushes, g); return; }
    const R = rect(p), boxy = b.area / R.a > 0.84, known = b.rise !== undefined && b.h > 0; // vraie hauteur des murs et du toit
    const r = (q: number) => rnd(s + q);
    let floors = b.h ? Math.max(1, Math.round((b.h - (k === 'h' ? 2.2 : 0.4)) / 3)) : k === 'h' ? (b.area < 62 ? 1 : r(1) < 0.22 && !town ? 1 : b.min < 9 && r(2) < 0.25 ? 3 : 2) : k === 'a' ? 3 + Math.floor(r(1) * 2) : k === 'p' || k === 'e' || k === 'g' ? 2 : k === 'f' ? 2 : 1;
    floors = Math.min(k === 'a' ? 18 : k === 'i' || k === 's' ? 5 : 6, floors);
    if (known && k !== 'i') floors = b.fl && b.h / b.fl > 2.3 && b.h / b.fl < 4.8 ? b.fl : Math.max(1, Math.round((b.h - 0.2) / 2.9));
    if (hall) floors = 3;
    const timber = k === 'h' && (b.st === STYLE.timber || (alsace && b.st !== STYLE.plain && !high && b.min < 40 && floors >= 2 && r(4) < (b.min < 12 ? 0.6 : 0.3)));
    let row: number[] = [ROW.houseG, ROW.houseU], fh = 2.85, wall = String(b.wc || (b.st === STYLE.modern && !alsace ? WALLS_NEW : alsace ? WALLS_ALSACE : WALLS)[Math.floor(r(6) * 8)]);
    let tile = String(b.rc || (high || (k !== 'h' && r(7) < 0.4) ? SLATE : TILES)[Math.floor(r(8) * 5)]);
    if (timber) { row = [r(5) < 0.5 ? ROW.stoneG : ROW.timberG, ROW.timberU]; }
    if (k === 'a') { row = [ROW.flatG, ROW.flatU]; }
    if (k === 'p' || k === 'e' || k === 'g') { row = [ROW.stoneG, ROW.stoneU]; fh = 3.4; wall = b.wc ? String(b.wc) : b.role === 'mairie' ? '#ecdfc4' : ['#e6d5b4', '#dcc7a0', '#e9e1d1'][Math.floor(r(3) * 3)]; }
    if (b.st === STYLE.modern && (k === 'h' || k === 'a')) row = [k === 'a' ? ROW.flatG : ROW.newG, ROW.newU];
    if ((b.st === STYLE.stone || b.st === STYLE.arcade) && (k === 'h' || k === 'p' || k === 'a')) row = [b.st === STYLE.arcade ? ROW.arcade : ROW.stoneG, ROW.stoneU];
    if (k === 'i') { row = [ROW.metal, ROW.metal]; fh = b.h ? Math.min(12, b.h) : 4.5 + r(1) * 2.5; floors = 1; wall = ['#d5d9db', '#b9c4c6', '#cfc6b2', '#a9b7a4', '#c9b79a'][Math.floor(r(3) * 5)]; }
    if (k === 's') { row = b.area > 420 ? [ROW.glass, ROW.metal] : [ROW.shop, ROW.houseU]; if (b.area > 420) { floors = 1; fh = 4.6; wall = '#dfe3e5'; } else if (!b.h) floors = 2; }
    if (k === 'd') { row = [ROW.blank, ROW.blank]; fh = 2.4; floors = 1; }
    const tower = known && !town && g.alt(b.n.i) > 600 && k !== 'c' && b.h > 14 && b.area < 400 && b.h > 1.7 * Math.sqrt(b.area); // tour isolée en montagne : observatoire, relais
    if (tower) {
      row = [ROW.blank, ROW.blank]; if (!b.wc) wall = '#ece9e1';
      const high = b.rise!; b = { ...b, rise: 0, roof: 'flat' };
      if (high > 3) for (let i = 0; i < 6; i++) prop.color(i % 2 ? '#f4f4f2' : '#c8372d').box(R.cx, lo + b.h + (high * i) / 6, R.cz, 0.7 - i * 0.08, high / 6, 0.7 - i * 0.08);
    }
    if (k === 'f') { row = [ROW.blank, ROW.stoneU]; fh = 3.8; wall = '#efe9dd'; }
    if (k === 'c') { row = [ROW.blank, ROW.blank]; fh = Math.min(11, 4 + R.w * 0.65); floors = 1; wall = high ? '#f3eee2' : alsace ? '#e3b7a6' : '#f1e6cd'; tile = known && b.rc ? tile : SLATE[0]; if (known) fh = Math.max(3.5, b.h); }
    if (k === 'r') { // simple auvent
      const y = hi + 3.6; prop.color('#c9ced1'); prop.poly(p, () => y); for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz) || 1; prop.color(b.role === 'essence' ? '#c8232c' : '#8b949a').quad([p[i * 2], y - 0.5, p[i * 2 + 1]], [p[j * 2], y - 0.5, p[j * 2 + 1]], [p[j * 2], y + 0.1, p[j * 2 + 1]], [p[i * 2], y + 0.1, p[i * 2 + 1]], [dz / l, 0, -dx / l]); if (l > 2) prop.color('#777f85').pole(p[i * 2] + (b.cx - p[i * 2]) * 0.08, lo, p[i * 2 + 1] + (b.cz - p[i * 2 + 1]) * 0.08, 0.1, y - lo); }
      return;
    }
    if (known && k !== 'c') {
      let up = Math.max(2.1, lo + b.h - y0);
      if (k === 'd' || k === 'i' || k === 's') { floors = 1; if (k === 's' && up > 6.5) { floors = Math.round(up / 4); } } else while (floors > 1 && up / floors < 2.35) floors--;
      if (b.st === STYLE.arcade && up < 5) up = 5; fh = up / floors;
    }
    const top = y0 + floors * fh;

    // mur tourné vers la route : porte, vitrine, enseigne
    const fe = this.face(b);
    const shop = !hall && !!b.role && SHOPS.has(b.role) && b.role !== 'hotel' && k !== 'i';
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 0.15) continue;
      const nn: V3 = [(bz - az) / l, 0, -(bx - ax) / l], bays = Math.round(l / BAY), u0 = Math.floor(rnd(s + i * 7) * BAYS) / BAYS, u1 = u0 + Math.max(1, bays) / BAYS;
      const face = (rowN: number, ya: number, yb: number, tint: string, sh = 1) => {
        const rw = bays < 1 && rowN !== ROW.metal ? ROW.blank : rowN, v1 = 1 - (rw + 0.02) / ROWS, v0 = 1 - (rw + 0.98) / ROWS;
        walls.color(tint, sh).quad([ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az], nn, [u0, v0, u1, v0, u1, v1, u0, v1]);
      };
      face(ROW.blank, base, y0, '#a79f93', 0.8);
      for (let f = 0; f < floors; f++) face(f === 0 ? (i === fe && shop ? ROW.shop : i !== fe && row[0] === ROW.houseG && b.min < 9 && r(i) < 0.4 ? ROW.blank : row[0]) : row[1], y0 + f * fh, y0 + (f + 1) * fh, f === 0 && shop && i === fe ? '#ffffff' : wall, f ? 1 : 0.96);
      // volets, appuis, balcons et bandeaux en relief sur les façades que l'on longe
      if ((g.rich || drawn.on) && b.min < (g.rich ? 34 : 15) && bays >= 1 && l > 2.4 && nn[0] * (g.at(b.n.d).x - b.cx) + nn[2] * (g.at(b.n.d).z - b.cz) > -2) {
        const rel = g.rich ? prop : this.trim; // téléphone : relief sans ombre portée, deux fois moins de calcul
        const dx = (bx - ax) / l, dz = (bz - az) / l, bw = l / bays, k0 = Math.round(u0 * BAYS), W = bw / BAY;
        const put = (B: Buf, t: number, y: number, out: number, hu: number, h: number, hv: number) => B.box(ax + dx * t + nn[0] * out, y, az + dz * t + nn[2] * out, hu, h, hv, dx, dz);
        for (let f = 0; f < (g.rich ? floors : Math.min(4, floors)); f++) { // téléphone : le haut des immeubles sort de l'image
          const rowN = f ? row[1] : row[0], y1 = y0 + f * fh, V = fh / 3;
          if ((f === 0 && i === fe && shop) || (f === 0 && i !== fe && row[0] === ROW.houseG && b.min < 9 && r(i) < 0.4)) continue;
          const spec = RELIEF[rowN]; if (!spec) continue;
          for (let q = 0; q < bays; q++) {
            const a = (k0 + q) % BAYS, t = (q + 0.5) * bw; if (a % 4 === spec.door) continue;
            const [w, lo1, h] = spec.win(a);
            if (spec.shut) for (const sd of [-1, 1]) rel.color(spec.shut[a % spec.shut.length], 0.94 + rnd(s + q) * 0.12), put(rel, t + sd * w * 0.77 * W, y1 + lo1 * V, 0.03, w * 0.245 * W, h * V, 0.028);
            if (spec.rail && a % 2) {
              const e = w * W * 0.5 + 0.35, yb = y1 + 0.02;
              rel.color(wall, 0.9); put(rel, t, yb - 0.16, 0.42, e, 0.18, 0.42);
              rel.color('#2c3136'); put(rel, t, yb + 1, 0.8, e, 0.045, 0.025); put(rel, t, yb + 0.1, 0.8, e, 0.03, 0.015);
              for (const sd of [-1, 1]) { put(rel, t + sd * e, yb + 1, 0.41, 0.02, 0.045, 0.41); put(rel, t + sd * e, yb, 0.8, 0.02, 1.02, 0.02); }
              for (let c = 1, m = Math.round(e * 2 / (g.rich ? 0.16 : 0.7)); c < m; c++) put(rel, t - e + (2 * e * c) / m, yb + 0.1, 0.8, 0.008, 0.92, 0.008);
            } else if (lo1 > 0.4) { rel.color('#cfc7b8'); put(rel, t, y1 + (lo1 - 0.08) * V, 0.06, (w / 2 + 0.12) * W, 0.07, 0.09);
              if (drawn.on && rnd(s + q * 3 + f * 5) < (g.rich ? 0.5 : 0.35)) { // jardinière de géraniums
                const e = (w / 2) * W, fy = y1 + lo1 * V, tone = ['#e2323c', '#f0557f', '#ff7a2e', '#f4c531'][Math.floor(rnd(s + f) * 4)];
                rel.color('#8a4f2f'); put(rel, t, fy, 0.17, e, 0.16, 0.1); rel.color('#3f8a2c'); put(rel, t, fy + 0.15, 0.18, e * 0.97, 0.12, 0.13);
                for (let c = g.rich ? -2 : -1; c < (g.rich ? 3 : 2); c++) { rel.color(tone, 0.85 + rnd(q + c) * 0.3); put(rel, t + c * e * 0.38, fy + 0.22 + rnd(q * 5 + c) * 0.05, 0.2, e * 0.14, 0.11, 0.09); }
              } }
          }
          if (spec.band && f) { rel.color(wall, 0.96); put(rel, l / 2, y1 - 0.09, 0.04, l / 2 + 0.04, 0.17, 0.07); }
        }
        if (k !== 'd') { // corniche ou gouttière sous le toit, descente d'eau au coin
          if (row[1] === ROW.stoneU || row[1] === ROW.flatU) { rel.color(wall, 0.98); put(rel, l / 2, top - 0.3, 0.1, l / 2 + 0.12, 0.3, 0.16); }
          rel.color('#7d8488'); put(rel, 0.18, y0 - 0.2, 0.07, 0.045, top - y0, 0.045);
        }
      }
      if (drawn.on && shop && i === fe && b.min < 30 && l > 2.5) { // store rayé au-dessus de la vitrine
        const dx = (bx - ax) / l, dz = (bz - az) / l, m = Math.max(4, Math.round((l - 0.6) / 0.45)), e = (l - 0.6) / m, hue = ['#d8323a', '#1f8a5b', '#2767c4', '#e08a1e'][Math.floor(r(11) * 4)], ya = y0 + fh * 0.93, yb = ya - 0.62;
        const at = (t: number, o: number, y: number): V3 => [ax + dx * t + nn[0] * o, y, az + dz * t + nn[2] * o], N: V3 = [nn[0] * 0.45, 0.89, nn[2] * 0.45];
        for (let q = 0; q < m; q++) { const t = 0.3 + q * e; prop.color(q % 2 ? '#fff6e4' : hue).quad(at(t, 0.06, ya), at(t + e, 0.06, ya), at(t + e, 1.25, yb), at(t, 1.25, yb), N); prop.quad(at(t, 1.25, yb), at(t + e, 1.25, yb), at(t + e, 1.25, yb - 0.2), at(t, 1.25, yb - 0.2), nn); }
      }
      if (i === fe) this.frontage(b, k, shop, ax, az, bx, bz, l, nn, y0, prop, labels);
    }

    if (b.gar) this.drive(b, y0, prop, pave, cars);

    if (hall) for (let i = 0; i < n; i++) { // balustrade au bord du toit
      const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz); if (l < 1) continue;
      const at = (t: number): [number, number] => [p[i * 2] + (dx * t) / l, p[i * 2 + 1] + (dz * t) / l], m = at(l / 2);
      prop.color(wall, 1.05).box(m[0], top + 0.1, m[1], l / 2 + 0.2, 0.18, 0.28, dx / l, dz / l); prop.box(m[0], top + 1.15, m[1], l / 2 + 0.2, 0.16, 0.22, dx / l, dz / l);
      for (let t = 0.3; t < l; t += 0.45) { const q = at(t); prop.box(q[0], top + 0.28, q[1], Math.round(t / 0.45) % 9 ? 0.07 : 0.24, 0.9, 0.12, dx / l, dz / l); }
    }
    if (b.cloud) { this.cloudRoof(b, lo, top, wall, tile, walls, roof); return; }
    if (k === 'c') this.steeple(b, R, y0, base, fh, wall, tile, high, walls, roof, prop, glow);

    // -- toit --
    const flat = k !== 'c' && ((known && b.rise! >= 0 && b.rise! < 0.9 && b.area > 14) || b.roof === 'flat' || (!b.roof && !(known && b.rise! > 0.8) && b.st !== STYLE.arcade && b.st !== STYLE.stone && (k === 'a' ? r(9) < 0.55 || floors > 5 : (k === 'i' || k === 's') && b.area > 420 ? r(9) < 0.6 : k === 'd' ? r(9) < 0.45 : false)));
    if (flat) {
      prop.color(known && b.rc ? b.rc : '#8c8f90').poly(p, () => top - 0.05);
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz) || 1; prop.color(wall, 0.92).quad([p[i * 2], top - 0.05, p[i * 2 + 1]], [p[j * 2], top - 0.05, p[j * 2 + 1]], [p[j * 2], top + 0.4, p[j * 2 + 1]], [p[i * 2], top + 0.4, p[i * 2 + 1]], [dz / l, 0, -dx / l]); }
      return;
    }
    const tc = (sh = 1) => roof.color(tile, sh);
    if (boxy && b.ang !== undefined && (b.roof === 'shed' || b.roof === 'hipped')) { this.sloped(b, R, top, wall, tile, walls, roof); return; }
    if (boxy && b.roof !== 'hipped' && b.roof !== 'pyramidal') {
      let { ux, uz, l, w } = R;
      const { cx, cz } = R;
      // maisons mitoyennes des villages lorrains : le faîte suit la rue
      if (b.ang !== undefined) { if (Math.abs(ux * Math.cos(b.ang) + uz * Math.sin(b.ang)) < 0.7) { [ux, uz] = [-uz, ux]; [l, w] = [w, l]; } }
      else if (k === 'h' && !alsace && town && b.min < 14 && l / w < 2.4 && Math.abs(ux * b.n.dirX + uz * b.n.dirZ) < 0.6) { [ux, uz] = [-uz, ux]; [l, w] = [w, l]; }
      const pitch = k === 'c' ? 1.15 : k === 'i' ? 0.22 : k === 'd' ? 0.45 : alsace ? 1.0 : high ? 0.62 : 0.68;
      const rise = known && b.rise! > 0.8 ? Math.min(b.rise!, w * 1.5) : Math.min(k === 'c' ? 11 : k === 'i' ? 3 : 5.2, w * pitch), sl = rise / w, oh = k === 'd' ? 0.2 : 0.45, eave = k === 'i' ? 0.1 : 0.35;
      const P = (a: number, c: number, y: number): V3 => [cx + ux * a - uz * c, y, cz + uz * a + ux * c];
      const nl = Math.hypot(1, sl), len = Math.hypot(w + oh, rise + oh * sl);
      for (const d of [-1, 1]) {
        const nr: V3 = [(-uz * d * sl) / nl, 1 / nl, (ux * d * sl) / nl];
        tc(d > 0 ? 1 : 0.92).quad(P(-l - eave, d * (w + oh), top - oh * sl), P(l + eave, d * (w + oh), top - oh * sl), P(l + eave, 0, top + rise), P(-l - eave, 0, top + rise), nr, [0, 0, (2 * l) / 2.6, 0, (2 * l) / 2.6, len / 2.6, 0, len / 2.6]);
        const v = 1 - 0.5 / ROWS; walls.color(timber ? '#efe4cf' : wall).tri(P(d * l, -w, top), P(d * l, w, top), P(d * l, 0, top + rise), [ux * d, 0, uz * d], 0.03, v);
      }
      if ((k === 'h' || k === 'p') && b.min < 60 && !(b.st === STYLE.modern && r(12) < 0.6)) { const a = (r(11) - 0.5) * l * 1.2, q = P(a, w * 0.25, top + rise * 0.55); roof.color('#a8705a').box(q[0], q[1], q[2], 0.35, rise * 0.45 + 0.9, 0.3, ux, uz); }
    } else {
      // contour quelconque : pans inclinés tout autour, faîte aplati (invisible depuis la rue)
      let t = Math.min(R.w * 0.8, k === 'c' ? 7 : 4), q: number[] | undefined;
      while (t > 0.4 && !(q = inset(p, t))) t *= 0.6;
      const ov = inset(p, -0.35) ?? p;
      if (!q) { tc().poly(p, () => top); return; }
      const rise = known && b.rise! > 0.8 ? Math.min(b.rise!, t * 1.5) : t * (k === 'c' ? 1.05 : alsace ? 0.95 : 0.7);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz) || 1, m = Math.hypot(t, rise);
        tc(0.94 + 0.06 * (i % 2)).quad([ov[i * 2], top - 0.25, ov[i * 2 + 1]], [ov[j * 2], top - 0.25, ov[j * 2 + 1]], [q[j * 2], top + rise, q[j * 2 + 1]], [q[i * 2], top + rise, q[i * 2 + 1]], [((dz / l) * rise) / m, t / m, ((-dx / l) * rise) / m], [0, 0, l / 2.6, 0, l / 2.6, m / 2.6, 0, m / 2.6]);
      }
      tc(0.9).poly(q, () => top + rise);
    }
    if (k === 'h' && b.min > 9 && b.min < 60 && (b.st ?? 0) < 2) for (let q = 0; q < 3; q++) {
      const a = r(20 + q) * 6.28, d = Math.sqrt(b.area) * 0.75 + 2 + r(24 + q) * 4, x = b.cx + Math.cos(a) * d, z = b.cz + Math.sin(a) * d, m = g.near(x, z);
      if (!m || Math.abs(m.o) < 6.5 || this.blocked(x, z)) continue;
      if (q === 0 && r(28) < 0.35) trees.push({ k: r(29) < 0.7 ? 0 : 2, x, z, s: 0.5 + r(30) * 0.3, o: Math.abs(m.o) }); else bushes.push({ x, z, s: 0.8 + r(31 + q) * 0.5 });
    }
  }

  /** Église : hautes fenêtres en arc, contreforts, clocher avec portail, rosace, horloge et flèche (à bulbe dans la montagne). */
  /** Toit à quatre pans ou à une seule pente, d'après le relevé. */
  private sloped(b: Bld, R: ReturnType<typeof rect>, top: number, wall: string, tile: string, walls: Buf, roof: Buf) {
    const oh = 0.35, rise = b.rise!, dx = Math.cos(b.ang!), dz = Math.sin(b.ang!), along = Math.abs(R.ux * dx + R.uz * dz) > 0.7;
    const P = (ux: number, uz: number) => (a: number, c: number, y: number): V3 => [R.cx + ux * a - uz * c, y, R.cz + uz * a + ux * c];
    const face = (B: Buf, a: V3, c: V3, d: V3, e: V3, len: number, run: number) => {
      const n = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).cross(new THREE.Vector3(e[0] - a[0], e[1] - a[1], e[2] - a[2])).normalize(); if (n.y < 0) n.negate();
      B.quad(a, c, d, e, [n.x, n.y, n.z], [0, 0, len / 2.6, 0, len / 2.6, run / 2.6, 0, run / 2.6]);
    };
    const v = 1 - 0.5 / ROWS;
    if (b.roof === 'hipped') {
      const { l, w } = R, p = P(R.ux, R.uz), sl = rise / w, r = Math.max(0, l - w), low = top - oh * sl, run = Math.hypot(w + oh, rise);
      for (const d of [-1, 1]) {
        face(roof.color(tile, d > 0 ? 1 : 0.93), p(-l - oh, d * (w + oh), low), p(l + oh, d * (w + oh), low), p(r, 0, top + rise), p(-r, 0, top + rise), 2 * l, run);
        face(roof.color(tile, 0.96), p(d * (l + oh), -w - oh, low), p(d * (l + oh), w + oh, low), p(d * r, 0, top + rise), p(d * r, 0, top + rise), 2 * w, run);
      }
      return;
    }
    const L = along ? R.l : R.w, W = along ? R.w : R.l, p = P(dx, dz), sl = rise / (2 * L);
    face(roof.color(tile), p(-L - oh, -W - oh, top - oh * sl), p(-L - oh, W + oh, top - oh * sl), p(L + oh, W + oh, top + rise + oh * sl), p(L + oh, -W - oh, top + rise + oh * sl), 2 * W, Math.hypot(2 * L, rise));
    walls.color(wall).quad(p(L, -W, top), p(L, W, top), p(L, W, top + rise), p(L, -W, top + rise), [dx, 0, dz], [0, v, 0, v, 0, v, 0, v]);
    for (const d of [-1, 1]) walls.color(wall, 0.96).tri(p(-L, d * W, top), p(L, d * W, top), p(L, d * W, top + rise), [-dz * d, 0, dx * d], 0.03, v);
  }

  /** Toit compliqué : le relevé laser lui-même, facette par facette ; ce qui est raide est un mur. */
  private cloudRoof(b: Bld, lo: number, top: number, wall: string, tile: string, walls: Buf, roof: Buf) {
    const [cx, cz, u0, u1, s0, nu, nv, l0, w0] = b.cloud!, g = b.cloud!.slice(9), ux = u0 / 1e4, uz = u1 / 1e4, s = s0 / 100, l = l0 / 100, w = w0 / 100, v = 1 - 0.5 / ROWS;
    const X = b.ox! + (cx / 100) * (this.sx / kxAt(this.g.lat)), Z = b.oz! + cz / 100;
    const at = (i: number, j: number): V3 => { const a = Math.min(l, -l + i * s), c = Math.min(w, -w + j * s); return [X + ux * a - uz * c, Math.max(top - 0.3, lo + g[j * nu + i] / 10), Z + uz * a + ux * c]; };
    const on = (i: number, j: number) => { if (i < 0 || j < 0 || i >= nu - 1 || j >= nv - 1) return false; const a = at(i, j), c = at(i + 1, j + 1); return inside(b.pts, (a[0] + c[0]) / 2, (a[2] + c[2]) / 2); };
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
      if (!on(i, j)) continue;
      const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const n = new THREE.Vector3(q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]).cross(new THREE.Vector3(q[3][0] - q[1][0], q[3][1] - q[1][1], q[3][2] - q[1][2])).normalize(); if (n.y < 0) n.negate();
      const uv = q.flatMap((e) => [(e[0] - X) / 2.6, (e[2] - Z) / 2.6]) as [number, number, number, number, number, number, number, number];
      // plié le long du faîte, et non en travers
      if (n.y > 0.42) { if (Math.abs(q[0][1] - q[2][1]) <= Math.abs(q[1][1] - q[3][1])) roof.color(tile).quad(q[0], q[1], q[2], q[3], [n.x, n.y, n.z], uv); else roof.color(tile).quad(q[1], q[2], q[3], q[0], [n.x, n.y, n.z], [uv[2], uv[3], uv[4], uv[5], uv[6], uv[7], uv[0], uv[1]]); }
      else if (b.k !== 'c') roof.color(tile, 0.9).quad(q[0], q[1], q[2], q[3], [n.x, n.y, n.z], uv);
      else walls.color(wall, 0.95).quad(q[0], q[1], q[2], q[3], [n.x, n.y, n.z], [0, v, 0, v, 0, v, 0, v]);
      for (const [di, dj, a, c] of [[-1, 0, 0, 3], [1, 0, 1, 2], [0, -1, 0, 1], [0, 1, 3, 2]]) if (!on(i + di, j + dj)) {
        const A = q[a], C = q[c];
        walls.color(wall).quad([A[0], top - 0.4, A[2]], [C[0], top - 0.4, C[2]], C, A, [ux * di - uz * dj, 0, uz * di + ux * dj], [0, v, 0, v, 0, v, 0, v]);
      }
    }
  }

  private steeple(b: Bld, R: ReturnType<typeof rect>, y0: number, base: number, fh: number, wall: string, tile: string, high: boolean, walls: Buf, roof: Buf, prop: Buf, glow: Buf) {
    const p = b.pts, n = p.length / 2, small = b.area < 95, r = (q: number) => rnd(b.seed + q);
    /** baie en plein cintre posée sur un mur de normale nn, centrée en c */
    const arch = (B: Buf, c: V3, nn: V3, half: number, h: number, out: number) => {
      const P = (a: number, y: number): V3 => [c[0] - nn[2] * a + nn[0] * out, c[1] + y, c[2] + nn[0] * a + nn[2] * out];
      B.quad(P(-half, 0), P(half, 0), P(half, h), P(-half, h), nn);
      for (let i = 0; i < 6; i++) { const u = (i / 6) * Math.PI, v = ((i + 1) / 6) * Math.PI; B.tri(P(0, h), P(Math.cos(u) * half, h + Math.sin(u) * half), P(Math.cos(v) * half, h + Math.sin(v) * half), nn); }
    };
    const disc = (B: Buf, c: V3, nn: V3, rad: number, out: number) => {
      const P = (a: number): V3 => [c[0] - nn[2] * Math.cos(a) * rad + nn[0] * out, c[1] + Math.sin(a) * rad, c[2] + nn[0] * Math.cos(a) * rad + nn[2] * out], o: V3 = [c[0] + nn[0] * out, c[1], c[2] + nn[2] * out];
      for (let i = 0; i < 14; i++) B.tri(o, P((i / 14) * 6.2832), P(((i + 1) / 14) * 6.2832), nn);
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz);
      if (l < 3) continue;
      const nn: V3 = [dz / l, 0, -dx / l], m = Math.max(1, Math.floor(l / 4.6)), hw = small ? 0.4 : 0.62;
      for (let q = 0; q < m; q++) {
        const t = (q + 0.5) / m, c: V3 = [p[i * 2] + dx * t, y0 + fh * 0.3, p[i * 2 + 1] + dz * t];
        prop.color('#e9dcc2'); arch(prop, [c[0], c[1] - 0.18, c[2]], nn, hw + 0.2, fh * 0.36 + 0.18, 0.03);
        prop.color('#6d7f9c'); arch(prop, c, nn, hw, fh * 0.36, 0.06);
        if (q && !small) { const e = q / m; prop.color(wall, 0.9).box(p[i * 2] + dx * e + nn[0] * 0.3, base, p[i * 2 + 1] + dz * e + nn[2] * 0.3, 0.32, y0 - base + fh * 0.78, 0.45, dx / l, dz / l); }
      }
    }
    // clocher à l'ouest, au bout de la nef et dans l'emprise réelle
    const { ux, uz, l } = R, d = ux > 0 ? -1 : 1, q = small ? 0.85 : Math.min(3.1, Math.max(1.7, R.w * 0.42));
    let e = l - q, sd = d;
    find: for (e = l - q; e > 0; e -= 1) for (const f of [d, -d]) if (inside(p, R.cx + ux * f * e, R.cz + uz * f * e)) { sd = f; break find; }
    const x = b.tw?.x ?? R.cx + ux * sd * (e + 0.12), z = b.tw?.z ?? R.cz + uz * sd * (e + 0.12), rise = Math.min(11, R.w * 1.15);
    const spire = b.tw ? Math.max(1, Math.min(q * 4.5, (b.tw.h - fh) * 0.5)) : small ? 1.8 : high ? 0 : q * (3 + r(5) * 1.6), want = small ? fh + rise + 1.6 : fh + Math.max(rise, 5) + 5 + r(3) * 4;
    const h = b.tw ? Math.max(fh + 1.5, b.tw.h + 1 - (high && !small ? 5.2 * q * 0.62 : spire)) : !small && b.h > 16 ? Math.max(fh + 5, Math.min(45, b.h - (spire || q * 3))) : want, v = 1 - 0.5 / ROWS, top = y0 + h;
    for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nq: V3 = [ux * a - uz * c, 0, uz * a + ux * c], E = (m: number, y: number, o = 1): V3 => [x + nq[0] * q * o - nq[2] * m * q * o, y, z + nq[2] * q * o + nq[0] * m * q * o], on = (y: number): V3 => E(0, y);
      walls.color(wall, 0.97).quad(E(-1, base), E(1, base), E(1, top), E(-1, top), nq, [0, v, 0, v, 0, v, 0, v]);
      if (small) { prop.color('#3f362f'); arch(prop, on(top - 1.3), nq, 0.4, 0.6, 0.03); }
      else {
        for (const s of [-0.42, 0.42]) { const c0 = E(s, top - 3.2); prop.color('#e9dcc2'); arch(prop, [c0[0], c0[1] - 0.12, c0[2]], nq, q * 0.25 + 0.12, 1.92, 0.03); prop.color('#40372f'); arch(prop, c0, nq, q * 0.25, 1.8, 0.05); }
        const cy = top - 4.9, cr = Math.min(1.15, q * 0.42); // horloge : cadran éclairé la nuit
        prop.color('#4b4640'); disc(prop, on(cy), nq, cr + 0.12, 0.04); glow.color('#ffffff'); disc(glow, on(cy), nq, cr, 0.07);
        prop.color('#22252a'); const hand = (an: number, len: number, w: number) => { const f = (t: number, s: number): V3 => { const X = Math.sin(an) * t + Math.cos(an) * s, Y = Math.cos(an) * t - Math.sin(an) * s, o = on(cy + Y); return [o[0] - nq[2] * X + nq[0] * 0.1, o[1], o[2] + nq[0] * X + nq[2] * 0.1]; }; prop.quad(f(-0.1, -w), f(-0.1, w), f(len, w), f(len, -w), nq); };
        hand(-0.95, cr * 0.55, 0.06); hand(1.05, cr * 0.82, 0.04);
        if (a === sd) { // portail et rosace
          const hw = Math.min(1.15, q * 0.5), o = on(y0);
          prop.color('#e9dcc2'); arch(prop, o, nq, hw + 0.35, 2.5, 0.05); prop.color('#5b3a26'); arch(prop, o, nq, hw, 2.4, 0.08);
          prop.color('#e9dcc2'); disc(prop, on(y0 + 5.6), nq, hw + 0.15, 0.04); prop.color('#7486b0'); disc(prop, on(y0 + 5.6), nq, hw - 0.1, 0.07);
        }
      }
      // toit du clocher
      const ring = high && !small ? [[1.12, 0], [0.86, 0.5], [0.98, 1.1], [0.92, 1.8], [0.5, 2.6], [0.3, 3], [0.34, 3.4], [0.05, 5.2]].map(([o, y]) => [o, top + y * q * 0.62]) : [[1.12, top], [0.72, top + spire * 0.2], [0.02, top + spire]];
      for (let i = 0; i + 1 < ring.length; i++) {
        const [o0, ya] = ring[i], [o1, yb] = ring[i + 1], run = (o0 - o1) * q, hh = yb - ya, m = Math.hypot(run, hh) || 1;
        roof.color(tile, 0.9 + 0.1 * Math.abs(a)).quad(E(-1, ya, o0), E(1, ya, o0), E(1, yb, o1), E(-1, yb, o1), [(nq[0] * hh) / m, run / m, (nq[2] * hh) / m], [0, 0, (2 * q) / 2.6, 0, (2 * q) / 2.6, m / 2.6, 0, m / 2.6]);
      }
    }
    prop.color('#d8c8a8').box(x, top - 0.3, z, q + 0.14, 0.32, q + 0.14, ux, uz);
    // croix, et coq sur les vrais clochers
    const tip = high && !small ? top + 5.2 * q * 0.62 : top + spire;
    prop.color('#c9a94a').pole(x, tip - 0.2, z, 0.06, 1.7); prop.box(x, tip + 0.75, z, 0.42, 0.1, 0.05, -uz, ux);
    if (!small) { prop.box(x, tip + 1.5, z, 0.3, 0.22, 0.04, ux, uz); prop.box(x + ux * 0.28, tip + 1.62, z + uz * 0.28, 0.1, 0.32, 0.04, ux, uz); }
  }

  /** Ce qui fait reconnaître un bâtiment depuis la rue. */
  private frontage(b: Bld, k: string, shop: boolean, ax: number, az: number, bx: number, bz: number, l: number, n: V3, y: number, prop: Buf, labels: Label[]) {
    const ux = (bx - ax) / l, uz = (bz - az) / l, mx = (ax + bx) / 2, mz = (az + bz) / 2, r = (q: number) => rnd(b.seed + q);
    const at = (a: number, out: number, up: number): V3 => [mx + ux * a + n[0] * out, y + up, mz + uz * a + n[2] * out];
    if (k === 'd' && l > 2.4 && b.min < 60) { const w = Math.min(1.2, l * 0.4); prop.color(['#e9e7e1', '#8a6a4c', '#cfd3d4'][Math.floor(r(2) * 3)]).quad(at(-w, 0.03, 0), at(w, 0.03, 0), at(w, 0.03, 2), at(-w, 0.03, 2), n); }
    if (k === 'f' || b.role === 'pompiers') { const c = Math.max(1, Math.min(4, Math.floor(l / 4.2))); for (let i = 0; i < c; i++) { const o = (i - (c - 1) / 2) * 4; prop.color('#c8232c').quad(at(o - 1.6, 0.04, 0), at(o + 1.6, 0.04, 0), at(o + 1.6, 0.04, 3.2), at(o - 1.6, 0.04, 3.2), n); prop.color('#e9eef1').quad(at(o - 1.4, 0.06, 1.7), at(o + 1.4, 0.06, 1.7), at(o + 1.4, 0.06, 2.2), at(o - 1.4, 0.06, 2.2), n); } }
    if (b.home) { // auvent jaune au-dessus de l'entrée
      const w = Math.min(1.5, l * 0.4); prop.color('#ffc914').quad(at(-w, 0.05, 2.95), at(w, 0.05, 2.95), at(w, 1.2, 2.55), at(-w, 1.2, 2.55), [n[0] * 0.4, 0.9, n[2] * 0.4]);
    }
    if (!b.role || b.min > 95) return;
    const S = SIGN[b.role], generic = (b.de ? GENERIC_DE : GENERIC)[b.role] ?? '', text = ((b.de ? SIGN_DE[b.role] : S.text) ?? (b.name || generic)).toUpperCase();
    const w = Math.min(l * 0.86, Math.max(2.2, 0.8 + text.length * 0.3)), top = b.role === 'pompiers' ? 3.75 : k === 'p' || k === 'e' || k === 'g' ? 3.4 : 2.98;
    const bg = b.role === 'commerce' ? /^TABAC/.test(text) ? '#c4202b' : ['#2f4858', '#7a2e39', '#365a3d', '#3b3f45', '#805b1f'][Math.floor(r(3) * 5)] : S.bg;
    labels.push({ text, bg, fg: S.fg, at: at(0, 0.09, top), ux: -ux, uz: -uz, w, h: w / Math.max(4.2, Math.min(9, text.length * 0.55)) });
    if (shop && b.min > 4.4 + 1.1) { // store de la vitrine
      const c = [bg, '#f1ece0'], a = Math.min(l / 2 - 0.2, 3.2), m = 8;
      for (let i = 0; i < m; i++) { const u = -a + (2 * a * i) / m, v = u + (2 * a) / m; prop.color(c[i % 2]).quad(at(u, 0.05, 2.68), at(v, 0.05, 2.68), at(v, 1.15, 2.2), at(u, 1.15, 2.2), [n[0] * 0.4, 0.9, n[2] * 0.4]); }
    }
    if ((b.role === 'cafe' || b.role === 'restaurant') && b.min > 7.2) for (let i = 0; i < Math.min(4, l / 2.6); i++) { const q = at(-l / 2 + 1.3 + i * 2.4, 1.9, 0.02); prop.color('#6b4a30').box(q[0], q[1] + 0.7, q[2], 0.36, 0.05, 0.36, ux, uz); prop.color('#3b3f45').pole(q[0], q[1], q[2], 0.04, 0.7); prop.color('#a3352c'); for (const e of [-0.65, 0.65]) { prop.box(q[0] + ux * e, q[1] + 0.42, q[2] + uz * e, 0.18, 0.05, 0.18, ux, uz); prop.box(q[0] + ux * e * 1.28, q[1] + 0.42, q[2] + uz * e * 1.28, 0.02, 0.45, 0.18, ux, uz); } }
    if (b.role === 'pharmacie') { const q = at(l / 2 - 0.4, 0.75, 3.1); prop.color('#19c465'); prop.box(q[0], q[1], q[2], 0.45, 0.28, 0.06, n[0], n[2]); prop.box(q[0], q[1] - 0.31, q[2], 0.15, 0.9, 0.06, n[0], n[2]); }
    if (b.role === 'mairie' || b.role === 'gendarmerie') for (const e of b.role === 'mairie' ? [-0.35, 0, 0.35] : [0]) { // drapeaux
      const q = at(e, 0.1, 4.5), o = at(e * 2.6, 1.1, 5.7); prop.color('#d8d8d4').quad(q, [q[0], q[1] + 0.06, q[2]], [o[0], o[1] + 0.06, o[2]], o, [ux, 0, uz]);
      ['#2b4a9b', '#f5f5f2', '#d2313a'].forEach((c, i) => { const f = (t: number, d: number): V3 => [q[0] + (o[0] - q[0]) * t, q[1] + (o[1] - q[1]) * t - d, q[2] + (o[2] - q[2]) * t]; prop.color(c).quad(f(0.4 + i * 0.2, 0), f(0.6 + i * 0.2, 0), f(0.6 + i * 0.2, 0.75), f(0.4 + i * 0.2, 0.75), [ux, 0, uz]); });
    }
    if (b.role === 'essence') this.pumps(mx + n[0] * 8, mz + n[2] * 8, { ...b.n }, b.name ?? '', prop, new Buf(), []);
  }

  /** Porte de garage, allée jusqu'à la rue et parfois la voiture devant. */
  private drive(b: Bld, y: number, prop: Buf, pave: Buf, cars: { x: number; z: number; a: number; o: number }[]) {
    const { x, z, nx, nz, w } = b.gar!, g = this.g, ux = -nz, uz = nx, r = (q: number) => rnd(b.seed + q);
    const at = (a: number, out: number, up: number): V3 => [x + ux * a + nx * out, y + up, z + uz * a + nz * out], N: V3 = [nx, 0, nz];
    const face = (a: number, h0: number, h1: number, out: number, col: string) => prop.color(col).quad(at(-a, out, h0), at(a, out, h0), at(a, out, h1), at(-a, out, h1), N);
    const col = ['#f1f1ee', '#f1f1ee', '#565d63', '#8a6446', '#dcdedd'][Math.floor(r(62) * 5)];
    // le mur recouvre la fenêtre de la travée, puis la porte et ses rainures
    face(w + 0.13, 0, 2.38, 0.05, '#d9d6cf'); face(w, 0, 2.2, 0.075, col);
    prop.color(col, 0.72); for (let i = 1; i < 5; i++) { const q = at(0, 0.075, i * 0.44); prop.box(q[0], q[1], q[2], w, 0.025, 0.012, ux, uz); }
    // allée : du seuil au bord de la chaussée, en suivant le terrain
    let last: [V3, V3, number] | undefined, L = 0; const hue = ['#b8aca0', '#a5a5a3', '#c4bcb0', '#a89a8c'][Math.floor(r(63) * 4)], W = w + 0.35;
    for (let s = 0; s < 34; s += 1.2) {
      const m = g.near(x + nx * s, z + nz * s); if (!m) break;
      const ao = Math.abs(m.o), end = ao < HALF + 0.9, f = (a: number): V3 => { const px = x + ux * a + nx * s, pz = z + uz * a + nz * s; return [px, ao < HALF + 2.4 ? g.at(m.d).y + 0.05 : Math.max(g.y(px, pz) + 0.07, y - 0.02 - s * 0.22), pz]; }, now: [V3, V3, number] = [f(-W), f(W), s];
      if (last) pave.color(hue).quad(last[0], last[1], now[1], now[0], [0, 1, 0], [0, last[2] / 1.6, (W * 2) / 1.6, last[2] / 1.6, (W * 2) / 1.6, s / 1.6, 0, s / 1.6]);
      last = now; if (end) break; if (ao > HALF + 2.2) L = s;
    }
    if (L > 5 && r(64) < 0.5) { const s = Math.min(L - 2.3, 3.1 + r(65)); cars.push({ x: x + nx * s, z: z + nz * s, a: Math.atan2(nx, nz) + (r(66) < 0.6 ? Math.PI : 0), o: Math.abs(b.n.o) }); }
  }

  /** Terrain de sport : lignes, buts, filet et clôture, posés dans le vrai contour. */
  private pitch(s: Spot, prop: Buf, mark: Buf) {
    const R = rect(s.ring!), g = this.g, far = Math.abs(s.n.o) > 160; let { ux, uz, l, w } = R; if (w > l) { [ux, uz] = [-uz, ux]; [l, w] = [w, l]; }
    const P = (a: number, c: number): [number, number] => [R.cx + ux * a - uz * c, R.cz + uz * a + ux * c], Y = (a: number, c: number) => g.y(...P(a, c));
    const line = (a0: number, c0: number, a1: number, c1: number, t = 0.06) => {
      const L = Math.hypot(a1 - a0, c1 - c0), m = Math.max(1, Math.ceil(L / 5)), da = (-(c1 - c0) / L) * t, dc = ((a1 - a0) / L) * t; mark.color('#eef0ea');
      const q = (i: number, k: number): V3 => { const a = a0 + ((a1 - a0) * i) / m + da * k, c = c0 + ((c1 - c0) * i) / m + dc * k, [x, z] = P(a, c); return [x, g.y(x, z) + 0.05, z]; };
      for (let i = 0; i < m; i++) mark.quad(q(i, -1), q(i, 1), q(i + 1, 1), q(i + 1, -1), [0, 1, 0]);
    };
    const box = (a: number, c: number, up: number, ha: number, h: number, hc: number, col: string, y = Y(a, c)) => { const [x, z] = P(a, c); prop.color(col).box(x, y + up, z, ha, h, hc, ux, uz); };
    const ring = (fn: (x: number, z: number, x1: number, z1: number, len: number) => void, step: number) => { const r = s.ring!; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, L = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]), m = Math.max(1, Math.round(L / step)); for (let q = 0; q < m; q++) { const f = (t: number, o: number) => r[i + o] + (r[j + o] - r[i + o]) * t; fn(f(q / m, 0), f(q / m, 1), f((q + 1) / m, 0), f((q + 1) / m, 1), L / m); } } };
    const rail = (h: number, col: string, step: number, rows: number[]) => ring((x, z, x1, z1, len) => {
      const n = g.near((x + x1) / 2, (z + z1) / 2); if (!n || Math.abs(n.o) < 6 || this.blocked(x, z)) return;
      const y = g.y(x, z), y1 = g.y(x1, z1); prop.color(col).pole(x, y - 0.2, z, 0.035, h + 0.2);
      for (const e of rows) { const t = 0.03; prop.quad([x, y + e - t, z], [x1, y1 + e - t, z1], [x1, y1 + e + t, z1], [x, y + e + t, z], [(z1 - z) / len, 0.3, -(x1 - x) / len]); prop.quad([x, y + e - t, z], [x1, y1 + e - t, z1], [x1, y1 + e + t, z1], [x, y + e + t, z], [-(z1 - z) / len, 0.3, (x1 - x) / len]); }
    }, step);
    const goal = (e: number, a: number, W: number, H: number, D: number) => {
      const y = Y(a * e, 0), k = '#f7f8f6'; for (const c of [-W, W]) { box(a * e, c, 0, 0.06, H, 0.06, k, y); box((a + D) * e, c, 0, 0.03, H * 0.75, 0.03, '#c9cecf', y); } box(a * e, 0, H, 0.06, 0.12, W + 0.06, k, y);
      if (far || !g.rich) return;
      for (let c = -W; c <= W + 0.01; c += W / 8) box((a + D) * e, c, 0, 0.008, H * 0.75, 0.008, '#dfe3e2', y); for (let h = 0.3; h < H * 0.75; h += 0.4) box((a + D) * e, 0, h, 0.008, 0.016, W, '#dfe3e2', y);
    };
    if (s.k === 'foot') {
      const big = l > 40, A = l - (big ? 4 : 1.5), B = w - (big ? 4 : 1.5); if (A < 12 || B < 8) return;
      line(-A, -B, A, -B); line(-A, B, A, B); line(-A, -B, -A, B); line(A, -B, A, B); line(0, -B, 0, B);
      const rad = Math.min(9.15, B * 0.3); if (!far) for (let i = 0; i < 28; i++) { const t = (i / 28) * 6.2832, u = ((i + 1) / 28) * 6.2832; line(Math.cos(t) * rad, Math.sin(t) * rad, Math.cos(u) * rad, Math.sin(u) * rad); }
      for (const e of [-1, 1]) {
        if (big) for (const [d, h] of [[16.5, 20.15], [5.5, 9.16]]) { const c = Math.min(h, B - 2); line(e * A, -c, e * (A - d), -c); line(e * A, c, e * (A - d), c); line(e * (A - d), -c, e * (A - d), c); }
        goal(e, A, big ? 3.66 : 2.5, big ? 2.44 : 2, 1.8);
      }
      if (big) { rail(1.1, '#eff1f0', 2.6, [1.08]); for (const e of [-1, 1]) for (const c of [-1, 1]) { box(e * A, c * B, 0, 0.02, 1.5, 0.02, '#f2c21a'); } }
    } else if (s.k === 'tennis') {
      const courts = Math.max(1, Math.round((w * 2) / 18)); for (let q = 0; q < courts; q++) {
        const c = ((q + 0.5) / courts - 0.5) * w * 2, A = Math.min(11.885, l - 1), k = A / 11.885, B = 5.485 * k, S = 4.115 * k, T = 6.4 * k;
        line(-A, c - B, A, c - B); line(-A, c + B, A, c + B); line(-A, c - S, A, c - S); line(-A, c + S, A, c + S); line(-A, c - B, -A, c + B); line(A, c - B, A, c + B); line(-T, c - S, -T, c + S); line(T, c - S, T, c + S); line(-T, c, T, c);
        box(0, c, 0.92, 0.03, 0.08, B + 0.9, '#f5f6f4'); box(0, c, 0.05, 0.012, 0.86, B + 0.9, '#39433f'); for (const e of [-1, 1]) box(0, c + e * (B + 0.9), 0, 0.05, 1.08, 0.05, '#2f5a44');
      }
      rail(3, '#3f6a54', 3, far ? [0.1, 3] : [0.1, 0.7, 1.3, 1.9, 2.5, 3]);
    } else {
      const A = l - 0.8; for (const e of [-1, 1]) { goal(e, A, 1.5, 2, 0.7); box(e * A, 0, 3.05, 0.05, 1.05, 0.9, '#f0f2f3'); box(e * (A - 0.4), 0, 3.05, 0.25, 0.04, 0.25, '#d8502c'); }
      line(0, -w + 0.4, 0, w - 0.4); rail(1.1, '#4f7f9e', 2, [0.15, 0.4, 0.65, 0.9, 1.1]);
    }
  }

  /** Enseignes et panneaux d'un carré : une seule image, donc un seul dessin. */
  private plates(L: Label[], G: THREE.Group) {
    if (!L.length) return;
    L = L.slice(0, 64);
    const cols = 2, rows = Math.max(1, Math.ceil(L.length / cols)), H = 2 ** Math.ceil(Math.log2(rows)) * 64, c = document.createElement('canvas');
    c.width = 1024; c.height = H;
    const x = c.getContext('2d')!, B = new Buf();
    L.forEach((l, i) => {
      const px = (i % cols) * 512, py = Math.floor(i / cols) * 64;
      x.fillStyle = l.bg; x.fillRect(px, py, 512, 64);
      if (l.kind === 'street' || l.kind === 'ort' || l.kind === 'ortsende') { x.strokeStyle = l.fg; x.lineWidth = 3; x.strokeRect(px + 7, py + 7, 498, 50); }
      else if (l.kind) { x.strokeStyle = '#d2222d'; x.lineWidth = 9; x.strokeRect(px + 6, py + 6, 500, 52); }
      x.fillStyle = l.fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = "700 42px 'Barlow Condensed', sans-serif";
      // la case est étirée à la forme du panneau : on compense pour que les lettres gardent leurs proportions
      const ratio = (l.w / l.h) / 8; x.save(); x.translate(px + 256, py + 35); x.scale(1 / ratio, 1); x.fillText(l.text, 0, 0, 470 * ratio); x.restore();
      if (l.kind === 'end' || l.kind === 'ortsende') { x.strokeStyle = '#d2222d'; x.lineWidth = 8; x.beginPath(); x.moveTo(px + 10, py + 56); x.lineTo(px + 502, py + 8); x.stroke(); }
      const [ax, ay, az] = l.at, w = l.w / 2, h = l.h / 2, u0 = (px + 2) / 1024, u1 = (px + 510) / 1024, v1 = 1 - (py + 2) / H, v0 = 1 - (py + 62) / H;
      // (ux,uz) : de gauche à droite pour qui lit le panneau
      B.color('#ffffff').quad([ax - l.ux * w, ay - h, az - l.uz * w], [ax + l.ux * w, ay - h, az + l.uz * w], [ax + l.ux * w, ay + h, az + l.uz * w], [ax - l.ux * w, ay + h, az - l.uz * w], [-l.uz, 0, l.ux], [u0, v0, u1, v0, u1, v1, u0, v1]);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = B.mesh(new THREE.MeshLambertMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.22 }))!;
    m.userData.own = true;
    G.add(m);
  }

  /** Arbres dessinés selon la puissance de l'appareil. */
  setDetail(k: number) { this.detail = k; for (const c of this.live) c.group?.traverse((o) => { if (o.userData.full) (o as THREE.InstancedMesh).count = Math.ceil(o.userData.full * k); }); }
}

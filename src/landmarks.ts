// Monuments modélisés à la main, reconnaissables de loin : cathédrale et Temple Neuf de Metz, Waves, aqueduc de Jouy,
// place Duroc, églises de village… Emprises et hauteurs : OpenStreetMap et IGN (BD TOPO, photo aérienne).
import * as THREE from 'three';
import { Buf, type V3 } from './buf';
import { enrich } from './look';
import { HEIGHTS, MID, RAYS, REACH, STEPS } from './pompidou';
import { allemands, arsenal, CHURCHES, church, gare, gouverneur, gymnase, halle, jeanneDArc, justice, mairie, mairieCuvry, nec, nonnains, sainteTherese, saintJoseph, saintLouis, serpenoise, stade, templiers } from './metz';
import { nancy } from './nancy';
import { NANCY } from './nancydata';
import { gand, isLit } from './gand';
import { GAND } from './ganddata';
import { weatherize } from './sky';
import { KZ, kxAt, type RealData } from './real';

interface Ground { lat: number; lon: number; y: (x: number, z: number) => number; route: (x: number, z: number) => number; /** le parcours, point par point */ line: () => { x: number; z: number; dirX: number; dirZ: number }[] }
export type Pt = [number, number];
/** Monuments posés sur n'importe quel parcours qui passe à côté ; les bâtiments de la carte sont retirés dans ce rayon (m). */
export const KNOWN: { id: string; lat: number; lon: number; clear: number; /** retire tout bâtiment d'au moins cette surface, et pas seulement les églises */ any?: number; /** emprise [axe est, axe sud, u0, u1, v0, v1] : tout bâtiment dont le centre est dedans est retiré */ box?: number[] }[] = [{ id: 'sacrecoeur', lat: 48.886645, lon: 2.34301, clear: 66 },
  { id: 'cathedrale', lat: 49.12022, lon: 6.17565, clear: 62 }, { id: 'temple', lat: 49.12064, lon: 6.17195, clear: 24 },
  { id: 'pompidou', lat: 49.1083, lon: 6.1817, clear: 62, any: 0 }, { id: 'muse', lat: 49.105713, lon: 6.18229, clear: 45, any: 15000 },
  { id: 'gare', lat: 49.109672, lon: 6.177241, clear: 1, box: [0.8276, -0.5614, -135, 122, -45, 30] }, { id: 'allemands', lat: 49.1178, lon: 6.1856, clear: 1, box: [1, 0, -32, 26, -32, 14] },
  { id: 'serpenoise', lat: 49.112591, lon: 6.170986, clear: 12, any: 0 }, { id: 'nonnains', lat: 49.115099, lon: 6.169347, clear: 12, any: 500 }, { id: 'templiers', lat: 49.11447, lon: 6.169814, clear: 10, any: 0 },
  { id: 'joseph', lat: 49.10045, lon: 6.15618, clear: 1, box: [0.6, -0.8, -40, 26, -20, 21] }, { id: 'jeanne', lat: 49.09071, lon: 6.15392, clear: 1, box: [-0.857, -0.515, -26, 40, -18, 16] },
  { id: 'therese', lat: 49.10606, lon: 6.16691, clear: 1, box: [0.64, -0.77, -30, 44, -14, 22] }, { id: 'augny', lat: 49.05925, lon: 6.12058, clear: 1, box: [0.93, -0.36, -20, 21, -16, 9] },
  { id: 'mairie-montigny', lat: 49.1, lon: 6.15285, clear: 0 }, { id: 'mairie-augny', lat: 49.0586, lon: 6.12265, clear: 0 },
  { id: 'segolene', lat: 49.121595, lon: 6.180464, clear: 1, box: [0.905, -0.426, -24, 24, -18, 18] },
  { id: 'vincent', lat: 49.123518, lon: 6.173064, clear: 1, box: [0.798, 0.602, -40, 40, -24, 24] },
  { id: 'notredame', lat: 49.116653, lon: 6.177489, clear: 1, box: [-0.881, -0.474, -27, 27, -16, 16] },
  { id: 'martin', lat: 49.114506, lon: 6.177077, clear: 1, box: [0.841, 0.541, -27, 27, -14, 14] },
  { id: 'maximin', lat: 49.115844, lon: 6.183741, clear: 1, box: [0.907, -0.42, -22, 22, -14, 14] },
  { id: 'eucaire', lat: 49.118016, lon: 6.184088, clear: 1, box: [0.979, -0.204, -26, 26, -14, 14] },
  { id: 'stade', lat: 49.109774, lon: 6.159522, clear: 1, box: [0.829, 0.559, -125, 92, -70, 90] }, { id: 'saintlouis', lat: 49.1166, lon: 6.1793, clear: 1, box: [1, 0, -62, -30, -21, 44] }, { id: 'saintlouis-nord', lat: 49.1166, lon: 6.1793, clear: 1, box: [0.985, -0.17, -48, -18, -72, -28] },
  { id: 'arsenal', lat: 49.114816, lon: 6.171186, clear: 1, box: [0.835, 0.55, -50, 3, -3, 93] }, { id: 'justice', lat: 49.117525, lon: 6.170594, clear: 1, box: [0.8, 0.6, -4, 80, -6, 76] }, { id: 'gouverneur', lat: 49.1137, lon: 6.1685, clear: 1, box: [1, 0, -20, 22, 5, 70] },
  { id: 'gymnase-cuvry', lat: 49.038014, lon: 6.161798, clear: 60, any: 2000 }, { id: 'halle-cuvry', lat: 49.039118, lon: 6.16189, clear: 9, any: 350 },
  { id: 'nec', lat: 49.0615, lon: 6.1629, clear: 25, any: 2000 }, { id: 'mairie-marly', lat: 49.05995, lon: 6.1548, clear: 0 }, { id: 'mairie-cuvry', lat: 49.04152, lon: 6.15959, clear: 9, any: 300 },
  // mêmes modèles que dans la démo, posés sur tout parcours voisin
  { id: 'cuvry', lat: 49.04402, lon: 6.159201, clear: 26 }, { id: 'opera', lat: 49.12171, lon: 6.1727, clear: 0 }, { id: 'arry', lat: 48.99589, lon: 6.05857, clear: 25 }, { id: 'aqueduc', lat: 49.0653, lon: 6.08, clear: 1 },
  ...NANCY, ...GAND];
/** axe de chaque église, de la façade vers le chœur */
const AXIS: Record<string, Pt> = { joseph: [0.6, -0.8], augny: [0.9326, -0.361], segolene: [0.905, -0.426], vincent: [0.798, 0.602], notredame: [-0.881, -0.474], martin: [0.841, 0.541], maximin: [0.907, -0.42], eucaire: [0.979, -0.204], };
const SEE = 1700; // visible jusqu'à cette distance

// ---------- Planche de pierre : fenêtres gothiques, rosace, portails, vitrines (cases de 256 × 512) ----------
export const C = { blank: 0, lancet: 1, aisle: 2, great: 3, portal: 4, belfry: 5, rail: 6, rose: 7, roman: 8, romanDoor: 9, shop: 10, plainWin: 11, arcade: 12, tracery: 13, oneWin: 14, shopSign: 15 } as const;
const COLS = 8, ROWS = 2;
/** mur lisse, sans pierres ; vitrage nu, sans vitrine */
export const SMOOTH = -1, GLASS = 100 + C.shop;

function plate(size: number, night: boolean) {
  const c = document.createElement('canvas'); c.width = size; c.height = size / 2;
  const x = c.getContext('2d')!; x.scale(size / 2048, size / 2048);
  x.fillStyle = night ? '#000' : '#fff'; x.fillRect(0, 0, 2048, 1024);
  const cell = (k: number, f: () => void) => { x.save(); x.beginPath(); x.rect((k % COLS) * 256, Math.floor(k / COLS) * 512, 256, 512); x.clip(); x.translate((k % COLS) * 256, Math.floor(k / COLS) * 512); f(); x.restore(); };
  const stones = () => {
    if (night) return;
    for (let j = 0; j < 26; j++) for (let i = -1; i < 7; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '96,74,40' : '255,250,232'},${0.04 + Math.random() * 0.12})`; x.fillRect(i * 42 + (j % 2) * 21, j * 20, 41, 19); }
    x.fillStyle = 'rgba(70,52,28,.10)'; for (let j = 0; j < 26; j++) x.fillRect(0, j * 20, 256, 1.5);
  };
  /** arc brisé (ou plein cintre) de demi-largeur w, naissance à y, pied à b */
  const arch = (cx: number, w: number, y: number, b: number, round = false) => { x.beginPath(); x.moveTo(cx - w, b); x.lineTo(cx - w, y); if (round) x.arc(cx, y, w, Math.PI, 0); else { x.quadraticCurveTo(cx - w * 0.92, y - w * 1.05, cx, y - w * 1.55); x.quadraticCurveTo(cx + w * 0.92, y - w * 1.05, cx + w, y); } x.lineTo(cx + w, b); x.closePath(); };
  const glass = (top: number, bottom: number) => { const g = x.createLinearGradient(0, top, 0, bottom); if (night) { g.addColorStop(0, '#ffb45e'); g.addColorStop(0.5, '#d77a3a'); g.addColorStop(1, '#a55a7a'); } else { g.addColorStop(0, '#5673a8'); g.addColorStop(0.5, '#665f9a'); g.addColorStop(1, '#40578a'); } return g; };
  /** vitrail : petits carreaux colorés sous un remplage de pierre */
  const stained = (cx: number, w: number, y: number, b: number, lights: number, round = false) => {
    if (!night) { arch(cx, w + 15, y, b + 8, round); x.fillStyle = '#b39a6e'; x.fill(); arch(cx, w + 9, y, b + 4, round); x.fillStyle = '#6d5a3c'; x.fill(); }
    x.save(); arch(cx, w, y, b, round); x.clip(); x.fillStyle = glass(y - w * 1.5, b); x.fillRect(cx - w, y - w * 2, w * 2, b - y + w * 2);
    const pal = night ? ['#ffd27a', '#ff8a4c', '#e2566a', '#7aa0ff', '#ffe9b0'] : ['#8aa2e0', '#c25f66', '#e0bd58', '#5fa0ae', '#9a70ba', '#b4cbf0'];
    for (let i = 0; i < w * (b - y + w * 1.5) / 34; i++) { x.globalAlpha = 0.25 + Math.random() * 0.5; x.fillStyle = pal[Math.floor(Math.random() * pal.length)]; x.fillRect(cx - w + Math.random() * w * 2, y - w * 1.5 + Math.random() * (b - y + w * 1.5), 6, 9); }
    x.globalAlpha = 1; x.strokeStyle = night ? '#000' : '#d8c496'; x.lineWidth = Math.max(3.5, w * 0.065);
    for (let i = 1; i < lights; i++) { x.beginPath(); x.moveTo(cx - w + (i * 2 * w) / lights, b); x.lineTo(cx - w + (i * 2 * w) / lights, y + 4); x.stroke(); }
    const lw = w / lights; for (let i = 0; i < lights; i++) { x.beginPath(); x.arc(cx - w + (2 * i + 1) * lw, y + 4, lw, Math.PI, 0); x.stroke(); }
    if (w > 30) for (const [dx, dy, r] of [[0, -w * 0.78, w * 0.34], [-w * 0.45, -w * 0.3, w * 0.24], [w * 0.45, -w * 0.3, w * 0.24]]) { x.beginPath(); x.arc(cx + dx, y + dy, r, 0, 7); x.stroke(); x.beginPath(); x.arc(cx + dx, y + dy, r * 0.45, 0, 7); x.stroke(); }
    for (let q = b - 60; q > y; q -= 60) { x.lineWidth = 2; x.beginPath(); x.moveTo(cx - w, q); x.lineTo(cx + w, q); x.stroke(); }
    x.restore();
  };
  const rose = (cx: number, cy: number, r: number) => {
    if (!night) { x.beginPath(); x.arc(cx, cy, r + 12, 0, 7); x.fillStyle = '#b39a6e'; x.fill(); x.beginPath(); x.arc(cx, cy, r + 5, 0, 7); x.fillStyle = '#6d5a3c'; x.fill(); }
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); x.fillStyle = glass(cy - r, cy + r); x.fillRect(cx - r, cy - r, r * 2, r * 2);
    const pal = night ? ['#ffd27a', '#ff8a4c', '#7aa0ff'] : ['#6e7fb0', '#a3555a', '#c2a24a', '#4f7f8a'];
    for (let i = 0; i < r * 6; i++) { const a = Math.random() * 7, q = Math.sqrt(Math.random()) * r; x.globalAlpha = 0.6; x.fillStyle = pal[i % pal.length]; x.fillRect(cx + Math.cos(a) * q, cy + Math.sin(a) * q, 6, 6); }
    x.globalAlpha = 1; x.strokeStyle = night ? '#000' : '#d8c496'; x.lineWidth = r * 0.05;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; x.beginPath(); x.moveTo(cx + Math.cos(a) * r * 0.22, cy + Math.sin(a) * r * 0.22); x.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8); x.stroke(); x.beginPath(); x.arc(cx + Math.cos(a + 0.196) * r * 0.82, cy + Math.sin(a + 0.196) * r * 0.82, r * 0.15, 0, 7); x.stroke(); }
    for (const q of [0.22, 0.52]) { x.beginPath(); x.arc(cx, cy, r * q, 0, 7); x.stroke(); }
    x.restore();
  };
  const hole = (cx: number, w: number, y: number, b: number, round = false) => { if (night) return; arch(cx, w + 9, y, b + 4, round); x.fillStyle = '#b39a6e'; x.fill(); arch(cx, w, y, b, round); x.fillStyle = '#2f2a26'; x.fill(); x.fillStyle = 'rgba(190,170,130,.35)'; for (let q = y; q < b; q += 16) x.fillRect(cx - w, q, w * 2, 4); };
  const doors = (round: boolean) => {
    if (night) { x.fillStyle = '#c98a45'; x.fillRect(96, 330, 64, 30); return; }
    for (let i = 5; i >= 0; i--) { arch(128, 56 + i * 12, 300, 512, round); x.fillStyle = i % 2 ? '#cdb585' : '#8f7950'; x.fill(); }
    x.fillStyle = '#4f3524'; x.fillRect(74, 330, 108, 182); x.fillStyle = '#c4ad7c'; x.fillRect(122, 320, 12, 192); x.fillRect(72, 318, 112, 12);
    x.fillStyle = '#efdfb4'; for (let i = 0; i < 6; i++) x.fillRect(84 + i * 15, 262 + Math.abs(i - 2.5) * 9, 8, 46 - Math.abs(i - 2.5) * 6);
    x.fillStyle = '#8c6a48'; for (let i = 0; i < 6; i++) x.fillRect(82 + i * 17 + (i > 2 ? 4 : 0), 344, 3, 160);
  };
  for (const k of Object.values(C)) if (k !== C.shop && k !== C.shopSign) cell(k, stones);
  cell(C.lancet, () => stained(128, 96, 170, 500, 4));
  cell(C.aisle, () => stained(128, 74, 190, 420, 3));
  cell(C.great, () => { stained(128, 118, 210, 506, 8); rose(128, 150, 62); });
  cell(C.portal, () => doors(false));
  cell(C.belfry, () => { hole(74, 34, 90, 470); hole(182, 34, 90, 470); });
  cell(C.rail, () => { if (!night) { x.fillStyle = '#4b4031'; for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(22 + i * 42, 64 + j * 128, 15, 0, 7); x.fill(); } x.fillStyle = '#efdfb8'; for (let j = 0; j < 4; j++) { x.fillRect(0, j * 128, 256, 14); x.fillRect(0, j * 128 + 112, 256, 10); } } });
  cell(C.rose, () => rose(128, 256, 112));
  cell(C.roman, () => { stained(76, 26, 170, 400, 1, true); stained(180, 26, 170, 400, 1, true); });
  cell(C.romanDoor, () => doors(true));
  for (const k of [C.shop, C.shopSign]) cell(k, () => { // vitrines du centre commercial : enseignes de couleur, sans marque
    if (night) { x.fillStyle = '#ffe7b8'; x.fillRect(6, 130, 244, 370); return; }
    x.fillStyle = '#3c444b'; x.fillRect(0, 0, 256, 512);
    if (k === C.shopSign) { x.fillStyle = '#eef1f2'; x.fillRect(58, 34, 140, 60); x.fillStyle = '#3a6d8c'; x.fillRect(78, 56, 100, 16); }
    const g = x.createLinearGradient(0, 120, 0, 512); g.addColorStop(0, '#b6cad6'); g.addColorStop(0.6, '#71889a'); g.addColorStop(1, '#8d979c'); x.fillStyle = g;
    for (const a of [6, 70, 134, 198]) x.fillRect(a, 120, 54, 386);
    for (let i = 0; i < 14; i++) { x.fillStyle = ['#e2b84a', '#c9563c', '#efe9dc', '#4f7f8a'][i % 4]; x.fillRect(12 + (i * 53) % 230, 330 + (i * 37) % 90, 16, 60); }
  });
  cell(C.plainWin, () => { for (const [a, b] of [[40, 90], [40, 300]]) { if (!night) { x.fillStyle = '#fff'; x.fillRect(a, b, 176, 120); } x.fillStyle = night ? '#ffd592' : '#50677a'; x.fillRect(a + 8, b + 8, 76, 104); x.fillRect(a + 92, b + 8, 76, 104); } });
  cell(C.oneWin, () => { if (!night) { x.fillStyle = '#fff'; x.fillRect(34, 120, 188, 230); x.fillStyle = '#8d8a84'; x.fillRect(26, 350, 204, 12); } x.fillStyle = night ? '#ffd592' : '#5b7284'; x.fillRect(42, 130, 82, 210); x.fillRect(132, 130, 82, 210); });
  cell(C.arcade, () => { if (!night) { arch(128, 96, 210, 512, true); x.fillStyle = '#c9b48a'; x.fill(); arch(128, 82, 214, 512, true); const g = x.createLinearGradient(0, 130, 0, 512); g.addColorStop(0, '#2c2722'); g.addColorStop(1, '#5d544a'); x.fillStyle = g; x.fill(); } });
  cell(C.tracery, () => { if (!night) { x.fillStyle = '#5b4d38'; for (const a of [36, 100, 164, 228]) { arch(a, 20, 80, 230); x.fill(); arch(a, 20, 330, 490); x.fill(); } } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** Acier poli : reflet du ciel et de l'horizon, calculé sans miroir (rien à redessiner). */
function steel() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  for (const [a, k] of [[0, '#4a7db8'], [0.3, '#86b2da'], [0.43, '#d5e6f3'], [0.5, '#ffffff'], [0.53, '#7f907c'], [0.62, '#6e7f6a'], [0.8, '#8c8f8f'], [1, '#5c6064']] as [number, string][]) g.addColorStop(a, k);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  const h = x.createLinearGradient(0, 0, 256, 0); h.addColorStop(0, 'rgba(30,50,70,.35)'); h.addColorStop(0.3, 'rgba(255,255,255,.18)'); h.addColorStop(0.6, 'rgba(255,255,255,0)'); h.addColorStop(1, 'rgba(30,50,70,.35)'); x.fillStyle = h; x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function wordTex(text: string, bg: string, fg: string, w = 1024, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!;
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${h * 0.62}px 'Barlow Condensed', sans-serif`; x.fillText(text, w / 2, h * 0.54, w * 0.92);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------- Outils de construction dans le repère d'un monument ----------

export class Site {
  stone = new Buf(); plain = new Buf(); skin = new Buf(); signs: { t: THREE.Texture; b: Buf }[] = [];
  /** (ux, uz) : direction de l'axe u ; v est à sa droite vu de dessus */
  constructor(readonly X: number, readonly Z: number, readonly y: number, readonly ux = 1, readonly uz = 0) {}
  p(u: number, v: number, h: number): V3 { return [this.X + this.ux * u - this.uz * v, this.y + h, this.Z + this.uz * u + this.ux * v]; }
  dir(u: number, v: number, h = 0): V3 { const l = Math.hypot(u, v, h) || 1; return [(this.ux * u - this.uz * v) / l, h / l, (this.uz * u + this.ux * v) / l]; }
  /** Mur de a à b, normale (nu, nv) ; image c de la planche, répétée n fois. */
  wall(a: Pt, b: Pt, y0: number, y1: number, c: number, col: string, n = 1, out?: Pt) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) return;
    let nu = (b[1] - a[1]) / L, nv = -(b[0] - a[0]) / L; if (out && nu * out[0] + nv * out[1] < 0) { nu = -nu; nv = -nv; }
    if (c === SMOOTH) { this.plain.color(col).quad(this.p(...a, y0), this.p(...b, y0), this.p(...b, y1), this.p(...a, y1), this.dir(nu, nv)); return; }
    const tall = c < 100; c %= 100;
    const N = this.dir(nu, nv), u0 = ((c % COLS) * 256 + 2) / 2048, u1 = ((c % COLS) * 256 + 254) / 2048, v1 = 1 - (Math.floor(c / COLS) * 512 + 2) / 1024, v0 = 1 - (Math.floor(c / COLS) * 512 + (tall ? 510 : 320)) / 1024;
    this.stone.color(col);
    for (let i = 0; i < n; i++) { const f = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p = f(i / n), q = f((i + 1) / n); this.stone.quad(this.p(...p, y0), this.p(...q, y0), this.p(...q, y1), this.p(...p, y1), N, [u0, v0, u1, v0, u1, v1, u0, v1]); }
  }
  /** Bloc de pierre (quatre murs et un dessus). */
  block(u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, col: string, c: number = C.blank, n = 1) {
    this.wall([u0, v0], [u1, v0], y0, y1, c, col, n, [0, -1]); this.wall([u0, v1], [u1, v1], y0, y1, c, col, n, [0, 1]); this.wall([u0, v0], [u0, v1], y0, y1, c, col, n, [-1, 0]); this.wall([u1, v0], [u1, v1], y0, y1, c, col, n, [1, 0]);
    this.plain.color(col, 0.9).quad(this.p(u0, v0, y1), this.p(u1, v0, y1), this.p(u1, v1, y1), this.p(u0, v1, y1), [0, 1, 0]);
  }
  /** Tronc de cône ou de pyramide à n pans. */
  cone(u: number, v: number, r0: number, r1: number, y0: number, y1: number, n: number, col: string, rot = 0, c = -1) {
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * 6.2832, b = rot + ((i + 1) / n) * 6.2832, m = (a + b) / 2, s = (r0 - r1) / Math.max(0.01, y1 - y0);
      const P = (t: number, r: number, y: number) => this.p(u + Math.cos(t) * r, v + Math.sin(t) * r, y);
      if (c >= 0) this.wall([u + Math.cos(a) * r0, v + Math.sin(a) * r0], [u + Math.cos(b) * r0, v + Math.sin(b) * r0], y0, y1, c, col, 1, [Math.cos(m), Math.sin(m)]);
      else this.plain.color(col, 0.94 + 0.06 * (i % 2)).quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), this.dir(Math.cos(m), Math.sin(m), s));
    }
  }
  /** Pinacle : fût carré et petite flèche. */
  pin(u: number, v: number, y: number, h: number, w: number, col: string) { this.cone(u, v, w * 0.75, w * 0.65, y, y + h * 0.45, 4, col, 0.785); this.cone(u, v, w, w * 0.9, y + h * 0.42, y + h * 0.48, 4, col, 0.785); this.cone(u, v, w * 0.7, 0.03, y + h * 0.48, y + h, 4, col, 0.785); }
  /** Toit à deux pans ; axe le long de u (ou de v). */
  gable(u0: number, u1: number, v0: number, v1: number, y: number, rise: number, col: string, along: 'u' | 'v' = 'u') {
    const m = along === 'u' ? (v0 + v1) / 2 : (u0 + u1) / 2, w = along === 'u' ? (v1 - v0) / 2 : (u1 - u0) / 2;
    for (const s of [-1, 1]) {
      const e = m + s * w; this.plain.color(col, s > 0 ? 1 : 0.94);
      if (along === 'u') this.plain.quad(this.p(u0, e, y), this.p(u1, e, y), this.p(u1, m, y + rise), this.p(u0, m, y + rise), this.dir(0, s * rise, w));
      else this.plain.quad(this.p(e, v0, y), this.p(e, v1, y), this.p(m, v1, y + rise), this.p(m, v0, y + rise), this.dir(s * rise, 0, w));
    }
  }
  tri(a: V3, b: V3, c: V3, n: V3, col: string) { this.plain.color(col).tri(a, b, c, n); }
  /** Barre inclinée d'épaisseur w (arc-boutant). */
  strut(a: [number, number, number], b: [number, number, number], w: number, t: number, col: string) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), pu = -(b[1] - a[1]) / L, pv = (b[0] - a[0]) / L, P = (q: [number, number, number], s: number, d: number) => this.p(q[0] + pu * s * w, q[1] + pv * s * w, q[2] + d);
    this.plain.color(col);
    for (const s of [-1, 1]) this.plain.quad(P(a, s, 0), P(b, s, 0), P(b, s, t), P(a, s, t), this.dir(pu * s, pv * s));
    this.plain.color(col, 1.05).quad(P(a, -1, t), P(b, -1, t), P(b, 1, t), P(a, 1, t), [0, 1, 0]); this.plain.color(col, 0.7).quad(P(a, -1, 0), P(b, -1, 0), P(b, 1, 0), P(a, 1, 0), [0, -1, 0]);
  }
  bar(u: number, v: number, y: number, hu: number, h: number, hv: number, col: string, k = 1) { const c = this.p(u, v, y); this.plain.color(col, k).box(c[0], c[1], c[2], hu, h, hv, this.ux, this.uz); }
  poly(pts: Pt[], y: number, col: string) { const q: number[] = []; for (const e of pts) { const c = this.p(...e, y); q.push(c[0], c[2]); } this.plain.color(col).poly(q, () => this.y + y); }
  sign(text: string, bg: string, fg: string, a: Pt, b: Pt, y0: number, y1: number, both = true) {
    const B = new Buf(), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const s of both ? [1, -1] : [1]) { const N = this.dir(((b[1] - a[1]) / L) * -s, ((b[0] - a[0]) / L) * s), o = 0.06, S = (q: Pt, y: number): V3 => { const c = this.p(...q, y); return [c[0] + N[0] * o, c[1], c[2] + N[2] * o]; }; const [p, q] = s > 0 ? [a, b] : [b, a]; B.color('#fff').quad(S(p, y0), S(q, y0), S(q, y1), S(p, y1), N, [0, 0, 1, 0, 1, 1, 0, 1]); }
    this.signs.push({ t: wordTex(text, bg, fg, 1024, Math.max(64, Math.round((1024 * (y1 - y0)) / L / 8) * 8)), b: B });
  }
}

const STONE = '#e3c587', STONE2 = '#d2b577', COPPER = '#86b09f';

function cathedral(s: Site) {
  const N = 7.6, A = 16.6, H = 43, R = 57, AH = 14.5, U0 = -65, U1 = 13, n = 8, bay = (U1 - U0) / n;
  // nef : hautes verrières, triforium, bas-côtés, arcs-boutants à deux volées
  for (const k of [-1, 1]) {
    s.wall([U0, k * N], [U1, k * N], 17.5, 21, C.tracery, STONE2, n, [0, k]); s.wall([U0, k * N], [U1, k * N], 21, H, C.lancet, STONE, n, [0, k]); s.wall([U0, k * N], [U1, k * N], H, H + 1.5, C.rail, STONE, n * 2, [0, k]);
    s.wall([U0, k * A], [U1, k * A], -4, 0.5, C.blank, STONE2, n, [0, k]); s.wall([U0, k * A], [U1, k * A], 0.5, AH, C.aisle, STONE, n, [0, k]); s.wall([U0, k * A], [U1, k * A], AH, AH + 1.2, C.rail, STONE, n * 2, [0, k]);
    s.plain.color('#c8b083').quad(s.p(U0, k * A, AH), s.p(U1, k * A, AH), s.p(U1, k * N, AH + 3.4), s.p(U0, k * N, AH + 3.4), s.dir(0, k * 3.4, 9));
    for (let i = 0; i <= n; i++) {
      const u = U0 + i * bay; if (i === n) continue;
      s.block(u - 0.85, u + 0.85, Math.min(k * 15.2, k * 18.4), Math.max(k * 15.2, k * 18.4), -4, 27, STONE2); s.pin(u, k * 16.8, 27, 8.5, 1.5, STONE);
      s.strut([u, k * 15.6, 24], [u, k * N, 34], 0.45, 1.7, STONE2); s.strut([u, k * 15.6, 17], [u, k * N, 24.5], 0.45, 1.4, STONE2); s.pin(u, k * (N + 0.4), H, 5, 0.75, STONE);
    }
  }
  s.gable(U0, 24, -N - 0.5, N + 0.5, H + 0.2, R - H, COPPER);
  // croisillons : chacun se termine par une immense verrière entre deux tourelles
  for (const k of [-1, 1]) {
    const E = k * 24.5, a = 15.8, b = 32.2;
    for (const [u, o] of [[a, -1], [b, 1]]) { s.wall([u, k * N], [u, E], -4, 18, C.aisle, STONE, 2, [o, 0]); s.wall([u, k * N], [u, E], 18, H, C.lancet, STONE, 2, [o, 0]); s.wall([u, k * N], [u, E], H, H + 1.5, C.rail, STONE, 4, [o, 0]); }
    s.wall([a, E], [b, E], -4, 9.5, C.portal, STONE, 1, [0, k]); s.wall([a, E], [b, E], 9.5, 11, C.rail, STONE, 4, [0, k]); s.wall([a + 1.4, E], [b - 1.4, E], 11, 42, C.great, STONE, 1, [0, k]); s.wall([a, E], [b, E], 42, H + 1.5, C.rail, STONE, 4, [0, k]);
    s.wall([a, E], [a + 1.4, E], 11, 42, C.blank, STONE2, 1, [0, k]); s.wall([b - 1.4, E], [b, E], 11, 42, C.blank, STONE2, 1, [0, k]);
    s.tri(s.p(a, E, H + 1), s.p(b, E, H + 1), s.p(24, E, R), s.dir(0, k), STONE); s.wall([22, E + k * 0.1], [26, E + k * 0.1], H + 2, H + 8, C.rose, STONE, 1, [0, k]);
    s.gable(a - 0.4, b + 0.4, Math.min(0, E), Math.max(0, E), H + 0.2, R - H, COPPER, 'v');
    for (const u of [a, b]) { s.cone(u, E, 2, 1.9, -4, 49, 8, STONE2, 0.39, C.blank); s.cone(u, E, 2.2, 2.2, 45, 46, 8, STONE, 0.39); s.cone(u, E, 1.7, 0.05, 49, 59, 8, STONE, 0.39); }
  }
  // chœur, abside et couronne de chapelles
  for (const k of [-1, 1]) { s.wall([32.2, k * N], [46, k * N], 17.5, H, C.lancet, STONE, 2, [0, k]); s.wall([32.2, k * N], [46, k * N], H, H + 1.5, C.rail, STONE, 3, [0, k]); s.wall([32.2, k * A], [44, k * A], -7, AH, C.aisle, STONE, 2, [0, k]); s.plain.color('#c8b083').quad(s.p(32.2, k * A, AH), s.p(44, k * A, AH), s.p(46, k * N, 17.8), s.p(32.2, k * N, 17.8), s.dir(0, k * 3.4, 9)); }
  s.gable(24, 46, -N - 0.5, N + 0.5, H + 0.2, R - H, COPPER);
  const F = 5, P = (r: number, i: number): Pt => { const t = -Math.PI / 2 + (i / F) * Math.PI; return [46 + Math.cos(t) * r, Math.sin(t) * r]; };
  for (let i = 0; i < F; i++) {
    const a = P(N, i), b = P(N, i + 1), m = -Math.PI / 2 + ((i + 0.5) / F) * Math.PI, o: Pt = [Math.cos(m), Math.sin(m)], c = P(18.6, i), d = P(18.6, i + 1);
    s.wall(a, b, 17.5, H, C.lancet, STONE, 1, o); s.wall(a, b, H, H + 1.5, C.rail, STONE, 1, o);
    s.plain.color(COPPER, 0.95 + i * 0.015).quad(s.p(...a, H + 0.2), s.p(...b, H + 0.2), s.p(46, 0, R + 0.2), s.p(46, 0, R + 0.2), s.dir(o[0], o[1], 0.6));
    s.wall(c, d, -7, AH, C.aisle, STONE, 1, o); s.wall(c, d, AH, AH + 1.2, C.rail, STONE, 2, o);
    s.plain.color('#cdb68a', 0.97).quad(s.p(...c, AH), s.p(...d, AH), s.p(...b, 18.5), s.p(...a, 18.5), s.dir(o[0], o[1], 2.4));
  }
  for (let i = 0; i <= F; i++) { const t = -Math.PI / 2 + (i / F) * Math.PI, q = P(19.4, i), a = P(N, i), b = P(18.4, i); s.cone(q[0], q[1], 1.5, 1.4, -7, 24, 4, STONE2, t + 0.785); s.pin(q[0], q[1], 24, 9, 1.5, STONE); s.strut([b[0], b[1], 22], [a[0], a[1], 34], 0.45, 1.6, STONE2); s.pin(a[0], a[1], H, 5, 0.75, STONE); }
  // tour de la Mutte (sud) : 87 m, beffroi, étage octogonal ajouré et flèche
  const tower = (v: number, col: string) => {
    const q = 4.9, u = -30;
    s.block(u - q, u + q, v - q, v + q, -4, 17, col); for (const [a, b, c] of [[17, 34, C.belfry], [34, 51, C.belfry]] as const) { s.block(u - q, u + q, v - q, v + q, a, b, col, c); s.block(u - q - 0.35, u + q + 0.35, v - q - 0.35, v + q + 0.35, b - 0.5, b + 0.2, STONE); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) s.block(u + a * q - 1.1, u + a * q + 1.1, v + b * q - 1.1, v + b * q + 1.1, -4, 47, STONE2);
    for (const [a, b, c, d] of [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, 1, 1]]) s.wall([u + a * (q + 0.2), v + b * (q + 0.2)], [u + c * (q + 0.2), v + d * (q + 0.2)], 51, 52.8, C.rail, STONE, 2, [a + c, b + d]);
    return { u, q };
  };
  const M = tower(13.2, STONE);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { s.pin(M.u + a * M.q, 13.2 + b * M.q, 47, 17, 1.9, STONE); s.strut([M.u + a * M.q, 13.2 + b * M.q, 55], [M.u + a * 2.6, 13.2 + b * 2.6, 62], 0.25, 0.8, STONE2); }
  s.cone(M.u, 13.2, 4.1, 3.9, 51, 66, 8, STONE, 0.39, C.belfry); s.cone(M.u, 13.2, 4.5, 4.5, 65.4, 66.4, 8, STONE, 0.39);
  for (let i = 0; i < 8; i++) { const t = (i / 8) * 6.2832; s.pin(M.u + Math.cos(t + 0.39) * 4, 13.2 + Math.sin(t + 0.39) * 4, 66, 7.5, 0.9, STONE); }
  s.cone(M.u, 13.2, 2.9, 2.3, 66, 73, 8, STONE, 0.39, C.tracery); s.cone(M.u, 13.2, 2.4, 0.08, 73, 87, 8, STONE2, 0.39); s.bar(M.u, 13.2, 86.5, 0.05, 2.6, 0.05, '#4a4a48'); s.bar(M.u + 0.8, 13.2, 88, 0.8, 0.7, 0.03, '#b8322c');
  // tour du Chapitre (nord), plate, couronnée de pinacles
  const K = tower(-13.2, STONE2); s.block(K.u - 4.5, K.u + 4.5, -17.7, -8.7, 51, 60, STONE2, C.belfry);
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.pin(K.u + a * 4.6, -13.2 + b * 4.6, 55, 13, 1.5, STONE);
  s.wall([K.u - 4.6, -17.8], [K.u + 4.6, -17.8], 60, 61.5, C.rail, STONE, 2, [0, -1]); s.wall([K.u - 4.6, -8.6], [K.u + 4.6, -8.6], 60, 61.5, C.rail, STONE, 2, [0, 1]);
  // chapelles octogonales à toit de cuivre contre le flanc sud
  for (const u of [-20.5, -47.5]) { s.cone(u, 20.5, 6.2, 6.2, -4, 13.5, 8, STONE, 0.39, C.aisle); s.cone(u, 20.5, 6.6, 3, 13.5, 18, 8, COPPER, 0.39); s.cone(u, 20.5, 3, 0.1, 18, 20.5, 8, COPPER, 0.39); s.block(u - 4, u + 4, 14, 20, -4, 13, STONE); }
  // façade ouest : portail, grande verrière à rosace, pignon entre deux tourelles
  const W = -66;
  s.wall([W, -N], [W, N], 15, 42, C.great, STONE, 1, [-1, 0]); s.wall([W, -N], [W, N], -4, 15, C.blank, STONE, 2, [-1, 0]); s.wall([W, -N], [W, N], 42, 44.5, C.rail, STONE, 4, [-1, 0]);
  s.tri(s.p(W, -N, 44), s.p(W, N, 44), s.p(W, 0, R + 1), s.dir(-1, 0), STONE); s.wall([W - 0.1, -1.8], [W - 0.1, 1.8], 45.5, 51, C.rose, STONE, 1, [-1, 0]);
  s.block(W - 4, W, -6, 6, -4, 13, STONE); s.wall([W - 4.1, -5.6], [W - 4.1, 5.6], -1.2, 13, C.portal, STONE, 1, [-1, 0]); s.tri(s.p(W - 4.1, -6, 13), s.p(W - 4.1, 6, 13), s.p(W - 4.1, 0, 19), s.dir(-1, 0), STONE); s.gable(W - 4.1, W, -6, 6, 13, 6, STONE2); for (const k of [-1, 1]) s.pin(W - 3.4, k * 6, 13, 7, 1, STONE);
  for (const k of [-1, 1]) { s.wall([W, k * N], [W, k * A], -4, AH, C.aisle, STONE, 1, [-1, 0]); s.wall([W, k * N], [W, k * A], AH, AH + 1.2, C.rail, STONE, 3, [-1, 0]); s.cone(W + 1, k * (N + 1), 2.1, 2, -4, 50, 8, STONE2, 0.39, C.blank); s.cone(W + 1, k * (N + 1), 2.4, 2.4, 49.4, 50.4, 8, STONE, 0.39); s.cone(W + 1, k * (N + 1), 1.8, 0.05, 50, 61, 8, STONE, 0.39); }
}

function temple(s: Site) { // Temple Neuf : grès sombre, néo-roman rhénan
  const G = '#8d877c', G2 = '#7a746a', T = '#4e545c';
  s.block(-24, -6, -8.4, 8.4, -5, 14, G, C.roman, 2); s.gable(-24.3, 4, -8.9, 8.9, 14, 8.5, T);
  s.wall([-24.1, -8.4], [-24.1, 8.4], -1, 9, C.romanDoor, G, 1, [-1, 0]); s.wall([-24.1, -4.5], [-24.1, 4.5], 9, 17.5, C.rose, G, 1, [-1, 0]); s.tri(s.p(-24, -8.4, 14), s.p(-24, 8.4, 14), s.p(-24, 0, 23), s.dir(-1, 0), G);
  for (const k of [-1, 1]) { s.block(-25, -20.6, k * 9.6 - 2.2, k * 9.6 + 2.2, -5, 21, G2, C.roman); s.cone(-22.8, k * 9.6, 3.3, 0.05, 21, 30, 4, T, 0.785); }
  s.block(-5, 13, -13.5, 13.5, -5, 14, G, C.roman, 2); s.gable(-5.3, 13.3, -13.8, 13.8, 14, 8.5, T, 'v');
  for (const k of [-1, 1]) { s.tri(s.p(-5, k * 13.5, 14), s.p(13, k * 13.5, 14), s.p(4, k * 13.5, 22.3), s.dir(0, k), G); s.wall([1, k * 13.6], [7, k * 13.6], 9.5, 16, C.rose, G, 1, [0, k]); }
  s.cone(4, 0, 8.2, 8.2, 13, 24, 8, G2, 0.39, C.blank); s.cone(4, 0, 8.2, 8.2, 24, 34, 8, G, 0.39, C.roman); s.cone(4, 0, 8.8, 8.8, 33.4, 34.3, 8, G2, 0.39);
  for (let i = 0; i < 8; i++) { const m = 0.39 + ((i + 0.5) / 8) * 6.2832, a = 0.39 + (i / 8) * 6.2832, b = a + 0.785; s.tri(s.p(4 + Math.cos(a) * 8.2, Math.sin(a) * 8.2, 34.2), s.p(4 + Math.cos(b) * 8.2, Math.sin(b) * 8.2, 34.2), s.p(4 + Math.cos(m) * 7.6, Math.sin(m) * 7.6, 39), s.dir(Math.cos(m), Math.sin(m)), G); }
  s.cone(4, 0, 7.9, 0.1, 34.2, 55, 8, T, 0.39); s.bar(4, 0, 54.6, 0.07, 2.6, 0.07, '#c9a94a'); s.bar(4, 0, 56, 0.5, 0.12, 0.07, '#c9a94a');
  s.cone(15, 0, 8, 8, -5, 13, 12, G, 0.26, C.roman); s.cone(15, 0, 8.5, 0.1, 13, 20, 12, T, 0.26);
  for (const k of [-1, 1]) { s.cone(15, k * 10, 2.6, 2.6, -5, 25, 10, G2, 0, C.roman); s.cone(15, k * 10, 2.9, 2.9, 24.4, 25.2, 10, G, 0); s.cone(15, k * 10, 2.7, 0.05, 25, 34, 10, T, 0); }
}

/** Contour adouci : normales moyennes à chaque sommet, tournées vers l'extérieur. */
function normals(p: Pt[]): Pt[] {
  let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); const g = a > 0 ? 1 : -1;
  return p.map((q, i) => { const b = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], l1 = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1, l2 = Math.hypot(c[0] - q[0], c[1] - q[1]) || 1; let x = ((q[1] - b[1]) / l1 + (c[1] - q[1]) / l2) * g, y = (-(q[0] - b[0]) / l1 - (c[0] - q[0]) / l2) * g; const l = Math.hypot(x, y) || 1; x /= l; y /= l; return [x, y]; });
}
/** Contour redécoupé en pas réguliers, coins arrondis. */
function smooth(p: Pt[], step: number): Pt[] {
  let q = p; for (let k = 0; k < 2; k++) { const o: Pt[] = []; q.forEach((a, i) => { const b = q[(i + 1) % q.length], t = 0.2; o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [b[0] - (b[0] - a[0]) * t, b[1] - (b[1] - a[1]) * t]); }); q = o; }
  const o: Pt[] = []; q.forEach((a, i) => { const b = q[(i + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / step)); if (l > 0.4) for (let j = 0; j < n; j++) o.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]); });
  return o;
}

function waves(s: Site, g: Ground, rings: Pt[][], hs: number[]) {
  rings.forEach((r, i) => {
    const h = hs[i], big = h > 9, p = smooth(r, big ? 7 : 4), n = normals(p), m = p.length, g = big ? 4.6 : 3.3;
    // vitrines en retrait, puis la peau d'acier poli qui se cintre jusque sur le toit
    const prof: [number, number][] = big ? [[-1.4, g], [0.4, g], [1.5, g + 2], [2, g + (h - g) * 0.4], [1.6, g + (h - g) * 0.7], [0, h - 0.8], [-2.6, h], [-6, h + 0.2]] : [[-0.9, g], [0.3, g], [0.7, g + (h - g) * 0.45], [0, h - 0.2], [-1.6, h], [-2.4, h + 0.1]];
    const at = (k: number, o: number, y: number) => s.p(p[k][0] + n[k][0] * o, p[k][1] + n[k][1] * o, y);
    for (let k = 0; k < m; k++) {
      const j = (k + 1) % m, a: Pt = [p[k][0] - n[k][0] * (big ? 1.4 : 0.9), p[k][1] - n[k][1] * (big ? 1.4 : 0.9)], b: Pt = [p[j][0] - n[j][0] * (big ? 1.4 : 0.9), p[j][1] - n[j][1] * (big ? 1.4 : 0.9)];
      s.wall(a, b, -1.5, g, k % 4 === 1 ? C.shopSign : C.shop, '#ffffff', 1, n[k]);
    }
    const S = s.skin, base = S.pos.length / 3; S.color('#ffffff');
    // sommets partagés : le reflet glisse sans facettes
    for (let e = 0; e < prof.length; e++) for (let k = 0; k < m; k++) {
      const a = prof[Math.max(e ? 1 : 0, e - 1)], b = prof[Math.min(prof.length - 1, e + 1)], du = b[0] - a[0], dy = b[1] - a[1], N = e === 0 ? s.dir(0, 0, -1) : s.dir(n[k][0] * dy, n[k][1] * dy, -du), q = at(k, prof[e][0], prof[e][1]);
      S.pos.push(...q); S.nor.push(...N); S.uv.push(0, 0); S.col.push(1, 1, 1);
    }
    const c = at(0, prof[2][0], 0), d = at(1, prof[2][0], 0), N0 = s.dir(n[0][0], n[0][1]), front = (d[0] - c[0]) * N0[2] - (d[2] - c[2]) * N0[0] > 0;
    for (let e = 0; e + 1 < prof.length; e++) for (let k = 0; k < m; k++) { const j = (k + 1) % m, a = base + e * m + k, b = base + e * m + j, c2 = a + m, d2 = b + m; if (front) S.idx.push(a, c2, b, b, c2, d2); else S.idx.push(a, b, c2, b, d2, c2); }
    const last = prof[prof.length - 1]; s.poly(p.map((q, k): Pt => [q[0] + n[k][0] * last[0], q[1] + n[k][1] * last[0]]), last[1] - 0.05, '#a9b6a0');
  });
  // allées d'arbres des parkings, au centre de la boucle
  const inside = (r: Pt[], x: number, z: number) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  for (const [zone, a] of [[[[-178, 24], [0, -113], [32, -92], [5, -32], [-108, 22]], -0.45], [[[-16, 32], [32, -16], [76, 22], [49, 130], [22, 157], [-49, 130]], -1.36]] as [Pt[], number][])
    for (let i = -22; i <= 22; i++) for (let j = -18; j <= 18; j++) {
      const u = i * 8.5, v = j * 16, x = Math.cos(a) * u - Math.sin(a) * v, z = Math.sin(a) * u + Math.cos(a) * v, c = s.p(x, z, 0);
      if (!inside(zone, x, z) || rings.some((r) => inside(r, x, z)) || g.route(c[0], c[2]) < 7.5) continue;
      const y = g.y(c[0], c[2]) - s.y, h = 0.85 + ((i * 7 + j * 3) & 3) * 0.09, G1 = ['#5f8a3c', '#6f9a45', '#557f38'][(i + j + 60) % 3];
      s.cone(x, z, 0.16, 0.14, y, y + 1.8, 4, '#6d5640'); s.cone(x, z, 1, 2.3 * h, y + 1.6, y + 3.2 * h, 6, G1); s.cone(x, z, 2.3 * h, 1.5 * h, y + 3.2 * h, y + 5 * h, 6, G1); s.cone(x, z, 1.5 * h, 0.1, y + 5 * h, y + 6 * h, 6, G1);
    }
  // totem à l'entrée
  s.bar(-20, 232, -1, 1.5, 12, 0.35, '#e9edf0'); s.sign('WAVES', '#1f7fa8', '#ffffff', [-21.4, 232.36], [-18.6, 232.36], 8.6, 9.5); s.bar(-20, 232, 8.2, 1.55, 1.9, 0.38, '#1f7fa8');
}

/** Aqueduc romain : piles de calcaire et arches ; la route passe entre deux piles. */
function aqueduct(s: Site, g: Ground) {
  const col = '#d9c6a2', top = 18.5, n = 18, U = (i: number) => -49.5 + i * 8.53, half = 1.95, gone = (u: number) => { const p = s.p(u, 0, 0); return g.route(p[0], p[2]); };
  let cross = 0, best = 1e9; for (let u = -45; u < 95; u += 0.25) { const d = gone(u); if (d < best) { best = d; cross = u; } }
  const piers = Array.from({ length: n }, (_, i) => { let a = U(i) - half, b = U(i) + half; if (b < cross && b > cross - 3.7) b = cross - 3.7; if (a > cross && a < cross + 3.7) a = cross + 3.7; if (a < cross && b > cross) { if (cross - a > b - cross) b = cross - 3.7; else a = cross + 3.7; } return b - a > 0.6 ? [a, b] : [a, a + 0.9]; });
  piers.forEach(([a, b]) => { const p = s.p((a + b) / 2, 0, 0), y = g.y(p[0], p[2]) - s.y - 1; s.block(a, b, -1.9, 1.9, y, 9.5, col, C.blank); s.block(a, b, -1.7, 1.7, 9.5, top, col, C.blank); s.block(a - 0.15, b + 0.15, -2, 2, 9.2, 9.7, '#c7b18a'); });
  for (let i = 0; i + 1 < n; i++) {
    const a = piers[i][1], b = piers[i + 1][0], r = (b - a) / 2, m = (a + b) / 2, sp = top - 1.6 - r, K = 10;
    for (let k = 0; k < K; k++) {
      const t0 = Math.PI - (k / K) * Math.PI, t1 = Math.PI - ((k + 1) / K) * Math.PI, u0 = m + Math.cos(t0) * r, u1 = m + Math.cos(t1) * r, y0 = sp + Math.sin(t0) * r, y1 = sp + Math.sin(t1) * r;
      for (const v of [-1.7, 1.7]) { s.plain.color(k % 2 ? '#c9b48c' : '#d3bf98').quad(s.p(u0, v, y0), s.p(u1, v, y1), s.p(u1, v, top), s.p(u0, v, top), s.dir(0, v)); }
      const c = (t0 + t1) / 2; s.plain.color('#a08c68').quad(s.p(u0, -1.7, y0), s.p(u1, -1.7, y1), s.p(u1, 1.7, y1), s.p(u0, 1.7, y0), s.dir(-Math.cos(c), 0, -Math.sin(c)));
    }
  }
  const a = piers[0][0], b = piers[n - 1][1]; s.block(a, b, -1.95, 1.95, top, top + 0.7, '#c7b18a'); s.block(a + 1, b - 1, -1.5, 1.5, top + 0.7, top + 1.5, col);
}

/** Place Duroc : dallage clair, fontaine, et fronton de l'hôtel de ville. */
function duroc(s: Site, g: Ground, ring: Pt[]) {
  const q: number[] = []; ring.forEach((e) => { const c = s.p(...e, 0); q.push(c[0], c[2]); });
  // dallage découpé en bandes pour suivre le sol
  const xs = ring.map((e) => e[0]), zs = ring.map((e) => e[1]), st = 5, ins = (x: number, z: number) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > z !== ring[j][1] > z && x < ((ring[j][0] - ring[i][0]) * (z - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; };
  const F: Pt = [11.4, 87.9], Y = (x: number, z: number) => { const c = s.p(x, z, 0); return g.y(c[0], c[2]) - s.y + 0.15; };
  for (let x = Math.min(...xs); x < Math.max(...xs); x += st) for (let z = Math.min(...zs); z < Math.max(...zs); z += st) { if (!ins(x + st / 2, z + st / 2)) continue; const c = s.p(x + st / 2, z + st / 2, 0); if (g.route(c[0], c[2]) < 7) continue; const d = Math.hypot(x - F[0], z - F[1]); s.plain.color(Math.floor(d / 10) % 2 ? '#cfc8bb' : '#d8d2c6').quad(s.p(x, z, Y(x, z)), s.p(x + st, z, Y(x + st, z)), s.p(x + st, z + st, Y(x + st, z + st)), s.p(x, z + st, Y(x, z + st)), [0, 1, 0]); }
  const y = Y(...F) - 0.1, ST = '#d6c8a8';
  s.cone(F[0], F[1], 5.2, 5.2, y, y + 0.35, 12, '#c4b594'); s.cone(F[0], F[1], 4.3, 4.2, y + 0.3, y + 1.25, 12, ST); s.cone(F[0], F[1], 4.2, 3.7, y + 1.25, y + 1.3, 12, '#efe5ca'); s.cone(F[0], F[1], 3.7, 0.1, y + 1.1, y + 1.12, 12, '#6fa0b4');
  s.block(F[0] - 0.95, F[0] + 0.95, F[1] - 0.95, F[1] + 0.95, y, y + 3.4, ST); s.cone(F[0], F[1], 0.5, 2, y + 3.4, y + 4, 12, ST); s.cone(F[0], F[1], 0.6, 0.45, y + 4, y + 6.4, 8, ST); s.cone(F[0], F[1], 0.4, 1.15, y + 6.4, y + 6.9, 12, ST); s.cone(F[0], F[1], 0.5, 0.1, y + 6.9, y + 8.3, 8, ST);
  for (let i = 0; i < 4; i++) { const t = i * 1.571 + 0.785; s.bar(F[0] + Math.cos(t) * 1.6, F[1] + Math.sin(t) * 1.6, y + 1.2, 0.05, 2, 0.05, '#dfeef5'); }
  for (const [x, z] of [[-30, 66], [2, 60], [32, 52], [48, 44], [38, 78], [24, 112], [-6, 120], [-22, 96]] as Pt[]) { const h = Y(x, z) - 0.1, c = s.p(x, z, 0); if (g.route(c[0], c[2]) < 7.5) continue; s.bar(x, z, h, 0.9, 0.55, 0.9, '#b9ad97'); s.cone(x, z, 1, 0.8, h + 0.5, h + 1.4, 8, '#5f8a3f'); s.bar(x, z, h + 1, 0.06, 3.6, 0.06, '#3a4148'); s.cone(x, z, 0.3, 0.2, h + 4.5, h + 5, 6, '#f3ead0'); }
  // hôtel de ville : avant-corps à fronton, pilastres et horloge, face à la place
  front(s, g, [-7.8, 45.9], [9.1, 36.5], 11, 13.6, '#e9d9b4', true);
}
/** Avant-corps à fronton plaqué sur la façade a-b (la place est du côté des z croissants). */
function front(s: Site, g: Ground, a: Pt, b: Pt, w: number, h: number, col: string, clock: boolean) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], sg = dx > 0 ? 1 : -1, N: Pt = [-dz * sg, dx * sg], c = s.p(...m, 0), y = g.y(c[0], c[2]) - s.y;
  const f = new Site(c[0], c[2], s.y + y, dx, dz), k = sg, o = 0.9; void N;
  f.wall([-w / 2, k * o], [w / 2, k * o], 0, 4.6, C.arcade, col, 3, [0, k]); f.wall([-w / 2, k * o], [w / 2, k * o], 4.6, h, C.plainWin, col, 3, [0, k]);
  for (const e of [-1, 1]) f.wall([(e * w) / 2, 0], [(e * w) / 2, k * o], 0, h, C.blank, col, 1, [e, 0]);
  for (let i = 0; i < 4; i++) f.bar(-w / 2 + 0.35 + (i * (w - 0.7)) / 3, k * (o + 0.18), 4.8, 0.36, h - 5.4, 0.2, '#f4e8c9');
  f.bar(0, k * 0.55, 4.5, w / 2 + 0.2, 0.4, 0.75, '#f0e2bf'); f.bar(0, k * 0.55, h - 0.5, w / 2 + 0.35, 0.7, 0.85, '#f0e2bf');
  const P = (u: number, q: number, v: number) => f.p(u, k * v, h + 0.2 + q); f.tri(P(-w / 2 - 0.3, 0, o + 0.1), P(w / 2 + 0.3, 0, o + 0.1), P(0, w * 0.27, o + 0.1), f.dir(0, k), col);
  for (const e of [-1, 1]) { f.plain.color('#f0e2bf').quad(P(e * (w / 2 + 0.6), 0, o + 0.45), P(0, w * 0.27 + 0.35, o + 0.45), P(0, w * 0.27 + 0.35, -3), P(e * (w / 2 + 0.6), 0, -3), f.dir(e * 0.5, 0, 0.86)); }
  if (clock) { f.wall([-1.1, k * (o + 0.14)], [1.1, k * (o + 0.14)], h + 0.5, h + 2.7, C.blank, '#fffdf4', 1, [0, k]); f.bar(0, k * (o + 0.2), h + 1.6, 0.05, 0.85, 0.02, '#22252a'); f.bar(0.3, k * (o + 0.2), h + 1.57, 0.32, 0.07, 0.02, '#22252a'); f.block(-1.3, 1.3, -1.3, 1.3, h + 2.6, h + 6, '#efe3c6'); f.cone(0, 0, 1.9, 0.1, h + 6, h + 9.5, 8, '#59626a', 0.39); }
  else for (const e of [-w / 2, 0, w / 2]) { const t = f.p(e, k * 0.7, h + (e ? 0.2 : w * 0.27)); f.plain.color('#e6d6ae'); f.cone(e, k * 0.7, 0.45, 0.2, h + (e ? 0.4 : w * 0.27 + 0.2), h + (e ? 2.6 : w * 0.27 + 2.6), 6, '#e6d6ae'); void t; }
  for (const x of ['stone', 'plain'] as const) merge(s[x], f[x]);
}
function merge(a: Buf, b: Buf) { const n = a.pos.length / 3; for (const v of b.pos) a.pos.push(v); for (const v of b.nor) a.nor.push(v); for (const v of b.uv) a.uv.push(v); for (const v of b.col) a.col.push(v); for (const v of b.idx) a.idx.push(v + n); }

/** Maison de retraite : pavillons bas en étoile, murs blancs, toits végétalisés et bandeaux de tuiles autour d'un jardin. */
function ehpad(s: Site, rings: Pt[][]) {
  const W = '#fbfaf6', H = 3.6, T = '#c67c56';
  for (const r of rings) {
    let a = 0; r.forEach((q, i) => { const e = r[(i + 1) % r.length]; a += q[0] * e[1] - e[0] * q[1]; }); const g = a > 0 ? 1 : -1;
    r.forEach((q, i) => { const e = r[(i + 1) % r.length], l = Math.hypot(e[0] - q[0], e[1] - q[1]), o: Pt = [(e[1] - q[1]) * g, -(e[0] - q[0]) * g]; s.wall(q, e, -2.5, 0.15, C.blank, '#cfc9bd', 1, o); s.wall(q, e, 0.15, H + 0.5, l > 2 ? C.oneWin : C.blank, W, Math.max(1, Math.round(l / 3.4)), o); });
    s.poly(r, H, '#8f9a62');
  }
  // bandeaux de tuiles à une pente, relevés sur la photo aérienne : ils montent vers l'extérieur
  const c: Pt = [-52, -22];
  for (const b of BANDS) {
    const m: Pt = [(b[0][0] + b[2][0]) / 2, (b[0][1] + b[2][1]) / 2], e: [Pt, Pt][] = b.map((q, i) => [q, b[(i + 1) % 4]]), len = e.map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1])), i0 = len[0] > len[1] ? 0 : 1;
    const out = (k: number) => { const [p, q] = e[k], x = (p[0] + q[0]) / 2 - m[0], z = (p[1] + q[1]) / 2 - m[1]; return x * (m[0] - c[0]) + z * (m[1] - c[1]); }, hi = out(i0) > out(i0 + 2) ? i0 : i0 + 2;
    const y = (i: number) => (i === hi || i === (hi + 1) % 4 ? H + 2.7 : H + 0.9);
    b.forEach((p, i) => { const j = (i + 1) % 4, q = b[j], n: Pt = [(p[0] + q[0]) / 2 - m[0], (p[1] + q[1]) / 2 - m[1]]; const N0: Pt = [q[1] - p[1], p[0] - q[0]], g = N0[0] * n[0] + N0[1] * n[1] > 0 ? 1 : -1; s.plain.color(W, 0.97).quad(s.p(...p, H - 0.1), s.p(...q, H - 0.1), s.p(...q, y(j)), s.p(...p, y(i)), s.dir(N0[0] * g, N0[1] * g)); });
    const grow = (p: Pt): Pt => { const l = Math.hypot(p[0] - m[0], p[1] - m[1]); return [p[0] + ((p[0] - m[0]) / l) * 0.5, p[1] + ((p[1] - m[1]) / l) * 0.5]; };
    s.plain.color(T).quad(...(b.map((p, i) => s.p(...grow(p), y(i) + 0.08)) as [V3, V3, V3, V3]), [0, 1, 0]);
  }
  // jardin : allées claires et tonnelles
  s.poly([[-36, -1], [-22, -6], [-8, 2], [-14, 9], [-30, 12]], 0.12, '#cfc8b8');
  for (const [x, z] of [[-24, 7], [-28, 2.5], [-7, -2]] as Pt[]) { for (const a of [-1, 1]) for (const b of [-1, 1]) s.bar(x + a * 1.8, z + b * 1.5, 0, 0.09, 2.5, 0.09, '#8b6b48'); for (let k = -3; k <= 3; k++) s.bar(x, z + k * 0.55, 2.5, 2.2, 0.12, 0.05, '#8b6b48'); }
  s.bar(56, -19, 0, 0.08, 2, 0.08, '#5a646c'); s.bar(59.4, -16.6, 0, 0.08, 2, 0.08, '#5a646c'); s.sign('EHPAD', '#ffffff', '#2f6f6a', [56, -19], [59.4, -16.6], 1.1, 2);
}
// photo centrée 49.0419, 6.1541 à 0,15 m par point -> mètres depuis 49.0418, 6.1540
const px = (x: number, y: number): Pt => [(x - 500) * 0.15 + 7.3, (y - 500) * 0.15 - 11.05];
const BANDS: Pt[][] = [
  [[138, 222], [232, 182], [240, 215], [152, 258]], [[237, 200], [277, 183], [318, 275], [282, 293]], [[102, 268], [145, 245], [187, 330], [145, 357]], [[18, 357], [118, 390], [106, 428], [8, 395]],
  [[-32, 392], [22, 405], [-10, 500], [-60, 482]], [[-46, 490], [97, 535], [82, 580], [-58, 532]], [[497, 440], [577, 357], [608, 385], [530, 470]], [[600, 397], [632, 370], [697, 428], [668, 458]], [[600, 545], [688, 448], [718, 478], [632, 582]],
].map((b) => b.map(([x, y]) => px(x, y)));

/** Opéra-théâtre : avant-corps à fronton et statues sur la place de la Comédie. */
const opera = (s: Site, g: Ground) => front(s, g, [5.8, 18.4], [15.2, 11.7], 11, 17.4, '#e6cf96', false);

/** Sacré-Cœur de Montmartre : travertin blanc, grande coupole ovoïde entre quatre petites, campanile au nord. Axe u vers le nord. */
function sacreCoeur(s: Site) {
  const W = '#f1ece0', W2 = '#e2dbcb', D = '#e9e6dc', G = '#7fa392';
  const slab = (u: number, v: number, r: number, y: number, h: number, n = 32) => { s.cone(u, v, r, r, y, y + h, n, W2); s.poly(Array.from({ length: n }, (_, i): Pt => [u + Math.cos((i / n) * 6.2832) * r, v + Math.sin((i / n) * 6.2832) * r]), y + h, W2); };
  /** coupole en ogive : tambour à fenêtres, écailles de pierre, lanternon et croix */
  const dome = (u: number, v: number, r: number, y: number, drum: number, high: number, bays: number) => {
    s.cone(u, v, r, r, y, y + drum, bays, W, Math.PI / bays, C.roman);
    for (let i = 0; i < bays; i++) { const a = (i / bays) * 6.2832; s.cone(u + Math.cos(a) * r * 1.03, v + Math.sin(a) * r * 1.03, r * 0.055, r * 0.055, y, y + drum, 6, W2); }
    slab(u, v, r * 1.1, y - 0.5, 0.6); slab(u, v, r * 1.12, y + drum, r * 0.09);
    const prof: Pt[] = [[1, 0], [1.005, 0.1], [0.985, 0.22], [0.94, 0.34], [0.87, 0.46], [0.775, 0.58], [0.655, 0.7], [0.51, 0.81], [0.35, 0.91], [0.2, 1]], y0 = y + drum + r * 0.09;
    for (let i = 0; i + 1 < prof.length; i++) { const n = 40; s.cone(u, v, r * prof[i][0], r * prof[i + 1][0], y0 + prof[i][1] * high, y0 + prof[i + 1][1] * high, n, i % 2 ? D : '#dedad0'); }
    const t = y0 + high, l = r * 0.2; slab(u, v, l * 1.25, t - 0.1, l * 0.2, 16);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; s.cone(u + Math.cos(a) * l, v + Math.sin(a) * l, l * 0.16, l * 0.16, t, t + l * 1.7, 5, W); }
    s.cone(u, v, l * 0.55, l * 0.55, t, t + l * 1.7, 8, '#6d6860'); slab(u, v, l * 1.25, t + l * 1.7, l * 0.2, 16);
    s.cone(u, v, l * 1.05, l * 0.7, t + l * 1.9, t + l * 2.6, 14, D); s.cone(u, v, l * 0.7, 0.05, t + l * 2.6, t + l * 3.5, 14, D);
    s.bar(u, v, t + l * 3.4, 0.07, l * 0.9, 0.07, '#c9b36a'); s.bar(u, v, t + l * 3.95, 0.06, 0.13, l * 0.28, '#c9b36a');
  };
  // soubassement, corps carré, bras de la croix
  s.block(-33, 34, -21, 21, -14, 0.4, W2, C.blank, 6);
  s.block(-22, 28, -19, 19, 0.4, 16, W, C.roman, 7); s.block(-22.4, 28.4, -19.4, 19.4, 15.6, 16.5, W2);
  s.block(-17, 17, -15.5, 15.5, 16.5, 23, W, C.roman, 6); s.block(-17.4, 17.4, -15.9, 15.9, 22.6, 23.4, W2);
  for (const k of [-1, 1]) {
    s.block(-7.5, 7.5, Math.min(k * 14, k * 24), Math.max(k * 14, k * 24), -10, 21, W, C.roman, 2); s.gable(-8, 8, Math.min(k * 9, k * 24.6), Math.max(k * 9, k * 24.6), 21, 6.5, D, 'v');
    s.tri(s.p(-7.5, k * 24, 21), s.p(7.5, k * 24, 21), s.p(0, k * 24, 27.2), s.dir(0, k), W); s.wall([-3.4, k * 24.06], [3.4, k * 24.06], 11.5, 22, C.rose, W, 1, [0, k]);
    for (const u of [-7.5, 7.5]) { s.cone(u, k * 24, 1.5, 1.4, -10, 23, 8, W2); s.cone(u, k * 24, 1.5, 0.1, 23, 27, 8, D); }
  }
  // façade : porche à trois arches, grande baie, fronton avec le Christ, deux cavaliers de bronze vert
  s.block(-34, -22, -14, 14, 0.4, 13, W); s.block(-34.4, -22, -14.4, 14.4, 12.4, 13.3, W2); s.wall([-34.45, -14], [-34.45, 14], 13.3, 14.4, C.rail, W, 9, [-1, 0]);
  for (const v of [-8.6, 0, 8.6]) { s.wall([-34.08, v - 3.6], [-34.08, v + 3.6], 0.4, 12, C.romanDoor, W, 1, [-1, 0]); for (const e of [-4.3, 4.3]) s.cone(-34.5, v + e, 0.55, 0.5, 0.4, 9.5, 8, W2); }
  s.block(-25, -12, -9.5, 9.5, 13, 25, W, C.roman, 3); s.gable(-25.4, -9, -10, 10, 25, 8.5, D); s.tri(s.p(-25, -9.5, 25), s.p(-25, 9.5, 25), s.p(-25, 0, 33.2), s.dir(-1, 0), W);
  s.wall([-25.08, -4.2], [-25.08, 4.2], 14, 25, C.great, W, 1, [-1, 0]); s.wall([-25.1, -1.9], [-25.1, 1.9], 25.2, 30.6, C.arcade, W2, 1, [-1, 0]);
  s.cone(-25.6, 0, 0.75, 0.55, 25.6, 28.4, 8, '#f8f5ec'); s.cone(-25.6, 0, 0.38, 0.3, 28.4, 29.4, 8, '#f8f5ec'); s.bar(-25.7, 0, 27.6, 0.2, 0.3, 1.5, '#f8f5ec');
  for (const k of [-1, 1]) {
    const v = k * 10.4; s.block(-33.4, -28, v - 1.5, v + 1.5, 13.3, 16, W2);
    s.bar(-30.8, v, 17.6, 1.7, 1.25, 0.5, G); for (const [a, b] of [[-1.35, 0.3], [-1.35, -0.3], [1.35, 0.3], [1.35, -0.3]]) s.bar(-30.8 + a, v + b, 16, 0.16, 1.7, 0.14, G);
    s.strut([-32.2, v, 18.2], [-33.1, v, 20], 0.26, 0.7, G); s.bar(-33.4, v, 20, 0.5, 0.45, 0.22, G); s.cone(-30.7, v, 0.45, 0.34, 18.7, 20.7, 8, G); s.cone(-30.7, v, 0.27, 0.22, 20.7, 21.3, 8, G); s.strut([-31, v, 20.2], [-32.4, v, 21.6], 0.1, 0.14, G);
  }
  // chœur arrondi et sa couronne de chapelles
  s.block(17, 34, -13, 13, 16, 21, W, C.roman, 4);
  for (const [r, y0, y1, c, n] of [[19, -14, 10, C.aisle, 14], [13, 10, 21, C.roman, 12]] as const) { s.cone(32, 0, r, r, y0, y1, n * 2, W, 0, c); slab(32, 0, r + 0.5, y1 - 0.4, 0.8); }
  s.cone(32, 0, 18.6, 12.8, 10.4, 14, 32, D); s.cone(32, 0, 13, 0.2, 21.4, 28.5, 32, D);
  // coupoles
  for (const a of [-1, 1]) for (const b of [-1, 1]) { s.block(a * 13 - 5, a * 13 + 5, b * 12 - 5, b * 12 + 5, 16, 24.5, W, C.blank); dome(a * 13, b * 12, 4.3, 25, 7.5, 10.5, 10); }
  s.block(-11, 11, -11, 11, 23, 30, W, C.roman, 4); s.block(-11.4, 11.4, -11.4, 11.4, 29.6, 30.5, W2); s.cone(0, 0, 11.4, 10, 30.5, 33, 32, D);
  s.cone(0, 0, 10, 10, 33, 38, 20, W, 0, C.arcade); dome(0, 0, 9.3, 38.6, 10, 21.5, 20);
  // campanile
  const cu = 59, cv = -3, q = 4.9;
  s.block(cu - 12, cu, cv - 4, cv + 4, -14, 16, W, C.roman, 2); s.gable(cu - 14, cu, cv - 4.4, cv + 4.4, 16, 4, D);
  s.block(cu - q, cu + q, cv - q, cv + q, -14, 20, W, C.blank); s.block(cu - q, cu + q, cv - q, cv + q, 20, 40, W, C.arcade, 1); s.block(cu - q, cu + q, cv - q, cv + q, 40, 47, W, C.roman, 2);
  s.block(cu - q, cu + q, cv - q, cv + q, 47, 65, W, C.belfry, 1); for (const y of [19.6, 39.6, 46.6, 64.6]) s.block(cu - q - 0.5, cu + q + 0.5, cv - q - 0.5, cv + q + 0.5, y, y + 0.9, W2);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { s.cone(cu + a * q, cv + b * q, 1, 0.95, -14, 66, 8, W2); s.cone(cu + a * q, cv + b * q, 1.2, 0.1, 66, 70, 8, D); }
  dome(cu, cv, 4.4, 66, 4, 11, 12);
}
/** Charpente de bois tressé du Centre Pompidou, vue par-dessous : trois directions de poutres sur une membrane claire. */
function weave() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 222; const x = c.getContext('2d')!;
  x.fillStyle = '#efe9dc'; x.fillRect(0, 0, 256, 222);
  const line = (a: number, b: number, d: number, e: number) => { for (const [w, col] of [[30, '#5a3b26'], [23, '#a9744a'], [7, '#8d5c38']] as const) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); } };
  for (const o of [-256, 0, 256]) { line(o - 32, -55.5, o + 160, 277.5); line(o + 160 - 32 + 32, -55.5, o - 32, 277.5); }
  for (const y of [55.5, 166.5]) line(-10, y, 266, y);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
/** Centre Pompidou-Metz : grande nappe blanche sur charpente de bois, trois galeries qui la traversent, flèche de 77 m. u vers l'est, v vers le sud. */
function pompidou(s: Site) {
  const W = '#f6f6f3', WOOD = '#9a6640', h = (k: number, r: number) => parseInt(HEIGHTS.substr(((k % RAYS) * (STEPS + 1) + r) * 2, 2), 36) / 10;
  const at = (k: number, r: number, d = 0): V3 => { const t = ((k % RAYS) / RAYS) * 6.28319, q = (REACH[k % RAYS] / 10) * (r / STEPS); return s.p(MID[0] + Math.cos(t) * q, -(MID[1] + Math.sin(t) * q), h(k, r) + d); };
  const sheet = (d: number) => Array.from({ length: RAYS + 1 }, (_, k) => Array.from({ length: STEPS + 1 }, (_, r) => at(k, r, d)));
  s.plain.color(W).sheet(sheet(0));
  const under = new Buf(); under.color('#ffffff').sheet(sheet(-0.9), false, (k, r) => { const p = at(k, r); return [(p[0] - s.X) / 5.2, (p[2] - s.Z) / 4.5]; });
  s.signs.push({ t: weave(), b: under });
  for (let k = 0; k < RAYS; k++) { // rive : bois sous une fine lèvre blanche
    const a = at(k, STEPS), b = at(k + 1, STEPS), m = ((k + 0.5) / RAYS) * 6.28319, n = s.dir(Math.cos(m), -Math.sin(m)), dn = (p: V3, d: number): V3 => [p[0], p[1] - d, p[2]];
    s.plain.color('#ffffff').quad(dn(a, 0.22), dn(b, 0.22), b, a, n); s.plain.color(WOOD, 0.9).quad(dn(a, 0.95), dn(b, 0.95), dn(b, 0.22), dn(a, 0.22), n);
  }
  // quatre pieds en faisceau de poutres, là où la nappe plonge
  for (const [x, y] of [[-26, 30], [-49, -4], [-35, -42], [6, -50.5]]) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.2832, P = (r: number, t: number, H: number): [number, number, number] => [x + Math.cos(t) * r, -y + Math.sin(t) * r, H];
    for (const d of [0.55, -0.55]) { s.strut(P(1.5, a, -2), P(1.3, a + d * 0.6, 3), 0.17, 0.3, WOOD); s.strut(P(1.3, a + d * 0.6, 3), P(3.1, a + d, 7.1), 0.17, 0.3, WOOD); }
  }
  // trois galeries superposées, chacune tournée vers un autre point de la ville, terminées par une baie vitrée
  for (const [x, y, dx, dy, half, top, bottom] of [[4.8, -4.5, -0.345, 0.939, 42, 28.3, 21.6], [2, -4, -0.905, 0.426, 44, 20.4, 13.8], [-8, -10, -0.62, -0.785, 43, 13.2, 6.8]]) {
    const w = 7.3, P = (a: number, b: number): Pt => [x + dx * a - dy * b, -(y + dy * a + dx * b)];
    for (const e of [-1, 1]) {
      const n: Pt = [dx * e, -dy * e];
      s.wall(P(-half, e * w), P(half, e * w), bottom, top, SMOOTH, W, 10, [-dy * e, -dx * e]);
      for (const [a, b, y0, y1] of [[-w, w, bottom, bottom + 0.9], [-w, w, top - 0.9, top], [-w, -w + 1.2, bottom, top], [w - 1.2, w, bottom, top]]) s.wall(P(e * half, a), P(e * half, b), y0, y1, SMOOTH, W, 1, n);
      const q = e * (half - 0.35); s.wall(P(q, -w), P(q, w), bottom, top, GLASS, '#d5e6ea', 3, n);
    }
    const c = [P(-half, -w), P(half, -w), P(half, w), P(-half, w)], up = c.map((q) => s.p(...q, top)), dn = c.map((q) => s.p(...q, bottom));
    s.plain.color(W).quad(up[0], up[1], up[2], up[3], [0, 1, 0]); s.plain.color('#d9d8d2').quad(dn[0], dn[1], dn[2], dn[3], [0, -1, 0]);
  }
  // hall vitré sous la nappe, bloc blanc des bureaux à l'est
  const hall: Pt[] = [[-30, -18], [-8, -24], [12, -22], [27, 22], [6, 32], [-26, 28], [-36, 6]];
  hall.forEach((a, i) => { const b = hall[(i + 1) % hall.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); s.wall(a, b, -2, 6.7, GLASS, '#cfdde0', Math.max(1, Math.round(L / 9)), [(a[0] + b[0]) / 2 + 4, (a[1] + b[1]) / 2 - 4]); });
  s.block(10, 27, -16, 26, -2, 20, W, C.plainWin, 5);
  s.cone(-2, 21, 5.4, 5.4, -2, 38, 6, '#e9ebe9', 0.4, GLASS);
  // ouverture ronde, couronne d'acier et flèche
  s.cone(13.7, -12.5, 5.6, 5.6, 30.5, 33.9, 24, '#e4e6e4'); s.cone(13.7, -12.5, 4.6, 0.1, 33.4, 33.5, 24, '#4c565b');
  s.cone(-2, 22.5, 5.2, 5.2, 37, 39.4, 24, '#eceeec');
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832, c = Math.cos(a), d = Math.sin(a); s.strut([-2 + c * 4.6, 22.5 + d * 4.6, 38.6], [-2 + c * 0.5, 22.5 + d * 0.5, 54], 0.12, 0.26, '#d8dcdc'); const b = a + 1.0472; s.strut([-2 + c * 2.7, 22.5 + d * 2.7, 46], [-2 + Math.cos(b) * 2.7, 22.5 + Math.sin(b) * 2.7, 46], 0.07, 0.15, '#d8dcdc'); }
  s.cone(-2, 22.5, 0.55, 0.12, 38, 77, 8, '#e3e6e6');
}
/** Muse : galerie marchande blanche à rez-de-chaussée vitré, portant des immeubles de logements autour de jardins. */
function muse(s: Site) {
  const W = '#f1eee6', to = (x: number, y: number): Pt => { x -= 43; y += 286; return [x * 0.9945 + y * 0.105, x * 0.105 - y * 0.9945]; };
  const base = ([[-42, -100], [-19, -176], [21, -172], [23, -203], [-11, -206], [5, -273], [7, -288], [32, -286], [35, -317], [13, -319], [28, -388], [93, -384], [84, -300], [73, -200], [62, -92]] as Pt[]).map((q) => to(...q));
  base.forEach((a, i) => {
    const b = base[(i + 1) % base.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), out: Pt = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], mid: Pt = [(a[0] + b[0]) / 2 + out[0], (a[1] + b[1]) / 2 + out[1]];
    let inside = false; for (let p = 0, q = base.length - 1; p < base.length; q = p++) if (base[p][1] > mid[1] !== base[q][1] > mid[1] && mid[0] < ((base[q][0] - base[p][0]) * (mid[1] - base[p][1])) / (base[q][1] - base[p][1]) + base[p][0]) inside = !inside;
    const n: Pt = inside ? [-out[0], -out[1]] : out, k = Math.max(1, Math.round(L / 9));
    s.wall(a, b, -3, 5.2, C.shop, '#e8eff0', k, n); s.wall(a, b, 5.2, 10, SMOOTH, '#fbfaf6', k, n);
    const e = (q: Pt, d: number): Pt => [q[0] + n[0] * d, q[1] + n[1] * d]; // auvent blanc au-dessus des vitrines
    s.plain.color('#ffffff').quad(s.p(...e(a, 0), 5.3), s.p(...e(b, 0), 5.3), s.p(...e(b, 1.7), 5), s.p(...e(a, 1.7), 5), [0, 1, 0]); s.plain.quad(s.p(...e(a, 1.7), 5), s.p(...e(b, 1.7), 5), s.p(...e(b, 1.7), 4.6), s.p(...e(a, 1.7), 4.6), s.dir(...n));
  });
  s.poly(base, 10, '#a9b28c');
  for (const [x0, x1, y0, y1, h, c] of [[-37, 20, -98, -113, 26, 0], [44, 63, -96, -165, 21.5, 1], [-15, 27, -154, -172, 24.5, 2], [-7, 32, -207, -218, 25, 0], [45, 73, -199, -212, 21.5, 1], [5, 22, -226, -245, 18, 2], [30, 45, -238, -268, 21, 0], [63, 74, -225, -255, 17, 1],
    [9, 42, -271, -285, 24, 1], [50, 78, -269, -283, 24, 2], [15, 44, -320, -331, 25, 0], [55, 84, -317, -330, 25, 1], [21, 34, -331, -384, 21.5, 2], [72, 86, -330, -378, 22, 0], [47, 62, -362, -386, 33, 1]]) {
    const [u, v] = to((x0 + x1) / 2, (y0 + y1) / 2), hu = (x1 - x0) / 2, hv = (y0 - y1) / 2, col = [W, '#e4dccb', '#d9d6cf'][c], fl = Math.round((h - 10) / 3), fh = (h - 10) / fl;
    for (let f = 0; f < fl; f++) {
      const a = 10 + f * fh, b = a + fh;
      for (const k of [-1, 1]) {
        s.wall([u - hu, v + k * hv], [u + hu, v + k * hv], a, b, C.oneWin, col, Math.max(1, Math.round(hu / 1.9)), [0, k]); s.wall([u + k * hu, v - hv], [u + k * hu, v + hv], a, b, C.oneWin, col, Math.max(1, Math.round(hv / 1.9)), [k, 0]);
        // balcons filants
        const L = hu > hv; for (let t = -1; t <= 1; t += 2) { const cu = L ? u + t * hu * 0.5 : u + k * (hu + 0.6), cv = L ? v + k * (hv + 0.6) : v + t * hv * 0.5, du = L ? hu * 0.34 : 0.62, dv = L ? 0.62 : hv * 0.34; s.bar(cu, cv, a - 0.1, du, 0.18, dv, '#ffffff'); s.bar(L ? cu : cu + k * 0.58, L ? cv + k * 0.58 : cv, a + 0.08, L ? du : 0.04, 0.95, L ? 0.04 : dv, '#dfe6e8'); }
      }
    }
    s.block(u - hu - 0.15, u + hu + 0.15, v - hv - 0.15, v + hv + 0.15, h, h + 0.7, col, SMOOTH);
  }
  // enseigne sur l'avenue et face au Centre Pompidou, décollée du mur
  for (const [a, b, f] of [[base[0], base[1], 0.12], [base[14], base[0], 0.8]] as [Pt, Pt, number][]) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [t[1], -t[0]], at = (d: number): Pt => [a[0] + t[0] * d - n[0] * 0.25, a[1] + t[1] * d - n[1] * 0.25];
    s.sign('MUSE', '#1d1d1f', '#ffffff', at(L * f), at(L * f + 11), 6.3, 9.2);
    s.sign('MUSE', '#1d1d1f', '#ffffff', [at(L * f)[0] + n[0] * 0.5, at(L * f)[1] + n[1] * 0.5], [at(L * f + 11)[0] + n[0] * 0.5, at(L * f + 11)[1] + n[1] * 0.5], 6.3, 9.2);
  }
}
function arry(s: Site) { // église Saint-Arnould : longue toiture de tuiles, grosse tour carrée au nord-est
  const W = '#d8c9a8', T = '#c58a66';
  s.block(-14, 0.4, -7, 7.6, -3, 7.6, W, C.roman, 3); s.block(0.4, 12, 0, 6.8, -3, 7.6, W, C.roman, 2); s.gable(-14.5, 12.4, -7.4, 8, 7.6, 5.6, T);
  s.tri(s.p(-14, -7, 7.6), s.p(-14, 7.6, 7.6), s.p(-14, 0.3, 13.1), s.dir(-1, 0), W); s.tri(s.p(12, -7, 7.6), s.p(12, 7.6, 7.6), s.p(12, 0.3, 13.1), s.dir(1, 0), W); s.wall([-14.1, -2], [-14.1, 2], -0.8, 5.4, C.romanDoor, W, 1, [-1, 0]);
  s.block(0.6, 10, -7.6, 0.6, -3, 9, W); s.block(0.6, 10, -7.6, 0.6, 9, 17.5, W, C.belfry, 1); s.block(0.3, 10.3, -7.9, 0.9, 17.2, 17.7, '#c7b68f'); s.cone(5.3, -3.5, 6.9, 0.1, 17.7, 24, 4, '#9a6c54', 0.785); s.bar(5.3, -3.5, 23.8, 0.05, 1.8, 0.05, '#4a4a48');
}
function cuvry(s: Site) { // église Saint-Martin : enduit clair, tuiles, clocher à flèche métallique détaché devant
  const W = '#f3ecdc', T = '#d98a5c';
  s.block(-11, 8, -5, 5, -2, 7, W, C.roman, 3); s.gable(-11.4, 9, -5.4, 5.4, 7, 4.2, T); s.tri(s.p(-11, -5, 7), s.p(-11, 5, 7), s.p(-11, 0, 11), s.dir(-1, 0), W);
  s.block(5, 12, -8, 7, -2, 5.6, W, C.roman); s.gable(4.7, 12.4, -8.4, 7.4, 5.6, 3, T, 'v');
  s.block(-4, 0.8, 6, 10.8, -2, 9, W); s.block(-4, 0.8, 6, 10.8, 9, 14, W, C.belfry); s.block(-4.2, 1, 5.8, 11, 13.8, 14.2, '#dcd2bc'); s.cone(-1.6, 8.4, 3.5, 0.05, 14.2, 24.5, 4, '#a9b9c4', 0.785); s.bar(-1.6, 8.4, 24.2, 0.05, 2, 0.05, '#c9a94a'); s.bar(-1.6, 8.4, 25.3, 0.4, 0.1, 0.05, '#c9a94a');
  s.wall([-3, 10.9], [-0.2, 10.9], -0.6, 4, C.romanDoor, W, 1, [0, 1]);
}

// ---------- Restaurants de la zone commerciale, avant et après le Waves ----------
/** forme du toit, hauteur, murs, soubassement, toit, bandeau, enseigne (texte, fond, lettres), couleur des terrasses */
interface Diner { shape: 'flat' | 'hip' | 'round' | 'pyramid'; h: number; wall: string; base: string; roof: string; trim: string; sign: [string, string, string]; tent?: string }
const DINERS: Diner[] = [
  { shape: 'hip', h: 4, wall: '#efe6d2', base: '#8a5a44', roof: '#8a5f4d', trim: '#2f5f9e', sign: ['CROCODILE', '#1f6b3a', '#ffffff'] },
  { shape: 'flat', h: 5.6, wall: '#a5543f', base: '#7b3c2e', roof: '#4c5053', trim: '#f2f0ea', sign: ['3 BRASSEURS', '#7a1f1a', '#f3dfa8'], tent: '#ef5a34' },
  { shape: 'round', h: 3.6, wall: '#efe4cc', base: '#7a5a42', roof: '#4d555a', trim: '#3b3230', sign: ['PARRILLADA', '#1f1c1a', '#f0b23c'], tent: '#f7f7f4' },
  { shape: 'flat', h: 4.6, wall: '#f3efe6', base: '#7a4a34', roof: '#4e4f52', trim: '#ffffff', sign: ['BUFFALO GRILL', '#b3221e', '#ffffff'], tent: '#c8322c' },
  { shape: 'flat', h: 6, wall: '#59636b', base: '#3b4248', roof: '#5a5f63', trim: '#cfd4d6', sign: ['FOOD PLACE', '#2c3338', '#ffffff'] },
  { shape: 'flat', h: 5, wall: '#efe9dc', base: '#8c8378', roof: '#b9bdbf', trim: '#d9dcdc', sign: ['POMODORO', '#b8281f', '#ffffff'], tent: '#f7f7f4' },
  { shape: 'flat', h: 6, wall: '#6a6f74', base: '#4a4f54', roof: '#8d9297', trim: '#e6e8e8', sign: ['V and B', '#e0a21c', '#1c1c1c'] },
  { shape: 'pyramid', h: 3.8, wall: '#efe3c8', base: '#8a4a35', roof: '#454c52', trim: '#7a2a22', sign: ['DEL ARTE', '#8e1f22', '#ffffff'] },
  { shape: 'flat', h: 5, wall: '#efeae2', base: '#3a3633', roof: '#55595c', trim: '#c4202a', sign: ['KFC', '#c4202a', '#ffffff'] },
  { shape: 'flat', h: 5, wall: '#b06a4a', base: '#3a2d27', roof: '#bdb3a4', trim: '#2a2f3a', sign: ['AU BUREAU', '#1d2436', '#e9c56a'], tent: '#3f59a8' },
  { shape: 'flat', h: 5, wall: '#f1efe8', base: '#2f6f88', roof: '#2f9ab8', trim: '#e9eef0', sign: ['LÉON', '#1d6f8d', '#ffffff'], tent: '#3aa0c0' },
];
/** Toutes les enseignes sur une seule image : une seule passe de dessin. */
function signs() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const x = c.getContext('2d')!; x.textAlign = 'center'; x.textBaseline = 'middle';
  DINERS.forEach(({ sign: [t, bg, fg] }, i) => { const u = (i % 2) * 512, v = Math.floor(i / 2) * 128; x.fillStyle = bg; x.fillRect(u, v, 512, 128); x.fillStyle = fg; x.font = "700 92px 'Barlow Condensed', sans-serif"; x.fillText(t, u + 256, v + 70, 470); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function restos(s: Site, g: Ground, rings: Pt[][], count: number[]) {
  const S = new Buf(), mid = (r: Pt[]): Pt => { const xs = r.map((q) => q[0]), zs = r.map((q) => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2]; };
  let k = 0;
  DINERS.forEach((D, i) => {
    const r = rings[k], more = rings.slice(k + 1, k + Math.round(count[i])); k += Math.round(count[i]); if (!r) return;
    let a = 0; r.forEach((q, j) => { const e = r[(j + 1) % r.length]; a += q[0] * e[1] - e[0] * q[1]; }); const cw = a > 0 ? 1 : -1, c = mid(r);
    // posé sur le point le plus haut de son contour, avec un soubassement : rien ne flotte dans la pente
    const y0 = Math.max(...r.map((q) => { const p = s.p(...q, 0); return g.y(p[0], p[2]); })) - s.y + 0.05, H = y0 + D.h, sides = r.map((q, j) => { const e = r[(j + 1) % r.length], l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1; return { q, e, l, n: [((e[1] - q[1]) * cw) / l, (-(e[0] - q[0]) * cw) / l] as Pt }; });
    for (const { q, e, l, n } of sides) {
      s.wall(q, e, y0 - 3, y0 + 0.5, C.blank, D.base, 1, n);
      s.wall(q, e, y0 + 0.5, H - 0.9, l > 4 ? (i === 4 || i === 6 ? C.shop : C.oneWin) : C.blank, i === 4 || i === 6 ? '#ffffff' : D.wall, Math.max(1, Math.round(l / (i === 4 || i === 6 ? 6 : 4))), n); s.wall(q, e, H - 0.9, H, C.blank, D.shape === 'flat' ? D.trim : D.wall, 1, n);
    }
    if (D.shape === 'flat') {
      s.poly(r, H - 0.35, D.roof); // acrotère : le toit est un peu plus bas que son bord
      for (const { q, e, n } of sides) { const o = 0.35, w = (p: Pt, d: number): Pt => [p[0] - n[0] * d, p[1] - n[1] * d]; s.plain.color(D.trim).quad(s.p(...q, H), s.p(...e, H), s.p(...w(e, o), H), s.p(...w(q, o), H), [0, 1, 0]); s.plain.color(D.trim, 0.85).quad(s.p(...w(q, o), H - 0.35), s.p(...w(e, o), H - 0.35), s.p(...w(e, o), H), s.p(...w(q, o), H), s.dir(-n[0], -n[1])); }
    } else {
      // toit en pente : il déborde des murs et monte vers un faîte (croupe) ou une pointe
      const out = r.map((q): Pt => { const l = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1; return [q[0] + ((q[0] - c[0]) / l) * 0.9, q[1] + ((q[1] - c[1]) / l) * 0.9]; });
      const L = sides.reduce((m, q) => (q.l > m.l ? q : m)), W = Math.min(...sides.map((q) => q.l)), ax: Pt = [(L.e[0] - L.q[0]) / L.l, (L.e[1] - L.q[1]) / L.l], half = D.shape === 'hip' ? (L.l - W) / 2 : 0, top = H + (D.shape === 'hip' ? 4 : D.shape === 'round' ? 5 : 4.5);
      const ridge = (q: Pt): Pt => { const t = Math.max(-half, Math.min(half, ((q[0] - c[0]) * ax[0] + (q[1] - c[1]) * ax[1]) * 3)); return [c[0] + ax[0] * t, c[1] + ax[1] * t]; };
      out.forEach((q, j) => { const e = out[(j + 1) % out.length], n = sides[j].n, p1 = ridge(q), p2 = ridge(e), N = s.dir(n[0] * 0.6, n[1] * 0.6, 0.9); s.plain.color(D.roof, 0.93 + 0.07 * (j % 2)); s.plain.quad(s.p(...q, H - 0.15), s.p(...e, H - 0.15), s.p(...p2, top), s.p(...p1, top), N); s.plain.color(D.trim).quad(s.p(...q, H - 0.4), s.p(...e, H - 0.4), s.p(...e, H - 0.12), s.p(...q, H - 0.12), s.dir(n[0], n[1])); });
    }
    // enseigne sur les deux plus longs côtés
    const u0 = (i % 2) / 2, v1 = 1 - Math.floor(i / 2) / 8, put = (m: Pt, n: Pt, w: number, y: number, h: number, o = 0.12) => { const t: Pt = [n[1], -n[0]], P = (e: number, q: number) => s.p(m[0] + t[0] * e + n[0] * o, m[1] + t[1] * e + n[1] * o, q); S.color('#fff').quad(P(-w, y), P(w, y), P(w, y + h), P(-w, y + h), s.dir(n[0], n[1]), [u0 + 0.004, v1 - 0.121, u0 + 0.496, v1 - 0.121, u0 + 0.496, v1 - 0.004, u0 + 0.004, v1 - 0.004]); };
    const long = [...sides].sort((p, q) => q.l - p.l), first = long[0], list = D.shape === 'round' ? long.slice(0, 1) : [first, long.find((q) => q.n[0] * first.n[0] + q.n[1] * first.n[1] < -0.8), long.find((q) => Math.abs(q.n[0] * first.n[0] + q.n[1] * first.n[1]) < 0.3)];
    for (const q of list) if (q) put([(q.q[0] + q.e[0]) / 2, (q.q[1] + q.e[1]) / 2], q.n, Math.min(4.4, q.l * 0.4), H - (D.shape === 'flat' ? 1.5 : 0.6), Math.min(2.2, q.l * 0.2), D.shape === 'flat' ? 0.12 : 1.05);
    // totem au bord du parking, du côté de la route
    let best: Pt | undefined, bd = 1e9;
    for (let q = 0; q < 24; q++) { const t = (q / 24) * 6.2832; for (const R0 of [16, 22, 30]) { const p: Pt = [c[0] + Math.cos(t) * R0, c[1] + Math.sin(t) * R0], w = s.p(...p, 0), d = g.route(w[0], w[2]); if (d > 7 && d < bd && !rings.some((o) => { const m = mid(o); return Math.hypot(m[0] - p[0], m[1] - p[1]) < 11 && o !== r; }) && r.every((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) > 4)) { bd = d; best = p; } } }
    if (best && bd < 60) { const w = s.p(...best, 0), y = g.y(w[0], w[2]) - s.y, l = Math.hypot(best[0] - c[0], best[1] - c[1]), n: Pt = [(best[1] - c[1]) / l, -(best[0] - c[0]) / l]; for (const e of [-1, 1]) s.bar(best[0] + n[1] * e * 1.4, best[1] - n[0] * e * 1.4, y - 0.5, 0.1, 6.4, 0.1, '#5a6066'); for (const e of [-1, 1]) put([best[0], best[1]], [n[0] * e, n[1] * e], 2.1, y + 4.6, 1.2); }
    // terrasses : toiles tendues sur quatre poteaux ; pour le grill rouge et blanc, le premier contour est son faîtage
    more.forEach((t, j) => {
      const m = mid(t), ridge = i === 3 && j === 0, w = s.p(...m, 0), y = ridge ? H - 0.35 : g.y(w[0], w[2]) - s.y, lo = ridge ? y : y + 2.6, up = ridge ? H + 2.6 : lo + 1.5;
      if (ridge) { const p = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], e0 = p(t[1], t[2]), e1 = p(t[3], t[0]); s.plain.color('#c8322c'); for (const [a1, b1, x1, x2] of [[t[0], t[1], e0, e1], [t[2], t[3], e1, e0]] as Pt[][]) s.plain.quad(s.p(...a1, lo), s.p(...b1, lo), s.p(...x1, up), s.p(...x2, up), s.dir((a1[0] + b1[0]) / 2 - m[0], (a1[1] + b1[1]) / 2 - m[1], 6)); s.tri(s.p(...t[1], lo), s.p(...t[2], lo), s.p(...e0, up), s.dir(e0[0] - m[0], e0[1] - m[1]), '#f3efe6'); s.tri(s.p(...t[3], lo), s.p(...t[0], lo), s.p(...e1, up), s.dir(e1[0] - m[0], e1[1] - m[1]), '#f3efe6'); return; }
      t.forEach((q, z) => { const e = t[(z + 1) % t.length]; s.tri(s.p(...q, lo), s.p(...e, lo), s.p(...m, up), s.dir((q[0] + e[0]) / 2 - m[0], (q[1] + e[1]) / 2 - m[1], 3), D.tent ?? '#fff'); s.bar(q[0], q[1], y - 0.4, 0.05, 3, 0.05, '#e4e4e0'); });
    });
  });
  s.signs.push({ t: signs(), b: S });
}

/** Monuments mis en lumière la nuit, comme en vrai. */
const LIT = new Set(['stanislas', 'stanislas-est', 'stanislas-ouest', 'archere', 'carriere', 'desilles', 'catherine', 'carnot', 'cathedrale-nancy', 'epvre', 'thermal', 'jeanne', 'therese', 'cathedrale', 'temple', 'opera', 'sacrecoeur', 'pompidou', 'gare', 'allemands', 'serpenoise', 'templiers', 'saintlouis', 'arsenal', 'justice', 'gouverneur', 'aqueduc', 'duroc', ...Object.keys(CHURCHES)]);
/** Projecteurs au sol : la pierre s'éclaire du bas vers le haut (attribut `lit` = hauteur + 1, 0 = pas éclairé). */
function floodlit(m: THREE.Material, uFlood: { value: number }) {
  const before = m.onBeforeCompile, was = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uFlood = uFlood;
    s.vertexShader = `attribute float lit; varying float vLit; varying float vSide;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = lit; vSide = 1.0 - abs(normal.y);');
    s.fragmentShader = `uniform float uFlood; varying float vLit; varying float vSide;\n${s.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uFlood > 0.0 && vLit > 0.0) totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * uFlood * (0.12 + 0.88 * vSide) * (0.3 + 0.7 * exp(-max(0.0, vLit - 1.0) / 20.0));`);
  };
  m.customProgramCacheKey = () => `${was}-lit`;
}

interface Item { id: string; x: number; z: number; rings: Pt[][]; hs: number[]; group?: THREE.Group; none?: boolean }

export class Landmarks {
  readonly group = new THREE.Group();
  private items: Item[] = [];
  private stone: THREE.MeshLambertMaterial;
  private plain = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private skin: THREE.MeshMatcapMaterial;
  private flood = { value: 0 };
  private t = 0;
  constructor(private g: Ground, small: boolean) {
    const n = small ? 1024 : 2048;
    this.stone = new THREE.MeshLambertMaterial({ vertexColors: true, map: plate(n, false), emissiveMap: plate(n / 2, true), emissive: '#ffffff', emissiveIntensity: 0 });
    this.skin = new THREE.MeshMatcapMaterial({ matcap: steel(), side: THREE.DoubleSide });
    enrich(this.stone, 'wall'); enrich(this.plain, 'wall');
    weatherize(this.stone); weatherize(this.plain);
    floodlit(this.stone, this.flood); floodlit(this.plain, this.flood);
  }
  add(D: RealData) {
    const kx = kxAt(this.g.lat), X0 = (D.lon - this.g.lon) * kx, sx = kx / kxAt(D.lat) / 10, Z0 = -(D.lat - this.g.lat) * KZ;
    for (const k of KNOWN) {
      const x = (k.lon - this.g.lon) * kx, z = -(k.lat - this.g.lat) * KZ;
      if (this.g.route(x, z) < 900 && !this.items.some((i) => i.id === k.id)) this.items.push({ id: k.id, x, z, hs: [], rings: [] });
    }
    for (const [id, x, y, hs, ...rs] of D.m ?? []) {
      if (this.items.some((i) => i.id === id)) continue;
      this.items.push({ id, x: X0 + x * sx, z: Z0 - y / 10, hs: hs.map((h) => h / 10), rings: rs.map((r) => { const o: Pt[] = []; let a = 0, b = 0; for (let i = 0; i < r.length; i += 2) { a += r[i]; b += r[i + 1]; o.push([a / 10, -b / 10]); } return o; }) });
    }
  }
  /** Emplacement d'un monument (contrôle). */
  get list() { return this.items.map((i) => ({ id: i.id, x: i.x, z: i.z })); }
  step(x: number, z: number, dt: number, far: number) {
    if ((this.t -= dt) > 0) return;
    this.t = 0.6;
    const see = SEE * Math.max(0.6, far);
    // un seul par passage, le plus proche d'abord : pas d'à-coup
    let next: Item | undefined, near = see;
    for (const i of this.items) {
      const d = Math.hypot(i.x - x, i.z - z);
      if (!i.group && !i.none && d < near) { near = d; next = i; }
      if (i.group && d > see + 300) { i.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); if (m.userData.own) { const q = m.material as THREE.MeshLambertMaterial; q.map?.dispose(); q.dispose(); } }); this.group.remove(i.group); i.group = undefined; }
    }
    if (next) this.build(next);
  }
  private build(i: Item) {
    const g = this.g, at = (x: number, z: number) => g.y(i.x + x, i.z + z), n = (x: number, z: number) => Math.hypot(x, z), G = (i.group = new THREE.Group());
    let s: Site;
    if (i.id === 'cathedrale') cathedral((s = new Site(i.x, i.z, at(-45, 58), 0.644, -0.765)));
    else if (i.id === 'temple') temple((s = new Site(i.x + 0, i.z + 0, at(30, -20), -0.82 / n(0.82, 0.57), 0.57 / n(0.82, 0.57))));
    else if (i.id === 'waves') waves((s = new Site(i.x, i.z, at(20, 60))), g, i.rings, i.hs);
    else if (i.id === 'aqueduc') aqueduct((s = new Site(i.x, i.z, at(5, 0), 0.932, 0.361)), g);
    else if (i.id === 'duroc') duroc((s = new Site(i.x, i.z, at(11, 88))), g, i.rings[0]);
    else if (i.id === 'ehpad') ehpad((s = new Site(i.x, i.z, at(-20, 5))), i.rings);
    else if (i.id === 'opera') opera((s = new Site(i.x, i.z, at(12, 20))), g);
    else if (i.id === 'restos') restos((s = new Site(i.x, i.z, at(0, 0))), g, i.rings, i.hs);
    else if (i.id === 'arry') arry((s = new Site(i.x, i.z, at(-14, 8), 0.99, -0.1)));
    else if (i.id === 'sacrecoeur') sacreCoeur((s = new Site(i.x, i.z, at(0, 30), -0.05, -0.9987)));
    else if (i.id === 'pompidou') pompidou((s = new Site(i.x, i.z, at(-45, 0))));
    else if (i.id === 'gare') gare((s = new Site(i.x, i.z, at(-14, -34), 0.8276, -0.5614)));
    else if (i.id === 'allemands') allemands((s = new Site(i.x, i.z, at(-26, 0))));
    else if (i.id === 'serpenoise') serpenoise((s = new Site(i.x, i.z, at(1, 1), 0.832, 0.5547)));
    else if (i.id === 'nonnains') nonnains((s = new Site(i.x, i.z, at(8, 18), 0.923, 0.3846)));
    else if (i.id === 'templiers') templiers((s = new Site(i.x, i.z, at(-9, 0))));
    else if (i.id === 'joseph') saintJoseph((s = new Site(i.x, i.z, at(-24, 32), 0.6, -0.8)), CHURCHES.joseph);
    else if (i.id === 'jeanne') jeanneDArc((s = new Site(i.x, i.z, at(26, 16), -0.857, -0.515)));
    else if (i.id === 'therese') sainteTherese((s = new Site(i.x, i.z, at(29, -36), 0.6392, -0.769)));
    else if (i.id === 'mairie-montigny') mairie((s = new Site(i.x, i.z, at(20, 24))), [14, 21.6], [26, 18.6], [0.24, 0.97], 5.6);
    else if (i.id === 'mairie-augny') mairie((s = new Site(i.x, i.z, at(-24, 9))), [-23, -1], [-13, 10], [-0.74, 0.67], 5.4);
    else if (CHURCHES[i.id]) { const [a, b] = AXIS[i.id]; church((s = new Site(i.x, i.z, at(a * -26, b * -26), a, b)), CHURCHES[i.id]); if (i.id === 'augny') { s.wall([-17.5, -3.6], [-17.5, -1.2], 0, 4.4, C.portal, '#d8cdb0', 1, [-1, 0]); s.wall([-17.32, -3.2], [-17.32, -1.6], 7, 10.4, C.lancet, '#d8cdb0', 1, [-1, 0]); } }
    else if (i.id === 'stade') stade((s = new Site(i.x, i.z, at(0, 0), 0.829, 0.559)));
    else if (i.id === 'saintlouis') { const y0 = at(-30, 0); saintLouis((s = new Site(i.x, i.z, y0)), (u, v) => at(u, v) - y0); }
    else if (i.id === 'nec') nec((s = new Site(i.x, i.z, at(-34, 6))));
    else if (i.id === 'arsenal') arsenal((s = new Site(i.x, i.z, at(-8, 58), 0.835, 0.55)));
    else if (i.id === 'justice') justice((s = new Site(i.x, i.z, at(8, 32), 0.8, 0.6)));
    else if (i.id === 'gouverneur') gouverneur((s = new Site(i.x, i.z, at(12, 24))));
    else if (i.id === 'gymnase-cuvry') gymnase((s = new Site(i.x, i.z, at(30, -14), 0.504, 0.864)));
    else if (i.id === 'halle-cuvry') halle((s = new Site(i.x, i.z, at(0, 0), 0.504, 0.864)));
    else if (i.id === 'mairie-marly') mairie((s = new Site(i.x, i.z, at(-14, 6))), [-25, -7], [-2, 11], [-0.616, 0.788], 5.4);
    else if (i.id === 'mairie-cuvry') mairieCuvry((s = new Site(i.x, i.z, at(0, -14), 0.92, -0.392)));
    else if (i.id === 'muse') muse((s = new Site(i.x, i.z, at(-40, 0), 0.9945, -0.105)));
    else if (i.id === 'cuvry') cuvry((s = new Site(i.x - 3, i.z - 3, at(4, 10), 0.953, -0.302)));
    else { const q = nancy(i.id, i.x, i.z, g) ?? gand(i.id, i.x, i.z, g); if (!q) { i.none = true; return; } s = q; }
    const add = (b: Buf, m: THREE.Material, own = false) => { const e = b.mesh(m); if (!e) return; e.castShadow = true; e.matrixAutoUpdate = false; if (own) e.userData.own = true; G.add(e);
      if ((LIT.has(i.id) || isLit(i.id)) && !own) { const p = e.geometry.getAttribute('position'); e.geometry.setAttribute('lit', new THREE.BufferAttribute(Float32Array.from({ length: p.count }, (_, k) => Math.max(0, p.getY(k) - s.y) + 1), 1)); }
    };
    add(s.stone, this.stone); add(s.plain, this.plain); add(s.skin, this.skin);
    for (const q of s.signs) add(q.b, new THREE.MeshLambertMaterial({ map: q.t, vertexColors: true, emissive: '#ffffff', emissiveMap: q.t, emissiveIntensity: 0.25 }), true);
    this.group.add(G);
  }
  setNight(time: string) { this.flood.value = time === 'night' ? 0.5 : time === 'evening' ? 0.12 : 0; this.stone.emissiveIntensity = time === 'night' ? 1 : time === 'evening' ? 0.45 : 0; this.skin.color.set(time === 'night' ? '#2c3a4c' : time === 'evening' ? '#d9b8a0' : '#ffffff'); }
  dispose() { this.group.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); for (const m of [this.stone, this.plain]) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } this.skin.matcap?.dispose(); this.skin.dispose(); this.group.removeFromParent(); }
}

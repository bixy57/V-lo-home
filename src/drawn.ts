// Style « jeu dessiné » : couleurs franches, ombres bleutées, gros cumulus, feuillages peints par aplats. À l'essai sur un seul parcours.
import * as THREE from 'three';

/** Parcours dessinés (nom du fichier livré). */
export const DRAWN_ROUTES = new Set(['demo-michael']);
/** Style du monde en cours : lu par les matières au moment où la carte graphique les prépare. */
export const drawn = { on: false };
/** À mettre en tête des programmes, et dans leur clé. */
export const drawnDefine = () => (drawn.on ? '#define DRAWN\n' : '');

// ---------- Lumière en aplats ----------

// un pan de feuillage ou de tissu est à l'ombre, mi-clair ou en plein soleil, avec un passage court entre les trois
const BANDS = `
#ifdef DRAWN
  dotNL = 0.42 * smoothstep( 0.02, 0.16, dotNL ) + 0.58 * smoothstep( 0.34, 0.50, dotNL );
#endif
  vec3 irradiance = dotNL * directLight.color;`;
THREE.ShaderChunk.lights_lambert_pars_fragment = THREE.ShaderChunk.lights_lambert_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', BANDS);
// le cycliste, vu de près, garde un passage plus doux : sinon le bord d'ombre déchire le maillot
THREE.ShaderChunk.lights_physical_pars_fragment = THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', BANDS.replace('0.02, 0.16', '0.0, 0.40').replace('0.34, 0.50', '0.18, 0.66'));

/** De la lumière à la couleur : franche, sans noir pur (les creux tirent vers le bleu nuit). */
export const DRAWN_TONE = `
  vec3 drawnTone( vec3 c ) {
    c = sqrt( 1.0 - exp( -c * 1.3 ) );
    float l = dot( c, vec3( 0.299, 0.587, 0.114 ) );
    c = clamp( mix( vec3( l ), c, 1.3 ), 0.0, 1.0 ); c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.45 );
    c = vec3( 0.030, 0.040, 0.105 ) + c * vec3( 0.975, 0.965, 0.900 );
    return clamp( c, 0.0, 1.0 );
  }`;
// three n'a qu'une courbe libre, déjà prise par look.ts : on remplace celle de Cineon, que l'appli n'emploie pas
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CineonToneMapping( vec3 color ) {', `${DRAWN_TONE}
vec3 CineonToneMapping( vec3 color ) {
  { vec3 c = drawnTone( color * toneMappingExposure ); return c * c; }`);

// ---------- Ciel ----------

export interface Palette { top: string; mid: string; horizon: string; sunColor: string; sunI: number; hemi: string; ground: string; hemiI: number; cloud: string }
/** Couleurs du ciel et de la lumière selon l'heure ; la nuit garde celles du monde normal. */
export const PALETTE: Partial<Record<string, Palette>> = {
  day: { top: '#0a55cf', mid: '#2b8df2', horizon: '#c3e6fb', sunColor: '#ffdf9e', sunI: 3.7, hemi: '#9db4ff', ground: '#8f8fb0', hemiI: 1.12, cloud: '#ffffff' },
  morning: { top: '#2b6fd0', mid: '#7db8ee', horizon: '#ffe3bd', sunColor: '#ffcf94', sunI: 3.2, hemi: '#a9b2f5', ground: '#a893b8', hemiI: 1.15, cloud: '#fff0df' },
  evening: { top: '#3a4fb8', mid: '#d978a8', horizon: '#ffc27a', sunColor: '#ffab66', sunI: 3.1, hemi: '#a99cf0', ground: '#a87f9c', hemiI: 1.1, cloud: '#ffd2b0' },
};

/** Bande de ciel peinte, répétée deux fois autour du monde. Rouge : présence du nuage ; vert : du creux ombré au sommet clair. */
export function paintedClouds(): THREE.Texture {
  const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  let a = 77; const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const dot = (px: number, py: number, s: number, tone: number) => { x.fillStyle = `rgb(255,${tone},0)`; for (const o of [-W, 0, W]) { if (px + o + s < 0 || px + o - s > W) continue; x.beginPath(); x.ellipse(px + o, py, s, s * 0.92, 0, 0, 6.2832); x.fill(); } };
  /** Un cumulus : plusieurs paquets de boules, du fond vers l'avant, chacun avec son ombre, son corps et son sommet. */
  const cumulus = (cx: number, base: number, w: number, h: number) => {
    const packs = 5 + Math.floor(w / 90);
    for (let p = 0; p < packs; p++) {
      const u = p / (packs - 1), row = Math.sin(u * 9 + cx) * 0.5 + 0.5, pu = (r() * 2 - 1) * (0.25 + 0.75 * u), top = (1 - pu * pu) * h * (1 - 0.62 * u);
      const balls = Array.from({ length: 24 }, () => { const q = (r() * 2 - 1) * 0.34, v = r(); return { x: cx + (pu + q) * w * 0.5, y: base - (0.12 + v * 0.88) * top * (1 - Math.abs(q)), s: (0.075 + 0.1 * r()) * h * (1.15 - v * 0.45) * (0.8 + row * 0.3) }; });
      for (const [dx, dy, k, tone] of [[0.12, 0.2, 1.02, 70], [-0.02, -0.04, 0.92, 165], [-0.16, -0.24, 0.8, 255]]) for (const b of balls) if (tone < 255 || b.y < base - top * (0.2 + 0.25 * r())) dot(b.x + b.s * dx, b.y + b.s * dy, b.s * k, tone);
    }
    // base ombrée, presque plate
    for (let i = 0; i < 9; i++) { const u = (i / 8) * 2 - 1, s = h * 0.09 * (1.5 - Math.abs(u)); x.fillStyle = 'rgb(255,60,0)'; for (const o of [-W, 0, W]) { x.beginPath(); x.ellipse(cx + u * w * 0.44 + o, base + h * 0.03, w * 0.1, s, 0, 0, 6.2832); x.fill(); } }
  };
  const Y = (deg: number) => H * (1 - deg / 90);
  for (let i = 0; i < 16; i++) cumulus((i + r() * 0.8) * (W / 16), Y(1.5 + r() * 3), 90 + r() * 120, 26 + r() * 34); // au loin, petits et serrés
  for (let i = 0; i < 6; i++) cumulus((i + 0.2 + r() * 0.6) * (W / 6), Y(8 + r() * 6), 210 + r() * 130, 95 + r() * 80);
  for (let i = 0; i < 3; i++) cumulus((i + 0.3 + r() * 0.5) * (W / 3), Y(27 + r() * 9), 260 + r() * 130, 90 + r() * 60);
  // voiles étirés, tout en haut
  for (let i = 0; i < 26; i++) { const px = r() * W, py = Y(44 + r() * 26), l = 90 + r() * 240; x.strokeStyle = `rgba(150,130,0,${0.1 + r() * 0.16})`; x.lineWidth = 3 + r() * 12; x.lineCap = 'round'; for (const o of [-W, 0, W]) { x.beginPath(); x.moveTo(px + o, py); x.quadraticCurveTo(px + o + l * 0.5, py - 16, px + o + l, py - 40 - r() * 14); x.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}
/** Morceau de programme du ciel : nuages à bords nets, trois tons. */
export const DRAWN_SKY = `
  if (drawnSky > 0.0) {
    c = mix(bottom, mid, smoothstep(0.0, 0.17, h)); c = mix(c, top, smoothstep(0.12, 0.62, h));
    float s2 = max(dot(vDir, sun), 0.0); c += vec3(1.0, 0.85, 0.55) * (pow(s2, 900.0) * 2.0 + pow(s2, 24.0) * 0.25);
    if (h > 0.0) {
      vec2 q = vec2(atan(vDir.z, vDir.x) / 3.14159 + drift * 2.0, asin(clamp(h, 0.0, 1.0)) / 1.5708);
      vec2 t = texture2D(tDrawn, q).rg; float m = t.r > 0.45 ? smoothstep(0.45, 0.62, t.r) : 0.0, k = t.g / max(t.r, 0.01), veil = t.r * (1.0 - m) * 0.55;
      vec3 lit = mix(vec3(0.33, 0.47, 0.83), vec3(0.72, 0.84, 1.0), smoothstep(0.32, 0.58, k)); lit = mix(lit, vec3(1.0, 0.985, 0.95), smoothstep(0.70, 0.92, k));
      c = mix(c, cloudC, veil * 0.6); c = mix(c, lit * cloudC, m * mix(0.72, 1.0, smoothstep(0.02, 0.14, h)));
    }
    if (drawnSky > 1.5) { c = min(c, vec3(0.985)); c = -log(1.0 - c) / 1.3; } // l'image finale repassera par drawnTone
  }`;

// ---------- Feuillages ----------

/** Planche 4 × 2 comme celle des photos (flora.ts) : trois feuillages, écorce, branche de sapin, cime, herbe, buisson. */
export function paintedFoliage(): HTMLCanvasElement {
  const S = 256, c = document.createElement('canvas'); c.width = S * 4; c.height = S * 2;
  const x = c.getContext('2d')!; let a = 11; const r = () => { a = (a * 16807 + 11) % 2147483647; return a / 2147483647; };
  const cell = (i: number, draw: () => void) => { x.save(); x.translate((i % 4) * S, Math.floor(i / 4) * S); x.beginPath(); x.rect(2, 2, S - 4, S - 4); x.clip(); draw(); x.restore(); };
  const leaf = (px: number, py: number, l: number, w: number, rot: number, col: string) => { x.save(); x.translate(px, py); x.rotate(rot); x.fillStyle = col; x.beginPath(); x.moveTo(0, -l); x.quadraticCurveTo(w, 0, 0, l); x.quadraticCurveTo(-w, 0, 0, -l); x.fill(); x.restore(); };
  const T = ['#a8a8a8', '#d4d4d4', '#ffffff']; // la couleur vient de la matière et de chaque arbre
  const bouquet = (n: number, l: number, w: number, R: number) => () => { for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const b = r() * 6.283, d = Math.sqrt(r()) * (R - k * 12) * (0.8 + 0.2 * Math.sin(b * 5)); leaf(128 + Math.cos(b) * d, 128 + Math.sin(b) * d, l * (0.75 + r() * 0.5), w, r() * 6.283, T[k]); } };
  cell(0, bouquet(46, 21, 15, 100)); cell(1, bouquet(58, 18, 13, 102)); cell(2, bouquet(50, 24, 12, 98)); cell(7, bouquet(52, 17, 13, 104));
  cell(3, () => { x.fillStyle = '#8f8f8f'; x.fillRect(0, 0, S, S); for (let i = 0; i < 40; i++) { x.fillStyle = ['#6d6d6d', '#b4b4b4', '#7d7d7d'][i % 3]; x.fillRect(r() * S, r() * S, 5 + r() * 9, 40 + r() * 90); } });
  // branche de sapin : larges palmes qui retombent, plus claires au bout
  cell(4, () => { x.translate(0, S); x.scale(1, -1); for (let k = 0; k < 3; k++) for (let i = 0; i < 44; i++) { const v = r(), half = 14 + v * 100, px = 128 + (r() * 2 - 1) * half, py = 16 + v * 200 + k * 7; leaf(px, py, 24 + r() * 10, 11, -(px - 128) / 190, T[Math.min(2, k + (v > 0.8 ? 1 : 0))]); } });
  cell(5, () => { for (let k = 0; k < 3; k++) for (let i = 0; i < 34; i++) { const v = r(), half = 4 + v * 92, px = 128 + (r() * 2 - 1) * half, py = 12 + v * 226; leaf(px, py, 20 + r() * 8, 9, -(px - 128) / 120, T[k]); } });
  cell(6, () => { for (let i = 0; i < 46; i++) { const px = 16 + r() * 224, h = 80 + r() * 150 * (1 - Math.abs(px - 128) / 210), lean = (px - 128) * 0.3 + (r() - 0.5) * 40, w = 5 + r() * 4; x.fillStyle = T[i % 3]; x.beginPath(); x.moveTo(px - w, S); x.quadraticCurveTo(px + lean * 0.3, S - h * 0.6, px + lean, S - h); x.quadraticCurveTo(px + lean * 0.3 + w, S - h * 0.55, px + w, S); x.fill(); } });
  // sous la transparence, un gris clair : sinon un liseré noir apparaît au loin
  const im = x.getImageData(0, 0, S * 4, S * 2), p = im.data; for (let i = 0; i < p.length; i += 4) if (p[i + 3] < 8) { p[i] = p[i + 1] = p[i + 2] = 205; p[i + 3] = 1; } x.putImageData(im, 0, 0);
  return c;
}
/** Teinte d'un arbre dessiné, d'après deux tirages entre 0 et 1 ; un sur neuf a déjà pris ses couleurs d'automne. */
export function leafTint(c: THREE.Color, u: number, v: number, fir: boolean) {
  if (fir) return c.setHSL(0.40 + u * 0.05, 0.62, 0.23 + v * 0.07);
  if (v > 0.89) return c.setHSL(0.045 + u * 0.075, 0.92, 0.47);
  return c.setHSL(0.235 + u * 0.10, 0.68, 0.32 + v * 0.09);
}

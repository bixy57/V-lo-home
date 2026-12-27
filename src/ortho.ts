// Vraies photos aériennes de l'IGN (BD ORTHO, Licence Ouverte) posées sur le sol et les toits autour du cycliste.
// Des cartes carrées suivent le vélo : une fine toute proche, puis de plus en plus larges pour le lointain. Chaque carte est un
// damier qui se replie sur lui-même : en avançant, seules les nouvelles cases sont chargées et envoyées à la carte graphique.
import * as THREE from 'three';
import { neighbourPhoto } from './voisins';

const TILE = 256, GRID = 8, JOBS = 10;
const url = (z: number, x: number, y: number) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;

const blank = (n: number) => {
  const t = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = n > TILE ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = n > TILE; t.flipY = false; t.anisotropy = n > TILE ? 8 : 1; t.needsUpdate = true;
  return t;
};

const TONE = 16;

/** Vrai blanc : hors de France, l'IGN renvoie une photo toute blanche au lieu d'une erreur, qui couvrirait le sol de neige. */
const sheet = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c.getContext('2d', { willReadFrequently: true })!; };
async function grab(u: string) {
  const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`photo ${r.status}`);
  return createImageBitmap(await r.blob());
}
/** Photo d'une case : France, pays voisin, ou les deux de part et d'autre de la frontière. */
async function picture(z: number, x: number, y: number): Promise<ImageBitmap> {
  const n = 2 ** z, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI, next = await neighbourPhoto(z, x, y, lat, ((x + 0.5) / n) * 360 - 180);
  const list = next ? (next.first ? [next.url, url(z, x, y)] : [url(z, x, y), next.url]) : [url(z, x, y)];
  const c = sheet(TILE); let left = TILE * TILE, err: unknown, got = false;
  for (const u of list) {
    let bmp: ImageBitmap;
    try { bmp = await grab(u); } catch (e) { err = e; continue; }
    const t = sheet(TILE); t.drawImage(bmp, 0, 0, TILE, TILE);
    const d = t.getImageData(0, 0, TILE, TILE), p = d.data; let blank = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i] > 252 && p[i + 1] > 252 && p[i + 2] > 252) blank++;
    if (blank < TILE * TILE * 0.02 && !got) return bmp; // cas courant : une photo entière
    bmp.close();
    if (blank === TILE * TILE) continue;
    for (let i = 0; i < p.length; i += 4) if (p[i] > 250 && p[i + 1] > 250 && p[i + 2] > 250) p[i + 3] = 0;
    t.putImageData(d, 0, 0);
    c.globalCompositeOperation = 'destination-over'; c.drawImage(t.canvas, 0, 0); got = true; left = blank;
    if (left < TILE * TILE * 0.02) break;
  }
  if (!got) throw err ?? new Error('photo vide');
  return createImageBitmap(c.canvas);
}

class Level {
  readonly tex: THREE.DataTexture;
  /** centre (m), puis position du centre dans la carte (0 à 1) */
  readonly at = { value: new THREE.Vector4() };
  /** échelle : fraction de carte par mètre, en x et en z */
  readonly scale = { value: new THREE.Vector2() };
  readonly map: { value: THREE.Texture };
  readonly slots = new Map<number, string>();
  constructor(readonly z: number, readonly grid: number) { this.tex = blank(grid * TILE); this.map = { value: this.tex }; }
}

export class Ortho {
  private levels: Level[];
  private on = { value: 0 };
  private busy = 0;
  private good = 0;
  private bad = 0;
  private dead = false;
  private last = { x: NaN, z: NaN };
  private wait = new Map<string, number>();
  private empty = blank(TILE);
  private kx: number;
  /** teinte moyenne du sol tous les 13 m environ, tirée d'un niveau large : dit où l'herbe ne pousse pas */
  private tones = new Map<string, Uint8ClampedArray>();
  private mini = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  /** nombre de cases reçues (contrôle) */
  get loaded() { return this.good; }
  get pending() { return this.busy; }

  constructor(private renderer: THREE.WebGLRenderer, private lat: number, private lon: number, small: boolean) {
    this.kx = 111320 * Math.cos((lat * Math.PI) / 180);
    this.levels = (small ? [18, 15] : [19, 17, 15]).map((z) => new Level(z, small ? GRID / 2 : GRID));
  }

  /** À appeler à chaque image : recentre les cartes et demande les cases manquantes, les plus larges et les plus proches d'abord. */
  step(x: number, z: number) {
    if (this.dead) return;
    const moved = !(Math.hypot(x - this.last.x, z - this.last.z) < 12);
    if (!moved && this.busy >= JOBS) return;
    if (moved) {
      this.last = { x, z };
      for (const l of this.levels) this.center(l, x, z);
    }
    if (this.busy < JOBS) this.next();
  }

  private tile(l: Level, x: number, z: number) {
    const n = 2 ** l.z, lat = ((this.lat - z / 110540) * Math.PI) / 180;
    return { tx: ((this.lon + x / this.kx + 180) / 360) * n, ty: ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n, n, lat };
  }
  /** Pierre, éboulis ou dalle : clair et presque gris sur la photo. */
  bare(x: number, z: number) {
    const { tx, ty } = this.tile(this.levels[1], x, z), X = Math.floor(tx), Y = Math.floor(ty), t = this.tones.get(`${X},${Y}`);
    if (!t) return false;
    const i = (Math.floor((ty - Y) * TONE) * TONE + Math.floor((tx - X) * TONE)) * 4, hi = Math.max(t[i], t[i + 1], t[i + 2]), lo = Math.min(t[i], t[i + 1], t[i + 2]);
    return hi > 120 && (hi - lo) / hi < 0.14;
  }
  private center(l: Level, x: number, z: number) {
    const { tx, ty, n, lat } = this.tile(l, x, z), g = l.grid;
    l.at.value.set(x, z, (tx / g) % 1, (ty / g) % 1);
    l.scale.value.set(n / 360 / this.kx / g, ((n / 2 / Math.PI) * (Math.PI / 180 / 110540)) / Math.cos(lat) / g);
    const x0 = Math.round(tx) - g / 2, y0 = Math.round(ty) - g / 2;
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      const X = x0 + i, Y = y0 + j, s = (Y % g) * g + (X % g), k = `${X},${Y}`, had = l.slots.get(s);
      if (had === k || had === `?${k}`) continue;
      // l'ancienne photo de cette case montre un autre endroit : effacée en attendant la bonne
      if (had && had[0] !== '?') this.put(l, s, this.empty);
      l.slots.set(s, `?${k}`);
    }
  }
  private put(l: Level, s: number, t: THREE.Texture) {
    this.renderer.copyTextureToTexture(t, l.tex, null, new THREE.Vector2((s % l.grid) * TILE, Math.floor(s / l.grid) * TILE));
  }
  private next() {
    const now = performance.now(), todo: { l: Level; s: number; k: string; r: number }[] = [];
    this.levels.forEach((l, rank) => {
      const { tx, ty } = this.tile(l, this.last.x, this.last.z);
      for (const [s, k] of l.slots) {
        if (k[0] !== '?') continue;
        const id = `${l.z}/${k.slice(1)}`;
        if ((this.wait.get(id) ?? 0) > now) continue;
        const [X, Y] = k.slice(1).split(',').map(Number);
        todo.push({ l, s, k, r: Math.hypot(X + 0.5 - tx, Y + 0.5 - ty) - rank * 2 });
      }
    });
    todo.sort((a, b) => a.r - b.r);
    for (const t of todo.slice(0, JOBS - this.busy)) void this.load(t.l, t.s, t.k);
  }
  private async load(l: Level, s: number, k: string) {
    const id = `${l.z}/${k.slice(1)}`, [X, Y] = k.slice(1).split(',').map(Number);
    this.busy++; this.wait.set(id, performance.now() + 20000);
    try {
      const bmp = await picture(l.z, X, Y);
      if (!this.dead && l.slots.get(s) === k) {
        const t = new THREE.Texture(bmp); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
        this.put(l, s, t); t.dispose();
        l.slots.set(s, k.slice(1));
        this.good++; this.on.value = 1;
        if (l === this.levels[1] && this.mini) {
          this.mini.canvas.width = this.mini.canvas.height = TONE; this.mini.imageSmoothingQuality = 'high'; this.mini.drawImage(bmp, 0, 0, TONE, TONE);
          if (this.tones.size > 200) this.tones.clear();
          this.tones.set(k.slice(1), this.mini.getImageData(0, 0, TONE, TONE).data);
        }
      }
      bmp.close(); this.wait.delete(id);
    } catch {
      // hors zone, réseau coupé : le sol dessiné reste ; après trop d'échecs d'affilée sans une seule photo on n'insiste plus
      if (++this.bad > 24 && !this.good) this.dead = true;
      this.wait.set(id, performance.now() + 60000);
    } finally { this.busy--; }
  }

  /** Pose la photo sur une matière à couleurs de sommets. À appeler avant les effets de pluie et de neige. */
  drape(m: THREE.Material, roof = false) {
    const before = m.onBeforeCompile, was = before.toString(), L = this.levels;
    const hook = (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => {
      before.call(m, s, r);
      Object.assign(s.uniforms, { oOn: this.on }, ...L.map((l, i) => ({ [`oMap${i}`]: l.map, [`oAt${i}`]: l.at, [`oSc${i}`]: l.scale })));
      const maps = `uniform float oOn; ${L.map((_, i) => `uniform sampler2D oMap${i}; uniform vec4 oAt${i}; uniform vec2 oSc${i};`).join(' ')}
        vec4 oPick(sampler2D t, vec4 at, vec2 sc, vec2 p) {
          vec2 q = (p - at.xy) * sc; vec4 c = texture2D(t, q + at.zw);
          return c * (1.0 - smoothstep(0.39, 0.43, max(abs(q.x), abs(q.y))));
        }
        vec4 oGet(vec2 p) { vec4 c = vec4(0.0); ${L.map((_, i) => `c += oPick(oMap${i}, oAt${i}, oSc${i}, p) * (1.0 - c.a);`).join(' ')} return c; }`;
      s.vertexShader = `varying vec3 vOrt; varying float vOrtUp;${roof ? ` attribute vec3 mid; varying vec4 vMid; ${maps}` : ''}\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
        vOrt = (modelMatrix * vec4(transformed, 1.0)).xyz; vOrtUp = normalize(mat3(modelMatrix) * objectNormal).y;${roof ? `
        vMid = vec4(0.0); // teinte du milieu du toit : la photo est parfois décalée d'un mètre ou deux, et le jardin déborde sur les tuiles
        if (mid.z > 0.0 && oOn > 0.0) { vMid = oGet(mid.xy) + oGet(mid.xy + vec2(mid.z)) + oGet(mid.xy - vec2(mid.z)) + oGet(mid.xy + vec2(mid.z, -mid.z)) + oGet(mid.xy + vec2(-mid.z, mid.z)); vMid = vMid.a > 1.0 ? vec4(vMid.rgb / vMid.a, 1.0) : vec4(0.0); }` : ''}`);
      s.fragmentShader = `varying vec3 vOrt; varying float vOrtUp;${roof ? ' varying vec4 vMid;' : ''} ${maps}
        ${s.fragmentShader}`.replace('#include <color_fragment>', `${THREE.ShaderChunk.color_fragment}
        #undef USE_COLOR
        if (oOn > 0.0) {
          vec4 oC = oGet(vOrt.xz);
          if (oC.a > 0.01) {
            vec3 photo = oC.rgb / oC.a;${roof ? `
            if (vMid.a > 0.5) {
              vec3 w = vec3(0.3, 0.59, 0.11); float a = dot(photo, w), b = dot(vMid.rgb, w), q = a / max(b, 0.01);
              float off = max(smoothstep(0.22, 0.5, distance(photo / (a + 0.02), vMid.rgb / (b + 0.02))), smoothstep(1.5, 2.1, q));
              photo = mix(photo, vMid.rgb * clamp(q, 0.8, 1.12), off * smoothstep(0.3, 0.55, q)); // le sombre reste : fenêtres de toit, panneaux solaires
            }` : ''}
            { float g0 = dot(photo, vec3(0.3, 0.59, 0.11)), dark = 1.0 - smoothstep(0.02, 0.16, g0); photo.b = min(photo.b, mix(photo.b, max(photo.r, photo.g), ${roof ? 'max(dark, 0.6)' : 'dark'})); photo = mix(vec3(g0), photo, 1.25 - 0.85 * dark);${roof ? ' photo = mix(photo, diffuseColor.rgb, 0.7 * (1.0 - smoothstep(0.03, 0.2, g0)));' : ''} } // les ombres de la photo sont bleues
            photo = max(photo, 0.0) * ${roof ? '0.9' : '0.74'} + 0.006; // lumière déjà dans la photo
            photo /= 1.0 + 0.5 * photo;
            #ifdef USE_MAP
              // relief du dessin (brins, tuiles) sans changer la clarté moyenne de la photo
              float grain = dot(sampledDiffuseColor.rgb, vec3(0.3, 0.6, 0.1)) / max(0.02, dot(textureLod(map, vMapUv, 7.0).rgb, vec3(0.3, 0.6, 0.1)));
              ${roof
      ? 'photo *= clamp(grain, 0.7, 1.25);'
      : `float far = smoothstep(12.0, 90.0, distance(cameraPosition, vOrt));
              photo *= mix(clamp(grain, 0.5, 1.6), 1.0, far);
              // tout près, l'herbe dessinée reprend la main là où la photo est grise (bord de route)
              float dull = 1.0 - smoothstep(0.05, 0.3, (photo.g - photo.b) / (photo.g + 0.02));
              float pale = dull * smoothstep(0.22, 0.36, dot(photo, vec3(0.3, 0.59, 0.11))); // pierre claire : c'est bien sa couleur, pas d'herbe dessus
              photo = mix(photo, diffuseColor.rgb, mix(0.3, 0.6, dull) * (1.0 - 0.9 * pale) * (1.0 - far));`}
            #endif
            diffuseColor.rgb = mix(diffuseColor.rgb, photo, min(1.0, oC.a)${roof ? ' * smoothstep(0.1, 0.35, abs(vOrtUp))' : ''});
          }
        }
        #include <color_fragment>`);
    };
    hook.toString = () => `ortho3${roof ? 'R' : 'G'}${L.length}|${was}`;
    m.onBeforeCompile = hook; m.customProgramCacheKey = () => hook.toString(); m.needsUpdate = true;
  }

  dispose() { this.dead = true; this.on.value = 0; for (const l of this.levels) l.tex.dispose(); this.empty.dispose(); }
}

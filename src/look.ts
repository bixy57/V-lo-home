// Rendu « jeu vidéo » : matières photo (Poly Haven, CC0), image calculée en haute lumière, ombres de contact, halo, étalonnage.
import * as THREE from 'three';
import { DRAWN_TONE, drawn, drawnDefine } from './drawn';

// ---------- Matières ----------

/** Une matière = clarté (rouge) et pente (vert, bleu), répétée tous les `size` mètres. */
export type Grain = 'wall' | 'road' | 'tile' | 'grass' | 'pave' | 'rock';
const SIZE: Record<Grain, number> = { wall: 3.2, road: 2.6, tile: 3, grass: 2.2, pave: 3.2, rock: 2.4 };
const BUMP: Record<Grain, number> = { wall: 0.2, road: 0.55, tile: 1.1, grass: 0.8, pave: 0.7, rock: 1 };
const LIGHT: Record<Grain, number> = { wall: 0.17, road: 0.7, tile: 0.8, grass: 1, pave: 0.8, rock: 0.9 };
const cache = new Map<string, THREE.Texture>();
const flat = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; };

export function photo(name: string, srgb = false, ready?: (t: THREE.Texture) => void): THREE.Texture {
  const t = new THREE.TextureLoader().load(`./tex/${name}.webp`, (x) => { ready?.(x); }, undefined, () => {});
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** La matière grise neutre sert tant que la photo n'est pas arrivée, ou si elle n'arrive jamais. */
const grains = new Map<Grain, { value: THREE.Texture }>();
function grainOf(k: Grain) {
  let u = grains.get(k);
  if (!u) {
    const v: { value: THREE.Texture } = (u = { value: flat() }); grains.set(k, u);
    const t = photo(k, false, () => { v.value = t; }); cache.set(k, t);
  }
  return u;
}

export const sky = {
  uTop: { value: new THREE.Color('#3f82cc') }, uLow: { value: new THREE.Color('#d9e8f1') },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() },
};

// ---------- Éclairage de nuit ----------

/** Nombre de lampadaires qui éclairent vraiment le décor : les plus proches du cycliste. */
export const LAMPS = 4;
export const night = {
  /** 0 le jour : tout le calcul est alors sauté */
  uNight: { value: 0 },
  /** position de l'ampoule, et force (0 à 1) */
  uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
  uBeam: { value: new THREE.Vector3() }, uBeamD: { value: new THREE.Vector3(0, 0, 1) },
};
const NIGHT_DECL = `uniform float uNight; uniform vec4 uLamp[${LAMPS}]; uniform vec3 uBeam; uniform vec3 uBeamD;
  vec3 nightLight(vec3 P, vec3 N, float wrap) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${LAMPS}; i++) {
      vec3 L = uLamp[i].xyz - P; float d2 = dot(L, L);
      if (d2 > 900.0 || uLamp[i].w <= 0.0) continue;
      float d = sqrt(d2), edge = 1.0 - d2 / 900.0; L /= d;
      // un lampadaire éclaire vers le bas ; les façades n'en reçoivent que le bord
      sum += vec3(1.0, 0.66, 0.34) * uLamp[i].w * 26.0 * max(0.0, (dot(N, L) + wrap) / (1.0 + wrap)) * smoothstep(-0.25, 0.75, L.y) * edge * edge / (d2 + 6.0);
    }
    vec3 B = P - uBeam; float z = dot(B, uBeamD);
    if (z > 0.3 && z < 45.0) { // phare du vélo : un cône doux, coupé en haut pour ne pas éblouir
      vec3 r = B - uBeamD * z; float side = length(r.xz) / z, up = r.y / z;
      float cone = (1.0 - smoothstep(0.10, 0.62, side)) * (1.0 - smoothstep(0.02, 0.16, up));
      sum += vec3(1.0, 0.95, 0.84) * cone * 9.0 / (6.0 + z * z * 0.16) * (1.0 - smoothstep(25.0, 45.0, z)) * (0.35 + 0.65 * max(0.0, dot(N, -normalize(B))));
    }
    return sum * uNight;
  }\n`;

/** Reçoit les lampadaires et le phare. `rim` : liseré de ciel sur les contours, qui détache le cycliste du décor. `cheap` : lumière calculée par sommet (feuillages, dessinés en couches). */
export function lamplit<T extends THREE.Material>(m: T, rim = 0, wrap = 0.3, cheap = false): T {
  const before = m.onBeforeCompile, was = `${m.customProgramCacheKey()}`;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    Object.assign(s.uniforms, night, { uLow: sky.uLow, uSun: sky.uSun, uSunC: sky.uSunC });
    s.vertexShader = `varying vec3 vNp; ${cheap ? `varying vec3 vNl; ${NIGHT_DECL}` : ''}\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 q = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        q = instanceMatrix * q;
      #endif
      vNp = (modelMatrix * q).xyz; ${cheap ? `vNl = uNight > 0.0 ? nightLight(vNp, normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz), ${wrap.toFixed(2)}) : vec3(0.0);` : ''} }`);
    s.fragmentShader = `${drawnDefine()}varying vec3 vNp; ${rim ? 'uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunC;' : ''} ${cheap ? 'varying vec3 vNl;' : NIGHT_DECL}\n${s.fragmentShader}`.replace('#include <opaque_fragment>', cheap ? `outgoingLight += diffuseColor.rgb * vNl;
      #include <opaque_fragment>` : `
      ${rim ? '' : 'if (uNight > 0.0)'} { vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        ${rim ? `float fr = pow(1.0 - clamp(dot(wN, normalize(cameraPosition - vNp)), 0.0, 1.0), 3.0);
        outgoingLight += (uLow * (0.35 + 0.65 * max(0.0, wN.y)) + uSunC * 1.6 * max(0.0, dot(wN, uSun)) * smoothstep(0.02, 0.2, dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(diffuseColor.rgb, vec3(1.0)) + 0.001))) * fr * ${(drawn.on ? rim * 0.35 : rim).toFixed(2)};` : ''}
        if (uNight > 0.0) outgoingLight += diffuseColor.rgb * nightLight(vNp, wN, ${wrap.toFixed(2)}); }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${drawn.on ? 'D' : ''}nuit${rim}/${wrap}${cheap}|${was}`;
  return m;
}

// ---------- Étalonnage sans passe d'image (téléphone) ----------

/**
 * L'image du téléphone est dessinée directement : l'étalonnage se fait donc dans chaque matière, au moment où la lumière
 * devient une couleur. Même courbe qu'au palier 4 (Post), pour le prix de quelques opérations par point.
 */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
  vec3 CustomToneMapping( vec3 color ) {
    vec3 c = sqrt(ACESFilmicToneMapping(color)); // racine et carré : presque la courbe 2,2, bien moins cher
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 1.12); c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
    c += mix(vec3(-0.008, 0.0, 0.016), vec3(0.018, 0.007, -0.012), smoothstep(0.12, 0.75, l));
    c = clamp(c, 0.0, 1.0); return c * c;
  }`);

/**
 * Ajoute à une matière le grain et le relief d'une vraie surface. `glass` : le canal alpha de l'image dit où sont les vitres,
 * qui renvoient alors le ciel et le soleil.
 */
export function enrich(m: THREE.Material, kind: Grain, o: { glass?: boolean; flat?: boolean; rock?: boolean; worn?: [across: string, metres: string]; k?: number } = {}) {
  const before = m.onBeforeCompile, was = before.toString();
  const hook = (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => {
    before.call(m, s, r);
    s.uniforms.uGrain = grainOf(kind); if (o.rock) s.uniforms.uRock = grainOf('rock'); Object.assign(s.uniforms, sky, night);
    s.vertexShader = `varying vec3 vGp; varying vec3 vGn;\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vGp = (modelMatrix * vec4(transformed, 1.0)).xyz; vGn = mat3(modelMatrix) * objectNormal;`);
    s.fragmentShader = `${drawnDefine()}uniform sampler2D uGrain; ${o.rock ? 'uniform sampler2D uRock;' : ''} uniform vec3 uTop; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunC; varying vec3 vGp; varying vec3 vGn; vec3 gT; vec3 gB; vec3 gTex; float gGlass = 0.0; float gFade = 0.0; float gWorn = 0.0;\n${NIGHT_DECL}${s.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 N = normalize(vGn);
          ${o.flat ? 'gT = vec3(1.0, 0.0, 0.0); gB = vec3(0.0, 0.0, -1.0);' : 'gT = abs(N.y) > 0.96 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N)); gB = cross(N, gT);'}
          vec2 g = vec2(dot(vGp, gT), dot(vGp, gB)) / ${SIZE[kind].toFixed(2)};
          gTex = texture2D(uGrain, g).rgb;
          ${o.rock && !drawn.on ? 'float bare = 1.0 - smoothstep(0.08, 0.28, (diffuseColor.g - diffuseColor.b) / (diffuseColor.g + 0.02)); if (bare > 0.0) gTex = mix(gTex, texture2D(uRock, g * 0.9).rgb, bare);' : ''}
          gFade = 1.0 - smoothstep(18.0, 95.0, distance(cameraPosition, vGp));
          ${kind === 'road' && !drawn.on ? '{ float close = 1.0 - smoothstep(4.0, 16.0, distance(cameraPosition, vGp)); if (close > 0.0) gTex = mix(gTex, texture2D(uGrain, g * 3.3 + 0.17).rgb, close * 0.5); }' : ''}
          float wide = texture2D(uGrain, g * 0.173 + 0.31).r;
          ${o.glass ? `gGlass = 1.0 - smoothstep(0.35, 0.65, sampledDiffuseColor.a);
          // la vitre est en retrait du mur : vu de biais, on voit le tableau de la fenêtre
          float near = 1.0 - smoothstep(35.0, 70.0, distance(cameraPosition, vGp));
          if (gGlass > 0.5 && near > 0.0) {
            vec3 V = normalize(vGp - cameraPosition); float dn = max(0.18, -dot(V, N));
            vec2 sh = vec2(-dot(V, gT) / 25.6, dot(V, gB) / 45.0) * (0.17 / dn);
            vec4 deep = textureGrad(map, vMapUv + sh, dFdx(vMapUv), dFdy(vMapUv)), mid = textureGrad(map, vMapUv + sh * 0.5, dFdx(vMapUv), dFdy(vMapUv));
            float jamb = smoothstep(0.35, 0.65, max(deep.a, mid.a));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(deep.rgb, vec3(0.62, 0.58, 0.52), jamb) * vColor.rgb * mix(1.0, 0.55, jamb), near);
            gGlass *= 1.0 - jamb * near;
          }
          diffuseColor.a = 1.0;` : ''}
          float amp = ${((o.k ?? 1) * LIGHT[kind]).toFixed(2)} * (1.0 - gGlass);
          diffuseColor.rgb *= (1.0 + (gTex.r - 0.5) * 1.5 * amp * gFade) * (1.0 + (wide - 0.5) * 0.9 * amp);
          ${o.worn ? `{ // chaussée qui a vécu : plaques refaites, joints de goudron, passage des roues plus lisse et plus clair
            float x = ${o.worn[0]}, v = (${o.worn[1]}) / 23.0;
            vec2 w = vec2(wide, 1.0 - wide) - 0.5;
            float id = floor(v + w.x * 0.02), h = fract(sin(id * 91.7) * 4375.5), hx = fract(sin(id * 37.1) * 951.1);
            float px = x - (hx * 1.1 - 0.55), f = fract(v + w.x * 0.02);
            float in1 = step(0.62, h) * smoothstep(0.0, 0.004, f) * smoothstep(0.55, 0.546, f) * smoothstep(0.42, 0.41, abs(px));
            float seam = step(0.62, h) * smoothstep(0.55, 0.546, f) * smoothstep(0.013, 0.005, abs(abs(px) - 0.42));
            float dry = 1.0 - smoothstep(0.5, 0.62, max(diffuseColor.r, diffuseColor.b)); // la peinture reste blanche
            gWorn = smoothstep(0.24, 0.0, abs(abs(x) - 0.48));
            float edge = smoothstep(0.78, 1.0, abs(x));
            vec3 k = vec3(0.86 + 0.20 * gWorn) * mix(vec3(1.0), vec3(0.74, 0.75, 0.79), in1) * (1.0 - 0.32 * seam) * mix(vec3(1.0), vec3(0.80, 0.76, 0.70), edge * (0.6 + w.y)) * (1.0 + w.x * 1.1);
            diffuseColor.rgb *= mix(vec3(1.0), k, dry);
          }` : ''}
          #ifdef DRAWN
          { // peint : moins de grain, des couleurs franches
            float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            ${kind === 'grass' ? `float green = smoothstep(0.0, 0.10, diffuseColor.g - max(diffuseColor.b, diffuseColor.r * 0.92));
            float big = texture2D(uGrain, vGp.xz * 0.0061 + 0.2).r, mid = texture2D(uGrain, vGp.xz * 0.031).r;
            vec3 g1 = mix(vec3(0.10, 0.27, 0.025), vec3(0.25, 0.43, 0.035), smoothstep(0.42, 0.56, mid)); g1 = mix(g1, vec3(0.50, 0.47, 0.06), smoothstep(0.54, 0.64, big) * 0.7);
            diffuseColor.rgb = mix(mix(vec3(lum), diffuseColor.rgb, 1.5), g1 * (0.86 + 0.28 * gTex.r), max(green, 0.55));`
            : kind === 'road' ? `float dry2 = 1.0 - smoothstep(0.5, 0.62, max(diffuseColor.r, diffuseColor.b));
            vec2 cp = vGp.xz + (gTex.gb - 0.5) * 0.22; // fissures : longues lignes souples, rares
            float n1 = sin(cp.x * 0.83 + 1.9 * sin(cp.y * 0.37)) + sin(cp.y * 0.71 + 1.6 * sin(cp.x * 0.49 + 2.0)), n2 = sin(cp.x * 0.21 + 1.0) + sin(cp.y * 0.17 + 0.6 * sin(cp.x * 0.3));
            float crack = (1.0 - smoothstep(0.004, 0.016 + 0.002 * distance(cameraPosition, vGp), abs(n1))) * smoothstep(0.5, 0.8, n2) * (1.0 - smoothstep(14.0, 32.0, distance(cameraPosition, vGp)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.190, 0.188, 0.180) * (0.55 + 1.9 * lum) * (0.88 + 0.5 * (gTex.r - 0.5)) * (1.0 - 0.6 * crack), dry2 * 0.92);`
            : `diffuseColor.rgb = max(vec3(0.0), mix(vec3(lum), diffuseColor.rgb, ${kind === 'wall' ? '1.6' : '1.4'})) * ${kind === 'wall' ? 'mix(vec3(1.06, 1.0, 0.92), vec3(1.0), gGlass)' : 'vec3(1.0)'};
            ${o.glass ? 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.75, 1.05, 1.35), gGlass);' : ''}`}
          }
          #endif
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 gn = (gTex.gb * 2.0 - 1.0) * ${BUMP[kind].toFixed(2)} * gFade * (1.0 - gGlass);
          vec3 up = (viewMatrix * vec4(gT * gn.x + gB * gn.y, 0.0)).xyz;
          normal = normalize(normal + up);
        }`)
      .replace('#include <opaque_fragment>', `${o.glass ? `
        if (gGlass > 0.01) {
          // vitre : reflet du ciel plus fort en rasant, silhouettes floues des maisons d'en face, éclat du soleil
          vec3 V = normalize(vGp - cameraPosition), N = normalize(vGn);
          float wob = sin(vGp.y * 2.1 + dot(vGp.xz, vec2(0.7, 0.9))) * 0.012;
          vec3 Rf = reflect(V, normalize(N + vec3(wob, wob * 0.6, -wob)));
          float fr = 0.12 + 0.75 * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 3.0);
          float line = 0.12 + 0.05 * sin(Rf.x * 9.0 + vGp.x * 0.11) + 0.05 * sin(Rf.z * 13.0 + vGp.z * 0.13);
          vec3 env = mix(uLow, uTop, smoothstep(0.05, 0.75, Rf.y)); env = mix(env * vec3(0.30, 0.31, 0.30), env, smoothstep(line - 0.02, line + 0.05, Rf.y));
          outgoingLight = mix(outgoingLight * 0.75, env, fr * gGlass) + uSunC * pow(max(dot(Rf, uSun), 0.0), 700.0) * 14.0 * gGlass;
        }` : ''}
        ${kind === 'road' || kind === 'pave' ? `{ // à contre-jour et en rasant, le bitume brille
          vec3 V = normalize(cameraPosition - vGp), H = normalize(V + uSun); vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float gz = 1.0 - max(dot(V, normalize(vGn)), 0.0); gz *= gz; gz *= gz;
          outgoingLight += uLow * gz * 0.10 + uSunC * pow(max(dot(wN, H), 0.0), 38.0) * (0.10 + 0.16 * gWorn) * (0.25 + gz) * smoothstep(0.02, 0.2, dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(diffuseColor.rgb, vec3(1.0)) + 0.001)); // rien dans l'ombre
        }` : ''}
        if (uNight > 0.0) outgoingLight += diffuseColor.rgb * (1.0 - 0.7 * gGlass) * nightLight(vGp, normalize((vec4(normal, 0.0) * viewMatrix).xyz), 0.1);
        #include <opaque_fragment>`);
  };
  // chaque effet suivant se sert de ce texte pour distinguer les programmes
  hook.toString = () => `gr${kind}${o.glass ? 1 : 0}${o.flat ? 1 : 0}${o.rock ? 1 : 0}${o.worn ? 1 : 0}${o.k ?? 1}|${was}`;
  m.onBeforeCompile = hook; m.customProgramCacheKey = () => (drawn.on ? 'D' : '') + hook.toString();
  return m;
}

// ---------- Image finale ----------

const quad = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g; })();
const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 vUv;\n${frag}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

export class Post {
  private scene?: THREE.WebGLRenderTarget;
  private ao!: THREE.WebGLRenderTarget; private ao2!: THREE.WebGLRenderTarget;
  private glow: THREE.WebGLRenderTarget[] = [];
  private w = 0; private h = 0;
  /** la carte graphique refuse ce format d'image : l'appli revient au rendu direct */
  broken = false; private checked = false;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mesh = new THREE.Mesh(quad);
  private stage = new THREE.Scene();
  private u = {
    tDepth: { value: null as THREE.Texture | null }, uInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() }, uFar: { value: new THREE.Vector2() },
  };
  private mAo = pass(`uniform sampler2D tDepth; uniform mat4 uInv; uniform mat4 uProj; uniform vec2 uPx;
    vec3 at(vec2 uv){ float d = texture2D(tDepth, uv).r; vec4 p = uInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
    float noise(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    void main(){
      vec3 P = at(vUv); float z = -P.z;
      if (z > 160.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
      vec3 r = at(vUv + vec2(uPx.x, 0.0)) - P, l = P - at(vUv - vec2(uPx.x, 0.0)), t = at(vUv + vec2(0.0, uPx.y)) - P, b = P - at(vUv - vec2(0.0, uPx.y));
      vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
      float R = 0.35 + 0.045 * z, a0 = noise(gl_FragCoord.xy) * 6.2832, occ = 0.0;
      vec2 sc = 0.5 * vec2(uProj[0][0], uProj[1][1]) * R / z; sc = min(sc, vec2(0.12));
      for (int i = 0; i < 14; i++) {
        float f = (float(i) + 0.5) / 14.0, a = a0 + float(i) * 2.39996; vec2 uv = vUv + vec2(cos(a), sin(a)) * sc * sqrt(f);
        vec3 D = at(uv) - P; float dd = dot(D, D);
        occ += max(0.0, dot(N, D) - 0.012 * z * 0.3 - 0.01) / (dd + 0.02 * R) * smoothstep(1.0, 0.0, dd / (R * R * 4.0)) * R;
      }
      float ao = clamp(1.0 - occ * 0.16, 0.0, 1.0); ao = mix(ao, 1.0, smoothstep(80.0, 160.0, z));
      gl_FragColor = vec4(ao, z, 0.0, 1.0);
    }`, this.u);
  private mBlur = pass(`uniform sampler2D tAo; uniform vec2 uDir;
    void main(){ vec2 c = texture2D(tAo, vUv).rg; float s = c.r, w = 1.0;
      for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 q = texture2D(tAo, vUv + uDir * float(i)).rg; float k = exp(-abs(q.g - c.g) / (0.03 * c.g + 0.05)) * (1.0 - abs(float(i)) * 0.2); s += q.r * k; w += k; }
      gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }`, { tAo: { value: null }, uDir: { value: new THREE.Vector2() } });
  private mDown = pass(`uniform sampler2D tMap; uniform vec2 uStep; uniform float uCut;
    vec3 g(vec2 o){ vec3 c = min(texture2D(tMap, vUv + o * uStep).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); return uCut > 0.0 ? c * max(0.0, l - uCut) / max(l, 0.001) : c; }
    void main(){ gl_FragColor = vec4((g(vec2(-1.0)) + g(vec2(1.0)) + g(vec2(1.0, -1.0)) + g(vec2(-1.0, 1.0)) + 2.0 * (g(vec2(0.0, 1.4)) + g(vec2(1.4, 0.0)) + g(vec2(0.0, -1.4)) + g(vec2(-1.4, 0.0)))) / 12.0, 1.0); }`, { tMap: { value: null }, uStep: { value: new THREE.Vector2() }, uCut: { value: 0 } });
  private mOut = pass(`${DRAWN_TONE} uniform float uDrawn; uniform sampler2D tMap; uniform sampler2D tAo; uniform sampler2D g0; uniform sampler2D g1; uniform sampler2D g2; uniform float uExp; uniform vec2 uPx; uniform float uAsp;
    vec3 fit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c){ const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      return clamp(B * fit(A * c * uExp / 0.6), 0.0, 1.0); }
    void main(){
      vec3 c = texture2D(tMap, vUv).rgb; float ao = texture2D(tAo, vUv).r;
      c *= mix(vec3(ao), vec3(1.0), 0.18 + 0.25 * smoothstep(0.6, 2.0, dot(c, vec3(0.333))));
      c += texture2D(g0, vUv).rgb * 0.10 + texture2D(g1, vUv).rgb * 0.12 + texture2D(g2, vUv).rgb * 0.14;
      if (uDrawn > 0.5) { c = drawnTone(c * uExp); vec2 w = (vUv - 0.5) * vec2(min(uAsp, 1.6) / 1.6, 1.0); gl_FragColor = vec4(c * (1.0 - dot(w, w) * 0.14), 1.0); return; }
      c = aces(c);
      c = mix(vec3(0.0), vec3(1.0), c); c = pow(c, vec3(1.0 / 2.2));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.07); c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
      c += mix(vec3(-0.004, 0.0, 0.010), vec3(0.012, 0.005, -0.008), smoothstep(0.15, 0.8, l));
      vec2 v = (vUv - 0.5) * vec2(min(uAsp, 1.6) / 1.6, 1.0); c *= 1.0 - dot(v, v) * 0.32;
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 220.0;
      gl_FragColor = vec4(c, 1.0);
    }`, { tMap: { value: null }, tAo: { value: null }, g0: { value: null }, g1: { value: null }, g2: { value: null }, uExp: { value: 1 }, uDrawn: { value: 0 }, uPx: this.u.uPx, uAsp: { value: 1 } });

  constructor(private r: THREE.WebGLRenderer) { this.mesh.frustumCulled = false; this.stage.add(this.mesh); }
  static ok(r: THREE.WebGLRenderer) { return r.capabilities.isWebGL2 && !!r.extensions.has('EXT_color_buffer_float'); }

  private size(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.dispose(); this.w = w; this.h = h;
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth, depthBuffer: true });
    const rt = (k: number) => new THREE.WebGLRenderTarget(Math.max(1, w >> k), Math.max(1, h >> k), { type: THREE.HalfFloatType, depthBuffer: false });
    this.ao = rt(1); this.ao2 = rt(1); this.glow = [2, 4, 6].map(rt);
    this.u.tDepth.value = depth; this.u.uPx.value.set(1 / w, 1 / h);
  }
  private draw(m: THREE.Material, to: THREE.WebGLRenderTarget | null) { this.mesh.material = m; this.r.setRenderTarget(to); this.r.render(this.stage, this.cam); }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const r = this.r, s = r.getDrawingBufferSize(new THREE.Vector2()); this.size(s.x, s.y);
    const exp = r.toneMappingExposure, shadow = r.shadowMap.autoUpdate;
    r.setRenderTarget(this.scene!); r.render(scene, camera);
    if (!this.checked) { this.checked = true; r.setRenderTarget(this.scene!); const gl = r.getContext(), st = gl.checkFramebufferStatus(gl.FRAMEBUFFER); this.broken = st !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost(); }
    const calls = r.info.render.calls;
    this.u.uInv.value.copy(camera.projectionMatrixInverse); this.u.uProj.value.copy(camera.projectionMatrix);
    r.shadowMap.autoUpdate = false;
    this.draw(this.mAo, this.ao);
    const b = this.mBlur.uniforms;
    for (let k = 0; k < 2; k++) {
      b.tAo.value = this.ao.texture; b.uDir.value.set((2 + k) / this.w, 0); this.draw(this.mBlur, this.ao2);
      b.tAo.value = this.ao2.texture; b.uDir.value.set(0, (2 + k) / this.h); this.draw(this.mBlur, this.ao);
    }
    const d = this.mDown.uniforms; let from = this.scene!;
    this.glow.forEach((g, i) => { d.tMap.value = from.texture; d.uStep.value.set(1.5 / from.width, 1.5 / from.height); d.uCut.value = i ? 0 : 1.1 / exp; this.draw(this.mDown, g); from = g; });
    const o = this.mOut.uniforms;
    o.tMap.value = this.scene!.texture; o.tAo.value = this.ao.texture; o.g0.value = this.glow[0].texture; o.g1.value = this.glow[1].texture; o.g2.value = this.glow[2].texture; o.uExp.value = exp; o.uDrawn.value = drawn.on ? 1 : 0; o.uAsp.value = s.x / s.y;
    this.draw(this.mOut, null);
    r.shadowMap.autoUpdate = shadow;
    return calls;
  }
  dispose() { this.scene?.depthTexture?.dispose(); this.scene?.dispose(); if (this.w) { this.ao.dispose(); this.ao2.dispose(); } this.glow.forEach((g) => g.dispose()); this.glow = []; this.scene = undefined; this.w = this.h = 0; }
}

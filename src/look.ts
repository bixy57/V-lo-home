// Rendu « jeu vidéo » : matières photo (Poly Haven, CC0), image calculée en haute lumière, ombres de contact, halo, étalonnage.
import * as THREE from 'three';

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

/**
 * Ajoute à une matière le grain et le relief d'une vraie surface. `glass` : le canal alpha de l'image dit où sont les vitres,
 * qui renvoient alors le ciel et le soleil.
 */
export function enrich(m: THREE.Material, kind: Grain, o: { glass?: boolean; flat?: boolean; rock?: boolean; k?: number } = {}) {
  const before = m.onBeforeCompile, was = before.toString();
  const hook = (s: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => {
    before.call(m, s, r);
    s.uniforms.uGrain = grainOf(kind); if (o.rock) s.uniforms.uRock = grainOf('rock'); Object.assign(s.uniforms, sky);
    s.vertexShader = `varying vec3 vGp; varying vec3 vGn;\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vGp = (modelMatrix * vec4(transformed, 1.0)).xyz; vGn = mat3(modelMatrix) * objectNormal;`);
    s.fragmentShader = `uniform sampler2D uGrain; ${o.rock ? 'uniform sampler2D uRock;' : ''} uniform vec3 uTop; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunC; varying vec3 vGp; varying vec3 vGn; vec3 gT; vec3 gB; vec3 gTex; float gGlass = 0.0; float gFade = 0.0;\n${s.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 N = normalize(vGn);
          ${o.flat ? 'gT = vec3(1.0, 0.0, 0.0); gB = vec3(0.0, 0.0, -1.0);' : 'gT = abs(N.y) > 0.96 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N)); gB = cross(N, gT);'}
          vec2 g = vec2(dot(vGp, gT), dot(vGp, gB)) / ${SIZE[kind].toFixed(2)};
          gTex = texture2D(uGrain, g).rgb;
          ${o.rock ? 'float bare = 1.0 - smoothstep(0.08, 0.28, (diffuseColor.g - diffuseColor.b) / (diffuseColor.g + 0.02)); if (bare > 0.0) gTex = mix(gTex, texture2D(uRock, g * 0.9).rgb, bare);' : ''}
          gFade = 1.0 - smoothstep(18.0, 95.0, distance(cameraPosition, vGp));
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
        #include <opaque_fragment>`);
  };
  // chaque effet suivant se sert de ce texte pour distinguer les programmes
  hook.toString = () => `gr${kind}${o.glass ? 1 : 0}${o.flat ? 1 : 0}${o.rock ? 1 : 0}${o.k ?? 1}|${was}`;
  m.onBeforeCompile = hook; m.customProgramCacheKey = () => hook.toString();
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
  private mOut = pass(`uniform sampler2D tMap; uniform sampler2D tAo; uniform sampler2D g0; uniform sampler2D g1; uniform sampler2D g2; uniform float uExp; uniform vec2 uPx; uniform float uAsp;
    vec3 fit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c){ const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      return clamp(B * fit(A * c * uExp / 0.6), 0.0, 1.0); }
    void main(){
      vec3 c = texture2D(tMap, vUv).rgb; float ao = texture2D(tAo, vUv).r;
      c *= mix(vec3(ao), vec3(1.0), 0.18 + 0.25 * smoothstep(0.6, 2.0, dot(c, vec3(0.333))));
      c += texture2D(g0, vUv).rgb * 0.10 + texture2D(g1, vUv).rgb * 0.12 + texture2D(g2, vUv).rgb * 0.14;
      c = aces(c);
      c = mix(vec3(0.0), vec3(1.0), c); c = pow(c, vec3(1.0 / 2.2));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.07); c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
      c += mix(vec3(-0.004, 0.0, 0.010), vec3(0.012, 0.005, -0.008), smoothstep(0.15, 0.8, l));
      vec2 v = (vUv - 0.5) * vec2(min(uAsp, 1.6) / 1.6, 1.0); c *= 1.0 - dot(v, v) * 0.32;
      c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 220.0;
      gl_FragColor = vec4(c, 1.0);
    }`, { tMap: { value: null }, tAo: { value: null }, g0: { value: null }, g1: { value: null }, g2: { value: null }, uExp: { value: 1 }, uPx: this.u.uPx, uAsp: { value: 1 } });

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
    o.tMap.value = this.scene!.texture; o.tAo.value = this.ao.texture; o.g0.value = this.glow[0].texture; o.g1.value = this.glow[1].texture; o.g2.value = this.glow[2].texture; o.uExp.value = exp; o.uAsp.value = s.x / s.y;
    this.draw(this.mOut, null);
    r.shadowMap.autoUpdate = shadow;
    return calls;
  }
  dispose() { this.scene?.depthTexture?.dispose(); this.scene?.dispose(); if (this.w) { this.ao.dispose(); this.ao2.dispose(); } this.glow.forEach((g) => g.dispose()); this.glow = []; this.scene = undefined; this.w = this.h = 0; }
}

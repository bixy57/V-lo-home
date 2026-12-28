// Ciel, lumière, sol mouillé et neige : tout ce que la météo change dans le monde 3D, sans toucher à sa géométrie.
import * as THREE from 'three';
import type { LiveSky } from './weather';

export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night';
export type Weather = 'clear' | 'cloudy' | 'rain' | 'fog' | 'snow';

interface Light { top: string; mid: string; bottom: string; cloud: string; sun: [number, number, number]; sunColor: string; sunI: number; hemiColor: string; hemi: number; fog: number; exposure: number; ridge: number }
const LIGHTS: Record<TimeOfDay | 'dusk', Light> = {
  morning: { top: '#6f9fd0', mid: '#c9d6dc', bottom: '#f6e2cb', cloud: '#ffe6d2', sun: [40, 14, 30], sunColor: '#ffdcb4', sunI: 2.4, hemiColor: '#ffeedd', hemi: 1.6, fog: 1.3, exposure: 1.1, ridge: 0.72 },
  day: { top: '#2f70ba', mid: '#7fb4e2', bottom: '#dde9ee', cloud: '#ffffff', sun: [-40, 32, 24], sunColor: '#ffe9c6', sunI: 2.9, hemiColor: '#d6e8ff', hemi: 1.2, fog: 1.25, exposure: 1.15, ridge: 1 },
  evening: { top: '#4f74ab', mid: '#c4b1b8', bottom: '#f3cfa8', cloud: '#ffdcc0', sun: [-45, 11, -35], sunColor: '#ffc08a', sunI: 2.4, hemiColor: '#ffe9d8', hemi: 1.4, fog: 1.1, exposure: 1.12, ridge: 0.72 },
  // soleil juste sous l'horizon : plus de lumière directe, une bande chaude au ras du sol
  dusk: { top: '#22386a', mid: '#69749a', bottom: '#d69a7c', cloud: '#8f8296', sun: [-45, 11, -35], sunColor: '#ffb184', sunI: 0, hemiColor: '#b4c0e6', hemi: 0.95, fog: 1.2, exposure: 1.05, ridge: 0.4 },
  night: { top: '#04081a', mid: '#0d1830', bottom: '#1b2640', cloud: '#56607a', sun: [20, 40, -30], sunColor: '#b8c8ff', sunI: 0.55, hemiColor: '#8fa8d8', hemi: 0.42, fog: 1.4, exposure: 0.95, ridge: 0.16 },
};

/** Voile du temps qu'il fait : gris du ciel, part de soleil, lumière diffuse, brume, nuages. */
interface Veil { grey: number; sun: number; hemi: number; fog: number; pale: number; clouds: number; rain: number; snow: number; wet: number; cover?: [number, number, number, number] }
const VEILS: Record<Weather, Veil> = {
  clear: { grey: 0, sun: 1, hemi: 1, fog: 1, pale: 0, clouds: 0.75, rain: 0, snow: 0, wet: 0 },
  cloudy: { grey: 0.45, sun: 0.55, hemi: 1.3, fog: 1.4, pale: 0, clouds: 1, rain: 0, snow: 0, wet: 0 },
  rain: { grey: 0.7, sun: 0.3, hemi: 0.95, fog: 2.4, pale: 0, clouds: 1, rain: 3, snow: 0, wet: 1 },
  fog: { grey: 0.55, sun: 0.4, hemi: 1.1, fog: 5.5, pale: 0.6, clouds: 1, rain: 0, snow: 0, wet: 0.2 },
  snow: { grey: 0.6, sun: 0.35, hemi: 1.15, fog: 3, pale: 0.4, clouds: 1, rain: 0, snow: 2.5, wet: 0.4, cover: [0, 1, 1, 1] },
};

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const BASE_FOG = 0.00105;

function veilOf(air: NonNullable<LiveSky['air']>): Veil {
  const over = smooth(0.35, 1, air.cloud), fall = clamp((air.rain + air.snow) / 3);
  // le temps sombre fond la vue ; à la visibilité annoncée, presque tout a disparu
  const fog = Math.max(1 + over * 0.4 + fall * 1.2, 2.1 / air.visM / BASE_FOG), murk = smooth(3, 12, fog);
  return {
    grey: clamp(over * 0.72 + fall * 0.12 + murk * 0.2), sun: 1 - over * 0.6 - fall * 0.15 - murk * 0.15, hemi: 1 + over * 0.3 - fall * 0.25,
    fog, pale: Math.max(murk * 0.6, clamp(air.snow / 3) * 0.4), clouds: smooth(0.02, 0.5, air.cloud) * (1 - 0.95 * Math.max(murk, smooth(0.75, 0.97, air.cloud))), // ciel bouché : plus de nuages séparés
    rain: air.rain, snow: air.snow,
    wet: clamp(air.rain / 0.8 + (air.snow > 0 ? 0.35 : 0) + murk * 0.2), cover: air.cover,
  };
}

/** Lumière pour une hauteur de soleil : fondu continu de la nuit au plein jour. */
function lightAt([alt, az]: [number, number]) {
  const low = az < 180 ? LIGHTS.morning : LIGHTS.evening;
  const keys: [number, Light][] = [[-11, LIGHTS.night], [-7, { ...LIGHTS.night, sunI: 0, hemi: 0.5, ridge: 0.2 }], [-3, LIGHTS.dusk], [3, low], [13, LIGHTS.day]];
  let i = 0;
  while (i < keys.length - 2 && alt > keys[i + 1][0]) i++;
  const [a0, a] = keys[i], [b0, b] = keys[i + 1], t = clamp((alt - a0) / (b0 - a0));
  const c = (k: 'top' | 'mid' | 'bottom' | 'cloud' | 'sunColor' | 'hemiColor') => new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t);
  const n = (k: 'sunI' | 'hemi' | 'fog' | 'exposure' | 'ridge') => a[k] + (b[k] - a[k]) * t;
  const dir = (h: number) => { const e = THREE.MathUtils.degToRad(h), z = THREE.MathUtils.degToRad(az); return new THREE.Vector3(Math.sin(z) * Math.cos(e), Math.sin(e), -Math.cos(z) * Math.cos(e)); };
  return {
    top: c('top'), mid: c('mid'), bottom: c('bottom'), cloud: c('cloud'), sunColor: c('sunColor'), hemiColor: c('hemiColor'),
    sunI: n('sunI'), hemi: n('hemi'), fog: n('fog'), exposure: n('exposure'), ridge: n('ridge'),
    // éclairage jamais plus bas que 9° : au ras du sol, les ombres sortiraient de la zone calculée
    light: alt > -5 ? dir(Math.max(9, alt)) : new THREE.Vector3(...LIGHTS.night.sun).normalize(),
    disc: alt > -5 ? dir(alt) : new THREE.Vector3(0, -1, 0),
    time: (alt > 8 ? 'day' : alt > -4 ? (az < 180 ? 'morning' : 'evening') : 'night') as TimeOfDay,
  };
}
function preset(time: TimeOfDay) {
  const l = LIGHTS[time], sun = new THREE.Vector3(...l.sun).normalize(), c = (h: string) => new THREE.Color(h);
  return { ...l, top: c(l.top), mid: c(l.mid), bottom: c(l.bottom), cloud: c(l.cloud), sunColor: c(l.sunColor), hemiColor: c(l.hemiColor), light: sun, disc: sun.clone(), time };
}

/** Tout ce qu'il faut pour peindre le ciel à cet instant. */
export function lookOf(time: TimeOfDay, weather: Weather, live?: LiveSky) {
  const L = live?.sun ? lightAt(live.sun) : preset(time), V = live?.air ? veilOf(live.air) : VEILS[weather];
  // le gris d'un ciel couvert suit la lumière du moment, sinon la nuit pluvieuse serait plus claire que la nuit
  const grey = new THREE.Color(V.rain + V.snow > 0.3 || !live?.air ? '#8f99a3' : '#a7afb6').multiplyScalar(live?.sun ? 0.12 + 0.88 * smooth(-9, 6, live.sun[0]) : time === 'night' ? 0.12 : 1);
  const horizon = L.bottom.clone().lerp(grey, V.grey * 0.8).lerp(new THREE.Color('#d8dde0').multiplyScalar(L.ridge < 0.6 ? L.ridge : 1), V.pale);
  const kind: Weather = V.snow > 0.1 && V.snow >= V.rain ? 'snow' : V.rain > 0.1 ? 'rain' : V.fog > 5 ? 'fog' : V.grey > 0.3 ? 'cloudy' : 'clear';
  return {
    time: L.time, kind, top: L.top.clone().lerp(grey, V.grey).lerp(horizon, V.pale), mid: L.mid.clone().lerp(grey, V.grey).lerp(horizon, Math.min(1, V.pale * 1.5)), horizon,
    light: L.light, disc: V.grey > 0.4 ? new THREE.Vector3(0, -1, 0) : L.disc,
    fog: BASE_FOG * Math.max(V.fog, L.fog), sunColor: L.sunColor, sunI: L.sunI * V.sun, hemiColor: L.hemiColor, hemi: L.hemi * V.hemi, exposure: L.exposure,
    cloudColor: L.cloud.clone().lerp(grey, V.grey * 0.6), cloudOpacity: live?.air ? 0.08 + V.clouds * 0.92 : Math.min(1, V.clouds),
    ridgeDim: L.ridge, ridgeFade: V.grey * 0.35 + V.pale * 0.8, rain: V.rain, snow: V.snow, wet: V.wet, cover: V.cover ?? ([0, 0, 1, 0] as [number, number, number, number]),
  };
}

// ---- Sol mouillé et neige posée : ajoutés aux matières existantes ----
/** Valeurs communes à toutes les matières : changer la météo ne recompile rien. */
export const ground = {
  uCover: { value: new THREE.Vector4(0, 0, 1, 0) }, // hauteur basse, blancheur, hauteur haute, blancheur
  uWet: { value: 0 },
  uDust: { value: 0 }, // neige qui tient sur la chaussée pendant une averse
  uSkyLow: { value: new THREE.Color() },
};
const VARY = 'varying vec3 vWxPos; varying float vWxUp;';
const NOISE = `float wxHash(vec2 p){ return fract(sin(dot(mod(p, 289.0), vec2(12.9898, 78.233))) * 43758.5453); }
float wxNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wxHash(i), wxHash(i + vec2(1.0, 0.0)), f.x), mix(wxHash(i + vec2(0.0, 1.0)), wxHash(i + vec2(1.0, 1.0)), f.x), f.y); }`;

/** Un pilote graphique a refusé ces effets : les matières reprennent leur forme d'origine, le décor reste visible. */
let plain = false;
export function dropWeatherEffects(root: THREE.Object3D) {
  if (plain) return false;
  plain = true;
  root.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) if (x.userData.wx) x.needsUpdate = true; });
  return true;
}
/** Rend une matière sensible à la météo. La chaussée est dégagée : elle luit sous la pluie et blanchit à peine. */
export function weatherize(m: THREE.Material, road = false) {
  if (m.userData.wx || !((m as THREE.MeshStandardMaterial).isMeshStandardMaterial || (m as THREE.MeshLambertMaterial).isMeshLambertMaterial)) return;
  m.userData.wx = true;
  const before = m.onBeforeCompile, was = before.toString();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    if (plain) return;
    Object.assign(s.uniforms, ground);
    s.vertexShader = `${VARY}\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wxP = vec4(transformed, 1.0); vec3 wxN = objectNormal;
      #ifdef USE_INSTANCING
        wxP = instanceMatrix * wxP; wxN = mat3(instanceMatrix) * wxN;
      #endif
      vWxPos = (modelMatrix * wxP).xyz; vWxUp = normalize(mat3(modelMatrix) * wxN).y;`);
    s.fragmentShader = `uniform vec4 uCover; uniform float uWet; uniform float uDust; uniform vec3 uSkyLow; ${VARY}\n${NOISE}\n${s.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wxSnow = ${road ? 'uDust > 0.0 ? uDust * (0.35 + 0.65 * wxNoise(vWxPos.xz * 1.7)) : 0.0' : 'mix(uCover.y, uCover.w, clamp((vWxPos.y - uCover.x) / (uCover.z - uCover.x), 0.0, 1.0))'};
        ${road ? '' : 'if (wxSnow > 0.004) wxSnow = smoothstep(0.0, 0.55, wxSnow * 1.5 - 0.5 * wxNoise(vWxPos.xz * 0.45) - 0.18 * wxNoise(vWxPos.xz * 3.1) + 0.12 * wxSnow) * smoothstep(0.15, 0.7, vWxUp);'}
        diffuseColor.rgb *= 1.0 - uWet * ${road ? '0.42' : '0.2'};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.78, 0.86) * (0.9 + 0.16 * wxNoise(vWxPos.xz * 0.9) + 0.05 * wxNoise(vWxPos.xz * 9.0)), wxSnow);`);
    // reflet du ciel sur le bitume mouillé, plus marqué au loin et dans les flaques
    if (road) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
        if (uWet > 0.01) {
          float wxUpDot = clamp(dot(normalize(vViewPosition), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.0, 1.0);
          float wxPool = smoothstep(0.66, 0.72, wxNoise(vWxPos.xz * 0.8 + 7.0) * 0.72 + wxNoise(vWxPos.xz * 2.7) * 0.28);
          outgoingLight = mix(outgoingLight, uSkyLow * 0.85, uWet * (1.0 - wxSnow) * (pow(1.0 - wxUpDot, 2.5) * 0.5 + wxPool * (0.12 + 0.3 * (1.0 - wxUpDot))));
        }
        #include <opaque_fragment>`);
  };
  // sans cette clé, deux matières différentes partageraient le même programme
  m.customProgramCacheKey = () => `wx${plain ? 0 : road ? 'r' : 'g'}|${was}`;
  m.needsUpdate = true;
}
/** À appeler une fois le décor construit : tout ce qui s'y trouve, d'où que ça vienne, prend la neige et la pluie. */
export function weatherizeAll(root: THREE.Object3D, road?: THREE.Material) {
  if (road) weatherize(road, true);
  root.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) weatherize(x); });
}

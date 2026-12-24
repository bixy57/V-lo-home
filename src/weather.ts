// Météo en direct le long du parcours (Open-Meteo, gratuit, sans clé, usage non commercial, données CC BY 4.0).
import type { Route } from './route';
import type { WindSettings } from './env';
import { loadHome } from './library';

/** Le temps qu'il fait à un endroit. */
export interface Weather1 {
  tempC: number;
  /** eau tombée, pluie et neige confondues (mm/h) */
  precip: number;
  /** part qui tombe en neige, 0 à 1 */
  snowShare: number;
  /** ciel couvert, 0 à 1 */
  cloud: number;
  /** visibilité (m) */
  visM: number;
  /** vent à 10 m du sol, comme dans les bulletins */
  windKmh: number;
  gustKmh: number;
  fromDeg: number;
  /** neige au sol (cm) */
  depthCm: number;
}
interface Spot extends Weather1 { d: number; ele: number }
interface Report { at: number; spots: Spot[] }
interface Place { lat: number; lon: number; ele: number; name: string }

/** Ce que le monde 3D doit montrer. Nombres seulement : c'est aussi ce qui part vers la télé. */
export interface LiveSky {
  /** hauteur et cap du soleil (°) ; absent = heure choisie à la main */
  sun?: [number, number];
  /** absent = météo choisie à la main */
  air?: {
    cloud: number; rain: number; snow: number; visM: number; windKmh: number; fromDeg: number;
    /** sol blanc (0 à 1) à deux altitudes : [altitude basse, blancheur, altitude haute, blancheur] */
    cover: [number, number, number, number];
  };
}

const API = 'https://api.open-meteo.com/v1/forecast';
const VARS = 'temperature_2m,precipitation,snowfall,snow_depth,weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const FRESH = 15 * 60000; // le service se met à jour tous les quarts d'heure
const STALE = 3 * 3600000; // hors connexion, un relevé plus vieux ne veut plus rien dire
const LAPSE = 0.0065; // °C perdus par mètre de montée
/** Le vent au ras de la route est plus faible que celui des bulletins, mesuré à 10 m (profil logarithmique, champs et haies). */
export const ROAD_WIND = 0.6;
/** Au-delà, personne ne roulerait dehors : on borne pour que la séance reste faisable. */
const WIND_MAX = 60;
const HOME: Place = { lat: 49.05, lon: 6.12, ele: 190, name: 'Cuvry' };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Neige sous 0,2 °C, pluie au-dessus de 1,6 °C, mélange entre les deux. */
const shareAt = (t: number) => clamp((1.6 - t) / 1.4, 0, 1);
/** 1 cm blanchit l'herbe par endroits, 8 cm recouvrent tout. */
const coverOf = (cm: number) => 1 - Math.exp(-Math.max(0, cm) / 2.5);

type Raw = { elevation?: number; current?: Record<string, number | string | null> };
/** Traduit une réponse du service. Une valeur absente prend une valeur neutre. */
export function readSpot(r: Raw, d: number, ele: number): Spot {
  const c = r.current ?? {};
  const n = (k: string, def: number) => (typeof c[k] === 'number' && Number.isFinite(c[k]) ? (c[k] as number) : def);
  const sum = n('precipitation', 0), code = n('weather_code', 0), interval = n('interval', 900);
  const wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95, white = (code >= 71 && code <= 77) || code === 85 || code === 86;
  // cumul du dernier quart d'heure ramené à l'heure ; une bruine trop fine pour être comptée reste visible
  const precip = Math.max(sum * (3600 / interval), wet || white ? 0.2 : 0);
  const tempC = n('temperature_2m', 12);
  const water = n('snowfall', 0) / 0.7; // 7 cm de neige = 10 mm d'eau
  const snowShare = precip <= 0 ? shareAt(tempC) : sum > 0 ? clamp(water / sum, 0, 1) : white ? 1 : 0;
  const fog = code === 45 || code === 48;
  return {
    d, ele, tempC, precip, snowShare,
    cloud: clamp(n('cloud_cover', 0) / 100, 0, 1),
    visM: clamp(fog ? Math.min(n('visibility', 400), 900) : n('visibility', 20000), 80, 30000),
    windKmh: n('wind_speed_10m', 0), gustKmh: n('wind_gusts_10m', 0), fromDeg: n('wind_direction_10m', 270),
    depthCm: n('snow_depth', 0) * 100,
  };
}

/** Le temps à d mètres du départ, corrigé de l'altitude où l'on se trouve. */
export function weatherAt(spots: Spot[], d: number, ele?: number): Weather1 {
  let i = 0;
  while (i < spots.length - 2 && spots[i + 1].d <= d) i++;
  const a = spots[i], b = spots[Math.min(i + 1, spots.length - 1)];
  const t = b.d > a.d ? clamp((d - a.d) / (b.d - a.d), 0, 1) : 0;
  const m = (k: keyof Weather1) => mix(a[k], b[k], t);
  const tempC = m('tempC') - (ele === undefined ? 0 : (ele - mix(a.ele, b.ele, t)) * LAPSE);
  // la direction se moyenne en vecteurs : entre 350° et 10°, c'est le nord, pas le sud
  const rad = Math.PI / 180, x = mix(Math.sin(a.fromDeg * rad), Math.sin(b.fromDeg * rad), t), y = mix(Math.cos(a.fromDeg * rad), Math.cos(b.fromDeg * rad), t);
  return {
    tempC, precip: m('precip'), cloud: m('cloud'), visM: m('visM'), windKmh: m('windKmh'), gustKmh: m('gustKmh'), depthCm: m('depthCm'),
    // le relevé fait foi à son altitude ; plus haut il fait plus froid, donc plus de neige
    snowShare: clamp(m('snowShare') + shareAt(tempC) - shareAt(m('tempC')), 0, 1),
    fromDeg: (Math.atan2(x, y) / rad + 360) % 360,
  };
}

/** Blancheur du sol en bas et en haut du parcours. */
export function coverLine(spots: Spot[]): [number, number, number, number] {
  let lo = spots[0], hi = spots[0];
  for (const s of spots) { if (s.ele < lo.ele) lo = s; if (s.ele > hi.ele) hi = s; }
  const c = (s: Spot) => clamp(coverOf(s.depthCm) + s.snowShare * Math.min(0.25, s.precip * 0.12), 0, 1);
  return hi.ele - lo.ele < 60 ? [lo.ele, c(lo), lo.ele + 60, c(lo)] : [lo.ele, c(lo), hi.ele, c(hi)];
}

/** Hauteur au-dessus de l'horizon et cap du soleil, en degrés (formules courantes, précises à mieux qu'un demi-degré). */
export function sunAt(lat: number, lon: number, when = new Date()): [number, number] {
  const r = Math.PI / 180, n = when.getTime() / 86400000 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * n) * r, q = 280.459 + 0.98564736 * n;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const ha = (280.46062 + 360.98564737 * n + lon) * r - ra, p = lat * r;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.sin(dec) * Math.cos(p) - Math.cos(dec) * Math.sin(p) * Math.cos(ha));
  return [alt / r, ((az / r) % 360 + 360) % 360];
}

export function weatherLabel(w: Weather1) {
  if (w.precip >= 0.1) {
    const k = w.precip < 1 ? 0 : w.precip < 4 ? 1 : 2;
    return w.snowShare > 0.7 ? ['neige légère', 'neige', 'forte neige'][k] : w.snowShare > 0.3 ? 'neige fondue' : ['bruine', 'pluie', 'forte pluie'][k];
  }
  if (w.visM < 1000) return 'brouillard';
  return w.cloud < 0.25 ? 'ciel dégagé' : w.cloud < 0.7 ? 'éclaircies' : 'couvert';
}

/** Vent réel ramené à hauteur de cycliste, avec les rafales annoncées. */
export function liveWind(w: Weather1, headingDeg: number): WindSettings {
  const kmh = Math.min(WIND_MAX, w.windKmh);
  return { kmh: kmh * ROAD_WIND, fromDeg: w.fromDeg, headingDeg, gust: kmh > 1 ? clamp((w.gustKmh / kmh - 1) / 0.6, 0, 1) : 0, veer: 0.2 };
}

/** Arrondi à environ 1 km : assez pour la météo, et le départ exact (souvent la maison) ne part pas chez le service. */
const coarse = (v: number) => Math.round(v * 100) / 100;

/** Relevés à demander : départ, arrivée, trois points entre les deux, le plus bas et le plus haut. */
export function spotsFor(r: Route) {
  const pts = r.points, picks = new Set<number>([0, pts.length - 1]);
  let lo = 0, hi = 0;
  pts.forEach((p, i) => { if (p.ele < pts[lo].ele) lo = i; if (p.ele > pts[hi].ele) hi = i; });
  if (r.lengthM > 8000) for (const f of [0.25, 0.5, 0.75]) picks.add(pts.findIndex((p) => p.d >= r.lengthM * f));
  if (pts[hi].ele - pts[lo].ele > 60) picks.add(lo).add(hi);
  return [...picks].sort((a, b) => a - b).map((i) => ({ d: pts[i].d, ele: Math.round(pts[i].ele), lat: coarse(pts[i].lat), lon: coarse(pts[i].lon) }));
}

export class LiveWeather {
  private route?: Route;
  private started = false;
  private place: Place = HOME;
  private asked: { d: number; ele: number; lat: number; lon: number }[] = [];
  private report?: Report;
  private retryAt = 0;
  private wait = 0;
  private busy = false;
  private run = 0;
  onChange?: (ok: boolean, detail: string) => void;

  /** Lieu suivi : le parcours s'il est réel, sinon mon point de départ, le dernier vrai parcours, ou Cuvry. ask : demander aussi la météo. */
  follow(route: Route | undefined, ask: boolean) {
    const real = route && !route.imaginary ? route : undefined;
    if (!this.started || real !== this.route) {
      this.started = true;
      this.route = real;
      if (real) {
        this.asked = spotsFor(real);
        const s = this.asked[0];
        this.place = { lat: s.lat, lon: s.lon, ele: s.ele, name: real.name };
        localStorage.setItem('meteoLieu', JSON.stringify(this.place));
      } else {
        const home = loadHome();
        try { this.place = home ? { ...HOME, lat: coarse(home.lat), lon: coarse(home.lon), name: 'mon point de départ' } : { ...HOME, ...JSON.parse(localStorage.getItem('meteoLieu') ?? '{}') }; } catch { this.place = HOME; }
        this.asked = [{ d: 0, ele: this.place.ele, lat: this.place.lat, lon: this.place.lon }];
      }
      this.run++; this.busy = false; this.retryAt = this.wait = 0;
      this.report = this.cached();
    }
    if (ask && !this.busy && Date.now() >= this.retryAt && Date.now() - (this.report?.at ?? 0) > FRESH) void this.load();
  }

  private get key() { return this.asked.map((s) => `${s.lat},${s.lon},${s.ele}`).join(';'); }
  private cached(): Report | undefined {
    try {
      const c = JSON.parse(localStorage.getItem('meteo') ?? 'null') as { key: string; report: Report } | null;
      return c?.key === this.key ? c.report : undefined;
    } catch { return undefined; }
  }

  private async load() {
    this.busy = true;
    const run = this.run, asked = this.asked, stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
    try {
      const list = (k: 'lat' | 'lon' | 'ele') => asked.map((s) => s[k]).join(',');
      const res = await fetch(`${API}?latitude=${list('lat')}&longitude=${list('lon')}&elevation=${list('ele')}&current=${VARS}&timezone=GMT`, { signal: stop.signal, referrerPolicy: 'no-referrer' });
      if (!res.ok) throw new Error(`réponse ${res.status}`);
      const json = await res.json() as Raw | Raw[], all = Array.isArray(json) ? json : [json];
      if (all.length !== asked.length || !all.every((r) => r.current)) throw new Error('réponse incomplète');
      if (run !== this.run) return; // le parcours a changé entre-temps
      this.report = { at: Date.now(), spots: all.map((r, i) => readSpot(r, asked[i].d, asked[i].ele)) };
      this.wait = 0;
      try { localStorage.setItem('meteo', JSON.stringify({ key: this.key, report: this.report })); } catch { /* mémoire pleine : tant pis */ }
      const w = this.report.spots[0];
      this.onChange?.(true, `${this.name} : ${weatherLabel(w)}, ${Math.round(w.tempC)} °C, vent ${Math.round(w.windKmh)} km/h`);
    } catch (e) {
      if (run !== this.run) return;
      // 30 s, 1 min, 2 min… jusqu'à 15 min : une panne du service ne se transforme pas en rafale de demandes
      this.wait = Math.min(FRESH, this.wait ? this.wait * 2 : 30000);
      this.retryAt = Date.now() + this.wait;
      this.onChange?.(false, (e as Error).name === 'AbortError' ? 'pas de réponse' : (e as Error).message);
    } finally { clearTimeout(timer); if (run === this.run) this.busy = false; }
  }

  get name() { return this.place.name; }
  private get spots() { return this.report && Date.now() - this.report.at < STALE ? this.report.spots : undefined; }
  /** Le temps ici, maintenant ; rien tant que le service n'a pas répondu. */
  at(d: number, ele?: number) { const s = this.spots; return s && weatherAt(s, this.route ? d : 0, ele); }
  cover() { const s = this.spots; return s && coverLine(s); }
  sun() { return sunAt(this.place.lat, this.place.lon); }
}

/** Fait glisser d'un état à l'autre : une averse arrive en une demi-minute, pas d'un coup. */
export function easeSky(from: LiveSky | undefined, to: LiveSky, k: number): LiveSky {
  if (!from?.air || !to.air) return to;
  const a = from.air, b = to.air, m = (x: number, y: number) => (Math.abs(y - x) < 1e-3 ? y : mix(x, y, k));
  return { sun: to.sun, air: {
    cloud: m(a.cloud, b.cloud), rain: m(a.rain, b.rain), snow: m(a.snow, b.snow), visM: 1 / mix(1 / a.visM, 1 / b.visM, k), windKmh: m(a.windKmh, b.windKmh),
    fromDeg: b.fromDeg, cover: [b.cover[0], m(a.cover[1], b.cover[1]), b.cover[2], m(a.cover[3], b.cover[3])],
  } };
}

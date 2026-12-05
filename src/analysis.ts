// Analyse des sorties : courbe de puissance, records, zones, estimation de FTP.
// Les sorties sont enregistrées à 1 point par seconde.
import type { Ride } from './storage';

export const CURVE_S = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
export const RECORD_S = [5, 60, 300, 1200, 3600];
export const durLabel = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${s / 60} min` : `${s / 3600} h`);

/** Meilleure puissance moyenne sur chaque durée (0 si la sortie est trop courte). */
export function rideCurve(r: Ride, durations = CURVE_S): number[] {
  const p = r.samples.map((x) => x.power ?? 0);
  const pre = new Float64Array(p.length + 1);
  for (let i = 0; i < p.length; i++) pre[i + 1] = pre[i] + p[i];
  return durations.map((d) => {
    if (p.length < d) return 0;
    let best = 0;
    for (let i = d; i <= p.length; i++) best = Math.max(best, pre[i] - pre[i - d]);
    return Math.round(best / d);
  });
}

export interface CurvePoint { s: number; w: number; date?: string; name?: string }

// petite mémoire pour ne pas recalculer chaque sortie à chaque affichage
const cache = new Map<string, number[]>();
const curveOf = (r: Ride) => {
  const k = `${r.id ?? r.startedAt}-${r.samples.length}`;
  let c = cache.get(k);
  if (!c) { c = rideCurve(r); cache.set(k, c); }
  return c;
};

/** Meilleure courbe sur les sorties données (avec la date du record). */
export function bestCurve(rides: Ride[], sinceDays = Infinity): CurvePoint[] {
  const from = Date.now() - sinceDays * 864e5;
  const best: CurvePoint[] = CURVE_S.map((s) => ({ s, w: 0 }));
  for (const r of rides) {
    if (new Date(r.startedAt).getTime() < from) continue;
    curveOf(r).forEach((w, i) => { if (w > best[i].w) best[i] = { s: CURVE_S[i], w, date: r.startedAt, name: r.name }; });
  }
  return best;
}

/** Records de la sortie battus par rapport aux sorties précédentes. */
export function newRecords(r: Ride, before: Ride[]) {
  const mine = curveOf(r);
  const prev = bestCurve(before.filter((x) => x.startedAt < r.startedAt));
  const prev90 = bestCurve(before.filter((x) => x.startedAt < r.startedAt), 90);
  return CURVE_S.map((s, i) => ({ s, w: mine[i], all: mine[i] > 0 && mine[i] > prev[i].w, d90: mine[i] > 0 && mine[i] > prev90[i].w, prev: prev[i].w }))
    .filter((x) => RECORD_S.includes(x.s));
}

/** Zones de puissance (Coggan, 6 zones comme le compteur). */
export const ZONES = [
  { name: 'Z1 Récup', max: 0.55, color: '#7d8a99' },
  { name: 'Z2 Endurance', max: 0.75, color: '#2b8cff' },
  { name: 'Z3 Tempo', max: 0.9, color: '#2fbf71' },
  { name: 'Z4 Seuil', max: 1.05, color: '#e6c229' },
  { name: 'Z5 VO2max', max: 1.2, color: '#ff8a2b' },
  { name: 'Z6 Anaérobie', max: Infinity, color: '#e5484d' },
];
export function zoneTimes(rides: Ride[], ftp: number) {
  const t = ZONES.map(() => 0);
  for (const r of rides) {
    const f = r.ftp || ftp;
    for (const x of r.samples) {
      const p = x.power ?? 0;
      if (p < 1) continue;
      t[ZONES.findIndex((z) => p / f <= z.max)]++;
    }
  }
  return t;
}

/** FTP probable d'après les records récents : 95 % du meilleur 20 min, ou 75 % du meilleur 5 min si plus haut. */
export function ftpFromCurve(c: CurvePoint[]) {
  const w20 = c.find((x) => x.s === 1200)?.w ?? 0;
  const w5 = c.find((x) => x.s === 300)?.w ?? 0;
  const a = Math.round(w20 * 0.95), b = Math.round(w5 * 0.75);
  return a >= b ? { ftp: a, from: '95 % de ton meilleur 20 min' } : { ftp: b, from: '75 % de ton meilleur 5 min' };
}

/** Volume par semaine (lundi → dimanche) sur n semaines. */
export function weeklyVolume(rides: Ride[], n = 12) {
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const out = Array.from({ length: n }, (_, i) => ({ start: new Date(monday.getTime() - (n - 1 - i) * 7 * 864e5), h: 0, km: 0, n: 0 }));
  for (const r of rides) {
    const t = new Date(r.startedAt).getTime();
    const w = t >= monday.getTime() ? n - 1 : n - 1 - Math.ceil((monday.getTime() - t) / (7 * 864e5));
    if (w < 0) continue;
    out[w].h += r.durationS / 3600; out[w].km += r.distanceM / 1000; out[w].n++;
  }
  return out;
}

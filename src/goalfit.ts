// Objectif réaliste : niveau de départ, FTP nécessaire (physique de l'appli), progression attendue,
// probabilité de réussite et date compatible. Règles explicites et testables, pas d'IA.

export interface Level {
  ftp: number;
  /** poids du cycliste */
  massKg: number;
  /** poids cycliste + vélo */
  systemKg: number;
  cda: number;
  crr: number;
  /** forme de fond (CTL, charge moyenne sur 42 jours) */
  ctl: number;
  /** heures de vélo par semaine ces 6 dernières semaines */
  hoursPerWeek: number;
  /** sortie la plus longue des 6 dernières semaines (min) */
  longestMin: number;
  /** d'où vient la CTL */
  source: string;
  /** ancienneté de pratique régulière */
  since?: Since;
  /** durée de l'arrêt (mois) si reprise */
  breakMonths?: number;
}

const G = 9.81, RHO = 1.2, ETA = 0.975;

/** Depuis combien de temps tu pratiques régulièrement. */
export type Since = 'restart' | 'lt1' | '1-3' | '3-6' | 'gt6';
export const SINCE_LABEL: Record<Since, string> = { restart: 'Je reprends après un arrêt', lt1: 'Moins d’un mois', '1-3': '1 à 3 mois', '3-6': '3 à 6 mois', gt6: 'Plus de 6 mois' };
/**
 * Effets de l'ancienneté : montée en charge (par semaine), gain de FTP possible (on regagne vite ce qu'on a perdu,
 * un débutant progresse beaucoup), incertitude, et vitesse à laquelle la sortie longue peut s'allonger.
 */
export const SINCE: Record<Since, { ramp: number; gain: number; sigma: number; longPerWeek: number; durability: number }> = {
  // durability : tenir la durée de l'épreuve (fatigue des fins de course, pépins) est plus incertain avec peu d'ancienneté
  restart: { ramp: 1.05, gain: 1.1, sigma: 1.3, longPerWeek: 10, durability: 0.85 },
  lt1: { ramp: 1.05, gain: 1, sigma: 1.4, longPerWeek: 10, durability: 0.8 },
  '1-3': { ramp: 1.06, gain: 1, sigma: 1.2, longPerWeek: 12, durability: 0.9 },
  '3-6': { ramp: 1.07, gain: 1, sigma: 1.1, longPerWeek: 15, durability: 0.95 },
  gt6: { ramp: 1.07, gain: 1, sigma: 1, longPerWeek: 15, durability: 1 },
};
export const sinceOf = (s?: Since) => SINCE[s ?? 'gt6'];
/** Semaines de reprise (endurance seulement) avant le travail d'intensité. */
export function restartWeeks(since?: Since, breakMonths = 0) {
  return since === 'restart' ? 2 + Math.min(4, Math.round(breakMonths / 2)) : since === 'lt1' ? 2 : since === '1-3' ? 1 : 0;
}
/** CTL de départ réaliste : après un arrêt ou en débutant, la forme de fond est faible quoi qu'en disent les vieux chiffres. */
export function startCtl(ctl: number, hoursPerWeek: number, since?: Since, breakMonths = 0) {
  if (since === 'restart') return Math.round(Math.min(ctl, Math.max(5, 7 * hoursPerWeek), ctl * Math.max(0.3, 1 - 0.12 * breakMonths)));
  if (since === 'lt1') return Math.min(ctl, 15);
  if (since === '1-3') return Math.min(ctl, 30);
  return ctl;
}

/** Vitesse stabilisée (m/s) pour une puissance donnée sur une pente donnée — même modèle que la simulation. */
export function steadySpeed(powerW: number, gradePct: number, l: Pick<Level, 'systemKg' | 'cda' | 'crr'>) {
  const th = Math.atan(gradePct / 100);
  const need = (v: number) => (l.systemKg * G * (Math.sin(th) + l.crr * Math.cos(th)) + 0.5 * RHO * l.cda * v * v) * v;
  let lo = 0.3, hi = 30;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (need(m) > powerW * ETA) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

/**
 * Temps (min) pour boucler le parcours à une puissance de croisière P :
 * montées à ~5 % (plus raides si le dénivelé l'impose), autant de descente (≈40 % de P, 54 km/h maxi), le reste à plat.
 */
export function courseTime(km: number, climbM: number, P: number, l: Pick<Level, 'systemKg' | 'cda' | 'crr'>) {
  const D = km * 1000;
  let g = 5, Lc = climbM / (g / 100);
  if (Lc > 0.45 * D) { Lc = 0.45 * D; g = (climbM / Lc) * 100; }
  const Lf = Math.max(0, D - 2 * Lc);
  const vc = steadySpeed(P, g, l), vd = Math.min(15, steadySpeed(P * 0.4, -g, l)), vf = steadySpeed(P, 0, l);
  return (Lc / vc + Lc / vd + Lf / vf) / 60;
}

/** Puissance de croisière nécessaire pour boucler le parcours dans le temps visé. */
export function cruisePower(km: number, climbM: number, minutes: number, l: Pick<Level, 'systemKg' | 'cda' | 'crr'>) {
  let lo = 20, hi = 1500;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (courseTime(km, climbM, m, l) > minutes) lo = m; else hi = m; }
  return Math.round((lo + hi) / 2);
}

/** Part de la FTP tenable sur une durée (amateur entraîné). */
export function sustainablePct(minutes: number) {
  const h = minutes / 60;
  return Math.round(h <= 1 ? 95 : h <= 2 ? 95 - (h - 1) * 8 : h <= 4 ? 87 - (h - 2) * 4.5 : h <= 8 ? 78 - (h - 4) * 2.5 : 68);
}

/** FTP nécessaire : puissance de croisière ÷ part tenable sur la durée (et un peu moins en triathlon : il faut courir après). */
export function requiredFtp(km: number, climbM: number, minutes: number, l: Level, triathlon: boolean) {
  // triathlon : seul (pas d'abri) mais en position aéro avec prolongateurs ; cyclosportive : en groupe, l'abri des roues
  // fait gagner environ 20 % de traînée en moyenne sur l'épreuve
  const P = cruisePower(km, climbM, minutes, { ...l, cda: l.cda * (triathlon ? 0.85 : 0.8) });
  const pct = sustainablePct(minutes) - (triathlon ? 4 : 0);
  return { cruiseW: P, pct, ftp: Math.round(P / (pct / 100)) };
}

/** Gain de FTP possible : plus on part de bas, plus on progresse ; le volume prévu compte aussi. */
export function gainModel(l: Level, peakHours: number) {
  // la marge de progrès dépend de la forme réelle (CTL saisie), pas de la CTL prudente du plan
  const c = l.ctl;
  const gmax = (c < 20 ? 0.25 : c < 40 ? 0.18 : c < 60 ? 0.13 : c < 80 ? 0.09 : 0.06) * sinceOf(l.since).gain;
  const vol = Math.min(1.4, Math.max(0.6, Math.sqrt(peakHours / Math.max(2, l.hoursPerWeek))));
  return { gmax: Math.min(0.3, gmax * vol), tauWeeks: 12 };
}

/** FTP attendue après w semaines (et l'incertitude, car chacun réagit différemment à l'entraînement). */
export function expectedFtp(l: Level, peakHours: number, weeks: number) {
  const { gmax, tauWeeks } = gainModel(l, peakHours);
  const frac = gmax * (1 - Math.exp(-weeks / tauWeeks)) + (weeks >= 3 ? 0.02 : 0); // +2 % de fraîcheur après l'affûtage
  const mean = l.ftp * (1 + frac);
  const sigma = l.ftp * (0.035 + 0.35 * frac) * sinceOf(l.since).sigma;
  return { mean: Math.round(mean), sigma, gainPct: Math.round(frac * 100) };
}

const phi = (z: number) => {
  // fonction de répartition de la loi normale (approximation d'Abramowitz-Stegun)
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
};

/** Perte de poids prudente : au plus 0,5 kg par semaine, rien pendant la semaine de course. */
export interface WeightPlan { startKg: number; targetKg: number }
export const MAX_LOSS_PER_WEEK = 0.5;
export function weightAt(wp: WeightPlan | undefined, weeks: number, totalWeeks = Infinity) {
  if (!wp || wp.targetKg >= wp.startKg) return wp?.startKg;
  const w = Math.max(0, Math.min(weeks, totalWeeks - 1));
  return Math.max(wp.targetKg, wp.startKg - MAX_LOSS_PER_WEEK * w);
}

export interface Outlook {
  weeks: number;
  req: ReturnType<typeof requiredFtp>;
  expected: ReturnType<typeof expectedFtp>;
  /** probabilité de réussite (0–100) */
  chance: number;
  /** première date avec au moins 75 % de chances (null si pas dans l'année) */
  dateOk: { weeks: number; date: string; chance: number } | null;
  /** temps réaliste à la date choisie (3 chances sur 4) */
  realisticMin: number;
  /** la sortie longue actuelle couvre-t-elle déjà la durée ? */
  enduranceGapMin: number;
  /** poids prévu le jour J (si un poids cible est donné) */
  raceWeightKg?: number;
}

export type OutlookInput = { km: number; climbM: number; targetMin: number; raceDate: string; peakHours: number; triathlon: boolean; weight?: WeightPlan; formatId?: string };
export function outlook(input: OutlookInput, l: Level, quick = false): Outlook {
  // le poids du jour J change la vitesse en montée et les W/kg
  const at = (w: number): Level => { const kg = weightAt(input.weight, Math.max(0, Math.floor(w) - 1)) ?? l.massKg; return { ...l, massKg: kg, systemKg: l.systemKg - l.massKg + kg }; };
  const weeks = Math.max(0, (new Date(input.raceDate + 'T12:00:00').getTime() - Date.now()) / (7 * 864e5));
  const req = requiredFtp(input.km, input.climbM, input.targetMin, at(weeks), input.triathlon);
  const chanceAt = (w: number): number => {
    // peu d'ancienneté ne peut que baisser les chances (sinon l'incertitude plus large les ferait monter sur un objectif ambitieux)
    if (l.since && l.since !== 'gt6') return Math.min(chanceFor(w, l), chanceFor(w, { ...l, since: 'gt6' }));
    return chanceFor(w, l);
  };
  const chanceFor = (w: number, l: Level) => {
    const e = expectedFtp(l, input.peakHours, w);
    const req = requiredFtp(input.km, input.climbM, input.targetMin, at(w), input.triathlon);
    // l'endurance aussi : sans sorties assez longues, la fin de course coûte cher
    // la FTP ne suffit pas : il faut aussi le volume et l'endurance (sortie longue) que demande la durée de l'épreuve
    const fm = FORMAT_MIN[input.formatId ?? ''];
    const longNeed = Math.max(fm?.longMin ?? 0, Math.min(input.targetMin * 0.85, 300));
    const longReach = Math.min(longRideFor(input.peakHours, longNeed), Math.max(l.longestMin, 45) + Math.max(0, w - restartWeeks(l.since, l.breakMonths)) * sinceOf(l.since).longPerWeek);
    const enduranceOk = Math.min(1, longReach / longNeed);
    const volumeOk = fm ? Math.min(1, input.peakHours / fm.bikeH) : 1;
    const p = phi((e.mean - req.ftp) / e.sigma) * (0.45 + 0.55 * enduranceOk ** 1.5) * (0.4 + 0.6 * volumeOk ** 1.5) * sinceOf(l.since).durability;
    return Math.round(Math.max(1, Math.min(99, p * 100)));
  };
  const expected = expectedFtp(l, input.peakHours, weeks);
  const chance = chanceAt(weeks);
  let dateOk: Outlook['dateOk'] = null;
  if (quick) return { weeks, req, expected, chance, dateOk, realisticMin: 0, enduranceGapMin: 0 };
  for (let w = 2; w <= 52; w++) {
    const c = chanceAt(w);
    if (c >= 75) {
      const d = new Date(Date.now() + w * 7 * 864e5);
      d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); // le dimanche de cette semaine
      dateOk = { weeks: w, date: d.toISOString().slice(0, 10), chance: c };
      break;
    }
  }
  // temps réaliste : FTP atteinte 3 fois sur 4, tenue à la part soutenable
  const ftp75 = expected.mean - 0.674 * expected.sigma;
  let lo = 10, hi = 2000;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (requiredFtp(input.km, input.climbM, m, at(weeks), input.triathlon).ftp > ftp75) lo = m; else hi = m;
  }
  return { weeks, req, expected, chance, dateOk, realisticMin: Math.round(hi), raceWeightKg: input.weight ? at(weeks).massKg : undefined, enduranceGapMin: Math.max(0, Math.round(input.targetMin * 0.85 - l.longestMin)) };
}

// ---------- Niveau tiré de l'historique de l'appli ----------
export interface RideLite { startedAt: string; durationS: number; avgPower: number; np?: number; ftp?: number }

/** CTL (42 j) et volume récents à partir des sorties enregistrées. */
export function levelFromRides(rides: RideLite[], ftp: number) {
  const day = 864e5, now = Date.now();
  const daily = new Map<number, number>();
  let hours6 = 0, longest = 0;
  for (const r of rides) {
    const t = new Date(r.startedAt).getTime();
    const age = Math.floor((now - t) / day);
    if (age < 0 || age > 120) continue;
    const f = r.ftp || ftp;
    const np = r.np || r.avgPower * 1.05;
    const tss = ((r.durationS * np * (np / f)) / (f * 3600)) * 100;
    daily.set(age, (daily.get(age) ?? 0) + tss);
    if (age < 42) { hours6 += r.durationS / 3600; longest = Math.max(longest, r.durationS / 60); }
  }
  let ctl = 0;
  for (let a = 120; a >= 0; a--) ctl += ((daily.get(a) ?? 0) - ctl) / 42;
  return { ctl: Math.round(ctl), hoursPerWeek: Math.round((hours6 / 6) * 10) / 10, longestMin: Math.round(longest), count: rides.length };
}

export const fmtMin = (min: number) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
};

// ---------- Volume nécessaire ----------
/** Chances selon le volume de vélo au pic, et volume minimal pour 75 % de chances. */
export function volumeForChance(input: OutlookInput, l: Level) {
  const hours = [...new Set([l.hoursPerWeek, input.peakHours, 4, 6, 8, 10, 12, 14].map((h) => Math.round(h * 2) / 2).filter((h) => h >= 3 && h <= 16))].sort((a, b) => a - b);
  const table = hours.map((h) => ({ h, chance: outlook({ ...input, peakHours: h }, l, true).chance }));
  let need: number | null = null;
  for (let h = 3; h <= 16; h += 0.5) if (outlook({ ...input, peakHours: h }, l, true).chance >= 75) { need = h; break; }
  return { table, need };
}

/** Volume minimal au pic pour préparer sérieusement chaque format (vélo, sortie longue, total toutes disciplines). */
export const FORMAT_MIN: Record<string, { bikeH: number; longMin: number; totalH: number }> = {
  S: { bikeH: 3, longMin: 75, totalH: 5 },
  M: { bikeH: 4, longMin: 120, totalH: 7 },
  L_70_3: { bikeH: 5, longMin: 180, totalH: 10 },
  FULL: { bikeH: 8, longMin: 300, totalH: 14 },
  CYCLO_S: { bikeH: 6, longMin: 180, totalH: 6 },
  CYCLO_M: { bikeH: 8, longMin: 240, totalH: 8 },
  CYCLO_L: { bikeH: 9, longMin: 300, totalH: 9 },
};
/** Sortie longue la plus longue que le plan peut caser avec ce volume de vélo au pic. */
export const longRideFor = (peakHours: number, longNeed: number) => Math.min(longNeed, Math.max(45, peakHours * 60 * 0.62));

/** Repères de volume au pic pour un triathlon (amateur qui vise de finir bien), par format. */
export const TRI_VOLUME: Record<string, { swimKm: number; runKm: number; swimRaceKm: number; runRaceKm: number }> = {
  S: { swimKm: 3.5, runKm: 18, swimRaceKm: 0.75, runRaceKm: 5 },
  M: { swimKm: 5, runKm: 25, swimRaceKm: 1.5, runRaceKm: 10 },
  L_70_3: { swimKm: 7.5, runKm: 32, swimRaceKm: 1.9, runRaceKm: 21.1 },
  FULL: { swimKm: 10, runKm: 45, swimRaceKm: 3.8, runRaceKm: 42.2 },
};

/** « 1:55 » → secondes par 100 m */
export function parsePace100(v: string) {
  const m = /^(\d+)[:'h.,](\d{1,2})$/.exec(v.trim());
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(v);
  return n > 30 ? n : n * 60;
}
export const fmtPace100 = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}/100 m`;

/**
 * « Viser l'objectif » : volume de vélo au pic à prévoir (celui des 75 %, sinon celui où le gain plafonne),
 * ce qu'une montée à +10 %/semaine permet d'atteindre, les alertes, et la date où ce volume suffit.
 */
export function aimVolume(input: OutlookInput, l: Level) {
  const pts: { h: number; c: number }[] = [];
  for (let h = 3; h <= 16; h += 0.5) pts.push({ h, c: outlook({ ...input, peakHours: h }, l, true).chance });
  const max = Math.max(...pts.map((p) => p.c));
  const need = pts.find((p) => p.c >= 75)?.h ?? null;
  const plateau = pts.find((p) => p.c >= max - 1)!.h;
  const hours = Math.max(need ?? plateau, FORMAT_MIN[input.formatId ?? '']?.bikeH ?? 0);
  const weeks = Math.max(1, (new Date(input.raceDate + 'T12:00:00').getTime() - Date.now()) / (7 * 864e5));
  // semaines de construction (hors affûtage et course), dont 1 sur 4 allégée
  const build = Math.max(0, Math.floor(weeks) - 3);
  const reach = Math.max(2, l.hoursPerWeek) * Math.pow(sinceOf(l.since).ramp, Math.round(build * 0.75) + 1);
  const peak = Math.min(hours, Math.round(reach * 2) / 2);
  const warnings: string[] = [];
  if (!need) warnings.push(`Le gain plafonne vers ${String(plateau).replace('.', ',')} h/sem. de vélo d’ici la date (${max} % au mieux) : plus d’heures n’apporteraient presque rien, c’est la date ou l’objectif qu’il faut changer.`);
  if (reach < hours) warnings.push(`À +7 à 10 %/semaine depuis tes ${String(l.hoursPerWeek).replace('.', ',')} h actuelles, tu ne monteras qu’à ${String(peak).replace('.', ',')} h au pic avant l’affûtage.`);
  if (hours > 12) warnings.push(`${String(hours).replace('.', ',')} h de vélo par semaine, c’est un gros volume pour un amateur : sommeil, récupération et vie de famille doivent suivre, sinon risque de surmenage.`);
  const o = outlook({ ...input, peakHours: peak }, l);
  return { hours, peak, need, plateau, maxChance: max, chance: o.chance, dateOk: o.dateOk, warnings };
}

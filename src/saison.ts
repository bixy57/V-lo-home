// Plan de saison : plusieurs épreuves classées A, B ou C, et une préparation qui part de ce que la personne a vraiment fait.
// A : on prépare la saison pour elle, on arrive reposé. B : on s'allège un peu avant. C : elle remplace une séance dure.
// Règles seulement, sans réseau ni page : tout se teste à part.
import { build, FORMATS, fmt, pace, runSession, type GoalPlan, type GoalSession, type GoalWeek } from './goalplan';
import { enchaine, footing, longue as sortieLongue, nage, qualite, renfo, temps, velo, veloLong, vmaDe, type Chrono, type Nage, type Qualite, type Velo } from './seances';
import { FORMAT_MIN, TRI_VOLUME } from './goalfit';
import { lundiDe, plusJours, type IcuEvent } from './icuplan';
import type { PlanProgress } from './workout';

export type Prio = 'A' | 'B' | 'C';
export type Sport = 'bike' | 'run' | 'swim';
export interface Epreuve { id: string; nom: string; date: string; format: string; prio: Prio; /** temps visé, puis temps réalisé, en minutes (course à pied) */ vise?: number; fait?: number }
export const PRIO_AIDE: Record<Prio, string> = {
  A: 'Un grand objectif : tout le plan est construit pour lui, avec un vrai repos avant.',
  B: 'Un objectif important : quelques jours plus légers avant, sans casser la préparation.',
  C: 'Une course de préparation : elle remplace une séance dure, le plan continue autour.',
};

interface Type { label: string; court: string; genre: 'run' | 'tri' | 'bike'; affutage: number; recup: number; /** plus longues sorties utiles, en minutes */ longRun: number; longBike: number; /** km de course, ou part de la VMA */ km?: number; vma: number }
const COURSES: Record<string, Type> = {
  '10K': { label: 'Course à pied 10 km', court: '10 km', genre: 'run', affutage: 1, recup: 0, longRun: 75, longBike: 90, km: 10, vma: 88 },
  SEMI: { label: 'Semi-marathon', court: 'semi', genre: 'run', affutage: 1, recup: 1, longRun: 110, longBike: 90, km: 21.1, vma: 82 },
  MARATHON: { label: 'Marathon', court: 'marathon', genre: 'run', affutage: 2, recup: 2, longRun: 165, longBike: 90, km: 42.2, vma: 76 },
};
const TRI: Record<string, [string, number, number, number, number]> = { S: ['triathlon S', 50, 0, 90, 5], M: ['triathlon M', 75, 1, 85, 10], L_70_3: ['triathlon L', 105, 2, 78, 21.1], FULL: ['Ironman', 150, 3, 72, 42.2] };
export const TYPES: Record<string, Type> = {
  ...COURSES,
  ...Object.fromEntries(FORMATS.map((f): [string, Type] => {
    const t = TRI[f.id], longBike = FORMAT_MIN[f.id].longMin;
    return [f.id, t ? { label: f.label, court: t[0], genre: 'tri', affutage: f.taperWeeks, recup: t[2], longRun: t[1], longBike, km: t[4], vma: t[3] }
      : { label: f.label, court: `cyclo ${f.bikeKm} km`, genre: 'bike', affutage: f.taperWeeks, recup: 1, longRun: 60, longBike, vma: 80 }];
  })),
};
const CAP_KM: Record<string, number> = { '10K': 30, SEMI: 40, MARATHON: 55 };
const typeDe = (e: Epreuve) => TYPES[e.format] ?? TYPES['10K'];

// ---------- Ce qui a été fait ----------
/** Une activité, faite dans l'appli ou lue sur Intervals.icu. `debut` : heure locale, AAAA-MM-JJTHH:MM. */
export interface Acte { debut: string; sport: Sport; min: number; km: number }
export interface Volume { bike: number; run: number; swim: number } // h de vélo, km à pied, km de nage
export interface Semaine extends Volume { lundi: string; longRun: number; longBike: number }
const SPORTS: Sport[] = ['bike', 'run', 'swim'];
const jours = (de: string, a: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 864e5);
const cle = (d: Date) => d.toLocaleDateString('sv-SE');

/** Même sortie dans l'appli et sur Intervals.icu (elle y a été envoyée) : on ne la compte qu'une fois. */
export function reunir(appli: Acte[], icu: Acte[]): Acte[] {
  const t = (a: Acte) => Date.parse(`${a.debut}:00Z`);
  return [...icu, ...appli.filter((a) => !icu.some((b) => b.sport === a.sport && Math.abs(t(a) - t(b)) < 15 * 60000))];
}
export function sportIcu(type?: string): Sport | null {
  return !type ? null : /Ride|Velomobile|Handcycle/.test(type) ? 'bike' : /Run/.test(type) ? 'run' : /Swim/.test(type) ? 'swim' : null;
}
/** Les `n` semaines pleines avant `lundi`, de la plus ancienne à la plus récente. */
export function semainesFaites(actes: Acte[], lundi: string, n = 6): Semaine[] {
  return Array.from({ length: n }, (_, i) => {
    const de = plusJours(lundi, (i - n) * 7), a = plusJours(de, 7);
    const l = actes.filter((x) => x.debut.slice(0, 10) >= de && x.debut.slice(0, 10) < a);
    const som = (s: Sport, k: 'min' | 'km') => l.filter((x) => x.sport === s).reduce((t, x) => t + x[k], 0);
    const long = (s: Sport) => Math.max(0, ...l.filter((x) => x.sport === s).map((x) => x.min));
    return { lundi: de, bike: som('bike', 'min') / 60, run: som('run', 'km'), swim: som('swim', 'km'), longRun: long('run'), longBike: long('bike') };
  });
}

export interface Saison {
  epreuves: Epreuve[];
  jours: number[]; // 0 = lundi
  /** heures d'entraînement par semaine à ne pas dépasser, tous sports */
  heures: number;
  vma: number;
  css: number; // s/100 m
  /** course récente : toutes les allures à pied en découlent ; sans elle, on part de la VMA saisie */
  chrono?: Chrono;
  /** correction des allures d'après le ressenti, en % (négatif = moins vite) */
  adj?: { run?: number; swim?: number };
  /** volume d'avant le plan, saisi quand l'historique ne le voit pas */
  saisie?: Partial<Volume>;
  /** avant une course à pied : ce qu'on garde à côté */
  appoint?: { velo: number; min: number; nage?: boolean };
  /** premier lundi du plan ; les phases sont comptées à partir de là */
  origine?: string;
  /** dernière semaine recalculée */
  recale?: string;
}
/** VMA du moment : tirée du chrono s'il y en a un, corrigée par le ressenti. */
export const vmaDuMoment = (s: Saison) => (s.chrono ? vmaDe(s.chrono) : s.vma) * (1 + (s.adj?.run ?? 0) / 100);
const cssDuMoment = (s: Saison) => s.css * (1 - (s.adj?.swim ?? 0) / 100);
const vRun = (s: Saison) => vmaDuMoment(s) * 0.68, vSwim = (s: Saison) => 360 / (s.css + 12); // km/h à allure facile, pauses comprises

/**
 * Niveau du moment : moyenne des quatre meilleures semaines sur six, baissée si les dernières sont vides.
 * Une semaine du plan volontairement légère, et faite, ne compte pas comme une absence.
 */
export function niveau(s: Saison, actes: Acte[], lundi: string, plan?: GoalPlan | null, done: string[] = []) {
  const legeres = new Set<string>();
  const sem = semainesFaites(actes, lundi).map((w) => {
    const wi = plan?.weeks.findIndex((x) => x.startDate === w.lundi) ?? -1;
    if (wi < 0) return { ...w, bike: Math.max(w.bike, s.saisie?.bike ?? 0), run: Math.max(w.run, s.saisie?.run ?? 0), swim: Math.max(w.swim, s.saisie?.swim ?? 0) };
    const l = plan!.weeks[wi], fait = l.sessions.filter((_, i) => done.includes(`${wi}-${i}`)), min = (x: GoalSession) => x.steps.reduce((t, y) => t + y.durationS, 0) / 60;
    const coche = { bike: fait.filter((x) => !x.sport).reduce((t, x) => t + min(x), 0) / 60, run: fait.filter((x) => x.sport === 'run').reduce((t, x) => t + (x.km ?? 0), 0), swim: fait.filter((x) => x.sport === 'swim').reduce((t, x) => t + (x.km ?? 0), 0) };
    if (/^(Semaine légère|Récupération|Affûtage|Course)/.test(l.phase) && fait.length >= l.sessions.length * 0.6) legeres.add(w.lundi);
    return { ...w, bike: Math.max(w.bike, coche.bike), run: Math.max(w.run, coche.run), swim: Math.max(w.swim, coche.swim), longRun: Math.max(w.longRun, ...fait.filter((x) => x.sport === 'run').map(min)), longBike: Math.max(w.longBike, ...fait.filter((x) => !x.sport).map(min)) };
  });
  const v = {} as Volume;
  for (const k of SPORTS) {
    const top = sem.map((w) => w[k]).sort((a, b) => b - a).slice(0, 4), moy = top.reduce((a, b) => a + b, 0) / 4;
    let vides = 0;
    for (let i = sem.length - 1; i >= 0 && sem[i][k] < moy * 0.4; i--) if (!legeres.has(sem[i].lundi)) vides++;
    v[k] = moy * [1, 0.95, 0.8, 0.65][Math.min(3, vides)];
  }
  return { ...v, longRun: Math.max(...sem.map((w) => w.longRun)), longBike: Math.max(...sem.map((w) => w.longBike)), semaines: sem };
}

// ---------- La trame : une phase par semaine ----------
export interface Case { lundi: string; phase: string; /** épreuve A ou B préparée */ but: Epreuve; courses: Epreuve[]; ratio: number; /** avancée dans la préparation, 0 à 1 */ k: number; /** 1re semaine après une longue épreuve */ apres?: Epreuve }
export function trame(epreuves: Epreuve[], origine: string): Case[] {
  const eps = epreuves.filter((e) => e.date >= origine).sort((a, b) => a.date.localeCompare(b.date));
  if (!eps.length) return [];
  const sem = (e: Epreuve) => Math.floor(jours(origine, e.date) / 7);
  const ab = eps.filter((e) => e.prio !== 'C'), n = Math.min(60, sem(eps[eps.length - 1]) + 1);
  const guide = ab.length ? ab : eps; // que des courses C : elles donnent quand même le cap
  const out: Case[] = Array.from({ length: n }, (_, w) => ({
    lundi: plusJours(origine, w * 7), phase: '', but: guide.find((e) => sem(e) >= w) ?? eps.find((e) => sem(e) >= w)!, courses: eps.filter((e) => sem(e) === w), ratio: 1, k: 0,
  }));
  for (const e of ab) if (out[sem(e)]) Object.assign(out[sem(e)], { phase: 'Course', ratio: 0.4 });
  for (const e of [...ab].sort((a, b) => a.prio.localeCompare(b.prio))) {
    const t = typeDe(e), nb = e.prio === 'A' ? t.affutage : t.affutage > 1 ? 1 : 0;
    for (let i = 1; i <= nb; i++) { const c = out[sem(e) - i]; if (!c || c.phase) break; Object.assign(c, { phase: 'Affûtage', ratio: e.prio === 'B' ? 0.75 : i === 1 ? 0.55 : 0.75, but: e }); }
  }
  for (const e of ab) for (let i = 1; i <= typeDe(e).recup; i++) {
    const c = out[sem(e) + i];
    if (!c || c.phase) break;
    Object.assign(c, { phase: 'Récupération', ratio: i === 1 ? 0.45 : 0.7, ...(i === 1 ? { apres: e } : {}) });
  }
  // ce qui reste se construit, bloc par bloc
  for (let i = 0; i < n;) {
    if (out[i].phase) { i++; continue; }
    let f = i;
    while (f < n && !out[f].phase && out[f].but === out[i].but) f++;
    const len = f - i, pic = len >= 8 ? 2 : len >= 4 ? 1 : 0, base = len >= 6 ? Math.round((len - pic) * 0.5) : 0;
    let charge = 0;
    for (let j = 0; j < len; j++) {
      const c = out[i + j], prepa = c.courses.length > 0;
      c.k = len > 1 ? j / (len - 1) : 1;
      // une course C tombe volontiers dans la semaine légère ; jamais de semaine légère juste avant l'affûtage
      if ((charge >= 3 || (prepa && charge >= 2)) && j < len - 1) { c.phase = 'Semaine légère'; c.ratio = 0.65; charge = 0; continue; }
      c.phase = j < base ? 'Fondamentale' : j < len - pic ? 'Spécifique' : 'Pré-compétition';
      if (prepa) c.ratio = 0.85;
      charge++;
    }
    i = f;
  }
  return out;
}

// ---------- Volumes ----------
/** À côté de la course à pied, par défaut : deux séances de vélo de 45 min, sans natation. */
export const appointDe = (s: Saison) => s.appoint ?? { velo: 2, min: 45, nage: false };
const HAUSSE: Volume = { bike: 1.08, run: 1.08, swim: 1.1 }, DEPART: Volume = { bike: 1.5, run: 8, swim: 1 };
function cible(c: Case, base: Volume, tri: boolean, s: Saison): Volume {
  const t = typeDe(c.but), f = c.but.format;
  // triathlon : la course à pied ne prend pas plus d'un gros tiers des heures, le vélo a besoin du reste
  if (t.genre === 'tri') return { bike: Math.max(FORMAT_MIN[f].bikeH * 1.2, base.bike), run: Math.min(Math.max(12, s.heures * 0.36 * vRun(s)), Math.max(TRI_VOLUME[f].runKm, Math.min(base.run, TRI_VOLUME[f].runKm * 1.4))), swim: Math.max(TRI_VOLUME[f].swimKm, base.swim) };
  if (t.genre === 'run') return { run: Math.max(CAP_KM[f] ?? 30, f === 'MARATHON' ? Math.min(70, base.run * 1.15) : 0, base.run), bike: (appointDe(s).velo * appointDe(s).min) / 60, swim: appointDe(s).nage ? Math.max(tri ? 1.5 : 0, base.swim) : 0 };
  return { bike: Math.max(FORMAT_MIN[f].bikeH, base.bike), run: Math.max(tri ? 12 : 0, Math.min(base.run, 25)), swim: Math.max(tri ? 1.5 : 0, base.swim * 0.7) };
}
const heuresDe = (v: Volume, s: Saison) => v.bike + v.run / vRun(s) + v.swim / vSwim(s);
/** Dans la limite d'heures : on rogne d'abord les sports qui ne sont pas l'objectif, puis tout. */
function borne(v: Volume, s: Saison, genre: Type['genre']): Volume {
  const r = { ...v };
  const sup: Sport[] = genre === 'run' ? ['bike', 'swim'] : genre === 'bike' ? ['swim', 'run'] : [];
  for (const k of sup) {
    const trop = heuresDe(r, s) - s.heures, v1 = k === 'bike' ? 1 : k === 'run' ? vRun(s) : vSwim(s);
    if (trop > 0) r[k] = Math.max(Math.min(r[k], DEPART[k]), r[k] - trop * v1);
  }
  const p = Math.min(1, s.heures / Math.max(0.1, heuresDe(r, s)));
  return { bike: r.bike * p, run: r.run * p, swim: r.swim * p };
}

// ---------- Séances ----------
interface Projet { x: GoalSession; sport: Sport; min: number; dur: boolean; long: boolean; /** enchaîné : même jour que la sortie longue à vélo */ colle?: boolean }
const allure = (v: number) => pace(v, 100);
export const hms = (min: number) => { const x = Math.round(min); return x >= 60 ? `${Math.floor(x / 60)} h ${String(x % 60).padStart(2, '0')}` : `${x} min`; };
const cinq = (m: number) => Math.round(m / 5) * 5;
const duree = (x: GoalSession) => x.steps.reduce((t, y) => t + y.durationS, 0) / 60;

/**
 * Temps attendu à une course à pied : le chrono (ou la VMA), allongé selon les kilomètres par semaine,
 * avec un progrès prudent de 0,15 % par semaine d'entraînement, 3 % au plus.
 */
function attendu(e: Epreuve, s: Saison, kmSem: number, semaines: number): number {
  const c = s.chrono ?? { km: 10, min: (10 / (s.vma * 0.88)) * 60 };
  return temps(c, typeDe(e).km!, kmSem) * (1 - Math.min(0.03, 0.0015 * Math.max(0, semaines)));
}
interface Cap { v: number; nom: string; km: number }
/** Allure de course à travailler. Un temps visé trop ambitieux est ramené à 3 % sous ce qui est attendu. */
function allureDe(e: Epreuve, s: Saison, et: Etat): Cap {
  const t = typeDe(e), vma = vmaDuMoment(s);
  if (t.genre === 'bike') return { v: vma * 0.8, nom: '10 km', km: 10 };
  const att = et.estim[e.id] ?? (t.km! / (vma * (t.vma / 100))) * 60;
  if (t.genre === 'run') return { v: (t.km! / Math.max(e.vise ?? att, att * 0.97)) * 60, nom: t.court, km: t.km! };
  return { v: vma * (t.vma / 100), nom: t.court, km: t.km! };
}
function jourJ(e: Epreuve, id: string, s: Saison, cap: Cap): GoalSession {
  const t = typeDe(e), f = FORMATS.find((x) => x.id === e.format);
  const min = (f?.defaultTimeMin ?? 0) + (t.genre === 'bike' ? 0 : (t.km! / cap.v) * 60) + (TRI_VOLUME[e.format] ? TRI_VOLUME[e.format].swimRaceKm / vSwim(s) * 60 : 0);
  const note = { A: 'Ton grand objectif. Tu arrives reposé : pars prudemment, et profite.', B: 'Un objectif important : donne ce que tu as, le plan prévoit la récupération.', C: 'Une course de préparation : fais-la comme une séance dure, sans chercher le record, et note ce qui a marché.' }[e.prio];
  const plan = t.genre === 'run' ? ` Allure conseillée : ${allure(cap.v)}, soit ${hms(min)}. Retiens-toi au premier ${t.km! > 30 ? 'tiers' : 'quart'}.` : '';
  return { id, name: `🏁 ${e.nom}`, sport: 'race', prio: e.prio, note: note + plan, steps: [{ label: t.court, durationS: Math.round(min) * 60, from: 0, to: 0 }] };
}

interface Etat { v: Volume; longRun: number; longBike: number; dimancheDur: boolean; estim: Record<string, number>; /** plus gros total d'heures déjà atteint */ pic: number }
function composer(c: Case, wi: number, sel: string, s: Saison, v: Volume, et: Etat): GoalWeek {
  const t = typeDe(c.but), genre = t.genre, tri = genre === 'tri', monte = /Fond|Spéc|Pré/.test(c.phase), k = c.k;
  const course = c.courses[c.courses.length - 1], rd = course ? jours(c.lundi, course.date) : -1;
  let no = 0;
  const id = () => `s${wi}-${sel}-${no++}`;
  const liste: Projet[] = [], vma = vmaDuMoment(s), css = cssDuMoment(s), cap = allureDe(c.but, s, et);
  const run = c.apres && typeDe(c.apres).longRun >= 100 ? 0 : v.run; // après un marathon ou un L : une semaine sans courir
  const nb: Volume = { run: run < 3 ? 0 : run < 12 ? 1 : run < 25 ? 2 : run < 42 ? 3 : run < 50 ? 4 : run < 68 ? 5 : 6, bike: v.bike < 0.5 ? 0 : v.bike < 1.25 ? 1 : v.bike < 3.25 ? 2 : v.bike < 6 ? 3 : v.bike < 9 ? 4 : 5, swim: v.swim < 0.5 ? 0 : v.swim < 2 ? 1 : v.swim < 4.5 ? 2 : 3 };
  // semaine allégée d'un gros coureur : on raccourcit les sorties, on n'en supprime pas
  if (genre === 'run' && nb.run === 3 && run >= 30 && !monte) nb.run = 4;
  const ap = appointDe(s);
  if (genre === 'run') {
    nb.run = Math.min(nb.run, s.jours.length);
    nb.bike = c.phase === 'Course' ? Math.min(1, ap.velo) : ap.velo;
    if (!ap.nage) nb.swim = 0;
  }
  if (tri && c.phase === 'Récupération') nb.swim = Math.max(1, nb.swim); // l'eau d'abord : elle ménage les jambes
  const place = s.jours.length + (genre === 'run' && ap.velo > 1 ? Math.min(2, s.jours.length - 1) : tri ? Math.min(3, s.jours.length - 1) : 1) - c.courses.length;
  while (nb.run + nb.bike + nb.swim > place) { const plus = SPORTS.reduce((a, b) => (nb[b] - (b === (genre === 'run' ? 'run' : 'bike') ? 0.5 : 0) > nb[a] - (a === (genre === 'run' ? 'run' : 'bike') ? 0.5 : 0) ? b : a)); nb[plus]--; }

  if (c.phase === 'Course') {
    // chaque sport une fois, court et facile, puis on réveille les jambes la veille
    if (nb.run) liste.push({ x: footing(id(), cinq(Math.min(40, Math.max(25, (run / vRun(s)) * 60 * 0.6))), vma, true), sport: 'run', min: 35, dur: false, long: false });
    if (nb.bike) liste.push({ x: build('endurance', id(), cinq(Math.min(60, Math.max(30, v.bike * 30))), 70, 0), sport: 'bike', min: 45, dur: false, long: false });
    if (nb.swim) liste.push({ x: nage('technique', id(), 1, css, 0, wi, false), sport: 'swim', min: 20, dur: false, long: false });
  } else {
    // --- course à pied
    if (nb.run) {
      const tot = (run / vRun(s)) * 60;
      const longue = !c.courses.length && c.phase !== 'Récupération' && nb.run >= 2;
      const part = nb.run < 3 ? 0.6 : cap.km > 30 && genre === 'run' ? (nb.run >= 5 ? 0.45 : 0.5) : nb.run === 3 ? 0.45 : 0.38; // marathon : la sortie longue fait la moitié du volume, comme dans les plans étudiés
      let l = longue ? Math.min(t.longRun, tot * part, monte ? Math.max(45, et.longRun + 12) : et.longRun * 0.7) : 0;
      l = l ? Math.max(30, cinq(l)) : 0;
      if (monte && l) et.longRun = Math.max(et.longRun, l);
      const reste = nb.run - (l ? 1 : 0), autre = reste ? Math.min(c.phase === 'Récupération' ? 45 : 75, Math.max(25, cinq((tot - l) / reste))) : 0;
      // course longue : une sortie sur deux à allure course, puis chaque semaine à l'approche ; sinon facile ou progressive
      const vise = genre === 'run' && cap.km > 15, sorte = !monte || c.phase === 'Fondamentale' ? (monte && wi % 2 ? 'progressive' : 'facile') : vise && (/Pré/.test(c.phase) || wi % 2 === 0) ? 'allure' : wi % 2 ? 'facile' : 'progressive';
      if (l) liste.push({ x: sortieLongue(id(), l, vma, sorte, /Pré/.test(c.phase) ? 0.4 : 0.28, cap), sport: 'run', min: l, dur: false, long: true });
      const loin = cap.km > 15, menuPied: Qualite[] = c.phase === 'Affûtage' ? ['allure'] : c.phase === 'Fondamentale' ? ['cotes', 'seuil', 'trente', 'fartlek']
        : /Pré/.test(c.phase) ? (loin ? ['allure', 'seuil'] : ['allure', 'vo2']) : loin ? ['seuil', 'vo2', 'allure', 'tempo'] : ['vo2', 'seuil', 'trente', 'allure'];
      const q = c.courses.length || c.phase === 'Récupération' || c.phase === 'Semaine légère' || autre < 35 || nb.run < 2 ? null : menuPied[wi % menuPied.length];
      // les footings ne se ressemblent pas : un plus court, un plus long, des lignes droites sur l'un d'eux
      const poidsF = reste - (q ? 1 : 0) >= 2 ? [0.8, 1.2, 1, 0.8, 1] : [1];
      for (let i = 0; i < reste; i++) {
        const dur = i === 0 && !!q, j = i - (q ? 1 : 0), min = dur ? autre : Math.min(75, Math.max(25, cinq(autre * (poidsF[j] ?? 1))));
        const x = dur ? qualite(q!, id(), min, vma, c.phase === 'Affûtage' ? 0.1 : k, cap) : footing(id(), min, vma, j === 0 && c.phase !== 'Récupération');
        liste.push({ x, sport: 'run', min, dur, long: false });
      }
    }
    // --- vélo
    if (nb.bike) {
      const tot = genre === 'run' ? nb.bike * ap.min * (c.phase === 'Affûtage' ? Math.max(0.6, c.ratio) : 1) : v.bike * 60, f = FORMATS.find((x) => x.id === c.but.format), race = f ? f.sustainablePct - (tri ? 4 : 0) : 75;
      const longue = genre !== 'run' && nb.bike >= 2 && !c.courses.length && c.phase !== 'Récupération';
      let l = longue ? Math.min(t.longBike, tot * (nb.bike >= 4 ? 0.45 : nb.bike === 3 ? 0.55 : 0.65), monte ? Math.max(75, et.longBike + 20) : et.longBike * 0.7) : 0;
      l = l ? Math.max(45, cinq(l)) : 0;
      if (monte && l) et.longBike = Math.max(et.longBike, l);
      const reste = nb.bike - (l ? 1 : 0), autre = reste ? Math.min(120, Math.max(30, cinq((tot - l) / reste))) : 0;
      if (l) liste.push({ x: veloLong(id(), l, race, k, monte && c.phase !== 'Fondamentale'), sport: 'bike', min: l, dur: false, long: true });
      const court = !!f && f.defaultTimeMin <= 80;
      const tourne = (l: (Velo | 'allure')[], plus = 0) => l[(wi + plus) % l.length];
      const menu: (Velo | 'allure' | 'test')[] = c.courses.length || c.phase === 'Récupération' ? [] : c.phase === 'Semaine légère' ? ['test'] : c.phase === 'Affûtage' ? (genre === 'run' ? [] : ['allure'])
        : genre === 'run' ? (c.phase === 'Fondamentale' ? [tourne(['sweetspot', 'force', 'tempo'])] : []) // ensuite, les jambes vont à la course
          : c.phase === 'Fondamentale' ? [tourne(['force', 'sweetspot', 'trente', 'tempo']), tourne(['tempo', 'force', 'sweetspot'])]
            : court ? [tourne(['seuil', 'pma', 'dessus', 'trente']), tourne(['allure', 'seuil', 'sweetspot'])] : [tourne(['seuil', 'dessus', 'allure', 'pma']), tourne(['sweetspot', 'allure', 'tempo'])];
      const nq = nb.bike < 2 ? 0 : genre !== 'run' && nb.bike >= 4 ? 2 : 1;
      for (let i = 0; i < reste; i++) {
        const q = i < nq ? menu[i] : undefined;
        const kk = c.phase === 'Affûtage' ? 0.3 : k, x: GoalSession = q && q !== 'allure' && q !== 'test' ? velo(q, id(), autre, kk) : build(q ?? (c.phase === 'Récupération' ? 'recup' : 'endurance'), id(), autre, race, kk);
        const ecart = autre * 60 - duree(x) * 60, fin = x.steps[x.steps.length - 1];
        if (!x.test && Math.abs(ecart) <= 240 && fin.durationS + ecart >= 180) x.steps[x.steps.length - 1] = { ...fin, durationS: fin.durationS + ecart }; // compte rond
        liste.push({ x, sport: 'bike', min: duree(x), dur: !!q, long: false });
      }
      if (tri && l && nb.run && (/Spéc|Pré/.test(c.phase) || (c.phase === 'Fondamentale' && wi % 2 === 0))) { const m = 10 + cinq(k * 10); liste.push({ x: enchaine(id(), m, vma, cap), sport: 'run', min: m, dur: false, long: false, colle: true }); }
    }
    // --- natation
    if (nb.swim) {
      const km = Math.max(0.8, Math.round((v.swim / nb.swim) * 10) / 10), dures = liste.filter((p) => p.dur).length;
      const css2: Nage = tri && dures < 3 ? 'css' : 'endurance';
      const menuEau: Nage[] = c.courses.length || c.phase === 'Récupération' ? ['technique', 'endurance', 'technique'] : c.phase === 'Semaine légère' ? [tri ? 'test' : 'technique', 'technique', 'endurance']
        : c.phase === 'Affûtage' ? [css2, 'technique', 'technique'] : c.phase === 'Fondamentale' ? (nb.swim > 1 ? ['technique', css2, 'endurance'] : [wi % 2 ? css2 : 'technique']) : nb.swim > 1 ? [css2, tri ? 'course' : 'technique', 'technique'] : [wi % 2 && tri ? 'course' : css2];
      for (const [i, q] of menuEau.slice(0, nb.swim).entries()) {
        const x = nage(q, id(), km, css, c.phase === 'Affûtage' ? 0 : k, wi + i, tri && c.but.format !== 'S' && k > 0.5 && ['05', '06', '07', '08', '09'].includes(c.lundi.slice(5, 7)));
        liste.push({ x, sport: 'swim', min: duree(x), dur: q === 'css', long: false });
      }
    }
  }

  // --- quel jour ? la moins mauvaise place, en commençant par les séances qui comptent
  const pose: (Projet & { j: number })[] = [];
  const poids = (p: Projet) => (p.long ? 3000 : p.dur ? 2000 : 0) + p.min;
  const gros = (p: Projet) => p.long || (p.dur && p.sport !== 'swim');
  const libres = s.jours.filter((j) => !c.courses.some((e) => jours(c.lundi, e.date) === j) && (c.phase !== 'Course' || j < rd - 1));
  for (const p of liste.filter((x) => !x.colle).sort((a, b) => poids(b) - poids(a))) {
    const cout = (j: number) => {
      const la = pose.filter((x) => x.j === j), pris = new Set(pose.map((x) => x.j));
      let n = la.some((x) => x.sport === p.sport) ? 60 : 0;
      if (la.length) n += (p.sport === 'swim' || la.every((x) => x.sport === 'swim') ? 3 : 9) + (la.length > 1 ? 40 : 0) + (la.reduce((a, x) => a + x.min, p.min) > 150 ? 15 : 0);
      else if (pris.size >= 6) n += 45; // un jour de repos au moins
      if (gros(p)) {
        if (la.some(gros)) n += 40;
        for (const x of pose.filter(gros)) if (Math.abs(x.j - j) === 1) n += x.long && p.long ? 2 : 10;
        if (j === 0 && et.dimancheDur) n += 6;
        for (const e of c.courses) { const d = jours(c.lundi, e.date) - j; if (d === 1 || d === 2) n += 100; if (d < 0 && d > -3) n += 50; }
      } else for (const e of c.courses) if (jours(c.lundi, e.date) - j === 1) n += 12;
      if (j === 0 && et.dimancheDur && p.sport === 'run') n += 8;
      if (p.long) n += j === (p.sport === 'run' ? 6 : 5) ? -8 : j >= 5 ? -5 : 0;
      return n + j * 0.01;
    };
    if (!libres.length) break;
    const j = libres.reduce((a, b) => (cout(b) < cout(a) ? b : a));
    if (cout(j) < 55) pose.push({ ...p, j });
  }
  for (const p of liste.filter((x) => x.colle)) { const l = pose.find((x) => x.sport === 'bike' && x.long); if (l) pose.push({ ...p, j: l.j }); }
  if (c.phase === 'Course' && rd > 0) pose.push(genre === 'run'
    ? { x: runSession('activation', id(), 20, s.vma, k, t.vma), sport: 'run', min: 20, dur: false, long: false, j: rd - 1 }
    : { x: build('activation', id(), 30, 90, 0), sport: 'bike', min: 30, dur: false, long: false, j: rd - 1 });
  et.dimancheDur = pose.some((p) => p.j === 6 && gros(p)) || rd === 6;
  const sessions: GoalSession[] = [...pose.map((p) => ({ ...p.x, day: p.j, ...(p.dur ? { dure: true } : {}) })), ...c.courses.map((e) => ({ ...jourJ(e, id(), s, allureDe(e, s, et)), day: jours(c.lundi, e.date) }))];
  // renforcement : une fois par semaine en construction, un jour de séance dure ou facile, jamais la veille d'une grosse séance ni d'une course
  if (monte && !c.courses.length) {
    const cout = (j: number) => (pose.some((p) => p.j === j + 1 && gros(p)) ? 10 : 0) + (pose.some((p) => p.j === j && p.long) ? 10 : 0) + (pose.some((p) => p.j === j) ? 0 : 6) + pose.filter((p) => p.j === j).length;
    sessions.push({ ...renfo(id(), wi), day: libres.reduce((a, b) => (cout(b) < cout(a) ? b : a)) });
  }
  sessions.sort((a, b) => a.day! - b.day!);
  return semaine(c, sessions);
}
function semaine(c: Pick<Case, 'phase' | 'lundi' | 'but'>, sessions: GoalSession[]): GoalWeek {
  const som = (f: (x: GoalSession) => boolean) => sessions.filter(f).reduce((t, x) => t + duree(x), 0);
  const nage = sessions.filter((x) => x.sport === 'swim').reduce((t, x) => t + (x.km ?? 0), 0);
  return { phase: c.phase, vers: `${c.but.nom} (${c.but.prio})`, startDate: c.lundi, sessions, hours: Math.round((som((x) => !x.sport) / 60) * 10) / 10, runMin: som((x) => x.sport === 'run') || undefined, swimMin: som((x) => x.sport === 'swim') || undefined, swimKm: Math.round(nage * 10) / 10 || undefined };
}

/**
 * Crée le plan, ou recalcule la suite en gardant les semaines passées et ce qui est déjà coché.
 * Rien à préparer (toutes les épreuves sont passées) : renvoie null.
 */
export function planSaison(s0: Saison, actes: Acte[], avant: { plan: GoalPlan; prog: PlanProgress } | null, now = new Date()): { plan: GoalPlan; prog: PlanProgress } | null {
  const ce = lundiDe(now), auj = (now.getDay() + 6) % 7, today = cle(now);
  const vieux = avant?.plan.saison?.origine ? avant : null;
  const reste = s0.jours.some((j) => j >= auj) || s0.epreuves.some((e) => e.date >= today && e.date < plusJours(ce, 7));
  const origine = vieux?.plan.saison!.origine ?? (reste ? ce : plusJours(ce, 7));
  const s: Saison = { ...s0, origine, recale: ce };
  const cases = trame(s.epreuves, origine), de = Math.max(0, Math.round(jours(origine, ce) / 7));
  if (de >= cases.length || !s.epreuves.some((e) => e.date >= today)) return null;
  const done = vieux?.prog.done ?? [], n0 = niveau(s, actes, ce < origine ? origine : ce, vieux?.plan, done);
  const futurs = s.epreuves.filter((e) => e.date >= today), tri = futurs.some((e) => typeDe(e).genre === 'tri');
  const base: Volume = { bike: n0.bike, run: n0.run, swim: n0.swim };
  const et: Etat = { v: { ...base }, longRun: Math.max(40, n0.longRun), longBike: Math.max(60, n0.longBike), dimancheDur: false, estim: {}, pic: heuresDe(base, s) };
  for (const e of futurs) if (typeDe(e).genre === 'run') {
    const sem = jours(ce, e.date) / 7, but = CAP_KM[e.format] ?? 30;
    et.estim[e.id] = attendu(e, s, Math.max(base.run, Math.min(but, Math.max(8, base.run) * 1.08 ** (sem * 0.6))), sem);
  }
  const sel = Math.floor(now.getTime() / 1000).toString(36);
  const neuves = cases.slice(de).map((c, i) => {
    if (/Fond|Spéc|Pré/.test(c.phase)) {
      // après un marathon, les heures libérées par la course vont au vélo : la charge totale, elle, ne dépasse pas ce qui a déjà été tenu
      const but = cible(c, base, tri, s), hausse = (k: Sport) => (k === 'bike' && heuresDe(et.v, s) < et.pic * 0.92 ? 1.3 : HAUSSE[k]);
      for (const k of SPORTS) if (but[k] > 0) et.v[k] = but[k] > et.v[k] ? Math.min(but[k], Math.max(et.v[k] * (i ? hausse(k) : 1), Math.min(DEPART[k], but[k]))) : Math.max(but[k], et.v[k] * (k === 'run' && typeDe(c.but).genre === 'tri' ? 0.6 : 0.85)); // vers un triathlon, les kilomètres en trop laissent vite la place au vélo
      et.v = borne(et.v, s, typeDe(c.but).genre);
      et.pic = Math.max(et.pic, heuresDe(et.v, s));
    }
    const b = borne(et.v, s, typeDe(c.but).genre);
    return composer(c, de + i, sel, s, { bike: b.bike * c.ratio, run: b.run * c.ratio, swim: b.swim * c.ratio }, et);
  });
  const weeks: GoalWeek[] = Array.from({ length: de }, (_, i) => vieux?.plan.weeks[i] ?? semaine(cases[i], []));
  const coche = done.filter((k) => Number(k.split('-')[0]) < de);
  if (ce >= origine) {
    // semaine entamée : ce qui est passé ou déjà fait reste, le reste est neuf
    const ici = vieux?.plan.weeks[de], garde = (ici?.sessions ?? []).map((x, i) => ({ x, fait: done.includes(`${de}-${i}`) })).filter(({ x, fait }) => x.sport !== 'race' && (fait || (x.day ?? 0) < auj));
    const doublon = (x: GoalSession) => garde.some((g) => g.fait && g.x.day === x.day && g.x.sport === x.sport);
    const fini = (ici?.sessions ?? []).flatMap((x, i) => (x.sport === 'race' && done.includes(`${de}-${i}`) ? [x.name] : []));
    const suite = neuves[0].sessions.filter((x) => x.sport === 'race' || (x.day! >= auj && !doublon(x)));
    neuves[0] = semaine(cases[de], [...garde.map((g) => g.x), ...suite]);
    neuves[0].sessions.forEach((x, i) => { if (garde[i]?.fait || (x.sport === 'race' && fini.includes(x.name))) coche.push(`${de}-${i}`); });
  }
  weeks.push(...neuves);
  // pas de temps annoncé quand les sorties longues restent trop courtes pour l'épreuve : il serait trompeur
  for (const e of futurs) {
    const max = Math.max(0, ...weeks.filter((w) => w.startDate < e.date).flatMap((w) => w.sessions).filter((x) => x.sport === 'run').map(duree));
    if (typeDe(e).longRun >= 100 && max < typeDe(e).longRun * 0.75) delete et.estim[e.id];
  }
  const grands = futurs.filter((e) => e.prio === 'A');
  return {
    plan: {
      id: 'goal', name: 'Ma saison', saison: s, estim: et.estim, weeks, input: { raceDate: s.epreuves.map((e) => e.date).sort().pop()! },
      description: `Préparation de ${(grands.length ? grands : futurs).map((e) => e.nom).join(' et ')}.`,
    },
    prog: { planId: 'goal', startedAt: vieux?.prog.startedAt ?? now.toISOString(), done: coche, adj: vieux?.prog.adj, mot: undefined },
  };
}

/** Prochaine épreuve qui guide le plan : la première A ou B à venir, sinon la première C. */
export function prochainBut(eps: Epreuve[], now = new Date()): Epreuve | null {
  const l = eps.filter((e) => e.date >= cle(now)).sort((a, b) => a.date.localeCompare(b.date));
  return l.find((e) => e.prio !== 'C') ?? l[0] ?? null;
}
/** Une course C prépare la première A ou B qui la suit. */
export const sertA = (e: Epreuve, eps: Epreuve[]) => (e.prio !== 'C' ? null : eps.filter((x) => x.prio !== 'C' && x.date > e.date).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null);

/** Ce qu'il vaut mieux savoir avant de se lancer. */
export function alertes(g: GoalPlan): string[] {
  const s = g.saison;
  if (!s) return [];
  const out: string[] = [], eps = [...s.epreuves].filter((e) => e.date >= s.recale!).sort((a, b) => a.date.localeCompare(b.date));
  for (const e of eps.filter((x) => x.prio !== 'C')) {
    const t = typeDe(e), max = (sport: 'run' | undefined) => Math.max(0, ...g.weeks.filter((w) => w.startDate < e.date).flatMap((w) => w.sessions).filter((x) => x.sport === sport).map(duree));
    if (t.genre !== 'bike' && t.longRun >= 100 && max('run') < t.longRun * 0.75) out.push(`${e.nom} : avec ton volume actuel, ta plus longue sortie à pied n’ira qu’à ${fmt(max('run'))}. Vise de finir, pas un temps.`);
    if (t.genre !== 'run' && max(undefined) < t.longBike * 0.7) out.push(`${e.nom} : ta plus longue sortie à vélo n’ira qu’à ${fmt(max(undefined))}. Plus d’heures par semaine aideraient.`);
  }
  for (const e of eps) { const x = g.estim?.[e.id]; if (x && e.vise && e.vise < x * 0.97) out.push(`${e.nom} : ${hms(e.vise)}, c’est trop rapide pour l’instant. Le plan vise ${hms(x * 0.97)}, et se recalera avec un nouveau chrono.`); }
  eps.forEach((e, i) => {
    const p = eps[i - 1], r = p ? typeDe(p).recup * 7 : 0;
    if (p && r && jours(p.date, e.date) <= r) out.push(`${e.nom} arrive ${jours(p.date, e.date)} jours après ${p.nom} : tu n’auras pas fini de récupérer.`);
  });
  return out;
}

/** Coche ce que l'historique montre comme fait : même jour, même sport, au moins 60 % de la durée. */
export function cocher(g: GoalPlan, prog: PlanProgress, actes: Acte[]): string[] {
  const done = [...prog.done];
  g.weeks.forEach((w, wi) => {
    const pris = new Set<Acte>();
    w.sessions.forEach((x, i) => {
      const key = `${wi}-${i}`, jour = plusJours(w.startDate, x.day ?? i);
      const a = actes.find((y) => !pris.has(y) && y.debut.slice(0, 10) === jour && (x.sport === 'race' ? y.min >= duree(x) * 0.25 : (y.sport as string) === (x.sport ?? 'bike') && y.min >= duree(x) * 0.6));
      if (!a) return;
      pris.add(a);
      if (!done.includes(key) && !x.pasFaite) done.push(key);
    });
  });
  return done;
}
/** Part de la semaine d'avant réellement faite (en temps), ou null si le plan ne la couvrait pas. */
export function partFaite(g: GoalPlan, done: string[], now = new Date()): number | null {
  const wi = g.weeks.findIndex((w) => w.startDate === plusJours(lundiDe(now), -7)), l = g.weeks[wi]?.sessions.filter((x) => x.sport !== 'race') ?? [];
  if (!l.length) return null;
  return Math.round((g.weeks[wi].sessions.reduce((t, x, i) => t + (x.sport !== 'race' && done.includes(`${wi}-${i}`) ? duree(x) : 0), 0) / l.reduce((t, x) => t + duree(x), 0)) * 100);
}

/** Courses A, B et C du calendrier Intervals.icu. Le format se devine au nom et à la distance : à vérifier par la personne. */
export function epreuvesIcu(evs: IcuEvent[]): Epreuve[] {
  return evs.filter((e) => /^RACE_[ABC]$/.test(e.category ?? '')).map((e) => {
    const n = (e.name ?? '').toLowerCase(), km = (e.distance ?? 0) / 1000;
    const tri = /tri|iron|70\.3|half/.test(n) || /Triathlon/i.test(e.type ?? '');
    const format = tri ? (/70\.3|half|\bl\b/.test(n) ? 'L_70_3' : /iron|full|\bxxl\b/.test(n) ? 'FULL' : /\bs\b|sprint/.test(n) ? 'S' : 'M')
      : /Ride/.test(e.type ?? '') ? (km > 165 ? 'CYCLO_L' : km > 125 ? 'CYCLO_M' : 'CYCLO_S')
        : /semi/.test(n) || (km > 15 && km < 30) ? 'SEMI' : /marathon/.test(n) || km >= 30 ? 'MARATHON' : '10K';
    return { id: `icu-${e.id}`, nom: e.name?.trim() || 'Course', date: e.start_date_local.slice(0, 10), format, prio: e.category!.slice(-1) as Prio };
  });
}

/** Ressenti après une séance dure à pied ou dans l'eau : les allures de la suite bougent un peu, trop dur deux fois plus que trop facile. */
export function ressentir(s: Saison, sport: 'run' | 'swim', avis: 'facile' | 'bien' | 'dur'): Saison {
  const n = Math.max(-6, Math.min(3, (s.adj?.[sport] ?? 0) + (avis === 'dur' ? -2 : avis === 'facile' ? 1 : 0)));
  return { ...s, adj: { ...s.adj, [sport]: n } };
}
export const DISTANCES: Record<string, number> = { '5': 5, '10': 10, '21.1': 21.1, '42.2': 42.2 };
/** « 48:30 », « 1:45:00 » ou « 3h45 » → minutes. */
export function lireTemps(v: string): number | undefined {
  const h = /^(\d{1,2})\s*h\s*(\d{0,2})$/i.exec(v.trim());
  if (h) return Number(h[1]) * 60 + Number(h[2] || 0);
  const p = v.trim().split(':').map(Number);
  if (p.some((x) => !Number.isFinite(x)) || p.length < 2 || p.length > 3) return undefined;
  return p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] + p[1] / 60;
}
export const ecrireTemps = (min?: number) => { if (!min) return ''; const s = Math.round(min * 60), h = Math.floor(s / 3600), r = `${String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`; return h ? `${h}:${r}` : r; };

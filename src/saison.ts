// Plan de saison : plusieurs épreuves classées A, B ou C, et une préparation qui part de ce que la personne a vraiment fait.
// A : on prépare la saison pour elle, on arrive reposé. B : on s'allège un peu avant. C : elle remplace une séance dure.
// Règles seulement, sans réseau ni page : tout se teste à part.
import { build, FORMATS, fmt, pace, runSession, swimSession, swimWeek, type GoalPlan, type GoalSession, type GoalWeek, type Kind } from './goalplan';
import { FORMAT_MIN, TRI_VOLUME } from './goalfit';
import { lundiDe, plusJours, type IcuEvent } from './icuplan';
import type { PlanProgress } from './workout';

export type Prio = 'A' | 'B' | 'C';
export type Sport = 'bike' | 'run' | 'swim';
export interface Epreuve { id: string; nom: string; date: string; format: string; prio: Prio }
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
  /** volume d'avant le plan, saisi quand l'historique ne le voit pas */
  saisie?: Partial<Volume>;
  /** premier lundi du plan ; les phases sont comptées à partir de là */
  origine?: string;
  /** dernière semaine recalculée */
  recale?: string;
}
const vRun = (s: Saison) => s.vma * 0.68, vSwim = (s: Saison) => 360 / (s.css + 12); // km/h à allure facile, pauses comprises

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
const HAUSSE: Volume = { bike: 1.08, run: 1.08, swim: 1.1 }, DEPART: Volume = { bike: 1.5, run: 8, swim: 1 };
function cible(c: Case, base: Volume, tri: boolean): Volume {
  const t = typeDe(c.but), f = c.but.format;
  if (t.genre === 'tri') return { bike: Math.max(FORMAT_MIN[f].bikeH * 1.2, base.bike), run: Math.max(TRI_VOLUME[f].runKm, Math.min(base.run, TRI_VOLUME[f].runKm * 1.4)), swim: Math.max(TRI_VOLUME[f].swimKm, base.swim) };
  // course à pied : le vélo et la nage s'entretiennent, surtout si un triathlon suit
  if (t.genre === 'run') return { run: Math.max(CAP_KM[f] ?? 30, base.run), bike: Math.max(tri ? 2.5 : 1.5, base.bike), swim: Math.max(tri ? 1.5 : 0, base.swim) };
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
const cinq = (m: number) => Math.round(m / 5) * 5;
const duree = (x: GoalSession) => x.steps.reduce((t, y) => t + y.durationS, 0) / 60;

type Pied = 'footing' | 'longue' | 'seuil' | 'vma' | 'allure';
function pied(kind: Pied, id: string, min: number, s: Saison, e: Epreuve, phase: string): GoalSession {
  const f = pace(s.vma, 68), t = typeDe(e), a = pace(s.vma, t.vma), quoi = `allure ${t.court}`;
  const mk = (nom: string, note: string): GoalSession => ({ id, name: `🏃 ${nom}`, sport: 'run', note, km: Math.round((min / 60) * vRun(s) * 10) / 10, steps: [{ label: 'Course à pied', durationS: min * 60, from: 0, to: 0 }] });
  const bloc = (l: number, rec: number, max: number) => { const place = Math.max(l, min - 25), n = Math.min(max, Math.max(1, Math.floor(place / (l + rec)))); return n; };
  if (kind === 'longue') {
    const vite = t.genre === 'run' && t.km! > 15 && /Spécifique|Pré/.test(phase) && min >= 80 ? cinq(min * (/Pré/.test(phase) ? 0.35 : 0.25)) : 0;
    return vite ? mk(`Sortie longue ${fmt(min)}, dont ${vite} min à ${quoi}`, `${min - vite - 10} min faciles à ${f}, puis ${vite} min à ${a}, et 10 min au calme. Bois et mange comme le jour de la course.`)
      : mk(`Sortie longue ${fmt(min)}`, `Tout facile, autour de ${f} : tu dois pouvoir parler.`);
  }
  if (kind === 'seuil') { const l = min >= 60 ? 8 : 6, n = bloc(l, 2, 4); return mk(`Seuil ${n} × ${l} min`, `15 min faciles, ${n} × ${l} min à ${pace(s.vma, 86)} avec 2 min trottinées entre, puis retour au calme jusqu’à ${fmt(min)}.`); }
  if (kind === 'vma') { const n = bloc(1, 1, 12); return mk(`VMA ${n} × 1 min`, `15 min faciles, ${n} × 1 min à ${pace(s.vma, 100)} avec 1 min trottinée entre, puis retour au calme jusqu’à ${fmt(min)}.`); }
  if (kind === 'allure') { const l = min >= 60 ? 12 : 8, n = bloc(l, 3, 3); return mk(`${quoi[0].toUpperCase()}${quoi.slice(1)} ${n} × ${l} min`, `15 min faciles, ${n} × ${l} min à ${a} avec 3 min trottinées entre, puis retour au calme jusqu’à ${fmt(min)}.`); }
  return mk(`Footing ${fmt(min)}`, `Facile, autour de ${f}.`);
}
function jourJ(e: Epreuve, id: string, s: Saison): GoalSession {
  const t = typeDe(e), f = FORMATS.find((x) => x.id === e.format);
  const min = (f?.defaultTimeMin ?? 0) + (t.genre === 'bike' ? 0 : (t.km! / (s.vma * (t.vma / 100))) * 60) + (TRI_VOLUME[e.format] ? TRI_VOLUME[e.format].swimRaceKm / vSwim(s) * 60 : 0);
  const note = { A: 'Ton grand objectif. Tu arrives reposé : pars prudemment, et profite.', B: 'Un objectif important : donne ce que tu as, le plan prévoit la récupération.', C: 'Une course de préparation : fais-la comme une séance dure, sans chercher le record, et note ce qui a marché.' }[e.prio];
  return { id, name: `🏁 ${e.nom}`, sport: 'race', prio: e.prio, note, steps: [{ label: t.court, durationS: Math.round(min) * 60, from: 0, to: 0 }] };
}

interface Etat { v: Volume; longRun: number; longBike: number; dimancheDur: boolean }
function composer(c: Case, wi: number, sel: string, s: Saison, v: Volume, et: Etat): GoalWeek {
  const t = typeDe(c.but), genre = t.genre, tri = genre === 'tri', monte = /Fond|Spéc|Pré/.test(c.phase), k = c.k;
  const course = c.courses[c.courses.length - 1], rd = course ? jours(c.lundi, course.date) : -1;
  let no = 0;
  const id = () => `s${wi}-${sel}-${no++}`;
  const liste: Projet[] = [];
  const run = c.apres && typeDe(c.apres).longRun >= 100 ? 0 : v.run; // après un marathon ou un L : une semaine sans courir
  const nb: Volume = { run: run < 3 ? 0 : run < 12 ? 1 : run < 25 ? 2 : run < 42 ? 3 : 4, bike: v.bike < 0.5 ? 0 : v.bike < 1.25 ? 1 : v.bike < 3.25 ? 2 : v.bike < 6 ? 3 : v.bike < 9 ? 4 : 5, swim: v.swim < 0.5 ? 0 : v.swim < 2 ? 1 : v.swim < 4.5 ? 2 : 3 };
  const place = s.jours.length + (tri ? Math.min(3, s.jours.length - 1) : 1) - c.courses.length;
  while (nb.run + nb.bike + nb.swim > place) { const plus = SPORTS.reduce((a, b) => (nb[b] - (b === (genre === 'run' ? 'run' : 'bike') ? 0.5 : 0) > nb[a] - (a === (genre === 'run' ? 'run' : 'bike') ? 0.5 : 0) ? b : a)); nb[plus]--; }

  if (c.phase === 'Course') {
    // chaque sport une fois, court et facile, puis on réveille les jambes la veille
    if (nb.run) liste.push({ x: pied('footing', id(), cinq(Math.min(40, Math.max(25, (run / vRun(s)) * 60 * 0.6))), s, c.but, c.phase), sport: 'run', min: 35, dur: false, long: false });
    if (nb.bike) liste.push({ x: build('endurance', id(), cinq(Math.min(60, Math.max(30, v.bike * 30))), 70, 0), sport: 'bike', min: 45, dur: false, long: false });
    if (nb.swim) liste.push({ x: { ...swimSession('technique', id(), 1, s.css, 0, false), km: 1 }, sport: 'swim', min: 20, dur: false, long: false });
  } else {
    // --- course à pied
    if (nb.run) {
      const tot = (run / vRun(s)) * 60;
      const longue = !c.courses.length && c.phase !== 'Récupération' && nb.run >= 2;
      const part = nb.run >= 4 ? 0.38 : nb.run === 3 ? 0.45 : 0.6;
      let l = longue ? Math.min(t.longRun, tot * part, monte ? Math.max(45, et.longRun + 12) : et.longRun * 0.7) : 0;
      l = l ? Math.max(30, cinq(l)) : 0;
      if (monte && l) et.longRun = Math.max(et.longRun, l);
      const reste = nb.run - (l ? 1 : 0), autre = reste ? Math.min(c.phase === 'Récupération' ? 45 : 75, Math.max(25, cinq((tot - l) / reste))) : 0;
      if (l) liste.push({ x: pied('longue', id(), l, s, c.but, c.phase), sport: 'run', min: l, dur: false, long: true });
      const q: Pied | null = c.courses.length || c.phase === 'Récupération' || c.phase === 'Semaine légère' || autre < 35 ? null
        : c.phase === 'Affûtage' || /Pré/.test(c.phase) ? 'allure' : c.phase === 'Fondamentale' ? (wi % 2 ? 'vma' : 'seuil') : wi % 2 ? 'allure' : 'seuil';
      for (let i = 0; i < reste; i++) { const dur = i === 0 && !!q && nb.run >= 2; liste.push({ x: pied(dur ? q! : 'footing', id(), autre, s, c.but, c.phase), sport: 'run', min: autre, dur, long: false }); }
    }
    // --- vélo
    if (nb.bike) {
      const tot = v.bike * 60, f = FORMATS.find((x) => x.id === c.but.format), race = f ? f.sustainablePct - (tri ? 4 : 0) : 75;
      const longue = genre !== 'run' && nb.bike >= 2 && !c.courses.length && c.phase !== 'Récupération';
      let l = longue ? Math.min(t.longBike, tot * (nb.bike >= 4 ? 0.4 : nb.bike === 3 ? 0.5 : 0.62), monte ? Math.max(75, et.longBike + 20) : et.longBike * 0.7) : 0;
      l = l ? Math.max(45, cinq(l)) : 0;
      if (monte && l) et.longBike = Math.max(et.longBike, l);
      const reste = nb.bike - (l ? 1 : 0), autre = reste ? Math.min(120, Math.max(30, cinq((tot - l) / reste))) : 0;
      if (l) liste.push({ x: build(c.phase === 'Fondamentale' || !monte ? 'endurance' : 'longue', id(), l, race, k), sport: 'bike', min: l, dur: false, long: true });
      const court = !!f && f.defaultTimeMin <= 80;
      const menu: Kind[] = c.courses.length || c.phase === 'Récupération' ? [] : c.phase === 'Semaine légère' ? ['test'] : c.phase === 'Affûtage' ? (genre === 'run' ? [] : ['allure'])
        : genre === 'run' ? (c.phase === 'Fondamentale' ? ['sweetspot'] : ['tempo'])
          : c.phase === 'Fondamentale' ? [(['force', 'tempo', 'sweetspot'] as Kind[])[wi % 3], 'tempo'] : c.phase === 'Spécifique' ? [wi % 2 ? 'seuil' : 'allure', court ? 'vo2' : 'sweetspot'] : ['allure', court ? 'vo2' : 'seuil'];
      const nq = nb.bike < 2 ? 0 : genre !== 'run' && nb.bike >= 4 ? 2 : 1;
      for (let i = 0; i < reste; i++) {
        const q = i < nq ? menu[i] : undefined;
        const x: GoalSession = build(q ?? (c.phase === 'Récupération' ? 'recup' : 'endurance'), id(), autre, race, c.phase === 'Affûtage' ? 0.3 : k);
        liste.push({ x, sport: 'bike', min: duree(x), dur: !!q, long: false });
      }
      if (tri && l && nb.run && /Spéc|Pré/.test(c.phase)) { const m = 10 + cinq(k * 10); liste.push({ x: { ...runSession('enchainement', id(), m, s.vma, k, t.vma), km: Math.round((m / 60) * vRun(s) * 10) / 10 }, sport: 'run', min: m, dur: false, long: false, colle: true }); }
    }
    // --- natation
    if (nb.swim) {
      const phase = c.courses.length ? 'Récupération' : c.phase === 'Fondamentale' ? (k < 0.3 ? 'Fondamentale 1' : 'Fondamentale 3') : c.phase === 'Spécifique' ? 'Spécifique 2' : c.phase === 'Semaine légère' ? 'Récupération' : c.phase;
      const km = Math.max(0.8, Math.round((v.swim / nb.swim) * 10) / 10);
      for (const q of swimWeek(phase).slice(0, nb.swim)) {
        const type = q === 'css' && (liste.filter((p) => p.dur).length >= 3 || !tri) ? 'endurance' : q;
        const x = swimSession(type, id(), km, s.css, k, c.but.format !== 'S' && k > 0.5 && tri);
        liste.push({ x: { ...x, km }, sport: 'swim', min: duree(x), dur: type === 'css', long: false });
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
  const sessions: GoalSession[] = [...pose.map((p) => ({ ...p.x, day: p.j })), ...c.courses.map((e) => ({ ...jourJ(e, id(), s), day: jours(c.lundi, e.date) }))];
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
  const et: Etat = { v: { ...base }, longRun: Math.max(40, n0.longRun), longBike: Math.max(60, n0.longBike), dimancheDur: false };
  const sel = Math.floor(now.getTime() / 1000).toString(36);
  const neuves = cases.slice(de).map((c, i) => {
    if (/Fond|Spéc|Pré/.test(c.phase)) {
      const but = cible(c, base, tri);
      for (const k of SPORTS) if (but[k] > 0) et.v[k] = but[k] > et.v[k] ? Math.min(but[k], Math.max(et.v[k] * (i ? HAUSSE[k] : 1), Math.min(DEPART[k], but[k]))) : Math.max(but[k], et.v[k] * 0.85);
      et.v = borne(et.v, s, typeDe(c.but).genre);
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
  const grands = futurs.filter((e) => e.prio === 'A');
  return {
    plan: {
      id: 'goal', name: 'Ma saison', saison: s, weeks, input: { raceDate: s.epreuves.map((e) => e.date).sort().pop()! },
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
      const a = actes.find((y) => !pris.has(y) && y.debut.slice(0, 10) === jour && (x.sport === 'race' ? y.min >= duree(x) * 0.25 : y.sport === (x.sport ?? 'bike') && y.min >= duree(x) * 0.6));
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

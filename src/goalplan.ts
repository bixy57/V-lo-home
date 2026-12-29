// Plans sur objectif : triathlon (partie vélo) et cyclosportive, avec un temps visé.
// Périodisation à la Friel, comme TriCoach : Fondamentale → Spécifique → Pré-compétition → Affûtage,
// avec une semaine allégée toutes les 4 semaines. Tout est calculé par des règles explicites.
import type { Step, Workout } from './workout';
import type { Saison } from './saison';
import { endurance, testFtp, type Choix } from './planfacile';
import { Level, Outlook, outlook, WeightPlan, weightAt, TRI_VOLUME, FORMAT_MIN, fmtPace100, Since, sinceOf, restartWeeks } from './goalfit';

export interface Format {
  id: string;
  label: string;
  group: 'Triathlon' | 'Cyclosportive';
  bikeKm: number;
  climbM: number; // dénivelé typique
  defaultTimeMin: number; // temps vélo visé par défaut
  defaultWeeks: number;
  /** intensité soutenable sur l'épreuve (% FTP) pour un amateur entraîné */
  sustainablePct: number;
  taperWeeks: number;
}

// Formats et durées par défaut repris de TriCoach (S/M/L-70.3/Full, cyclos 100/150/180 km).
export const FORMATS: Format[] = [
  { id: 'S', label: 'Triathlon S — sprint (20 km vélo)', group: 'Triathlon', bikeKm: 20, climbM: 100, defaultTimeMin: 38, defaultWeeks: 8, sustainablePct: 92, taperWeeks: 1 },
  { id: 'M', label: 'Triathlon M — olympique (40 km vélo)', group: 'Triathlon', bikeKm: 40, climbM: 250, defaultTimeMin: 75, defaultWeeks: 12, sustainablePct: 86, taperWeeks: 1 },
  { id: 'L_70_3', label: 'Triathlon L — 70.3 (90 km vélo)', group: 'Triathlon', bikeKm: 90, climbM: 700, defaultTimeMin: 170, defaultWeeks: 16, sustainablePct: 78, taperWeeks: 2 },
  { id: 'FULL', label: 'Triathlon Ironman (180 km vélo)', group: 'Triathlon', bikeKm: 180, climbM: 1500, defaultTimeMin: 360, defaultWeeks: 20, sustainablePct: 70, taperWeeks: 2 },
  { id: 'CYCLO_S', label: 'Cyclosportive 100 km', group: 'Cyclosportive', bikeKm: 100, climbM: 1500, defaultTimeMin: 210, defaultWeeks: 10, sustainablePct: 80, taperWeeks: 1 },
  { id: 'CYCLO_M', label: 'Cyclosportive 150 km', group: 'Cyclosportive', bikeKm: 150, climbM: 2500, defaultTimeMin: 330, defaultWeeks: 12, sustainablePct: 75, taperWeeks: 1 },
  { id: 'CYCLO_L', label: 'Cyclosportive 180 km', group: 'Cyclosportive', bikeKm: 180, climbM: 3200, defaultTimeMin: 420, defaultWeeks: 14, sustainablePct: 72, taperWeeks: 2 },
];

export interface GoalInput {
  formatId: string;
  raceDate: string; // AAAA-MM-JJ
  targetMin: number; // temps vélo visé, minutes
  distanceKm?: number; // si différent du format
  climbM?: number;
  ftp: number;
  massKg: number;
  peakHours: number; // heures de vélo par semaine au plus fort
  sessionsPerWeek: number; // 3 à 6 (vélo)
  /** niveau de départ (FTP, CTL, volume, aéro) */
  level?: Level;
  /** triathlon : course à pied */
  run?: { vmaKmh: number; kmPerWeek: number; sessions: number; since?: Since; breakMonths?: number };
  /** triathlon : natation (CSS = allure seuil en s/100 m) */
  swim?: { cssS: number; kmPerWeek: number; sessions: number; since?: Since; breakMonths?: number };
  /** « Viser l'objectif » : on monte vers le volume nécessaire, +10 %/semaine au plus */
  aim?: boolean;
  /** volume de vélo minimal voulu chaque semaine (h) : respecté hors affûtage et course, 70 % en semaine allégée */
  minHours?: number;
  /** poids actuel et poids visé (saisis dans l'appli) */
  weight?: WeightPlan;
}

export type Verdict = 'deja_atteint' | 'atteignable' | 'ambitieux' | 'hors_portee';

export interface Feasibility {
  requiredW: number;
  requiredPct: number; // % FTP
  sustainablePct: number;
  verdict: Verdict;
  /** puissance que tu tiendras réellement le jour J, utilisée pour les blocs « allure course » */
  racePct: number;
  /** probabilité de réussite, FTP attendue, date compatible (si le niveau est connu) */
  outlook?: Outlook;
}

const G = 9.81, RHO = 1.2, CDA = 0.32, CRR = 0.004;

/**
 * Puissance moyenne nécessaire pour boucler distance + dénivelé dans le temps visé.
 * Modèle simple : vitesse moyenne constante, montée répartie sur la moitié de la distance,
 * plus 5 % pour les relances et l'irrégularité.
 */
export function requiredPower(km: number, climbM: number, minutes: number, massKg: number) {
  const v = (km * 1000) / (minutes * 60);
  const aero = 0.5 * RHO * CDA * v ** 3;
  const roll = CRR * massKg * G * v;
  const climb = (massKg * G * climbM) / (minutes * 60);
  return Math.round((aero + roll + climb) * 1.05);
}

/** Intensité soutenable selon la durée de l'effort (règle empirique de puissance critique). */
function sustainableForDuration(minutes: number, base: number) {
  // le format fixe la référence ; on corrige si le temps visé s'éloigne beaucoup de la durée typique
  const h = minutes / 60;
  const byDuration = h <= 1 ? 95 : h <= 2 ? 88 : h <= 3 ? 82 : h <= 4 ? 78 : h <= 5 ? 75 : h <= 6 ? 72 : 68;
  return Math.min(base + 4, Math.max(base - 6, byDuration));
}

export function assess(input: GoalInput): Feasibility {
  const f = FORMATS.find((x) => x.id === input.formatId)!;
  if (input.level) {
    const o = outlook({ km: input.distanceKm ?? f.bikeKm, climbM: input.climbM ?? f.climbM, targetMin: input.targetMin, raceDate: input.raceDate, peakHours: input.peakHours, triathlon: f.group === 'Triathlon', weight: input.weight, formatId: f.id }, input.level);
    const verdict: Verdict = o.chance >= 90 && o.req.ftp <= input.level.ftp ? 'deja_atteint' : o.chance >= 60 ? 'atteignable' : o.chance >= 30 ? 'ambitieux' : 'hors_portee';
    // blocs « allure course » : calés sur la FTP attendue le jour J, sans dépasser ce qui est tenable
    const requiredPct = Math.round((o.req.cruiseW / o.expected.mean) * 100);
    // même si l'objectif est facile, on s'entraîne à l'intensité réelle de la course (pas plus de 8 points sous ce qui est tenable)
    return { requiredW: o.req.cruiseW, requiredPct, sustainablePct: o.req.pct, verdict, racePct: Math.max(o.req.pct - 8, Math.min(requiredPct, o.req.pct)), outlook: o };
  }
  const km = input.distanceKm ?? f.bikeKm;
  const climb = input.climbM ?? f.climbM;
  const requiredW = requiredPower(km, climb, input.targetMin, input.massKg);
  const requiredPct = Math.round((requiredW / input.ftp) * 100);
  const sustainablePct = sustainableForDuration(input.targetMin, f.sustainablePct);
  // Marge de progression réaliste : environ +1 % de FTP par semaine d'entraînement, plafonnée à 10 %.
  const weeks = weeksUntil(input.raceDate);
  const gain = Math.min(10, Math.max(0, weeks));
  const verdict: Verdict =
    requiredPct <= sustainablePct - 5 ? 'deja_atteint'
    : requiredPct <= sustainablePct ? 'atteignable'
    : requiredPct <= sustainablePct * (1 + gain / 100) ? 'ambitieux'
    : 'hors_portee';
  // En course on ne dépasse pas l'intensité soutenable, même si l'objectif le demande.
  const racePct = Math.min(requiredPct, sustainablePct);
  return { requiredW, requiredPct, sustainablePct, verdict, racePct: Math.max(55, racePct) };
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  deja_atteint: 'Déjà à portée',
  atteignable: 'Atteignable',
  ambitieux: 'Ambitieux',
  hors_portee: 'Hors de portée',
};

export function weeksUntil(dateIso: string) {
  const ms = new Date(dateIso + 'T12:00:00').getTime() - Date.now();
  return Math.max(1, Math.ceil(ms / (7 * 86400000)));
}

// ---- Construction des séances ----

const s = (label: string, min: number, from: number, to = from): Step => ({ label, durationS: Math.round(min * 60), from, to });

/** Complète une séance avec de l'endurance pour atteindre la durée voulue. */
function fill(name: string, id: string, totalMin: number, core: Step[]): Workout {
  const warm = [s('Échauffement', 10, 45, 70)];
  const cool = [s('Retour au calme', 5, 60, 40)];
  const used = [...warm, ...core, ...cool].reduce((t, x) => t + x.durationS, 0) / 60;
  const rest = Math.max(0, totalMin - used);
  const pad = rest >= 3 ? endurance(rest / 2) : [];
  // l'endurance encadre le travail spécifique
  return { id, name, steps: [...warm, ...pad, ...core, ...pad, ...cool] };
}

const rep = (n: number, b: Step[]) => Array.from({ length: n }, () => b).flat();

/** Ajuste nombre et durée des blocs pour qu'ils tiennent dans la séance (échauffement + retour au calme = 15 min). */
function fit(n: number, len: number, rec: number, min: number) {
  const avail = Math.max(10, min - 15);
  while (n > 1 && n * (len + rec) > avail) n--;
  if (n * (len + rec) > avail) len = Math.max(3, Math.floor(avail / n - rec));
  return { n, len };
}

export type Kind = 'endurance' | 'longue' | 'tempo' | 'sweetspot' | 'seuil' | 'vo2' | 'force' | 'sprints' | 'allure' | 'simulation' | 'activation' | 'recup' | 'test';

export function build(kind: Kind, id: string, min: number, racePct: number, level: number): Workout {
  // level : 0 → 1 selon l'avancée dans la phase, pour faire progresser les blocs
  const k = Math.min(1, Math.max(0, level));
  const race = Math.round(racePct);
  switch (kind) {
    case 'test': return testFtp(id);
    case 'recup': {
      const m = Math.min(45, min);
      return { id, name: `Récupération ${m} min`, steps: [s('Tranquille', 5, 40, 50), s('Récup active', Math.max(10, m - 10), 52), s('Fin', 5, 50, 40)] };
    }
    case 'endurance': return fill(`Endurance ${fmt(min)}`, id, min, []);
    case 'longue': {
      const { n: blocks, len } = fit(Math.round(1 + k * 2), Math.round(10 + k * 15), 10, min * 0.8);
      return fill(`Sortie longue ${fmt(min)} avec ${blocks} × ${len} min allure course`, id, min,
        rep(blocks, [s('Allure course', len, race), s('Endurance', 10, 65)]));
    }
    case 'tempo': {
      const { n, len } = fit(2 + Math.round(k), 10 + Math.round(k * 5), 4, min);
      return fill(`Tempo ${n} × ${len} min`, id, min, rep(n, [s('Tempo', len, 82), s('Récup', 4, 55)]));
    }
    case 'sweetspot': {
      const { n, len } = fit(2 + Math.round(k), 10 + Math.round(k * 10), 5, min);
      return fill(`Sweet spot ${n} × ${len} min`, id, min, rep(n, [s('Sweet spot', len, 90), s('Récup', 5, 55)]));
    }
    case 'seuil': {
      const { n, len } = fit(3 + Math.round(k), 6 + Math.round(k * 4), 4, min);
      return fill(`Seuil ${n} × ${len} min`, id, min, rep(n, [s('Seuil', len, 100), s('Récup', 4, 50)]));
    }
    case 'vo2': {
      const { n } = fit(4 + Math.round(k * 2), 3, 3, min);
      return fill(`PMA ${n} × 3 min`, id, min, rep(n, [s('PMA', 3, 115), s('Récup', 3, 50)]));
    }
    case 'force': {
      const { n } = fit(4 + Math.round(k * 2), 5, 3, min);
      return fill(`Force ${n} × 5 min à 60 rpm`, id, min, rep(n, [s('Force (60 rpm)', 5, 85), s('Récup (95 rpm)', 3, 55)]));
    }
    case 'sprints': return fill('Vitesse 8 × 15 s', id, min, rep(8, [s('Sprint !', 0.25, 160), s('Récup', 3.75, 50)]));
    case 'allure': {
      const { n, len } = fit(2 + Math.round(k * 2), Math.round(12 + k * 13), 5, min);
      return fill(`Allure course ${n} × ${len} min à ${race} %`, id, min, rep(n, [s('Allure course', len, race), s('Récup', 5, 55)]));
    }
    case 'simulation': {
      const len = Math.max(20, Math.round(min * 0.6));
      return fill(`Simulation de course ${len} min`, id, min, [s('Allure course', len, race)]);
    }
    case 'activation': return { id, name: 'Activation (veille de course)', steps: [s('Échauffement', 10, 45, 70), ...rep(3, [s('Tonique', 1, Math.max(race, 100)), s('Récup', 3, 55)]), s('Tranquille', 5, 55), s('Fin', 3, 50, 40)] };
  }
}

export function fmt(min: number) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h} h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
}

// ---- Course à pied (triathlon) ----
/** Allure (min:s /km) à un % de la VMA. */
export function pace(vmaKmh: number, pct: number) {
  const sPerKm = Math.round(3600 / (vmaKmh * (pct / 100)));
  return `${Math.floor(sPerKm / 60)}:${String(sPerKm % 60).padStart(2, '0')}/km`;
}
export type RunKind = 'footing' | 'longue' | 'seuil' | 'vma' | 'allure' | 'enchainement' | 'activation';
export function runSession(kind: RunKind, id: string, min: number, vma: number, k: number, racePace: number): Workout & { sport: 'run'; note: string } {
  const e = pace(vma, 68), sl = pace(vma, 86), v = pace(vma, 100), r = pace(vma, racePace);
  const mk = (name: string, note: string, m = min) => ({ id, name: `🏃 ${name}`, sport: 'run' as const, note, steps: [s('Course à pied (dehors)', m, 0)] });
  switch (kind) {
    case 'footing': return mk(`Footing ${fmt(min)}`, `Footing facile à ${e}, en aisance respiratoire.`);
    case 'longue': return mk(`Sortie longue CAP ${fmt(min)}`, `Sortie longue à ${e}, les 10 dernières minutes un peu plus vite.`);
    case 'seuil': { const n = 3 + Math.round(k), len = 6 + Math.round(k * 4); return mk(`CAP seuil ${n} × ${len} min`, `15 min à ${e}, puis ${n} × ${len} min à ${sl} (récup 2 min trottinées), 10 min au calme.`); }
    case 'vma': { const n = 8 + Math.round(k * 4); return mk(`CAP VMA ${n} × 1 min`, `20 min à ${e}, ${n} × 1 min à ${v} / 1 min trot, 10 min au calme.`); }
    case 'allure': { const n = 2 + Math.round(k), len = 8 + Math.round(k * 7); return mk(`CAP allure course ${n} × ${len} min`, `15 min à ${e}, ${n} × ${len} min à ${r} (allure visée en triathlon), 10 min au calme.`); }
    case 'enchainement': return mk(`Enchaînement ${fmt(min)} de CAP`, `Juste après le vélo (moins de 5 min de transition) : ${fmt(min)} à ${r}. Le but : apprendre à courir avec les jambes du vélo.`);
    case 'activation': return mk('Footing d’activation 20 min', `20 min à ${e} avec 4 accélérations de 20 s.`, 20);
  }
}

// ---- Natation (triathlon) ----
type SwimKind = 'technique' | 'endurance' | 'css' | 'eaulibre' | 'activation';
export function swimSession(kind: SwimKind, id: string, km: number, css: number, k: number, openWater: boolean): GoalSession {
  const easy = fmtPace100(css + 10), th = fmtPace100(css), fast = fmtPace100(css - 5);
  const m = Math.round((km * 10 * (css + 12)) / 60 / 5) * 5; // durée ≈ distance à allure facile + pauses
  const mk = (name: string, note: string, min = Math.max(20, m)) => ({ id, name: `🏊 ${name}`, sport: 'swim' as const, note, steps: [s('Natation (piscine)', min, 0)] });
  const dist = `${(km * 1000).toFixed(0)} m`;
  switch (kind) {
    case 'technique': { const m = km * 1000, warm = Math.max(200, Math.round((m * 0.25) / 50) * 50), edu = Math.max(4, Math.round((m * 0.3) / 50)), reps = Math.max(2, Math.round((m - warm - edu * 50 - 200) / 100)); return mk(`Technique ${dist}`, `${warm} m souple, ${edu} × 50 m éducatifs (rattrapé, poings fermés, 3 temps), ${reps} × 100 m à ${easy} en soignant la glisse, 200 m calme.`); }
    case 'endurance': return mk(`Endurance ${dist}`, `400 m souple, puis blocs de 400 m à ${easy} (récup 20 s), 200 m calme. Respiration tous les 3 temps.`);
    case 'css': { const n = 6 + Math.round(k * 6); return mk(`Seuil CSS ${n} × 100 m`, `400 m souple, ${n} × 100 m à ${th} (récup 15 s), 4 × 50 m à ${fast}, 200 m calme. Séance dure.`); }
    case 'eaulibre': return mk(`${openWater ? 'Eau libre / combinaison' : 'Spécifique course'} ${dist}`, `${openWater ? 'En eau libre si possible, avec la combinaison : ' : ''}départs rapides 4 × 50 m, puis ${dist} quasi continus à ${easy} en levant la tête tous les 6 à 8 mouvements pour s’orienter, nage en file (aspiration).`);
    case 'activation': return mk('Activation 20 min', `600 à 800 m souples avec 4 × 25 m vite. La veille ou l’avant-veille de la course.`, 20);
  }
}
export function swimWeek(phase: string): SwimKind[] {
  switch (phase) {
    case 'Fondamentale 1': case 'Fondamentale 2': return ['technique', 'endurance', 'technique'];
    case 'Fondamentale 3': return ['technique', 'css', 'endurance'];
    case 'Spécifique 1': return ['css', 'endurance', 'technique'];
    case 'Spécifique 2': case 'Pré-compétition': return ['css', 'eaulibre', 'technique'];
    case 'Récupération': return ['technique', 'endurance', 'technique'];
    case 'Affûtage': return ['css', 'technique', 'technique'];
    default: return ['activation'];
  }
}
const SWIM_DAYS = [0, 3, 4];

const DAY = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const dayName = (d?: number) => (d === undefined ? '' : DAY[d]);

export type GoalSession = Workout & { day?: number; sport?: 'run' | 'swim' | 'race' | 'gym'; note?: string; /** test FTP placé dans le plan */ test?: boolean; /** course à pied et natation : distance prévue */ km?: number; /** épreuve d'un plan de saison */ prio?: 'A' | 'B' | 'C'; /** décochée à la main : l'historique ne la recoche pas */ pasFaite?: boolean; /** séance écrite pour Intervals.icu, avec ses allures */ icu?: string; /** effort dur : on demande comment c'était */ dure?: boolean; avis?: 'facile' | 'bien' | 'dur' };
export interface GoalWeek {
  phase: string;
  /** plan de saison : épreuve préparée */
  vers?: string;
  hours: number;
  /** minutes de course à pied prévues (triathlon) */
  runMin?: number;
  /** natation : minutes et km prévus */
  swimMin?: number;
  swimKm?: number;
  /** poids visé en fin de semaine */
  weightKg?: number;
  startDate: string;
  sessions: GoalSession[];
}

export interface GoalPlan {
  id: string;
  name: string;
  description: string;
  /** plan en quatre questions ; absent = plan sur épreuve, dont la date ne bouge pas */
  simple?: Choix;
  /** saison à plusieurs épreuves A, B, C (saison.ts) */
  saison?: Saison;
  /** temps attendus aux épreuves de course à pied, en minutes, par épreuve */
  estim?: Record<string, number>;
  /** recopié du calendrier Intervals.icu, refait à chaque lecture (icuplan.ts) */
  icu?: boolean;
  /** plan simple : raceDate est le jour de la dernière séance, le reste est vide */
  input: Pick<GoalInput, 'raceDate'> & Partial<GoalInput>;
  feasibility?: Feasibility;
  weeks: GoalWeek[];
}

const BIKE_DAYS = [5, 1, 3, 6, 2, 4];
const BIKE_DAYS_TRI = [5, 1, 3, 6, 4, 2];
const RUN_DAYS = [6, 2, 4, 0];
const LONG_RUN_CAP: Record<string, number> = { S: 50, M: 75, L_70_3: 105, FULL: 150 };

/** Séances de course à pied de la semaine (triathlon), de la plus importante à la moins importante. */
function runWeek(phase: string, short: boolean): RunKind[] {
  switch (phase) {
    case 'Fondamentale 1': case 'Fondamentale 2': return ['longue', 'footing', 'footing', 'footing'];
    case 'Fondamentale 3': return ['longue', 'seuil', 'footing', 'footing'];
    case 'Spécifique 1': return ['longue', short ? 'vma' : 'seuil', 'footing', 'footing'];
    case 'Spécifique 2': return ['longue', 'allure', 'footing', 'footing'];
    case 'Pré-compétition': return ['longue', 'allure', 'footing', 'footing'];
    case 'Récupération': return ['footing', 'footing', 'footing', 'footing'];
    case 'Affûtage': return ['allure', 'footing', 'footing', 'footing'];
    default: return ['activation'];
  }
}

/** Séances de la semaine selon la phase (ordre : de la plus importante à la moins importante). */
function weekKinds(phase: string, short: boolean): Kind[] {
  switch (phase) {
    case 'Reprise': return ['longue', 'endurance', 'endurance', 'recup', 'endurance', 'recup'];
    case 'Fondamentale 1': return ['longue', 'force', 'endurance', 'sprints', 'tempo', 'endurance'];
    case 'Fondamentale 2': return ['longue', 'tempo', 'force', 'endurance', 'sprints', 'endurance'];
    case 'Fondamentale 3': return ['longue', 'sweetspot', 'force', 'endurance', 'tempo', 'endurance'];
    case 'Spécifique 1': return ['longue', 'seuil', short ? 'vo2' : 'allure', 'endurance', 'sprints', 'endurance'];
    case 'Spécifique 2': return ['longue', 'allure', short ? 'vo2' : 'seuil', 'endurance', 'sweetspot', 'endurance'];
    case 'Pré-compétition': return ['simulation', short ? 'vo2' : 'allure', 'endurance', 'sprints', 'endurance', 'recup'];
    case 'Récupération': return ['endurance', 'recup', 'test', 'endurance', 'recup', 'recup'];
    case 'Affûtage': return ['allure', 'endurance', 'sprints', 'recup', 'endurance', 'recup'];
    default: return ['activation', 'recup', 'recup', 'recup', 'recup', 'recup']; // semaine de course
  }
}

export function generatePlan(input: GoalInput): GoalPlan {
  const f = FORMATS.find((x) => x.id === input.formatId)!;
  const feas = assess(input);
  const total = Math.min(30, weeksUntil(input.raceDate) - (((new Date().getDay() + 6) % 7) >= 4 ? 1 : 0)) || 1;
  const short = input.targetMin <= 150;

  // Répartition des phases (dernière semaine = course)
  const taper = total >= 6 ? f.taperWeeks : total >= 3 ? 1 : 0;
  const train = Math.max(0, total - 1 - taper);
  const peak = train >= 8 ? 2 : train >= 4 ? 1 : 0;
  const rest = train - peak;
  const base = Math.round(rest * 0.55);
  const specific = rest - base;
  const phases: string[] = [];
  for (let i = 0; i < base; i++) phases.push(`Fondamentale ${Math.min(3, 1 + Math.floor((i * 3) / Math.max(1, base)))}`);
  for (let i = 0; i < specific; i++) phases.push(`Spécifique ${i < specific / 2 ? 1 : 2}`);
  for (let i = 0; i < peak; i++) phases.push('Pré-compétition');
  // une semaine allégée toutes les 4 semaines pendant la construction
  for (let i = 3; i < phases.length - peak; i += 4) phases[i] = 'Récupération';
  // reprise après un arrêt ou débutant : d'abord quelques semaines d'endurance seule
  const rw = Math.min(restartWeeks(input.level?.since, input.level?.breakMonths), Math.max(0, train - 2));
  for (let i = 0; i < rw; i++) if (phases[i] !== 'Récupération') phases[i] = 'Reprise';
  const bikeRamp = sinceOf(input.level?.since).ramp;
  for (let i = 0; i < taper; i++) phases.push('Affûtage');
  phases.push('Course');

  // Monday of the current week
  const monday = new Date();
  monday.setHours(12, 0, 0, 0);
  const dow = (monday.getDay() + 6) % 7; // 0 = lundi
  // à partir du vendredi, le plan commence le lundi suivant
  monday.setDate(monday.getDate() - dow + (dow >= 4 ? 7 : 0));

  let runKm = input.run?.kmPerWeek ?? 0;
  let buildH = input.level?.hoursPerWeek ?? input.peakHours;
  let lastBuildMin = 0;
  let swimKm = input.swim?.kmPerWeek ?? 0;
  const weeks: GoalWeek[] = phases.map((phase, wi) => {
    const progress = train > 1 ? Math.min(1, wi / (train - 1)) : 1;
    let ratio = 0.6 + 0.4 * progress;
    if (phase === 'Récupération') ratio = 0.6;
    if (phase === 'Affûtage') ratio = wi === phases.length - 2 ? 0.45 : 0.65;
    if (phase === 'Course') ratio = 0.25;
    let hours = Math.round(input.peakHours * ratio * 2) / 2;
    if (!input.aim && input.level && /Reprise|Fondamentale 1/.test(phase)) {
      // même sans « viser », on ne part pas de trop haut après un arrêt
      hours = Math.min(hours, Math.round(Math.max(2, input.level.hoursPerWeek) * bikeRamp ** (wi + 1) * 2) / 2);
    }
    if (input.aim) {
      // montée prudente : +10 %/semaine au plus depuis ton volume actuel, semaines allégées à 60 %
      const want = input.peakHours * (phase === 'Récupération' || phase === 'Affûtage' || phase === 'Course' ? ratio : 1);
      if (phase === 'Récupération') hours = Math.round(buildH * 0.6 * 2) / 2;
      else if (phase === 'Affûtage' || phase === 'Course') hours = Math.round(Math.min(want, buildH * ratio) * 2) / 2;
      else { buildH = wi === 0 ? Math.min(want, Math.max(2, input.level?.hoursPerWeek ?? want) * bikeRamp) : Math.min(want, buildH * bikeRamp); hours = Math.floor(buildH * 2) / 2; } // +7 % visé : avec les arrondis des séances, la charge réelle reste sous +10 %
    }
    if (input.minHours) {
      const floor = phase === 'Récupération' ? input.minHours * 0.7 : phase === 'Affûtage' || phase === 'Course' ? 0 : input.minHours;
      hours = Math.max(hours, Math.round(floor * 2) / 2);
      if (floor === input.minHours) buildH = Math.max(buildH, input.minHours);
    }
    let n = phase === 'Course' ? Math.min(3, input.sessionsPerWeek) : input.sessionsPerWeek;
    let kinds = weekKinds(phase, short).slice(0, n);
    // la sortie longue prend ~35 % du volume, le reste est partagé
    const totalMin = hours * 60;
    const longShare = kinds[0] === 'longue' || kinds[0] === 'simulation' ? 0.35 : 1 / n;
    // sortie longue : elle grandit vers la durée qu'exige le format (3 h pour un 70.3…), dans la limite de 55 % du volume
    const longNeed = Math.max(FORMAT_MIN[f.id]?.longMin ?? 0, Math.min(input.targetMin * 0.85, 300));
    const isLong = kinds[0] === 'longue' || kinds[0] === 'simulation';
    const firstMin = Math.min(isLong ? 330 : 240, Math.max(45, totalMin * longShare, isLong && /Fondamentale|Spécifique|Pré/.test(phase) ? Math.min(totalMin * 0.62, longNeed * (0.55 + 0.45 * progress)) : 0));
    // petit volume : moins de séances mais utiles (pas de séances de 30 min pour remplir)
    if (phase !== 'Course') { n = Math.max(2, Math.min(n, 1 + Math.floor((totalMin - firstMin) / 45))); kinds = kinds.slice(0, n); }
    const otherMin = n > 1 ? Math.min(input.minHours ? 150 : 120, Math.max(30, (totalMin - firstMin) / (n - 1))) : 0; // le total de la semaine reste celui prévu
    // la difficulté des blocs suit l'avancée du plan ; l'affûtage garde l'intensité mais réduit le volume
    const level = phase === 'Affûtage' ? 0.3 : phase === 'Récupération' ? 0 : progress;
    const tri = f.group === 'Triathlon' && !!input.run;
    const runRw = tri ? restartWeeks(input.run!.since, input.run!.breakMonths) : 0;
    const swimRw = tri && input.swim ? restartWeeks(input.swim.since, input.swim.breakMonths) : 0;
    const runKinds = tri ? (wi < runRw && phase !== 'Course' ? (['longue', 'footing', 'footing', 'footing'] as RunKind[]) : runWeek(phase, short)).slice(0, phase === 'Course' ? 1 : input.run!.sessions) : [];
    const hardRun = runKinds.some((k) => k === 'seuil' || k === 'vma' || k === 'allure');
    // compatibilité avec la course à pied : au plus 3 séances dures par semaine, vélo et CAP confondus
    const QUALITY: Kind[] = ['tempo', 'sweetspot', 'seuil', 'vo2', 'allure', 'force'];
    let swimKinds: SwimKind[] = tri && input.swim ? (wi < swimRw && phase !== 'Course' ? (['technique', 'endurance', 'technique'] as SwimKind[]) : swimWeek(phase)).slice(0, phase === 'Course' ? 1 : input.swim.sessions) : [];
    // au plus 3 séances dures par semaine, toutes disciplines confondues (la sortie longue vélo n'en compte pas)
    let bikeKinds = kinds.map((k, i) => (tri && hardRun && i >= 2 && QUALITY.includes(k) ? 'endurance' : k)) as Kind[];
    const hardCount = () => bikeKinds.filter((k, i) => i >= 1 && QUALITY.includes(k)).length + (hardRun ? 1 : 0) + swimKinds.filter((k) => k === 'css').length;
    for (let i = bikeKinds.length - 1; i >= 2 && hardCount() > 3; i--) if (QUALITY.includes(bikeKinds[i])) bikeKinds = bikeKinds.map((k, j) => (j === i ? 'endurance' : k));
    if (hardCount() > 3) swimKinds = swimKinds.map((k) => (k === 'css' ? 'endurance' : k));
    const mkBike = (other: number) => bikeKinds.map((k, i) =>
      ({ ...build(k, `g${wi}-${i}`, Math.round((i === 0 ? firstMin : other) / 5) * 5, feas.racePct, level), day: (tri ? BIKE_DAYS_TRI : BIKE_DAYS)[i] }) as GoalSession);
    const sumMin = (l: GoalSession[]) => l.reduce((t, x) => t + x.steps.reduce((a, st) => a + st.durationS, 0), 0) / 60;
    // charge réelle : pas plus que prévu, et jamais plus de +10 % par rapport à la dernière semaine de construction
    const isBuild = !/Récupération|Affûtage|Course/.test(phase);
    let cap = Math.min(totalMin * 1.03, isBuild && lastBuildMin ? lastBuildMin * 1.1 : Infinity);
    // volume minimal demandé : il passe avant la montée progressive
    if (input.minHours && isBuild) cap = Math.max(cap, Math.min(totalMin * 1.03, input.minHours * 60 * 1.03));
    let other = otherMin, sessions = mkBike(other);
    for (let t = 0; t < 4 && n > 1 && sumMin(sessions) > cap && other > 30; t++) {
      other = Math.max(30, other - (sumMin(sessions) - cap) / (n - 1));
      sessions = mkBike(other);
    }
    if (isBuild) lastBuildMin = sumMin(sessions);
    let runMin = 0;
    if (tri) {
      const run = input.run!;
      // volume de course : +7 %/semaine au plus pendant la construction, allégé en récupération et à l'affûtage
      const runPeak = input.aim ? Math.max(run.kmPerWeek, TRI_VOLUME[f.id]?.runKm ?? 30) : run.kmPerWeek * 1.8;
      runKm = phase === 'Récupération' ? runKm : wi === 0 ? run.kmPerWeek : Math.min(runKm * sinceOf(run.since).ramp, runPeak);
      const factor = phase === 'Récupération' ? 0.7 : phase === 'Affûtage' ? (wi === phases.length - 2 ? 0.45 : 0.6) : phase === 'Course' ? 0.3 : 1;
      const weekMin = ((runKm * factor) / (run.vmaKmh * 0.7)) * 60;
      const longCap = LONG_RUN_CAP[f.id] ?? 90;
      const n = runKinds.length;
      const longMin = runKinds[0] === 'longue' ? Math.min(longCap, Math.max(30, weekMin * (f.id === 'L_70_3' || f.id === 'FULL' ? 0.45 : 0.4))) : 0;
      const other = n > (longMin ? 1 : 0) ? Math.max(25, (weekMin - longMin) / (n - (longMin ? 1 : 0))) : 0;
      const racePace = f.id === 'S' ? 90 : f.id === 'M' ? 85 : f.id === 'L_70_3' ? 78 : 72;
      runKinds.forEach((k, i) => {
        const m = Math.round((k === 'longue' ? longMin : other) / 5) * 5;
        sessions.push({ ...runSession(k, `g${wi}-r${i}`, m, run.vmaKmh, level, racePace), day: RUN_DAYS[i] });
        runMin += m;
      });
      // enchaînement vélo → CAP le jour de la sortie longue, à partir de la phase spécifique
      if (/Spécifique|Pré-compétition|Affûtage/.test(phase)) {
        const m = phase === 'Affûtage' ? 10 : Math.round(10 + level * 10);
        sessions.push({ ...runSession('enchainement', `g${wi}-b`, m, run.vmaKmh, level, racePace), day: 5 });
        runMin += m;
      }
    }
    let swimMin = 0, swimKmWeek = 0;
    if (swimKinds.length) {
      const sw = input.swim!;
      const peak = Math.max(sw.kmPerWeek, TRI_VOLUME[f.id]?.swimKm ?? 5);
      // vers le volume repère du format, +10 %/semaine au plus
      swimKm = phase === 'Récupération' ? swimKm : wi === 0 ? Math.max(1, sw.kmPerWeek) : Math.min(swimKm * (sinceOf(sw.since).ramp + 0.01), peak);
      const factor = phase === 'Récupération' ? 0.7 : phase === 'Affûtage' ? (wi === phases.length - 2 ? 0.5 : 0.7) : phase === 'Course' ? 0.25 : 1;
      swimKmWeek = Math.round(swimKm * factor * 10) / 10;
      const per = swimKmWeek / swimKinds.length;
      swimKinds.forEach((k, i) => {
        const x = swimSession(k, `g${wi}-s${i}`, Math.max(0.8, Math.round(per * 10) / 10), sw.cssS, level, f.id !== 'S');
        sessions.push({ ...x, day: SWIM_DAYS[i] });
        swimMin += totalSteps(x);
      });
    }
    if (phase === 'Course') {
      // semaine de course : tout se cale sur le jour J
      const rd = (new Date(input.raceDate + 'T12:00:00').getDay() + 6) % 7;
      const slots = [rd - 3, rd - 5, rd - 4, rd - 6].map((d) => Math.max(0, d));
      sessions.forEach((x) => {
        if (/^activation/.test(x.name.toLowerCase()) || x.name.startsWith('Activation')) x.day = Math.max(0, rd - 1);
        else if (x.sport === 'run') x.day = Math.max(0, rd - 2);
        else if (x.sport === 'swim') x.day = Math.max(0, rd - 3);
        else x.day = slots.shift() ?? 0;
      });
      sessions.push({ id: `g${wi}-race`, name: `🏁 Jour J : ${f.label}`, sport: 'race', note: `Objectif ${fmt(input.targetMin)} sur le vélo. Pars prudemment, ${feas.racePct} % de ta FTP sur le plat${tri ? ', et garde des jambes pour courir' : ''}.`, steps: [s('Course', input.targetMin, 0)], day: rd });
    }
    sessions.sort((a, b) => (a.day ?? 9) - (b.day ?? 9));
    const start = new Date(monday);
    start.setDate(monday.getDate() + wi * 7);
    const wk = input.weight && input.weight.targetKg < input.weight.startKg ? weightAt(input.weight, wi + 1, phases.length) : undefined;
    // on affiche le volume réellement prévu par les séances (pas l'objectif théorique de la semaine)
    hours = Math.round((sumMin(sessions.filter((x) => !x.sport)) / 60) * 2) / 2;
    return { phase, hours, runMin: runMin || undefined, swimMin: swimMin || undefined, swimKm: swimKmWeek || undefined, weightKg: wk !== undefined ? Math.round(wk * 10) / 10 : undefined, startDate: start.toISOString().slice(0, 10), sessions };
  });

  return {
    id: 'goal',
    name: `${f.label} — objectif ${fmt(input.targetMin)}`,
    description: `${total} semaines jusqu'au ${new Date(input.raceDate).toLocaleDateString('fr-FR')} · ${input.sessionsPerWeek} séances vélo/sem.${input.run && f.group === 'Triathlon' ? ` + ${input.run.sessions} CAP` : ''}${input.swim && f.group === 'Triathlon' ? ` + ${input.swim.sessions} natation` : ''} · pic ${input.peakHours} h de vélo${feas.outlook ? ` · ${feas.outlook.chance} % de chances · FTP visée ${feas.outlook.req.ftp} W (attendue ${feas.outlook.expected.mean} W)` : ''}${feas.outlook?.raceWeightKg !== undefined && input.weight && input.weight.targetKg < input.weight.startKg ? ` · poids ${input.weight.startKg} → ${feas.outlook.raceWeightKg.toFixed(1)} kg (0,5 kg/sem. au plus)` : ''}`,
    input,
    feasibility: feas,
    weeks,
  };
}

export function loadGoalPlan(): GoalPlan | null {
  try { return JSON.parse(localStorage.getItem('goalPlan') ?? 'null'); } catch { return null; }
}
export function saveGoalPlan(p: GoalPlan | null) {
  if (p) localStorage.setItem('goalPlan', JSON.stringify(p)); else localStorage.removeItem('goalPlan');
}

const totalSteps = (w: Workout) => Math.round(w.steps.reduce((t, x) => t + x.durationS, 0) / 60);

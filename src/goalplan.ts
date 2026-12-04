// Plans sur objectif : triathlon (partie vélo) et cyclosportive, avec un temps visé.
// Périodisation à la Friel, comme TriCoach : Fondamentale → Spécifique → Pré-compétition → Affûtage,
// avec une semaine allégée toutes les 4 semaines. Tout est calculé par des règles explicites.
import type { Step, Workout } from './workout';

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
  sessionsPerWeek: number; // 3 à 6
}

export type Verdict = 'deja_atteint' | 'atteignable' | 'ambitieux' | 'hors_portee';

export interface Feasibility {
  requiredW: number;
  requiredPct: number; // % FTP
  sustainablePct: number;
  verdict: Verdict;
  /** puissance que tu tiendras réellement le jour J, utilisée pour les blocs « allure course » */
  racePct: number;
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
  const pad = rest >= 3 ? [s('Endurance', rest / 2, 68)] : [];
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

type Kind = 'endurance' | 'longue' | 'tempo' | 'sweetspot' | 'seuil' | 'vo2' | 'force' | 'sprints' | 'allure' | 'simulation' | 'activation' | 'recup';

function build(kind: Kind, id: string, min: number, racePct: number, level: number): Workout {
  // level : 0 → 1 selon l'avancée dans la phase, pour faire progresser les blocs
  const k = Math.min(1, Math.max(0, level));
  const race = Math.round(racePct);
  switch (kind) {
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

function fmt(min: number) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h} h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
}

export interface GoalWeek {
  phase: string;
  hours: number;
  startDate: string;
  sessions: Workout[];
}

export interface GoalPlan {
  id: string;
  name: string;
  description: string;
  input: GoalInput;
  feasibility: Feasibility;
  weeks: GoalWeek[];
}

/** Séances de la semaine selon la phase (ordre : de la plus importante à la moins importante). */
function weekKinds(phase: string, short: boolean): Kind[] {
  switch (phase) {
    case 'Fondamentale 1': return ['longue', 'force', 'endurance', 'sprints', 'tempo', 'endurance'];
    case 'Fondamentale 2': return ['longue', 'tempo', 'force', 'endurance', 'sprints', 'endurance'];
    case 'Fondamentale 3': return ['longue', 'sweetspot', 'force', 'endurance', 'tempo', 'endurance'];
    case 'Spécifique 1': return ['longue', 'seuil', short ? 'vo2' : 'allure', 'endurance', 'sprints', 'endurance'];
    case 'Spécifique 2': return ['longue', 'allure', short ? 'vo2' : 'seuil', 'endurance', 'sweetspot', 'endurance'];
    case 'Pré-compétition': return ['simulation', short ? 'vo2' : 'allure', 'endurance', 'sprints', 'endurance', 'recup'];
    case 'Récupération': return ['endurance', 'sprints', 'recup', 'endurance', 'recup', 'recup'];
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
  for (let i = 0; i < taper; i++) phases.push('Affûtage');
  phases.push('Course');

  // Monday of the current week
  const monday = new Date();
  monday.setHours(12, 0, 0, 0);
  const dow = (monday.getDay() + 6) % 7; // 0 = lundi
  // à partir du vendredi, le plan commence le lundi suivant
  monday.setDate(monday.getDate() - dow + (dow >= 4 ? 7 : 0));

  const weeks: GoalWeek[] = phases.map((phase, wi) => {
    const progress = train > 1 ? Math.min(1, wi / (train - 1)) : 1;
    let ratio = 0.6 + 0.4 * progress;
    if (phase === 'Récupération') ratio = 0.6;
    if (phase === 'Affûtage') ratio = wi === phases.length - 2 ? 0.45 : 0.65;
    if (phase === 'Course') ratio = 0.25;
    const hours = Math.round(input.peakHours * ratio * 2) / 2;
    const n = phase === 'Course' ? Math.min(3, input.sessionsPerWeek) : input.sessionsPerWeek;
    const kinds = weekKinds(phase, short).slice(0, n);
    // la sortie longue prend ~35 % du volume, le reste est partagé
    const totalMin = hours * 60;
    const longShare = kinds[0] === 'longue' || kinds[0] === 'simulation' ? 0.35 : 1 / n;
    const firstMin = Math.min(240, Math.max(45, totalMin * longShare));
    const otherMin = n > 1 ? Math.min(120, Math.max(40, (totalMin - firstMin) / (n - 1))) : 0;
    // la difficulté des blocs suit l'avancée du plan ; l'affûtage garde l'intensité mais réduit le volume
    const level = phase === 'Affûtage' ? 0.3 : phase === 'Récupération' ? 0 : progress;
    const sessions = kinds.map((k, i) =>
      build(k, `g${wi}-${i}`, Math.round((i === 0 ? firstMin : otherMin) / 5) * 5, feas.racePct, level));
    const start = new Date(monday);
    start.setDate(monday.getDate() + wi * 7);
    return { phase, hours, startDate: start.toISOString().slice(0, 10), sessions };
  });

  return {
    id: 'goal',
    name: `${f.label} — objectif ${fmt(input.targetMin)}`,
    description: `${total} semaines jusqu'au ${new Date(input.raceDate).toLocaleDateString('fr-FR')} · ${input.sessionsPerWeek} séances/sem. · pic ${input.peakHours} h`,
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

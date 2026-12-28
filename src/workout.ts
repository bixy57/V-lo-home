// Séances structurées : une suite de blocs à puissance cible (en % de la FTP).

export interface Step {
  label: string;
  durationS: number;
  /** % FTP au début du bloc */
  from: number;
  /** % FTP à la fin du bloc (rampe) ; égal à from pour un palier */
  to: number;
}

export interface Workout {
  id: string;
  name: string;
  steps: Step[];
}

const s = (label: string, min: number, from: number, to = from): Step => ({ label, durationS: Math.round(min * 60), from, to });

const repeat = (n: number, block: Step[]) => Array.from({ length: n }, () => block).flat();

const warm = (min = 10) => s('Échauffement', min, 45, 70);
const cool = (min = 6) => s('Retour au calme', min, 55, 40);

export const WORKOUTS: Workout[] = [
  { id: 'recup30', name: 'Récupération 30 min', steps: [s('Tranquille', 5, 40, 50), s('Récup active', 20, 52), s('Fin', 5, 50, 40)] },
  { id: 'endurance45', name: 'Endurance 45 min', steps: [warm(), s('Endurance', 30, 68), cool(5)] },
  { id: 'endurance60', name: 'Endurance 1 h', steps: [warm(), s('Endurance', 44, 68), cool()] },
  { id: 'endurance90', name: 'Endurance 1 h 30', steps: [warm(), s('Endurance', 35, 68), s('Endurance haute', 10, 75), s('Endurance', 29, 68), cool()] },
  { id: 'tempo3x12', name: 'Tempo 3 × 12 min', steps: [warm(), ...repeat(3, [s('Tempo', 12, 82), s('Récup', 4, 55)]), cool()] },
  { id: 'sweetspot3x10', name: 'Sweet spot 3 × 10 min', steps: [warm(), ...repeat(3, [s('Sweet spot', 10, 90), s('Récup', 4, 55)]), cool()] },
  { id: 'sweetspot2x20', name: 'Sweet spot 2 × 20 min', steps: [warm(12), s('Sweet spot', 20, 90), s('Récup', 5, 55), s('Sweet spot', 20, 90), cool(8)] },
  { id: 'seuil4x8', name: 'Seuil 4 × 8 min', steps: [warm(12), ...repeat(4, [s('Seuil', 8, 100), s('Récup', 4, 50)]), cool(8)] },
  { id: 'seuil2x15', name: 'Seuil 2 × 15 min', steps: [warm(12), s('Seuil', 15, 98), s('Récup', 6, 50), s('Seuil', 15, 98), cool(8)] },
  { id: 'overunder', name: 'Over-under 3 × 9 min', steps: [warm(12), ...repeat(3, [...repeat(3, [s('Sous le seuil', 2, 92), s('Au-dessus', 1, 108)]), s('Récup', 5, 50)]), cool(8)] },
  { id: 'vo2-5x3', name: 'VO2max 5 × 3 min', steps: [warm(12), ...repeat(5, [s('VO2max', 3, 115), s('Récup', 3, 50)]), cool(8)] },
  { id: 'vo2-30-30', name: 'VO2max 2 × 10 × 30/30', steps: [warm(12), ...repeat(2, [...repeat(10, [s('Effort', 0.5, 125), s('Relâche', 0.5, 50)]), s('Récup', 6, 50)]), cool(6)] },
  { id: 'sprints', name: 'Sprints 8 × 15 s', steps: [warm(15), ...repeat(8, [s('Sprint !', 0.25, 160), s('Récup', 3.75, 50)]), s('Endurance', 10, 65), cool()] },
  { id: 'cadence', name: 'Vélocité et force', steps: [warm(), ...repeat(4, [s('Force (60 rpm)', 4, 85), s('Vélocité (110 rpm)', 2, 65), s('Récup', 2, 50)]), cool()] },
  { id: 'activation', name: 'Activation veille d’objectif', steps: [warm(10), ...repeat(3, [s('Tonique', 1, 105), s('Récup', 3, 55)]), s('Tranquille', 5, 55), cool(4)] },
  {
    id: 'ftp-ramp',
    name: 'Test FTP', // les pourcentages ne servent qu'au dessin : le vrai test est dans ftptest.ts
    steps: [s('Échauffement', 5, 40), ...Array.from({ length: 30 }, (_, i) => s(`Palier ${i + 1}`, 1, 50 + i * 6.25))],
  },
];

export const workoutById = (id: string) => WORKOUTS.find((w) => w.id === id);

// ---- Plans d'entraînement sur plusieurs semaines ----

export interface Plan {
  id: string;
  name: string;
  description: string;
  /** une liste de séances (ids) par semaine */
  weeks: string[][];
}

export const PLANS: Plan[] = [
  {
    id: 'reprise6',
    name: 'Reprise en 6 semaines',
    description: '3 séances par semaine pour (re)construire une base solide.',
    weeks: [
      ['ftp-ramp', 'endurance45', 'endurance60'],
      ['endurance45', 'tempo3x12', 'endurance60'],
      ['endurance60', 'sweetspot3x10', 'endurance60'],
      ['recup30', 'tempo3x12', 'endurance45'],
      ['endurance60', 'sweetspot3x10', 'endurance90'],
      ['sweetspot2x20', 'endurance60', 'ftp-ramp'],
    ],
  },
  {
    id: 'ftp8',
    name: 'Gagner en FTP — 8 semaines',
    description: '4 séances par semaine, blocs sweet spot puis seuil. Test au début et à la fin.',
    weeks: [
      ['ftp-ramp', 'endurance60', 'sweetspot3x10', 'endurance90'],
      ['sweetspot3x10', 'endurance60', 'tempo3x12', 'endurance90'],
      ['sweetspot2x20', 'endurance60', 'overunder', 'endurance90'],
      ['recup30', 'endurance45', 'sprints', 'endurance60'],
      ['seuil4x8', 'endurance60', 'sweetspot2x20', 'endurance90'],
      ['seuil2x15', 'endurance60', 'vo2-5x3', 'endurance90'],
      ['overunder', 'endurance60', 'seuil2x15', 'endurance90'],
      ['recup30', 'activation', 'endurance45', 'ftp-ramp'],
    ],
  },
  {
    id: 'montagne8',
    name: 'Préparer une cyclo montagne — 8 semaines',
    description: 'Endurance longue, force et efforts au seuil pour enchaîner les cols des Vosges.',
    weeks: [
      ['ftp-ramp', 'endurance60', 'cadence', 'endurance90'],
      ['tempo3x12', 'endurance60', 'cadence', 'endurance90'],
      ['sweetspot2x20', 'recup30', 'tempo3x12', 'endurance90'],
      ['recup30', 'endurance45', 'cadence', 'endurance60'],
      ['seuil4x8', 'endurance60', 'sweetspot2x20', 'endurance90'],
      ['overunder', 'endurance60', 'vo2-5x3', 'endurance90'],
      ['seuil2x15', 'recup30', 'sweetspot2x20', 'endurance90'],
      ['recup30', 'activation', 'endurance45', 'recup30'],
    ],
  },
  {
    id: 'vo2-4',
    name: 'Bloc explosivité — 4 semaines',
    description: 'Pour ceux qui ont déjà une base : VO2max et sprints.',
    weeks: [
      ['vo2-5x3', 'endurance60', 'sprints', 'endurance90'],
      ['vo2-30-30', 'endurance60', 'overunder', 'endurance90'],
      ['vo2-5x3', 'endurance60', 'vo2-30-30', 'endurance90'],
      ['recup30', 'sprints', 'endurance45', 'ftp-ramp'],
    ],
  },
];

export interface PlanProgress {
  planId: string;
  startedAt: string;
  done: string[]; // clés "semaine-index"
  /** correction des efforts d'après le ressenti, en % */
  adj?: number;
  /** message affiché en haut du plan (décalage après une absence) */
  mot?: string;
}

export function loadPlanProgress(): PlanProgress | null {
  try { return JSON.parse(localStorage.getItem('planProgress') ?? 'null'); } catch { return null; }
}
export function savePlanProgress(p: PlanProgress | null) {
  if (p) localStorage.setItem('planProgress', JSON.stringify(p)); else localStorage.removeItem('planProgress');
}

/** Prochaine séance non faite du plan. */
export function nextSession(plan: Plan, prog: PlanProgress) {
  for (let w = 0; w < plan.weeks.length; w++)
    for (let i = 0; i < plan.weeks[w].length; i++)
      if (!prog.done.includes(`${w}-${i}`)) return { week: w, index: i, workoutId: plan.weeks[w][i] };
  return null;
}

export function totalDuration(w: Workout) {
  return w.steps.reduce((t, st) => t + st.durationS, 0);
}

/** Position dans la séance à l'instant t (secondes depuis le début). */
export function stepAt(w: Workout, t: number) {
  let start = 0;
  for (let i = 0; i < w.steps.length; i++) {
    const st = w.steps[i];
    if (t < start + st.durationS) {
      const k = (t - start) / st.durationS;
      return { index: i, step: st, pct: st.from + (st.to - st.from) * k, remainingS: start + st.durationS - t };
    }
    start += st.durationS;
  }
  return null;
}

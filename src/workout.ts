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

export const WORKOUTS: Workout[] = [
  {
    id: 'endurance45',
    name: 'Endurance 45 min',
    steps: [s('Échauffement', 10, 45, 65), s('Endurance', 30, 68), s('Retour au calme', 5, 60, 40)],
  },
  {
    id: 'sweetspot3x10',
    name: 'Sweet spot 3 × 10 min',
    steps: [
      s('Échauffement', 10, 45, 70),
      ...repeat(3, [s('Sweet spot', 10, 90), s('Récup', 4, 55)]),
      s('Retour au calme', 6, 55, 40),
    ],
  },
  {
    id: 'vo2-5x3',
    name: 'VO2max 5 × 3 min',
    steps: [
      s('Échauffement', 12, 45, 75),
      ...repeat(5, [s('VO2max', 3, 115), s('Récup', 3, 50)]),
      s('Retour au calme', 8, 55, 40),
    ],
  },
  {
    id: 'ftp-ramp',
    name: 'Test de rampe (FTP)',
    steps: [
      s('Échauffement', 5, 40),
      ...Array.from({ length: 30 }, (_, i) => s(`Palier ${i + 1}`, 1, 50 + i * 6.25)),
    ],
  },
];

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

// Tests FTP guidés. Trois protocoles classiques :
// - Rampe : +6 % de FTP par minute en ERG jusqu'à l'épuisement → FTP = 75 % de la meilleure minute
// - 20 min : effort libre de 20 min → FTP = 95 % de la puissance moyenne
// - 2 × 8 min : deux efforts libres de 8 min → FTP = 90 % de la moyenne des deux

export type TestType = 'ramp' | 'twenty' | 'eight';

export interface TestPhase {
  label: string;
  durationS: number; // Infinity pour la rampe
  /** ERG en % de la FTP actuelle (début → fin), ou null pour un effort libre en mode pente */
  ergPct: [number, number] | null;
  /** phase qui compte pour le calcul */
  measured?: boolean;
}

const m = (min: number) => min * 60;

export const TESTS: Record<TestType, { name: string; description: string; phases: TestPhase[] }> = {
  ramp: {
    name: 'Rampe (≈ 20-25 min)',
    description: 'La puissance monte toute seule chaque minute. Tiens le plus longtemps possible, puis appuie sur « Je m’arrête ».',
    phases: [
      { label: 'Échauffement', durationS: m(5), ergPct: [40, 50] },
      { label: 'Rampe', durationS: Infinity, ergPct: null, measured: true },
    ],
  },
  twenty: {
    name: '20 minutes (≈ 1 h)',
    description: 'Le test de référence : un effort régulier à fond pendant 20 min. Règle la pente avec ▲▼ pour trouver le bon braquet.',
    phases: [
      { label: 'Échauffement', durationS: m(15), ergPct: [45, 70] },
      { label: 'Ouverture', durationS: m(5), ergPct: [105, 105] },
      { label: 'Récupération', durationS: m(10), ergPct: [50, 50] },
      { label: 'Effort 20 min', durationS: m(20), ergPct: null, measured: true },
      { label: 'Retour au calme', durationS: m(8), ergPct: [55, 40] },
    ],
  },
  eight: {
    name: '2 × 8 minutes (≈ 50 min)',
    description: 'Deux efforts à fond de 8 min séparés par 10 min de récup. Plus facile à doser que le 20 min.',
    phases: [
      { label: 'Échauffement', durationS: m(15), ergPct: [45, 70] },
      { label: 'Effort 1 (8 min)', durationS: m(8), ergPct: null, measured: true },
      { label: 'Récupération', durationS: m(10), ergPct: [50, 50] },
      { label: 'Effort 2 (8 min)', durationS: m(8), ergPct: null, measured: true },
      { label: 'Retour au calme', durationS: m(8), ergPct: [55, 40] },
    ],
  },
};

/** Puissance cible de la rampe à t secondes depuis son début (paliers d'une minute). */
export const rampWatts = (ftp: number, t: number) => Math.round(ftp * (0.5 + 0.06 * Math.floor(t / 60)));

export function phaseAt(type: TestType, t: number) {
  let start = 0;
  const phases = TESTS[type].phases;
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i];
    if (t < start + p.durationS) return { index: i, phase: p, t: t - start, remainingS: start + p.durationS - t };
    start += p.durationS;
  }
  return null;
}

export const totalTestS = (type: TestType) =>
  TESTS[type].phases.reduce((a, p) => a + (Number.isFinite(p.durationS) ? p.durationS : 0), 0);

/** Calcule la FTP à partir des puissances seconde par seconde de chaque phase mesurée. */
export function computeFtp(type: TestType, measured: number[][]): number | null {
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  if (type === 'ramp') {
    const p = measured[0] ?? [];
    if (p.length < 60) return null;
    let best = 0;
    for (let i = 0; i + 60 <= p.length; i++) best = Math.max(best, avg(p.slice(i, i + 60)));
    return Math.round(best * 0.75);
  }
  if (type === 'twenty') {
    const p = measured[0] ?? [];
    return p.length >= 60 * 18 ? Math.round(avg(p) * 0.95) : null;
  }
  const done = measured.filter((p) => p.length >= 60 * 7);
  return done.length ? Math.round(avg(done.map(avg)) * 0.9) : null;
}

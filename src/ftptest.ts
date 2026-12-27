// Tests FTP guidés. Aucun ne part de la FTP actuelle, puisqu'on la cherche : tout se règle sur le poids.
// - Rampe : environ +0,25 W/kg par minute en ERG jusqu'à l'épuisement → FTP = 75 % de la meilleure minute
// - 20 min : effort libre de 20 min → FTP = 95 % de la puissance moyenne
// - 2 × 8 min : deux efforts libres de 8 min → FTP = 90 % de la moyenne des deux

export type TestType = 'ramp' | 'twenty' | 'eight';

export interface TestPhase {
  label: string;
  durationS: number; // Infinity pour la rampe
  /** ERG en W/kg (début → fin), assez bas pour tout le monde, ou null pour un effort libre en mode pente */
  wkg: [number, number] | null;
  /** phase qui compte pour le calcul */
  measured?: boolean;
}

const m = (min: number) => min * 60;

export const TESTS: Record<TestType, { name: string; description: string; phases: TestPhase[] }> = {
  ramp: {
    name: 'Rampe (≈ 20 min)',
    description: 'Rien à régler : ça commence facile, puis ça durcit chaque minute. Tiens le plus longtemps possible, puis appuie sur « Je m’arrête » : l’appli te donne ta FTP.',
    phases: [
      { label: 'Échauffement', durationS: m(5), wkg: [0.8, 1] },
      { label: 'Rampe', durationS: Infinity, wkg: null, measured: true },
    ],
  },
  twenty: {
    name: '20 minutes (≈ 1 h)',
    description: 'Le test de référence : un effort régulier à fond pendant 20 min. Règle la pente avec ▲▼ pour trouver le bon braquet.',
    phases: [
      { label: 'Échauffement', durationS: m(15), wkg: [0.9, 1.4] },
      { label: 'Ouverture, assez fort', durationS: m(5), wkg: null },
      { label: 'Récupération', durationS: m(10), wkg: [1, 1] },
      { label: 'Effort 20 min', durationS: m(20), wkg: null, measured: true },
      { label: 'Retour au calme', durationS: m(8), wkg: [1.1, 0.8] },
    ],
  },
  eight: {
    name: '2 × 8 minutes (≈ 50 min)',
    description: 'Deux efforts à fond de 8 min séparés par 10 min de récup. Plus facile à doser que le 20 min.',
    phases: [
      { label: 'Échauffement', durationS: m(15), wkg: [0.9, 1.4] },
      { label: 'Effort 1 (8 min)', durationS: m(8), wkg: null, measured: true },
      { label: 'Récupération', durationS: m(10), wkg: [1, 1] },
      { label: 'Effort 2 (8 min)', durationS: m(8), wkg: null, measured: true },
      { label: 'Retour au calme', durationS: m(8), wkg: [1.1, 0.8] },
    ],
  },
};

const by5 = (w: number) => Math.round(w / 5) * 5;
/** Puissance cible de la rampe à t secondes depuis son début : paliers d'une minute, départ à 1 W/kg. */
export const rampWatts = (kg: number, t: number) => by5(kg) + Math.max(10, by5(kg * 0.25)) * Math.floor(t / 60);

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

/** Ce que je vois pendant l'effort, seconde par seconde. */
export interface EffortS { power?: number; cadence?: number; hr?: number }
export interface RampJudge { ftp: number; bestMinute: number; steps: number; level: 'sure' | 'maybe' | 'early'; why: string }

/**
 * Le résultat de la rampe vaut-il quelque chose ? Il n'est juste que si on est allé au bout. On le reconnaît
 * aux watts qui lâchent, aux jambes qui ralentissent ou au cœur proche de son maximum, à la fin de la meilleure minute.
 * `s` va du début de la montée à l'arrêt ; ce qui suit l'arrêt (retour au calme) ne compte pas.
 */
export function judgeRamp(s: EffortS[], hrMax: number): RampJudge | null {
  if (s.length < 60) return null;
  let sum = 0, best = 0, end = 60; // fin de la meilleure minute
  for (let i = 0; i < s.length; i++) {
    sum += (s[i].power ?? 0) - (i >= 60 ? s[i - 60].power ?? 0 : 0);
    if (i >= 59 && sum / 60 >= best) { best = sum / 60; end = i + 1; }
  }
  const mean = (a: EffortS[], k: 'cadence' | 'power') => { const v = a.map((x) => x[k]).filter((x): x is number => x !== undefined); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : undefined; };
  const steps = Math.ceil(end / 60);
  const faded = s.slice(end, end + 60).filter((x) => (x.power ?? 0) > best * 0.55 && (x.power ?? 0) < best * 0.93).length >= 5;
  const legs = mean(s.slice(end - 10, end), 'cadence'), before = mean(s.slice(Math.max(0, end - 180), end - 30), 'cadence');
  const slowed = legs !== undefined && !!before && legs < before * 0.85;
  const hr = Math.max(0, ...s.slice(Math.max(0, end - 60), end + 20).map((x) => x.hr ?? 0));
  const res = { ftp: Math.round(best * 0.75), bestMinute: Math.round(best), steps };
  if (steps < 5) return { ...res, level: 'early', why: `Tu t’es arrêté au bout de ${steps} palier${steps > 1 ? 's' : ''} : c’est trop court pour s’y fier.` };
  if (faded) return { ...res, level: 'sure', why: 'Tes watts ont lâché à la fin : tu es allé au bout.' };
  if (slowed) return { ...res, level: 'sure', why: 'Tes jambes ont ralenti à la fin : tu es allé au bout.' };
  if (hr >= hrMax * 0.93) return { ...res, level: 'sure', why: `Ton cœur est monté à ${Math.round(hr)}, près de son maximum : tu es allé au bout.` };
  return { ...res, level: 'maybe', why: `Rien ne montre que tu étais à bout : watts et jambes tenaient encore${hr ? `, cœur à ${Math.round(hr)}` : ''}. Si tu pouvais continuer, ta vraie FTP est plus haute.` };
}

/** Une phrase pendant l'effort : où j'en suis, et si c'est le moment de m'arrêter. `last` : les dernières secondes. */
export function rampAdvice(t: number, target: number, last: EffortS[]): { text: string; warn: boolean } {
  const ten = last.slice(-10), avg = (k: 'power' | 'cadence') => ten.reduce((a, x) => a + (x[k] ?? 0), 0) / Math.max(1, ten.length);
  // chaque palier monte d'un coup : on laisse 15 s au home trainer et aux jambes pour suivre
  if (t >= 60 && t % 60 >= 15 && ten.length === 10) {
    if (avg('power') < target * 0.88) return { text: `Tu es sous les ${target} W. Relance si tu peux. Si ça ne remonte pas, tu as fini : arrête-toi.`, warn: true };
    if (ten.every((x) => x.cadence !== undefined) && avg('cadence') < 60) return { text: 'Tes jambes ralentissent. Relance si tu peux, sinon c’est le moment de t’arrêter.', warn: true };
  }
  if (t < 240) return { text: 'Encore facile, c’est normal. Le test compte à partir du 5e palier.', warn: false };
  return { text: `Tiens ${target} W. Ne t’arrête que si tu n’y arrives plus, même en forçant.`, warn: false };
}

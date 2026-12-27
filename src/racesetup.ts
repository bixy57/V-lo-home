// Mode course contre des coureurs virtuels : choix de la course, classement d'arrivée.
export interface RaceCourse { id: string; name: string; laps: number; info: string }
export const RACES: RaceCourse[] = [
  { id: 'v-criterium', name: 'Critérium du Port', laps: 1, info: '4 km, plat' },
  { id: 'v-criterium', name: 'Critérium du Port', laps: 3, info: '3 tours, 13 km, plat' },
  { id: 'v-etangs', name: 'Circuit des Étangs', laps: 1, info: '18 km, plat' },
  { id: 'v-trois-cotes', name: 'Boucle des Trois Côtes', laps: 1, info: '30 km, vallonné' },
  { id: 'v-col', name: 'Col des Brumes', laps: 1, info: '26 km, un vrai col' },
];
/** Niveau des adversaires par rapport à ma FTP (à « mid », le meilleur est 10 % plus fort que moi). */
export const LEVELS = { cool: 0.85, mid: 1, hard: 1.08 } as const;
export type RaceLevel = keyof typeof LEVELS;

export interface RaceCfg { course: number; n: number; level: RaceLevel }
export function loadRaceCfg(): RaceCfg {
  const d: RaceCfg = { course: 0, n: 8, level: 'mid' };
  try {
    const c = { ...d, ...JSON.parse(localStorage.getItem('raceCfg') ?? '{}') } as RaceCfg;
    return { course: c.course >= 0 && c.course <= RACES.length ? c.course : 0, n: [3, 8, 19].includes(c.n) ? c.n : 8, level: c.level in LEVELS ? c.level : 'mid' };
  } catch { return d; }
}
export const saveRaceCfg = (c: RaceCfg) => localStorage.setItem('raceCfg', JSON.stringify(c));

/** Instant exact du passage de la ligne, entre deux secondes de calcul. */
export const crossTime = (from: number, v: number, line: number, t: number) => t - 1 + Math.min(1, Math.max(0, (line - from) / Math.max(0.5, v)));

export interface Finisher { id: string; name: string; me: boolean; time: number; /** encore en route quand j'ai passé la ligne */ est: boolean }
export function finalOrder(me: number, riders: { id: string; name: string; d: number; v: number }[], done: Map<string, number>, line: number): Finisher[] {
  return [
    { id: 'me', name: 'Toi', me: true, time: me, est: false },
    // ceux qui roulent encore finissent derrière moi : temps prolongé à leur allure du moment
    ...riders.map((r) => { const t = done.get(r.id); return { id: r.id, name: r.name, me: false, time: t ?? Math.max(me + 0.1, me + (line - r.d) / Math.max(4, r.v)), est: t === undefined }; }),
  ].sort((a, b) => a.time - b.time);
}

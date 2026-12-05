// Réglages physiques modifiables et vent simulé (rafales, variations de direction).
import { airDensity } from './physics';

export interface PhysSettings {
  crr?: number; // remplace celui du revêtement si renseigné
  cda?: number; // remplace le CdA calculé si renseigné
  drivetrain: number; // rendement de transmission (0,9–1)
  tempC: number;
}
export interface WindSettings {
  kmh: number; // vitesse moyenne
  fromDeg: number; // provenance (0 = nord, 90 = est)
  headingDeg: number; // cap du parcours hors trace GPX
  gust: number; // 0–1 : ampleur des rafales
  veer: number; // 0–1 : variation de direction
}
export type TrainerMode = 'sim' | 'erg' | 'ergclimb';

const PHYS_DEF: PhysSettings = { drivetrain: 0.975, tempC: 18 };
const WIND_DEF: WindSettings = { kmh: 0, fromDeg: 270, headingDeg: 0, gust: 0.3, veer: 0.2 };

export function loadPhys(): PhysSettings {
  try { return { ...PHYS_DEF, ...JSON.parse(localStorage.getItem('phys') ?? '{}') }; } catch { return { ...PHYS_DEF }; }
}
export const savePhys = (p: PhysSettings) => localStorage.setItem('phys', JSON.stringify(p));
export function loadWind(): WindSettings {
  try { return { ...WIND_DEF, ...JSON.parse(localStorage.getItem('wind') ?? '{}') }; } catch { return { ...WIND_DEF }; }
}
export const saveWind = (w: WindSettings) => localStorage.setItem('wind', JSON.stringify(w));
export const loadTrainerMode = (): TrainerMode => (localStorage.getItem('trainerMode') as TrainerMode) || 'sim';
export const loadClimbDelay = () => Number(localStorage.getItem('climbDelay') ?? 2);

/** Masse volumique de l'air selon l'altitude et la température. */
export const rhoAt = (altM: number, tempC: number) => airDensity(altM) * (288.15 / (273.15 + tempC));

/** Bruit lisse (somme de sinus) pour des rafales qui ne semblent pas périodiques. */
const noise = (t: number, s: number) =>
  (Math.sin(t * 0.13 + s) + Math.sin(t * 0.071 + s * 2.3) * 0.7 + Math.sin(t * 0.37 + s * 4.1) * 0.35) / 2.05;

export interface WindNow { kmh: number; fromDeg: number; head: number; cross: number } // head/cross en km/h

/** Vent ressenti à l'instant t (s) pour un cycliste qui roule au cap heading (°). */
export function windAt(w: WindSettings, t: number, headingDeg: number): WindNow {
  if (w.kmh <= 0) return { kmh: 0, fromDeg: w.fromDeg, head: 0, cross: 0 };
  const kmh = Math.max(0, w.kmh * (1 + w.gust * 0.6 * noise(t, 1)));
  const fromDeg = (w.fromDeg + w.veer * 40 * noise(t, 7) + 360) % 360;
  // vent venant de la direction où l'on va = vent de face
  const rel = ((fromDeg - headingDeg) * Math.PI) / 180;
  return { kmh, fromDeg, head: kmh * Math.cos(rel), cross: kmh * Math.sin(rel) };
}

export function windLabel(n: WindNow) {
  if (n.kmh < 1) return 'pas de vent';
  const a = Math.abs(n.head), c = Math.abs(n.cross);
  if (a >= c) return n.head > 0 ? 'de face' : 'de dos';
  return n.cross > 0 ? 'de droite' : 'de gauche';
}

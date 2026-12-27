// Lieux, derniers parcours et difficulté : ce que l'accueil et la page Parcours disent d'une route sans jargon.
import { approxKm, deptNum, knownClimb, knownKm, LIBRARY, LibraryRoute } from './library';
import type { MyRoute } from './myroutes';
import type { Ride } from './storage';
import { esc } from './ui';

export interface Recent { name: string; km: number; lib?: LibraryRoute; mine?: MyRoute }

/** Décors livrés dans public/lieux : `nom.webp` (accueil, sans cycliste) et `nom-carte.webp` (vignette). */
export type Place = 'cuvry' | 'nancy' | 'metz' | 'montagne' | 'campagne';
export function placeOf(r: Pick<Recent, 'name' | 'lib'>): Place {
  if (/nancy/i.test(r.name)) return 'nancy';
  if (/cuvry|marly|augny|michael/i.test(r.name)) return 'cuvry';
  if (/metz/i.test(r.name)) return 'metz';
  return r.lib?.terrain === 'montagne' ? 'montagne' : 'campagne';
}
/** « Cuvry · boucle 20 km » donne « Cuvry » : ce qui tient sur un panneau. */
export const shortName = (name: string) => name.split(' · ')[0];

/** Derniers parcours roulés, du plus récent au plus ancien : ils se retrouvent par le nom des sorties. */
export function recentRoutes(rides: Ride[], mine: MyRoute[], max = 6): Recent[] {
  const out: Recent[] = [], seen = new Set<string>();
  for (let i = rides.length - 1; i >= 0 && out.length < max; i--) {
    const name = rides[i].name.replace(/^Course · /, '');
    if (seen.has(name)) continue;
    seen.add(name);
    const lib = LIBRARY.find((r) => r.name === name), own = lib ? undefined : mine.find((m) => m.name === name);
    if (lib) out.push({ name, km: Math.round(knownKm(lib) ?? approxKm(lib)), lib });
    else if (own) out.push({ name, km: Math.round(own.km), mine: own });
  }
  return out;
}

export type Effort = 'Facile' | 'Moyen' | 'Dur';
/** Difficulté d'une route : sa longueur et sa montée totale, et les vrais cols toujours en « Dur ». */
export function routeEffort(km: number, climbM: number): Effort {
  const steep = climbM / Math.max(1, km), load = km + climbM / 25;
  if (load >= 75 || climbM >= 600 || (climbM >= 300 && steep >= 30)) return 'Dur';
  return load >= 35 || steep >= 15 ? 'Moyen' : 'Facile';
}
export function libEffort(r: LibraryRoute): Effort {
  const km = knownKm(r) ?? approxKm(r), climb = knownClimb(r) ?? km * { plat: 4, vallonné: 12, montagne: 28 }[r.terrain ?? 'vallonné'];
  return r.terrain === 'montagne' && climb >= 400 ? 'Dur' : routeEffort(km, climb);
}
/** Difficulté d'une séance : son effort le plus fort, en % de la FTP. */
export const workoutEffort = (hardest: number, minutes: number): Effort => (hardest > 95 ? 'Dur' : hardest > 76 || minutes > 100 ? 'Moyen' : 'Facile');
export const effortHtml = (e: Effort) => `<span class="effort e-${e.toLowerCase()}"><i></i><i></i><i></i>${e}</span>`;

const REGIONS: Record<number, string> = { 57: 'Moselle', 54: 'Meurthe-et-Moselle', 88: 'Vosges', 67: 'Alsace', 68: 'Alsace', 55: 'Meuse' };
export const IMAGINARY = 'Boucles imaginaires', ELSEWHERE = 'Ailleurs en France';
export const regionOf = (r: LibraryRoute) => (r.virtual ? IMAGINARY : REGIONS[deptNum(r)] ?? (deptNum(r) ? ELSEWHERE : r.dept ?? ELSEWHERE));

const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ');
/** Recherche par mots, sans accents ; un nombre cherche une distance, à 3 km près. */
export function matches(query: string, km: number, ...texts: (string | undefined)[]): boolean {
  const hay = plain(texts.filter(Boolean).join(' '));
  return plain(query).replace(/(\d)\s*km\b/g, '$1').split(/\s+/).filter(Boolean)
    .every((w) => hay.includes(w) || (/^\d+$/.test(w) && Math.abs(km - Number(w)) <= 3));
}

/** Petit profil d'altitude en trait. Au moins 200 m d'échelle : un parcours plat doit avoir l'air plat. */
export function profileSvg(e?: number[]): string {
  if (!e || e.length < 2) return '<svg class="mini-prof" viewBox="0 0 76 40"></svg>';
  const lo = Math.min(...e), span = Math.max(200, Math.max(...e) - lo);
  const p = e.map((x, i) => `${((76 * i) / (e.length - 1)).toFixed(1)},${(36 - ((x - lo) / span) * 32).toFixed(1)}`).join(' ');
  return `<svg class="mini-prof" viewBox="0 0 76 40" aria-hidden="true"><polygon points="0,40 ${p} 76,40"/><polyline points="${p}"/></svg>`;
}
export const signHtml = (name: string, sub: string) => `<b>${esc(shortName(name))}</b><small>${esc(sub)}</small>`;

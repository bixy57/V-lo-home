// Combat de boss du mode histoire. Tout est réglé sur ma FTP : à forme égale, le combat est aussi dur pour tout le monde.
// Quand il attaque, mes watts vident sa jauge ; quand il s'arrête chercher ce qu'il a oublié, je souffle ; à la fin, un sprint jusqu'au panneau.
import type { Kit } from './avatar';

export const BOSS_ID = 'boss';
export type Phase = 'route' | 'attaque' | 'oubli' | 'final' | 'fini';
export interface Boss { nom: string; kit: Kit; panneau: string }
export interface Duel {
  /** ce qui lui reste, de 100 à 0 */
  vie: number;
  /** mètres devant moi (négatif : derrière) */
  ecart: number;
  /** effort à dépasser pour l'entamer (part de la FTP) */
  seuil: number;
  /** distance du panneau, posé au départ du dernier sprint */
  panneauM?: number;
  issue?: 'gagne' | 'perdu';
}

/** Chaque défaite rend la revanche un peu plus facile, trois fois au plus. */
export const seuilApres = (defaites: number) => 0.9 - 0.05 * Math.min(3, Math.max(0, defaites));
export const nouveauDuel = (defaites = 0): Duel => ({ vie: 100, ecart: 4, seuil: seuilApres(defaites) });

/** Au-delà de 180 % de la FTP, appuyer plus n'apporte rien : personne n'a à se faire mal. */
const PLAFOND = 1.8, COUP = 2.3;
/** Il garde toujours de quoi faire un dernier sprint. */
export const RESERVE = 15;

/** Une seconde de combat. `effort` : mes watts / ma FTP ; sur un tapis (sans watts), courir suffit pour le tenir. */
export function seconde(d: Duel, phase: Phase, effort: number | undefined) {
  const e = effort ?? 1.2;
  if (!d.issue && (phase === 'attaque' || phase === 'final'))
    d.vie = Math.max(phase === 'final' ? 0 : RESERVE, d.vie - Math.max(0, Math.min(PLAFOND, e) - d.seuil) * COUP);
  // attaque : il s'envole si je n'appuie pas, je reviens dans sa roue si je tiens ; plus il est usé, moins il a d'avance
  const but = d.issue === 'gagne' ? -40 : d.issue === 'perdu' ? 18
    : phase === 'attaque' ? Math.max(2, Math.min(22, 3 + (d.seuil + 0.25 - e) * 40))
    : phase === 'final' ? 1 + d.vie * 0.5
    : phase === 'oubli' ? -14 : 4;
  d.ecart += Math.max(-2.5, Math.min(2.5, (but - d.ecart) * 0.3));
}

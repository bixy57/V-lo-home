// Le lièvre : un coureur qui roule à une allure fixe (W/kg) et que l'on suit.
import type { Kit } from './avatar';

export const HARE_ID = 'hare';
export const HARE_KIT: Kit = { base: '#ffc914', stripe: '#16181b', pattern: 'chevron', helmet: '#ffc914', frame: '#16181b' };
export const HARE_MIN = 1, HARE_MAX = 6;

export interface HareCfg { on: boolean; wkg: number; waits: boolean }
const KEY = 'hare';
export function loadHare(): HareCfg {
  let c: Partial<HareCfg> = {};
  try { c = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* réglages par défaut */ }
  return { on: !!c.on, wkg: clampWkg(Number(c.wkg) || 2.5), waits: c.waits !== false };
}
export const saveHare = (c: HareCfg) => localStorage.setItem(KEY, JSON.stringify(c));
export const clampWkg = (w: number) => Math.round(Math.max(HARE_MIN, Math.min(HARE_MAX, w)) * 10) / 10;

/** Départ : dix mètres devant, pour l'avoir tout de suite en vue. */
export const HARE_START_M = 10;

/**
 * « Il m'attend » : part de sa vitesse qu'il garde selon son avance.
 * Pleine allure jusqu'à 25 m, puis il lève le pied ; à 75 m il s'arrête.
 */
export const harePace = (aheadM: number) => Math.max(0, Math.min(1, 1 - (aheadM - 25) / 50));

export const wkgText = (w: number) => w.toFixed(1).replace('.', ',');

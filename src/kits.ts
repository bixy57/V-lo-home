// Maillots et cadres attribués aux autres cyclistes : à part, pour ne pas charger toute la 3D dès l'accueil.
import type { Kit } from './avatar';

/** Couleur de maillot stable pour un identifiant (adversaires). */
const PALETTE: Kit[] = [
  { base: '#1f8a4c', stripe: '#ffffff', pattern: 'band', helmet: '#ffffff' },
  { base: '#e3b505', stripe: '#1a1a1a', pattern: 'halves', helmet: '#1a1a1a' },
  { base: '#7b3fe4', stripe: '#ffd23f', pattern: 'chevron', helmet: '#f2f2f2' },
  { base: '#d7263d', stripe: '#ffffff', pattern: 'stripes', helmet: '#d7263d' },
  { base: '#1b98e0', stripe: '#0b2545', pattern: 'band', helmet: '#0b2545' },
  { base: '#f5f5f5', stripe: '#e4572e', pattern: 'chevron', helmet: '#e4572e' },
  { base: '#0b3954', stripe: '#bfd7ea', pattern: 'halves', helmet: '#bfd7ea' },
  { base: '#ff8c42', stripe: '#2d3047', pattern: 'stripes', helmet: '#2d3047' },
];
const FRAMES = ['#20252c', '#e9edf1', '#b3202a', '#1d4e89', '#2f2f2f', '#c9a227'];
export function hashId(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function kitFor(id: string): Kit { return PALETTE[hashId(id) % PALETTE.length]; }
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const close = (a: string, b: string) => rgb(a).reduce((s, v, i) => s + Math.abs(v - rgb(b)[i]), 0) < 120;
/** Maillot d'un autre membre du groupe. S'il ressemble au mien (celui de départ, souvent), je lui en prête un autre : sinon, qui est qui ? */
export function apart(id: string, mine: Kit, kit?: Kit): Kit {
  if (kit && (!close(kit.base, mine.base) || kit.pattern !== mine.pattern)) return kit;
  let own = kitFor(id);
  for (let i = 0; close(own.base, mine.base); i++) own = PALETTE[(hashId(id) + i) % PALETTE.length];
  return { ...kit, ...own, run: kit?.run };
}
export function frameFor(id: string) { return FRAMES[(hashId(id) >> 4) % FRAMES.length]; }

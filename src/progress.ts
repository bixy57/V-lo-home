// Progression : XP, niveaux, badges et équipements à débloquer. Tout est stocké sur le téléphone.
import type { Kit } from './avatar';

export interface RideStats {
  durationS: number;
  distanceM: number;
  kj: number;
  climbM: number;
  draftS: number;
  powerUpsUsed: number;
  segmentPRs: number;
  segmentsDone: number;
  ftpTest: boolean;
  planSession: boolean;
  route: boolean;
}

export interface Progress {
  xp: number;
  totalKm: number;
  totalClimbM: number;
  totalDraftS: number;
  rides: number;
  rideDates: string[]; // ISO, les 30 dernières
  badges: string[];
  jersey: string;
  helmet: string;
  bike?: string;
  hair?: string;
  glasses?: string;
  gloves?: string;
}

const KEY = 'progress';

export function loadProgress(): Progress {
  const def: Progress = { xp: 0, totalKm: 0, totalClimbM: 0, totalDraftS: 0, rides: 0, rideDates: [], badges: [], jersey: 'orange', helmet: 'blanc' };
  try { return { ...def, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return def; }
}
export const saveProgress = (p: Progress) => localStorage.setItem(KEY, JSON.stringify(p));

/** XP cumulée nécessaire pour atteindre le niveau n (niveau 1 = 0). */
export const xpForLevel = (n: number) => Math.round(400 * (n - 1) ** 1.35);
export function levelOf(xp: number) {
  let n = 1;
  while (xpForLevel(n + 1) <= xp && n < 50) n++;
  return { level: n, cur: xp - xpForLevel(n), next: xpForLevel(n + 1) - xpForLevel(n) };
}

// ---- Équipements ----
export interface Jersey { id: string; name: string; level: number; /** gagné avec ce badge, pas avec les niveaux */ badge?: string; base: string; stripe?: string; pattern?: Kit['pattern'] }
export const JERSEYS: Jersey[] = [
  { id: 'orange', name: 'Orange maison', level: 1, base: '#ff7a1a', stripe: 'rgba(255,255,255,.3)', pattern: 'band' },
  { id: 'lagon', name: 'Lagon', level: 1, base: '#1f6cb4', stripe: '#a9d6c6', pattern: 'duo' },
  { id: 'degrade', name: 'Blanc et noir', level: 1, base: '#f3f5f7', stripe: '#14171d', pattern: 'fade' },
  { id: 'bleu', name: 'Bleu lac', level: 2, base: '#2b7de9', stripe: '#ffffff', pattern: 'band' },
  { id: 'mirabelle', name: 'Mirabelle', level: 3, base: '#e6c229', stripe: '#2a5f2a', pattern: 'halves' },
  { id: 'sapin', name: 'Sapin des Vosges', level: 5, base: '#1f6b3a', stripe: '#cfe9d6', pattern: 'stripes' },
  { id: 'chardon', name: 'Chardon', level: 7, base: '#7b3fb8', stripe: '#f2c94c', pattern: 'chevron' },
  { id: 'gres', name: 'Grès rose', level: 10, base: '#c4574a', stripe: '#f6d7c3', pattern: 'stripes' },
  { id: 'nuit', name: 'Nuit étoilée', level: 13, base: '#141b2e', stripe: '#ffd34d', pattern: 'chevron' },
  { id: 'boxeur', name: 'Boxeur de Cuvry', level: 1, badge: 'boxeur', base: '#9aa0a8', stripe: '#d3202c', pattern: 'band' },
  { id: 'fusee', name: 'La Fusée', level: 1, badge: 'fusee', base: '#d3ee14', stripe: '#14171d', pattern: 'band' },
  { id: 'or', name: 'Or massif', level: 18, base: '#d4a72c', stripe: '#111111', pattern: 'halves' },
];
export const BIKES: { id: string; name: string; level: number; color: string; fade?: Kit['fade']; bottles?: boolean }[] = [
  { id: 'carbone', name: 'Carbone', level: 1, color: '#20252c' },
  { id: 'blanc', name: 'Blanc nacré', level: 1, color: '#e9edf1' },
  { id: 'menthe', name: 'Menthe et noir', level: 1, color: '#9fdcaa', fade: 'top', bottles: true },
  { id: 'orange', name: 'Orange et noir', level: 1, color: '#d0601c', fade: 'front' },
  { id: 'rouge', name: 'Rouge course', level: 3, color: '#c8262c' },
  { id: 'bleu', name: 'Bleu électrique', level: 6, color: '#1f5fd1' },
  { id: 'vert', name: 'Vert sapin', level: 9, color: '#1d5a35' },
  { id: 'cuivre', name: 'Cuivre', level: 12, color: '#b4652f' },
  { id: 'or', name: 'Or', level: 20, color: '#d9ad33' },
];
export const HELMETS = [
  { id: 'blanc', name: 'Blanc', level: 1, color: '#f7f7f7' },
  { id: 'noir', name: 'Noir mat', level: 2, color: '#22262b' },
  { id: 'rouge', name: 'Rouge', level: 4, color: '#e5484d' },
  { id: 'chrome', name: 'Chrome', level: 8, color: '#c9d1d9' },
  { id: 'or', name: 'Or', level: 15, color: '#e0b43a' },
];
export const HAIRS = [
  { id: 'brun', name: 'Cheveux bruns', level: 1, color: '#3a2a20' },
  { id: 'noir', name: 'Cheveux noirs', level: 1, color: '#17151a' },
  { id: 'blond', name: 'Cheveux blonds', level: 1, color: '#c8a164' },
  { id: 'roux', name: 'Cheveux roux', level: 1, color: '#9c4a22' },
  { id: 'gris', name: 'Cheveux gris', level: 1, color: '#b4b7b9' },
];
export const GLASSES: { id: string; name: string; level: number; color: string; rim?: string }[] = [
  { id: 'noires', name: 'Lunettes noires', level: 1, color: '#10131a' },
  { id: 'blanches', name: 'Monture blanche', level: 1, color: '#2b2832', rim: '#f4f6f7' },
  { id: 'miroir', name: 'Blanches, verre bleu', level: 1, color: '#1c6271', rim: '#f4f6f7' },
];
export const GLOVES = [
  { id: 'noirs', name: 'Gants noirs', level: 1, color: '#1b1e23' },
  { id: 'fluo', name: 'Gants fluo', level: 1, color: '#d3ec3a' },
  { id: 'blancs', name: 'Gants blancs', level: 1, color: '#eef0f2' },
];

/** Tenues complètes, à mettre en un seul toucher ; `img` : le cycliste 3D ainsi habillé. */
export type Outfit = Pick<Progress, 'jersey' | 'helmet' | 'bike' | 'hair' | 'glasses' | 'gloves'>;
export const LOOKS: { id: string; name: string; img: string; wear: Outfit }[] = [
  { id: 'maison', name: 'Orange maison', img: './perso.webp', wear: { jersey: 'orange', helmet: 'blanc', bike: 'carbone', hair: 'brun', glasses: 'noires', gloves: 'noirs' } },
  { id: 'lagon', name: 'Lagon et menthe', img: './perso-lagon.webp', wear: { jersey: 'lagon', helmet: 'blanc', bike: 'menthe', hair: 'brun', glasses: 'miroir', gloves: 'fluo' } },
  { id: 'cuivre', name: 'Blanc et orange', img: './perso-cuivre.webp', wear: { jersey: 'degrade', helmet: 'blanc', bike: 'orange', hair: 'gris', glasses: 'blanches', gloves: 'noirs' } },
];
export const lookOf = (id?: string) => LOOKS.find((l) => l.id === id) ?? LOOKS[0];
/** La tenue complète portée en ce moment, s'il n'y a pas eu de changement pièce par pièce. */
export const lookWorn = (p: Outfit) => LOOKS.find((l) => { const a = kitOf(l.wear), b = kitOf(p); return JSON.stringify(a) === JSON.stringify(b); });

export function kitOf(p: Outfit): Kit {
  const pick = <T extends { id: string }>(l: T[], id?: string) => l.find((x) => x.id === id) ?? l[0];
  const j = pick(JERSEYS, p.jersey), bk = pick(BIKES, p.bike), g = pick(GLASSES, p.glasses);
  return {
    base: j.base, stripe: j.stripe, pattern: j.pattern, helmet: pick(HELMETS, p.helmet).color,
    frame: bk.color, fade: bk.fade, bottles: bk.bottles,
    hair: pick(HAIRS, p.hair).color, rim: g.rim, lens: g.color, glove: pick(GLOVES, p.gloves).color,
  };
}

// ---- Badges ----
export interface Badge { id: string; icon: string; name: string; desc: string; test: (p: Progress, r: RideStats) => boolean }
export const BADGES: Badge[] = [
  { id: 'first', icon: '🚲', name: 'Premier tour de roue', desc: 'Terminer une première sortie', test: (p) => p.rides >= 1 },
  { id: 'hour', icon: '⏱️', name: 'Une heure pleine', desc: 'Rouler 1 h d’affilée', test: (_, r) => r.durationS >= 3600 },
  { id: 'long', icon: '🛣️', name: 'Grand fond', desc: 'Rouler 3 h d’affilée', test: (_, r) => r.durationS >= 3 * 3600 },
  { id: 'km100', icon: '💯', name: '100 km', desc: '100 km cumulés', test: (p) => p.totalKm >= 100 },
  { id: 'km1000', icon: '🌍', name: '1 000 km', desc: '1 000 km cumulés', test: (p) => p.totalKm >= 1000 },
  { id: 'climb1000', icon: '⛰️', name: 'Grimpeur', desc: '1 000 m de D+ en une sortie', test: (_, r) => r.climbM >= 1000 },
  { id: 'everest', icon: '🏔️', name: 'Everest', desc: '8 848 m de D+ cumulés', test: (p) => p.totalClimbM >= 8848 },
  { id: 'draft', icon: '🌀', name: 'Suceur de roue', desc: '10 min dans l’aspiration en une sortie', test: (_, r) => r.draftS >= 600 },
  { id: 'powerup', icon: '🎁', name: 'Opportuniste', desc: 'Utiliser 3 bonus en une sortie', test: (_, r) => r.powerUpsUsed >= 3 },
  { id: 'segment', icon: '🏁', name: 'Chasseur de segments', desc: 'Boucler 5 segments en une sortie', test: (_, r) => r.segmentsDone >= 5 },
  { id: 'pr', icon: '🥇', name: 'Record perso', desc: 'Battre un de tes records de segment', test: (_, r) => r.segmentPRs >= 1 },
  { id: 'ftp', icon: '🧪', name: 'Labo', desc: 'Aller au bout d’un test FTP', test: (_, r) => r.ftpTest },
  { id: 'plan', icon: '📅', name: 'Assidu', desc: 'Valider une séance de plan', test: (_, r) => r.planSession },
  { id: 'boxeur', icon: '🥊', name: 'Boxeur de Cuvry', desc: 'Réussir le chapitre 1 du mode histoire', test: () => false }, // donné par histoire.ts
  { id: 'fusee', icon: '🚀', name: 'Plus vite que la Fusée', desc: 'Battre le boss du sprint, chapitre 2 du mode histoire', test: () => false },
  { id: 'week5', icon: '🔥', name: 'Semaine de feu', desc: '5 sorties en 7 jours', test: (p) => p.rideDates.filter((d) => Date.now() - Date.parse(d) < 7 * 86400000).length >= 5 },
];

export interface RideReward { xp: number; levelBefore: number; levelAfter: number; newBadges: Badge[]; unlocked: string[] }

/** Enregistre une sortie et calcule les récompenses. */
export function awardRide(r: RideStats): RideReward {
  const p = loadProgress();
  const before = levelOf(p.xp).level;
  // 1 XP par 2 kJ, + 20 XP par km en parcours, + bonus segments et records
  let xp = Math.round(r.kj / 2) + (r.route ? Math.round(r.distanceM / 50) : 0) + r.segmentsDone * 25 + r.segmentPRs * 50;
  if (r.ftpTest) xp += 100;
  if (r.planSession) xp += 75;
  p.rides += 1;
  p.totalKm += r.distanceM / 1000;
  p.totalClimbM += r.climbM;
  p.totalDraftS += r.draftS;
  p.rideDates = [new Date().toISOString(), ...p.rideDates].slice(0, 30);
  const newBadges = BADGES.filter((b) => !p.badges.includes(b.id) && b.test(p, r));
  xp += newBadges.length * 100;
  p.badges.push(...newBadges.map((b) => b.id));
  p.xp += xp;
  const after = levelOf(p.xp).level;
  saveProgress(p);
  const unlocked = [...JERSEYS, ...HELMETS, ...BIKES].filter((e) => e.level > before && e.level <= after).map((e) => e.name);
  return { xp, levelBefore: before, levelAfter: after, newBadges, unlocked };
}

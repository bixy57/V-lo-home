// Progression : XP, niveaux, badges et équipements à débloquer. Tout est stocké sur le téléphone.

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
export interface Jersey { id: string; name: string; level: number; base: string; stripe?: string; pattern?: 'band' | 'stripes' | 'halves' | 'chevron' }
export const JERSEYS: Jersey[] = [
  { id: 'orange', name: 'Orange maison', level: 1, base: '#ff7a1a', stripe: 'rgba(255,255,255,.3)', pattern: 'band' },
  { id: 'bleu', name: 'Bleu lac', level: 2, base: '#2b7de9', stripe: '#ffffff', pattern: 'band' },
  { id: 'mirabelle', name: 'Mirabelle', level: 3, base: '#e6c229', stripe: '#2a5f2a', pattern: 'halves' },
  { id: 'sapin', name: 'Sapin des Vosges', level: 5, base: '#1f6b3a', stripe: '#cfe9d6', pattern: 'stripes' },
  { id: 'chardon', name: 'Chardon', level: 7, base: '#7b3fb8', stripe: '#f2c94c', pattern: 'chevron' },
  { id: 'gres', name: 'Grès rose', level: 10, base: '#c4574a', stripe: '#f6d7c3', pattern: 'stripes' },
  { id: 'nuit', name: 'Nuit étoilée', level: 13, base: '#141b2e', stripe: '#ffd34d', pattern: 'chevron' },
  { id: 'or', name: 'Or massif', level: 18, base: '#d4a72c', stripe: '#111111', pattern: 'halves' },
];
export const BIKES = [
  { id: 'carbone', name: 'Carbone', level: 1, color: '#20252c' },
  { id: 'blanc', name: 'Blanc nacré', level: 1, color: '#e9edf1' },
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

// Course virtuelle : peloton de partenaires, départ groupé, primes (sprint / GPM), écarts en secondes, groupes nommés.
import type { Segment } from './segments';

export type Role = 'rouleur' | 'grimpeur' | 'sprinteur';
export interface Bot {
  id: string;
  name: string;
  first: string;
  wkg: number;
  role: Role;
  d: number;
  v: number;
  /** file de départ */
  lane?: number;
  /** décalage de phase pour la variation d'allure */
  phase: number;
  /** niveau relatif à toi */
  wkgRel: number;
  /** réserve d'effort au-dessus de son allure (J) */
  reserve: number;
  attackUntil?: number;
  /** lièvre qui m'attend : part de sa vitesse qu'il garde (1 par défaut) */
  pace?: number;
}

const NAMES = ['Lou', 'Sam', 'Noa', 'Max', 'Léo', 'Zoé', 'Tom', 'Inès', 'Hugo', 'Lina', 'Jules', 'Emma', 'Paul', 'Rose', 'Nils', 'Lise', 'Yann', 'Clara', 'Théo'];
/** Niveau relatif à ta FTP/kg : quelques plus forts que toi, la plupart un peu en dessous. */
const LEVELS = [0.62, 0.72, 0.85, 1.04, 0.95, 0.9, 0.8, 1.08, 0.97, 0.88, 0.76, 1.0, 0.92, 0.83, 1.06, 0.7, 0.94, 0.86, 0.98];
const ROLES: Role[] = ['rouleur', 'grimpeur', 'sprinteur'];
export const LANES = [-2.4, -1.2, 0, 1.2, 2.4];
export const MY_LANE = 1.2;

/** Partenaires placés en grille de départ autour de toi (5 de front, 2 m entre les rangs). */
export function makeBots(n: number, myWkg: number, startD: number, packStart: boolean): Bot[] {
  const bots: Bot[] = [];
  // places de la grille : rang 0 devant toi, toi au rang 1 dans la file 1.2 m
  // au départ d'un parcours (0 m) personne ne peut être derrière la ligne : tu pars alors du dernier rang
  const rows = Math.ceil((n + 1) / 5);
  const myRow = startD >= rows * 2 ? Math.min(1, rows - 1) : rows - 1;
  const slots: { row: number; lane: number }[] = [];
  for (let row = 0; slots.length < n; row++)
    for (const lane of [0, 1, 2, 3, 4]) if (!(row === myRow && lane === 3) && slots.length < n) slots.push({ row, lane });
  for (let i = 0; i < n; i++) {
    const wkg = myWkg * LEVELS[i % LEVELS.length];
    const first = NAMES[i % NAMES.length];
    const d = packStart ? startD + (myRow - slots[i].row) * 2 : startD + 25 + i * 40;
    bots.push({ id: `bot-${i + 1}`, first, lane: packStart ? LANES[slots[i].lane] : undefined, name: `${first} · ${wkg.toFixed(1)} W/kg`, wkg, role: ROLES[i % 3], d: Math.max(0, d), v: packStart ? 0 : 7, phase: i * 1.7, wkgRel: LEVELS[i % LEVELS.length], reserve: RESERVE });
  }
  return bots;
}

/** Ce que voit un partenaire autour de lui. */
export interface BotView {
  massKg: number;
  grade: number;
  t: number;
  toPrime: { kind: 'sprint' | 'climb'; m: number } | null;
  /** roue la plus proche devant (écart en m, vitesse m/s) */
  wheel: { gapM: number; v: number } | null;
  /** quelqu'un dans sa roue (moins de 8 m derrière) */
  followed: boolean;
  /** puissance qu'il lui faut pour rouler à cette vitesse (avec son abri actuel) */
  powerFor: (v: number) => number;
}

/**
 * Puissance d'un partenaire, comme un vrai coureur de groupe :
 * - il tient sa propre allure (W/kg fixé par rapport à toi) quand il est seul ;
 * - s'il a une roue devant lui, il la suit en dosant son effort (jusqu'à +25 % tant qu'il a des réserves) ;
 * - en tête de groupe il partage le travail au lieu de s'envoler ;
 * - grimpeurs et sprinteurs s'emploient à l'approche des primes, et les plus forts attaquent parfois.
 */
export function botWatts(b: Bot, v: BotView) {
  const base = b.wkg * v.massKg * (1 + 0.03 * Math.sin(v.t / 37 + b.phase)) *
    (v.grade > 3 ? (b.role === 'grimpeur' ? 1.1 : 1.04) : v.grade < -2 ? 0.55 : 1);
  let cap = base * 1.25;
  let want = base;
  const tp = v.toPrime;
  const sprint = tp && tp.kind === 'sprint' && tp.m > 0 && tp.m < 250;
  const kom = tp && tp.kind === 'climb' && tp.m > 0 && tp.m < 400;
  if (b.attackUntil && v.t < b.attackUntil) want = base * 1.3;
  else if (sprint) { cap = base * (b.role === 'sprinteur' ? 1.9 : 1.45); want = cap; }
  else if (kom) { cap = base * (b.role === 'grimpeur' ? 1.4 : 1.15); want = cap; }
  else if (v.wheel && v.wheel.gapM < 30) {
    // rester dans la roue : vitesse de celui de devant, plus un peu pour boucher le trou
    const target = v.wheel.v + Math.max(-0.6, Math.min(1.2, (v.wheel.gapM - 1.2) * 0.12));
    want = v.powerFor(Math.max(0, target));
  } else if (v.followed) want = base * 0.94;
  // attaque : de temps en temps, un coureur fort qui a des réserves tente sa chance en montée
  if (!b.attackUntil || v.t > b.attackUntil + 120) {
    if (b.wkgRel >= 0.97 && v.grade > 3 && b.reserve > 12000 && Math.random() < 1 / 240) b.attackUntil = v.t + 40;
  }
  want = Math.max(base * 0.3, Math.min(cap, want));
  // réserve anaérobie (comme le W' des tests) : au-dessus de son allure, elle se vide ; en dessous, elle se recharge
  if (want > base) {
    if (b.reserve <= 0) want = base;
    else b.reserve -= want - base;
  } else b.reserve = Math.min(RESERVE, b.reserve + (base - want) * 0.6 + 40);
  return want;
}
const RESERVE = 18000;

// ---------- Primes ----------
export interface Prime {
  id: string;
  kind: 'sprint' | 'climb';
  name: string;
  atM: number;
  points: number[];
  order: string[];
}
export function makePrimes(segs: Segment[]): Prime[] {
  let s = 0, c = 0;
  return segs.map((sg) => {
    if (sg.kind === 'sprint') return { id: sg.id, kind: 'sprint' as const, name: `Sprint ${++s}`, atM: sg.endM, points: [5, 3, 1], order: [] };
    const big = (sg.endM - sg.startM) * sg.avgGrade;
    const pts = big > 40000 ? [15, 10, 6] : big > 15000 ? [10, 6, 3] : [5, 3, 1];
    return { id: sg.id, kind: 'climb' as const, name: `GPM ${++c}`, atM: sg.endM, points: pts, order: [] };
  });
}

// ---------- Écarts en temps ----------
/** Historique (temps, distance) de chaque coureur, pour mesurer l'écart réel en secondes au passage d'un même point. */
export class GapClock {
  private hist = new Map<string, { t: number[]; d: number[] }>();
  record(id: string, t: number, d: number) {
    let h = this.hist.get(id);
    if (!h) this.hist.set(id, (h = { t: [], d: [] }));
    const n = h.t.length;
    if (n && h.d[n - 1] > d) { h.t.length = 0; h.d.length = 0; } // demi-tour / remise à zéro
    h.t.push(t); h.d.push(d);
    if (h.t.length > 4000) { h.t.splice(0, 1000); h.d.splice(0, 1000); }
  }
  /** Instant où `id` est passé à la distance d (interpolé), ou null si on n'a pas l'info. */
  timeAt(id: string, d: number): number | null {
    const h = this.hist.get(id);
    if (!h || !h.d.length || d < h.d[0] || d > h.d[h.d.length - 1]) return null;
    let lo = 0, hi = h.d.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (h.d[mid] < d) lo = mid; else hi = mid; }
    const dd = h.d[hi] - h.d[lo];
    return dd <= 0 ? h.t[hi] : h.t[lo] + ((d - h.d[lo]) / dd) * (h.t[hi] - h.t[lo]);
  }
  /** Écart en secondes de « behind » (à la distance d) derrière « ahead ». */
  gap(aheadId: string, behindD: number, now: number, aheadD: number, speedMs: number) {
    const t = this.timeAt(aheadId, behindD);
    if (t !== null) return Math.max(0, now - t);
    return Math.max(0, (aheadD - behindD) / Math.max(3, speedMs));
  }
  clear() { this.hist.clear(); }
}

export interface RaceRider { id: string; name: string; d: number; speed: number; me: boolean; kit?: { base: string } }
export interface Group { name: string; riders: RaceRider[]; gapS: number }

/** Découpe la course en groupes (cassure dès 2 s) et leur donne un nom. */
export function makeGroups(all: RaceRider[], clock: GapClock, now: number): Group[] {
  const sorted = [...all].sort((a, b) => b.d - a.d);
  if (!sorted.length) return [];
  const groups: { riders: RaceRider[]; gapS: number }[] = [{ riders: [sorted[0]], gapS: 0 }];
  const lead = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1], r = sorted[i];
    const dt = clock.gap(prev.id, r.d, now, prev.d, r.speed / 3.6);
    if (dt >= 2) groups.push({ riders: [r], gapS: clock.gap(lead.id, r.d, now, lead.d, r.speed / 3.6) });
    else groups[groups.length - 1].riders.push(r);
  }
  if (groups.length === 1) return [{ name: 'Peloton', ...groups[0] }];
  let pi = 0;
  groups.forEach((g, i) => { if (g.riders.length > groups[pi].riders.length) pi = i; });
  if (groups[pi].riders.length < 3) pi = -1; // pas de vrai peloton : course éclatée
  let behind = 1;
  return groups.map((g, i) => {
    const n = g.riders.length;
    let name: string;
    if (i === pi) name = 'Peloton';
    else if (i === 0) name = n === 1 ? 'Seul en tête' : pi === -1 ? 'Tête de course' : 'Échappée';
    else if (pi !== -1 && i < pi) name = n === 1 ? 'Poursuivant' : 'Contre';
    else if (i === groups.length - 1 && n >= 3 && groups.length > 2) name = 'Gruppetto';
    else name = n === 1 ? 'Lâché' : `Groupe ${++behind}`;
    return { name, ...g };
  });
}

/** Choisit une file libre pour chaque coureur (pas deux roues au même endroit), toi restant dans ta file. */
export function assignLanes(riders: { id: string; d: number }[], myD: number, prev: Map<string, number>) {
  const out = new Map<string, number>();
  const placed: { d: number; lane: number }[] = [{ d: myD, lane: MY_LANE }];
  for (const r of [...riders].sort((a, b) => Math.abs(a.d - myD) - Math.abs(b.d - myD))) {
    const want = prev.get(r.id) ?? (r as { lane?: number }).lane ?? LANES[(r.id.length * 7 + r.id.charCodeAt(r.id.length - 1)) % LANES.length];
    const free = (lane: number) => !placed.some((p) => p.lane === lane && Math.abs(p.d - r.d) < 1.9);
    const lane = [...LANES].sort((a, b) => Math.abs(a - want) - Math.abs(b - want)).find(free) ?? want;
    out.set(r.id, lane);
    placed.push({ d: r.d, lane });
  }
  return out;
}

// Course virtuelle : peloton de partenaires, départ groupé, primes (sprint / GPM), écarts en secondes, groupes nommés.
import type { Segment } from './segments';

export type Role = 'rouleur' | 'grimpeur' | 'sprinteur';
/** Les jambes d'un coureur face à mes attaques. */
export interface Legs {
  /** ce qui lui reste (LEGS = frais, 0 = il craque) */
  legs?: number;
  /** il a craqué : il ne suit plus */
  cracked?: boolean;
  /** il a récupéré et revient vers moi */
  chasing?: boolean;
}
export interface Bot extends Legs {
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
  /** place autour de toi dans le peloton (m) */
  slot: number;
  /** mètres de liberté en plus vers l'avant, en ce moment */
  free?: number;
  /** puissance du moment (W) */
  watts?: number;
  /** niveau relatif à toi */
  wkgRel: number;
  /** réserve d'effort au-dessus de son allure (J) */
  reserve: number;
  attackUntil?: number;
  /** lièvre qui m'attend : part de sa vitesse qu'il garde (1 par défaut) */
  pace?: number;
}

const NAMES = ['Micil', 'Sam', 'Noa', 'Max', 'Léo', 'Zoé', 'Tom', 'Inès', 'Hugo', 'Lina', 'Jules', 'Emma', 'Paul', 'Rose', 'Nils', 'Lise', 'Yann', 'Clara', 'Théo'];
/** Niveau relatif à ta FTP/kg : le premier est le meilleur, 10 % plus fort que toi ; les autres roulent autour de ton niveau. */
export const BEST = 1.1;
const LEVELS = [BEST, 0.95, 1.0, 0.9, 1.04, 0.97, 0.88, 1.02, 0.93, 0.99, 0.86, 1.05, 0.96, 0.91, 1.01, 0.87, 0.98, 0.94, 1.03];
/** Place de chacun autour de toi (m) : devant si positif, derrière si négatif. */
const SLOTS = [16, -7, 5, -12, 12, 3, -16, 9, -4, 11, -20, 22, 7, -9, 16, -24, 26, -14, 20];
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
    const d = packStart ? startD + (myRow - slots[i].row) * 2 : startD + SLOTS[i % SLOTS.length];
    bots.push({ id: `bot-${i + 1}`, first, lane: packStart ? LANES[slots[i].lane] : undefined, name: `${first} · ${wkg.toFixed(1)} W/kg`, wkg, role: ROLES[i % 3], d: Math.max(0, d), v: packStart ? 0 : 7, phase: i * 1.7, wkgRel: LEVELS[i % LEVELS.length], slot: SLOTS[i % SLOTS.length], reserve: RESERVE });
  }
  return bots;
}

/** En course, le peloton reste groupé jusque-là ; ensuite chacun fait son sprint. */
export const FINALE_M = 1000;

/**
 * Effort du peloton par rapport au tien : il suit ta puissance des 30 dernières secondes environ,
 * donc il se promène quand tu te promènes et accélère quand tu accélères.
 */
export function packEffort(prev: number, myW: number, ftp: number) {
  const now = Math.max(0.35, Math.min(1.3, myW / Math.max(1, ftp)));
  return prev + (now - prev) / 30;
}

const LEGS = 10;
/** Dans les roues, chacun tient un peu plus que son niveau. */
const SHELTER = 1.1;

/**
 * Ton attaque l'use (`effort` = ta puissance des dernières secondes / ta FTP, `level` = son niveau / ta FTP).
 * Il tient 10 % au-dessus de son niveau ; au-delà ses jambes se vident, d'autant plus vite que tu appuies : à 150 %, le meilleur
 * craque en une demi-minute environ. Il récupère quand tu relâches, puis revient.
 * Renvoie le terrain qu'il perd à cet instant (m/s), 0 si tu ne le mets pas dans le rouge.
 */
export function tire(b: Legs, level: number, effort: number) {
  const over = effort - level * SHELTER;
  b.legs = Math.max(0, Math.min(LEGS, (b.legs ?? LEGS) - (over > 0 ? over : over * 0.5)));
  if (b.legs <= 0) { b.cracked = true; b.chasing = false; }
  else if (b.cracked && b.legs > LEGS / 2) { b.cracked = false; b.chasing = true; }
  return b.cracked && over > 0 ? Math.min(2.5, 0.6 + over * 3) : 0;
}

/** Vitesse d'un coureur qui a craqué : la sienne, et toujours moins que la tienne tant que tu attaques. */
export const crackedSpeed = (v: number, from: number, myV: number, loss: number) =>
  Math.max(0, from + Math.max(-0.5, Math.min(1, (loss ? Math.min(v, myV - loss) : v) - from)));

/** Retour d'un coureur distancé : 2 m/s de mieux que toi, pas plus. */
export const CHASE = 2;

/**
 * Rester avec toi : chacun roule librement autour de sa place, et plus il s'en écarte, plus il se cale sur ta vitesse
 * (il lève le pied devant, il revient derrière). Renvoie sa nouvelle vitesse (m/s), une fois par seconde.
 * `free` : mètres de liberté en plus vers l'avant (le meilleur en montée, une attaque, un sprint).
 */
export function stayWithMe(b: Bot, from: number, aheadM: number, myV: number, free: number) {
  // la liberté va et vient peu à peu : jamais de coup de frein en haut d'une côte
  const f = (b.free = (b.free ?? 0) + Math.max(-0.7, Math.min(2, free - (b.free ?? 0))));
  const off = aheadM - b.slot, room = 5;
  const e = off > room + f ? off - room - f : off < -room ? off + room : 0;
  // à l'arrêt, tout le monde t'attend
  const pull = myV < 0.5 ? 1 : Math.min(1, Math.abs(e) / 12);
  if (b.chasing && e === 0) b.chasing = false;
  const back = Math.max(-3, Math.min(b.chasing ? CHASE : 5, -e * 0.15));
  const aim = b.v + (Math.max(0, myV + back) - b.v) * pull;
  // ni coup de frein ni démarrage brutal
  return Math.max(0, from + Math.max(-3, Math.min(2.5, aim - from)));
}

/** Ce que voit un partenaire autour de lui. */
export interface BotView {
  /** effort du peloton par rapport à la FTP (1 = à fond) */
  effort: number;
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
 * - il tient sa propre allure (son niveau × l'effort du peloton) quand il est seul ;
 * - s'il a une roue devant lui, il la suit en dosant son effort (jusqu'à +25 % tant qu'il a des réserves) ;
 * - en tête de groupe il partage le travail au lieu de s'envoler ;
 * - grimpeurs et sprinteurs s'emploient à l'approche des primes, et les plus forts attaquent parfois.
 */
export function botWatts(b: Bot, v: BotView) {
  const base = b.wkg * v.massKg * v.effort * (1 + 0.03 * Math.sin(v.t / 37 + b.phase)) *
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

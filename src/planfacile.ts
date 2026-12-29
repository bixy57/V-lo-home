// Plan en quatre questions (but, jours, temps, durée) et tout ce qui adapte un plan en cours de route :
// ressenti après la séance, version douce, séances manquées. Aucun accès à la page : tout se teste à part.
import type { GoalPlan, GoalSession, GoalWeek } from './goalplan';
import type { PlanProgress, Step, Workout } from './workout';
import { WORKOUTS } from './workout';

export type But = 'reprendre' | 'forme' | 'puissance' | 'grimper';
export interface Choix { but: But; jours: number[]; minutes: number; semaines: number }
export const BUTS: Record<But, { label: string; aide: string }> = {
  reprendre: { label: 'M’y remettre', aide: 'Tu débutes ou tu n’as pas roulé depuis longtemps : on commence tout en douceur.' },
  forme: { label: 'Être en forme', aide: 'De l’endurance, et un peu d’intensité pour gagner du souffle.' },
  puissance: { label: 'Rouler plus vite', aide: 'Des efforts de plus en plus longs près de ta limite, pour faire monter ta FTP.' },
  grimper: { label: 'Mieux grimper', aide: 'Des efforts longs et de la force sur les pédales, comme dans un col.' },
};

const DAY_MS = 864e5;
const s = (label: string, min: number, from: number, to = from): Step => ({ label, durationS: Math.round(min * 60), from, to });
const cle = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const midi = (iso: string) => new Date(`${iso}T12:00:00`);
const plusJours = (iso: string, n: number) => { const d = midi(iso); d.setDate(d.getDate() + n); return cle(d); };
const jourDe = (d: Date) => (d.getDay() + 6) % 7; // 0 = lundi
const lundi = (d: Date) => plusJours(cle(d), -jourDe(d));
const jours = (de: string, a: string) => Math.round((midi(a).getTime() - midi(de).getTime()) / DAY_MS);

/** Endurance qui varie un peu, pour ne pas fixer le même chiffre pendant une heure. Moyenne proche de 67 %. */
export function endurance(min: number, pct = 67): Step[] {
  const out: Step[] = [];
  let left = min;
  for (let i = 0; left > 0.05; i++) {
    const [label, len, p]: [string, number, number] = i % 4 === 1 ? ['Jambes rapides (95 tours)', 3, pct - 2] : i % 4 === 3 ? ['Un peu plus soutenu', 5, pct + 6] : ['Endurance', 8, pct];
    const m = left - len < 3 ? left : len; // pas de bout de deux minutes à la fin
    out.push(s(label, m, p));
    left -= m;
  }
  return out;
}

export const testFtp = (id: string): GoalSession => ({ ...WORKOUTS.find((w) => w.id === 'ftp-ramp')!, id, test: true });

const chaud = (min: number) => (min < 40 ? 7 : 10);
const calme = (min: number) => (min < 40 ? 3 : 5);
function monte(id: string, name: string, min: number, core: Step[]): Workout {
  const used = core.reduce((t, x) => t + x.durationS, 0) / 60;
  const rest = Math.max(0, min - chaud(min) - calme(min) - used);
  return { id, name, steps: [s('Échauffement', chaud(min), 45, 70), ...core, ...endurance(rest), s('Retour au calme', calme(min), 60, 40)] };
}

export type Dur = 'allures' | 'tempo' | 'sweetspot' | 'seuil' | 'pma' | 'trente' | 'force' | 'col';
// effort (% FTP), longueur d'un bloc au début et à la fin du plan, récupération, minutes d'effort au début et à la fin
const DURS: Record<Dur, { nom: string; bloc: string; pct: number; len: [number, number]; rec: number; total: [number, number] }> = {
  allures: { nom: 'Changements d’allure', bloc: 'Un peu plus fort', pct: 78, len: [3, 6], rec: 3, total: [9, 24] },
  tempo: { nom: 'Tempo', bloc: 'Tempo', pct: 82, len: [8, 15], rec: 3, total: [16, 45] },
  sweetspot: { nom: 'Sweet spot', bloc: 'Sweet spot', pct: 90, len: [6, 15], rec: 4, total: [16, 45] },
  seuil: { nom: 'Seuil', bloc: 'Seuil', pct: 98, len: [5, 10], rec: 4, total: [15, 32] },
  pma: { nom: 'Grand souffle', bloc: 'Fort', pct: 113, len: [2, 3], rec: 3, total: [8, 18] },
  trente: { nom: 'Grand souffle', bloc: 'Fort', pct: 120, len: [0.5, 0.5], rec: 0.5, total: [5, 10] },
  force: { nom: 'Force', bloc: 'Force (60 tours)', pct: 84, len: [4, 6], rec: 3, total: [12, 30] },
  col: { nom: 'Comme dans un col', bloc: 'Montée (70 tours)', pct: 88, len: [8, 20], rec: 4, total: [16, 45] },
};
export function dur(kind: Dur, id: string, min: number, k: number): Workout {
  const d = DURS[kind], place = min - chaud(min) - calme(min);
  const mix = ([a, b]: [number, number]) => a + (b - a) * k;
  let len = d.len[0] < 1 ? d.len[0] : Math.round(mix(d.len));
  let n = Math.max(2, Math.round(mix(d.total) / len));
  if (len < 1) n = Math.min(n, Math.floor(place / (len + d.rec)));
  else {
    // deux blocs au moins ; s'ils débordent de la séance, le découpage qui garde le plus d'effort
    const tient = (k: number) => Math.min(len, Math.floor(place / k - d.rec));
    let best = 2;
    for (let k = 3; k <= n; k++) if (k * tient(k) > best * tient(best)) best = k;
    n = best; len = tient(best);
  }
  const core = Array.from({ length: n }, () => [s(d.bloc, len, d.pct), s('Récup', d.rec, 52)]).flat();
  return monte(id, `${d.nom} ${n} × ${len < 1 ? `${len * 60} s` : `${len} min`}`, min, core);
}

// les deux séances exigeantes de la semaine, qui tournent d'une semaine à l'autre
const MENU: Record<But, [Dur[], Dur[]]> = {
  reprendre: [['allures', 'allures', 'allures', 'tempo'], ['allures']],
  forme: [['tempo', 'sweetspot', 'tempo'], ['trente', 'force', 'pma']],
  puissance: [['sweetspot', 'sweetspot', 'seuil'], ['pma', 'seuil', 'trente']],
  grimper: [['col', 'sweetspot', 'col'], ['force', 'seuil', 'force']],
};

/** Jours des séances exigeantes : deux au plus, jamais deux jours de suite (la semaine boucle). */
export function joursDurs(j: number[]): number[] {
  const ecart = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
  if (j.length < 3) return [j[0]];
  let best: number[] = [j[0]];
  for (const a of j) for (const b of j) if (a < b && ecart(a, b) >= 2 && (best.length < 2 || ecart(a, b) > ecart(best[0], best[1]))) best = [a, b];
  return best;
}

/**
 * Trois semaines qui montent, une semaine légère, et on recommence.
 * `mesurer` : la FTP n'est qu'estimée, on la cherche dès la première semaine complète (sauf en reprise).
 */
export function planFacile(c: Choix, now = new Date(), mesurer = false): GoalPlan {
  const j = [...new Set(c.jours)].sort((a, b) => a - b), today = jourDe(now), durs = joursDurs(j);
  const reste = j.filter((d) => d >= today);
  const entame = reste.length > 0 && reste.length < j.length; // la semaine est déjà commencée
  let debut = lundi(now);
  if (!reste.length) debut = plusJours(debut, 7);
  const weeks: GoalWeek[] = [];
  const push = (phase: string, sessions: GoalSession[]) => {
    const min = sessions.reduce((t, x) => t + x.steps.reduce((a, st) => a + st.durationS, 0), 0) / 60;
    weeks.push({ phase, hours: Math.round((min / 60) * 10) / 10, startDate: plusJours(debut, weeks.length * 7), sessions });
  };
  const facile = (id: string, day: number, min: number): GoalSession => ({ ...monte(id, 'Endurance', min, []), day });
  const arrondi = (m: number) => Math.max(20, Math.round(m / 5) * 5);
  if (entame) push('Mise en route', reste.map((d, i) => facile(`g0-${i}`, d, arrondi(c.minutes * 0.8))));
  const decal = weeks.length;
  for (let w = 0; w < c.semaines; w++) {
    const k = c.semaines > 1 ? w / (c.semaines - 1) : 0, legere = w % 4 === 3, wi = w + decal;
    const part = legere ? 0.7 : c.but === 'reprendre' ? 0.7 + 0.3 * k : 0.85 + 0.15 * Math.min(1, k * 1.5);
    const min = arrondi(c.minutes * part), tour = w - Math.floor(w / 4); // rang parmi les semaines qui montent
    // en reprise : deux semaines d'endurance seule, puis une seule séance exigeante par semaine
    const nDurs = legere ? 0 : c.but === 'reprendre' ? (w < 2 ? 0 : 1) : durs.length;
    const test = (legere && (c.but !== 'reprendre' || w === c.semaines - 1)) ? j[j.length - 1] : mesurer && w === 0 && c.but !== 'reprendre' ? durs[0] : -1;
    push(legere ? 'Semaine légère' : w % 4 === 0 ? 'On installe le rythme' : w % 4 === 1 ? 'On monte d’un cran' : 'La plus grosse semaine', j.map((day, i) => {
      const id = `g${wi}-${i}`, d = durs.indexOf(day);
      if (day === test) return { ...testFtp(id), day };
      if (d < 0 || d >= nDurs) return facile(id, day, min);
      const menu = MENU[c.but][d];
      return { ...dur(menu[tour % menu.length], id, min, k), day };
    }));
  }
  const last = weeks[weeks.length - 1];
  return {
    id: 'goal', name: BUTS[c.but].label, simple: c,
    description: `${c.semaines} semaines, ${j.length} séances par semaine, ${c.minutes} minutes au plus.`,
    input: { raceDate: plusJours(last.startDate, j[j.length - 1]) }, weeks,
  };
}

// ---------- À quoi sert une séance ----------
export function pourquoi(w: Workout): string {
  const gs = w as GoalSession;
  if (gs.sport) return '';
  if (gs.test || w.id === 'ftp-ramp') return 'Ça durcit chaque minute jusqu’à ce que tu n’en puisses plus. L’appli en déduit ta FTP et recale les watts de toutes les séances suivantes.';
  const has = (r: RegExp) => w.steps.some((x) => r.test(x.label));
  const max = Math.max(...w.steps.map((x) => Math.max(x.from, x.to)));
  if (max >= 150) return 'Des départs très courts pour réveiller les jambes. À fond pendant l’effort, tout doux entre deux.';
  if (has(/^Force/)) return 'Pédaler lentement et en force muscle les jambes pour les côtes. Reste assis, sans tirer sur les genoux.';
  if (has(/^Montée/)) return 'Un effort long et régulier, comme dans un col. Tu ne peux dire que quelques mots.';
  if (max >= 106) return 'Des efforts courts qui agrandissent ton souffle. Tu ne peux plus parler, et c’est normal.';
  if (max >= 95) return 'Rouler à ta limite pour la repousser. C’est dur mais régulier : garde de quoi finir le dernier bloc.';
  if (max >= 86) return 'Juste sous ta limite : ce qui fait le plus progresser quand on a peu de temps. Tu ne dis que quelques mots.';
  if (max >= 76) return 'Un rythme soutenu mais confortable. Tu peux encore dire une phrase.';
  if (max < 60 || /^Récup/.test(w.name)) return 'Faire tourner les jambes pour récupérer. Ça doit sembler trop facile.';
  return 'La base de tout : cœur et jambes s’habituent à durer. Tu dois pouvoir parler sans être essoufflé.';
}
export function expliquePhase(phase: string): string {
  if (/^Mise en route/.test(phase)) return 'La semaine est déjà commencée : on se met en jambes, sans forcer.';
  if (/^On installe/.test(phase)) return 'On prend le rythme, avec des efforts encore courts.';
  if (/^On monte/.test(phase)) return 'Des efforts un peu plus longs que la semaine passée.';
  if (/^La plus grosse/.test(phase)) return 'La semaine la plus chargée. La suivante sera plus légère.';
  if (/^(Semaine légère|Récupération)/.test(phase)) return 'Moins de travail, exprès : c’est au repos que le corps progresse.';
  if (/^Reprise/.test(phase)) return 'De l’endurance seulement, le temps que le corps se réhabitue.';
  if (/^Fondamentale/.test(phase)) return 'On construit l’endurance, qui portera tout le reste.';
  if (/^Spécifique/.test(phase)) return 'Des efforts qui ressemblent de plus en plus à ton épreuve.';
  if (/^Pré-comp/.test(phase)) return 'On répète l’épreuve : même allure, mêmes sensations.';
  if (/^Affûtage/.test(phase)) return 'On roule moins pour arriver frais. Ne rajoute rien.';
  if (/^Course/.test(phase)) return 'La semaine de ton épreuve : tu n’as plus qu’à arriver reposé.';
  return '';
}

// ---------- Ressenti ----------
export type Ressenti = 'facile' | 'bien' | 'dur';
/** Correction des efforts à venir, en %. Trop dur baisse deux fois plus vite que trop facile ne monte. */
export const noter = (adj: number, r: Ressenti) => Math.max(-12, Math.min(6, adj + (r === 'dur' ? -4 : r === 'facile' ? 2 : 0)));
/** Applique la correction aux efforts ; l'endurance, les sprints et les tests ne bougent pas. */
export function adapte<T extends Workout>(w: T, adj = 0): T {
  const gs = w as GoalSession;
  if (!adj || gs.sport || gs.test || w.id === 'ftp-ramp') return w;
  const f = (p: number) => (p >= 76 && p < 150 ? Math.max(70, Math.round(p * (1 + adj / 100))) : p);
  return { ...w, name: w.name.replace(/ à \d+ %$/, ''), steps: w.steps.map((x) => ({ ...x, from: f(x.from), to: f(x.to) })) };
}
/** La même séance, les jours sans : plus courte et sans effort. */
export function douce(w: Workout): Workout {
  const min = Math.max(20, Math.min(45, Math.round((w.steps.reduce((t, x) => t + x.durationS, 0) / 60) * 0.12) * 5));
  return { id: `${w.id}~douce`, name: 'Version douce', steps: [s('Tranquille', 5, 40, 55), s('Souple', min - 10, 58), s('Fin', 5, 50, 40)] };
}

// ---------- Séances manquées ----------
export const dateDe = (g: GoalPlan, wi: number, i: number) => plusJours(g.weeks[wi].startDate, g.weeks[wi].sessions[i].day ?? i);
export function semaineDe(g: GoalPlan, now = new Date()) {
  const t = cle(now);
  return g.weeks.findIndex((w) => { const d = jours(w.startDate, t); return d >= 0 && d < 7; });
}
/** Première séance à faire à partir d'aujourd'hui. Ce qui est passé est passé : on ne rattrape pas. */
export function prochaine(g: GoalPlan, done: string[], now = new Date()) {
  const t = cle(now);
  return g.weeks.flatMap((w, week) => w.sessions.map((_, index) => ({ week, index, date: dateDe(g, week, index) })))
    .filter((x) => x.date >= t && !done.includes(`${x.week}-${x.index}`))
    .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}
/** Semaines entières sans aucune séance faite, jusqu'à la semaine en cours (exclue). */
export function absence(g: GoalPlan, done: string[], now = new Date()) {
  const premiere = Math.max(-1, ...done.map((k) => Number(k.split('-')[0]))) + 1; // première semaine vide
  if (premiere >= g.weeks.length) return { premiere, semaines: 0 };
  return { premiere, semaines: Math.max(0, Math.floor(jours(g.weeks[premiere].startDate, lundi(now)) / 7)) };
}
/**
 * Plan sans épreuve : il attend. Une semaine d'absence : on reprend où on en était.
 * Au-delà, on revient en arrière d'autant de semaines (deux au plus) et on baisse les efforts de 5 %.
 */
export function decale(g: GoalPlan, p: PlanProgress, now = new Date()): { plan: GoalPlan; prog: PlanProgress; semaines: number } | null {
  if (!g.simple) return null;
  const a = absence(g, p.done, now);
  if (!a.semaines) return null;
  const recul = a.semaines > 1 ? Math.min(2, a.semaines, a.premiere) : 0;
  const de = a.premiere - recul, n = jours(g.weeks[de].startDate, lundi(now));
  const weeks = g.weeks.map((w, i) => (i < de ? w : { ...w, startDate: plusJours(w.startDate, n) }));
  return {
    plan: { ...g, weeks, input: { ...g.input, raceDate: plusJours(g.input.raceDate, n) } },
    prog: { ...p, done: p.done.filter((k) => Number(k.split('-')[0]) < de), adj: a.semaines > 1 ? Math.max(-12, (p.adj ?? 0) - 5) : p.adj },
    semaines: a.semaines,
  };
}

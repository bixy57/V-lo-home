// Le calendrier d'Intervals.icu devient le plan de l'appli : Cédric y saisit sa semaine, elle arrive ici telle quelle.
// Conversion seulement, sans réseau ni page : tout se teste à part.
import type { GoalPlan, GoalSession, GoalWeek } from './goalplan';
import type { PlanProgress, Step } from './workout';

interface Valeur { value?: number; start?: number; end?: number; units?: string }
export interface IcuDocStep {
  duration?: number; reps?: number; steps?: IcuDocStep[]; text?: string; ramp?: boolean;
  warmup?: boolean; cooldown?: boolean; maxeffort?: boolean; intensity?: string;
  power?: Valeur;
  /** la même cible en watts, calculée par Intervals.icu (resolve=true) : seule façon de lire une zone (« Z2 ») */
  _power?: Valeur;
}
export interface IcuEvent {
  id: number; start_date_local: string; name?: string; category?: string; type?: string; description?: string;
  moving_time?: number; distance?: number; icu_training_load?: number; workout_doc?: { ftp?: number; steps?: IcuDocStep[] };
}

/** Bloc sans puissance prévue (cardio, « libre ») : on le roule en endurance, sans raccourcir la séance. */
const SANS_WATTS = 62;

/** Blocs en % de la FTP de l'appli. `estime` : au moins un bloc n'avait pas de puissance. */
export function blocs(e: IcuEvent, ftp: number): { steps: Step[]; estime: boolean } {
  let estime = false;
  const cible = (st: IcuDocStep): [number, number] => {
    const p = st.power, w = st._power;
    const pct = p && /%\s*ftp/i.test(p.units ?? '%ftp'), v = pct ? p : w ?? (/^w/i.test(p?.units ?? '') ? p : undefined);
    // des watts fixes se comparent à la FTP d'ici ; une zone, à celle qui a servi à la calculer là-bas
    const k = pct ? 1 : 100 / (/^w/i.test(p?.units ?? '') ? ftp : e.workout_doc?.ftp || ftp);
    const a = v?.start ?? v?.value, b = v?.end ?? v?.value;
    if (st.ramp && a && b) return [Math.round(a * k), Math.round(b * k)];
    const m = v?.value ?? (a && b ? (a + b) / 2 : a ?? b); // fourchette « 88-94 % » : le milieu
    if (m) return [Math.round(m * k), Math.round(m * k)];
    if (st.maxeffort) { const x = (st.duration ?? 0) <= 30 ? 150 : 120; return [x, x]; }
    estime = true;
    return [SANS_WATTS, SANS_WATTS];
  };
  const plat = (l: IcuDocStep[] = []): Step[] => l.flatMap((st) => {
    if (st.steps?.length) return Array.from({ length: Math.max(1, st.reps ?? 1) }, () => plat(st.steps)).flat();
    if (!st.duration) return [];
    const [from, to] = cible(st);
    const label = st.text?.trim() || (st.warmup ? 'Échauffement' : st.cooldown ? 'Retour au calme' : /rest|recovery/.test(st.intensity ?? '') ? 'Récup' : st.ramp ? 'Rampe' : from < 76 ? 'Endurance' : 'Bloc');
    return [{ label, durationS: Math.round(st.duration), from, to }];
  });
  const steps = plat(e.workout_doc?.steps);
  if (steps.length || !e.moving_time) return { steps, estime };
  // séance saisie sans détail (« 1 h 30, charge 80 ») : un seul bloc, à l'intensité que donne la charge
  const i = e.icu_training_load ? Math.sqrt(e.icu_training_load / ((e.moving_time / 3600) * 100)) * 100 : SANS_WATTS;
  return { steps: [{ label: 'Endurance', durationS: e.moving_time, from: Math.round(Math.max(50, Math.min(95, i))), to: Math.round(Math.max(50, Math.min(95, i))) }], estime: true };
}

export const estVelo = (e: IcuEvent) => !e.type || /Ride|Velomobile|Handcycle/.test(e.type);

const cle = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const plusJours = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return cle(d); };
export const lundiDe = (d: Date) => plusJours(cle(d), -((d.getDay() + 6) % 7));

/** Une séance du calendrier ; rien pour ce que l'appli ne sait pas montrer (musculation, notes…). */
function seance(e: IcuEvent, ftp: number, day: number): GoalSession | null {
  const course = /^RACE_/.test(e.category ?? ''), t = e.type ?? '';
  const sport = course ? 'race' : /Run/.test(t) ? 'run' : /Swim/.test(t) ? 'swim' : estVelo(e) ? undefined : null;
  if (sport === null) return null;
  const id = `icu-${e.id}`, nom = e.name?.trim();
  if (sport) return {
    id, day, sport, name: `${{ race: '🏁', run: '🏃', swim: '🏊' }[sport]} ${nom || { race: 'Course', run: 'Course à pied', swim: 'Natation' }[sport]}`,
    note: (e.description ?? '').trim().slice(0, 400), steps: [{ label: nom || 'Séance', durationS: e.moving_time ?? 0, from: 0, to: 0 }],
  };
  const { steps, estime } = blocs(e, ftp);
  if (!steps.length) return null;
  return { id, day, name: nom || 'Séance vélo', steps, ...(estime ? { note: `Intervals.icu ne donne pas de puissance pour ${steps.length > 1 ? 'certains blocs' : 'cette séance'} : l’effort affiché est une estimation.` } : {}) };
}

/**
 * Le plan refait en entier depuis le calendrier, de `debut` (un lundi) à la dernière semaine remplie, celle d'aujourd'hui comprise.
 * Ce qui est fait suit la séance, même si elle a changé de jour. `faites` : séances reliées à une activité sur Intervals.icu.
 */
export function planIcu(evs: IcuEvent[], ftp: number, debut: string, faites: number[], avant: { plan: GoalPlan; prog: PlanProgress } | null, now = new Date()): { plan: GoalPlan; prog: PlanProgress; total: number } {
  const weeks: GoalWeek[] = [];
  const semaine = (i: number) => { while (weeks.length <= i) weeks.push({ phase: '', hours: 0, startDate: plusJours(debut, weeks.length * 7), sessions: [] }); return weeks[i]; };
  const rang = (date: string) => Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${debut}T12:00:00Z`)) / 864e5);
  semaine(Math.max(0, Math.floor(rang(cle(now)) / 7)));
  let fin = plusJours(weeks[weeks.length - 1].startDate, 6);
  const tri = [...evs].sort((a, b) => a.start_date_local.localeCompare(b.start_date_local) || a.id - b.id);
  for (const e of tri) {
    const date = e.start_date_local.slice(0, 10), n = rang(date);
    if (n < 0) continue;
    const x = seance(e, ftp, n % 7);
    if (!x) continue;
    semaine(Math.floor(n / 7)).sessions.push(x);
    if (date > fin) fin = date;
  }
  for (const w of weeks) w.hours = Math.round(w.sessions.filter((x) => !x.sport).reduce((t, x) => t + x.steps.reduce((a, s) => a + s.durationS, 0), 0) / 360) / 10;
  const fait = new Set([...faites.map((id) => `icu-${id}`), ...(avant?.prog.done ?? []).map((k) => { const [w, i] = k.split('-').map(Number); return avant!.plan.weeks[w]?.sessions[i]?.id ?? ''; })]);
  return {
    plan: { id: 'goal', icu: true, name: 'Mon calendrier Intervals.icu', description: 'Les séances saisies sur Intervals.icu.', input: { raceDate: fin }, weeks },
    prog: { planId: 'goal', startedAt: avant?.prog.startedAt ?? now.toISOString(), done: weeks.flatMap((w, wi) => w.sessions.flatMap((x, i) => (fait.has(x.id) ? [`${wi}-${i}`] : []))) },
    total: weeks.reduce((t, w) => t + w.sessions.length, 0),
  };
}

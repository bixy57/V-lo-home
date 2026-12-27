// Événements de groupe : sorties et courses, privées, ouvertes par un code à 6 caractères (le lien).
// La base ne donne aucune liste : il faut le code, ou connaître déjà la sortie.
import { realtime as db } from './multiplayer';
import { riderId } from './leaderboard';
import { now } from './clock';
import { PackedWorkout, packWorkout, unpackWorkout } from './groupwk';
import type { Workout } from './workout';
import { haversine, Route, RoutePoint } from './route';

export interface VeloEvent {
  id: string;
  code: string;
  title: string;
  kind: 'sortie' | 'course';
  start_at: string;
  route_name: string;
  created_by: string;
  created_at: string;
  /** le premier point peut porter la séance du groupe en 4e valeur (aucune colonne de plus à gérer en base) */
  route_points?: ([number, number, number] | [number, number, number, PackedWorkout])[];
}

export const workoutOf = (e: VeloEvent): Workout | null => unpackWorkout(e.route_points?.[0]?.[3]);

/**
 * Groupe « rouler maintenant » : pas d'heure, le créateur donne le départ. On le reconnaît à son heure
 * antérieure à sa création (aucune colonne de plus à gérer en base).
 */
export const isOpenGroup = (e: VeloEvent) => Date.parse(e.start_at) < Date.parse(e.created_at) - 60_000;

/** Trace allégée (un point tous les ~25 m) pour la partager. */
function compress(route: Route): [number, number, number][] {
  const out: [number, number, number][] = [];
  let last = -1e9;
  for (const p of route.points) {
    if (p.d - last >= 25 || p === route.points[route.points.length - 1]) {
      out.push([Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5, Math.round(p.ele)]);
      last = p.d;
    }
  }
  return out;
}

export function routeFromEvent(e: VeloEvent): Route {
  const pts: RoutePoint[] = [];
  let climb = 0;
  for (const [lat, lon, ele] of e.route_points ?? []) {
    const prev = pts[pts.length - 1];
    const d = prev ? prev.d + haversine(prev, { lat, lon }) : 0;
    if (prev) climb += Math.max(0, ele - prev.ele);
    pts.push({ lat, lon, ele, d });
  }
  return { name: e.route_name, points: pts, lengthM: pts[pts.length - 1]?.d ?? 0, climbM: Math.round(climb) };
}

// ---- Mes sorties : pas de compte, donc une clé secrète gardée sur l'appareil ; le serveur n'en a que l'empreinte ----
const KEY = 'mpKey', OWN = 'mpOwn';
function ownerKey() {
  let k = localStorage.getItem(KEY);
  if (!k) { k = crypto.randomUUID() + crypto.randomUUID(); localStorage.setItem(KEY, k); }
  return k;
}
/** empreinte différente pour chaque sortie : elle ne relie pas entre elles les sorties d'un même appareil */
async function ownerHash(code: string) {
  return sha256(`${ownerKey()}:${code}`);
}
async function sha256(t: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** codes des sorties créées sur cet appareil, les seules qu'il peut supprimer */
export const ownCodes = (): string[] => { try { return JSON.parse(localStorage.getItem(OWN) ?? '[]'); } catch { return []; } };

/** Supprime ma sortie pour tout le monde. Faux si le serveur ne la reconnaît pas comme mienne. */
export async function deleteEvent(code: string): Promise<boolean> {
  const { data, error } = await db().rpc('delete_event', { p_code: code, p_key: ownerKey() });
  if (error) throw new Error(error.message);
  if (data) localStorage.setItem(OWN, JSON.stringify(ownCodes().filter((c) => c !== code)));
  return !!data;
}

const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

// ---- Ceux avec qui j'ai roulé : chacun donne sa clé aux membres du groupe, elle leur montre ses prochains groupes ----
const CIRCLE = 'mpCircle', CIRCLES = 'mpCircles', IDS = 'mpIds', ADOPTED = 'mpIdsOk';
const stored = (key: string): string[] => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } };
const keep = (key: string, v: string, max: number) => { const l = stored(key); if (l[0] !== v) localStorage.setItem(key, JSON.stringify([v, ...l.filter((x) => x !== v)].slice(0, max))); };
export function circleKey() {
  let k = localStorage.getItem(CIRCLE);
  if (!k) { k = crypto.randomUUID(); localStorage.setItem(CIRCLE, k); }
  return k;
}
export const rememberCircle = (k: string) => { if (/^[0-9a-f-]{36}$/.test(k) && k !== circleKey()) keep(CIRCLES, k, 30); };
/** une sortie que j'ai ouverte reste dans ma liste */
export const rememberEvent = (e: VeloEvent) => keep(IDS, e.id, 20);

/** Ce qu'on coupe à chaque bout d'une trace personnelle avant de l'envoyer (m). */
export const HIDE_M = 300;

export async function createEvent(title: string, kind: 'sortie' | 'course', startAt: Date | null, route: Route, by: string, workout?: Workout): Promise<VeloEvent> {
  const pts: NonNullable<VeloEvent['route_points']> = compress(route);
  if (workout) pts[0] = [pts[0][0], pts[0][1], pts[0][2], packWorkout(workout)];
  for (let i = 0; i < 3; i++) {
    const code = newCode(), id = crypto.randomUUID();
    // privée : le serveur ne la relit pas à l'insertion, on la redemande par son code
    const { error } = await db().from('events').insert({
      id, code, is_public: false, owner_hash: await ownerHash(code), circle_hash: await sha256(circleKey()), title: title.slice(0, 60), kind,
      start_at: (startAt ?? new Date(now() - 5 * 60_000)).toISOString(),
      route_name: route.name.slice(0, 80), route_points: pts, created_by: by.slice(0, 24) || 'Cycliste',
    });
    if (!error) {
      localStorage.setItem(OWN, JSON.stringify([code, ...ownCodes()].slice(0, 50)));
      const e = await eventByCode(code);
      if (e) return e;
      throw new Error('le serveur ne retrouve pas le groupe');
    }
    if (!error.message.includes('duplicate')) throw new Error(error.message);
  }
  throw new Error('Impossible de créer l’événement');
}

/** Mes sorties (créées ou ouvertes ici), et les groupes que viennent d'ouvrir ceux avec qui j'ai déjà roulé. */
export async function upcomingEvents(): Promise<VeloEvent[]> {
  const p_ids = stored(IDS), p_circles = stored(CIRCLES);
  if (!p_ids.length && !p_circles.length) return [];
  const { data, error } = await db().rpc('my_events', { p_ids, p_circles });
  if (error) throw new Error(error.message);
  return (data ?? []) as VeloEvent[];
}

export async function eventByCode(code: string): Promise<VeloEvent | null> {
  const { data, error } = await db().rpc('event_by_code', { p_code: code });
  if (error) throw new Error(error.message);
  return ((data ?? []) as VeloEvent[])[0] ?? null;
}

/** Avant les groupes privés, l'appareil ne retenait que les codes : on retrouve une fois les sorties correspondantes. */
export async function adoptCodes(codes: string[]) {
  if (localStorage.getItem(ADOPTED)) return;
  const found = await Promise.all(codes.map(eventByCode));
  localStorage.setItem(IDS, JSON.stringify([...new Set([...stored(IDS), ...found.flatMap((e) => (e ? [e.id] : []))])].slice(0, 20)));
  localStorage.setItem(ADOPTED, '1');
}

export async function submitResult(eventId: string, name: string, timeS: number, avgW: number) {
  await db().from('event_results').insert({ event_id: eventId, rider_id: riderId(), rider_name: name.slice(0, 24) || 'Cycliste', time_s: Math.round(timeS), avg_watts: Math.round(avgW) });
}

export async function eventResults(eventId: string) {
  const { data, error } = await db().rpc('results_of', { p_event: eventId });
  if (error) throw new Error(error.message);
  const me = riderId();
  return ((data ?? []) as { rider_id: string; rider_name: string; time_s: number; avg_watts: number | null }[]).map((r) => ({ name: r.rider_name, time: r.time_s, watts: r.avg_watts, me: r.rider_id === me }));
}

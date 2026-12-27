// Événements de groupe : sorties et courses à heure fixe, partagées par un code à 6 caractères.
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
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ownerKey()}:${code}`));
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

const newCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

export async function createEvent(title: string, kind: 'sortie' | 'course', startAt: Date | null, route: Route, by: string, workout?: Workout): Promise<VeloEvent> {
  const pts: NonNullable<VeloEvent['route_points']> = compress(route);
  if (workout) pts[0] = [pts[0][0], pts[0][1], pts[0][2], packWorkout(workout)];
  for (let i = 0; i < 3; i++) {
    const code = newCode();
    const { data, error } = await db().from('events').insert({
      code, owner_hash: await ownerHash(code), title: title.slice(0, 60), kind, start_at: (startAt ?? new Date(now() - 5 * 60_000)).toISOString(),
      route_name: route.name.slice(0, 80), route_points: pts, created_by: by.slice(0, 24) || 'Cycliste',
    }).select('id, code, title, kind, start_at, route_name, created_by, created_at').single();
    if (!error) {
      localStorage.setItem(OWN, JSON.stringify([code, ...ownCodes()].slice(0, 50)));
      return data as VeloEvent;
    }
    if (!error.message.includes('duplicate')) throw new Error(error.message);
  }
  throw new Error('Impossible de créer l’événement');
}

export async function upcomingEvents(): Promise<VeloEvent[]> {
  const since = new Date(Date.now() - 2 * 3600_000).toISOString();
  const { data, error } = await db().from('events')
    .select('id, code, title, kind, start_at, route_name, created_by, created_at')
    .eq('is_public', true).gte('start_at', since).order('start_at').limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as VeloEvent[];
}

export async function eventByCode(code: string): Promise<VeloEvent | null> {
  const { data, error } = await db().from('events').select('*').eq('code', code.toUpperCase().trim()).maybeSingle();
  if (error) throw new Error(error.message);
  return data as VeloEvent | null;
}

export async function eventFull(id: string): Promise<VeloEvent> {
  const { data, error } = await db().from('events').select('*').eq('id', id).single();
  if (error) throw new Error(error.message);
  return data as VeloEvent;
}

export async function submitResult(eventId: string, name: string, timeS: number, avgW: number) {
  await db().from('event_results').insert({ event_id: eventId, rider_id: riderId(), rider_name: name.slice(0, 24) || 'Cycliste', time_s: Math.round(timeS), avg_watts: Math.round(avgW) });
}

export async function eventResults(eventId: string) {
  const { data, error } = await db().from('event_results').select('rider_id, rider_name, time_s, avg_watts').eq('event_id', eventId).order('time_s').limit(100);
  if (error) throw new Error(error.message);
  const me = riderId();
  return (data ?? []).map((r) => ({ name: r.rider_name as string, time: r.time_s as number, watts: r.avg_watts as number | null, me: r.rider_id === me }));
}

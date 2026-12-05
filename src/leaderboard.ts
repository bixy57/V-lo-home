// Classements de segments partagés (table Supabase segment_efforts, lecture et ajout publics).
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config';

let client: SupabaseClient | undefined;
const db = () => (client ??= createClient(SUPABASE_URL, SUPABASE_KEY));

/** Identifiant anonyme et stable de ce téléphone. */
export function riderId() {
  let id = localStorage.getItem('riderId');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('riderId', id); }
  return id;
}

export async function submitEffort(routeKey: string, segmentId: string, name: string, timeS: number, watts: number) {
  if (!SUPABASE_URL) return;
  await db().from('segment_efforts').insert({
    route_key: routeKey, segment_id: segmentId, rider_id: riderId(),
    rider_name: name.slice(0, 24) || 'Cycliste', time_s: Math.round(timeS), watts: Math.round(watts),
  });
}

export interface BoardRow { name: string; time: number; watts: number | null; me: boolean; date: string }

/** Meilleur temps de chaque cycliste sur un segment. */
export async function fetchBoard(routeKey: string, segmentId: string): Promise<BoardRow[]> {
  const { data, error } = await db().from('segment_efforts')
    .select('rider_id, rider_name, time_s, watts, created_at')
    .eq('route_key', routeKey).eq('segment_id', segmentId)
    .order('time_s', { ascending: true }).limit(200);
  if (error) throw new Error(error.message);
  const seen = new Set<string>();
  const me = riderId();
  const rows: BoardRow[] = [];
  for (const r of data ?? []) {
    if (seen.has(r.rider_id)) continue;
    seen.add(r.rider_id);
    rows.push({ name: r.rider_name, time: r.time_s, watts: r.watts, me: r.rider_id === me, date: r.created_at });
    if (rows.length >= 20) break;
  }
  return rows;
}

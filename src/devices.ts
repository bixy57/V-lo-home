// Journal de diagnostic et synchro Intervals.icu.
import { blocs, estVelo, type IcuEvent } from './icuplan';
import { sportIcu, type Acte } from './saison';

// ---------------- Journal de diagnostic ----------------
export const diagLog: { t: number; msg: string }[] = [];
export function diag(msg: string) {
  diagLog.push({ t: Date.now(), msg });
  if (diagLog.length > 200) diagLog.shift();
}

// ---------------- Intervals.icu ----------------
export interface IcuSettings { athleteId: string; apiKey: string }
export const loadIcu = (): IcuSettings => { try { return { athleteId: '', apiKey: '', ...JSON.parse(localStorage.getItem('icu') ?? '{}') }; } catch { return { athleteId: '', apiKey: '' }; } };
export const saveIcu = (s: IcuSettings) => localStorage.setItem('icu', JSON.stringify(s));

export interface IcuStep { label: string; durationS: number; from: number; to: number }
export interface IcuPlanned { id: number; date: string; name: string; durationS: number; load?: number; steps: IcuStep[] }

async function icu<T>(s: IcuSettings, path: string, init?: RequestInit): Promise<T> {
  const id = s.athleteId.trim() || '0';
  const res = await fetch(`https://intervals.icu/api/v1/athlete/${encodeURIComponent(id)}${path}`, {
    ...init,
    headers: { Authorization: `Basic ${btoa(`API_KEY:${s.apiKey.trim()}`)}`, ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'clé API ou identifiant refusé' : `erreur ${res.status}`);
  return res.json() as Promise<T>;
}

/** FTP vélo enregistrée sur Intervals.icu. */
export async function icuFtp(s: IcuSettings): Promise<number | undefined> {
  const a = await icu<{ sportSettings?: { types?: string[]; ftp?: number; indoor_ftp?: number }[] }>(s, '');
  const ride = a.sportSettings?.find((x) => x.types?.some((t) => /Ride/.test(t)));
  return ride?.indoor_ftp || ride?.ftp || undefined;
}

/** Forme du jour sur Intervals.icu : CTL (forme de fond, 42 j) et ATL (fatigue, 7 j), toutes activités. */
export async function icuFitness(s: IcuSettings): Promise<{ ctl: number; atl: number } | undefined> {
  const day = new Date().toISOString().slice(0, 10);
  const w = await icu<{ ctl?: number; atl?: number }>(s, `/wellness/${day}`);
  return w && typeof w.ctl === 'number' ? { ctl: Math.round(w.ctl), atl: Math.round(w.atl ?? 0) } : undefined;
}

/** Séances et courses du calendrier entre deux jours compris (AAAA-MM-JJ), cibles aussi données en watts. */
export const icuCalendrier = (s: IcuSettings, de: string, a: string) =>
  icu<IcuEvent[]>(s, `/events?oldest=${de}&newest=${a}&category=WORKOUT,RACE_A,RACE_B,RACE_C&resolve=true`);
/** Séances prévues qu'Intervals.icu a reliées à une activité : elles sont faites, même dehors. */
export const icuFaites = async (s: IcuSettings, de: string, a: string) =>
  (await icu<{ paired_event_id?: number }[]>(s, `/activities?oldest=${de}&newest=${a}T23:59:59&fields=id,paired_event_id`)).flatMap((x) => (x.paired_event_id ? [x.paired_event_id] : []));

/** Activités faites depuis le jour `de`, tous sports : l'historique sur lequel le plan de saison s'appuie. */
export async function icuActivites(s: IcuSettings, de: string): Promise<Acte[]> {
  const a = new Date().toLocaleDateString('sv-SE');
  return (await icu<{ start_date_local?: string; type?: string; moving_time?: number; distance?: number }[]>(s, `/activities?oldest=${de}&newest=${a}T23:59:59&fields=id,start_date_local,type,moving_time,distance`)).flatMap((x) => {
    const sport = sportIcu(x.type);
    return sport && x.start_date_local && x.moving_time ? [{ debut: x.start_date_local.slice(0, 16), sport, min: Math.round(x.moving_time / 60), km: Math.round((x.distance ?? 0) / 100) / 10 }] : [];
  });
}

/** Séances vélo prévues (aujourd'hui + 13 jours), converties en blocs % FTP. */
export async function icuPlanned(s: IcuSettings, ftp: number): Promise<IcuPlanned[]> {
  const day = (k: number) => new Date(Date.now() + k * 864e5).toLocaleDateString('sv-SE');
  return (await icuCalendrier(s, day(0), day(13))).filter((e) => e.category === 'WORKOUT' && estVelo(e)).map((e) => {
    const { steps } = blocs(e, ftp);
    return { id: e.id, date: e.start_date_local.slice(0, 10), name: e.name ?? 'Séance', durationS: e.moving_time ?? steps.reduce((x, b) => x + b.durationS, 0), load: e.icu_training_load, steps };
  });
}

/** Envoie le fichier .fit d'une sortie sur Intervals.icu. */
export async function icuUpload(s: IcuSettings, fit: Uint8Array, name: string) {
  const fd = new FormData();
  fd.append('file', new Blob([fit as BlobPart], { type: 'application/octet-stream' }), name);
  return icu<unknown>(s, `/activities?name=${encodeURIComponent(name)}`, { method: 'POST', body: fd });
}

/** Séance au format texte d'Intervals.icu (« - 10m 65% », « - 5m ramp 50-75% »), lu aussi par la synchro Garmin d'Intervals. */
export function icuWorkoutText(steps: { label: string; durationS: number; from: number; to: number }[]) {
  const d = (s: number) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = Math.round(s % 60); return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${r ? `${r}s` : ''}` || '0s'; };
  return steps.map((st) => `- ${st.label.replace(/[-\n]/g, ' ')} ${d(st.durationS)} ${st.from === st.to ? `${Math.round(st.from)}%` : `ramp ${Math.round(st.from)}-${Math.round(st.to)}%`}`).join('\n');
}

export interface IcuNewEvent { date: string; name: string; type: 'Ride' | 'Run' | 'Swim' | 'WeightTraining'; description: string; durationS: number; externalId: string }

/** Ajoute (ou met à jour) des séances prévues dans le calendrier Intervals.icu. */
export async function icuPushWorkouts(s: IcuSettings, evs: IcuNewEvent[]) {
  const body = evs.map((e) => ({
    category: 'WORKOUT', start_date_local: `${e.date}T00:00:00`, name: e.name, type: e.type,
    description: e.description, moving_time: Math.round(e.durationS), external_id: e.externalId,
  }));
  return icu<unknown[]>(s, '/events/bulk?upsert=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

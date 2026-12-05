// Journal de diagnostic et synchro Intervals.icu.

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

interface IcuDocStep { duration?: number; reps?: number; steps?: IcuDocStep[]; text?: string; ramp?: boolean;
  power?: { value?: number; start?: number; end?: number; units?: string } }

/** Séances prévues dans le calendrier (aujourd'hui + 13 jours), converties en blocs % FTP. */
export async function icuPlanned(s: IcuSettings, ftp: number): Promise<IcuPlanned[]> {
  const day = (k: number) => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10);
  const ev = await icu<{ id: number; start_date_local: string; name?: string; category?: string; type?: string; moving_time?: number; icu_training_load?: number; workout_doc?: { steps?: IcuDocStep[] } }[]>(
    s, `/events?oldest=${day(0)}&newest=${day(13)}&category=WORKOUT`);
  const pct = (p: IcuDocStep['power'], key: 'value' | 'start' | 'end') => {
    const v = p?.[key] ?? p?.value ?? 0;
    return p?.units === 'w' || p?.units === 'W' ? Math.round((v / ftp) * 100) : v;
  };
  const flat = (steps: IcuDocStep[] = []): IcuStep[] => steps.flatMap((st) => st.reps && st.steps
    ? Array.from({ length: st.reps }, () => flat(st.steps)).flat()
    : st.duration ? [{ label: st.text || (st.ramp ? 'Rampe' : 'Bloc'), durationS: st.duration, from: pct(st.power, st.ramp ? 'start' : 'value'), to: pct(st.power, st.ramp ? 'end' : 'value') }] : []);
  return ev.filter((e) => !e.type || /Ride/.test(e.type)).map((e) => {
    const steps = flat(e.workout_doc?.steps).filter((x) => x.from > 0);
    return { id: e.id, date: e.start_date_local.slice(0, 10), name: e.name ?? 'Séance', durationS: e.moving_time ?? steps.reduce((a, b) => a + b.durationS, 0), load: e.icu_training_load, steps };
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

export interface IcuNewEvent { date: string; name: string; type: 'Ride' | 'Run' | 'Swim'; description: string; durationS: number; externalId: string }

/** Ajoute (ou met à jour) des séances prévues dans le calendrier Intervals.icu. */
export async function icuPushWorkouts(s: IcuSettings, evs: IcuNewEvent[]) {
  const body = evs.map((e) => ({
    category: 'WORKOUT', start_date_local: `${e.date}T00:00:00`, name: e.name, type: e.type,
    description: e.description, moving_time: Math.round(e.durationS), external_id: e.externalId,
  }));
  return icu<unknown[]>(s, '/events/bulk?upsert=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

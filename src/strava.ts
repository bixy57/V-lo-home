// Envoi des sorties vers Strava, directement depuis l'appareil.
// Strava exige une clé secrète pour se connecter et n'offre pas de connexion sans secret : le dépôt étant public,
// chacun crée sa propre « application » Strava et colle ses deux clés ici. Elles ne quittent l'appareil que vers Strava.
// À partir du 1er juin 2027, Strava remplace cette adresse par https://www.api-v3.strava.com.
const API = 'https://www.strava.com/api/v3';
const AUTHORIZE = 'https://www.strava.com/oauth/authorize';
export const STRAVA_APPS = 'https://www.strava.com/settings/api';
export const STRAVA_UPLOAD = 'https://www.strava.com/upload/select';

export interface StravaCfg { clientId: string; clientSecret: string; refresh?: string; access?: string; expiresAt?: number; athlete?: string; auto: boolean }
const KEY = 'strava', QUEUE = 'stravaQueue', SENT = 'stravaSent', STATE = 'stravaState';
const read = <T>(k: string, d: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d; } catch { return d; } };
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

export const loadStrava = (): StravaCfg => ({ clientId: '', clientSecret: '', auto: true, ...read<Partial<StravaCfg>>(KEY, {}) });
export const saveStrava = (p: Partial<StravaCfg>) => write(KEY, { ...loadStrava(), ...p });
export const stravaLinked = () => !!loadStrava().refresh;
export function stravaForget() { const { clientId, clientSecret, auto } = loadStrava(); write(KEY, { clientId, clientSecret, auto }); write(QUEUE, []); }

/** Erreur à montrer telle quelle ; `retry` : ça peut marcher plus tard sans rien changer. */
export class StravaError extends Error { constructor(m: string, readonly retry = false) { super(m); } }

async function call(path: string, init: RequestInit): Promise<Response> {
  try { return await fetch(API + path, { ...init, signal: AbortSignal.timeout(30_000) }); }
  catch { throw new StravaError('Strava ne répond pas depuis cette page', true); }
}
interface TokenReply { access_token: string; refresh_token: string; expires_at: number; athlete?: { firstname?: string } }
async function token(params: Record<string, string>) {
  const c = loadStrava();
  const r = await call('/oauth/token', { method: 'POST', body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...params }) });
  if (r.status === 429 || r.status >= 500) throw new StravaError('Strava est saturé pour le moment', true);
  if (r.status === 402 || r.status === 403) throw new StravaError('Strava refuse cette application : vérifie qu’elle est active et que ton abonnement Strava est en cours');
  if (!r.ok) throw new StravaError('Strava refuse les clés ou l’autorisation : vérifie les deux clés, puis reconnecte');
  const t = await r.json() as TokenReply;
  // Strava change la clé de renouvellement à chaque fois : on garde toujours la dernière
  saveStrava({ access: t.access_token, refresh: t.refresh_token, expiresAt: t.expires_at, ...(t.athlete?.firstname ? { athlete: t.athlete.firstname } : {}) });
  return t.access_token;
}

/** Part chez Strava pour demander l'autorisation d'ajouter des activités. */
export function stravaConnect() {
  const state = crypto.randomUUID();
  localStorage.setItem(STATE, state);
  location.href = `${AUTHORIZE}?${new URLSearchParams({ client_id: loadStrava().clientId, redirect_uri: location.origin + location.pathname, response_type: 'code', approval_prompt: 'auto', scope: 'read,activity:write', state })}`;
}
/** Retour de Strava : rend null si la page n'a pas été ouverte par Strava. */
export async function stravaReturn(): Promise<boolean | null> {
  const q = new URLSearchParams(location.search), state = localStorage.getItem(STATE);
  if (!state || q.get('state') !== state) return null;
  localStorage.removeItem(STATE);
  history.replaceState(null, '', location.pathname);
  if (q.get('error') || !q.get('code')) throw new StravaError('Autorisation refusée sur Strava');
  if (!(q.get('scope') ?? '').includes('activity:write')) throw new StravaError('Il manque l’autorisation d’ajouter des activités : reconnecte en laissant la case cochée');
  await token({ grant_type: 'authorization_code', code: q.get('code')! });
  return true;
}

let renewing: Promise<string> | undefined;
function access(force = false): Promise<string> {
  const c = loadStrava();
  if (!c.refresh) return Promise.reject(new StravaError('Compte Strava non relié'));
  if (!force && c.access && (c.expiresAt ?? 0) > Date.now() / 1000 + 120) return Promise.resolve(c.access);
  return (renewing ??= token({ grant_type: 'refresh_token', refresh_token: c.refresh }).finally(() => { renewing = undefined; }));
}
async function authed(path: string, init: RequestInit = {}) {
  const go = async (force: boolean) => call(path, { ...init, headers: { Authorization: `Bearer ${await access(force)}` } });
  let r = await go(false);
  if (r.status === 401) r = await go(true);
  if (r.status === 401) throw new StravaError('Strava a retiré l’autorisation : reconnecte ton compte');
  if (r.status === 402 || r.status === 403) throw new StravaError('Strava refuse l’envoi : vérifie ton application et ton abonnement Strava');
  if (r.status === 429 || r.status >= 500) throw new StravaError('Strava est saturé pour le moment', true);
  return r;
}

interface UploadReply { id: number; id_str?: string; error: string | null; status: string; activity_id: number | null }
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Envoie une sortie et attend que Strava l'ait traitée. Rend le numéro d'activité (null si Strava traite encore). */
export async function stravaUpload(ride: { startedAt: string; name: string; sport?: 'run' }, fit: Uint8Array, onRoad: boolean): Promise<string | null> {
  const id = `velo-maison-${ride.startedAt.replace(/\D/g, '').slice(0, 14)}`;
  const fd = new FormData();
  fd.append('file', new Blob([fit as BlobPart], { type: 'application/octet-stream' }), `${id}.fit`);
  fd.append('data_type', 'fit');
  fd.append('external_id', id);
  fd.append('name', ride.name);
  // sortie virtuelle : jamais mêlée aux classements des vraies routes
  fd.append('sport_type', ride.sport === 'run' ? (onRoad ? 'VirtualRun' : 'Run') : onRoad ? 'VirtualRide' : 'Ride');
  fd.append('trainer', '1');
  const r = await authed('/uploads', { method: 'POST', body: fd });
  let u = await r.json().catch(() => null) as UploadReply | null;
  if (!u || (!r.ok && !u.error)) throw new StravaError(`Strava refuse le fichier (erreur ${r.status})`);
  for (let i = 0; i < 12; i++) {
    if (u.error) {
      const dup = /duplicate of .*?(\d{5,})/i.exec(u.error); // déjà envoyée : c'est réussi
      if (dup) return dup[1];
      throw new StravaError(`Strava refuse le fichier (${u.error.replace(/<[^>]*>/g, '').slice(0, 120)})`);
    }
    if (u.activity_id) return String(u.activity_id);
    await pause(Math.min(6000, 1500 + i * 500));
    try { u = await (await authed(`/uploads/${u.id_str ?? u.id}`)).json() as UploadReply; } catch { return null; } // le fichier est arrivé
  }
  return null;
}

// ---- Suivi : sorties envoyées et sorties en attente (réseau coupé) ----
export const stravaSent = (startedAt: string): string | undefined => read<Record<string, string>>(SENT, {})[startedAt];
export const stravaQueued = () => read<string[]>(QUEUE, []);
export function markSent(startedAt: string, activity: string | null) {
  write(SENT, { ...read<Record<string, string>>(SENT, {}), [startedAt]: activity ?? '' });
  write(QUEUE, stravaQueued().filter((s) => s !== startedAt));
}
export const queueRide = (startedAt: string) => write(QUEUE, [...new Set([...stravaQueued(), startedAt])].slice(-30));
export const unqueue = (startedAt: string) => write(QUEUE, stravaQueued().filter((s) => s !== startedAt));

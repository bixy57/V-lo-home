// Multijoueur : un groupe = un canal Supabase Realtime. La « présence » dit qui est là (salon d'attente),
// la « diffusion » transporte les positions, le départ et les messages. Rien n'est stocké en base.
import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config';
import type { Kit } from './avatar';
import type { CallInfo, CallMsg } from './call';

export interface RiderState {
  id: string;
  name: string;
  d: number; // distance sur le parcours (m)
  power: number;
  speed: number; // km/h
  kit?: Kit;
  at: number; // horodatage de réception
}
/** Ce que chacun annonce aux autres dans le salon. */
export interface Member {
  id: string;
  name: string;
  kit?: Kit;
  ready?: boolean;
  /** home trainer connecté (ou simulation) */
  trainer?: 'on' | 'sim' | '';
  host?: boolean;
  /** heure de départ connue (ms) : les retardataires l'apprennent ainsi */
  startAt?: number;
  /** présent quand ce cycliste est dans l'appel */
  call?: CallInfo;
}
export type GroupMsg = { type: 'start'; at: number } | { type: 'say'; name: string; text: string };
export type NetStatus = 'off' | 'connecting' | 'on' | 'lost';

let shared: SupabaseClient | undefined;
/** Une seule connexion temps réel pour le groupe et la télé. */
export const realtime = () => (shared ??= createClient(SUPABASE_URL, SUPABASE_KEY, { realtime: { worker: true } })); // battements de cœur dans un worker : ils continuent page cachée

const steady = new Set<SteadyChannel>();
/** Au réveil du téléphone, la connexion semble ouverte mais Android l'a coupée : on la refait. */
export async function refreshNet() {
  if (!shared || !steady.size) return;
  await Promise.race([shared.realtime.disconnect(), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
  for (const c of steady) c.reopen();
}

/**
 * Canaux en cours de fermeture : tant que l'ancien n'est pas retiré, supabase-js rend ce même objet
 * (déjà fermé) pour le même nom. On attend donc sa sortie avant de rouvrir.
 */
const closing = new Map<string, Promise<unknown>>();
function drop(topic: string, ch: RealtimeChannel) {
  const p = Promise.race([realtime().removeChannel(ch), new Promise((r) => setTimeout(r, 2500))]).catch(() => {}).then(() => {
    ch.teardown();
    if (closing.get(topic) === p) closing.delete(topic);
  });
  closing.set(topic, p);
}

/** Identifiant gardé pendant toute la session : après un rechargement, on reste le même cycliste. */
function sessionId() {
  let id = sessionStorage.getItem('mpId');
  if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('mpId', id); }
  return id;
}

/**
 * Canal qui se rouvre tout seul : le téléphone perd souvent le réseau (écran éteint, Wi-Fi ↔ 4G).
 * `setup` branche les écouteurs à chaque ouverture, `onOpen` est appelé à chaque (re)connexion.
 */
export class SteadyChannel {
  private ch?: RealtimeChannel;
  private gen = 0;
  private tries = 0;
  private timer = 0;
  status: NetStatus = 'off';
  constructor(private topic: string, private key: string, private setup: (ch: RealtimeChannel) => void,
    private onOpen: (ch: RealtimeChannel) => void, private onStatus: (s: NetStatus) => void) {
    addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
    steady.add(this);
    void this.open();
  }
  reopen() { this.tries = 0; void this.open(); }
  private set(s: NetStatus) { if (s !== this.status) { this.status = s; this.onStatus(s); } }
  private wake = () => {
    if (document.visibilityState === 'visible' && this.status === 'lost') { this.tries = 0; void this.open(); }
  };
  private async open() {
    const gen = ++this.gen;
    clearTimeout(this.timer);
    if (this.ch) { drop(this.topic, this.ch); this.ch = undefined; }
    if (this.status !== 'lost') this.set('connecting');
    await closing.get(this.topic);
    if (gen !== this.gen) return; // refermé ou relancé entre-temps
    const ch = (this.ch = realtime().channel(this.topic, { config: { broadcast: { self: false }, presence: { key: this.key } } }));
    this.setup(ch);
    ch.subscribe((s) => {
      if (gen !== this.gen) return;
      if (s === 'SUBSCRIBED') { this.tries = 0; this.set('on'); this.onOpen(ch); return; }
      this.set('lost');
      this.gen++; // les autres rappels de ce canal ne comptent plus
      this.timer = window.setTimeout(() => void this.open(), Math.min(15000, 1500 * 2 ** this.tries++));
    });
  }
  send(event: string, payload: object) { if (this.status === 'on') void this.ch?.send({ type: 'broadcast', event, payload }); }
  track(p: object) { if (this.status === 'on') void this.ch?.track(p); }
  presence<T>() { return (this.ch?.presenceState() ?? {}) as unknown as Record<string, T[]>; }
  close() {
    steady.delete(this);
    this.gen++;
    clearTimeout(this.timer);
    removeEventListener('online', this.wake);
    document.removeEventListener('visibilitychange', this.wake);
    if (this.ch) drop(this.topic, this.ch);
    this.ch = undefined;
    this.set('off');
  }
}

export class Multiplayer {
  private net?: SteadyChannel;
  readonly id = sessionId();
  riders = new Map<string, RiderState>();
  members: Member[] = [];
  room = '';
  me: Omit<Member, 'id'> = { name: 'Cycliste' };
  onMsg?: (m: GroupMsg) => void;
  onCall?: (m: CallMsg) => void;
  /** quelqu'un arrive, part ou change sa fiche ; ma connexion change d'état */
  onGroup?: () => void;
  /** vrai quand je roule sur le parcours du groupe : sinon les autres n'influencent pas ma sortie */
  racing = false;

  constructor(private onChange: () => void) {}

  get available() { return !!SUPABASE_URL && !!SUPABASE_KEY; }
  get joined() { return !!this.net; }
  get status(): NetStatus { return this.net?.status ?? 'off'; }

  join(room: string) {
    const me = this.me;
    this.leave();
    this.me = me; // leave() efface « prêt », l'organisateur et l'heure
    this.room = room;
    this.net = new SteadyChannel(`velo:${room}`, this.id, (ch) => {
      ch.on('broadcast', { event: 'pos' }, ({ payload }) => {
        const p = payload as Omit<RiderState, 'at'>;
        this.riders.set(p.id, { ...p, at: Date.now() });
        this.onChange();
      });
      ch.on('broadcast', { event: 'grp' }, ({ payload }) => this.onMsg?.(payload as GroupMsg));
      ch.on('broadcast', { event: 'call' }, ({ payload }) => this.onCall?.(payload as CallMsg));
      ch.on('presence', { event: 'sync' }, () => this.sync());
    }, () => this.net?.track(this.me), () => { this.onChange(); this.onGroup?.(); });
    this.onChange();
  }

  private sync() {
    const st = this.net?.presence<Omit<Member, 'id'>>() ?? {};
    this.members = Object.entries(st).map(([id, l]) => ({ ...l[l.length - 1], id }));
    for (const id of this.riders.keys()) if (!st[id]) this.riders.delete(id);
    this.onChange();
    this.onGroup?.();
  }

  /** Met à jour ma fiche (nom, prêt, home trainer, maillot…) ; n'envoie que si elle change. */
  update(p: Partial<Omit<Member, 'id'>>) {
    const next = { ...this.me, ...p };
    if (JSON.stringify(next) === JSON.stringify(this.me)) return;
    this.me = next;
    this.net?.track(next);
  }

  send(d: number, power: number, speed: number) {
    this.net?.send('pos', { id: this.id, name: this.me.name, d, power, speed, kit: this.me.kit });
  }
  tell(m: GroupMsg) { this.net?.send('grp', m); }
  sendCall(m: CallMsg) { this.net?.send('call', m); }

  leave() {
    const n = this.net;
    this.net = undefined;
    n?.close();
    this.riders.clear();
    this.members = [];
    this.racing = false;
    this.me = { name: this.me.name, kit: this.me.kit, trainer: this.me.trainer };
    this.onChange();
  }

  /** Coureurs actifs (vus dans les 30 dernières secondes). */
  active() {
    if (!this.racing) return [];
    const now = Date.now();
    // entre deux messages, on prolonge la position avec la dernière vitesse connue (max 3 s) ; sans nouvelles, il s'arrête
    return [...this.riders.values()].filter((r) => now - r.at < 30000)
      .map((r) => ({ ...r, speed: now - r.at < 3500 ? r.speed : 0, d: r.d + (r.speed / 3.6) * Math.min(3, (now - r.at) / 1000) }));
  }
}

/**
 * « Rester groupés » : multiplicateur appliqué à ma progression sur la route (jamais à la puissance).
 * gapM > 0 : le groupe est devant. Rien ne bouge à moins de 5 m, sinon rattrapage doux et borné.
 */
export function togetherFactor(gapM: number) {
  const g = Math.abs(gapM) < 5 ? 0 : gapM - Math.sign(gapM) * 5;
  return 1 + Math.max(-0.4, Math.min(1, g / 60));
}

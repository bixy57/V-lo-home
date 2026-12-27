// Multijoueur : un groupe = un canal Supabase Realtime. La « présence » dit qui est là (salon d'attente),
// la « diffusion » transporte les positions, le départ et les messages. Rien n'est stocké en base.
import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config';
import type { Kit } from './avatar';
import type { CallInfo, CallMsg } from './call';
import { now as clock } from './clock';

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
  /** surnom, affiché sous le prénom */
  nick?: string;
  kit?: Kit;
  ready?: boolean;
  /** home trainer connecté, simulation, ou tapis de course */
  trainer?: 'on' | 'sim' | 'run' | '';
  host?: boolean;
  /** heure de départ connue (ms) : les retardataires l'apprennent ainsi */
  startAt?: number;
  /** présent quand ce cycliste est dans l'appel */
  call?: CallInfo;
  /** a choisi lui-même son portrait (ou de ne pas en avoir) ; sinon, numéro de la fiche préparée par un proche, qui le lui donne */
  pic?: boolean;
  pal?: string;
  /** version de la fiche : la plus récente l'emporte */
  rev?: number;
  /** clé qui montre mes prochains groupes à ceux avec qui j'ai roulé, sans lien */
  circle?: string;
  /** même appareil : page rouverte, dont l'ancienne fiche traîne encore un moment */
  dev?: string;
}
export type GroupMsg = { type: 'start'; at: number; /** délai jusqu'au départ (ms) */ in: number } | { type: 'say'; name: string; text: string };
/** Portrait d'un membre ; `pal` : préparé par un proche, son téléphone peut le garder. */
export interface FaceMsg { id: string; img: string; pal?: string }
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

/** Cet appareil, d'une ouverture à l'autre : un numéro au hasard, sans rapport avec la personne. */
function deviceId() {
  let id = localStorage.getItem('mpDev');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('mpDev', id); }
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
  send(event: string, payload: object | ArrayBuffer) { if (this.status === 'on') void this.ch?.send({ type: 'broadcast', event, payload }); }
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
  me: Omit<Member, 'id'> = { name: 'Cycliste', dev: deviceId() };
  onMsg?: (m: GroupMsg) => void;
  onCall?: (m: CallMsg) => void;
  onAv?: (b: ArrayBuffer) => void;
  onFace?: (m: FaceMsg) => void;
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
    this.me = { ...me, rev: Math.max(clock(), (me.rev ?? 0) + 1) }; // leave() efface « prêt », l'organisateur et l'heure
    this.room = room;
    this.net = new SteadyChannel(`velo:${room}`, this.id, (ch) => {
      ch.on('broadcast', { event: 'pos' }, ({ payload }) => {
        const p = payload as Omit<RiderState, 'at'>;
        this.riders.set(p.id, { ...p, at: Date.now() });
        this.onChange();
      });
      ch.on('broadcast', { event: 'grp' }, ({ payload }) => this.onMsg?.(payload as GroupMsg));
      ch.on('broadcast', { event: 'call' }, ({ payload }) => this.onCall?.(payload as CallMsg));
      ch.on('broadcast', { event: 'face' }, ({ payload }) => this.onFace?.(payload as FaceMsg));
      ch.on('broadcast', { event: 'av' }, ({ payload }) => { if (payload instanceof ArrayBuffer) this.onAv?.(payload); });
      ch.on('broadcast', { event: 'card' }, ({ payload }) => { const m = payload as Member; this.cards.set(m.id, m); this.sync(); });
      ch.on('presence', { event: 'sync' }, () => this.sync());
    }, () => { this.tracks = []; this.track(); this.card(); }, () => { this.onChange(); this.onGroup?.(); });
    this.onChange();
  }

  private sync() {
    const st = this.net?.presence<Omit<Member, 'id'>>() ?? {};
    const all: Member[] = Object.entries(st).map(([id, l]) => {
      const m = { ...l[l.length - 1], id }, c = this.cards.get(id);
      return c && (c.rev ?? 0) > (m.rev ?? 0) ? c : m;
    });
    // page rouverte sur le même téléphone : l'ancienne fiche reste jusqu'à une minute, on ne garde que la dernière
    const older = (a: Member, b: Member) => b.id === this.id || (a.id !== this.id && (b.rev ?? 0) > (a.rev ?? 0));
    this.members = all.filter((a) => !a.dev || !all.some((b) => b !== a && b.dev === a.dev && older(a, b)));
    // un nouveau venu ne connaît que ma présence, parfois en retard d'une fiche
    if (this.members.some((m) => m.id !== this.id && !this.known.has(m.id)) && this.trackLater) this.card();
    for (const id of this.known) if (!st[id]) this.cards.delete(id);
    this.known = new Set(this.members.map((m) => m.id));
    for (const id of this.riders.keys()) if (!this.known.has(id)) this.riders.delete(id);
    this.onChange();
    this.onGroup?.();
  }

  /** Met à jour ma fiche (nom, prêt, home trainer, maillot…) ; n'envoie que si elle change. */
  update(p: Partial<Omit<Member, 'id'>>) {
    const next = { ...this.me, ...p };
    if (JSON.stringify(next) === JSON.stringify(this.me)) return;
    this.me = { ...next, rev: Math.max(clock(), (this.me.rev ?? 0) + 1) };
    this.card();
    this.track();
  }
  private cards = new Map<string, Member>();
  private known = new Set<string>();
  /** Aux présents, tout de suite : ce message-là n'est pas limité en nombre. */
  private card() { this.net?.send('card', { ...this.me, id: this.id }); }
  private tracks: number[] = [];
  private trackLater = 0;
  /**
   * Présence : Supabase ferme le canal au-delà de 5 mises à jour en 30 s (prêt, départ, appel, micro, caméra… on y arrive vite).
   * On en envoie 4 au plus, la dernière fiche partant dès qu'une place se libère.
   */
  private track() {
    clearTimeout(this.trackLater);
    this.trackLater = 0;
    const t = performance.now();
    this.tracks = this.tracks.filter((x) => t - x < 32_000);
    if (this.tracks.length < 4) { this.tracks.push(t); this.net?.track(this.me); } else this.trackLater = window.setTimeout(() => this.track(), this.tracks[0] + 32_100 - t);
  }

  send(d: number, power: number, speed: number) {
    this.net?.send('pos', { id: this.id, name: this.me.name, d, power, speed, kit: this.me.kit });
  }
  tell(m: GroupMsg) { this.net?.send('grp', m); }
  sendCall(m: CallMsg) { this.net?.send('call', m); }
  sendFace(m: FaceMsg) { this.net?.send('face', m); }
  sendAv(b: ArrayBuffer) { this.net?.send('av', b); }

  leave() {
    const n = this.net;
    this.net = undefined;
    n?.close();
    clearTimeout(this.trackLater);
    this.trackLater = 0;
    this.riders.clear();
    this.cards.clear();
    this.known.clear();
    this.members = [];
    this.racing = false;
    this.me = { name: this.me.name, kit: this.me.kit, trainer: this.me.trainer, dev: this.me.dev };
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
 * gapM > 0 : le groupe est devant. Rien ne bouge à moins de 1 m (côte à côte), sinon rattrapage doux et borné.
 * Au-delà de 100 m, plus personne ne se voit : celui de derrière revient bien plus vite et celui de devant l'attend.
 */
export function togetherFactor(gapM: number) {
  const g = Math.abs(gapM) < 1 ? 0 : gapM - Math.sign(gapM);
  const far = Math.max(0, Math.abs(g) - 100) / 100;
  return g > 0 ? 1 + Math.min(1, g / 60) + Math.min(3, far) : 1 + Math.max(-0.4, g / 60) - Math.min(0.4, far * 0.3);
}

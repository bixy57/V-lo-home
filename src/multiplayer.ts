// Multijoueur : chaque cycliste diffuse sa position sur le parcours via Supabase Realtime
// (canal « broadcast » + « presence », aucune donnée stockée en base).
import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config';

export interface RiderState {
  id: string;
  name: string;
  d: number; // distance sur le parcours (m)
  power: number;
  speed: number; // km/h
  kit?: { base: string; stripe?: string; pattern?: 'band' | 'stripes' | 'halves' | 'chevron'; helmet?: string };
  at: number; // horodatage de réception
}

export class Multiplayer {
  private client?: SupabaseClient;
  private channel?: RealtimeChannel;
  readonly id = crypto.randomUUID();
  riders = new Map<string, RiderState>();
  room = '';

  constructor(private onChange: () => void) {}

  get available() { return !!SUPABASE_URL && !!SUPABASE_KEY; }
  get joined() { return !!this.channel; }

  async join(room: string, name: string) {
    if (!this.available) throw new Error('Serveur multijoueur non configuré');
    await this.leave();
    this.client ??= createClient(SUPABASE_URL, SUPABASE_KEY);
    this.room = room;
    const ch = this.client.channel(`velo:${room}`, { config: { broadcast: { self: false }, presence: { key: this.id } } });
    ch.on('broadcast', { event: 'pos' }, ({ payload }) => {
      const p = payload as Omit<RiderState, 'at'>;
      this.riders.set(p.id, { ...p, at: Date.now() });
      this.onChange();
    });
    ch.on('presence', { event: 'leave' }, ({ key }) => {
      this.riders.delete(key);
      this.onChange();
    });
    ch.on('presence', { event: 'join' }, ({ key, newPresences }) => {
      const p = newPresences[0] as unknown as { name?: string };
      if (key !== this.id && !this.riders.has(key)) {
        this.riders.set(key, { id: key, name: p?.name ?? '?', d: 0, power: 0, speed: 0, at: Date.now() });
        this.onChange();
      }
    });
    await new Promise<void>((res, rej) => {
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') { await ch.track({ name }); res(); }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') rej(new Error(`Connexion au salon impossible (${status})`));
      });
    });
    this.channel = ch;
  }

  kit?: RiderState['kit'];

  send(name: string, d: number, power: number, speed: number) {
    this.channel?.send({ type: 'broadcast', event: 'pos', payload: { id: this.id, name, d, power, speed, kit: this.kit } });
  }

  async leave() {
    if (this.channel) await this.client?.removeChannel(this.channel);
    this.channel = undefined;
    this.riders.clear();
    this.onChange();
  }

  /** Coureurs actifs (vus dans les 30 dernières secondes). */
  active() {
    const now = Date.now();
    // entre deux messages, on prolonge la position avec la dernière vitesse connue (max 3 s)
    return [...this.riders.values()].filter((r) => now - r.at < 30000)
      .map((r) => ({ ...r, d: r.d + (r.speed / 3.6) * Math.min(3, (now - r.at) / 1000) }));
  }
}

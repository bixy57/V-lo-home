// Lien téléphone → télé : le téléphone diffuse la route et les compteurs, la télé dessine.
import { SteadyChannel, NetStatus } from './multiplayer';
import type { Kit } from './avatar';
import type { Look } from './demo';
import type { HouseLook } from './house';
import { parseGpx, type Route, type RoutePoint } from './route';
import { LIBRARY, fetchLibraryGpx } from './library';
import type { Marker } from './world3d';
import type { Signal } from './call';
import type { LiveSky } from './weather';

export interface TvRider { id: string; name: string; d: number; speed?: number; lane?: number; kit?: Kit }
/** Décor : envoyé au branchement puis à chaque changement. */
export interface TvSetup {
  name: string;
  /** distance, latitude, longitude, altitude ; absent = boucle libre */
  pts?: [number, number, number, number][];
  routeName?: string;
  /** nom du décor livré avec l'appli (public/real) */
  decor?: string;
  /** trajet qui précède ce parcours livré, quand il part de chez moi */
  lead?: [number, number, number, number][];
  lengthM?: number;
  climbM?: number;
  /** mon départ et ma maison, pour les dessiner sur l'écran relié ; rien n'y est enregistré */
  home?: { lat: number; lon: number; look?: HouseLook };
  /** parcours imaginaire, ou paysage inventé demandé : pas de vraies rues */
  real?: boolean;
  kit: Kit;
  ambience: { time: string; weather: string };
  cam: string;
  ftp: number;
  markers: Marker[];
}
/** Compteurs : une fois par seconde. */
export interface TvTick {
  run: boolean; t: number; d: number; dist: number; v: number;
  p?: number; c?: number; hr?: number; g: number; wkg?: number; climb: number;
  /** ligne du bas : consigne ERG, bloc de séance, sortie de groupe… */
  line?: string; big?: string;
  /** vent et aspiration, qui changent la vitesse à watts égaux */
  air?: string;
  pos?: string; others: TvRider[];
  /** compte à rebours du départ (s) */
  cd?: number;
  /** dernier survol demandé en mode démo : numéro, et monument (absent : retour derrière le cycliste) */
  fly?: { n: number; look?: Look };
  /** soleil et météo du moment */
  sky?: LiveSky;
}

/** Appel du groupe : qui est là, puis la mise en relation de chaque image. */
export interface TvCall { list: { id: string; name: string; cam: boolean; mic: boolean; talk: boolean; on: boolean }[] }
export type TvCallMsg = TvCall | ({ id: string } & Signal);

export const TV_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Trace allégée : 1 200 points au plus, pour tenir dans un seul message. */
export function packRoute(r: Route): [number, number, number, number][] {
  const step = Math.max(8, r.lengthM / 1200);
  const out: [number, number, number, number][] = [];
  let last = -1e9;
  r.points.forEach((p, i) => {
    if (p.d - last < step && i !== r.points.length - 1) return;
    out.push([Math.round(p.d), +p.lat.toFixed(5), +p.lon.toFixed(5), Math.round(p.ele * 10) / 10]);
    last = p.d;
  });
  return out;
}
const quad = (p: RoutePoint): [number, number, number, number] => [+p.d.toFixed(2), +p.lat.toFixed(6), +p.lon.toFixed(6), +p.ele.toFixed(2)];
/** Parcours livré avec l'appli : l'écran charge lui-même le tracé complet, on n'envoie que ce qui le précède. */
export const packLead = (r: Route) => (r.base ? r.points.slice(0, r.points.length - r.base.points.length).map(quad) : undefined);
/** Tracé complet d'un parcours livré ; rien s'il manque ou ne correspond pas : la trace allégée suffit alors. */
export async function fullRoute(s: TvSetup): Promise<Route | undefined> {
  const lib = LIBRARY.find((r) => r.id === s.decor);
  if (!lib || !s.lengthM) return undefined;
  try {
    const base = parseGpx(await fetchLibraryGpx(lib), lib.name), off = s.lengthM - base.lengthM;
    if (off < -1 || (off > 1 && !s.lead?.length)) return undefined;
    const points: RoutePoint[] = off > 1 ? [...s.lead!.map(([d, lat, lon, ele]) => ({ d, lat, lon, ele })), ...base.points.map((p) => ({ ...p, d: p.d + off }))] : base.points;
    return { ...base, name: s.routeName ?? base.name, points, lengthM: s.lengthM, climbM: s.climbM ?? base.climbM };
  } catch { return undefined; }
}
export function unpackRoute(s: TvSetup): Route | undefined {
  if (!s.pts?.length) return undefined;
  const points: RoutePoint[] = s.pts.map(([d, lat, lon, ele]) => ({ d, lat, lon, ele }));
  return { name: s.routeName ?? '', real: s.decor, points, lengthM: points[points.length - 1].d, climbM: s.climbM ?? 0 };
}

export class TvLink {
  private net?: SteadyChannel;
  code = '';
  /** la télé répond */
  live = false;
  /** elle a déjà répondu : même muette un moment, on reste relié */
  paired = false;
  onCall?: (m: { id: string } & Signal) => void;
  private lastSeen = 0;
  private setupKey = '';
  constructor(private getSetup: () => TvSetup, private onChange: (live: boolean, s: NetStatus) => void) {
    setInterval(() => { if (this.live && Date.now() - this.lastSeen > 25000) { this.live = false; this.onChange(false, this.status); } }, 5000);
  }
  get on() { return !!this.net; }
  get status(): NetStatus { return this.net?.status ?? 'off'; }
  connect(code: string) {
    this.close();
    this.code = code;
    this.net = new SteadyChannel(`velo-tv:${code}`, 'phone', (ch) => {
      ch.on('broadcast', { event: 'tv' }, ({ payload }) => {
        this.lastSeen = Date.now();
        if ((payload as { hello?: boolean }).hello) this.sendSetup(true);
        this.paired = true;
        if (!this.live) { this.live = true; this.onChange(true, this.status); }
      });
      ch.on('broadcast', { event: 'call' }, ({ payload }) => this.onCall?.(payload as { id: string } & Signal));
    }, () => { this.setupKey = ''; this.net?.send('ping', {}); this.sendSetup(true); }, (s) => this.onChange(this.live, s));
  }
  sendSetup(force = false) {
    if (!this.net) return;
    const s = this.getSetup();
    const key = JSON.stringify([s.routeName, s.decor, s.home, s.pts?.length, s.real, s.kit, s.ambience, s.cam, s.ftp, s.markers.length]);
    if (!force && key === this.setupKey) return;
    this.setupKey = key;
    this.net.send('setup', s);
  }
  tick(t: TvTick) { this.net?.send('tick', t); }
  sendCall(m: TvCallMsg) { this.net?.send('call', m); }
  close() {
    const n = this.net;
    this.net = undefined;
    this.live = this.paired = false;
    this.code = '';
    n?.close();
  }
}

// Appel entre membres d'un groupe : voix et image passent directement d'un appareil à l'autre (WebRTC).
// Le canal du groupe transporte la mise en relation et, si le réseau interdit la liaison directe, la voix et l'image (relay.ts).
// Rien n'est enregistré.
import { ICE_SERVERS } from './config';
import { Kind, RelayIn, RelayOut, pack, relayAudio, relayReroute, unpack } from './relay';
import { callRoutes, saveRoute, wantedRoute, type CallRoute, type CallRoutes } from './callroute';

/** Ce que chacun annonce dans sa fiche quand il est en appel. `sid` change à chaque entrée dans l'appel. */
export interface CallInfo { sid: string; mic: boolean; cam: boolean }
/** Message de mise en relation ; `n` numérote les tentatives. */
export interface Signal { n: number; sdp?: { type: RTCSdpType; sdp?: string }; ice?: RTCIceCandidateInit[] }
/** État du son chez quelqu'un. `mic` : 0 ne capte rien, 1 capte, 2 capte une voix ; `hear` : la même chose pour ce qu'il reçoit de nous. */
export interface SoundState { mic: Loud; hear: Loud; out: CallRoute; play: boolean }
type Loud = 0 | 1 | 2;
/** `fix` : « je ne t'entends pas, relance ton micro » */
export type CallMsg = { from: string; to: string } & (Signal | { bye: true } | { st: SoundState } | { fix: true });

export const callSupported = () => typeof RTCPeerConnection !== 'undefined';

export interface LinkOpts {
  /** un seul des deux côtés appelle et relance : jamais de conflit */
  caller: boolean;
  kinds: ('audio' | 'video')[];
  send(s: Signal): void;
  /** pistes à envoyer, dans l'ordre de `kinds` */
  tracks?(): (MediaStreamTrack | null)[];
  onTrack?(t: MediaStreamTrack): void;
  onState(): void;
  maxBitrate?(): number;
}

/** Liaison directe avec un appareil. Si elle tombe, l'appelant recommence de zéro jusqu'à ce qu'elle revienne. */
export class Link {
  private pc?: RTCPeerConnection;
  /** part de l'heure : après une reprise, un nouvel appel n'est jamais pris pour un ancien */
  private n = 0;
  private since = Date.now();
  private jobs: Promise<unknown> = Promise.resolve();
  private early: RTCIceCandidateInit[] = [];
  private closed = false;
  private was = false;
  private fails = 0;
  constructor(private o: LinkOpts) { if (o.caller) this.dial(); }
  get connected() { return this.pc?.connectionState === 'connected'; }

  private run(f: () => Promise<unknown>) { this.jobs = this.jobs.then(() => (this.closed ? undefined : f())).catch((e) => console.warn('Appel :', e)); }
  private fresh(n: number) {
    this.pc?.close();
    this.n = n; this.since = Date.now(); this.early = []; this.was = false;
    const pc = (this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS }));
    let batch: RTCIceCandidateInit[] = [], timer = 0;
    pc.onicecandidate = (e) => {
      if (!e.candidate || pc !== this.pc) return;
      batch.push(e.candidate.toJSON());
      timer ||= window.setTimeout(() => { timer = 0; const ice = batch; batch = []; if (pc === this.pc) this.o.send({ n, ice }); }, 200);
    };
    pc.ontrack = (e) => { if (pc === this.pc) this.o.onTrack?.(e.track); };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      this.since = Date.now();
      if (pc.connectionState === 'connected') { this.was = true; this.fails = 0; this.tune(); }
      this.o.onState();
    };
    return pc;
  }
  private async attach(pc: RTCPeerConnection) {
    const mine = this.o.tracks?.();
    await Promise.all(pc.getTransceivers().map((t, i) => {
      t.direction = mine ? 'sendrecv' : 'recvonly';
      return mine ? t.sender.replaceTrack(mine[i] ?? null) : undefined;
    }));
  }
  /** Appelle, ou rappelle avec une liaison neuve. */
  dial() {
    if (!this.o.caller || this.closed) return;
    this.since = Date.now();
    this.run(async () => {
      const pc = this.fresh(Math.max(this.n + 1, Date.now()));
      for (const k of this.o.kinds) pc.addTransceiver(k);
      await this.attach(pc);
      await pc.setLocalDescription(await pc.createOffer());
      this.o.send({ n: this.n, sdp: pc.localDescription!.toJSON() });
    });
  }
  signal(s: Signal) {
    this.run(async () => {
      if (s.sdp?.type === 'offer') {
        if (this.o.caller || s.n <= this.n) return;
        const pc = this.fresh(s.n);
        await pc.setRemoteDescription(s.sdp);
        await this.attach(pc);
        await pc.setLocalDescription(await pc.createAnswer());
        this.o.send({ n: s.n, sdp: pc.localDescription!.toJSON() });
        return;
      }
      const pc = this.pc;
      if (!pc || s.n !== this.n) return;
      if (s.sdp && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(s.sdp);
        for (const c of this.early.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      }
      for (const c of s.ice ?? []) if (pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {}); else this.early.push(c);
    });
  }
  /** Mes pistes ont changé (caméra allumée, micro repris). */
  refresh() { this.run(async () => { if (this.pc && this.o.tracks) await this.attachOnly(this.pc); }); }
  private async attachOnly(pc: RTCPeerConnection) {
    const mine = this.o.tracks!();
    await Promise.all(pc.getTransceivers().map((t, i) => (t.sender.track === (mine[i] ?? null) ? undefined : t.sender.replaceTrack(mine[i] ?? null))));
    this.tune();
  }
  /** Image volontairement légère : la 3D et le réseau passent d'abord. */
  tune() {
    const max = this.o.maxBitrate?.();
    if (!max || !this.connected) return;
    for (const s of this.pc!.getSenders()) {
      if (s.track?.kind !== 'video') continue;
      const p = s.getParameters();
      if (!p.encodings?.length || p.encodings[0].maxBitrate === max) continue;
      p.encodings[0].maxBitrate = max;
      void s.setParameters(p).catch(() => {});
    }
  }
  private energy = { in: { e: 0, t: 0 }, out: { e: 0, t: 0 } };
  /** Force moyenne, depuis la mesure précédente, du son reçu (in) ou de mon micro (out), de 0 à 1. Rien si le navigateur ne la donne pas. */
  async level(dir: 'in' | 'out') {
    const end = dir === 'in' ? this.pc?.getReceivers().find((x) => x.track.kind === 'audio') : this.pc?.getSenders().find((x) => x.track?.kind === 'audio');
    let out: number | undefined;
    (await end?.getStats())?.forEach((s: { type: string; totalAudioEnergy?: number; totalSamplesDuration?: number }) => {
      if (s.type !== (dir === 'in' ? 'inbound-rtp' : 'media-source') || s.totalSamplesDuration === undefined) return;
      const e = s.totalAudioEnergy ?? 0, t = s.totalSamplesDuration, was = this.energy[dir];
      this.energy[dir] = { e, t };
      if (t > was.t && e >= was.e) out = Math.sqrt((e - was.e) / (t - was.t));
    });
    return out;
  }
  /** À appeler régulièrement : relance une liaison qui n'aboutit pas ou qui est tombée. */
  check() {
    if (!this.o.caller || this.connected) return;
    const dead = this.pc?.connectionState === 'failed';
    // un réseau qui bloque ne se débloque pas en insistant : on espace les essais, jusqu'à une minute
    if (Date.now() - this.since > Math.min(60_000, (dead ? 2000 : this.was ? 6000 : 12000) * 2 ** Math.min(5, this.fails))) { this.fails++; this.dial(); }
  }
  close() { this.closed = true; this.pc?.close(); this.pc = undefined; }
}

export interface PeerView {
  sid: string; name: string; mic: boolean; cam: boolean; connected: boolean; blocked: boolean; talking: boolean; video?: MediaStreamTrack;
  /** son micro est ouvert mais ne capte rien */
  dead: boolean;
}
interface Peer { sid: string; id: string; name: string; info: CallInfo; link: Link; audio: HTMLAudioElement; video?: MediaStreamTrack; talkAt: number; talking: boolean; goneAt: number; upAt: number; relay?: RelayIn; shown?: boolean; said?: string;
  /** dernier son reçu, même faible */
  heardAt: number;
  st?: SoundState; stAt: number; stSaid?: string; lost: number; redialed?: boolean; blockedPlay?: boolean }

export interface CallHost {
  id: string;
  members(): { id: string; name: string; call?: CallInfo }[];
  /** met à jour ma fiche ; undefined = hors appel */
  announce(c: CallInfo | undefined): void;
  send(m: CallMsg): void;
  /** voix et image par le canal du groupe, quand la liaison directe est impossible */
  sendAv(b: ArrayBuffer): void;
  log(text: string): void;
  onChange(): void;
  onError(text: string): void;
  /** quelqu'un ne m'entend pas et demande que je relance mon micro */
  onDeaf(name: string, muted: boolean): void;
}

const why = (e: unknown, what: string) => {
  const n = (e as Error)?.name;
  return n === 'NotAllowedError' ? `${what} refusé. Autorise-le dans les réglages du site (icône à gauche de l’adresse).`
    : n === 'NotFoundError' ? `${what} introuvable sur cet appareil.` : `${what} indisponible : une autre appli l’utilise peut-être.`;
};

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const micOf = (id?: string) => (id ? { ...AUDIO, deviceId: { exact: id } } : AUDIO);
const VIDEO = { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 } };
/** Sans liaison directe après ce délai (ms), la voix passe par le groupe. */
const RELAY_AFTER = 4000;
/** Même dans le calme, un micro capte un léger souffle ; en dessous de ce niveau, il est muet. */
const DEAD = 2e-5, VOICE = 0.012;
/** Durée (ms) sans aucun son avant de le croire muet. */
const DEAD_AFTER = 8000;

export class Call {
  me?: CallInfo;
  private peers = new Map<string, Peer>();
  private mic?: MediaStreamTrack;
  cam?: MediaStreamTrack;
  joining = false;
  /** sorties de son possibles sur ce téléphone, et celle en service */
  routes: CallRoutes = {};
  route: CallRoute = 'speaker';
  /** mises en relation reçues avant la fiche de leur auteur */
  private waiting: CallMsg[] = [];
  private out = new RelayOut((k, d) => { if (this.me) this.h.sendAv(pack(k, this.me.sid, d)); });
  constructor(private h: CallHost) {}

  /** Entre dans l'appel, caméra allumée ou non. Une seule demande d'autorisation pour les deux. */
  async join(video = false) {
    if (this.me || this.joining) return;
    this.joining = true;
    relayAudio();
    this.h.onChange();
    let mic: MediaStreamTrack | undefined, cam: MediaStreamTrack | undefined;
    // sorties déjà connues (micro autorisé une fois) : on ouvre tout de suite le bon micro, et lui seul
    this.routes = await callRoutes();
    this.route = wantedRoute(this.routes);
    const id = this.routes[this.route]?.id;
    if (video) try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: micOf(id), video: VIDEO });
      [mic, cam] = [s.getAudioTracks()[0], s.getVideoTracks()[0]];
    } catch { /* l'un des deux manque ou est refusé : on les demande séparément */ }
    if (mic) this.watchMic(mic); else mic = await this.openMic(id);
    if (mic) {
      this.routes = await callRoutes();
      mic = await this.through(wantedRoute(this.routes), mic);
    }
    if (!this.joining) { mic?.stop(); cam?.stop(); return; } // raccroché pendant la demande d'autorisation
    this.joining = false;
    this.mic = mic;
    if (cam) this.watchCam(cam);
    this.cam = cam;
    this.me = { sid: crypto.randomUUID(), mic: !!mic, cam: !!cam };
    this.aliveAt = Date.now(); this.voiceAt = 0; this.restarts = 0; this.dead = false;
    this.waiting = [];
    this.h.announce(this.me);
    this.h.log(`Appel : je rejoins (micro ${mic ? 'oui' : 'non'}, caméra ${cam ? 'oui' : 'non'})`);
    this.sync();
    this.h.onChange();
    if (video && !cam) await this.openCam();
  }
  private watchMic(t: MediaStreamTrack) { t.onended = () => { if (this.mic === t) void this.revive(); }; }
  private watchCam(t: MediaStreamTrack) { t.onended = () => { if (this.cam === t) void this.revive(); }; }
  /** Ouvre le micro `id`, ou à défaut celui que le téléphone propose. */
  private async openMic(id?: string) {
    const ask = async (want?: string) => (await navigator.mediaDevices.getUserMedia({ audio: micOf(want) })).getAudioTracks()[0];
    try {
      let t = id ? await ask(id).catch(() => undefined) : undefined;
      // un micro qu'on vient de fermer met parfois un instant à se libérer
      if (id && !t) { await new Promise((r) => setTimeout(r, 400)); t = await ask(id).catch(() => undefined); }
      if (id && !t) this.h.log('✗ Son de l’appel : micro voulu refusé par le téléphone, j’en prends un autre');
      t ??= await ask();
      this.watchMic(t);
      return t;
    } catch (e) { this.h.onError(`${why(e, 'Micro')} Tu peux écouter les autres.`); return undefined; }
  }
  /**
   * Fait sortir l'appel par `r` : rend le micro qui va avec, ou un autre si le téléphone refuse.
   * L'ancien est fermé avant : avec deux micros ouverts ensemble, certains téléphones en rendent un muet.
   */
  private async through(r: CallRoute, mic: MediaStreamTrack, again = false) {
    const id = this.routes[r]?.id;
    let t: MediaStreamTrack | undefined = mic;
    if (again || (id && mic.getSettings().deviceId !== id)) {
      const { enabled } = mic;
      mic.onended = null;
      mic.stop();
      t = await this.openMic(id);
      if (!t) return undefined;
      t.enabled = enabled;
      void relayReroute();
    }
    if (!id) return t;
    if (t.getSettings().deviceId === id) this.route = r;
    this.h.log(`Son de l’appel : ${this.route}, possibles : ${Object.keys(this.routes).join(', ')}`);
    return t;
  }
  private rerouting = false;
  /** Change la sortie du son pendant l'appel. */
  async setRoute(r: CallRoute, keep = true, again = false) {
    if (!this.me || !this.mic || this.rerouting) return;
    if (keep) saveRoute(r);
    const { sid } = this.me;
    this.rerouting = true;
    const t = await this.through(r, this.mic, again).finally(() => { this.rerouting = false; this.aliveAt = Date.now(); });
    if (this.me?.sid !== sid) { t?.stop(); return; }
    this.mic = t;
    this.refresh();
    if (!t) this.set({ mic: false }); else this.h.onChange();
  }
  /** Écouteurs branchés ou retirés pendant l'appel : le son suit. */
  async checkRoutes() {
    if (!this.me || this.rerouting) return;
    const had = this.routes, can = await callRoutes();
    if (!this.me || this.rerouting || !can.speaker) return;
    this.routes = can;
    if (can.headset && !had.headset && this.route !== 'headset') await this.setRoute('headset', false);
    else if (!can[this.route]) await this.setRoute('speaker', false);
    else if (!!can.headset !== !!had.headset) this.h.onChange();
  }
  // ---- Le son passe-t-il vraiment ? ----
  /** dernière fois que mon micro a capté quelque chose, et une voix */
  private aliveAt = 0;
  private voiceAt = 0;
  private shownLoud = false;
  private restarts = 0;
  /** mon micro est ouvert mais ne capte rien, même relancé */
  dead = false;
  /** le navigateur refuse de jouer le son tant qu'on n'a pas touché l'écran */
  get silenced() { return [...this.peers.values()].some((p) => p.blockedPlay); }
  get loud() { return !!this.me?.mic && Date.now() - this.voiceAt < 900; }
  private restartMic() { return this.setRoute(this.route, false, true); }
  private play(p: Peer) {
    if (!p.audio.srcObject) return;
    p.audio.play().then(() => { if (p.blockedPlay) { p.blockedPlay = false; this.h.onChange(); } }).catch((e) => {
      if (p.blockedPlay || (e as Error).name === 'AbortError') return;
      p.blockedPlay = true;
      this.h.log(`✗ Son de ${p.name} bloqué par le navigateur : ${(e as Error).name}`);
      this.h.onChange();
    });
  }
  /** « Je n'entends pas » : relance le son des deux côtés. Dit si une voix arrivait quand même ces derniers temps. */
  fixSound() {
    if (!this.me) return { names: [], heard: false };
    relayAudio();
    const list = [...this.peers.values()], heard = list.some((p) => Date.now() - p.talkAt < 20_000);
    this.h.log(`Je n’entends pas : ${heard ? 'une voix arrivait' : 'aucune voix reçue'}, je relance`);
    for (const p of list) {
      this.h.send({ from: this.me.sid, to: p.sid, fix: true });
      const t = (p.audio.srcObject as MediaStream | null)?.getAudioTracks()[0];
      if (t) { p.audio.srcObject = new MediaStream([t]); this.play(p); }
    }
    if (this.me.mic) void this.restartMic();
    return { names: list.map((p) => p.name), heard };
  }
  private fixedAt = 0;
  private onFix(p: Peer) {
    if (Date.now() - this.fixedAt < 5000) return;
    this.fixedAt = Date.now();
    this.h.log(`${p.name} ne m’entend pas : ${this.me!.mic ? 'je relance mon micro' : 'mon micro est coupé'}`);
    this.h.onDeaf(p.name, !this.me!.mic);
    if (this.me!.mic) void this.restartMic();
  }
  /** Mon micro capte-t-il quelque chose ? Sinon on le relance une fois, puis on prévient. */
  private checkMic() {
    const now = Date.now(), p = [...this.peers.values()].find((x) => x.link.connected);
    if (!p || !this.mic || !this.me!.mic || this.rerouting) { this.aliveAt = now; this.dead = false; return; }
    const t = this.mic;
    void p.link.level('out').then((v) => {
      if (t !== this.mic) return;
      if (v === undefined || v > DEAD) { this.aliveAt = Date.now(); if (this.dead) { this.dead = false; this.h.onChange(); } }
      if (v !== undefined && v > VOICE) { const quiet = !this.loud; this.voiceAt = Date.now(); if (quiet) this.h.onChange(); }
    }).catch(() => {});
    if (now - this.aliveAt < DEAD_AFTER || this.dead) return;
    this.h.log(`✗ Mon micro ne capte rien depuis ${DEAD_AFTER / 1000} s (${t.label || 'sans nom'}${t.muted ? ', coupé par le téléphone' : ''})`);
    if (this.restarts++ < 1) { void this.restartMic(); return; }
    this.dead = true;
    this.h.onChange();
  }
  /** Chacun dit à l'autre ce que son micro capte et ce qu'il entend : sans ça, chaque téléphone croit que tout va bien. */
  private tellSound(p: Peer) {
    const now = Date.now();
    if (now - p.stAt < 4000 || !p.link.connected) return;
    p.stAt = now;
    this.h.send({ from: this.me!.sid, to: p.sid, st: { mic: this.myLoud(), hear: this.hearing(p), out: this.route, play: !p.audio.paused } });
  }
  private myLoud(): Loud { const now = Date.now(); return !this.me?.mic ? 1 : this.dead ? 0 : now - this.voiceAt < DEAD_AFTER ? 2 : 1; }
  private hearing(p: Peer): Loud { const now = Date.now(); return now - p.talkAt < DEAD_AFTER ? 2 : now - p.heardAt < DEAD_AFTER ? 1 : 0; }
  private onSound(p: Peer, st: SoundState) {
    const was = p.st?.mic;
    p.st = st;
    const text = `Chez ${p.name} : micro ${['muet', 'ouvert', 'capte une voix'][st.mic]}, ${['ne m’entend pas', 'me reçoit', 'entend ma voix'][st.hear]}, sortie ${st.out}${st.play ? '' : ', son bloqué'}`;
    if (text !== p.stSaid) { p.stSaid = text; this.h.log(text); }
    // une voix part d'un côté et rien n'arrive de l'autre : on refait la liaison, une fois
    const lost = (st.mic === 2 && p.info.mic && this.hearing(p) === 0) || (this.myLoud() === 2 && this.me!.mic && st.hear === 0);
    p.lost = lost ? p.lost + 1 : 0;
    if (p.lost > 2 && !p.redialed) { p.redialed = true; this.h.log(`✗ La voix ne passe pas avec ${p.name} : je refais la liaison`); p.link.dial(); }
    if ((was === 0) !== (st.mic === 0)) this.h.onChange();
  }

  /** Le téléphone coupe parfois le micro ou la caméra pendant une absence : on les reprend au retour. */
  async revive() {
    if (!this.me || document.visibilityState !== 'visible') return;
    const sid = this.me.sid;
    if (this.mic?.readyState === 'ended') {
      this.mic = undefined;
      const t = await this.openMic(this.routes[this.route]?.id);
      if (this.me?.sid !== sid) { t?.stop(); return; }
      this.mic = t;
      if (t) t.enabled = this.me.mic; else this.set({ mic: false });
    }
    if (this.cam?.readyState === 'ended') { this.cam = undefined; await this.openCam(); }
    this.refresh();
    for (const p of this.peers.values()) if (!p.link.connected) p.link.dial();
  }
  private set(p: Partial<CallInfo>) {
    if (!this.me) return;
    this.me = { ...this.me, ...p };
    this.h.announce(this.me);
    this.h.onChange();
  }
  async toggleMic() {
    if (!this.me) return;
    if (!this.mic) {
      const first = await this.openMic(this.routes[this.route]?.id);
      if (!first) return;
      this.routes = await callRoutes();
      const t = await this.through(wantedRoute(this.routes), first);
      if (!t) return;
      if (!this.me) { t.stop(); return; }
      this.mic = t;
      this.refresh();
      this.set({ mic: true });
      return;
    }
    this.mic.enabled = !this.me.mic;
    this.set({ mic: !this.me.mic });
  }
  private opening = false;
  async toggleCam() {
    if (!this.me || this.opening) return;
    if (this.cam) { this.cam.stop(); this.cam = undefined; this.refresh(); this.set({ cam: false }); return; }
    await this.openCam();
  }
  private async openCam() {
    const sid = this.me?.sid;
    this.opening = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: VIDEO });
      const t = s.getVideoTracks()[0];
      if (!this.me || this.me.sid !== sid) { t.stop(); return; }
      this.watchCam(t);
      this.cam = t;
      this.refresh();
      this.set({ cam: true });
    } catch (e) { this.h.onError(why(e, 'Caméra')); this.set({ cam: false }); } finally { this.opening = false; }
  }
  private refresh() { for (const p of this.peers.values()) p.link.refresh(); }

  /** À appeler quand la liste du groupe change. */
  sync() {
    if (!this.me) return;
    const list = this.h.members().filter((m) => m.id !== this.h.id);
    for (const p of [...this.peers.values()]) {
      const m = list.find((x) => x.id === p.id);
      if (m && m.call?.sid !== p.sid) this.drop(p); // a raccroché, ou est revenu dans un nouvel appel
      else if (!m) p.goneAt ||= Date.now();
      else { p.goneAt = 0; p.name = m.name; p.info = m.call!; }
    }
    for (const m of list) if (m.call && !this.peers.has(m.call.sid)) this.add(m.id, m.name, m.call);
    this.h.onChange();
  }
  private add(id: string, name: string, info: CallInfo) {
    const my = this.me!.sid, sid = info.sid;
    const audio = new Audio();
    audio.autoplay = true;
    const p: Peer = { sid, id, name, info, audio, talkAt: 0, talking: false, goneAt: 0, upAt: Date.now(), heardAt: Date.now(), stAt: Date.now(), lost: 0, link: undefined as unknown as Link };
    p.link = new Link({
      caller: my < sid, kinds: ['audio', 'video'],
      send: (s) => this.h.send({ from: my, to: sid, ...s }),
      tracks: () => [this.mic ?? null, this.cam ?? null],
      onTrack: (t) => {
        if (t.kind === 'video') p.video = t;
        else { audio.srcObject = new MediaStream([t]); this.play(p); }
        this.h.onChange();
      },
      onState: () => this.h.onChange(),
      maxBitrate: () => (this.peers.size > 3 ? 150_000 : 350_000),
    });
    this.peers.set(sid, p);
    const mine = this.waiting.filter((w) => w.from === sid);
    this.waiting = this.waiting.filter((w) => w.from !== sid);
    for (const w of mine) this.signal(w);
  }
  private drop(p: Peer) { p.link.close(); p.relay?.close(); p.audio.srcObject = null; this.peers.delete(p.sid); }

  signal(m: CallMsg) {
    if (!this.me || m.to !== this.me.sid) return;
    const p = this.peers.get(m.from);
    if ('bye' in m) { if (p) { this.drop(p); this.h.onChange(); } return; }
    if ('st' in m) { if (p) this.onSound(p, m.st); return; }
    if ('fix' in m) { if (p) this.onFix(p); return; }
    if (p) p.link.signal(m); else { this.waiting.push(m); if (this.waiting.length > 60) this.waiting.shift(); }
  }
  /** Voix ou image reçue par le canal du groupe. */
  av(buf: ArrayBuffer) {
    const m = this.me && unpack(buf), p = m && this.peers.get(m.sid);
    if (!p) return;
    const fresh = !p.relay?.at || Date.now() - p.relay.at > 5000;
    p.relay ??= new RelayIn();
    if (p.link.connected) p.relay.at = Date.now(); // déjà en direct : ne pas l'entendre deux fois
    else p.relay.take(m.kind, m.data);
    if (fresh) this.h.onChange();
  }
  private relayed(p: Peer) { return !p.link.connected && !!p.relay && Date.now() - p.relay.at < 5000; }
  /** Souvent (image suivante) : envoie par le groupe tant qu'un appareil n'est pas joignable directement. */
  relayTick() {
    if (!this.me) return;
    const need = [...this.peers.values()].filter((p) => !p.link.connected && (Date.now() - p.upAt > RELAY_AFTER || this.relayed(p))).length;
    if (!need) { this.out.stop(); return; }
    this.out.run(this.mic, this.cam);
    this.out.tick(need > 2 ? 1 : need > 1 ? 2 : 4);
  }
  /** Toutes les demi-secondes : liaisons à relancer, qui parle, qui est parti. */
  tick() {
    if (!this.me) return;
    const now = Date.now();
    let changed = false;
    this.checkMic();
    if (this.loud !== this.shownLoud) { this.shownLoud = this.loud; changed = true; }
    for (const p of [...this.peers.values()]) {
      p.link.check();
      if (p.link.connected) p.upAt = now; else p.heardAt = now;
      this.tellSound(p);
      if (p.audio.paused && p.link.connected) this.play(p);
      else if (now - p.upAt > 20000 && now - p.upAt < 21000) changed = true;
      if (this.relayed(p)) { p.talkAt = Math.max(p.talkAt, p.relay!.loudAt); if (!!p.relay!.video !== !!p.shown) { p.shown = !!p.relay!.video; changed = true; } }
      const how = p.link.connected ? 'liaison directe' : this.relayed(p) ? 'par le serveur, liaison directe impossible' : now - p.upAt > 15000 ? 'aucune liaison' : '';
      if (how && how !== p.said) { p.said = how; this.h.log(`Appel avec ${p.name} : ${how}`); changed = true; }
      const was = now - p.talkAt < 900;
      if (p.info.mic && p.link.connected) void p.link.level('in').then((v = 0) => { if (v > DEAD) p.heardAt = Date.now(); if (v > VOICE) { const quiet = Date.now() - p.talkAt >= 900; p.talkAt = Date.now(); if (quiet) this.h.onChange(); } }).catch(() => {});
      if (p.talking !== was) { p.talking = was; changed = true; }
      // sa connexion au groupe peut tomber sans couper la voix : on ne le retire que si la voix est tombée aussi
      if (p.goneAt && now - p.goneAt > 5000 && !p.link.connected && !this.relayed(p)) { this.drop(p); changed = true; }
    }
    if (changed) this.h.onChange();
  }
  view(): PeerView[] {
    const now = Date.now();
    return [...this.peers.values()].map((p) => {
      const relayed = this.relayed(p), connected = p.link.connected || relayed, video = relayed ? p.relay!.video : p.video;
      return { sid: p.sid, name: p.name, mic: p.info.mic, cam: p.info.cam && !!video && connected, connected, blocked: !connected && now - p.upAt > 20000, talking: now - p.talkAt < 900, dead: connected && p.info.mic && p.st?.mic === 0, video };
    });
  }
  hangup() {
    this.joining = false;
    if (!this.me) { this.h.onChange(); return; }
    for (const p of [...this.peers.values()]) { this.h.send({ from: this.me.sid, to: p.sid, bye: true }); this.drop(p); }
    this.out.stop();
    const { mic, cam } = this;
    this.mic = this.cam = undefined;
    mic?.stop(); cam?.stop();
    this.me = undefined;
    this.waiting = [];
    this.h.announce(undefined);
    this.h.onChange();
  }
}

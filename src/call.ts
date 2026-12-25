// Appel entre membres d'un groupe : voix et image passent directement d'un appareil à l'autre (WebRTC).
// Le canal du groupe ne transporte que la mise en relation. Rien n'est enregistré, rien ne passe par un serveur.
import { ICE_SERVERS } from './config';

/** Ce que chacun annonce dans sa fiche quand il est en appel. `sid` change à chaque entrée dans l'appel. */
export interface CallInfo { sid: string; mic: boolean; cam: boolean }
/** Message de mise en relation ; `n` numérote les tentatives. */
export interface Signal { n: number; sdp?: { type: RTCSdpType; sdp?: string }; ice?: RTCIceCandidateInit[] }
export type CallMsg = { from: string; to: string } & (Signal | { bye: true });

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
      if (pc.connectionState === 'connected') { this.was = true; this.tune(); }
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
  private energy = { e: 0, t: 0 };
  /** Force moyenne du son reçu depuis l'appel précédent, de 0 à 1. */
  async level() {
    const r = this.pc?.getReceivers().find((x) => x.track.kind === 'audio');
    let out = 0;
    (await r?.getStats())?.forEach((s: { type: string; totalAudioEnergy?: number; totalSamplesDuration?: number }) => {
      if (s.type !== 'inbound-rtp') return;
      const e = s.totalAudioEnergy ?? 0, t = s.totalSamplesDuration ?? 0, was = this.energy;
      this.energy = { e, t };
      if (t > was.t && e >= was.e) out = Math.sqrt((e - was.e) / (t - was.t));
    });
    return out;
  }
  /** À appeler régulièrement : relance une liaison qui n'aboutit pas ou qui est tombée. */
  check() {
    if (!this.o.caller || this.connected) return;
    const dead = this.pc?.connectionState === 'failed';
    if (Date.now() - this.since > (dead ? 2000 : this.was ? 6000 : 12000)) this.dial();
  }
  close() { this.closed = true; this.pc?.close(); this.pc = undefined; }
}

export interface PeerView { sid: string; name: string; mic: boolean; cam: boolean; connected: boolean; blocked: boolean; talking: boolean; video?: MediaStreamTrack }
interface Peer { sid: string; id: string; name: string; info: CallInfo; link: Link; audio: HTMLAudioElement; video?: MediaStreamTrack; talkAt: number; talking: boolean; goneAt: number; upAt: number }

export interface CallHost {
  id: string;
  members(): { id: string; name: string; call?: CallInfo }[];
  /** met à jour ma fiche ; undefined = hors appel */
  announce(c: CallInfo | undefined): void;
  send(m: CallMsg): void;
  onChange(): void;
  onError(text: string): void;
}

const why = (e: unknown, what: string) => {
  const n = (e as Error)?.name;
  return n === 'NotAllowedError' ? `${what} refusé. Autorise-le dans les réglages du site (icône à gauche de l’adresse).`
    : n === 'NotFoundError' ? `${what} introuvable sur cet appareil.` : `${what} indisponible : une autre appli l’utilise peut-être.`;
};

export class Call {
  me?: CallInfo;
  private peers = new Map<string, Peer>();
  private mic?: MediaStreamTrack;
  cam?: MediaStreamTrack;
  joining = false;
  /** mises en relation reçues avant la fiche de leur auteur */
  private waiting: CallMsg[] = [];
  constructor(private h: CallHost) {}

  async join() {
    if (this.me || this.joining) return;
    this.joining = true;
    this.h.onChange();
    const mic = await this.openMic();
    if (!this.joining) { mic?.stop(); return; } // raccroché pendant la demande d'autorisation
    this.joining = false;
    this.mic = mic;
    this.me = { sid: crypto.randomUUID(), mic: !!mic, cam: false };
    this.waiting = [];
    this.h.announce(this.me);
    this.sync();
    this.h.onChange();
  }
  private async openMic() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const t = s.getAudioTracks()[0];
      t.onended = () => { if (this.mic === t) void this.revive(); };
      return t;
    } catch (e) { this.h.onError(`${why(e, 'Micro')} Tu peux écouter les autres.`); return undefined; }
  }
  /** Le téléphone coupe parfois le micro ou la caméra pendant une absence : on les reprend au retour. */
  async revive() {
    if (!this.me || document.visibilityState !== 'visible') return;
    const sid = this.me.sid;
    if (this.mic?.readyState === 'ended') {
      this.mic = undefined;
      const t = await this.openMic();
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
      const t = await this.openMic();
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
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 } } });
      const t = s.getVideoTracks()[0];
      if (!this.me || this.me.sid !== sid) { t.stop(); return; }
      t.onended = () => { if (this.cam === t) void this.revive(); };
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
    const p: Peer = { sid, id, name, info, audio, talkAt: 0, talking: false, goneAt: 0, upAt: Date.now(), link: undefined as unknown as Link };
    p.link = new Link({
      caller: my < sid, kinds: ['audio', 'video'],
      send: (s) => this.h.send({ from: my, to: sid, ...s }),
      tracks: () => [this.mic ?? null, this.cam ?? null],
      onTrack: (t) => {
        if (t.kind === 'video') p.video = t;
        else { audio.srcObject = new MediaStream([t]); void audio.play().catch(() => {}); }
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
  private drop(p: Peer) { p.link.close(); p.audio.srcObject = null; this.peers.delete(p.sid); }

  signal(m: CallMsg) {
    if (!this.me || m.to !== this.me.sid) return;
    const p = this.peers.get(m.from);
    if ('bye' in m) { if (p) { this.drop(p); this.h.onChange(); } return; }
    if (p) p.link.signal(m); else { this.waiting.push(m); if (this.waiting.length > 60) this.waiting.shift(); }
  }
  /** Toutes les demi-secondes : liaisons à relancer, qui parle, qui est parti. */
  tick() {
    if (!this.me) return;
    const now = Date.now();
    let changed = false;
    for (const p of [...this.peers.values()]) {
      p.link.check();
      if (p.link.connected) p.upAt = now;
      else if (now - p.upAt > 30000 && now - p.upAt < 31000) changed = true;
      const was = now - p.talkAt < 900;
      if (p.info.mic && p.link.connected) void p.link.level().then((v) => { if (v > 0.012) { const quiet = Date.now() - p.talkAt >= 900; p.talkAt = Date.now(); if (quiet) this.h.onChange(); } }).catch(() => {});
      if (p.talking !== was) { p.talking = was; changed = true; }
      // sa connexion au groupe peut tomber sans couper la voix : on ne le retire que si la voix est tombée aussi
      if (p.goneAt && now - p.goneAt > 5000 && !p.link.connected) { this.drop(p); changed = true; }
    }
    if (changed) this.h.onChange();
  }
  view(): PeerView[] {
    const now = Date.now();
    return [...this.peers.values()].map((p) => ({
      sid: p.sid, name: p.name, mic: p.info.mic, cam: p.info.cam && !!p.video && p.link.connected, connected: p.link.connected,
      blocked: !p.link.connected && now - p.upAt > 30000, talking: now - p.talkAt < 900, video: p.video,
    }));
  }
  hangup() {
    this.joining = false;
    if (!this.me) { this.h.onChange(); return; }
    for (const p of [...this.peers.values()]) { this.h.send({ from: this.me.sid, to: p.sid, bye: true }); this.drop(p); }
    const { mic, cam } = this;
    this.mic = this.cam = undefined;
    mic?.stop(); cam?.stop();
    this.me = undefined;
    this.waiting = [];
    this.h.announce(undefined);
    this.h.onChange();
  }
}

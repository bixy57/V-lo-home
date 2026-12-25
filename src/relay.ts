// Secours de l'appel : certains réseaux empêchent deux appareils de se joindre directement (Wi-Fi qui isole ses appareils, 4G…).
// La voix et l'image passent alors par le canal du groupe, en plus léger : 16 kHz comprimé, quelques images par seconde. Rien n'est stocké.

const RATE = 16000, CHUNK = 3200; // 200 ms
const SID = 36;
export const enum Kind { hello, audio, image }

export function pack(kind: Kind, sid: string, data?: Uint8Array): ArrayBuffer {
  const b = new Uint8Array(1 + SID + (data?.length ?? 0));
  b[0] = kind;
  for (let i = 0; i < SID; i++) b[1 + i] = sid.charCodeAt(i);
  if (data) b.set(data, 1 + SID);
  return b.buffer;
}
export function unpack(buf: ArrayBuffer): { kind: Kind; sid: string; data: Uint8Array } | undefined {
  const b = new Uint8Array(buf);
  if (b.length < 1 + SID) return undefined;
  return { kind: b[0], sid: String.fromCharCode(...b.subarray(1, 1 + SID)), data: b.subarray(1 + SID) };
}

// loi µ : un octet par échantillon, comme le téléphone fixe, mais deux fois plus d'aigus
export function toMu(x: number) {
  const s = x < 0 ? 0x80 : 0, m = Math.log1p(255 * Math.min(1, Math.abs(x))) / Math.log(256);
  return s | Math.round(m * 127);
}
const MU = Float32Array.from({ length: 256 }, (_, i) => ((i & 0x80 ? -1 : 1) * (Math.pow(256, (i & 127) / 127) - 1)) / 255);

let ctx: AudioContext | undefined;
/** À appeler sur un geste (entrer dans l'appel) : le navigateur n'autorise le son qu'après. */
export function relayAudio() {
  try { ctx ??= new AudioContext(); if (ctx.state !== 'running') void ctx.resume(); } catch { /* pas de son */ }
  return ctx;
}

/** Le son déjà en route garde son ancienne sortie : on le relance pour qu'il suive le haut-parleur, le téléphone ou les écouteurs. */
export async function relayReroute() {
  if (ctx?.state !== 'running') return;
  try { await ctx.suspend(); await ctx.resume(); } catch { /* pas de son */ }
}

const WORKLET = `registerProcessor('voix', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(${CHUNK}); this.n = 0; this.p = 0; this.s = 0; this.k = 0; }
  process(i) {
    const x = i[0][0]; if (!x) return true;
    const r = ${RATE} / sampleRate;
    for (let j = 0; j < x.length; j++) {
      this.s += x[j]; this.k++; this.p += r;
      if (this.p >= 1) { this.p -= 1; this.b[this.n++] = this.s / this.k; this.s = this.k = 0; if (this.n === ${CHUNK}) { this.port.postMessage(this.b.slice()); this.n = 0; } }
    }
    return true;
  } });`;
let loaded: Promise<void> | undefined;

/** Capte mon micro et ma caméra et les envoie en petits paquets. */
export class RelayOut {
  on = false;
  private mic?: MediaStreamTrack;
  private cam?: MediaStreamTrack;
  private src?: MediaStreamAudioSourceNode;
  private node?: AudioWorkletNode;
  private video?: HTMLVideoElement;
  private canvas = document.createElement('canvas');
  private prev?: Uint8Array;
  private loudAt = 0;
  private sentAt = 0;
  private imgAt = 0;
  private drawing = false;
  constructor(private send: (k: Kind, data?: Uint8Array) => void) {}

  run(mic: MediaStreamTrack | undefined, cam: MediaStreamTrack | undefined) {
    this.on = true;
    if (mic !== this.mic) { this.closeMic(); this.mic = mic; if (mic) void this.openMic(mic); }
    if (cam !== this.cam) {
      this.cam = cam;
      if (cam) {
        this.video ??= Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true });
        this.video.srcObject = new MediaStream([cam]);
        void this.video.play().catch(() => {});
      } else if (this.video) this.video.srcObject = null;
    }
  }
  stop() {
    if (!this.on) return;
    this.on = false;
    this.closeMic();
    this.mic = this.cam = undefined;
    if (this.video) this.video.srcObject = null;
  }
  private closeMic() { this.src?.disconnect(); this.node?.disconnect(); if (this.node) this.node.port.onmessage = null; this.src = this.node = undefined; this.prev = undefined; }
  private async openMic(t: MediaStreamTrack) {
    const c = relayAudio();
    if (!c?.audioWorklet) return;
    try {
      await (loaded ??= c.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))));
      if (this.mic !== t) return;
      this.src = c.createMediaStreamSource(new MediaStream([t]));
      this.node = new AudioWorkletNode(c, 'voix', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      this.node.port.onmessage = (e) => this.voice(e.data as Float32Array);
      this.src.connect(this.node);
    } catch (e) { loaded = undefined; console.warn('Appel, secours :', e); }
  }
  /** On n'envoie que quand quelqu'un parle, avec le morceau d'avant pour ne pas manger la première syllabe. */
  private voice(x: Float32Array) {
    let e = 0;
    for (const v of x) e += v * v;
    const now = Date.now(), out = Uint8Array.from(x, toMu);
    if (Math.sqrt(e / x.length) > 0.006) {
      if (now - this.loudAt > 900 && this.prev) this.push(Kind.audio, this.prev);
      this.loudAt = now;
    }
    if (now - this.loudAt < 900) this.push(Kind.audio, out);
    this.prev = out;
  }
  private push(k: Kind, d?: Uint8Array) { this.sentAt = Date.now(); this.send(k, d); }
  /** À appeler souvent : image suivante, ou simple « je suis là » quand rien d'autre ne part. */
  tick(fps: number) {
    if (!this.on) return;
    const now = Date.now();
    if (now - this.sentAt > 1500) this.push(Kind.hello);
    const v = this.video;
    if (!this.cam || !v?.videoWidth || this.drawing || now - this.imgAt < 1000 / fps - 60) return;
    this.imgAt = now;
    this.drawing = true;
    const c = this.canvas;
    c.width = 240; c.height = Math.round((240 * v.videoHeight) / v.videoWidth);
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob((b) => {
      this.drawing = false;
      if (b && this.on && this.cam) void b.arrayBuffer().then((a) => this.push(Kind.image, new Uint8Array(a)));
    }, 'image/jpeg', 0.5);
  }
}

/** Ce que je reçois d'une personne. */
export class RelayIn {
  at = 0;
  loudAt = 0;
  private imgAt = 0;
  private next = 0;
  private canvas?: HTMLCanvasElement;
  private track?: MediaStreamTrack;
  /** image reçue récemment, sous forme de piste comme en liaison directe */
  get video() { return Date.now() - this.imgAt < 6000 ? this.track : undefined; }
  take(kind: Kind, data: Uint8Array) {
    this.at = Date.now();
    if (kind === Kind.audio) this.play(data);
    else if (kind === Kind.image) void this.show(data);
  }
  private play(d: Uint8Array) {
    const c = relayAudio();
    if (!c || !d.length || d.length > RATE) return;
    const x = new Float32Array(d.length);
    let e = 0;
    for (let i = 0; i < d.length; i++) { x[i] = MU[d[i]]; e += x[i] * x[i]; }
    if (Math.sqrt(e / x.length) > 0.012) this.loudAt = Date.now();
    const b = c.createBuffer(1, x.length, RATE);
    b.copyToChannel(x, 0);
    // réserve de 180 ms contre les à-coups du réseau ; trop de retard : on saute ce morceau
    if (this.next < c.currentTime + 0.02) this.next = c.currentTime + 0.18;
    if (this.next > c.currentTime + 1.2) return;
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(this.next);
    this.next += b.duration;
  }
  private async show(d: Uint8Array) {
    try {
      const img = await createImageBitmap(new Blob([d.slice()], { type: 'image/jpeg' }));
      if (img.width > 1000) return;
      this.canvas ??= document.createElement('canvas');
      if (this.canvas.width !== img.width || this.canvas.height !== img.height) { this.canvas.width = img.width; this.canvas.height = img.height; }
      const g = this.canvas.getContext('2d')!;
      this.track ??= this.canvas.captureStream(8).getVideoTracks()[0];
      g.drawImage(img, 0, 0);
      img.close();
      this.imgAt = Date.now();
    } catch { /* image abîmée */ }
  }
  close() { this.track?.stop(); }
}

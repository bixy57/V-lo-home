// Séance qui continue quand on change d'appli.
// Android endort Chrome quelques secondes après qu'on l'a quitté (minuteries, Bluetooth et réseau compris), sauf s'il
// joue un son ou garde une fenêtre à l'écran. On utilise les deux moyens, et on détecte les coupures pour tout rebrancher.

/** Au-delà (ms), ce n'est plus un simple retard : le téléphone avait endormi l'appli. */
const ASLEEP_MS = 8000;

const jobs = new Set<{ ms: number; at: number; fn: () => void }>();
const wakers = new Set<(asleepS: number) => void>();
let last = Date.now();

function beat() {
  const now = Date.now();
  const gap = now - last;
  last = now;
  if (gap > ASLEEP_MS) for (const w of wakers) w(Math.round(gap / 1000));
  for (const j of jobs) if (now >= j.at || j.at - now > j.ms) { j.at = now - j.at < j.ms && now >= j.at ? j.at + j.ms : now + j.ms; j.fn(); }
}
// Le navigateur ralentit les minuteries d'une page cachée (jusqu'à une par minute), pas celles d'un worker.
try {
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),250)'], { type: 'text/javascript' })));
  w.onmessage = beat;
  w.onerror = () => setInterval(beat, 250);
} catch { setInterval(beat, 250); }

/** Comme setInterval, sans ralentir en arrière-plan. Renvoie de quoi l'arrêter. */
export function every(ms: number, fn: () => void) {
  const j = { ms, at: Date.now() + ms, fn };
  jobs.add(j);
  return () => { jobs.delete(j); };
}
/** Prévient quand l'appli se réveille, avec la durée du sommeil (s). */
export function onWake(fn: (asleepS: number) => void) { wakers.add(fn); }

export const isAndroid = /Android/i.test(navigator.userAgent);

/** Boucle de 12 s, trop faible pour s'entendre : un vrai silence ou un son trop court ne compterait pas comme un son. */
function faintTone() {
  const rate = 8000, n = rate * 12;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const txt = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  txt(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); txt(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(60 * Math.sin((2 * Math.PI * 40 * i) / rate)), true);
  return URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }));
}

/** Son de fond : Android traite alors Chrome comme un lecteur de musique et ne l'endort pas. */
export class KeepAlive {
  private audio?: HTMLAudioElement;
  private wanted = false;
  constructor(private onPlayPause: (a: 'play' | 'pause') => void, private log: (m: string) => void) {}
  get playing() { return !!this.audio && !this.audio.paused; }
  get on() { return this.wanted; }
  /** Sans geste récent, le navigateur peut refuser le son : `on` redevient faux et on réessaie au prochain toucher. */
  start(title: string) {
    if (this.wanted) { this.title(title); return; } // déjà lancé : si une autre appli a pris le son, on le lui laisse
    this.wanted = true;
    if (!this.audio) {
      this.audio = new Audio(faintTone());
      this.audio.loop = true;
      // une autre appli prend le son (musique, vidéo) : on ne le lui reprend pas
      this.audio.onpause = () => { if (this.wanted) this.log('Son de fond coupé par une autre appli'); };
    }
    this.audio.play().then(() => this.log('Arrière-plan : son de fond actif'), () => { this.wanted = false; });
    this.title(title);
  }
  private shown = '';
  private title(title: string) {
    const ms = navigator.mediaSession;
    if (!ms || title === this.shown) return;
    this.shown = title;
    try { ms.metadata = new MediaMetadata({ title, artist: 'Vélo Maison' }); } catch { /* facultatif */ }
    for (const a of ['play', 'pause'] as const) try { ms.setActionHandler(a, () => this.onPlayPause(a)); } catch { /* facultatif */ }
  }
  state(running: boolean) { if (this.wanted && navigator.mediaSession) navigator.mediaSession.playbackState = running ? 'playing' : 'paused'; }
  stop() {
    this.wanted = false;
    this.shown = '';
    this.audio?.pause();
    if (navigator.mediaSession) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; }
  }
}

export interface FloatInfo { power: string; color: string; time: string; line: string; cells: [string, string][]; paused: boolean }

/** Petite fenêtre avec les compteurs, par-dessus les autres applis : Chrome reste à l'écran, donc éveillé. */
export class FloatingWindow {
  private canvas = document.createElement('canvas');
  private video?: HTMLVideoElement;
  static get available() { return !!document.pictureInPictureEnabled && 'captureStream' in HTMLCanvasElement.prototype; }
  get open() { return !!this.video && document.pictureInPictureElement === this.video; }
  constructor(private info: () => FloatInfo, private onChange: () => void) {
    this.canvas.width = 640; this.canvas.height = 360;
    every(500, () => { if (this.open) this.draw(); });
  }
  private draw() {
    const x = this.canvas.getContext('2d')!, i = this.info();
    x.fillStyle = '#15181b'; x.fillRect(0, 0, 640, 360);
    x.fillStyle = i.color; x.fillRect(0, 0, 640, 10);
    x.textBaseline = 'alphabetic';
    x.textAlign = 'left'; x.fillStyle = i.color; x.font = '700 170px "Barlow Condensed", sans-serif'; x.fillText(i.power, 28, 176);
    const w = x.measureText(i.power).width;
    x.fillStyle = '#c0c7cc'; x.font = '500 40px Barlow, sans-serif'; x.fillText('W', 40 + w, 176);
    x.textAlign = 'right'; x.fillStyle = '#f4f2ec'; x.font = '700 84px "Barlow Condensed", sans-serif'; x.fillText(i.time, 612, 108);
    x.fillStyle = '#ffc914'; x.font = '500 34px Barlow, sans-serif'; x.fillText(i.paused ? 'En pause' : i.line, 612, 168, 330);
    x.textAlign = 'center';
    i.cells.forEach(([v, l], k) => {
      const cx = 110 + k * 210;
      x.fillStyle = '#f4f2ec'; x.font = '700 88px "Barlow Condensed", sans-serif'; x.fillText(v, cx, 288);
      x.fillStyle = '#c0c7cc'; x.font = '500 32px Barlow, sans-serif'; x.fillText(l, cx, 334);
    });
  }
  /** À appeler sur un geste : le navigateur l'exige. */
  async toggle() {
    if (this.open) { await document.exitPictureInPicture(); return; }
    this.draw();
    if (!this.video) {
      const v = (this.video = document.createElement('video'));
      v.muted = true; v.playsInline = true;
      v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none';
      v.addEventListener('enterpictureinpicture', this.onChange);
      v.addEventListener('leavepictureinpicture', this.onChange);
      v.srcObject = this.canvas.captureStream(4);
      document.body.append(v);
    }
    const p = this.video.play();
    this.draw();
    await p;
    await this.video.requestPictureInPicture();
  }
  async close() { if (this.open) await document.exitPictureInPicture().catch(() => {}); }
}

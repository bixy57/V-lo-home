// Tapis de course : le coureur avance à la vitesse de la bande.
// - Domyos T900C et proches : protocole maison sur un port série Bluetooth, repris de bixy57/zwift-t900c (lui-même
//   d'après qdomyos-zwift, domyostreadmill.cpp). Une fois relié, la console n'agit plus seule : elle envoie ses
//   touches à l'appli, qui doit renvoyer la consigne. Sans réponse de l'appli, STOP ne fait donc plus rien.
// - tapis au standard FTMS et capteurs de foulée : lecture seule, la console garde la main.
// - tout autre tapis : ManualBelt, la vitesse est recopiée à la main.
// Règle de sécurité : la bande ne démarre et n'accélère que sur un geste (console ou bouton), jamais à cause du
// parcours, du groupe ou d'une reconnexion. Seule la pente suit la route, par paliers, et sans toucher à la vitesse.
import { every } from './background';
import { diag } from './devices';
import { DataListener, SteadyDevice, pause, within } from './ftms';

const DOMYOS_SERVICE = '49535343-fe7d-4ae5-8fa9-9fafd205e455';
const DOMYOS_NOTIFY = '49535343-1e4d-4bd9-ba61-23c647249616';
const DOMYOS_WRITE = '49535343-8841-43f4-a8d4-ecbe34729bb3';
const FTMS = 0x1826, TREADMILL_DATA = 0x2acd;
const RSC = 0x1814, RSC_MEASUREMENT = 0x2a53;

export const BELT_MIN = 1, BELT_MAX = 22;
/** Accélération de la bande : 0,5 km/h par seconde. */
const RAMP = 0.5, RAMP_MS = 1000;
/** Sans mesure depuis ce délai (ms), aucune consigne de vitesse n'est envoyée à l'aveugle. */
const SILENT_MS = 3000;
/** La pente suit la route par paliers de 0,5 %, un toutes les 2 s : le temps que le moteur suive, et sans surprise. */
const SLOPE_STEP = 0.5, SLOPE_MS = 2000, SLOPE_MAX = 10;
const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const INIT = [[0xf0, 0xc8, 0x01, 0xb9], [0xf0, 0xc9, 0xb9], [0xf0, 0xa3, 0x93], [0xf0, 0xa4, 0x94], [0xf0, 0xa5, 0x95], [0xf0, 0xab, 0x9b], [0xf0, 0xc4, 0x03, 0xb7]];
const BT_WORD = [0xf0, 0xcb, 0x02, 0x00, 0x08, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01, 0x00, 0x00, 0x01, 0xff, 0xff, 0xff, 0xff, 0xb6];
const START_1 = [0xf0, 0xad, 0xff, 0xff, 0x00, 0x05, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00, 0x00, 0xff, 0xff, 0xff, 0x01, 0xff, 0xff, 0xff, 0x94];
const START_2 = [0xf0, 0xcb, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01, 0x00, 0x14, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xbd];
const STOP = [0xf0, 0xc8, 0x00, 0xb8];
const NO_OP = [0xf0, 0xac, 0x9c];

/** Le dernier octet est la somme des autres. */
const sealed = (f: number[]) => { f[f.length - 1] = f.slice(0, -1).reduce((a, b) => a + b, 0) & 0xff; return f; };

/** Consigne de vitesse (km/h) et de pente (%), en dixièmes. */
export function speedFrame(kmh: number, incline: number) {
  const f = [0xf0, 0xad, ...Array<number>(21).fill(0xff)];
  const s = Math.round(clamp(kmh, 0, BELT_MAX) * 10), i = Math.round(clamp(incline, 0, 10) * 10);
  f[4] = s >> 8; f[5] = s & 0xff; f[13] = i >> 8; f[14] = i & 0xff;
  return sealed(f);
}

/** Ce que la console affiche pendant la course. */
export interface BeltDisplay { seconds: number; meters: number; hr?: number }
function displayFrame(d: BeltDisplay, kmh: number, incline: number) {
  const f = [0xf0, 0xcb, 0x03, 0, 0, 0xff, 1, 0, 0, 2, 1, 0, 0, 0, 1, 0, 5, 1, 1, 0, 0x0c, 1, 1, 0, 0, 1, 0];
  const s = Math.floor(d.seconds), long = s > 5999, km = d.meters / 1000;
  f[3] = long ? Math.floor(s / 3600) & 0xff : Math.floor(s / 60);
  f[4] = long ? Math.floor(s / 60) % 60 : s % 60;
  const dec = km < 10 ? 2 : km < 100 ? 1 : 0, v = Math.round(km * 10 ** dec);
  f[7] = (v >> 8) & 0xff; f[8] = v & 0xff; f[9] = dec;
  f[12] = (d.hr ?? 0) & 0xff;
  f[16] = Math.round(incline * 10) & 0xff;
  f[20] = Math.round(kmh * 10) & 0xff;
  return sealed(f);
}

/** Mesures d'une trame Domyos complète (26 octets) : touche de la console, et vitesse, pente, cœur si c'est une F0 BC. */
export function parseDomyos(v: Uint8Array) {
  const key = v[22];
  if (v[1] !== 0xbc) return { key };
  const raw = (v[2] << 8) | v[3], hr = v[18], kmh = v[7] / 10;
  return {
    key, kmh: kmh <= 25 ? kmh : undefined,
    incline: Math.max(0, (raw > 10000 ? raw - 65512 : raw - 1000) / 10),
    hr: hr >= 30 && hr <= 230 ? hr : undefined, // capteurs des poignées
  };
}

/** Treadmill Data (0x2ACD) : vitesse en 0,01 km/h, pente en 0,1 %. */
export function parseTreadmillData(v: DataView) {
  const flags = v.getUint16(0, true);
  let o = 2, kmh: number | undefined, incline: number | undefined;
  if (!(flags & 1)) { kmh = v.getUint16(o, true) / 100; o += 2; }
  if (flags & 2) o += 2; // vitesse moyenne
  if (flags & 4) o += 3; // distance
  if (flags & 8 && v.byteLength >= o + 2) incline = v.getInt16(o, true) / 10;
  return { kmh, incline };
}

export class Treadmill extends SteadyDevice {
  protected filter = FTMS;
  protected label = 'Tapis de course';
  protected tries = 3; // Android n'y arrive pas toujours du premier coup
  readonly spinDownSupported = false;
  speedKmh = 0;
  incline = 0;
  /** ce que la console doit afficher */
  display?: () => BeltDisplay;
  /** touche de la console, ou consigne refusée : un mot à dire */
  onNote?: (text: string) => void;

  private kind: 'domyos' | 'ftms' | 'rsc' = 'ftms';
  private rx?: BluetoothRemoteGATTCharacteristic;
  private tx?: BluetoothRemoteGATTCharacteristic;
  private at = 0; // dernière vitesse reçue
  private timers: (() => void)[] = [];
  private linked = false; // déjà relié une fois

  /** `all` : montre tous les appareils Bluetooth, si le tapis ne s'annonce pas comme prévu. */
  constructor(private onData: DataListener, private all = false) { super(); }

  protected get request(): RequestDeviceOptions {
    const optionalServices = [DOMYOS_SERVICE, FTMS, RSC];
    return this.all ? { acceptAllDevices: true, optionalServices }
      : { filters: [{ namePrefix: 'DOMYOS' }, { namePrefix: 'Domyos' }, { namePrefix: 'domyos' }, { namePrefix: 'T900' }, { services: [DOMYOS_SERVICE] }, { services: [FTMS] }, { services: [RSC] }], optionalServices };
  }

  /** L'appli commande la bande (Domyos) ; sinon elle ne fait que lire. */
  get drives() { return this.kind === 'domyos'; }
  get moving() { return this.speedKmh >= 0.3; }
  private get silent() { return Date.now() - this.at > SILENT_MS; }

  protected async open(server: BluetoothRemoteGATTServer) {
    await pause(600); // laisse Android finir la découverte des services
    this.queue = []; this.half = undefined; this.goal = undefined; this.starting = 0; this.raised = undefined;
    const service = (id: BluetoothServiceUUID) => server.getPrimaryService(id).catch(() => undefined);
    const uart = await service(DOMYOS_SERVICE), ftms = uart ? undefined : await service(FTMS), rsc = uart || ftms ? undefined : await service(RSC);
    if (uart) {
      this.kind = 'domyos';
      this.tx = await uart.getCharacteristic(DOMYOS_WRITE);
      await this.listen(await uart.getCharacteristic(DOMYOS_NOTIFY), this.gotDomyos);
      if (!this.linked) this.handshake();
      else { // la bande tourne peut-être : on écoute d'abord, mise en route seulement si le tapis reste muet
        const t = Date.now();
        setTimeout(() => { if (this.connected && this.at < t) this.handshake(); }, 3000);
      }
    } else if (ftms) {
      this.kind = 'ftms';
      await this.listen(await ftms.getCharacteristic(TREADMILL_DATA), this.gotFtms);
    } else if (rsc) {
      this.kind = 'rsc';
      await this.listen(await rsc.getCharacteristic(RSC_MEASUREMENT), this.gotRsc);
    } else throw Object.assign(new Error('aucune vitesse lisible sur cet appareil'), { name: 'NoBeltError' });
    this.linked = true;
    diag(`Tapis relié (${this.kind})`);
    if (!this.timers.length) this.timers = [every(500, () => this.poll()), every(250, () => this.drive())];
  }
  private async listen(c: BluetoothRemoteGATTCharacteristic, fn: (e: Event) => void) {
    this.rx = c;
    c.addEventListener('characteristicvaluechanged', fn);
    await c.startNotifications();
  }
  protected probe() { return this.rx!.startNotifications(); }
  private unplug() { for (const stop of this.timers) stop(); this.timers = []; this.queue = []; this.goal = undefined; }
  disconnect() { this.unplug(); super.disconnect(); }
  replacedBy(next: SteadyDevice) { if (next !== this) this.unplug(); super.replacedBy(next); }

  private measured(kmh: number | undefined, incline?: number, more: { heartRate?: number; cadenceRpm?: number } = {}) {
    if (incline !== undefined && incline <= 15) this.incline = incline;
    if (kmh === undefined) return;
    this.speedKmh = kmh; this.at = Date.now();
    if (Math.abs(kmh - this.steady.kmh) > 0.25) this.steady = { kmh, at: Date.now() };
    if (!this.moving) this.stopping = 0;
    else if (kmh >= BELT_MIN) this.starting = 0;
    this.onData({ speedKmh: kmh, ...more });
  }
  private gotFtms = (e: Event) => { const m = parseTreadmillData((e.target as BluetoothRemoteGATTCharacteristic).value!); this.measured(m.kmh, m.incline); };
  private gotRsc = (e: Event) => {
    const v = (e.target as BluetoothRemoteGATTCharacteristic).value!;
    this.measured(round1((v.getUint16(1, true) / 256) * 3.6), undefined, { cadenceRpm: v.getUint8(3) });
  };

  // ---------- Protocole Domyos ----------
  private queue: number[][] = [];
  private sending = false;
  private answered?: () => void;
  /** début d'une trame reçue en deux morceaux (20 + 6 ou 20 + 7 octets) */
  private half?: { v: Uint8Array; at: number };
  private tick = 0;

  private gotDomyos = (e: Event) => {
    const dv = (e.target as BluetoothRemoteGATTCharacteristic).value!;
    let v = new Uint8Array(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength));
    if (v.length !== 20) this.answered?.();
    const h = this.half?.v;
    this.half = undefined;
    if (h && v.length === (h[1] === 0xbc ? 6 : 7)) { const whole = new Uint8Array(20 + v.length); whole.set(h); whole.set(v, 20); v = whole; }
    if (v.length === 20 && v[0] === 0xf0 && (v[1] === 0xbc || v[1] === 0xdb)) this.half = { v, at: Date.now() };
    if (v.length !== 26) return;
    const m = parseDomyos(v);
    this.key(m.key);
    this.measured(m.kmh, m.incline, m.hr ? { heartRate: m.hr } : {});
  };

  /** Touches de la console : c'est à l'appli d'obéir. */
  private key(k: number) {
    const speeds: Record<number, number> = { 0x0e: 5, 0x0f: 10, 0x10: 16, 0x11: 22 }, slopes: Record<number, number> = { 0x12: 0, 0x13: 5, 0x14: 10, 0x15: 10 };
    if (k === 0x07) this.stopBelt();
    else if (k === 0x06) this.startBelt();
    else if (k === 0x08 || k === 0x09) this.setSpeed(this.aim + (k === 0x08 ? 0.2 : -0.2));
    else if (k === 0x0c || k === 0x0d) this.setIncline(this.slope + (k === 0x0c ? 0.5 : -0.5));
    else if (k in speeds) this.setSpeed(speeds[k]);
    else if (k in slopes) this.setIncline(slopes[k]);
  }

  private send(...frames: number[][]) { this.queue.push(...frames); void this.pump(); }
  /** Les trames partent une par une ; après chacune, on attend la réponse du tapis (300 ms au plus). */
  private async pump() {
    if (this.sending) return;
    this.sending = true;
    try {
      for (let f = this.queue.shift(); f; f = this.queue.shift()) {
        const tx = this.tx;
        if (!tx) break;
        try {
          for (let i = 0; i < f.length; i += 20) {
            const reply = i + 20 >= f.length ? new Promise<void>((r) => { const t = setTimeout(r, 300); this.answered = () => { clearTimeout(t); r(); }; }) : undefined;
            const part = new Uint8Array(f.slice(i, i + 20));
            await within(tx.properties.writeWithoutResponse ? tx.writeValueWithoutResponse(part) : tx.writeValueWithResponse(part), 4000);
            await reply;
          }
        } catch (e) { diag(`✗ tapis : ${(e as Error).message}`); if (f === STOP) this.stopSent = 0; }
      }
    } finally { this.sending = false; }
  }
  /** Prépare le dialogue ; ne fait pas démarrer la bande. */
  private handshake() { this.send(...INIT, BT_WORD); }
  /** Deux fois par seconde : l'affichage de la console, ou une trame vide qui fait répondre le tapis. */
  private poll() {
    if (!this.connected || !this.drives) return;
    // arrêt demandé mais la bande tourne toujours : on insiste
    if (this.stopping && Date.now() - this.stopSent > 1500 && this.speedKmh > this.stopFrom - 0.3) { this.stopFrom = this.speedKmh; this.sendStop(); return; }
    if (this.stopping) this.stopFrom = Math.min(this.stopFrom, this.speedKmh + 0.3);
    if (this.queue.length > 1 || (this.half && Date.now() - this.half.at < 1500)) return;
    const d = ++this.tick % 2 ? undefined : this.display?.();
    this.send(d ? displayFrame(d, this.speedKmh, this.incline) : NO_OP);
  }

  // ---------- Commandes ----------
  private goal?: number;
  private last = { kmh: 0, incline: 0, at: 0 }; // dernière consigne : la mesure met un moment à suivre
  private starting = 0;
  private stopping = 0;
  private stopSent = 0;
  private stopFrom = 0;
  private get recent() { return Date.now() - this.last.at < 3000; }
  /** Vitesse visée (km/h). */
  get aim() { return this.goal ?? (this.recent ? this.last.kmh : this.speedKmh); }
  private get slope() { return this.recent ? this.last.incline : this.incline; }

  startBelt() {
    if (!this.drives || !this.connected || Date.now() - this.starting < 4000 || (this.moving && !this.stopping)) return;
    diag('Tapis : départ demandé');
    this.stopping = 0; this.goal = undefined; this.starting = Date.now();
    this.last = { kmh: BELT_MIN, incline: this.incline, at: Date.now() };
    const f = speedFrame(BELT_MIN, this.incline);
    this.send(...INIT, f, BT_WORD, START_1, START_2, f);
  }
  /** Passe devant tout ce qui attend, et annule toute accélération en cours. */
  stopBelt() {
    if (!this.drives || (this.stopping && Date.now() - this.stopping < 1500)) return;
    diag('Tapis : arrêt demandé');
    this.goal = undefined; this.starting = 0; this.last.at = 0; this.last.kmh = 0;
    this.stopping = Date.now(); this.stopFrom = this.speedKmh;
    this.sendStop();
  }
  private sendStop() { this.stopSent = Date.now(); this.queue = []; this.send(STOP); }

  setSpeed(kmh: number) {
    if (!this.drives || !this.connected) return;
    if (this.stopping || (!this.moving && Date.now() - this.starting > 8000)) { if (!this.stopping) this.onNote?.('La bande est arrêtée. Lance-la d’abord.'); return; }
    this.goal = round1(clamp(kmh, BELT_MIN, BELT_MAX));
    this.drive();
  }
  nudge(k: number) { this.setSpeed(this.aim + k * 0.1); }
  /** Rejoint la vitesse visée par paliers. */
  private drive() {
    if (this.goal === undefined || Date.now() - this.last.at < RAMP_MS) return;
    if (!this.connected || this.silent) { this.goal = undefined; return; }
    const from = this.recent ? this.last.kmh : this.speedKmh;
    const kmh = round1(from + clamp(this.goal - from, -RAMP, RAMP));
    this.command(kmh, this.slope);
    if (Math.abs(kmh - this.goal) < 0.05) this.goal = undefined;
  }
  /** Vitesse à renvoyer avec une pente : la dernière consigne si la bande la tient, sinon la vitesse mesurée. */
  private get held() { return this.recent || Math.abs(this.last.kmh - this.speedKmh) <= 0.3 ? this.last.kmh || this.speedKmh : this.speedKmh; }
  /** Pente demandée sur la console : la main passe avant la route. */
  private setIncline(pct: number) {
    if (!this.connected || this.stopping || this.silent) return;
    if (this.follows) { this.follows = false; this.onNote?.('Pente réglée à la main. Pour suivre à nouveau la route : menu « … », Pente du tapis.'); }
    this.raised = undefined;
    this.command(this.held, clamp(Math.round(pct * 2) / 2, 0, SLOPE_MAX));
  }

  // ---------- Pente de la route ----------
  /** la pente du tapis suit la route */
  follows = true;
  /** pente demandée par la route, à remettre à plat en fin de sortie */
  private raised?: number;
  private steady = { kmh: 0, at: 0 };
  /** À appeler chaque seconde avec la pente voulue (%). Un tapis ne descend pas : au mieux, il revient à plat. */
  follow(pct: number) {
    const now = Date.now();
    if (!this.follows || !this.drives || !this.connected || !this.moving || this.stopping || this.starting || this.silent) return;
    // une bande qui change de vitesse (accélération en cours, clé retirée) ne reçoit rien d'autre
    if (this.goal !== undefined || now - this.steady.at < SLOPE_MS || now - this.last.at < SLOPE_MS) return;
    const from = this.recent ? this.last.incline : Math.round(this.incline * 2) / 2, want = clamp(pct, 0, SLOPE_MAX);
    if (Math.abs(want - from) < 0.4) return; // pas d'aller-retour pour un rien
    this.raised = clamp(from + Math.sign(want - from) * SLOPE_STEP, 0, SLOPE_MAX);
    this.command(this.held, this.raised);
  }
  /** Fin de sortie : ce que la route a relevé revient à plat. */
  flatten() { if (this.raised) this.follow(0); }
  private command(kmh: number, incline: number) {
    this.last = { kmh, incline, at: Date.now() };
    this.send(speedFrame(kmh, incline));
  }
}

/** Tapis que l'appli ne sait pas lire : on recopie la vitesse affichée par sa console. */
export class ManualBelt {
  readonly name = 'Tapis (vitesse à la main)';
  readonly spinDownSupported = false;
  readonly drives = false;
  connected = false;
  aim = 0;
  private stop?: () => void;
  constructor(private onData: DataListener) {}
  async connect() {
    this.connected = true;
    this.stop = every(1000, () => this.emit());
    this.emit();
  }
  private emit() { this.onData({ speedKmh: this.aim }); }
  /** Depuis l'arrêt, le premier appui propose tout de suite une allure de trot. */
  nudge(k: number) {
    const v = round1(this.aim + k * 0.1);
    this.aim = k > 0 && this.aim < BELT_MIN ? 6 : v < BELT_MIN ? 0 : Math.min(25, v);
    this.emit();
  }
  /** Fin de sortie : la suivante repart de l'arrêt. */
  rest() { this.aim = 0; }
  disconnect() { this.stop?.(); this.connected = false; }
}

/** Énergie dépensée en une seconde (kcal), marche ou course, d'après les formules de l'ACSM. */
export function runKcal(kmh: number, inclinePct: number, kg: number) {
  if (kmh < 0.3) return 0;
  const v = (kmh * 1000) / 60, g = inclinePct / 100;
  const vo2 = 3.5 + (kmh < 7 ? 0.1 * v + 1.8 * v * g : 0.2 * v + 0.9 * v * g);
  return ((vo2 * kg) / 1000) * 5 / 60;
}
/** Allure en min/km, « 5:30 ». */
export function pace(kmh: number) {
  if (kmh < 2) return '--';
  const s = Math.round(3600 / kmh);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Pilotage d'un home trainer via Bluetooth FTMS (Fitness Machine Service).
// Spécification : Bluetooth SIG, Fitness Machine Service 1.0.

import { every } from './background';
import { diag } from './devices';

const FTMS_SERVICE = 0x1826;
const INDOOR_BIKE_DATA = 0x2ad2;
const CONTROL_POINT = 0x2ad9;
const FEATURE = 0x2acc;
const MACHINE_STATUS = 0x2ada;
const HR_SERVICE = 0x180d;
const HR_MEASUREMENT = 0x2a37;

export interface BikeData {
  speedKmh?: number;
  cadenceRpm?: number;
  powerW?: number;
  distanceM?: number;
  heartRate?: number;
}

export type DataListener = (d: BikeData) => void;

export type CalibrationEvent =
  | { kind: 'speedUp'; lowKmh?: number; highKmh?: number } // accélère jusqu'à la plage cible
  | { kind: 'stopPedaling' } // arrête de pédaler, la roue ralentit seule
  | { kind: 'success' }
  | { kind: 'error'; message: string };

/** Décode la caractéristique Indoor Bike Data (0x2AD2). */
export function parseIndoorBikeData(v: DataView): BikeData {
  const flags = v.getUint16(0, true);
  let o = 2;
  const d: BikeData = {};
  // bit 0 = "More Data" : la vitesse instantanée est présente quand il vaut 0
  if (!(flags & 0x0001)) { d.speedKmh = v.getUint16(o, true) / 100; o += 2; }
  if (flags & 0x0002) o += 2; // vitesse moyenne
  if (flags & 0x0004) { d.cadenceRpm = v.getUint16(o, true) / 2; o += 2; }
  if (flags & 0x0008) o += 2; // cadence moyenne
  if (flags & 0x0010) { d.distanceM = v.getUint16(o, true) + (v.getUint8(o + 2) << 16); o += 3; }
  if (flags & 0x0020) o += 2; // niveau de résistance
  if (flags & 0x0040) { d.powerW = v.getInt16(o, true); o += 2; }
  if (flags & 0x0080) o += 2; // puissance moyenne
  if (flags & 0x0100) o += 5; // énergie
  if (flags & 0x0200) { d.heartRate = v.getUint8(o); o += 1; }
  return d;
}

/** Décode Heart Rate Measurement (0x2A37). */
export function parseHeartRate(v: DataView): number {
  const flags = v.getUint8(0);
  return flags & 0x01 ? v.getUint16(1, true) : v.getUint8(1);
}

export const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Une opération Bluetooth peut ne jamais répondre après une coupure : on n'attend pas indéfiniment. */
export const within = <T>(p: Promise<T>, ms: number) => new Promise<T>((res, rej) => {
  const t = setTimeout(() => rej(new Error('pas de réponse')), ms);
  p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
});

/** Appareil Bluetooth qui se rebranche tout seul quand la liaison tombe (portée, téléphone endormi…). */
export abstract class SteadyDevice {
  protected device?: BluetoothDevice;
  private wanted = false;
  private ready = false;
  private retrying = false;
  /** appelé à chaque coupure ou reconnexion */
  onLink?: (on: boolean) => void;
  name = '';
  protected abstract filter: BluetoothServiceUUID;
  protected abstract label: string;
  /** branche les mesures ; rappelé à chaque reconnexion (les écouteurs sont des champs, donc jamais en double) */
  protected abstract open(server: BluetoothRemoteGATTServer): Promise<void>;
  /** petite lecture pour vérifier que l'appareil répond vraiment */
  protected abstract probe(): Promise<unknown>;

  protected get request(): RequestDeviceOptions { return { filters: [{ services: [this.filter] }] }; }
  /** essais de connexion avant de renoncer */
  protected tries = 1;

  get connected() { return this.ready && !!this.device?.gatt?.connected; }
  get reconnecting() { return this.retrying; }

  async connect() {
    this.device = await navigator.bluetooth.requestDevice(this.request);
    this.name = this.device.name ?? this.label;
    const gatt = this.device.gatt!;
    for (let n = 1; ; n++) {
      try {
        await this.open(await (this.tries > 1 ? within(gatt.connect(), 12000) : gatt.connect()));
        break;
      } catch (e) {
        if (n >= this.tries || (e as Error).name === 'NoBeltError') { if (this.tries > 1) gatt.disconnect(); throw e; }
        gatt.disconnect();
        await pause(1000);
      }
    }
    this.device.addEventListener('gattserverdisconnected', this.lost);
    this.ready = this.wanted = true;
  }

  private lost = () => {
    const was = this.ready;
    this.ready = false;
    if (!this.wanted) { this.onLink?.(false); return; }
    if (was) this.onLink?.(false);
    void this.retry();
  };

  private async retry() {
    if (this.retrying) return;
    this.retrying = true;
    for (let n = 0; this.wanted && !this.connected && n < 80; n++) {
      try {
        const gatt = this.device!.gatt!;
        await within(this.open(await within(gatt.connect(), 12000)), 12000);
        if (!this.wanted) { gatt.disconnect(); break; }
        this.ready = true;
      } catch {
        this.device?.gatt?.disconnect(); // annule une tentative restée en suspens
        await pause(Math.min(8000, 700 * 1.5 ** n));
      }
    }
    this.retrying = false;
    if (this.wanted) this.onLink?.(this.connected);
  }

  /** Au réveil du téléphone : la liaison peut sembler ouverte et être morte. */
  async check() {
    if (!this.wanted || this.retrying) return;
    if (this.connected) {
      try { await within(this.probe(), 3000); this.onLink?.(true); return; } catch { /* morte : on rebranche */ }
      this.device?.gatt?.disconnect();
    }
    this.lost();
  }

  disconnect() { this.wanted = false; this.device?.gatt?.disconnect(); }
  /** Remplacé par un autre appareil (ou par une nouvelle connexion au même). */
  replacedBy(next: SteadyDevice) {
    if (next === this) return;
    this.wanted = false;
    this.device?.removeEventListener('gattserverdisconnected', this.lost);
    if (next.device !== this.device) this.device?.gatt?.disconnect();
  }
}

export class Trainer extends SteadyDevice {
  protected filter = FTMS_SERVICE;
  protected label = 'Home trainer';
  private feature?: BluetoothRemoteGATTCharacteristic;
  private cp?: BluetoothRemoteGATTCharacteristic;
  private queue: Promise<unknown> = Promise.resolve();
  private calib?: (e: CalibrationEvent) => void;
  /** null = inconnu (caractéristique illisible) */
  spinDownSupported: boolean | null = null;

  constructor(private onData: DataListener) { super(); }

  private gotData = (e: Event) => this.onData(parseIndoorBikeData((e.target as BluetoothRemoteGATTCharacteristic).value!));
  private gotStatus = (e: Event) => this.onStatus((e.target as BluetoothRemoteGATTCharacteristic).value!);
  private gotResponse = (e: Event) => this.onResponse((e.target as BluetoothRemoteGATTCharacteristic).value!);

  protected async open(server: BluetoothRemoteGATTServer) {
    this.queue = Promise.resolve(); // une commande restée sans réponse ne doit pas bloquer les suivantes
    const svc = await server.getPrimaryService(FTMS_SERVICE);
    const data = await svc.getCharacteristic(INDOOR_BIKE_DATA);
    data.addEventListener('characteristicvaluechanged', this.gotData);
    await data.startNotifications();

    try {
      this.feature = await svc.getCharacteristic(FEATURE);
      const f = await this.feature.readValue();
      // 2e mot de 32 bits = fonctions de consigne ; bit 11 = étalonnage (spin down)
      this.spinDownSupported = f.byteLength >= 8 ? !!(f.getUint32(4, true) & (1 << 11)) : null;
    } catch { this.feature = undefined; this.spinDownSupported = null; }

    try {
      const st = await svc.getCharacteristic(MACHINE_STATUS);
      st.addEventListener('characteristicvaluechanged', this.gotStatus);
      await st.startNotifications();
    } catch { /* statut facultatif */ }

    this.cp = await svc.getCharacteristic(CONTROL_POINT);
    this.cp.addEventListener('characteristicvaluechanged', this.gotResponse);
    await this.cp.startNotifications();
    await this.write([0x00]); // Request Control
    await this.write([0x07]); // Start / Resume
  }
  protected probe() { return this.feature ? this.feature.readValue() : this.write([0x00]); }

  /** Étalonnage FTMS (« spin down ») : la machine indique les étapes via Fitness Machine Status. */
  async calibrate(onEvent: (e: CalibrationEvent) => void) {
    this.calib = onEvent;
    await this.write([0x13, 0x01]);
  }

  cancelCalibration() {
    this.calib = undefined;
    return this.write([0x13, 0x02]).then(() => this.write([0x07]));
  }

  private onResponse(v: DataView) {
    if (v.getUint8(0) !== 0x80) return;
    const op = v.getUint8(1), result = v.getUint8(2);
    if (result !== 0x01 && op !== 0x13) diag(`✗ home trainer : commande ${op} refusée (code ${result})`);
    if (op !== 0x13 || !this.calib) return;
    if (result !== 0x01) {
      const msg = result === 0x02 ? 'non pris en charge par ce home trainer' : result === 0x05 ? 'refusé (commande non autorisée)' : `refusé (code ${result})`;
      this.calib({ kind: 'error', message: `Étalonnage ${msg}` });
      this.calib = undefined;
      return;
    }
    // Réponse positive : plage de vitesse à atteindre (0,01 km/h)
    const low = v.byteLength >= 7 ? v.getUint16(3, true) / 100 : undefined;
    const high = v.byteLength >= 7 ? v.getUint16(5, true) / 100 : undefined;
    this.calib({ kind: 'speedUp', lowKmh: low, highKmh: high });
  }

  private onStatus(v: DataView) {
    if (v.getUint8(0) !== 0x14 || !this.calib) return; // 0x14 = Spin Down Status
    const st = v.getUint8(1);
    if (st === 0x01) this.calib({ kind: 'speedUp' });
    else if (st === 0x04) this.calib({ kind: 'stopPedaling' });
    else if (st === 0x02) { this.calib({ kind: 'success' }); this.calib = undefined; this.write([0x07]); }
    else if (st === 0x03) { this.calib({ kind: 'error', message: 'Étalonnage échoué, recommence en accélérant un peu plus.' }); this.calib = undefined; }
  }

  /** Mode ERG : puissance cible en watts. */
  setTargetPower(watts: number) {
    const w = Math.max(0, Math.min(2000, Math.round(watts)));
    return this.write([0x05, w & 0xff, (w >> 8) & 0xff]);
  }

  /** Mode simulation : pente en %, avec vent, résistance au roulement et traînée. */
  setSimulation(gradePct: number, windMs = 0, crr = 0.004, cw = 0.51) {
    const b = new DataView(new ArrayBuffer(7));
    b.setUint8(0, 0x11);
    b.setInt16(1, Math.round(windMs * 1000), true);
    b.setInt16(3, Math.round(Math.max(-20, Math.min(20, gradePct)) * 100), true);
    b.setUint8(5, Math.round(crr * 10000));
    b.setUint8(6, Math.round(cw * 100));
    return this.write(new Uint8Array(b.buffer));
  }

  // Les écritures GATT doivent être séquentielles, sinon Chrome renvoie "GATT operation already in progress".
  private write(bytes: ArrayLike<number>) {
    const buf = new Uint8Array(bytes);
    this.queue = this.queue
      .catch(() => {})
      .then(() => this.cp?.writeValueWithResponse(buf));
    return this.queue;
  }
}

export class HeartRateStrap extends SteadyDevice {
  protected filter = HR_SERVICE;
  protected label = 'Cardio';
  private meter?: BluetoothRemoteGATTCharacteristic;
  constructor(private onHr: (bpm: number) => void) { super(); }
  private got = (e: Event) => this.onHr(parseHeartRate((e.target as BluetoothRemoteGATTCharacteristic).value!));
  protected async open(server: BluetoothRemoteGATTServer) {
    const c = (this.meter = await (await server.getPrimaryService(HR_SERVICE)).getCharacteristic(HR_MEASUREMENT));
    c.addEventListener('characteristicvaluechanged', this.got);
    await c.startNotifications();
  }
  protected probe() { return this.meter!.startNotifications(); }
}

const CPS_SERVICE = 0x1818;
const CPS_MEASUREMENT = 0x2a63;

/** Décode Cycling Power Measurement (0x2A63) : puissance et, si présentes, révolutions du pédalier. */
export function parseCyclingPower(v: DataView) {
  const flags = v.getUint16(0, true);
  const power = v.getInt16(2, true);
  let o = 4;
  if (flags & 0x0001) o += 1; // équilibre gauche/droite
  if (flags & 0x0004) o += 2; // couple cumulé
  if (flags & 0x0010) o += 6; // révolutions de roue
  let crank: { revs: number; time: number } | undefined;
  if (flags & 0x0020 && v.byteLength >= o + 4) crank = { revs: v.getUint16(o, true), time: v.getUint16(o + 2, true) };
  return { power, crank };
}

/**
 * Capteur de puissance Bluetooth (service Cycling Power).
 * Sert aussi pour le D900 qui expose souvent ce service en plus du FTMS, ou pour des pédales/manivelle :
 * quand il est connecté, sa puissance et sa cadence remplacent celles du home trainer.
 */
export class PowerMeter extends SteadyDevice {
  protected filter = CPS_SERVICE;
  protected label = 'Capteur de puissance';
  private meter?: BluetoothRemoteGATTCharacteristic;
  private last?: { revs: number; time: number };
  private cadence = 0;
  private lastCrankAt = 0;
  constructor(private onData: (d: { powerW: number; cadenceRpm?: number }) => void) { super(); }
  private got = (e: Event) => {
    const m = parseCyclingPower((e.target as BluetoothRemoteGATTCharacteristic).value!);
    const now = performance.now();
    if (m.crank) {
      if (this.last) {
        const dr = (m.crank.revs - this.last.revs + 65536) % 65536;
        const dt = ((m.crank.time - this.last.time + 65536) % 65536) / 1024;
        if (dr > 0 && dt > 0) { this.cadence = Math.min(200, (dr / dt) * 60); this.lastCrankAt = now; }
      }
      this.last = m.crank;
      if (now - this.lastCrankAt > 3000) this.cadence = 0; // plus de tour de pédalier depuis 3 s
    }
    this.onData({ powerW: Math.max(0, m.power), cadenceRpm: m.crank ? Math.round(this.cadence) : undefined });
  };
  protected async open(server: BluetoothRemoteGATTServer) {
    this.last = undefined;
    const c = (this.meter = await (await server.getPrimaryService(CPS_SERVICE)).getCharacteristic(CPS_MEASUREMENT));
    c.addEventListener('characteristicvaluechanged', this.got);
    await c.startNotifications();
  }
  protected probe() { return this.meter!.startNotifications(); }
}

/** Allure tranquille du pilote, en % de la FTP : chaque simulation et chaque sortie repartent de là. */
const CALM_PCT = 65;
/**
 * Mode simulation : remplace le home trainer pour tester l'appli sans pédaler.
 * - « auto » : le pilote roule à un pourcentage de la FTP (un peu plus fort en montée, roue libre en descente) ;
 * - « manuel » : puissance et cadence réglées au curseur.
 * Comme un vrai home trainer en ERG, une puissance cible imposée (ERG, séance) est respectée.
 * Le pilote ne pédale que pendant la sortie : en pause ou une fois terminé, il pose le pied.
 * L'effort choisi n'est pas gardé d'une sortie à l'autre : un sprint à 1500 W ne doit pas revenir au départ suivant.
 */
export class SimulatedTrainer {
  name = 'Simulation';
  connected = false;
  simMode: 'auto' | 'manual' = 'auto';
  autoPct = CALM_PCT;
  manualPower = 0;
  manualCadence = 0;
  private ergTarget?: number;
  private grade = 0;
  private hr = 85;
  private stop?: () => void;
  private dist = 0;
  constructor(private onData: DataListener, private ftp: () => number = () => 200, private riding: () => boolean = () => true) { this.calm(); }
  /** Retour à l'allure tranquille. */
  calm() {
    this.simMode = 'auto';
    this.autoPct = CALM_PCT;
    this.manualPower = Math.round((CALM_PCT / 100) * this.ftp());
    this.manualCadence = 85;
  }
  /** Puissance que le pilote produit maintenant. */
  wanted() {
    if (!this.riding()) return 0;
    if (this.ergTarget !== undefined) return this.ergTarget;
    if (this.simMode === 'manual') return this.manualPower;
    const g = this.grade;
    return (this.autoPct / 100) * this.ftp() * (g > 3 ? 1.08 : g < -3 ? 0.35 : g < -1 ? 0.75 : 1);
  }
  async connect() {
    this.connected = true;
    this.stop = every(1000, () => {
      const want = this.wanted();
      const power = Math.max(0, want + (want > 0 ? (Math.random() - 0.5) * Math.min(16, want * 0.08) : 0));
      const cadence = !this.riding() ? 0 : this.simMode === 'manual' ? this.manualCadence
        : power < 20 ? 0 : (this.grade > 6 ? 74 : this.grade > 3 ? 81 : 89) + Math.round(Math.random() * 4);
      const speed = power < 5 ? 0 : 10 + Math.cbrt(power) * 3.2;
      this.dist += speed / 3.6;
      const hrTarget = Math.min(188, 92 + 88 * (power / Math.max(100, this.ftp())));
      this.hr += (hrTarget - this.hr) * 0.06;
      this.onData({ powerW: Math.round(power), cadenceRpm: Math.round(cadence), speedKmh: speed, distanceM: Math.round(this.dist), heartRate: Math.round(this.hr) });
    });
  }
  disconnect() { this.stop?.(); this.connected = false; }
  async setTargetPower(w: number) { this.ergTarget = w; }
  spinDownSupported = true;
  async calibrate(onEvent: (e: CalibrationEvent) => void) {
    setTimeout(() => onEvent({ kind: 'speedUp', lowKmh: 32, highKmh: 36 }), 500);
    setTimeout(() => onEvent({ kind: 'stopPedaling' }), 5000);
    setTimeout(() => onEvent({ kind: 'success' }), 9000);
  }
  async cancelCalibration() {}
  async setSimulation(grade: number) { this.ergTarget = undefined; this.grade = grade; }
}

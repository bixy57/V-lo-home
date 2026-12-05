// Pilotage d'un home trainer via Bluetooth FTMS (Fitness Machine Service).
// Spécification : Bluetooth SIG, Fitness Machine Service 1.0.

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

export class Trainer {
  private cp?: BluetoothRemoteGATTCharacteristic;
  private device?: BluetoothDevice;
  private queue: Promise<unknown> = Promise.resolve();
  private calib?: (e: CalibrationEvent) => void;
  name = '';
  /** null = inconnu (caractéristique illisible) */
  spinDownSupported: boolean | null = null;

  constructor(private onData: DataListener, private onDisconnect: () => void) {}

  get connected() { return !!this.device?.gatt?.connected; }

  async connect() {
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS_SERVICE] }],
    });
    this.name = this.device.name ?? 'Home trainer';
    this.device.addEventListener('gattserverdisconnected', () => this.onDisconnect());
    const server = await this.device.gatt!.connect();
    const svc = await server.getPrimaryService(FTMS_SERVICE);

    const data = await svc.getCharacteristic(INDOOR_BIKE_DATA);
    data.addEventListener('characteristicvaluechanged', (e) => {
      const c = e.target as BluetoothRemoteGATTCharacteristic;
      this.onData(parseIndoorBikeData(c.value!));
    });
    await data.startNotifications();

    try {
      const f = await (await svc.getCharacteristic(FEATURE)).readValue();
      // 2e mot de 32 bits = fonctions de consigne ; bit 11 = étalonnage (spin down)
      this.spinDownSupported = f.byteLength >= 8 ? !!(f.getUint32(4, true) & (1 << 11)) : null;
    } catch { this.spinDownSupported = null; }

    try {
      const st = await svc.getCharacteristic(MACHINE_STATUS);
      st.addEventListener('characteristicvaluechanged', (e) => this.onStatus((e.target as BluetoothRemoteGATTCharacteristic).value!));
      await st.startNotifications();
    } catch { /* statut facultatif */ }

    this.cp = await svc.getCharacteristic(CONTROL_POINT);
    this.cp.addEventListener('characteristicvaluechanged', (e) => this.onResponse((e.target as BluetoothRemoteGATTCharacteristic).value!));
    await this.cp.startNotifications();
    await this.write([0x00]); // Request Control
    await this.write([0x07]); // Start / Resume
  }

  disconnect() { this.device?.gatt?.disconnect(); }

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

export class HeartRateStrap {
  private device?: BluetoothDevice;
  name = '';
  constructor(private onHr: (bpm: number) => void) {}
  get connected() { return !!this.device?.gatt?.connected; }
  async connect() {
    this.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [HR_SERVICE] }] });
    this.name = this.device.name ?? 'Cardio';
    const server = await this.device.gatt!.connect();
    const c = await (await server.getPrimaryService(HR_SERVICE)).getCharacteristic(HR_MEASUREMENT);
    c.addEventListener('characteristicvaluechanged', (e) =>
      this.onHr(parseHeartRate((e.target as BluetoothRemoteGATTCharacteristic).value!)));
    await c.startNotifications();
  }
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
export class PowerMeter {
  private device?: BluetoothDevice;
  name = '';
  private last?: { revs: number; time: number };
  private cadence = 0;
  private lastCrankAt = 0;
  constructor(private onData: (d: { powerW: number; cadenceRpm?: number }) => void) {}
  get connected() { return !!this.device?.gatt?.connected; }
  async connect() {
    this.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [CPS_SERVICE] }] });
    this.name = this.device.name ?? 'Capteur de puissance';
    const server = await this.device.gatt!.connect();
    const c = await (await server.getPrimaryService(CPS_SERVICE)).getCharacteristic(CPS_MEASUREMENT);
    c.addEventListener('characteristicvaluechanged', (e) => {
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
    });
    await c.startNotifications();
  }
  disconnect() { this.device?.gatt?.disconnect(); }
}

/** Faux home trainer pour tester l'interface sans matériel. */
/**
 * Mode simulation : remplace le home trainer pour tester l'appli sans pédaler.
 * - « auto » : le pilote roule à un pourcentage de la FTP (un peu plus fort en montée, roue libre en descente) ;
 * - « manuel » : puissance et cadence réglées au curseur.
 * Comme un vrai home trainer en ERG, une puissance cible imposée (ERG, séance) est respectée.
 */
export class SimulatedTrainer {
  name = 'Simulation';
  connected = false;
  simMode: 'auto' | 'manual' = (localStorage.getItem('simMode') as 'auto' | 'manual') || 'auto';
  autoPct = Number(localStorage.getItem('simPct') ?? 75);
  manualPower = Number(localStorage.getItem('simPower') ?? 180);
  manualCadence = Number(localStorage.getItem('simCadence') ?? 88);
  private ergTarget?: number;
  private grade = 0;
  private hr = 85;
  private timer?: number;
  private dist = 0;
  constructor(private onData: DataListener, private ftp: () => number = () => 200) {}
  save() {
    localStorage.setItem('simMode', this.simMode);
    localStorage.setItem('simPct', String(this.autoPct));
    localStorage.setItem('simPower', String(this.manualPower));
    localStorage.setItem('simCadence', String(this.manualCadence));
  }
  /** Puissance que le pilote produirait maintenant. */
  wanted() {
    if (this.ergTarget !== undefined) return this.ergTarget;
    if (this.simMode === 'manual') return this.manualPower;
    const g = this.grade;
    return (this.autoPct / 100) * this.ftp() * (g > 3 ? 1.08 : g < -3 ? 0.35 : g < -1 ? 0.75 : 1);
  }
  async connect() {
    this.connected = true;
    this.timer = window.setInterval(() => {
      const want = this.wanted();
      const power = Math.max(0, want + (want > 0 ? (Math.random() - 0.5) * Math.min(16, want * 0.08) : 0));
      const cadence = this.simMode === 'manual' ? this.manualCadence
        : power < 20 ? 0 : (this.grade > 6 ? 74 : this.grade > 3 ? 81 : 89) + Math.round(Math.random() * 4);
      const speed = power < 5 ? 0 : 10 + Math.cbrt(power) * 3.2;
      this.dist += speed / 3.6;
      const hrTarget = Math.min(188, 92 + 88 * (power / Math.max(100, this.ftp())));
      this.hr += (hrTarget - this.hr) * 0.06;
      this.onData({ powerW: Math.round(power), cadenceRpm: Math.round(cadence), speedKmh: speed, distanceM: Math.round(this.dist), heartRate: Math.round(this.hr) });
    }, 1000);
  }
  disconnect() { clearInterval(this.timer); this.connected = false; }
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

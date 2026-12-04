// Pilotage d'un home trainer via Bluetooth FTMS (Fitness Machine Service).
// Spécification : Bluetooth SIG, Fitness Machine Service 1.0.

const FTMS_SERVICE = 0x1826;
const INDOOR_BIKE_DATA = 0x2ad2;
const CONTROL_POINT = 0x2ad9;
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
  name = '';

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

    this.cp = await svc.getCharacteristic(CONTROL_POINT);
    // Les réponses arrivent en indication ; on les active sans les exploiter.
    await this.cp.startNotifications();
    await this.write([0x00]); // Request Control
    await this.write([0x07]); // Start / Resume
  }

  disconnect() { this.device?.gatt?.disconnect(); }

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

/** Faux home trainer pour tester l'interface sans matériel. */
export class SimulatedTrainer {
  name = 'Simulateur';
  connected = false;
  private target = 150;
  private timer?: number;
  private dist = 0;
  constructor(private onData: DataListener) {}
  async connect() {
    this.connected = true;
    this.timer = window.setInterval(() => {
      const power = this.target + (Math.random() - 0.5) * 20;
      const speed = 10 + Math.cbrt(power) * 3.2;
      this.dist += speed / 3.6;
      this.onData({ powerW: Math.round(power), cadenceRpm: 85 + Math.round(Math.random() * 6), speedKmh: speed, distanceM: Math.round(this.dist) });
    }, 1000);
  }
  disconnect() { clearInterval(this.timer); this.connected = false; }
  async setTargetPower(w: number) { this.target = w; }
  async setSimulation(grade: number) { this.target = 150 + grade * 25; }
}

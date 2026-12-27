// Faux Bluetooth : un home trainer FTMS, un tapis FTMS et une ceinture cardio, pilotés depuis les tests par `window.__bt`.
export type Engin = 'velo' | 'tapis' | 'cardio';

/** Exécuté dans la page, avant l'appli. */
export function fauxBluetooth() {
  type Ecoute = (e: unknown) => void;
  const vue = (o: number[]) => new DataView(new Uint8Array(o).buffer);
  const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
  const bt = {
    prochain: 'velo', watts: 0, cadence: 0, kmh: 0, bpm: 0, muet: false, refus: false,
    /** commandes reçues par le home trainer */
    ordres: [] as number[][],
    dernier: undefined as undefined | { coupe(): void; injoignable: boolean },
  };
  (window as unknown as { __bt: typeof bt }).__bt = bt;

  class Carac {
    value?: DataView;
    properties = { writeWithoutResponse: false };
    private e = new Set<Ecoute>();
    constructor(private lire?: () => DataView, private ecrire?: (o: number[], c: Carac) => void) {}
    addEventListener(_: string, f: Ecoute) { this.e.add(f); }
    removeEventListener(_: string, f: Ecoute) { this.e.delete(f); }
    emet(v: DataView) { this.value = v; for (const f of this.e) f({ target: this }); }
    async startNotifications() { return this; }
    async readValue() { return this.lire!(); }
    async writeValueWithResponse(b: Uint8Array) { this.ecrire?.([...b], this); }
  }
  function appareil(sorte: string) {
    const services: Record<number, Record<number, Carac>> = {};
    if (sorte === 'velo') {
      services[0x1826] = {
        0x2ad2: new Carac(), 0x2acc: new Carac(() => vue([0, 0, 0, 0, 0x0c, 0x20, 0, 0])), 0x2ada: new Carac(),
        0x2ad9: new Carac(undefined, (o, c) => { bt.ordres.push(o); setTimeout(() => c.emet(vue([0x80, o[0], 1])), 5); }),
      };
    } else if (sorte === 'tapis') services[0x1826] = { 0x2acd: new Carac() };
    else services[0x180d] = { 0x2a37: new Carac() };
    const fin = new Set<Ecoute>();
    const gatt = {
      connected: false,
      async connect() { if (d.injoignable) throw new DOMException('hors de portée', 'NetworkError'); gatt.connected = true; return gatt; },
      disconnect() { if (gatt.connected) d.coupe(); },
      async getPrimaryService(id: number) {
        const s = services[id];
        if (!s) throw new DOMException('service absent', 'NotFoundError');
        return { getCharacteristic: async (c: number) => { if (!s[c]) throw new DOMException('absent', 'NotFoundError'); return s[c]; } };
      },
    };
    const d = {
      name: { velo: 'Faux D900', tapis: 'Faux tapis', cardio: 'Fausse ceinture' }[sorte], gatt, injoignable: false,
      coupe() { gatt.connected = false; for (const f of [...fin]) f({}); },
      addEventListener(_: string, f: Ecoute) { fin.add(f); }, removeEventListener(_: string, f: Ecoute) { fin.delete(f); },
    };
    setInterval(() => {
      if (!gatt.connected || bt.muet) return;
      if (sorte === 'velo') services[0x1826][0x2ad2].emet(vue([0x44, 0, ...u16(Math.round(bt.kmh * 100)), ...u16(bt.cadence * 2), ...u16(bt.watts)]));
      else if (sorte === 'tapis') services[0x1826][0x2acd].emet(vue([0, 0, ...u16(Math.round(bt.kmh * 100))]));
      else services[0x180d][0x2a37].emet(vue([0, bt.bpm]));
    }, 250);
    return d;
  }
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      getAvailability: async () => true,
      async requestDevice() {
        if (bt.refus) throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
        const d = appareil(bt.prochain);
        bt.dernier = d;
        return d;
      },
    },
  });
}

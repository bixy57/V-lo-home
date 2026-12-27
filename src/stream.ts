// Arrivée des vraies rues pendant la sortie : morceau par morceau, en commençant là où l'on roule.
// Les gros calculs (maisons, relevé laser, couleurs des façades) se font dans atelier.ts, à part de l'image.
import { positionAt, type Route } from './route';
import { abroad, beside, neighbours, zoneOf } from './voisins';
import { CACHE, CHUNK, Dem, KZ, ask, covered, fromOverpass, hash, kxAt, part, query, shipped, type RealData } from './real';
import { atelier } from './atelier';

/** Charge les vraies rues du parcours, morceau par morceau, en commençant là où l'on roule. */
const small = () => Math.min(screen.width, screen.height) < 600;

export class RealStream {
  private stop = new AbortController();
  /** null : en cours ; vrai : tout est là ; faux : rien n'a pu être chargé */
  state: 'loading' | 'done' | 'failed' = 'loading';
  dem?: Dem;
  readonly chunks: RealData[] = [];
  onChunk?: (c: RealData) => void;
  /** relief et premier morceau (ou leur échec) : le monde peut être construit */
  readonly ready: Promise<void>;
  /** position actuelle sur le parcours (m) */
  d = 0;

  constructor(private route: Route) {
    const dem = Dem.load(route).then((m) => { this.dem = m; }, () => {});
    let first: () => void = () => {};
    const one = new Promise<void>((r) => (first = r));
    void this.run(first).catch(() => { this.state = 'failed'; }).finally(first);
    this.ready = Promise.all([dem, one]).then(() => {});
  }
  cancel() { this.stop.abort(); this.onChunk = undefined; }

  private push(c: RealData) { this.chunks.push(c); this.onChunk?.(c); }

  private path(from: number, to: number) {
    const o = this.route.points[0], k = kxAt(o.lat), path: [number, number][] = [];
    for (let d = from; ; d = Math.min(to, d + 15)) { const s = positionAt(this.route, d); path.push([(s.lon - o.lon) * k, (s.lat - o.lat) * KZ]); if (d >= to) return path; }
  }

  private painting: Promise<void> = Promise.resolve();
  /** Couleur des façades d'après les photos de rue : un plus, qui arrive une fois le décor en place. */
  private walls(c: RealData, from: number, to: number, key: string) {
    this.painting = this.painting.then(async () => {
      if (this.stop.signal.aborted) return;
      const tint = await atelier('walls', [key, this.path(from, to), small() ? 8 : 30], this.stop.signal);
      if (tint?.length && !this.stop.signal.aborted) this.push({ lat: c.lat, lon: c.lon, from, to, b: [], w: [], a: [], l: [], n: [], p: [], t: [], tint });
    }).catch(() => {});
    return this.painting;
  }

  private queue: Promise<void> = Promise.resolve();
  /** Commerces, passages piétons, arbres isolés : un plus, demandé après coup et sans insister. */
  private extras(from: number, to: number, store?: Cache) {
    this.queue = this.queue.then(async () => {
      if (this.stop.signal.aborted) return;
      const q = query(this.route, from, to, true), key = `./vraies-rues/${await hash(q)}`, p = this.route.points[0];
      let c = await store?.match(key).then((r) => r?.json() as Promise<RealData> | undefined);
      if (!c) {
        c = { ...fromOverpass(await ask(q, this.stop.signal), p.lat, p.lon), from, to };
        await store?.put(key, new Response(JSON.stringify(c))).catch(() => {});
        await new Promise((r) => setTimeout(r, 1200));
      }
      if (!this.stop.signal.aborted) this.push(c);
    }).catch(() => {});
    return this.queue;
  }

  private async run(first: () => void) {
    const all = await shipped(this.route).catch(() => undefined);
    if (this.stop.signal.aborted) return;
    // parcours livré : en France, maisons et forêts viennent de l'IGN, plus fidèle ; le fichier livré garde le reste, et tout si l'IGN ne répond pas
    const rich = !!all && !all.m?.length && covered(all.lat, all.lon);
    if (all && !rich) { this.push(all); this.state = 'done'; return; }
    const zone = await zoneOf(this.route).catch(() => undefined);
    // morceaux de 3 km, coupés aussi à la frontière : chaque côté a ses propres sources
    const cuts = [0];
    for (let d = CHUNK; d < this.route.lengthM; d += CHUNK) cuts.push(d);
    if (zone) for (let d = 25, was = abroad(zone, this.route, 0); d < this.route.lengthM; d += 25) { const now = abroad(zone, this.route, d); if (now !== was) { was = now; cuts.push(d); } }
    cuts.sort((x, y) => x - y);
    const starts = cuts.filter((d, i) => !i || d - cuts[i - 1] > 0), end = (i: number) => starts[i + 1] ?? this.route.lengthM;
    const todo = new Set(starts.keys()), fails = new Map<number, number>();
    const store = await caches.open(CACHE).catch(() => undefined);
    void caches.delete('vraies-rues-1').catch(() => {});
    while (todo.size && !this.stop.signal.aborted) {
      let here = 0; while (here + 1 < starts.length && starts[here + 1] <= this.d) here++;
      const i = [...todo].sort((a, b) => (a < here ? 1e6 : 0) + a - (b < here ? 1e6 : 0) - b)[0];
      // assez d'avance : on ne sollicite pas le serveur pour des kilomètres peut-être jamais roulés
      if (starts[i] - this.d > 3 * CHUNK) { await new Promise((r) => setTimeout(r, 3000)); continue; }
      const from = starts[i], to = end(i), q = query(this.route, from, to);
      const key = `./vraies-rues/${await hash(q)}`;
      try {
        if (zone) { // pays voisin : décor livré avec l'appli ; vu aussi depuis la France quand on longe la frontière
          const there = abroad(zone, this.route, (from + to) / 2), got = await neighbours(zone, this.route, from, to, this.stop.signal).catch((e) => { if (there) throw e; return []; });
          if (this.stop.signal.aborted) return;
          if (there && !got.length) throw new Error('décor voisin indisponible');
          for (const g of got) this.push(there ? g : { ...g, from: 0, to: -100 }); // to négatif : ne couvre pas ce bout de route
          if (there) {
            todo.delete(i);
            // maisons françaises en face, sans relevé laser ni commerces
            if (beside(zone, this.route, from, to)) void atelier('across', [{ points: this.route.points, lengthM: this.route.lengthM }, from, to], this.stop.signal).then((c) => { if (c && !this.stop.signal.aborted) this.push(c); }, () => {});
            first();
            continue;
          }
        }
        const land = await atelier('land', [{ points: this.route.points, lengthM: this.route.lengthM }, from, to, key, this.path(from, to), small()], this.stop.signal).catch(() => undefined);
        let c = land; const fresh = !c;
        const p = this.route.points[0];
        if (fresh && all) c = part(all, this.route, from, to, true);
        else if (fresh) {
          c = { ...fromOverpass(await ask(q, this.stop.signal), p.lat, p.lon), from, to };
          await store?.put(key, new Response(JSON.stringify(c))).catch(() => {});
          if (todo.size > 1) await new Promise((r) => setTimeout(r, 1200)); // serveur gratuit et partagé
        }
        if (!c) continue;
        if (this.stop.signal.aborted) return;
        todo.delete(i);
        this.push(c);
        if (!fresh && !c.seen && covered(p.lat, p.lon)) void this.walls(c, from, to, key);
        // après les maisons : les commerces s'y accrochent
        if (!fresh && all) this.push(part(all, this.route, from, to, false));
        else if (!fresh && covered(p.lat, p.lon)) void this.extras(from, to, store);
      } catch {
        const f = (fails.get(i) ?? 0) + 1;
        fails.set(i, f);
        if (f >= 3) todo.delete(i); // ce morceau garde le paysage inventé
        else { first(); await new Promise((r) => setTimeout(r, 8000 * f)); }
      }
      first();
    }
    this.state = this.chunks.length ? 'done' : 'failed';
  }
}

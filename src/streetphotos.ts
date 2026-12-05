// Photos de rue gratuites (Mapillary, licence CC BY-SA) le long de la trace.
// On charge les photos par petites tuiles juste devant le cycliste, on garde celles prises sur la route
// et dans le sens de la marche, on les précharge, puis on les enchaîne en fondu.
import { Route, positionAt, haversine } from './route';

export interface Photo {
  id: string;
  d: number; // position projetée sur la trace (m)
  url: string;
  seq: string;
  captured: number;
}

interface Sample { d: number; lat: number; lon: number; heading: number }

const TILE = 0.005; // degrés (~ 400–550 m)
const MAX_DIST = 18; // m entre la photo et la trace
const MAX_ANGLE = 45; // ° entre l'orientation de la photo et le sens de la route

export class MapillarySource {
  private samples: Sample[] = [];
  private tiles = new Map<string, Promise<void>>();
  private loadedUpTo = -1;
  photos: Photo[] = [];
  error = '';

  constructor(private token: string, private route: Route) {
    for (let d = 0; d <= route.lengthM; d += 10) {
      const p = positionAt(route, d);
      this.samples.push({ d, lat: p.lat, lon: p.lon, heading: p.heading });
    }
  }

  /** Charge les tuiles qui couvrent la trace de d − 100 m à d + 1,5 km. */
  ensure(d: number) {
    const from = Math.max(0, d - 100), to = Math.min(this.route.lengthM, d + 1500);
    const keys = new Set<string>();
    for (const s of this.samples) if (s.d >= from && s.d <= to) keys.add(`${Math.floor(s.lon / TILE)},${Math.floor(s.lat / TILE)}`);
    const pending: Promise<void>[] = [];
    for (const k of keys) {
      if (!this.tiles.has(k)) this.tiles.set(k, this.fetchTile(k));
      pending.push(this.tiles.get(k)!);
    }
    return Promise.all(pending).then(() => { this.loadedUpTo = Math.max(this.loadedUpTo, to); });
  }

  /** Les tuiles autour de d sont-elles chargées (pour décider qu'il n'y a vraiment pas de photo) ? */
  covered(d: number) { return d <= this.loadedUpTo; }

  private async fetchTile(key: string) {
    const [x, y] = key.split(',').map(Number);
    const bbox = [x * TILE, y * TILE, (x + 1) * TILE, (y + 1) * TILE].map((v) => v.toFixed(5)).join(',');
    const fields = 'id,computed_geometry,geometry,computed_compass_angle,compass_angle,thumb_1024_url,captured_at,is_pano,sequence';
    const url = `https://graph.mapillary.com/images?access_token=${encodeURIComponent(this.token)}&fields=${fields}&bbox=${bbox}&limit=2000`;
    try {
      const res = await fetch(url);
      if (res.status === 401 || res.status === 403) { this.error = 'jeton Mapillary refusé'; return; }
      if (!res.ok) { this.error = `Mapillary indisponible (${res.status})`; return; }
      const json = await res.json() as { data?: MlyImage[] };
      this.error = '';
      this.add(json.data ?? []);
    } catch {
      this.error = 'Mapillary injoignable (réseau)';
      this.tiles.delete(key); // on réessaiera
    }
  }

  private add(list: MlyImage[]) {
    const known = new Set(this.photos.map((p) => p.id));
    for (const im of list) {
      if (im.is_pano || !im.thumb_1024_url || known.has(im.id)) continue;
      const g = im.computed_geometry ?? im.geometry;
      if (!g) continue;
      const pos = { lat: g.coordinates[1], lon: g.coordinates[0] };
      // point de trace le plus proche
      let best: Sample | undefined, bestDist = Infinity;
      for (const s of this.samples) {
        const dd = Math.abs(s.lat - pos.lat) * 111000 + Math.abs(s.lon - pos.lon) * 74000;
        if (dd < bestDist) { bestDist = dd; best = s; }
      }
      if (!best) continue;
      const dist = haversine(best, pos);
      if (dist > MAX_DIST) continue;
      const angle = im.computed_compass_angle ?? im.compass_angle;
      if (angle === undefined) continue;
      const diff = Math.abs(((angle - best.heading + 540) % 360) - 180);
      if (diff > MAX_ANGLE) continue; // photo prise dans l'autre sens ou de côté
      // affiner la position le long de la trace (à ± 10 m)
      const ahead = positionAt(this.route, best.d + 10);
      const along = (pos.lat - best.lat) * (ahead.lat - best.lat) * 111000 ** 2 + (pos.lon - best.lon) * (ahead.lon - best.lon) * 74000 ** 2;
      const seg = (ahead.lat - best.lat) ** 2 * 111000 ** 2 + (ahead.lon - best.lon) ** 2 * 74000 ** 2;
      const d = best.d + (seg > 0 ? Math.max(-10, Math.min(10, (along / seg) * 10)) : 0);
      this.photos.push({ id: im.id, d, url: im.thumb_1024_url, seq: String(im.sequence ?? ''), captured: Number(im.captured_at ?? 0) });
    }
    this.photos.sort((a, b) => a.d - b.d);
  }

  /**
   * Photo à afficher à la distance d : la plus avancée prise jusqu'à 8 m devant nous,
   * en restant si possible sur la même série de photos (pas de saut de saison ou d'appareil).
   */
  pick(d: number, current?: Photo): Photo | undefined {
    const win = this.photos.filter((p) => p.d >= d - 25 && p.d <= d + 8);
    if (!win.length) return undefined;
    const same = current ? win.filter((p) => p.seq === current.seq) : [];
    if (same.length) return same[same.length - 1];
    // sinon la série la plus récente
    const newest = win.reduce((a, b) => (b.captured > a.captured ? b : a));
    const sameSeq = win.filter((p) => p.seq === newest.seq);
    return sameSeq[sameSeq.length - 1];
  }

  /** Les prochaines photos (pour le préchargement). */
  upcoming(d: number, current: Photo | undefined, n: number) {
    const ahead = this.photos.filter((p) => p.d > d && p.d < d + 120);
    const same = current ? ahead.filter((p) => p.seq === current.seq) : [];
    return (same.length ? same : ahead).slice(0, n);
  }
}

interface MlyImage {
  id: string;
  computed_geometry?: { coordinates: [number, number] };
  geometry?: { coordinates: [number, number] };
  computed_compass_angle?: number;
  compass_angle?: number;
  thumb_1024_url?: string;
  captured_at?: number;
  is_pano?: boolean;
  sequence?: string;
}

/** Affichage : deux calques d'image en fondu enchaîné, avec un léger zoom avant pour donner du mouvement. */
export class PhotoView {
  private layers: HTMLImageElement[];
  private front = 0;
  private cache = new Map<string, HTMLImageElement>();
  shown?: Photo;
  private lastSwitch = 0;

  constructor(private el: HTMLElement) {
    this.layers = [0, 1].map(() => {
      const img = document.createElement('img');
      img.className = 'ph-layer';
      img.alt = '';
      img.decoding = 'async';
      el.append(img);
      return img;
    });
    const credit = document.createElement('div');
    credit.className = 'ph-credit';
    credit.textContent = '© Mapillary, CC BY-SA';
    el.append(credit);
  }

  preload(list: Photo[]) {
    for (const p of list) {
      if (this.cache.has(p.id)) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = p.url;
      img.decode?.().catch(() => {});
      this.cache.set(p.id, img);
    }
    // on oublie les vieilles images
    if (this.cache.size > 40) for (const k of [...this.cache.keys()].slice(0, this.cache.size - 40)) this.cache.delete(k);
  }

  private ready(p: Photo) {
    const img = this.cache.get(p.id);
    return !!img && img.complete && img.naturalWidth > 0;
  }

  /** Montre la photo p si elle est prête (sinon on garde l'actuelle : jamais d'écran blanc). */
  show(p: Photo, speedMs: number) {
    if (this.shown?.id === p.id) return;
    if (!this.ready(p)) { this.preload([p]); if (this.shown) return; }
    const now = performance.now();
    if (this.shown && now - this.lastSwitch < 280) return; // au plus ~3,5 photos par seconde
    this.lastSwitch = now;
    const next = this.layers[1 - this.front], cur = this.layers[this.front];
    const fade = Math.max(180, Math.min(600, 2400 / Math.max(1, speedMs)));
    next.style.transition = 'none';
    next.style.opacity = '0';
    next.style.transform = 'scale(1)';
    next.src = p.url;
    void next.offsetWidth;
    next.style.transition = `opacity ${fade}ms ease, transform 2.5s linear`;
    next.style.opacity = '1';
    next.style.transform = `scale(${speedMs > 1 ? 1.05 : 1})`;
    cur.style.transition = `opacity ${fade}ms ease`;
    cur.style.opacity = '0';
    this.front = 1 - this.front;
    this.shown = p;
  }

  clear() {
    this.layers.forEach((l) => { l.style.opacity = '0'; l.removeAttribute('src'); });
    this.shown = undefined;
  }
}

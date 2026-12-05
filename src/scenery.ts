// Vue du parcours : Street View (si clé Google), mini-carte OpenStreetMap et profil d'altitude.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Route, positionAt, virtualLoop } from './route';
import { RiderOverlay, Kit } from './avatar';
import type { World3D, RiderStage } from './world3d';

export type View = 'auto' | '3d' | 'streetview' | '2d';

let mapsPromise: Promise<void> | undefined;

function loadGoogleMaps(key: string) {
  mapsPromise ??= new Promise<void>((res, rej) => {
    const cb = '__veloMapsReady';
    (window as unknown as Record<string, () => void>)[cb] = () => res();
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=${cb}`;
    s.async = true;
    s.onerror = () => rej(new Error('Chargement Google Maps impossible'));
    document.head.append(s);
  });
  return mapsPromise;
}

export class Scenery {
  private pano?: google.maps.StreetViewPanorama;
  private map?: L.Map;
  private marker?: L.CircleMarker;
  private lastPanoD = -1e9;
  private route?: Route;
  private others = new Map<string, L.CircleMarker>();
  private otherDs: { id: string; name: string; d: number; speed?: number; kit?: Kit }[] = [];

  private myD = 0;
  readonly overlay: RiderOverlay;

  private world?: World3D;
  private worldRoute?: Route;
  private stage?: RiderStage;
  private stageEl: HTMLCanvasElement;
  private freeRoute?: Route;
  private freeD = 0;
  private grade = 0;
  private speed = 0;
  private key = '';
  view: View = (localStorage.getItem('view') as View) || 'auto';
  routeMode = false;

  constructor(private sceneEl: HTMLElement, private svEl: HTMLElement, overlayEl: HTMLCanvasElement,
    private mapEl: HTMLElement, private profileEl: HTMLCanvasElement, private worldEl: HTMLCanvasElement) {
    this.overlay = new RiderOverlay(overlayEl);
    this.stageEl = document.getElementById('stage3d') as HTMLCanvasElement;
    setTimeout(() => this.applyView(), 0);
  }

  setKit(k: Kit) {
    this.overlay.kit = k;
    this.world?.setKit(k);
    this.stage?.setKit(k);
  }

  /** Cadence et vitesse pour animer le cycliste (2D et 3D). */
  motion(cadence: number, speedKmh: number) {
    this.overlay.cadence = cadence;
    this.overlay.speedKmh = speedKmh;
    this.speed = speedKmh / 3.6;
    if (this.world) { this.world.cadence = cadence; this.world.speedMs = this.speed; }
    if (this.stage) { this.stage.cadence = cadence; this.stage.speedMs = this.speed; this.stage.grade = this.grade; }
  }

  /** Pente ressentie (%), pour la posture du cycliste par-dessus Street View. */
  setGrade(g: number) { this.grade = g; }

  /** Hors parcours : le cycliste roule sur une boucle virtuelle en 3D. */
  freeRide(distanceM: number) {
    this.freeD = distanceM;
    if (this.world && !this.routeMode) this.world.d = distanceM;
  }

  setView(v: View) {
    this.view = v;
    localStorage.setItem('view', v);
    this.applyView();
  }

  setRouteMode(on: boolean) {
    this.routeMode = on;
    this.applyView();
  }

  /** Vue réellement affichée : hors parcours, toujours la route dessinée. */
  get effectiveView(): '3d' | 'streetview' | '2d' {
    if (this.view === '2d') return '2d';
    if (!this.routeMode || !this.route) return '3d';
    if (this.view === 'auto') return this.key ? 'streetview' : '3d';
    if (this.view === 'streetview' && !this.key) return '3d';
    return this.view;
  }

  private async applyView() {
    const v = this.effectiveView;
    this.svEl.classList.toggle('hidden', v !== 'streetview');
    this.worldEl.classList.toggle('hidden', v !== '3d');
    const sv = v === 'streetview';
    this.stageEl.classList.toggle('hidden', !sv);
    this.overlay.enabled = v === '2d';
    this.overlay.drawRoad = true;
    if (v !== '3d') this.world?.stop();
    if (!sv) this.stage?.stop();
    if (sv) {
      if (!this.stage) {
        const { RiderStage } = await import('./world3d');
        this.stage = new RiderStage(this.stageEl, this.overlay.kit);
      }
      this.stage.start();
      if (!this.pano) {
        try {
          await loadGoogleMaps(this.key);
          const { StreetViewPanorama } = (await google.maps.importLibrary('streetView')) as google.maps.StreetViewLibrary;
          this.pano ??= new StreetViewPanorama(this.svEl, {
            addressControl: false, linksControl: false, panControl: false, zoomControl: false,
            fullscreenControl: true, motionTracking: false, clickToGo: false, showRoadLabels: false,
          });
          this.lastPanoD = -1e9;
          this.update(this.myD);
        } catch (e) {
          this.svEl.textContent = (e as Error).message;
        }
      }
    }
    if (v === '3d') {
      const target = this.routeMode && this.route ? this.route : (this.freeRoute ??= virtualLoop());
      if (!this.world) {
        const { World3D } = await import('./world3d');
        this.world = new World3D(this.worldEl);
        (window as unknown as { __world: unknown }).__world = this.world;
        this.world.setKit(this.overlay.kit);
      }
      if (this.worldRoute !== target) { this.world.build(target, target === this.freeRoute); this.worldRoute = target; }
      this.world.d = target === this.freeRoute ? this.freeD : this.myD;
      this.world.otherStates = target === this.freeRoute ? [] : this.otherDs;
      this.world.start();
    }
  }

  async setRoute(route: Route, googleKey: string) {
    this.route = route;
    this.lastPanoD = -1e9;
    const start = positionAt(route, 0);

    // Mini-carte
    if (!this.map) {
      this.map = L.map(this.mapEl, { zoomControl: false, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(this.map);
    }
    this.map.eachLayer((l) => { if (l instanceof L.Polyline || l instanceof L.CircleMarker) l.remove(); });
    this.others.clear();
    const line = L.polyline(route.points.map((p) => [p.lat, p.lon] as [number, number]), { color: '#ff7a1a', weight: 4 }).addTo(this.map);
    this.map.fitBounds(line.getBounds(), { padding: [10, 10] });
    this.marker = L.circleMarker([start.lat, start.lon], { radius: 7, color: '#fff', fillColor: '#2bb3ff', fillOpacity: 1 }).addTo(this.map);
    setTimeout(() => this.map?.invalidateSize(), 50);

    if (googleKey !== this.key) this.pano = undefined;
    this.key = googleKey;
    this.myD = 0;
    await this.applyView();
    this.update(0);
  }

  update(d: number) {
    if (!this.route) return;
    this.myD = d;
    if (this.world) this.world.d = d;
    const p = positionAt(this.route, d);
    this.marker?.setLatLng([p.lat, p.lon]);
    if (this.map && !this.map.getBounds().pad(-0.1).contains([p.lat, p.lon])) this.map.panTo([p.lat, p.lon]);

    // Une nouvelle image tous les 15 m environ ; Google cherche le panorama le plus proche.
    if (this.pano && Math.abs(d - this.lastPanoD) >= 15) {
      this.lastPanoD = d;
      this.pano.setPosition({ lat: p.lat, lng: p.lon });
      this.pano.setPov({ heading: p.heading, pitch: 0 });
    }
    this.drawProfile(d);
  }

  /** À appeler quand la carte redevient visible (changement d'onglet). */
  refresh() {
    this.map?.invalidateSize();
    if (this.route) this.drawProfile(this.myD);
  }

  /** Affiche les autres cyclistes sur la carte et le profil. */
  setOthers(list: { id: string; name: string; d: number; speed?: number; kit?: Kit }[]) {
    if (!this.route || !this.map) return;
    const seen = new Set<string>();
    for (const o of list) {
      seen.add(o.id);
      const p = positionAt(this.route, o.d);
      let m = this.others.get(o.id);
      if (!m) {
        m = L.circleMarker([p.lat, p.lon], { radius: 6, color: '#fff', fillColor: '#3ad07a', fillOpacity: 1 })
          .bindTooltip(o.name, { permanent: true, direction: 'top', offset: [0, -6] })
          .addTo(this.map);
        this.others.set(o.id, m);
      }
      m.setLatLng([p.lat, p.lon]);
    }
    for (const [id, m] of this.others) if (!seen.has(id)) { m.remove(); this.others.delete(id); }
    this.otherDs = list;
    if (this.world && this.routeMode) this.world.otherStates = list;
    if (this.stage) this.stage.otherStates = list.map((o) => ({ id: o.id, name: o.name, gap: o.d - this.myD, kit: o.kit }));
    this.overlay.others = list.map((o) => ({ name: o.name, gapM: o.d - this.myD }));
  }

  private drawProfile(d: number) {
    const route = this.route!;
    const c = this.profileEl;
    const dpr = devicePixelRatio;
    if (!c.clientWidth) return;
    const w = (c.width = c.clientWidth * dpr), h = (c.height = c.clientHeight * dpr);
    const ctx = c.getContext('2d')!;
    const eles = route.points.map((p) => p.ele);
    const min = Math.min(...eles), max = Math.max(...eles, min + 20);
    const x = (dist: number) => (dist / route.lengthM) * w;
    const y = (e: number) => h - 4 * dpr - ((e - min) / (max - min)) * (h - 10 * dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const p of route.points) ctx.lineTo(x(p.d), y(p.ele));
    ctx.lineTo(w, h);
    ctx.fillStyle = '#2a3542';
    ctx.fill();
    // partie déjà parcourue
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, x(d), h);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const p of route.points) ctx.lineTo(x(p.d), y(p.ele));
    ctx.lineTo(w, h);
    ctx.fillStyle = '#ff7a1a';
    ctx.fill();
    ctx.restore();
    // coureurs sur le profil : pastille à leur couleur de maillot
    const dot = (dist: number, color: string, r: number) => {
      const e = positionAt(route, dist).ele;
      ctx.beginPath(); ctx.arc(x(dist), y(e) - r, r, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
      ctx.lineWidth = dpr; ctx.strokeStyle = '#fff'; ctx.stroke();
    };
    for (const o of this.otherDs) dot(Math.min(route.lengthM, o.d), o.kit?.base ?? '#3ad07a', 3.5 * dpr);
    dot(d, '#ff6a13', 5 * dpr);
  }
}

// Vue du parcours : Street View (si clé Google), mini-carte OpenStreetMap et profil d'altitude.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Route, positionAt, virtualLoop, bearing } from './route';
import { RiderOverlay, Kit } from './avatar';
import type { World3D, RiderStage } from './world3d';

export type View = 'auto' | '3d' | 'streetview' | '2d';

let mapsPromise: Promise<void> | undefined;

/** Code d'erreur d'une requête Street View (REQUEST_DENIED, ZERO_RESULTS…). */
function svCode(e: unknown) {
  const c = (e as { code?: string })?.code;
  if (c) return String(c);
  const m = String((e as Error)?.message ?? e).match(/(REQUEST_DENIED|ZERO_RESULTS|OVER_QUERY_LIMIT|UNKNOWN_ERROR|INVALID_REQUEST)/);
  return m ? m[1] : '';
}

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
  private svService?: google.maps.StreetViewService;
  private svBusy = false;
  private svPanoId = '';
  private svLastT = 0;
  private svMiss = 0;
  private svHeading = 0;
  /** pas d'image Street View sur ce tronçon : on bascule sur la 3D en attendant */
  private svGap = false;
  /** clé refusée par Google (facturation non activée, API non activée, site non autorisé…) */
  private svKeyBad = false;
  onSvGap?: (gap: boolean, keyProblem?: boolean) => void;
  private route?: Route;
  private others = new Map<string, L.CircleMarker>();
  private otherDs: { id: string; name: string; d: number; speed?: number; kit?: Kit; lane?: number }[] = [];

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

  /** Ambiance : heure ('auto' = heure réelle) et météo, gardées sur le téléphone. */
  get ambience(): { time: string; weather: string } {
    try { return { time: 'auto', weather: 'clear', ...JSON.parse(localStorage.getItem('ambience') ?? '{}') }; } catch { return { time: 'auto', weather: 'clear' }; }
  }
  async applyAmbience(a = this.ambience) {
    localStorage.setItem('ambience', JSON.stringify(a));
    if (!this.world) return;
    const m = await import('./world3d');
    const t = (a.time === 'auto' ? m.realTimeOfDay() : a.time) as import('./world3d').TimeOfDay;
    this.world.setAmbience(t, a.weather as import('./world3d').Weather);
  }
  private markers: import('./world3d').Marker[] = [];
  setMarkers(ms: import('./world3d').Marker[]) {
    this.markers = ms;
    if (this.world && this.worldRoute && this.worldRoute !== this.freeRoute) this.world.setMarkers(ms);
  }
  get quality() { return (localStorage.getItem('gfx') as import('./world3d').Quality) || 'auto'; }
  setQuality(q: import('./world3d').Quality) { localStorage.setItem('gfx', q); this.world?.setQuality(q); }
  get graphics() { return this.world?.graphics ?? '—'; }
  setCamMode(m: 'chase' | 'side' | 'drone' | 'bars') {
    localStorage.setItem('camMode', m);
    if (this.world) this.world.camMode = m;
  }
  get camMode() { return (localStorage.getItem('camMode') as 'chase' | 'side' | 'drone' | 'bars') || 'chase'; }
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
    if (this.view === 'auto') return this.key && !this.svGap && !this.svKeyBad ? 'streetview' : '3d';
    if (this.view === 'streetview' && !this.key) return '3d';
    if (this.view === 'streetview' && (this.svGap || this.svKeyBad)) return '3d';
    return this.view;
  }

  private visible = false;
  private suspended = false;
  /** Écran de roulage affiché ou non : inutile de dessiner la 3D derrière les menus. */
  setVisible(on: boolean) { if (on !== this.visible) { this.visible = on; void this.applyView(); } }
  /** La télé dessine à ma place : le téléphone économise sa batterie. */
  setSuspended(on: boolean) { if (on !== this.suspended) { this.suspended = on; void this.applyView(); } }
  get currentMarkers() { return this.markers; }
  others3d = () => this.riders3d;

  private async applyView() {
    if (!this.visible || this.suspended) { this.world?.stop(); this.stage?.stop(); this.overlay.enabled = false; return; }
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
        this.stage ??= new RiderStage(this.stageEl, this.overlay.kit);
      }
      this.stage.start();
      if (!this.pano) {
        try {
          // Google appelle gm_authFailure quand la clé est refusée ; la mention « for development purposes only »
          // (facturation non activée) donne un écran noir : dans les deux cas, on passe en 3D.
          (window as unknown as { gm_authFailure: () => void }).gm_authFailure = () => this.keyRejected('Google a refusé la clé au chargement (gm_authFailure) : vérifie la facturation, l’API « Maps JavaScript API » et les sites autorisés.');
          const devCheck = () => {
            if (/development purposes only|à des fins de développement/i.test(this.svEl.textContent ?? '')) this.keyRejected('Google affiche « for development purposes only » : la facturation n’est pas (encore) active sur le projet de la clé. Ça peut prendre quelques minutes après l’activation.');
          };
          new MutationObserver(devCheck).observe(this.svEl, { childList: true, subtree: true, characterData: true });
          await loadGoogleMaps(this.key);
          const { StreetViewPanorama } = (await google.maps.importLibrary('streetView')) as google.maps.StreetViewLibrary;
          this.pano ??= new StreetViewPanorama(this.svEl, {
            disableDefaultUI: true, addressControl: false, linksControl: false, panControl: false, zoomControl: false,
            fullscreenControl: false, motionTracking: false, motionTrackingControl: false, clickToGo: false,
            showRoadLabels: false, scrollwheel: false, disableDoubleClickZoom: true, imageDateControl: false,
            visible: true,
          });
          this.svService ??= new google.maps.StreetViewService();
          this.svPanoId = '';
          this.svLastT = 0;
          this.svUpdate(this.myD, true);
        } catch (e) {
          this.svEl.textContent = (e as Error).message;
        }
      }
    }
    if (v === '3d') {
      const target = this.routeMode && this.route ? this.route : (this.freeRoute ??= virtualLoop());
      if (!this.world) {
        const { World3D } = await import('./world3d');
        // deux appels rapprochés attendent le même chargement : un seul monde par écran
        if (!this.world) {
          this.world = new World3D(this.worldEl);
          (window as unknown as { __world: unknown }).__world = this.world;
          this.world.setKit(this.overlay.kit);
          this.world.setQuality(this.quality);
        }
      }
      if (this.worldRoute !== target) { this.world.build(target, target === this.freeRoute); this.worldRoute = target; void this.applyAmbience(); this.world.setMarkers(target === this.freeRoute ? [] : this.markers); }
      this.world.d = target === this.freeRoute ? this.freeD : this.myD;
      this.world.otherStates = target === this.freeRoute ? this.mates : this.otherDs;
      this.world.race = this.race;
      if (this.visible && !this.suspended) this.world.start(); // la page a pu changer pendant le chargement
    }
  }

  private tiles?: L.TileLayer;
  /** Fond de la mini-carte : OSM, CARTO clair/sombre (gratuits) ou relief. */
  setBasemap(id: string) {
    localStorage.setItem('basemap', id);
    if (!this.map) return;
    const SRC: Record<string, [string, string]> = {
      osm: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© OpenStreetMap'],
      voyager: ['https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', '© OpenStreetMap © CARTO'],
      dark: ['https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', '© OpenStreetMap © CARTO'],
      topo: ['https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', '© OpenStreetMap © OpenTopoMap'],
    };
    const [url, attribution] = SRC[id] ?? SRC.osm;
    this.tiles?.remove();
    this.tiles = L.tileLayer(url, { maxZoom: id === 'topo' ? 17 : 19, attribution }).addTo(this.map);
  }

  async setRoute(route: Route, googleKey: string) {
    this.route = route;
    this.lastPanoD = -1e9;
    const start = positionAt(route, 0);

    // Mini-carte
    if (!this.map) {
      this.map = L.map(this.mapEl, { zoomControl: false, attributionControl: true });
      this.setBasemap(localStorage.getItem('basemap') ?? 'osm');
    }
    this.map.eachLayer((l) => { if (l instanceof L.Polyline || l instanceof L.CircleMarker) l.remove(); });
    this.others.clear();
    const line = L.polyline(route.points.map((p) => [p.lat, p.lon] as [number, number]), { color: '#ffc914', weight: 5 }).addTo(this.map);
    this.map.fitBounds(line.getBounds(), { padding: [10, 10] });
    this.marker = L.circleMarker([start.lat, start.lon], { radius: 7, color: '#fff', fillColor: '#15181b', fillOpacity: 1 }).addTo(this.map);
    setTimeout(() => this.map?.invalidateSize(), 50);

    if (googleKey !== this.key) this.pano = undefined;
    this.svGap = false; this.svMiss = 0; this.svPanoId = '';
    if (googleKey !== this.key && !mapsPromise) this.svKeyBad = false;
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

    this.svUpdate(d);
    this.drawProfile(d);
  }

  /**
   * Street View : on cherche la photo officielle Google la plus proche d'un point situé un peu devant,
   * au plus une fois toutes les 1,5 s (moins de rechargements et de flous), et on oriente la vue
   * vers la route 40 m plus loin depuis l'endroit exact de la photo (vue alignée sur la route).
   */
  /** raison du dernier passage en 3D, affichée à l'utilisateur */
  svReason = '';
  get svFallback() { return (this.view === 'streetview' || this.view === 'auto') && !!this.key && this.routeMode && (this.svGap || this.svKeyBad); }

  private keyRejected(reason = 'Google a refusé la clé (facturation ou « Maps JavaScript API » non activée, ou site bixy57.github.io non autorisé).') {
    this.svReason = reason;
    if (this.svKeyBad) return;
    this.svKeyBad = true;
    this.onSvGap?.(true, true);
    this.applyView();
  }

  /** Bouton « Réessayer Street View ». Après un refus de clé, Google exige de recharger la page. */
  retryStreetView() {
    if (this.svKeyBad) { location.reload(); return; }
    this.svGap = false; this.svMiss = 0; this.svReason = '';
    this.applyView().then(() => this.svUpdate(this.myD, true));
  }

  private async svUpdate(d: number, force = false) {
    if (!this.route || !this.svService || this.svBusy || !this.key || this.svKeyBad) return;
    const wantSv = this.view === 'streetview' || this.view === 'auto';
    if (!wantSv || !this.routeMode) return;
    const now = performance.now();
    if (!force && now - this.svLastT < (this.svGap ? 5000 : 1500)) return;
    this.svLastT = now;
    this.svBusy = true;
    const route = this.route;
    const p = positionAt(route, Math.min(route.lengthM, d + 6));
    try {
      const base = { location: { lat: p.lat, lng: p.lon }, radius: 60, preference: google.maps.StreetViewPreference.NEAREST };
      const official = (google.maps as unknown as { StreetViewSource?: { GOOGLE?: string } }).StreetViewSource?.GOOGLE;
      let data: google.maps.StreetViewPanoramaData;
      try {
        // de préférence les photos officielles Google (pas les photosphères de particuliers)
        ({ data } = await this.svService.getPanorama((official ? { ...base, sources: [official] } : base) as google.maps.StreetViewLocationRequest));
      } catch (e1) {
        if (svCode(e1) === 'REQUEST_DENIED') throw e1;
        ({ data } = await this.svService.getPanorama(base as google.maps.StreetViewLocationRequest));
      }
      const loc = data.location;
      if (!loc?.pano || !loc.latLng) throw new Error('aucune image');
      this.svMiss = 0;
      this.svReason = '';
      if (this.svGap) { this.svGap = false; this.onSvGap?.(false); await this.applyView(); }
      const ahead = positionAt(route, Math.min(route.lengthM, d + 45));
      const from = { lat: loc.latLng.lat(), lon: loc.latLng.lng() };
      let h = bearing(from, ahead);
      if (Math.hypot(ahead.lat - from.lat, ahead.lon - from.lon) < 1e-5) h = p.heading;
      // virages : on suit la route sans à-coups
      const diff = ((h - this.svHeading + 540) % 360) - 180;
      this.svHeading = (this.svHeading + (this.svPanoId ? diff * 0.7 : diff) + 360) % 360;
      if (loc.pano !== this.svPanoId) {
        this.svPanoId = loc.pano;
        this.pano?.setPano(loc.pano);
      }
      this.pano?.setPov({ heading: this.svHeading, pitch: -2 });
      this.pano?.setZoom(0.6);
    } catch (e) {
      // pas de photo ici (forêt, chemin, col…) : la 3D prend le relais jusqu'à la prochaine image
      const code = svCode(e);
      if (code === 'REQUEST_DENIED') { this.keyRejected('Google a refusé la recherche Street View (REQUEST_DENIED) : clé non autorisée pour ce site ou API non activée.'); return; }
      this.svReason = code === 'ZERO_RESULTS' ? 'aucune photo Street View à moins de 60 m de la trace sur ce tronçon'
        : `erreur Google : ${String((e as Error)?.message ?? e).slice(0, 140)}`;
      if (++this.svMiss >= 3 && !this.svGap) { this.svGap = true; this.onSvGap?.(true); await this.applyView(); }
    } finally {
      this.svBusy = false;
    }
  }

  /** À appeler quand la carte redevient visible (changement d'onglet). */
  refresh() {
    this.map?.invalidateSize();
    if (this.route) this.drawProfile(this.myD);
  }

  private race = false;
  /** Course : la route est fermée, personne n'arrive en face. */
  setRace(on: boolean) { this.race = on; if (this.world) this.world.race = on; }
  get soft() { return !!this.world?.soft; }

  private mates: { id: string; name: string; d: number; speed?: number; kit?: Kit; lane?: number }[] = [];
  /** Hors parcours : compagnons sur la boucle virtuelle. */
  setMates(list: Scenery['mates']) { this.mates = list; if (this.world && !this.routeMode) this.world.otherStates = list; }
  get riders3d() { return this.routeMode ? this.otherDs : this.mates; }

  /** Affiche les autres cyclistes sur la carte et le profil. */
  setOthers(list: { id: string; name: string; d: number; speed?: number; kit?: Kit; lane?: number }[]) {
    if (!this.route || !this.map) return;
    const seen = new Set<string>();
    for (const o of list) {
      seen.add(o.id);
      const p = positionAt(this.route, o.d);
      let m = this.others.get(o.id);
      if (!m) {
        m = L.circleMarker([p.lat, p.lon], { radius: 6, color: '#fff', fillColor: '#3ad07a', fillOpacity: 1 })
          .bindTooltip(o.name, { permanent: list.length <= 4, direction: 'top', offset: [0, -6] })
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
    ctx.fillStyle = 'rgba(244,242,236,.34)';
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
    ctx.fillStyle = '#ffc914';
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
    dot(d, '#15181b', 5 * dpr);
  }
}

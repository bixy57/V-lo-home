// Vue du parcours : Street View (si clé Google), mini-carte OpenStreetMap et profil d'altitude.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Route, positionAt, virtualLoop, bearing } from './route';
import { RiderOverlay, Kit } from './avatar';
import type { World3D, RiderStage } from './world3d';
import { MapillarySource, PhotoView } from './streetphotos';

export type View = 'auto' | '3d' | 'photos' | 'streetview' | '2d';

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
  // ---- photos Mapillary ----
  mlyToken = localStorage.getItem('mlyToken') ?? '';
  private mly?: MapillarySource;
  private photoView?: PhotoView;
  private photoEl: HTMLElement;
  private phGap = false;
  private phMissSince = 0;
  private lastUpdateT = 0;
  phReason = '';
  onPhotoGap?: (gap: boolean) => void;
  /** clé refusée par Google (facturation non activée, API non activée, site non autorisé…) */
  private svKeyBad = false;
  onSvGap?: (gap: boolean, keyProblem?: boolean) => void;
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
    this.photoEl = document.getElementById('photoview') as HTMLElement;
    setInterval(() => this.photoTick(), 200);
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
  get effectiveView(): '3d' | 'photos' | 'streetview' | '2d' {
    if (this.view === '2d') return '2d';
    if (!this.routeMode || !this.route) return '3d';
    if (this.view === 'photos' || (this.view === 'auto' && this.mlyToken)) return this.mlyToken && !this.phGap ? 'photos' : '3d';
    if (this.view === 'auto') return this.key && !this.svGap && !this.svKeyBad ? 'streetview' : '3d';
    if (this.view === 'streetview' && !this.key) return '3d';
    if (this.view === 'streetview' && (this.svGap || this.svKeyBad)) return '3d';
    return this.view;
  }

  private async applyView() {
    const v = this.effectiveView;
    this.svEl.classList.toggle('hidden', v !== 'streetview');
    this.worldEl.classList.toggle('hidden', v !== '3d');
    const sv = v === 'streetview';
    const ph = v === 'photos';
    this.photoEl.classList.toggle('hidden', !ph);
    this.stageEl.classList.toggle('hidden', !sv && !ph);
    if (ph) {
      this.photoView ??= new PhotoView(this.photoEl);
      if (!this.stage) {
        const { RiderStage } = await import('./world3d');
        this.stage = new RiderStage(this.stageEl, this.overlay.kit);
      }
      this.stage.start();
    }
    this.overlay.enabled = v === '2d';
    this.overlay.drawRoad = true;
    if (v !== '3d') this.world?.stop();
    if (!sv && !ph) this.stage?.stop();
    if (sv) {
      if (!this.stage) {
        const { RiderStage } = await import('./world3d');
        this.stage = new RiderStage(this.stageEl, this.overlay.kit);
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
    this.mly = this.mlyToken ? new MapillarySource(this.mlyToken, route) : undefined;
    this.mly?.ensure(0);
    this.photoView?.clear();
    this.phGap = false; this.phMissSince = 0;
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
    this.lastUpdateT = performance.now();
    this.mly?.ensure(d);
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

  setMapillaryToken(t: string) {
    this.mlyToken = t;
    localStorage.setItem('mlyToken', t);
    if (this.route) { this.mly = t ? new MapillarySource(t, this.route) : undefined; this.mly?.ensure(this.myD); }
    this.phGap = false;
    this.applyView();
  }

  /** Photos : 5 fois par seconde, on avance la position entre deux mises à jour et on choisit la photo. */
  private photoTick() {
    if (!this.mly || !this.routeMode || !this.route) return;
    const wantPhotos = this.view === 'photos' || (this.view === 'auto' && !!this.mlyToken);
    if (!wantPhotos) return;
    const dt = this.lastUpdateT ? Math.min(1.5, (performance.now() - this.lastUpdateT) / 1000) : 0;
    const d = Math.min(this.route.lengthM, this.myD + this.speed * dt);
    const pv = this.photoView;
    const p = this.mly.pick(d, pv?.shown);
    if (p) {
      this.phMissSince = 0;
      this.phReason = '';
      if (this.phGap) { this.phGap = false; this.onPhotoGap?.(false); this.applyView(); }
      if (pv) {
        pv.show(p, this.speed);
        pv.preload(this.mly.upcoming(d, pv.shown, 6));
      }
    } else if (this.mly.error || this.mly.covered(d + 30)) {
      // pas de photo ici (ou Mapillary en erreur) : au bout de 2 s, la 3D prend le relais
      this.phMissSince ||= performance.now();
      if (!this.phGap && performance.now() - this.phMissSince > 2000) {
        this.phReason = this.mly.error || 'pas de photo Mapillary sur ce tronçon';
        this.phGap = true; this.onPhotoGap?.(true); this.applyView();
      }
    }
  }

  /** Bouton « Réessayer Street View ». Après un refus de clé, Google exige de recharger la page. */
  retryStreetView() {
    if (this.svKeyBad) { location.reload(); return; }
    this.svGap = false; this.svMiss = 0; this.svReason = '';
    this.applyView().then(() => this.svUpdate(this.myD, true));
  }

  private async svUpdate(d: number, force = false) {
    if (!this.route || !this.svService || this.svBusy || !this.key || this.svKeyBad) return;
    const wantSv = this.view === 'streetview' || (this.view === 'auto' && !this.mlyToken);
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

// Vue du parcours : Street View (si clé Google), mini-carte OpenStreetMap et profil d'altitude.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Route, positionAt, virtualLoop, bearing, haversine } from './route';
import { RiderOverlay, Kit } from './avatar';
import { Glide } from './glide';
import { StreetReel, Shot } from './streetview';
import type { World3D, RiderStage } from './world3d';
import { realOn } from './real';
import { RealStream } from './stream';
import type { LiveSky } from './weather';
import { loadHome } from './library';
import { loadLook } from './house';
import type { Look } from './demo';

export type View = 'auto' | '3d' | 'streetview' | '2d';

let mapsPromise: Promise<void> | undefined;
/** clé avec laquelle Google Maps a été chargé : il faut recharger la page pour en changer */
let mapsKey = '';

/** Code d'erreur d'une requête Street View (REQUEST_DENIED, ZERO_RESULTS…). */
function svCode(e: unknown) {
  const c = (e as { code?: string })?.code;
  if (c) return String(c);
  const m = String((e as Error)?.message ?? e).match(/(REQUEST_DENIED|ZERO_RESULTS|OVER_QUERY_LIMIT|UNKNOWN_ERROR|INVALID_REQUEST)/);
  return m ? m[1] : '';
}

function loadGoogleMaps(key: string) {
  if (mapsPromise) return mapsPromise;
  mapsKey = key;
  mapsPromise = new Promise<void>((res, rej) => {
    const fail = (why: string) => { mapsPromise = undefined; s.remove(); rej(new Error(why)); };
    const late = setTimeout(() => fail('Google Maps ne répond pas'), 20000);
    const cb = '__veloMapsReady';
    (window as unknown as Record<string, () => void>)[cb] = () => { clearTimeout(late); res(); };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=${cb}`;
    s.async = true;
    s.onerror = () => { clearTimeout(late); fail('chargement de Google Maps impossible (connexion ou bloqueur de publicité)'); };
    document.head.append(s);
  });
  return mapsPromise;
}

/** Google ne rappelle pas toujours : on n'attend jamais indéfiniment. */
const within = <T>(p: Promise<T>, ms: number) => new Promise<T>((res, rej) => {
  const t = setTimeout(() => rej(new Error('Google ne répond pas')), ms);
  p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
});

export class Scenery {
  private map?: L.Map;
  private marker?: L.CircleMarker;
  private lastPanoD = -1e9;
  private svService?: google.maps.StreetViewService;
  private svBusy = false;
  private svLastT = 0;
  private reel: StreetReel;
  private svGlide = new Glide(0);
  private svLoop = 0;
  /** une photo se charge sous la 3D : le panneau doit rester en place pour que Google le dessine */
  private svPrep = false;
  private applied = '';
  /** temps habituel pour préparer une photo (s) : on la choisit d'autant plus loin devant */
  private svPrepS = 1.7;
  /** prochain endroit où chercher une photo */
  private svNextD = 0;
  /** pas (encore) de photo Street View confirmée ici : la 3D reste affichée en attendant, jamais un écran noir */
  private svGap = true;
  /** l'absence de photo a déjà été annoncée sur ce tronçon */
  private svTold = false;
  /** endroit de la dernière recherche sans résultat : inutile de redemander sans avoir avancé */
  private svMissD = -1e9;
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
  private stream?: RealStream;
  private stage?: RiderStage;
  private stageEl: HTMLCanvasElement;
  private rushEl: HTMLElement;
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
    this.reel = new StreetReel(this.svEl);
    this.rushEl = document.getElementById('sv-rush')!;
    this.stageEl = document.getElementById('stage3d') as HTMLCanvasElement;
    setTimeout(() => this.applyView(), 0);
  }

  private building = false;
  /** données déjà attendues une fois */
  private waited?: RealStream;
  /** Vraies rues du parcours : demandées dès qu'il est choisi, ajoutées au monde à mesure qu'elles arrivent. */
  private loadReal() {
    this.stream?.cancel(); this.stream = undefined;
    const route = this.route;
    if (!route || route.imaginary || !realOn()) { this.credit(); return; }
    const s = (this.stream = new RealStream(route));
    s.onChunk = (c) => { if (this.world && this.worldRoute === route) this.world.addReal(c); this.credit(); };
    this.credit();
  }
  private credit() { document.getElementById('credit3d')?.classList.toggle('hidden', !(this.stream && this.effectiveView === '3d')); }
  /** Vraies rues ou paysage inventé : le monde est refait avec le nouveau réglage. */
  setDecor(real: boolean) {
    localStorage.setItem('decor', real ? 'reel' : 'invente');
    this.loadReal(); this.worldRoute = undefined; void this.applyView();
  }
  get decor() { return realOn(); }
  /** Mon départ et l'apparence de ma maison : lus sur l'appareil, pour le dessin seulement. */
  private home() { const h = loadHome(); return h ? { ...h, look: loadLook() } : undefined; }
  /** Redessine le parcours (maison modifiée). */
  redraw() { this.worldRoute = undefined; void this.applyView(); }
  /** Survol d'un monument, puis retour derrière le cycliste ; sans argument, arrête le survol. */
  flyover(l?: Look) { this.pendingLook = this.world && this.worldRoute === this.route ? undefined : l; if (!this.pendingLook) this.world?.flyover(l); }
  private pendingLook?: Look;
  /** Heure imposée par le parcours, par beau temps, sans toucher au choix enregistré : plein jour pour la démo, nuit pour une course nocturne. */
  daylight: false | 'day' | 'night' = false;

  /** Ambiance : heure ('auto' = heure réelle) et météo, gardées sur le téléphone. */
  get ambience(): { time: string; weather: string } {
    try {
      const a = JSON.parse(localStorage.getItem('ambience') ?? '{}') as { time?: string; weather?: string; v?: number };
      // avant la météo en direct, « beau temps » était enregistré sans avoir été choisi
      return { time: a.time ?? 'auto', weather: (a.v === 2 && a.weather) || 'live' };
    } catch { return { time: 'auto', weather: 'live' }; }
  }
  /** vrai temps du moment, fourni par l'appli */
  live?: () => LiveSky | undefined;
  async applyAmbience(a = this.ambience) {
    localStorage.setItem('ambience', JSON.stringify({ time: a.time, weather: a.weather, v: 2 }));
    await this.paintSky();
  }
  /** Peint le ciel du moment ; appelé aussi en roulant pour suivre la météo et le soleil. */
  async paintSky() {
    if (!this.world) return;
    const a = this.daylight ? { time: this.daylight, weather: 'clear' } : this.ambience, m = await import('./world3d');
    const t = (a.time === 'auto' ? m.realTimeOfDay() : a.time) as import('./world3d').TimeOfDay;
    if (this.world) this.world.autoSky = !this.daylight && a.time === 'auto';
    this.world?.setAmbience(t, (a.weather === 'live' ? 'clear' : a.weather) as import('./world3d').Weather, this.daylight ? undefined : this.live?.());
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
    if (this.view === 'auto') return this.svWanted && !this.svGap ? 'streetview' : '3d';
    if (this.view === 'streetview') return this.svWanted && !this.svGap ? 'streetview' : '3d';
    return this.view;
  }

  /** Street View demandé et possible : clé acceptée, vrai parcours (les boucles imaginaires n'existent pas chez Google). */
  private get svWanted() {
    return (this.view === 'streetview' || this.view === 'auto') && !!this.key && !this.svKeyBad && this.routeMode && !!this.route && !this.route.imaginary;
  }

  private visible = false;
  private suspended = false;
  /** Écran de roulage affiché ou non : inutile de dessiner la 3D derrière les menus. */
  setVisible(on: boolean) { if (on !== this.visible) { this.visible = on; void this.applyView(); } }
  /** La télé dessine à ma place : le téléphone économise sa batterie. */
  setSuspended(on: boolean) { if (on !== this.suspended) { this.suspended = on; void this.applyView(); } }
  get currentMarkers() { return this.markers; }
  others3d = () => this.riders3d;

  /** Le décor 3D n'a pas pu s'afficher (ou de nouveau : null) : l'appli prévient, au lieu de laisser un écran noir. */
  onWorldError?: (e: Error | null) => void;
  private applyView(): Promise<void> {
    return this.showView().then(() => { if (this.world && this.broken) { this.broken = false; this.onWorldError?.(null); } }, (e) => this.fail(e as Error));
  }
  onNote?: (text: string) => void;
  private broken = false;
  private fail(e: Error) { this.building = false; this.broken = true; this.onWorldError?.(e); }
  private lostTimer = 0;
  /** La carte graphique peut retirer l'image (mémoire pleine) : le plus souvent elle revient seule en un instant. */
  private watchContext() {
    this.worldEl.addEventListener('webglcontextlost', () => { clearTimeout(this.lostTimer); this.lostTimer = window.setTimeout(() => this.fail(new Error('image retirée par la carte graphique')), 3000); });
    this.worldEl.addEventListener('webglcontextrestored', () => { clearTimeout(this.lostTimer); void this.applyView(); });
  }

  private async showView(): Promise<void> {
    if (!this.visible || this.suspended) { this.svRun(false); this.world?.stop(); this.stage?.stop(); this.overlay.enabled = false; return; }
    const v = this.effectiveView;
    this.applied = v;
    this.svEl.classList.toggle('hidden', v !== 'streetview' && !this.svPrep);
    this.worldEl.classList.toggle('hidden', v !== '3d');
    const sv = v === 'streetview';
    this.stageEl.classList.toggle('hidden', !sv);
    this.rushEl.classList.toggle('hidden', !sv);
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
    }
    this.svRun(sv);
    this.credit();
    if (this.svWanted) {
      if (!this.svService) void this.svInit();
      else if (this.svGap) void this.svUpdate(this.myD, true); // sans effet si une recherche est en cours
    }
    if (v === '3d') {
      const target = this.routeMode && this.route ? this.route : (this.freeRoute ??= virtualLoop());
      if (!this.world) {
        const { World3D } = await import('./world3d');
        // deux appels rapprochés attendent le même chargement : un seul monde par écran
        if (!this.world) {
          this.world = new World3D(this.worldEl);
          this.watchContext();
          this.world.onNote = (t) => this.onNote?.(t);
          this.world.onFail = (e) => this.fail(e);
          (window as unknown as { __world: unknown }).__world = this.world;
          this.world.setKit(this.overlay.kit);
          this.world.setQuality(this.quality);
        }
      }
      const s = target === this.route ? this.stream : undefined;
      if (this.worldRoute !== target && s && this.waited !== s && !this.building) { // vraies rues : un court instant pour les recevoir, sinon le décor habituel en attendant
        this.building = true;
        await Promise.race([s.ready, new Promise((r) => setTimeout(r, 4000))]);
        this.building = false;
        this.waited = s;
        return this.showView();
      }
      if (this.building) return;
      if (this.worldRoute !== target) { this.world.build(target, target === this.freeRoute, s && { dem: s.dem, chunks: s.chunks, home: this.home() }); this.worldRoute = target;  void this.applyAmbience(); this.world.setMarkers(target === this.freeRoute ? [] : this.markers); if (this.pendingLook && target === this.route) { this.world.flyover(this.pendingLook); this.pendingLook = undefined; } }
      this.world.d = target === this.freeRoute ? this.freeD : this.myD;
      this.world.otherStates = target === this.freeRoute ? this.mates : this.otherDs;
      this.world.race = this.race;
      this.world.friends = this.friends;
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
    this.loadReal();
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

    this.svGap = true; this.svTold = false; this.svMissD = -1e9; this.svNextD = 0; this.reel.reset(); this.svGlide = new Glide(0); this.svLastT = -1e9; this.svReason = this.svKeyBad ? this.svReason : '';
    if (googleKey !== this.key && !mapsPromise) this.svKeyBad = false;
    this.key = googleKey;
    this.myD = 0;
    await this.applyView();
    this.update(0);
  }

  update(d: number) {
    if (!this.route) return;
    this.myD = d;
    if (this.stream) this.stream.d = d;
    if (this.world) this.world.d = d;
    const p = positionAt(this.route, d);
    this.marker?.setLatLng([p.lat, p.lon]);
    if (this.map && !this.map.getBounds().pad(-0.1).contains([p.lat, p.lon])) this.map.panTo([p.lat, p.lon]);

    this.svUpdate(d);
    this.drawProfile(d);
  }

  /**
   * Street View : la photo suivante se charge sous celle qu'on voit, puis les deux se fondent.
   * Entre deux photos, l'image avance en continu avec le cycliste et suit l'axe de la route.
   */
  private svRun(on: boolean) {
    if (!on) { cancelAnimationFrame(this.svLoop); this.svLoop = 0; return; }
    if (this.svLoop) return;
    this.svGlide = new Glide(this.myD);
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      this.svGlide.step(this.myD, this.speed, dt);
      this.reel.frame(dt, this.svGlide.shown, this.svHeadingAt(this.svGlide.shown), this.svGlide.v);
      // flou de vitesse sur les bords : rien au pas, plein effet vers 45 km/h
      this.rushEl.style.opacity = this.quality === 'light' ? '0' : Math.max(0, Math.min(1, (this.svGlide.v - 3) / 9.5)).toFixed(2);
      void this.svUpdate(this.myD);
      this.svLoop = requestAnimationFrame(loop);
    };
    this.svLoop = requestAnimationFrame(loop);
  }

  /** Axe de la route sous les roues : court, pour ne pas viser les maisons à l'approche d'un virage. */
  private svHeadingAt(d: number) {
    const r = this.route!;
    const a = positionAt(r, Math.max(0, d - 3)), b = positionAt(r, Math.min(r.lengthM, d + 14));
    return Math.hypot(b.lat - a.lat, b.lon - a.lon) < 1e-6 ? a.heading : bearing(a, b);
  }

  /** Distance sur le parcours de la photo, et son écart à la route. */
  private onRoute(p: { lat: number; lon: number }, around: number) {
    const r = this.route!;
    let best = { d: around, off: Infinity };
    for (let d = Math.max(0, around - 66); d <= Math.min(r.lengthM, around + 66); d += 3) {
      const off = haversine(p, positionAt(r, d));
      if (off < best.off) best = { d, off };
    }
    return best;
  }

  /** raison du dernier passage en 3D, affichée à l'utilisateur */
  svReason = '';
  get svFallback() {
    return (this.view === 'streetview' || this.view === 'auto') && !!this.key && this.routeMode && !this.route?.imaginary
      && (this.svKeyBad || (this.svGap && !!this.svReason));
  }

  /**
   * Google appelle gm_authFailure quand la clé est refusée ; la mention « for development purposes only »
   * (facturation non activée) donne un écran noir : dans les deux cas, on reste en 3D.
   */
  private watchKey() {
    if (this.svWatch) return;
    this.svWatch = true;
    (window as unknown as { gm_authFailure: () => void }).gm_authFailure = () => this.keyRejected('Google a refusé la clé : vérifie la facturation, l’API « Maps JavaScript API » et les sites autorisés.');
    const devCheck = () => {
      if (/development purposes only|à des fins de développement/i.test(this.svEl.textContent ?? '')) this.keyRejected('Google affiche « for development purposes only » : la facturation n’est pas (encore) active sur le projet de la clé. Ça peut prendre quelques minutes après l’activation.');
    };
    new MutationObserver(devCheck).observe(this.svEl, { childList: true, subtree: true, characterData: true });
  }
  private svWatch = false;
  private svStarting = false;

  /** Prépare la recherche de photos, pendant que la 3D reste affichée. */
  private async svInit() {
    if (this.svStarting) return;
    this.svStarting = true;
    try {
      this.watchKey();
      await loadGoogleMaps(this.key);
      await google.maps.importLibrary('streetView');
      this.svService ??= new google.maps.StreetViewService();
    } catch (e) {
      this.svNone(`Street View indisponible : ${(e as Error).message}`);
    } finally {
      this.svStarting = false;
    }
    if (this.svService) await this.svUpdate(this.myD, true);
  }

  /** Rien à montrer : la 3D est ou reste à l'écran, et on le dit une seule fois. */
  private svNone(reason: string) {
    this.svReason = reason;
    if (this.svTold) return;
    this.svTold = true;
    this.onSvGap?.(true);
  }

  /** Vérifie une clé comme la vue s'en servira : chargement de Google Maps puis recherche d'une photo à Nancy. */
  async testKey(key: string): Promise<{ ok: boolean; text: string }> {
    if (mapsPromise && mapsKey !== key) return { ok: false, text: 'Recharge la page pour tester une autre clé.' };
    this.watchKey();
    try {
      await loadGoogleMaps(key);
      await google.maps.importLibrary('streetView');
      const find = new google.maps.StreetViewService().getPanorama({ location: { lat: 48.6921, lng: 6.1844 }, radius: 200 });
      let none = false;
      await within(find, 10000).catch((e) => { if (svCode(e) === 'ZERO_RESULTS') none = true; else throw e; });
      await new Promise((r) => setTimeout(r, 1500)); // le refus de la clé arrive parfois juste après
      if (this.svKeyBad) return { ok: false, text: this.svReason };
      return { ok: true, text: none ? 'Clé acceptée, mais sans photo à l’endroit du test.' : 'Clé acceptée : Google trouve bien les photos.' };
    } catch (e) {
      if (this.svKeyBad) return { ok: false, text: this.svReason };
      const code = svCode(e);
      return { ok: false, text: code === 'REQUEST_DENIED' ? 'Clé refusée : active « Maps JavaScript API » dans Google Cloud et autorise ce site.' : `Test impossible : ${(e as Error).message || code}` };
    }
  }

  private keyRejected(reason = 'Google a refusé la clé (facturation ou « Maps JavaScript API » non activée, ou site non autorisé).') {
    this.svReason = reason;
    if (this.svKeyBad) return;
    this.svKeyBad = true;
    this.onSvGap?.(true, true);
    this.applyView();
  }

  /** Bouton « Réessayer » : cherche tout de suite, la 3D reste affichée pendant ce temps. Renvoie ce qu'il faut dire. */
  async retryStreetView(): Promise<string> {
    if (this.svKeyBad) return `${this.svReason} Recharge la page une fois la clé corrigée.`;
    this.svTold = true; // la réponse est affichée ici, pas deux fois
    if (!this.svService) await this.svInit(); else await this.svUpdate(this.myD, true);
    if (!this.svGap) return 'Retour sur Street View';
    const near = await this.nearestPhoto();
    return near ? `${this.svReason}. La plus proche est à ${near} m.` : this.svReason || 'Recherche en cours…';
  }

  /** Distance (m) de la photo la plus proche dans un rayon de 1 km, pour expliquer une absence. */
  private async nearestPhoto() {
    if (!this.route || !this.svService || this.svKeyBad) return 0;
    const p = positionAt(this.route, this.myD);
    try {
      const { data } = await within(this.svService.getPanorama({ location: { lat: p.lat, lng: p.lon }, radius: 1000, preference: google.maps.StreetViewPreference.NEAREST }), 8000);
      const l = data.location?.latLng;
      return l ? Math.round(haversine(p, { lat: l.lat(), lon: l.lng() })) : 0;
    } catch { return 0; }
  }

  private async svUpdate(d: number, force = false) {
    if (!this.route || !this.svService || this.svBusy || !this.svWanted) return;
    const now = performance.now();
    const front = this.svGap ? undefined : this.reel.front;
    // dernière photo trop loin derrière (forêt, chemin, col…) : la 3D prend le relais
    if (front && (d - front.d > 70 || front.d - d > 90)) {
      this.svGap = true;
      if (d > front.d) this.svNone(this.svReason || 'Aucune photo Street View récente sur ce tronçon'); // sinon : remise à zéro, rien à annoncer
      await this.applyView();
      return;
    }
    if (front) { this.svAhead(d); return; }
    const target = Math.min(this.route.lengthM, d + 6);
    if (!force && (now - this.svLastT < 2000 || Math.abs(d - this.svMissD) < 5)) return; // rien de neuf ici : on attend d'avoir avancé
    this.svLastT = now;
    this.svBusy = true;
    const route = this.route;
    const stale = () => route !== this.route || !this.svWanted || !this.visible || this.suspended;
    try {
      const shot = await this.findShot(target);
      if (stale()) return; // le parcours ou la vue a changé pendant la recherche
      this.reel.reset();
      this.svPrep = true;
      this.svEl.classList.remove('hidden');
      const ready = await this.reel.prepare(shot, this.svHeadingAt(shot.d));
      if (stale() || this.svKeyBad) return;
      if (!ready) throw new Error('photo non chargée');
      this.svReason = '';
      this.svMissD = -1e9;
      this.reel.show(this.myD);
      this.svGap = false;
      this.svNextD = 0;
      if (this.svTold) this.onSvGap?.(false);
      this.svTold = false;
    } catch (e) {
      if (route !== this.route) return;
      if (this.svFailed(e)) this.svMissD = d;
      if (!this.svKeyBad) this.svNone(this.svReason);
    } finally {
      this.svPrep = false;
      this.svBusy = false;
      const v = this.effectiveView;
      if (v !== this.applied || (v !== 'streetview' && !this.svEl.classList.contains('hidden'))) await this.applyView();
    }
  }

  /** Note la raison d'un échec. Vrai s'il n'y a simplement pas de photo à cet endroit. */
  private svFailed(e: unknown) {
    const code = svCode(e);
    if (code === 'REQUEST_DENIED') { this.keyRejected('Google a refusé la recherche Street View (REQUEST_DENIED) : clé non autorisée pour ce site ou API non activée.'); return false; }
    const none = code === 'ZERO_RESULTS';
    this.svReason = none ? 'Aucune photo Street View à moins de 60 m de la route ici' : `Erreur Google : ${String((e as Error)?.message ?? e).slice(0, 140)}`;
    return none;
  }

  /** En roulant : prépare les photos suivantes, assez loin devant pour qu'elles soient prêtes en y arrivant. */
  private async svAhead(d: number) {
    const v = this.speed, last = this.reel.last, route = this.route!;
    const now = performance.now();
    if (!last || (v < 0.5 && last !== this.reel.front) || !this.reel.free || now - this.svLastT < 200) return;
    // à l'arrêt, une seule photo d'avance ; en roulant, une tous les 9 m au minimum, plus espacées quand on roule vite
    const target = Math.max(this.svNextD, last.d + Math.max(9, v * 1.2), d + v * this.svPrepS);
    if (target > route.lengthM || target > d + 40 + v * this.svPrepS) return;
    this.svLastT = now;
    this.svBusy = true;
    try {
      const shot = await this.findShot(target);
      if (route !== this.route || this.svGap || this.reel.last !== last) return;
      if (shot.id === last.id || shot.d < last.d + 5) { this.svNextD = target + 8; return; } // photos plus espacées ici
      this.svReason = '';
      this.svNextD = 0;
      const t0 = performance.now();
      void this.reel.prepare(shot, this.svHeadingAt(shot.d)).then((ok) => {
        if (ok) this.svPrepS += (Math.min(5, (performance.now() - t0) / 1000 + 0.3) - this.svPrepS) * 0.3;
      });
    } catch (e) {
      if (route !== this.route) return;
      if (this.svFailed(e)) this.svNextD = target + 8;
    } finally {
      this.svBusy = false;
    }
  }

  /** Photo la plus proche d'un point du parcours, de préférence prise par Google (pas les photosphères de particuliers). */
  private async findShot(target: number): Promise<Shot> {
    const p = positionAt(this.route!, target);
    const base = { location: { lat: p.lat, lng: p.lon }, radius: 60, preference: google.maps.StreetViewPreference.NEAREST };
    const official = (google.maps as unknown as { StreetViewSource?: { GOOGLE?: string } }).StreetViewSource?.GOOGLE;
    const ask = async (req: object) => (await within(this.svService!.getPanorama(req as google.maps.StreetViewLocationRequest), 8000)).data;
    let data: google.maps.StreetViewPanoramaData;
    try {
      data = await ask(official ? { ...base, sources: [official] } : base);
    } catch (e) {
      if (svCode(e) !== 'ZERO_RESULTS') throw e;
      data = await ask(base);
    }
    const loc = data.location;
    if (!loc?.pano || !loc.latLng) throw new Error('ZERO_RESULTS');
    return { id: loc.pano, d: this.onRoute({ lat: loc.latLng.lat(), lon: loc.latLng.lng() }, target).d };
  }

  /** À appeler quand la carte redevient visible (changement d'onglet). */
  refresh() {
    this.map?.invalidateSize();
    if (this.route) this.drawProfile(this.myD);
  }

  private race = false;
  /** Course : la route est fermée, personne n'arrive en face. */
  private friends = false;
  /** sortie de groupe : personne en face, et la caméra garde les autres à l'image */
  setFriends(on: boolean) { this.friends = on; if (this.world) this.world.friends = on; }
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

// Défilement des photos Street View : les suivantes se chargent dessous, puis chacune s'efface en fondu.

export interface Shot {
  id: string;
  /** endroit de la photo sur le parcours (m) */
  d: number;
}

interface Layer {
  el: HTMLElement;
  pano: google.maps.StreetViewPanorama;
  shot?: Shot;
  heading: number;
  sent: number;
  /** position du cycliste quand la photo est apparue : l'image avance à partir de là */
  from: number;
  ready: boolean;
}

/** panneaux empilés : la photo visible et deux qui se préparent (Google facture chaque création) */
const PANELS = 3;
/** distance (m) du décor qui donne l'impression d'avancer quand on agrandit la photo */
const DEPTH = 30;
const MAX_ADVANCE = 1.7;
/** cadrage des photos, repris par le grain de la route dessiné par-dessus */
export const SV_ZOOM = 0.6;
export const SV_PITCH = -2;
const TILE = /streetviewpixels|\/v1\/tile|\/cbk\b|\/kh\b.*pano/i;
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class StreetReel {
  private layers: Layer[] = [];
  private top?: Layer;
  /** photo précédente, en train de s'effacer */
  private old?: Layer;
  /** photos suivantes, dans l'ordre du parcours */
  private queue: Layer[] = [];
  /** avancement du fondu (1 : terminé) */
  private fade = 1;
  private lastTile = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private host: HTMLElement) {
    // Google ne prévient pas quand une photo est dessinée : on guette la fin des téléchargements d'images
    try {
      new PerformanceObserver((l) => {
        if (l.getEntries().some((e) => TILE.test(e.name))) this.lastTile = performance.now();
      }).observe({ type: 'resource' });
    } catch { /* non pris en charge : on attend une durée fixe */ }
  }

  get front() { return this.top?.shot; }
  /** dernière photo prévue : la suivante se cherche au-delà */
  get last() { return this.queue[this.queue.length - 1]?.shot ?? this.front; }
  /** reste-t-il un panneau libre pour préparer une photo ? */
  get free() { return this.layers.length < PANELS || this.layers.some((l) => this.idle(l)); }
  private idle(l: Layer) { return l !== this.top && l !== this.old && !this.queue.includes(l); }

  /** Nouveau parcours ou coupure : les panneaux sont gardés, car Google facture chaque création. */
  reset() {
    for (const l of this.layers) l.shot = undefined;
    this.top = this.old = undefined;
    this.queue = [];
    this.fade = 1;
    this.paint();
  }

  private create(): Layer {
    const el = document.createElement('div');
    el.className = 'sv-layer';
    const box = document.createElement('div');
    box.style.cssText = 'width:100%;height:100%';
    el.append(box);
    this.host.prepend(el);
    const pano = new google.maps.StreetViewPanorama(box, {
      disableDefaultUI: true, addressControl: false, linksControl: false, panControl: false, zoomControl: false,
      fullscreenControl: false, motionTracking: false, motionTrackingControl: false, clickToGo: false,
      showRoadLabels: false, scrollwheel: false, disableDoubleClickZoom: true, imageDateControl: false,
      visible: true,
    });
    const l: Layer = { el, pano, heading: 0, sent: NaN, from: Infinity, ready: false };
    this.layers.push(l);
    return l;
  }

  /** Charge une photo sous celle qu'on voit. Vrai quand elle est prête à être montrée. */
  async prepare(shot: Shot, heading: number) {
    const l = this.layers.find((x) => this.idle(x)) ?? this.create();
    l.shot = shot;
    l.heading = heading;
    l.sent = NaN;
    l.from = Infinity;
    l.ready = false;
    this.queue.push(l);
    this.paint();
    const t0 = performance.now();
    l.pano.setPano(shot.id);
    this.aim(l);
    l.pano.setZoom(SV_ZOOM);
    for (;;) {
      await wait(80);
      if (l.shot !== shot) return false; // parcours changé entre-temps
      const now = performance.now(), t = now - t0;
      // images reçues puis plus rien : la photo est nette ; sinon durée fixe, et jamais plus de 6 s
      if (this.lastTile > t0 ? t > 900 && (now - this.lastTile > 350 || t > 6000) : t > 2500) { l.ready = true; return true; }
    }
  }

  /** Révèle la prochaine photo prête, quand le cycliste arrive à l'endroit où elle a été prise. */
  private advance(d: number, speed: number) {
    const due = (l?: Layer) => !!l?.ready && d >= l.shot!.d - speed * 0.3;
    while (this.queue.length > 1 && due(this.queue[1])) this.queue.shift()!.shot = undefined; // déjà dépassée
    if (due(this.queue[0])) this.show(d);
  }

  /** Révèle tout de suite la photo préparée. */
  show(d: number) {
    const next = this.queue[0];
    if (!next?.ready) return;
    this.queue.shift();
    next.from = d;
    this.old = this.top;
    this.top = next;
    this.fade = this.old ? 0 : 1; // sans photo précédente, rien à fondre
    this.paint();
  }

  /** À chaque image : l'avancée, le virage et le fondu. */
  frame(dt: number, d: number, heading: number, speed: number) {
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + dt / Math.max(0.35, 0.7 - speed * 0.03));
      if (this.fade === 1) { if (this.old) this.old.shot = undefined; this.old = undefined; }
    } else this.advance(d, speed);
    for (const l of [this.top, this.old]) {
      if (!l?.shot) continue;
      l.heading = (l.heading + turn(l.heading, heading) * Math.min(1, dt * 2.5) + 360) % 360;
      this.aim(l);
      const far = this.calm.matches ? 0 : Math.max(0, d - l.from);
      l.el.style.setProperty('--advance', Math.min(MAX_ADVANCE, 1 + far / DEPTH).toFixed(4));
    }
    this.paint();
  }

  private aim(l: Layer) {
    if (Math.abs(turn(l.sent, l.heading)) < 0.15) return;
    l.sent = l.heading;
    l.pano.setPov({ heading: l.heading, pitch: SV_PITCH });
  }

  /** L'ancienne photo est au-dessus et s'efface ; la nouvelle, pleine, est juste dessous : on ne voit jamais de noir. */
  private paint() {
    for (const l of this.layers) {
      const o = l === this.old ? 1 - this.fade * this.fade * (3 - 2 * this.fade) : 1;
      l.el.style.zIndex = l === this.old ? '3' : l === this.top ? '2' : '1';
      l.el.style.opacity = String(o);
      if (l !== this.old && l !== this.top) l.el.style.setProperty('--advance', '1');
    }
  }
}

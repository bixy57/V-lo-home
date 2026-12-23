// Défilement des photos Street View : la suivante se charge dessous, puis la première s'efface en fondu.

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
}

const FADE_S = 0.7;
/** distance (m) du décor qui donne l'impression d'avancer quand on agrandit la photo */
const DEPTH = 55;
const MAX_ADVANCE = 1.55;
const TILE = /streetviewpixels|\/v1\/tile|\/cbk\b|\/kh\b.*pano/i;
const turn = (from: number, to: number) => ((to - from + 540) % 360) - 180;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class StreetReel {
  private top?: Layer;
  private under?: Layer;
  /** avancement du fondu (1 : terminé) */
  private fade = 1;
  private tiles = 0;
  private lastTile = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private host: HTMLElement) {
    // Google ne prévient pas quand une photo est dessinée : on guette la fin des téléchargements d'images
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (TILE.test(e.name)) { this.tiles++; this.lastTile = performance.now(); }
      }).observe({ type: 'resource' });
    } catch { /* non pris en charge : on attend une durée fixe */ }
  }

  get front() { return this.top?.shot; }

  /** Nouveau parcours : les panneaux sont gardés, car Google facture chaque création. */
  reset() {
    if (this.top) this.top.shot = undefined;
    if (this.under) this.under.shot = undefined;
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
    return { el, pano, heading: 0, sent: NaN, from: 0 };
  }

  /** Charge une photo sous celle qu'on voit. Vrai quand elle est prête à être montrée. */
  async prepare(shot: Shot, heading: number) {
    while (this.fade < 1) { await wait(50); if (document.hidden) this.fade = 1; }
    const l = (this.under ??= this.create());
    l.shot = shot;
    l.heading = heading;
    l.sent = NaN;
    l.from = Infinity;
    this.paint();
    this.tiles = 0;
    const t0 = performance.now();
    l.pano.setPano(shot.id);
    this.aim(l);
    l.pano.setZoom(0.6);
    for (;;) {
      await wait(100);
      if (l.shot !== shot) return false; // parcours changé entre-temps
      const t = performance.now() - t0;
      if (this.tiles ? t > 1000 && performance.now() - this.lastTile > 450 : t > 2500) return true;
      if (t > 6000) return true; // connexion lente : la photo est là, encore un peu floue
    }
  }

  /** Révèle la photo préparée. */
  show(d: number) {
    const next = this.under;
    if (!next?.shot) return;
    next.from = d;
    this.under = this.top;
    this.top = next;
    // sans photo précédente, rien à fondre
    this.fade = this.under?.shot ? 0 : 1;
    this.paint();
  }

  /** À chaque image : l'avancée, le virage et le fondu. */
  frame(dt: number, d: number, heading: number) {
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / FADE_S);
    const fading = this.fade < 1 ? this.under : undefined;
    for (const l of [this.top, fading]) {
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
    l.pano.setPov({ heading: l.heading, pitch: -2 });
  }

  /** Pendant le fondu, l'ancienne photo est au-dessus et s'efface : la nouvelle, pleine, ne laisse jamais voir de noir. */
  private paint() {
    const fading = this.fade < 1;
    if (this.top) { this.top.el.style.zIndex = fading ? '1' : '2'; this.top.el.style.opacity = '1'; }
    if (this.under) {
      this.under.el.style.zIndex = fading ? '2' : '1';
      this.under.el.style.opacity = fading ? String(1 - this.fade * this.fade * (3 - 2 * this.fade)) : '1';
      if (!fading) this.under.el.style.setProperty('--advance', '1');
    }
  }
}

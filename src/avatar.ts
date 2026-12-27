// Cycliste animé vu de dos, dessiné par-dessus Street View (ou sur une route dessinée sans clé Google).

export interface OtherRider {
  name: string;
  gapM: number; // > 0 : devant moi
}

const COLORS = ['#3ad07a', '#e6c229', '#c86bff', '#ff4f7b', '#2bb3ff'];

export interface Kit {
  base: string;
  stripe?: string;
  pattern?: 'band' | 'stripes' | 'halves' | 'chevron' | 'fade' | 'duo';
  helmet?: string;
  /** cadre du vélo ; `fade` : l'avant à cette couleur, l'arrière noir (« top » : le dessus du tube horizontal est noir aussi) */
  frame?: string;
  fade?: 'front' | 'top';
  /** bidons à bandes de couleur */
  bottles?: boolean;
  hair?: string;
  glove?: string;
  /** monture et verre des lunettes ; sans monture, un simple verre noir */
  rim?: string;
  lens?: string;
  /** court à pied, sur un tapis */
  run?: boolean;
}

export class RiderOverlay {
  private ctx: CanvasRenderingContext2D;
  private angle = 0;
  private last = performance.now();
  private travelled = 0;
  cadence = 0;
  speedKmh = 0;
  kit: Kit = { base: '#ff7a1a', stripe: 'rgba(255,255,255,.3)', pattern: 'band', helmet: '#f7f7f7' };
  drawRoad = true;
  /** faux quand le monde 3D s'affiche à la place */
  enabled = true;
  /** position verticale du sol (fraction de la hauteur), remontée quand un bandeau couvre le bas */
  groundFrac = 0.97;
  others: OtherRider[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    const loop = (now: number) => {
      this.frame(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private frame(dt: number) {
    const c = this.canvas;
    const dpr = devicePixelRatio;
    const w = c.clientWidth * dpr, h = c.clientHeight * dpr;
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (!this.enabled) { this.ctx.clearRect(0, 0, w, h); return; }
    this.angle += (this.cadence / 60) * 2 * Math.PI * dt;
    this.travelled += (this.speedKmh / 3.6) * dt;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    const horizon = h * 0.45;
    if (this.drawRoad) this.road(w, h, horizon);

    const ground = h * this.groundFrac;
    const base = (h / 520) * (0.6 + 0.4 * this.groundFrac); // échelle du cycliste au premier plan
    // Les autres cyclistes devant moi : plus petits et plus proches de l'horizon avec la distance.
    const ahead = this.others.filter((o) => o.gapM > 2 && o.gapM < 300).sort((a, b) => b.gapM - a.gapM);
    ahead.forEach((o, i) => {
      const k = 15 / (15 + o.gapM);
      const y = horizon + (ground - horizon) * k;
      const lane = (i % 2 ? 1 : -1) * w * (0.17 - 0.05 * k);
      this.rider(w / 2 + lane, y, base * k, this.angle * 0.97 + i, { base: COLORS[i % COLORS.length], stripe: 'rgba(255,255,255,.3)', pattern: 'band' }, o.name.split(' · ')[0]);
    });
    this.rider(w / 2, ground, base, this.angle, this.kit);
    const behind = this.others.filter((o) => o.gapM <= 2).length;
    if (behind) {
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.font = `${12 * dpr}px system-ui`;
      ctx.fillText(`${behind} derrière toi`, 8 * dpr, h - 10 * dpr);
    }
  }

  private road(w: number, h: number, horizon: number) {
    const ctx = this.ctx;
    let g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, '#5ea3e0'); g.addColorStop(1, '#cfe6f7');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, horizon);
    g = ctx.createLinearGradient(0, horizon, 0, h);
    g.addColorStop(0, '#7aa35a'); g.addColorStop(1, '#4f7a37');
    ctx.fillStyle = g; ctx.fillRect(0, horizon, w, h - horizon);
    ctx.fillStyle = '#555c63';
    ctx.beginPath();
    ctx.moveTo(w * 0.47, horizon); ctx.lineTo(w * 0.53, horizon);
    ctx.lineTo(w * 0.95, h); ctx.lineTo(w * 0.05, h); ctx.fill();
    // pointillés qui défilent avec la vitesse
    ctx.fillStyle = '#f1f1f1';
    for (let i = 0; i < 14; i++) {
      const z = ((i * 4 - (this.travelled % 4)) + 56) % 56 + 1; // distance en m
      const k0 = 3 / (3 + z), k1 = 3 / (3 + z + 1.5);
      const y0 = horizon + (h - horizon) * k0, y1 = horizon + (h - horizon) * k1;
      const hw0 = w * 0.006 * (k0 * 4), hw1 = w * 0.006 * (k1 * 4);
      ctx.beginPath();
      ctx.moveTo(w / 2 - hw0, y0); ctx.lineTo(w / 2 + hw0, y0);
      ctx.lineTo(w / 2 + hw1, y1); ctx.lineTo(w / 2 - hw1, y1); ctx.fill();
    }
  }

  /** Cycliste vu de dos. (cx, ground) = point de contact de la roue arrière. */
  private rider(cx: number, ground: number, s: number, a: number, kit: Kit, label?: string) {
    const jersey = kit.base;
    const ctx = this.ctx;
    const sway = Math.sin(a) * 1.6 * s;
    ctx.save();
    ctx.translate(cx, ground);
    ctx.rotate(Math.sin(a) * 0.025);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // ombre
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(0, 0, 34 * s, 6 * s, 0, 0, 2 * Math.PI); ctx.fill();

    // roue arrière (vue de dos : fine et haute)
    ctx.fillStyle = '#1b1b1b';
    roundRect(ctx, -4 * s, -72 * s, 8 * s, 72 * s, 4 * s); ctx.fill();
    ctx.fillStyle = '#8a8f96';
    ctx.fillRect(-1.2 * s, -66 * s, 2.4 * s, 60 * s);

    const hipY = -100 * s, crankY = -36 * s;
    const leg = (side: -1 | 1, phase: number) => {
      const hx = side * 9 * s + sway, hy = hipY;
      const fx = side * 10 * s, fy = crankY + Math.sin(phase) * 17 * s;
      const dx = fx - hx, dy = fy - hy, dist = Math.hypot(dx, dy);
      const L = 37 * s;
      const bend = Math.sqrt(Math.max(0, L * L - (dist / 2) ** 2));
      const kx = (hx + fx) / 2 + side * bend * 0.3, ky = (hy + fy) / 2 - bend * 0.35;
      ctx.strokeStyle = '#d9a37e'; ctx.lineWidth = 9 * s; // mollet
      ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.strokeStyle = '#1e2329'; ctx.lineWidth = 14 * s; // cuissard
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.stroke();
      ctx.strokeStyle = '#f4f4f4'; ctx.lineWidth = 8 * s; // chaussure
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy + 5 * s); ctx.stroke();
    };
    // la jambe la plus basse passe devant
    const lp = a, rp = a + Math.PI;
    if (Math.sin(lp) > Math.sin(rp)) { leg(1, rp); leg(-1, lp); } else { leg(-1, lp); leg(1, rp); }

    // selle
    ctx.fillStyle = '#111';
    roundRect(ctx, -8 * s, hipY + 2 * s, 16 * s, 6 * s, 3 * s); ctx.fill();

    // bras vers le cintre
    ctx.strokeStyle = '#d9a37e'; ctx.lineWidth = 7 * s;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 22 * s + sway, hipY - 40 * s);
      ctx.lineTo(side * 27 * s + sway * 0.5, hipY - 14 * s);
      ctx.stroke();
    }

    // dos (maillot)
    ctx.fillStyle = jersey;
    ctx.beginPath();
    ctx.moveTo(-15 * s + sway, hipY + 2 * s);
    ctx.lineTo(15 * s + sway, hipY + 2 * s);
    ctx.lineTo(24 * s + sway, hipY - 42 * s);
    ctx.quadraticCurveTo(sway, hipY - 52 * s, -24 * s + sway, hipY - 42 * s);
    ctx.closePath(); ctx.fill();
    // motif du maillot, découpé dans la forme du dos
    ctx.save();
    ctx.clip();
    ctx.fillStyle = kit.stripe ?? 'rgba(255,255,255,.25)';
    const x0 = -26 * s + sway, top = hipY - 54 * s;
    if (kit.pattern === 'stripes') for (let k = 0; k < 4; k++) ctx.fillRect(x0, top + 8 * s + k * 13 * s, 52 * s, 5 * s);
    else if (kit.pattern === 'halves') ctx.fillRect(x0, hipY - 22 * s, 52 * s, 26 * s);
    else if (kit.pattern === 'fade' || kit.pattern === 'duo') {
      const across = kit.pattern === 'duo', g = across ? ctx.createLinearGradient(x0, 0, x0 + 52 * s, 0) : ctx.createLinearGradient(0, hipY - 34 * s, 0, hipY - 6 * s);
      g.addColorStop(across ? 0.3 : 0, across ? kit.stripe! : kit.base); g.addColorStop(across ? 0.7 : 1, across ? kit.base : kit.stripe!);
      ctx.fillStyle = g; ctx.fillRect(x0, top, 52 * s, 60 * s);
    } else if (kit.pattern === 'chevron') {
      ctx.beginPath();
      ctx.moveTo(x0, hipY - 40 * s); ctx.lineTo(sway, hipY - 22 * s); ctx.lineTo(26 * s + sway, hipY - 40 * s);
      ctx.lineTo(26 * s + sway, hipY - 30 * s); ctx.lineTo(sway, hipY - 12 * s); ctx.lineTo(x0, hipY - 30 * s); ctx.fill();
    } else ctx.fillRect(x0, hipY - 14 * s, 52 * s, 5 * s);
    ctx.restore();

    // casque
    ctx.fillStyle = kit.helmet ?? '#f7f7f7';
    ctx.beginPath(); ctx.ellipse(sway, hipY - 54 * s, 12 * s, 10 * s, 0, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = jersey;
    ctx.fillRect(-2 * s + sway, hipY - 64 * s, 4 * s, 18 * s);
    ctx.restore();

    if (label) {
      const fs = Math.max(10, 13 * devicePixelRatio);
      ctx.font = `600 ${fs}px system-ui`;
      const tw = ctx.measureText(label).width;
      const y = ground - 170 * s - 4;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      roundRect(ctx, cx - tw / 2 - 6, y - fs, tw + 12, fs + 6, 6); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, cx - tw / 2, y);
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

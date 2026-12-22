// Petits graphiques sur canvas (sans bibliothèque) pour l'historique et les bilans.
import type { Ride } from './storage';
import type { DayLoad } from './fitness';
import { CurvePoint, durLabel, ZONES } from './analysis';

function setup(c: HTMLCanvasElement) {
  const dpr = devicePixelRatio || 1;
  const w = (c.width = Math.max(1, c.clientWidth) * dpr), h = (c.height = Math.max(1, c.clientHeight) * dpr);
  const x = c.getContext('2d')!;
  x.clearRect(0, 0, w, h);
  x.font = `${12 * dpr}px Barlow, sans-serif`;
  return { x, w, h, dpr };
}

/** Forme (bleu), fatigue (jaune) et fraîcheur (barres) sur la période. */
export function drawPmc(c: HTMLCanvasElement, s: DayLoad[]) {
  if (!c.clientWidth || s.length < 2) return;
  const { x, w, h, dpr } = setup(c);
  const pad = 18 * dpr, H = h - pad;
  const max = Math.max(20, ...s.map((d) => Math.max(d.ctl, d.atl))) * 1.1;
  const tMax = Math.max(15, ...s.map((d) => Math.abs(d.tsb)));
  const X = (i: number) => (i / (s.length - 1)) * w;
  const mid = H * 0.78; // ligne zéro de la fraîcheur
  s.forEach((d, i) => {
    const bh = (d.tsb / tMax) * H * 0.2;
    x.fillStyle = d.tsb >= 0 ? 'rgba(58,208,122,.35)' : 'rgba(229,72,77,.3)';
    x.fillRect(X(i) - 1 * dpr, Math.min(mid, mid - bh), Math.max(1, w / s.length - 1), Math.abs(bh));
  });
  // charge du jour (petits traits)
  s.forEach((d, i) => { if (d.tss) { x.fillStyle = 'rgba(139,149,156,.45)'; const th = Math.min(H * 0.4, (d.tss / 300) * H * 0.4); x.fillRect(X(i) - dpr, H - th, 2 * dpr, th); } });
  const line = (k: 'ctl' | 'atl', col: string) => { x.beginPath(); s.forEach((d, i) => { const y = H - (d[k] / max) * H; i ? x.lineTo(X(i), y) : x.moveTo(X(i), y); }); x.strokeStyle = col; x.lineWidth = 2 * dpr; x.stroke(); };
  line('atl', '#e6c229'); line('ctl', '#4b9bff');
  // repères de mois
  x.fillStyle = '#8b959c';
  s.forEach((d, i) => { if (d.date.endsWith('-01')) { x.fillRect(X(i), 0, dpr, H); x.fillText(new Date(d.date).toLocaleDateString('fr-FR', { month: 'short' }), X(i) + 3 * dpr, h - 4 * dpr); } });
}

/** Courbe de puissance (échelle logarithmique des durées). */
export function drawCurve(c: HTMLCanvasElement, lines: { pts: CurvePoint[]; color: string }[]) {
  if (!c.clientWidth) return;
  const { x, w, h, dpr } = setup(c);
  const pad = 16 * dpr, H = h - pad, L = 30 * dpr;
  const all = lines.flatMap((l) => l.pts.filter((p) => p.w > 0));
  if (!all.length) { x.fillStyle = '#8b959c'; x.fillText('Pas encore de données', L, H / 2); return; }
  const max = Math.max(...all.map((p) => p.w)) * 1.08;
  const s0 = Math.log(5), s1 = Math.log(3600);
  const X = (s: number) => L + ((Math.log(s) - s0) / (s1 - s0)) * (w - L - 6 * dpr);
  const Y = (v: number) => H - (v / max) * (H - 6 * dpr);
  x.fillStyle = '#8b959c'; x.strokeStyle = 'rgba(139,149,156,.25)'; x.lineWidth = dpr;
  for (const s of [5, 60, 300, 1200, 3600]) { x.beginPath(); x.moveTo(X(s), 0); x.lineTo(X(s), H); x.stroke(); x.fillText(durLabel(s), X(s) - 8 * dpr, h - 3 * dpr); }
  for (let v = 100; v < max; v += max > 700 ? 200 : 100) { x.beginPath(); x.moveTo(L, Y(v)); x.lineTo(w, Y(v)); x.stroke(); x.fillText(String(v), 2 * dpr, Y(v) + 3 * dpr); }
  for (const l of lines) {
    const pts = l.pts.filter((p) => p.w > 0);
    x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(X(p.s), Y(p.w)) : x.moveTo(X(p.s), Y(p.w))));
    x.strokeStyle = l.color; x.lineWidth = 2.2 * dpr; x.stroke();
    x.fillStyle = l.color; pts.forEach((p) => { x.beginPath(); x.arc(X(p.s), Y(p.w), 2.5 * dpr, 0, 7); x.fill(); });
  }
}

/** Barres simples (volume par semaine). */
export function drawBars(c: HTMLCanvasElement, vals: number[], labels: string[], fmt: (v: number) => string, highlightLast = true) {
  if (!c.clientWidth) return;
  const { x, w, h, dpr } = setup(c);
  const pad = 14 * dpr, top = 12 * dpr, H = h - pad - top;
  const max = Math.max(1, ...vals);
  const bw = w / vals.length;
  vals.forEach((v, i) => {
    const bh = (v / max) * H;
    x.fillStyle = highlightLast && i === vals.length - 1 ? '#ffc914' : '#4b9bff';
    x.fillRect(i * bw + bw * 0.15, top + H - bh, bw * 0.7, bh);
    x.fillStyle = '#cfd6de';
    if (v > 0) x.fillText(fmt(v).replace('.', ','), i * bw + bw * 0.15, top + H - bh - 3 * dpr);
    x.fillStyle = '#8b959c';
    x.fillText(labels[i], i * bw + bw * 0.15, h - 2 * dpr);
  });
}

/** Graphique d'une sortie : puissance lissée colorée par zone, FC, relief. */
export function drawRide(c: HTMLCanvasElement, r: Ride, ftp: number) {
  if (!c.clientWidth || r.samples.length < 2) return;
  const { x, w, h, dpr } = setup(c);
  const S = r.samples, n = S.length;
  const f = r.ftp || ftp;
  // relief
  const eles = S.map((p) => p.ele).filter((e): e is number => e !== undefined);
  if (eles.length > 10) {
    const lo = Math.min(...eles), hi = Math.max(...eles, lo + 20);
    x.beginPath(); x.moveTo(0, h);
    S.forEach((p, i) => x.lineTo((i / (n - 1)) * w, h - ((((p.ele ?? lo) - lo) / (hi - lo)) * h * 0.35)));
    x.lineTo(w, h); x.closePath(); x.fillStyle = 'rgba(255,255,255,.08)'; x.fill();
  }
  // puissance lissée 10 s, par colonnes colorées selon la zone
  const cols = Math.min(n, Math.floor(w / dpr));
  const per = n / cols;
  const pmax = Math.max(f * 1.6, ...S.map((p) => p.power ?? 0)) ;
  for (let col = 0; col < cols; col++) {
    let sum = 0, k = 0;
    for (let i = Math.floor(col * per); i < Math.min(n, Math.floor((col + 1) * per) + 5); i++) { sum += S[i].power ?? 0; k++; }
    const p = sum / Math.max(1, k);
    const z = ZONES.find((zz) => p / f <= zz.max) ?? ZONES[5];
    x.fillStyle = z.color;
    const bh = (p / pmax) * h * 0.9;
    x.fillRect(col * (w / cols), h - bh, Math.ceil(w / cols), bh);
  }
  // FTP
  x.strokeStyle = 'rgba(255,255,255,.5)'; x.setLineDash([4 * dpr, 4 * dpr]); x.lineWidth = dpr;
  const yf = h - (f / pmax) * h * 0.9; x.beginPath(); x.moveTo(0, yf); x.lineTo(w, yf); x.stroke(); x.setLineDash([]);
  x.fillStyle = 'rgba(255,255,255,.7)'; x.fillText(`FTP ${f} W`, 4 * dpr, yf - 3 * dpr);
  // FC
  const hrs = S.map((p) => p.hr ?? 0);
  if (hrs.some((v) => v > 0)) {
    const hmax = Math.max(...hrs) * 1.05, hmin = Math.min(...hrs.filter((v) => v > 0)) * 0.9;
    x.beginPath(); let started = false;
    S.forEach((p, i) => { if (!p.hr) return; const y = h - ((p.hr - hmin) / (hmax - hmin)) * h * 0.9; const X = (i / (n - 1)) * w; started ? x.lineTo(X, y) : (x.moveTo(X, y), (started = true)); });
    x.strokeStyle = '#ff4d6d'; x.lineWidth = 1.5 * dpr; x.stroke();
  }
}

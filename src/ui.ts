// Petits outils d'interface partagés.
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const ico = (name: string) => `<svg class="i"><use href="#i-${name}"/></svg>`;
export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const show = (id: string, on: boolean) => $(id).classList.toggle('hidden', !on);

let timer = 0;
/** Message bref, visible sur toutes les pages. */
export function toast(html: string, pr = false) {
  const t = $('toast');
  t.innerHTML = html;
  t.className = `toast${pr ? ' pr' : ''}`;
  clearTimeout(timer);
  timer = window.setTimeout(() => t.classList.add('hidden'), html.length > 90 ? 8000 : 3500);
  t.onclick = () => t.classList.add('hidden');
}

/** Couleur d'une pente (%). */
export const gradeColor = (g: number) => (g > 8 ? '#ff4d55' : g > 5 ? '#ff8a2b' : g > 2 ? '#f2d02c' : g > -2 ? '#4fcf86' : '#6db8ff');

/** Profil d'altitude coloré selon la pente. */
export function drawElevation(c: HTMLCanvasElement, route: { points: { d: number; ele: number }[]; lengthM: number }) {
  const dpr = devicePixelRatio || 1, w = (c.width = c.clientWidth * dpr), h = (c.height = c.clientHeight * dpr);
  if (!w) return;
  const x = c.getContext('2d')!, pts = route.points, n = 90;
  const ele = (d: number) => {
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
    const a = pts[lo], b = pts[hi];
    return a.ele + (b.ele - a.ele) * (b.d > a.d ? (d - a.d) / (b.d - a.d) : 0);
  };
  const es = Array.from({ length: n + 1 }, (_, i) => ele((i / n) * route.lengthM));
  // au moins 60 m d'échelle : un parcours plat doit avoir l'air plat
  const min = Math.min(...es), span = Math.max(60, Math.max(...es) - min);
  const y = (e: number) => h * 0.94 - ((e - min) / span) * h * 0.86;
  for (let i = 0; i < n; i++) {
    x.fillStyle = gradeColor(((es[i + 1] - es[i]) / (route.lengthM / n)) * 100);
    x.beginPath(); x.moveTo((i / n) * w, h); x.lineTo((i / n) * w, y(es[i])); x.lineTo(((i + 1) / n) * w + 1, y(es[i + 1])); x.lineTo(((i + 1) / n) * w + 1, h); x.fill();
  }
}

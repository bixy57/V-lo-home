// Segments chronométrés détectés automatiquement sur chaque parcours : montées et sprints.
import { Route, positionAt } from './route';

export interface Segment {
  id: string;
  kind: 'climb' | 'sprint';
  name: string;
  startM: number;
  endM: number;
  avgGrade: number;
}

/** Clé stable d'un parcours (nom + longueur arrondie), pour les records et classements. */
export const routeKey = (r: Route) => `${r.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-')}-${Math.round((r.base ?? r).lengthM / 100)}`;

export function detectSegments(route: Route): Segment[] {
  // parti de chez moi : les segments restent ceux du parcours d'origine, décalés d'autant
  if (route.base) { const off = route.lengthM - route.base.lengthM; return detectSegments(route.base).map((s) => ({ ...s, startM: s.startM + off, endM: s.endM + off })); }
  const step = 50;
  const n = Math.floor(route.lengthM / step);
  const ele = Array.from({ length: n + 1 }, (_, i) => positionAt(route, i * step).ele);
  const grade = (a: number, b: number) => ((ele[b] - ele[a]) / ((b - a) * step)) * 100;
  const segs: Segment[] = [];

  // Montées : portions d'au moins 500 m à plus de 3 % de moyenne, prolongées tant que ça monte
  let i = 0, c = 0;
  while (i < n - 10) {
    if (grade(i, i + 10) >= 3) {
      let j = i + 10;
      while (j < n && grade(j - 4, j) > 1.5) j++;
      while (j - i > 10 && grade(j - 2, j) < 2) j--;
      const g = grade(i, j);
      if ((j - i) * step >= 500 && g >= 3) {
        c++;
        const km = ((j - i) * step) / 1000;
        segs.push({ id: `c${c}`, kind: 'climb', name: `Montée ${c} · ${km.toFixed(1)} km à ${g.toFixed(1)} %`, startM: i * step, endM: j * step, avgGrade: g });
      }
      i = j;
    } else i++;
  }

  // Sprints : 300 m assez plats, un tous les ~8 km, hors montées
  let s = 0;
  for (let d = 1000; d + 300 < route.lengthM; d += 8000) {
    for (let k = 0; k < 20 && d + 300 < route.lengthM; k++, d += 200) {
      const a = Math.floor(d / step), b = Math.floor((d + 300) / step);
      const inClimb = segs.some((x) => x.kind === 'climb' && d + 300 > x.startM && d < x.endM);
      if (!inClimb && Math.abs(grade(a, b)) < 2) {
        s++;
        segs.push({ id: `s${s}`, kind: 'sprint', name: `Sprint ${s} · 300 m`, startM: d, endM: d + 300, avgGrade: grade(a, b) });
        break;
      }
    }
  }
  return segs.sort((a, b) => a.startM - b.startM);
}

// ---- Records personnels ----
const prKey = (rk: string, seg: string) => `pr:${rk}:${seg}`;
export const getPR = (rk: string, seg: string) => Number(localStorage.getItem(prKey(rk, seg))) || null;
export function savePR(rk: string, seg: string, t: number) {
  const old = getPR(rk, seg);
  if (!old || t < old) { localStorage.setItem(prKey(rk, seg), String(t)); return true; }
  return false;
}

/** Suivi du segment en cours pendant la sortie. */
export class SegmentTracker {
  current: { seg: Segment; startT: number } | null = null;
  done = 0;
  prs = 0;
  segs: Segment[];
  rk: string;
  constructor(segs: Segment[], rk: string) { this.segs = segs; this.rk = rk; }

  /** Renvoie le résultat quand un segment se termine. */
  update(d: number, t: number): { seg: Segment; time: number; pr: number | null; isPR: boolean } | null {
    if (!this.current) {
      const seg = this.segs.find((s) => d >= s.startM && d < s.startM + 40);
      if (seg) this.current = { seg, startT: t };
      return null;
    }
    if (d >= this.current.seg.endM) {
      const { seg, startT } = this.current;
      this.current = null;
      const time = Math.max(1, t - startT);
      const pr = getPR(this.rk, seg.id);
      const isPR = savePR(this.rk, seg.id, time);
      this.done++;
      if (isPR && pr) this.prs++;
      return { seg, time, pr, isPR };
    }
    return null;
  }
}

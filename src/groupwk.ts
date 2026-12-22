// Séance à plusieurs : la séance voyage avec le parcours du groupe, en % de la FTP. Chacun la fait à ses watts.
import { Workout, totalDuration } from './workout';
import type { Route, RoutePoint } from './route';
import { haversine } from './route';

export type PackedWorkout = { n: string; s: [string, number, number, number][] };

export const packWorkout = (w: Workout): PackedWorkout => ({ n: w.name.slice(0, 60), s: w.steps.map((x) => [x.label.slice(0, 40), Math.round(x.durationS), Math.round(x.from * 10) / 10, Math.round(x.to * 10) / 10]) });

/** Relit une séance reçue ; tout ce qui sort des bornes est refusé (les données viennent du réseau). */
export function unpackWorkout(p: unknown): Workout | null {
  const o = p as PackedWorkout | undefined;
  if (!o || typeof o.n !== 'string' || !Array.isArray(o.s) || !o.s.length || o.s.length > 400) return null;
  const steps = [];
  for (const x of o.s) {
    if (!Array.isArray(x)) return null;
    const [label, durationS, from, to] = x;
    if (typeof label !== 'string' || ![durationS, from, to].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    if (durationS <= 0 || durationS > 6 * 3600 || from < 0 || to < 0 || from > 250 || to > 250) return null;
    steps.push({ label, durationS, from, to });
  }
  return { id: 'group', name: o.n, steps };
}

/** Longueur de route qui suffit à toute la séance, même en roulant vite (40 km/h), sans dépasser 120 km. */
export const roadFor = (w: Workout) => Math.min(120_000, (totalDuration(w) / 3600) * 40_000);

/** Répète le parcours (demi-tour au bout si ce n'est pas une boucle) pour que la route ne finisse pas avant la séance. */
export function stretchRoute(r: Route, lengthM: number): Route {
  if (r.lengthM < 200 || r.lengthM >= lengthM) return r;
  const first = r.points[0], end = r.points[r.points.length - 1];
  const loop = haversine(first, end) < 150;
  const back = loop ? r.points : [...r.points].reverse();
  const points: RoutePoint[] = [...r.points];
  let d = end.d, climbM = r.climbM;
  for (let lap = 1; d < lengthM; lap++) {
    for (const p of lap % 2 ? back : r.points) {
      const prev = points[points.length - 1], step = haversine(prev, p);
      if (step < 0.5) continue;
      d += step;
      climbM += Math.max(0, p.ele - prev.ele);
      points.push({ ...p, d });
      if (d >= lengthM) break;
    }
  }
  return { ...r, points, lengthM: d, climbM: Math.round(climbM) };
}

// Forme à partir des sorties enregistrées : TSS par sortie, puis courbes de forme (CTL 42 j),
// fatigue (ATL 7 j) et fraîcheur (TSB = CTL − ATL), comme les logiciels d'entraînement classiques.
import type { Ride } from './storage';

/** Puissance normalisée (moyenne glissante 30 s à la puissance 4). */
export function rideNp(r: Ride) {
  const p = r.samples.map((x) => x.power ?? 0);
  if (p.length < 30) return r.avgPower;
  let sum = 0, acc = 0, n = 0;
  for (let i = 0; i < p.length; i++) { sum += p[i] - (i >= 30 ? p[i - 30] : 0); if (i >= 29) { acc += (sum / 30) ** 4; n++; } }
  return Math.round((acc / n) ** 0.25);
}

export function rideTss(r: Ride, ftp: number) {
  const f = r.ftp || ftp;
  const np = rideNp(r);
  return Math.round(((r.durationS * np * (np / f)) / (f * 3600)) * 100);
}

export interface DayLoad { date: string; tss: number; ctl: number; atl: number; tsb: number }

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Courbe de forme jour par jour sur `days` jours jusqu'à aujourd'hui (calculée sur 1 an pour la stabilité). */
export function pmc(rides: Ride[], ftp: number, days = 90): DayLoad[] {
  const byDay = new Map<string, number>();
  for (const r of rides) {
    const k = dayKey(new Date(r.startedAt));
    byDay.set(k, (byDay.get(k) ?? 0) + rideTss(r, ftp));
  }
  const out: DayLoad[] = [];
  let ctl = 0, atl = 0;
  const span = Math.max(days, 365);
  const today = new Date(); today.setHours(12, 0, 0, 0);
  for (let i = span; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 864e5);
    const k = dayKey(d);
    const tss = byDay.get(k) ?? 0;
    const tsb = ctl - atl; // la fraîcheur du jour se calcule avec la charge de la veille
    ctl += (tss - ctl) / 42;
    atl += (tss - atl) / 7;
    if (i <= days) out.push({ date: k, tss, ctl, atl, tsb });
  }
  return out;
}

/** Lecture simple de la fraîcheur. */
export function formLabel(tsb: number, ctl: number) {
  if (ctl < 5) return { label: 'Pas encore assez de sorties', tone: 'muted', tip: 'Roule quelques fois pour que la forme se calcule.' };
  if (tsb > 15) return { label: 'Très frais', tone: 'ok', tip: 'Idéal pour un test ou une course. À la longue, la forme baisse.' };
  if (tsb > 5) return { label: 'Frais', tone: 'ok', tip: 'Bon jour pour une séance dure.' };
  if (tsb > -10) return { label: 'Équilibré', tone: 'ok', tip: 'Tu peux suivre ton plan normalement.' };
  if (tsb > -25) return { label: 'Fatigué (productif)', tone: 'warn', tip: 'Tu progresses, mais garde une vraie récupération cette semaine.' };
  return { label: 'Très fatigué', tone: 'bad', tip: 'Risque de surmenage : privilégie le repos ou une récup facile.' };
}

export { dayKey };

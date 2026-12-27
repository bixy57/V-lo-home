// Export d'une sortie au format FIT (importable dans Garmin Connect, Strava, etc.).
import { Encoder, Profile, Utils } from '@garmin/fitsdk';
import type { Ride } from './storage';

const toSemicircles = (deg: number) => Math.round((deg * 2 ** 31) / 180);

export function rideToFit(ride: Ride): Uint8Array {
  const start = new Date(ride.startedAt);
  const at = (t: number) => new Date(start.getTime() + t * 1000);
  const end = at(ride.durationS);
  const run = ride.sport === 'run';
  const s = ride.samples;
  const hasGps = s.some((x) => x.lat !== undefined);
  const nums = (k: 'power' | 'cadence' | 'hr' | 'speed') => s.map((x) => x[k]).filter((v): v is number => v !== undefined);
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : undefined);
  const max = (a: number[]) => (a.length ? Math.max(...a) : undefined);
  const power = nums('power'), cad = nums('cadence'), hr = nums('hr'), speed = nums('speed').map((v) => v / 3.6);
  let climb = 0;
  for (let i = 1; i < s.length; i++) climb += Math.max(0, (s[i].ele ?? 0) - (s[i - 1].ele ?? 0));

  // puissance normalisée (moyenne glissante 30 s à la puissance 4), IF et TSS
  const np = run ? undefined : (() => {
    const p = s.map((x) => x.power ?? 0);
    if (p.length < 30) return avg(power);
    let acc = 0, n = 0, win = 0;
    for (let i = 0; i < p.length; i++) { win += p[i] - (i >= 30 ? p[i - 30] : 0); if (i >= 29) { acc += (win / 30) ** 4; n++; } }
    return (acc / n) ** 0.25;
  })();
  const ftp = ride.ftp;
  const ifac = np && ftp ? np / ftp : undefined;
  const tss = np && ftp && ifac ? (ride.durationS * np * ifac) / (ftp * 3600) * 100 : undefined;
  const kcal = ride.kcal ?? (avg(power) ? Math.round((avg(power)! * ride.durationS) / 1000) : undefined);

  /** Totaux d'une portion de la sortie (tour ou séance entière). */
  const sum = (t0: number, t1: number) => {
    const part = s.filter((x) => x.t > t0 && x.t <= t1);
    const n = (k: 'power' | 'cadence' | 'hr' | 'speed') => part.map((x) => x[k]).filter((v): v is number => v !== undefined);
    const pw = n('power'), cd = n('cadence'), h = n('hr'), sp = n('speed').map((v) => v / 3.6);
    let up = 0, down = 0;
    for (let i = 1; i < part.length; i++) { const d = (part[i].ele ?? 0) - (part[i - 1].ele ?? 0); if (d > 0) up += d; else down -= d; }
    const d0 = s.filter((x) => x.t <= t0).at(-1)?.distance ?? 0, d1 = part.at(-1)?.distance ?? d0;
    const r = (v?: number) => (v === undefined ? undefined : Math.round(v));
    return {
      timestamp: at(t1), startTime: at(t0), totalElapsedTime: t1 - t0, totalTimerTime: t1 - t0, totalDistance: d1 - d0,
      avgSpeed: avg(sp), maxSpeed: max(sp), avgPower: r(avg(pw)), maxPower: max(pw), avgCadence: r(avg(cd)), maxCadence: r(max(cd)),
      avgHeartRate: r(avg(h)), maxHeartRate: max(h), totalAscent: r(up), totalDescent: r(down),
      totalCalories: r(pw.length ? (avg(pw)! * (t1 - t0)) / 1000 : undefined),
      sport: run ? 'running' : 'cycling', subSport: hasGps ? 'virtualActivity' : run ? 'treadmill' : 'indoorCycling',
    };
  };
  const totals = {
    ...sum(-1, ride.durationS),
    startTime: start, totalElapsedTime: ride.durationS, totalTimerTime: ride.durationS,
    totalCalories: kcal,
    normalizedPower: np !== undefined ? Math.round(np) : undefined,
    intensityFactor: ifac, trainingStressScore: tss, thresholdPower: run ? undefined : ftp,
  };
  void climb; void speed; void cad; void hr;
  const lapStarts = (ride.laps?.length ? ride.laps : [0]).filter((t) => t < ride.durationS);

  const e = new Encoder();
  const put = (num: number, m: Record<string, unknown>) => e.onMesg(num, m as never);
  put(Profile.MesgNum.FILE_ID, {
    type: 'activity', manufacturer: 'development', product: 0, timeCreated: start, serialNumber: 1234,
  });
  put(Profile.MesgNum.DEVICE_INFO, {
    deviceIndex: 'creator', manufacturer: 'development', product: 0, productName: 'Velo Maison',
    softwareVersion: 1.0, timestamp: start,
  });
  put(Profile.MesgNum.EVENT, { timestamp: start, event: 'timer', eventType: 'start' });

  for (const x of s) {
    put(Profile.MesgNum.RECORD, {
      timestamp: at(x.t),
      positionLat: x.lat !== undefined ? toSemicircles(x.lat) : undefined,
      positionLong: x.lon !== undefined ? toSemicircles(x.lon) : undefined,
      altitude: x.ele,
      distance: x.distance,
      speed: x.speed !== undefined ? x.speed / 3.6 : undefined,
      power: x.power !== undefined ? Math.max(0, Math.round(x.power)) : undefined,
      cadence: x.cadence !== undefined ? Math.round(x.cadence) : undefined,
      heartRate: x.hr,
    });
  }

  put(Profile.MesgNum.EVENT, { timestamp: end, event: 'timer', eventType: 'stopAll' });
  lapStarts.forEach((t0, i) => {
    const t1 = lapStarts[i + 1] ?? ride.durationS;
    put(Profile.MesgNum.LAP, { ...sum(t0, t1), messageIndex: i, event: 'lap', eventType: 'stop', lapTrigger: i === lapStarts.length - 1 ? 'sessionEnd' : 'manual' });
  });
  put(Profile.MesgNum.SESSION, { ...totals, messageIndex: 0, firstLapIndex: 0, numLaps: lapStarts.length, event: 'session', eventType: 'stop', trigger: 'activityEnd' });
  put(Profile.MesgNum.ACTIVITY, {
    timestamp: end, totalTimerTime: ride.durationS, numSessions: 1, type: 'manual', event: 'activity', eventType: 'stop',
    localTimestamp: Utils.convertDateToDateTime(end) - end.getTimezoneOffset() * 60,
  });
  return e.close();
}

function fitFile(ride: Ride) {
  const bytes = rideToFit(ride);
  const d = new Date(ride.startedAt);
  const name = `velo-${d.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.fit`;
  return new File([bytes as BlobPart], name, { type: 'application/vnd.ant.fit' });
}
export function downloadFit(ride: Ride) { save(fitFile(ride)); }
function save(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export async function shareOrDownloadFit(ride: Ride) {
  const file = fitFile(ride);
  // Sur Android, le partage permet d'envoyer directement le fichier vers Garmin Connect.
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: ride.name }); return; } catch { /* annulé : on télécharge */ }
  }
  save(file);
}

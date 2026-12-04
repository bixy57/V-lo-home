// Export d'une sortie au format FIT (importable dans Garmin Connect, Strava, etc.).
import { Encoder, Profile, Utils } from '@garmin/fitsdk';
import type { Ride } from './storage';

const toSemicircles = (deg: number) => Math.round((deg * 2 ** 31) / 180);

export function rideToFit(ride: Ride): Uint8Array {
  const start = new Date(ride.startedAt);
  const at = (t: number) => new Date(start.getTime() + t * 1000);
  const end = at(ride.durationS);
  const s = ride.samples;
  const hasGps = s.some((x) => x.lat !== undefined);
  const nums = (k: 'power' | 'cadence' | 'hr' | 'speed') => s.map((x) => x[k]).filter((v): v is number => v !== undefined);
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : undefined);
  const max = (a: number[]) => (a.length ? Math.max(...a) : undefined);
  const power = nums('power'), cad = nums('cadence'), hr = nums('hr'), speed = nums('speed').map((v) => v / 3.6);
  let climb = 0;
  for (let i = 1; i < s.length; i++) climb += Math.max(0, (s[i].ele ?? 0) - (s[i - 1].ele ?? 0));

  const totals = {
    timestamp: end,
    startTime: start,
    totalElapsedTime: ride.durationS,
    totalTimerTime: ride.durationS,
    totalDistance: ride.distanceM,
    avgSpeed: avg(speed),
    maxSpeed: max(speed),
    avgPower: avg(power) !== undefined ? Math.round(avg(power)!) : undefined,
    maxPower: max(power),
    avgCadence: avg(cad) !== undefined ? Math.round(avg(cad)!) : undefined,
    maxCadence: max(cad) !== undefined ? Math.round(max(cad)!) : undefined,
    avgHeartRate: avg(hr) !== undefined ? Math.round(avg(hr)!) : undefined,
    maxHeartRate: max(hr),
    totalAscent: hasGps ? Math.round(climb) : undefined,
    sport: 'cycling',
    subSport: hasGps ? 'virtualActivity' : 'indoorCycling',
  };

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
  put(Profile.MesgNum.LAP, { ...totals, messageIndex: 0 });
  put(Profile.MesgNum.SESSION, { ...totals, messageIndex: 0, firstLapIndex: 0, numLaps: 1 });
  put(Profile.MesgNum.ACTIVITY, {
    timestamp: end, totalTimerTime: ride.durationS, numSessions: 1, type: 'manual', event: 'activity', eventType: 'stop',
    localTimestamp: Utils.convertDateToDateTime(end) - end.getTimezoneOffset() * 60,
  });
  return e.close();
}

export async function shareOrDownloadFit(ride: Ride) {
  const bytes = rideToFit(ride);
  const d = new Date(ride.startedAt);
  const name = `velo-${d.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.fit`;
  const file = new File([bytes as BlobPart], name, { type: 'application/vnd.ant.fit' });
  // Sur Android, le partage permet d'envoyer directement le fichier vers Garmin Connect.
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: ride.name }); return; } catch { /* annulé : on télécharge */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Sauvegarde des sorties dans IndexedDB (sur le téléphone, rien ne part sur Internet).
import { baseDe } from './profils';

export interface Sample {
  t: number; // secondes depuis le départ
  power?: number;
  cadence?: number;
  speed?: number; // km/h
  hr?: number;
  distance: number; // m
  lat?: number;
  lon?: number;
  ele?: number;
}

export interface Ride {
  id?: number;
  startedAt: string; // ISO
  name: string;
  durationS: number;
  distanceM: number;
  avgPower: number;
  samples: Sample[];
  laps?: number[]; // débuts de tour (s)
  ftp?: number;
  kcal?: number;
  /** couru sur un tapis ; absent = vélo */
  sport?: 'run';
}

const DB = baseDe('velo-maison');
const STORE = 'rides';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  }));
}

export const saveRide = (r: Ride) => tx('readwrite', (s) => s.add(r));
export const listRides = () => tx<Ride[]>('readonly', (s) => s.getAll() as IDBRequest<Ride[]>);
export const deleteRide = (id: number) => tx('readwrite', (s) => s.delete(id));

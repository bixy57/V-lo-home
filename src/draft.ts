// Copie de la séance en cours : si le téléphone ferme la page, on la retrouve à la réouverture.
// Base à part : l'historique des sorties n'est jamais touché.
import type { Sample } from './storage';
import type { Route } from './route';
import { baseDe } from './profils';

export interface Draft {
  at: number;
  startedAt: string;
  mode: string;
  samples: Sample[];
  elapsed: number; distance: number; routeD: number; joinD: number; energyKj: number; virtEle: number;
  laps: number[]; lapStep: number;
  stats: Record<string, unknown>;
  route?: Route;
  workoutId?: string;
  planSessionKey: string | null;
  sport?: 'run';
}

function store<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(baseDe('velo-maison-en-cours'), 1);
    r.onupgradeneeded = () => r.result.createObjectStore('draft');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result, q = fn(db.transaction('draft', mode).objectStore('draft'));
      q.onsuccess = () => { res(q.result); db.close(); };
      q.onerror = () => { rej(q.error); db.close(); };
    };
  });
}

let release: (() => void) | undefined;
const LOCK = 'velo-seance';
export async function saveDraft(d: Draft) {
  // tant que cet onglet roule, un autre onglet ne doit pas proposer de reprendre sa séance
  if (!release) { release = () => {}; void navigator.locks?.request(LOCK, () => new Promise<void>((r) => { release = r; })).catch(() => {}); }
  await store('readwrite', (s) => s.put(d, 'ride'));
}
export async function clearDraft() {
  release?.();
  release = undefined;
  await store('readwrite', (s) => s.delete('ride'));
}
/** Séance interrompue il y a moins de 12 h, si aucun onglet n'est en train de la rouler. */
export async function findDraft(): Promise<Draft | undefined> {
  const held = (await navigator.locks?.query())?.held ?? [];
  if (held.some((l) => l.name === LOCK)) return undefined;
  const d = await store<Draft | undefined>('readonly', (s) => s.get('ride') as IDBRequest<Draft | undefined>);
  return d && Date.now() - d.at < 12 * 3600e3 && d.samples.length > 20 ? d : undefined;
}

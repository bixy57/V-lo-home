// « Mes parcours » : les traces importées, gardées sur l'appareil (IndexedDB). Rien ne part sur Internet :
// une trace personnelle montre souvent où l'on habite.
import type { Route } from './route';

export interface MyRoute { id: string; name: string; km: number; climbM: number; addedAt: number; gpx: string }

function store<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('velo-maison-parcours', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('routes', { keyPath: 'id' });
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result, t = db.transaction('routes', mode), q = fn(t.objectStore('routes'));
      t.oncomplete = () => { res(q.result); db.close(); };
      t.onerror = t.onabort = () => { rej(t.error ?? q.error); db.close(); };
    };
  });
}

export const routeId = (r: Route) => `${r.name}|${Math.round(r.lengthM)}`;
/** Garde une trace ; réimporter la même (même nom, même longueur) la remplace au lieu de la doubler. */
export async function keepRoute(r: Route, gpx: string): Promise<MyRoute> {
  const m: MyRoute = { id: routeId(r), name: r.name, km: r.lengthM / 1000, climbM: r.climbM, addedAt: Date.now(), gpx };
  await store('readwrite', (s) => s.put(m));
  void navigator.storage?.persist?.().catch(() => false); // demande au navigateur de ne pas faire le ménage tout seul
  return m;
}
export const myRoutes = () => store<MyRoute[]>('readonly', (s) => s.getAll() as IDBRequest<MyRoute[]>)
  .then((l) => l.sort((a, b) => b.addedAt - a.addedAt || a.name.localeCompare(b.name)));
export const dropRoute = (id: string) => store('readwrite', (s) => s.delete(id));

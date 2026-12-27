// Fiche préparée pour un proche : il ouvre le lien et n'a plus qu'à dire « C'est moi ».
// Ses mesures voyagent dans la partie du lien après « # », que le navigateur n'envoie à aucun serveur ;
// elles ne sont gardées que sur le téléphone de celui qui les a saisies, puis sur le sien.
// Son portrait, trop lourd pour un lien, lui est donné quand il entre dans le groupe (src/faces.ts).
import { LOOKS } from './progress';
import { validFace } from './faces';

export interface Pal {
  name: string; nick: string; kg: number; cm: number; age: number;
  /** tenue complète choisie pour lui */
  look: string;
  /** numéro au hasard : relie son téléphone au portrait préparé pour lui */
  id: string;
  img?: string;
}

const KEY = 'mpPals', TAG = '#moi=';
export const LIMITS = { kg: [30, 200], cm: [120, 220], age: [10, 99] } as const;
const fits = (v: unknown, [min, max]: readonly [number, number]): v is number => typeof v === 'number' && v >= min && v <= max;

const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((x) => (x % 36).toString(36)).join('');
const fields = (p: Pal) => [p.name, p.nick, p.kg, p.cm, p.age, p.look, p.id];
function check(p: unknown): Pal | null {
  if (!Array.isArray(p)) return null;
  const [name, nick, kg, cm, age, look, id] = p as unknown[];
  if (typeof name !== 'string' || !name.trim() || !fits(kg, LIMITS.kg) || !fits(cm, LIMITS.cm) || !fits(age, LIMITS.age)) return null;
  return { name: name.trim().slice(0, 20), nick: typeof nick === 'string' ? nick.trim().slice(0, 40) : '', kg, cm, age, look: LOOKS.find((l) => l.id === look)?.id ?? LOOKS[0].id, id: typeof id === 'string' && /^[a-z0-9]{8}$/.test(id) ? id : newId() };
}

export function loadPals(): Pal[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Pal[]).flatMap((p) => { const ok = check(fields(p)); return ok ? [{ ...ok, ...(validFace(p.img) && { img: p.img }) }] : []; });
  } catch { return []; }
}
const store = (l: Pal[]) => localStorage.setItem(KEY, JSON.stringify(l.slice(0, 20)));
/** Range la fiche en tête. La même personne garde son numéro : son téléphone s'en sert pour son portrait. */
export function savePal(p: Omit<Pal, 'id'>): Pal {
  const all = loadPals(), pal = { ...p, id: all.find((x) => x.name === p.name)?.id ?? newId() };
  store([pal, ...all.filter((x) => x.name !== p.name)]);
  return pal;
}
export const dropPal = (name: string) => store(loadPals().filter((x) => x.name !== name));

export function palHash(p: Pal) {
  const b = new TextEncoder().encode(JSON.stringify(fields(p)));
  return TAG + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function palFromHash(hash: string): Pal | null {
  if (!hash.startsWith(TAG)) return null;
  try {
    const b = atob(hash.slice(TAG.length).replace(/-/g, '+').replace(/_/g, '/'));
    return check(JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)))));
  } catch { return null; }
}

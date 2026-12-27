// Fiche préparée pour un proche : il ouvre le lien et n'a plus qu'à dire « C'est moi ».
// Ses mesures voyagent dans la partie du lien après « # », que le navigateur n'envoie à aucun serveur ;
// elles ne sont gardées que sur le téléphone de celui qui les a saisies, puis sur le sien.

export interface Pal { name: string; nick: string; kg: number; cm: number; age: number }

const KEY = 'mpPals', TAG = '#moi=';
export const LIMITS = { kg: [30, 200], cm: [120, 220], age: [10, 99] } as const;
const fits = (v: unknown, [min, max]: readonly [number, number]): v is number => typeof v === 'number' && v >= min && v <= max;

function check(p: unknown): Pal | null {
  if (!Array.isArray(p)) return null;
  const [name, nick, kg, cm, age] = p as unknown[];
  if (typeof name !== 'string' || !name.trim() || !fits(kg, LIMITS.kg) || !fits(cm, LIMITS.cm) || !fits(age, LIMITS.age)) return null;
  return { name: name.trim().slice(0, 20), nick: typeof nick === 'string' ? nick.trim().slice(0, 40) : '', kg, cm, age };
}

export function loadPals(): Pal[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Pal[]).filter((p) => check([p.name, p.nick, p.kg, p.cm, p.age])); } catch { return []; }
}
const store = (l: Pal[]) => localStorage.setItem(KEY, JSON.stringify(l.slice(0, 20)));
export const savePal = (p: Pal) => store([p, ...loadPals().filter((x) => x.name !== p.name)]);
export const dropPal = (name: string) => store(loadPals().filter((x) => x.name !== name));

export function palHash(p: Pal) {
  const b = new TextEncoder().encode(JSON.stringify([p.name, p.nick, p.kg, p.cm, p.age]));
  return TAG + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function palFromHash(hash: string): Pal | null {
  if (!hash.startsWith(TAG)) return null;
  try {
    const b = atob(hash.slice(TAG.length).replace(/-/g, '+').replace(/_/g, '/'));
    return check(JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)))));
  } catch { return null; }
}

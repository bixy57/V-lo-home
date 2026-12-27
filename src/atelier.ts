// Confie un calcul de decor.ts à un fil séparé ; sur la page si le navigateur ne le permet pas.
import type { Jobs } from './decor';

type Args<K extends keyof Jobs> = Parameters<Jobs[K]> extends [AbortSignal, ...infer A] ? A : never;
interface Waiting { ok: (v: never) => void; ko: (e: Error) => void }
const waiting = new Map<number, Waiting>();
let next = 1, desk: Promise<Worker | undefined> | undefined;

/** Démarre le fil ; rien s'il ne répond pas (vieux navigateur, fichier retiré après une mise en ligne). */
function start(): Promise<Worker | undefined> {
  return new Promise((done) => {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') { done(undefined); return; }
    let w: Worker;
    try { w = new Worker(new URL('./decor.worker.ts', import.meta.url), { type: 'module' }); } catch { done(undefined); return; }
    const late = setTimeout(() => { w.terminate(); done(undefined); }, 8000);
    w.onmessage = ({ data }: MessageEvent<{ id: number; out?: unknown; err?: string }>) => {
      if (!data.id) { clearTimeout(late); done(w); return; }
      const q = waiting.get(data.id); waiting.delete(data.id);
      if (data.err !== undefined) q?.ko(new Error(data.err)); else q?.ok(data.out as never);
    };
    w.onerror = () => { // panne du fil : la suite se fait sur la page
      clearTimeout(late); w.terminate(); desk = Promise.resolve(undefined); done(undefined);
      for (const q of waiting.values()) q.ko(new Error('calcul interrompu'));
      waiting.clear();
    };
  });
}

export async function atelier<K extends keyof Jobs>(job: K, args: Args<K>, signal: AbortSignal): Promise<Awaited<ReturnType<Jobs[K]>>> {
  const w = await (desk ??= start());
  signal.throwIfAborted();
  if (!w) return (await import('./decor')).jobs[job as 'land'](signal, ...(args as unknown as Args<'land'>)) as Promise<unknown> as Promise<Awaited<ReturnType<Jobs[K]>>>;
  const id = next++;
  return new Promise<Awaited<ReturnType<Jobs[K]>>>((ok, ko) => {
    const halt = () => { waiting.delete(id); w.postMessage({ id }); ko(new Error('arrêté')); };
    const end = () => signal.removeEventListener('abort', halt);
    signal.addEventListener('abort', halt, { once: true });
    waiting.set(id, { ok: (v: Awaited<ReturnType<Jobs[K]>>) => { end(); ok(v); }, ko: (e) => { end(); ko(e); } });
    w.postMessage({ id, job, args });
  });
}

// Les calculs de decor.ts, à part de la page : l'image reste fluide pendant qu'ils tournent.
import { jobs } from './decor';

const running = new Map<number, AbortController>();
const desk = self as unknown as { onmessage: (e: MessageEvent) => void; postMessage: (m: unknown) => void };
desk.onmessage = async ({ data }: MessageEvent<{ id: number; job?: keyof typeof jobs; args?: unknown[] }>) => {
  const { id, job, args } = data;
  if (!job) { running.get(id)?.abort(); return; }
  const stop = new AbortController();
  running.set(id, stop);
  try { desk.postMessage({ id, out: await (jobs[job] as (s: AbortSignal, ...a: unknown[]) => Promise<unknown>)(stop.signal, ...args!) }); }
  catch (e) { desk.postMessage({ id, err: String((e as Error)?.message ?? e) }); }
  finally { running.delete(id); }
};
desk.postMessage({ id: 0 }); // prêt

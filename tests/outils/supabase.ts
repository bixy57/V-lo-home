// Faux Supabase, en mémoire : la table des sorties et les canaux temps réel (présence et diffusion).
// Il applique la vraie limite de présence, qui avait coupé les groupes en décembre 2026.
import type { BrowserContext, WebSocketRoute } from '@playwright/test';
import { createHash } from 'node:crypto';

type Ligne = Record<string, unknown> & { code: string };
type Fiche = { phx_ref: string } & Record<string, unknown>;
interface Abonne { ws: WebSocketRoute; join: string; cle: string; fiche?: Fiche; envois: number[] }

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

export class FauxSupabase {
  sorties: Ligne[] = [];
  resultats: Record<string, unknown>[] = [];
  /** canaux fermés parce que l'appli a mis sa présence à jour trop souvent */
  tropDeFiches = 0;
  private canaux = new Map<string, Set<Abonne>>();
  private ref = 0;

  async brancher(c: BrowserContext) {
    await c.routeWebSocket(/supabase\.co\/realtime/, (ws) => this.socket(ws));
    await c.route(/supabase\.co\/rest\/v1\//, async (route) => {
      const q = route.request(), u = new URL(q.url()), table = u.pathname.split('/rest/v1/')[1];
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
      const rend = (d: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(d) });
      const seul = (q.headers()['accept'] ?? '').includes('pgrst.object');
      if (table === 'rpc/delete_event') {
        const { p_code, p_key } = q.postDataJSON() as { p_code: string; p_key: string };
        const h = createHash('sha256').update(`${p_key}:${p_code}`).digest('hex'), avant = this.sorties.length;
        this.sorties = this.sorties.filter((e) => e.code !== p_code || e.owner_hash !== h);
        return rend(this.sorties.length < avant);
      }
      const lignes = table === 'events' ? this.sorties : table === 'event_results' ? this.resultats : [];
      if (q.method() === 'POST') {
        const l = { id: `id-${++this.ref}`, is_public: true, created_at: new Date().toISOString(), ...(q.postDataJSON() as object) } as unknown as Ligne;
        (lignes as Ligne[]).push(l);
        return rend(seul ? l : [l], 201);
      }
      const trouve = (lignes as Ligne[]).filter((l) => [...u.searchParams].every(([k, v]) => {
        const m = /^(eq|gte)\.(.*)$/s.exec(v);
        if (!m) return true; // select, order, limit
        return m[1] === 'eq' ? String(l[k]) === m[2] : Date.parse(String(l[k])) >= Date.parse(m[2]);
      }));
      if (!seul) return rend(trouve);
      return trouve.length === 1 ? rend(trouve[0]) : rend({ code: 'PGRST116', message: 'no rows', details: `The result contains ${trouve.length} rows` }, 406);
    });
  }

  private socket(ws: WebSocketRoute) {
    const quitter = (topic: string) => {
      const c = this.canaux.get(topic);
      for (const a of c ?? []) if (a.ws === ws) { c!.delete(a); if (a.fiche) this.diff(topic, {}, { [a.cle]: a.fiche }); }
    };
    ws.onClose(() => { for (const t of this.canaux.keys()) quitter(t); });
    ws.onMessage((brut) => {
      if (typeof brut !== 'string') { this.diffuse(ws, brut); return; }
      const [join, ref, topic, event, payload] = JSON.parse(brut) as [string, string, string, string, Record<string, never>];
      const ok = () => ws.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: [] } }]));
      const canal = this.canaux.get(topic) ?? new Set<Abonne>();
      this.canaux.set(topic, canal);
      if (event === 'phx_join') {
        const cle = (payload as { config?: { presence?: { key?: string } } }).config?.presence?.key || `anonyme-${++this.ref}`;
        quitter(topic);
        canal.add({ ws, join, cle, envois: [] });
        ok();
        ws.send(JSON.stringify([join, null, topic, 'presence_state', Object.fromEntries([...canal].filter((a) => a.fiche).map((a) => [a.cle, { metas: [a.fiche] }]))]));
      } else if (event === 'phx_leave') { quitter(topic); ok(); }
      else if (event === 'presence') {
        const moi = [...canal].find((a) => a.ws === ws);
        if (!moi) return;
        const t = Date.now();
        moi.envois = moi.envois.filter((x) => t - x < 30_000);
        if (moi.envois.push(t) > 5) {
          this.tropDeFiches++;
          quitter(topic);
          ws.send(JSON.stringify([moi.join, null, topic, 'phx_close', {}]));
          return;
        }
        const avant = moi.fiche;
        moi.fiche = { phx_ref: `r${++this.ref}`, ...((payload as { payload?: object }).payload ?? {}) };
        ok();
        this.diff(topic, { [moi.cle]: moi.fiche }, avant ? { [moi.cle]: avant } : {});
      } else if (event !== 'access_token') ok();
    });
  }
  private diff(topic: string, joins: Record<string, Fiche>, leaves: Record<string, Fiche>) {
    const metas = (o: Record<string, Fiche>) => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, { metas: [f] }]));
    for (const a of this.canaux.get(topic) ?? []) a.ws.send(JSON.stringify([null, null, topic, 'presence_diff', { joins: metas(joins), leaves: metas(leaves) }]));
  }
  /** Trame binaire « envoi » (3) du client, rendue en trame « reçu » (4) aux autres abonnés du canal. */
  private diffuse(de: WebSocketRoute, b: Buffer) {
    const [sorte, nJoin, nRef, nTopic, nEvent, nMeta, codage] = b;
    if (sorte !== 3) return;
    const o = 7 + nJoin + nRef;
    const topic = b.toString('utf8', o, o + nTopic);
    const trame = Buffer.concat([Buffer.from([4, nTopic, nEvent, nMeta, codage]), b.subarray(o)]);
    for (const a of this.canaux.get(topic) ?? []) if (a.ws !== de) a.ws.send(trame);
  }
}

// Une appli par « téléphone » : profil déjà rempli, faux Bluetooth, faux Supabase, et rien d'autre sur Internet.
import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { fauxBluetooth } from './bluetooth';
import { FauxSupabase } from './supabase';

export { expect };
interface Reglages { neuf?: boolean; nom?: string; memoire?: Record<string, string>; adresse?: string; contexte?: Parameters<Browser['newContext']>[0]; }

export const test = base.extend<{ supabase: FauxSupabase; telephone: (r?: Reglages) => Promise<Page>; page: Page }>({
  supabase: async ({}, use) => { await use(new FauxSupabase()); },
  /** Ouvre l'appli sur un nouvel appareil ; l'essai échoue si une erreur de code y survient. */
  telephone: async ({ browser, supabase }, use, info) => {
    const ouverts: BrowserContext[] = [], erreurs: string[] = [];
    await use(async (r = {}) => {
      const c = await browser.newContext({ ...info.project.use, ...r.contexte, permissions: ['microphone', 'camera'] } as Parameters<Browser['newContext']>[0]);
      ouverts.push(c);
      await c.route((u) => u.hostname !== 'localhost', (route) => route.abort());
      await supabase.brancher(c);
      await c.addInitScript(fauxBluetooth);
      await c.addInitScript((m) => { for (const [k, v] of Object.entries(m)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, {
        gfx: 'light', keepAlive: '0', ...(r.neuf ? {} : { onboarded: '1', avAsked: '1', mpName: r.nom ?? 'Alix', profile: JSON.stringify({ weightKg: 70, bikeKg: 9, heightCm: 175, age: 40, sex: 'm', ftp: 200 }), ftp: '200' }), ...r.memoire,
      });
      const p = await c.newPage();
      p.on('pageerror', (e) => erreurs.push(`${r.nom ?? 'page'} : ${e.stack ?? e.message}`));
      p.on('dialog', (d) => void d.accept().catch(() => {}));
      await p.goto(r.adresse ?? '');
      return p;
    });
    for (const c of ouverts) await c.close();
    expect(erreurs, 'erreurs de code dans la page').toEqual([]);
  },
  page: async ({ telephone }, use) => { await use(await telephone()); },
});

/** Le faux home trainer de la page. */
export const bt = (p: Page, r: Partial<{ prochain: string; watts: number; cadence: number; kmh: number; bpm: number; touche: number; muet: boolean; refus: boolean }>) =>
  p.evaluate((x) => { Object.assign((window as unknown as { __bt: object }).__bt, x); }, r);
export const ordres = (p: Page) => p.evaluate(() => (window as unknown as { __bt: { ordres: number[][] } }).__bt.ordres);
/** Dernière puissance demandée au home trainer (commande 0x05), en watts. */
export const consigne = async (p: Page) => { const o = (await ordres(p)).filter((x) => x[0] === 0x05).pop(); return o && o[1] + 256 * o[2]; };

export const nombre = async (p: Page, id: string) => Number((await p.locator(`#${id}`).textContent())!.replace(',', '.').replace(/[^\d.-]/g, ''));
export const page = (p: Page, nom: string) => p.locator(`.bottomnav button[data-page="${nom}"]`).click();

/** Accueil, « Rouler seul », puis « Juste pédaler ». */
export async function libre(p: Page) {
  await p.locator('#h-ready').click();
  await p.locator('#go-free').click();
  await surLaRoute(p);
}
/** Choisit un mode de roulage ; sur téléphone, les onglets sont repliés sous les compteurs. */
export async function mode(p: Page, m: string) {
  const t = p.locator(`.tab[data-mode="${m}"]`);
  if (!(await t.isVisible())) await p.locator('#hud-peek').click();
  await t.click();
}
export async function connecte(p: Page) {
  await p.locator('#open-devices').click();
  await p.locator('#btn-trainer').click();
  await expect(p.locator('#btn-trainer')).toContainText('Faux D900');
  await p.locator('#close-devices').click();
}
/** L'écran de roulage est ouvert (son bloc n'a pas de taille propre : tout y est posé par-dessus le décor). */
export const surLaRoute = (p: Page, timeout = 15_000) => expect(p.locator('#page-ride')).not.toHaveClass(/hidden/, { timeout });
/** Termine par la flèche retour, comme sur un téléphone. */
export async function termine(p: Page) {
  await p.locator('#ride-back').click();
  await p.locator('#stop-yes').click();
}
export interface Sortie { name: string; durationS: number; distanceM: number; avgPower: number; sport?: string; samples: { t: number; power?: number; lat?: number; hr?: number; distance: number }[] }
/** Les sorties enregistrées sur l'appareil. */
export const sorties = (p: Page, profil = '') => p.evaluate((x) => new Promise<Sortie[]>((ok, ko) => {
  const r = indexedDB.open(`velo-maison${x}`, 1);
  r.onerror = () => ko(r.error);
  r.onupgradeneeded = () => r.result.createObjectStore('rides', { keyPath: 'id', autoIncrement: true });
  r.onsuccess = () => { const q = r.result.transaction('rides').objectStore('rides').getAll(); q.onsuccess = () => { ok(q.result); r.result.close(); }; };
}), profil) as Promise<Sortie[]>;

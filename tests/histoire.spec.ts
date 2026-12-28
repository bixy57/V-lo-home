// Mode histoire : les scènes, le chapitre roulé sur la route avec ses watts, la récompense.
import { nouveauDuel, seconde, seuilApres } from '../src/boss';
import { CHAPITRES } from '../src/histoire';
import { totalDuration } from '../src/workout';
import { expect, sorties, surLaRoute, test } from './outils/appli';

test('chaque chapitre a une phrase par bloc et des dosages raisonnables', () => {
  for (const c of CHAPITRES) {
    expect(c.recit.length).toBe(c.seance.steps.length);
    expect(totalDuration(c.seance)).toBe(20 * 60);
    expect(Math.max(...c.seance.steps.map((x) => x.to))).toBeLessThanOrEqual(c.boss ? 130 : 110);
    if (c.boss) expect(c.boss.phases.length).toBe(c.seance.steps.length);
  }
});

test('chapitre 1 : la cinématique, la route, puis le maillot', async ({ telephone }) => {
  const p = await telephone({ nom: 'Alix', adresse: '?mesure' }), avance = p.locator('#hi-go');
  await p.locator('#sim-start').click();
  await p.locator('#ride-back').click();
  await p.locator('#h-histoire').click();
  await p.locator('[data-chapitre="histoire-1"]').click();
  await expect(p.locator('#hi-texte')).toContainText('Une pinte');
  await avance.click(); await avance.click(); await avance.click();
  await expect(p.locator('#hi-texte')).toHaveText('Go Alix ! Avant tes 40 ans !');
  // toutes les images existent
  expect(await p.evaluate(async () => (await Promise.all(['bar', 'cadre', 'pinte', 'go', 'escalier', 'garage'].map((n) => fetch(`./histoire/${n}.webp`)))).every((r) => r.ok && r.headers.get('content-type') === 'image/webp'))).toBe(true);
  // la montée des marches est un film qui avance vraiment
  await avance.click();
  await expect.poll(() => p.locator('#hi-img video').evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.3);
  await p.locator('#hi-passer').click();
  await expect(p.locator('#hi-titre')).toHaveText('D’Iron Bar à Ironman');
  await avance.click();
  await surLaRoute(p);
  await expect(p.locator('#histoire')).toBeHidden();
  await expect(p.locator('#wk-step')).toContainText('Il fait encore nuit');
  await expect(p.locator('#toast')).toContainText('Cuvry dort encore');
  await expect(p.locator('#wk-target')).toHaveText(/^9\d$/); // 45 % de 200 W au départ
  const accelere = (n: number) => p.evaluate((x) => (window as unknown as { __velo: { warp(n: number): void } }).__velo.warp(x), n);
  await accelere(430);
  await expect(p.locator('#wk-step')).toContainText('Premier round');
  await expect(p.locator('#wk-target')).toHaveText('200');
  await accelere(800);
  // fini : la sortie est enregistrée et la scène de fin arrive toute seule
  await expect(p.locator('#hi-texte')).toContainText('Quatre rounds');
  await avance.click();
  await expect(p.locator('#hi-titre')).toHaveText('Chapitre 1 réussi');
  await avance.click();
  await expect(p.locator('#summary-sheet')).toBeVisible();
  expect((await sorties(p)).map((x) => x.name)).toEqual(['Chapitre 1 · Le réveil de Cuvry']);
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('progress')!).badges)).toContain('boxeur');
  await p.locator('#close-summary').click();
  await expect(p.locator('#h-histoire-sub')).toContainText('Chapitre 2');
  // la suite s'ouvre
  await p.locator('#h-histoire').click();
  await expect(p.locator('[data-chapitre="histoire-2"]')).toBeEnabled();
});

test('chapitre abandonné : pas de récompense, et la sortie suivante est normale', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await p.locator('#ride-back').click();
  await p.locator('#h-histoire').click();
  await p.locator('[data-chapitre="histoire-1"]').click();
  await p.locator('#hi-passer').click();
  await p.locator('#hi-go').click();
  await expect(p.locator('#wk-step')).toContainText('Il fait encore nuit');
  await p.evaluate(() => (window as unknown as { __velo: { warp(n: number): void } }).__velo.warp(300));
  await p.locator('#ride-back').click();
  await p.locator('#stop-yes').click();
  await expect(p.locator('#summary-sheet')).toBeVisible(); // l'enregistrement est fini
  await expect(p.locator('#histoire')).toBeHidden();
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('progress')!).badges)).not.toContain('boxeur');
  await p.locator('#close-summary').click();
  await p.locator('.bottomnav button[data-page="route"]').click();
  await p.evaluate(() => document.querySelector<HTMLButtonElement>('.tab[data-mode="route"]')!.click());
  await expect(p.locator('#mode-workout')).toHaveClass(/hidden/);
});

/** Un combat entier : effort tenu pendant les attaques et le sprint. */
function combat(effort: number, defaites = 0) {
  const d = nouveauDuel(defaites), c = CHAPITRES.find((x) => x.boss)!;
  c.seance.steps.forEach((s, i) => { for (let t = 0; t < s.durationS; t++) seconde(d, c.boss!.phases[i], /attaque|final/.test(c.boss!.phases[i]) ? effort : 0.55); });
  return d;
}
test('boss : le combat se gagne à 120 % de la FTP, se perd sans appuyer, et la revanche est plus facile', () => {
  expect(combat(1.2).vie).toBe(0);
  expect(combat(1).vie).toBeGreaterThan(20);
  expect(combat(0.6).vie).toBe(100);
  expect(combat(1.08).vie).toBeGreaterThan(0);
  expect(combat(1.08, 3).vie).toBe(0);
  expect(seuilApres(50)).toBe(seuilApres(3));
});

const watts = (p: import('@playwright/test').Page, w: number, n: number) => p.evaluate(([a, b]) => { const v = (window as unknown as { __velo: { power(w: number): void; warp(n: number): void } }).__velo; v.power(a); v.warp(b); }, [w, n]);
for (const gagne of [true, false]) test(`chapitre 2 : le boss du sprint, ${gagne ? 'battu' : 'vainqueur'}`, async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure', memoire: { progress: JSON.stringify({ badges: ['boxeur'] }) } });
  await p.locator('#sim-start').click();
  await p.locator('#ride-back').click();
  await p.locator('#h-histoire').click();
  await p.locator('[data-chapitre="histoire-2"]').click();
  expect(await p.evaluate(async () => (await Promise.all(['duel', 'boss', 'battu'].map((n) => fetch(`./histoire/${n}.webp`)))).every((r) => r.headers.get('content-type') === 'image/webp'))).toBe(true);
  await p.locator('#hi-passer').click();
  await expect(p.locator('#hi-titre')).toHaveText('La Fusée de la Sarre');
  await p.locator('#hi-go').click();
  await surLaRoute(p);
  await expect(p.locator('#boss-nom')).toHaveText('La Fusée de la Sarre');
  await watts(p, 130, 365);
  await expect(p.locator('#wk-step')).toContainText('Il attaque');
  await expect(p.locator('#boss-dit')).toHaveText('Vise 240 W !');
  const jauge = () => p.locator('#boss-vie').evaluate((e: HTMLElement) => parseInt(e.style.width));
  await watts(p, gagne ? 260 : 110, 30);
  if (gagne) expect(await jauge()).toBeLessThan(90); else expect(await jauge()).toBe(100);
  await watts(p, gagne ? 260 : 110, 830);
  await expect(p.locator('#boss-dit')).toHaveText(gagne ? 'Battu !' : 'Il a gagné cette fois');
  await p.evaluate(() => (window as unknown as { __velo: { warp(n: number): void } }).__velo.warp(10));
  await expect(p.locator('#hi-texte')).toContainText(gagne ? 'Tu m’as eu' : 'Trop tard, gamin', { timeout: 15_000 });
  await p.locator('#hi-go').click();
  await expect(p.locator('#hi-titre')).toHaveText(gagne ? 'Boss battu' : 'Revanche ?');
  const badges = await p.evaluate(() => JSON.parse(localStorage.getItem('progress')!).badges);
  if (gagne) expect(badges).toContain('fusee'); else expect(badges).not.toContain('fusee');
});

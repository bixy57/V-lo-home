// Parcours : GPX, « Mes parcours », bibliothèque, course contre le peloton.
import { expect, mode, nombre, page as aller, sorties, surLaRoute, termine, test } from './outils/appli';

const gpx = (nom: string, n = 80) => `<?xml version="1.0"?><gpx><trk><name>${nom}</name><trkseg>${Array.from({ length: n }, (_, i) =>
  `<trkpt lat="${(49.05 + i * 0.0002).toFixed(5)}" lon="6.15"><ele>${200 + i * 0.4}</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;
const fichier = (nom: string, texte: string) => ({ name: nom, mimeType: 'application/gpx+xml', buffer: Buffer.from(texte) });
interface Velo { power(w: number): void; warp(n: number): void; race(): { me: { d: number }; bots: { d: number }[] } }

test('trace GPX : importée, gardée après rechargement, roulée jusqu’au bout, supprimée', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await p.locator('#ride-back').click();
  await aller(p, 'route');
  await p.locator('#gpx').setInputFiles([fichier('a.gpx', gpx('Boucle d’essai')), fichier('b.gpx', 'pas du xml <')]);
  await expect(p.locator('#my-list')).toContainText('Boucle d’essai');
  await expect(p.locator('.toast').filter({ hasText: 'b.gpx' })).toBeVisible();
  await p.reload();
  await surLaRoute(p);
  await p.locator('#ride-back').click();
  await aller(p, 'route');
  await p.locator('#my-list .lib-card').click();
  await p.locator('#ride-route').click();
  // rien de branché : « Démarrer » demande avec quoi rouler, et garde le parcours choisi
  await p.locator('#btn-start').click();
  await p.locator('#rd-sim').click();
  await expect(p.locator('.tab[data-mode="route"]')).toHaveClass(/active/);
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await p.evaluate(() => { const v = (window as unknown as { __velo: Velo }).__velo; v.power(250); v.warp(60); });
  expect(await nombre(p, 'rt-left')).toBeLessThan(1.7); // 1,76 km au départ
  await p.evaluate(() => (window as unknown as { __velo: Velo }).__velo.warp(400));
  await expect(p.locator('#btn-start')).toHaveText('Reprendre'); // arrêt à l'arrivée
  await termine(p);
  const [s] = await sorties(p);
  expect(s.name).toBe('Boucle d’essai');
  expect(s.distanceM).toBeGreaterThan(1700);
  expect(s.samples.every((x) => x.lat !== undefined)).toBe(true);
  if (await p.locator('#close-summary').isVisible()) await p.locator('#close-summary').click();
  await aller(p, 'route');
  await p.locator('.my-del').click();
  await expect(p.locator('#my-routes')).toBeHidden();
});

test('un nom de parcours reçu ne peut pas glisser de code dans la page', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await p.locator('#ride-back').click();
  await aller(p, 'route');
  await p.locator('#gpx').setInputFiles(fichier('x.gpx', gpx('&lt;img src=x onerror="window.pirate=1"&gt;')));
  await expect(p.locator('#my-list')).toContainText('<img');
  await p.locator('#ride-route').click();
  await p.locator('#btn-start').click();
  await p.evaluate(() => { const v = (window as unknown as { __velo: Velo }).__velo; v.power(200); v.warp(90); });
  await termine(p);
  await expect(p.locator('#sum-report')).toContainText('<img');
  await p.locator('#close-summary').click();
  await aller(p, 'history');
  await p.locator('#history li').first().click();
  await expect(p.locator('#ride-body')).toContainText('<img');
  expect(await p.evaluate(() => (window as unknown as { pirate?: number }).pirate)).toBeUndefined();
});

test('chaque parcours livré avec l’appli s’ouvre', async ({ page: p }) => {
  await aller(p, 'route');
  const n = await p.locator('#lib-list .lib-card').count();
  expect(n).toBeGreaterThan(20);
  await p.locator('#lib-list .lib-card').filter({ hasText: 'Critérium du Port' }).first().click();
  await expect(p.locator('#route-summary')).toContainText('Critérium du Port');
  await p.locator('#ride-route').click();
  await expect(p.locator('#rt-left')).not.toHaveText('--');
});

test('course en solo : départ, peloton groupé, classement, enregistrement', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#ride-back').click();
  await p.locator('.h-quick [data-q="race"]').click();
  await p.locator('#rc-go').click();
  await expect(p.locator('#countdown')).toBeVisible();
  await expect(p.locator('#btn-start')).toContainText('Pause', { timeout: 30_000 });
  const etat = await p.evaluate(() => { const v = (window as unknown as { __velo: Velo }).__velo; v.power(200); v.warp(200); return v.race(); });
  expect(etat.bots).toHaveLength(8);
  for (const b of etat.bots) expect(Math.abs(b.d - etat.me.d)).toBeLessThan(120);
  await p.evaluate(() => (window as unknown as { __velo: Velo }).__velo.warp(900));
  await expect(p.locator('#race-end')).toBeVisible();
  await expect(p.locator('#re-list li')).toHaveCount(9);
  await p.locator('#re-save').click();
  await expect.poll(async () => (await sorties(p))[0]?.name).toContain('Course · Critérium');
});

test('changer de mode en route garde la séance', async ({ page: p }) => {
  await p.locator('#h-ready').click();
  await p.locator('#rd-sim').click();
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect(p.locator('.tab[data-mode="erg"]')).toBeHidden(); // en roulant, pas de changement par mégarde
  await p.locator('#btn-start').click();
  for (const m of ['slope', 'erg', 'workout', 'free']) { await mode(p, m); await expect(p.locator(`.tab[data-mode="${m}"]`)).toHaveClass(/active/); }
  await p.locator('#btn-start').click();
  await expect(p.locator('#btn-start')).toContainText('Pause');
  expect(await nombre(p, 'm-dist')).toBeGreaterThanOrEqual(0);
});

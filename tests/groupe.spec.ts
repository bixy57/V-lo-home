// Rouler ensemble : deux téléphones, un faux serveur, une télé.
import { bt, connecte, expect, libre, nombre, page as aller, sorties, surLaRoute, termine, test } from './outils/appli';
import type { Page } from '@playwright/test';

async function cree(p: Page, parcours = 'v-criterium') {
  await aller(p, 'group');
  await p.locator('#grp-now').click();
  await p.locator('#inv-route').selectOption(parcours);
  await p.locator('#inv-go').click();
  await expect(p.locator('#lob-code')).toHaveText(/^[A-Z0-9]{6}$/);
  await expect(p.locator('#lob-net')).toHaveText('En ligne');
  return (await p.locator('#lob-code').textContent())!;
}

test('invitation, tout le monde prêt, départ automatique, on se voit rouler, fin', async ({ telephone, supabase }) => {
  test.setTimeout(150_000);
  const a = await telephone({ nom: 'Alix' });
  await connecte(a);
  const code = await cree(a);
  // l'invité n'a jamais ouvert l'appli : il remplit sa fiche, choisit son home trainer
  const b = await telephone({ neuf: true, adresse: `?event=${code}` });
  await expect(b.locator('#gst-kind')).toContainText('Alix t’invite');
  await b.locator('#gst-name').fill('Sacha');
  await b.locator('#gst-weight').fill('65'); await b.locator('#gst-height').fill('170'); await b.locator('#gst-age').fill('35');
  await b.locator('#gst-go').click();
  await b.locator('#rd-go').click();
  await expect(b.locator('#rd-go')).toHaveText('Je suis prêt');
  await b.locator('#rd-go').click();
  await expect(a.locator('#lob-riders')).toContainText('Sacha');
  await a.locator('#lob-ready').click();
  await Promise.all([bt(a, { watts: 180, cadence: 88, kmh: 30 }), bt(b, { watts: 160, cadence: 82, kmh: 28 })]);
  for (const p of [a, b]) {
    await surLaRoute(p, 25_000);
    await expect(p.locator('#btn-start')).toContainText('Pause', { timeout: 25_000 });
  }
  await expect(a.locator('#ev-banner')).toContainText('Sacha');
  await expect(b.locator('#ev-banner')).toContainText('Alix');
  await a.waitForTimeout(12_000);
  const [da, db] = [await nombre(a, 'rt-left'), await nombre(b, 'rt-left')];
  expect(Math.abs(da - db)).toBeLessThan(0.08); // « rester groupés »
  // en route, les autres modes sont verrouillés
  await a.locator('.tab[data-mode="erg"]').dispatchEvent('click');
  await expect(a.locator('.tab[data-mode="route"]')).toHaveClass(/active/);
  await termine(a);
  await expect.poll(async () => (await sorties(a)).length).toBe(1);
  await expect(b.locator('#ev-banner')).toContainText('seul', { timeout: 20_000 });
  expect(supabase.tropDeFiches).toBe(0);
});

test('un retardataire rejoint le groupe déjà parti', async ({ telephone }) => {
  test.setTimeout(150_000);
  const a = await telephone({ nom: 'Alix' });
  await connecte(a);
  await bt(a, { watts: 250, cadence: 95, kmh: 38 });
  const code = await cree(a);
  await a.locator('#lob-ready').click();
  await a.locator('#lob-go').click();
  await expect(a.locator('#btn-start')).toContainText('Pause', { timeout: 30_000 });
  await a.waitForTimeout(15_000);
  const b = await telephone({ nom: 'Sacha', adresse: `?event=${code}` });
  await connecte(b);
  await bt(b, { watts: 200, cadence: 88, kmh: 32 });
  await b.locator('#lob-go').click();
  await expect(b.locator('#btn-start')).toContainText('Pause', { timeout: 30_000 });
  await expect.poll(async () => Math.abs((await nombre(a, 'rt-left')) - (await nombre(b, 'rt-left'))), { timeout: 20_000 }).toBeLessThan(0.08);
});

test('appel : proposé à deux, accepté, l’image de l’autre arrive', async ({ telephone }) => {
  test.setTimeout(150_000);
  const a = await telephone({ nom: 'Alix' });
  await connecte(a);
  const code = await cree(a);
  const b = await telephone({ nom: 'Sacha', adresse: `?event=${code}` });
  await connecte(b);
  await expect(a.locator('#lob-riders')).toContainText('Sacha');
  await a.locator('#lob-ready').click(); // la question vient une fois prêt
  await expect(a.locator('#ask-txt')).toContainText('Sacha');
  await a.locator('#ask-yes').click();
  await a.locator('#ask-yes').click();
  await expect(b.locator('#ask-txt')).toContainText('appel en cours');
  await b.locator('#ask-yes').click();
  await b.locator('#ask-yes').click();
  for (const p of [a, b]) await expect.poll(() => p.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>('#call-tiles .call-tile:not(.self) video')].some((v) => v.videoWidth > 0 && v.currentTime > 0)), { timeout: 45_000 }).toBe(true);
  await a.locator('#call-end').click();
  await expect(a.locator('#call')).toBeHidden();
  await expect(b.locator('#call-tiles .call-tile:not(.self)')).toHaveCount(0);
});

test('sortie prévue : créée, retrouvée par son code, supprimée par son créateur seulement', async ({ telephone, supabase }) => {
  const a = await telephone({ nom: 'Alix' });
  await aller(a, 'group');
  await a.locator('#grp-plan').click();
  await a.locator('#inv-route').selectOption('v-criterium');
  await a.locator('#inv-title').fill('Dimanche ensemble');
  await a.locator('#inv-go').click();
  await expect(a.locator('#lob-title')).toHaveText('Dimanche ensemble');
  const code = (await a.locator('#lob-code').textContent())!;
  const b = await telephone({ nom: 'Sacha' });
  await aller(b, 'group');
  await b.locator('#ev-code').fill('ZZZZZZ');
  await b.locator('#ev-join').click();
  await expect(b.locator('#ev-code-msg')).toContainText('Aucun groupe');
  await b.locator('#ev-code').fill(code.toLowerCase());
  await b.locator('#ev-join').click();
  await expect(b.locator('#lob-riders')).toContainText('Alix');
  await b.locator('#lob-leave').click();
  await expect(b.locator('.ev-del')).toHaveCount(0);
  await a.locator('#lob-leave').click();
  await a.locator('.ev-del').click();
  await expect.poll(() => supabase.sorties.length).toBe(0);
});

test('télé : le code la relie au téléphone, les compteurs suivent', async ({ telephone }) => {
  const tv = await telephone({ adresse: 'tv.html', contexte: { viewport: { width: 1280, height: 720 } } });
  await expect(tv.locator('#code')).toHaveText(/^[A-Z0-9]{5}$/);
  const p = await telephone({ memoire: { wind: JSON.stringify({ kmh: 20, fromDeg: 180, headingDeg: 0, gust: 0, veer: 0 }) } });
  await connecte(p);
  await p.locator('#open-tv').click();
  await p.locator('#tv-code').fill((await tv.locator('#code').textContent())!);
  await p.locator('#tv-go').click();
  await expect(tv.locator('#hud')).not.toHaveAttribute('hidden');
  if (await p.locator('#tv-close').isVisible()) await p.locator('#tv-close').click();
  await bt(p, { watts: 222, cadence: 91, kmh: 33 });
  await libre(p); // il pédale déjà : ça part tout seul
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect(tv.locator('#p')).toHaveText('222');
  await expect(tv.locator('#c')).toHaveText('91');
  await expect.poll(() => nombre(tv, 'v')).toBeGreaterThan(5);
  await expect(tv.locator('#air')).toHaveText('Vent 20 km/h de dos');
  await expect(p.locator('#hud-wind')).toBeVisible(); // le téléphone relié garde ses compteurs complets
});

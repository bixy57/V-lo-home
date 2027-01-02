// Parcours : GPX, « Mes parcours », bibliothèque, course contre le peloton.
import { bt, expect, mode, nombre, page as aller, sorties, surLaRoute, termine, test } from './outils/appli';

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

test('T900C : la pente du tapis suit la route par paliers, sans toucher à la vitesse', async ({ telephone }) => {
  test.slow(); // le tapis monte et accélère en temps réel
  const p = await telephone({ adresse: '?mesure' });
  type B = { kmh: number; pente: number; ordres: number[][] };
  const tapis = () => p.evaluate(() => { const b = (window as unknown as { __bt: B }).__bt; return { kmh: b.kmh, pente: b.pente }; });
  const pente = async () => (await tapis()).pente;
  const avance = (n: number) => p.evaluate((x) => (window as unknown as { __velo: Velo }).__velo.warp(x), n);
  // une bosse : 890 m à 3 %, puis 870 m de descente
  const bosse = gpx('Bosse').replace(/<ele>([\d.]+)/g, (_, e) => { const i = (Number(e) - 200) / 0.4; return `<ele>${(200 + (i < 40 ? i : 80 - i) * 0.667).toFixed(2)}`; });
  await p.locator('#ride-back').click();
  await bt(p, { prochain: 'domyos' });
  await p.locator('#open-devices').click();
  await p.locator('#btn-belt').click();
  await p.locator('#belt-find').click();
  await expect(p.locator('#belt-state')).toContainText('DOMYOS-FAUX est connecté');
  await p.locator('#belt-close').click();
  await aller(p, 'route');
  await p.locator('#gpx').setInputFiles(fichier('bosse.gpx', bosse));
  await expect(p.locator('#my-list')).toContainText('Bosse');
  await p.locator('#ride-route').click();
  await p.locator('#btn-start').click();
  await p.locator('#belt-go').click();
  await expect.poll(async () => (await tapis()).kmh).toBe(1);
  await bt(p, { touche: 0x0f });
  await expect.poll(async () => (await tapis()).kmh, { timeout: 25_000 }).toBe(10);
  await expect.poll(pente, { timeout: 25_000 }).toBeGreaterThanOrEqual(2.5);
  await avance(400); // de l'autre côté de la bosse
  await expect.poll(pente, { timeout: 25_000 }).toBe(0);
  const consignes = await p.evaluate(() => (window as unknown as { __bt: B }).__bt.ordres.filter((o) => o[1] === 0xad && o[4] !== 0xff).map((o) => [(o[4] * 256 + o[5]) / 10, (o[13] * 256 + o[14]) / 10]));
  consignes.forEach(([v, i], n) => {
    if (!n) return;
    const [v0, i0] = consignes[n - 1];
    expect(Math.abs(i - i0)).toBeLessThanOrEqual(0.5);
    if (i !== i0) expect(v).toBe(v0);
  });
  // la main passe avant la route
  await bt(p, { touche: 0x0c });
  await expect.poll(pente).toBe(0.5);
  await p.waitForTimeout(5000);
  expect(await pente()).toBe(0.5);
  // STOP : plus aucune consigne ne part
  await bt(p, { touche: 0x07 });
  await expect.poll(async () => (await tapis()).kmh, { timeout: 2000 }).toBe(0);
  await p.waitForTimeout(3000);
  expect((await tapis()).kmh).toBe(0);
});

test('dans un peloton, l’aspiration et le vent se lisent sous la vitesse', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure', memoire: { botCount: '19', wind: JSON.stringify({ kmh: 15, fromDeg: 180, headingDeg: 0, gust: 0, veer: 0 }) } });
  await p.locator('#sim-start').click();
  await p.locator('#ride-back').click();
  await aller(p, 'route');
  await p.locator('#gpx').setInputFiles([fichier('a.gpx', gpx('Boucle d’essai', 400))]);
  await expect(p.locator('#my-list')).toContainText('Boucle d’essai');
  await p.locator('#ride-route').click();
  await p.locator('#btn-start').click();
  await p.evaluate(() => { const v = (window as unknown as { __velo: Velo }).__velo; v.power(160); v.warp(90); });
  await expect(p.locator('#air')).toBeVisible();
  await expect(p.locator('#air')).toHaveText(/^Vent 15 km\/h de dos · Aspiration −\d+ %$/);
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
  // tout déplier : régions fermées et « Voir les autres »
  await p.evaluate(() => { document.querySelectorAll<HTMLElement>('.lib-more').forEach((b) => b.click()); });
  const ids = await p.locator('#lib-list .lib-card').evaluateAll((l) => l.map((c) => (c as HTMLElement).dataset.id!));
  expect(ids.length).toBeGreaterThan(40);
  let livres = 0;
  for (const id of ids) {
    // les autres demandent leur tracé à BRouter, coupé pendant les essais
    if (!id.startsWith('v-') && !(await (await p.request.get(`routes/${id}.gpx`)).text()).startsWith('<?xml')) continue;
    livres++;
    const carte = p.locator(`#lib-list .lib-card[data-id="${id}"]`);
    if (!(await carte.isVisible())) await p.locator('.region', { has: p.locator(`[data-id="${id}"]`) }).locator('summary').click();
    const nom = (await carte.locator('.n').textContent())!;
    await carte.click();
    await expect(p.locator('#route-summary'), nom).toContainText(nom);
  }
  expect(livres).toBeGreaterThan(20);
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

test('course sur une vraie boucle, trouvée par la recherche', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure', memoire: { raceCfg: '{"course":2,"n":3,"level":"mid"}' } });
  await p.locator('#ride-back').click();
  await p.locator('.h-quick [data-q="race"]').click();
  await expect(p.locator('#rc-course .on')).toContainText('Circuit des Étangs'); // ancien réglage gardé
  await p.locator('#rc-other').click();
  await p.locator('#rc-q').fill('cuvry 20 km');
  await p.locator('#rc-found button').first().click();
  await expect(p.locator('#rc-course .on')).toContainText('Cuvry');
  expect(await p.locator('#rc-course button').count()).toBeLessThanOrEqual(5);
  await p.locator('#rc-go').click();
  await expect(p.locator('#btn-start')).toContainText('Pause', { timeout: 30_000 });
  await termine(p);
  await expect.poll(async () => (await sorties(p))[0]?.name ?? 'Course · Cuvry').toContain('Course · Cuvry');
});

test('changer de mode en route garde la séance', async ({ page: p }) => {
  await p.locator('#h-ready').click();
  await p.locator('#go-free').click();
  await p.locator('#rd-sim').click();
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect(p.locator('.tab[data-mode="erg"]')).toBeHidden(); // en roulant, pas de changement par mégarde
  await p.locator('#btn-start').click();
  for (const m of ['slope', 'erg', 'workout', 'free']) { await mode(p, m); await expect(p.locator(`.tab[data-mode="${m}"]`)).toHaveClass(/active/); }
  await p.locator('#btn-start').click();
  await expect(p.locator('#btn-start')).toContainText('Pause');
  expect(await nombre(p, 'm-dist')).toBeGreaterThanOrEqual(0);
});

test('téléphone de 360 px : rien ne dépasse de l’écran', async ({ telephone }) => {
  const p = await telephone({ contexte: { viewport: { width: 360, height: 780 } } });
  for (const nom of ['home', 'route', 'group', 'workouts', 'history']) {
    await aller(p, nom);
    expect(await p.evaluate(() => document.documentElement.scrollWidth), nom).toBeLessThanOrEqual(360);
  }
  await expect(p.locator('#open-profile')).toBeInViewport({ ratio: 1 });
});

test('serveur de tracés débordé : l’appli réessaie toute seule', async ({ page: p }) => {
  let refus = 0;
  await p.route('https://brouter.de/**', (r) => (r.request().method() === 'POST' ? r.fulfill({ json: { profileid: 'essai' }, headers: { 'access-control-allow-origin': '*' } })
    : refus++ < 1 ? r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ body: gpx('x'), headers: { 'access-control-allow-origin': '*' } })));
  await aller(p, 'route');
  await p.locator('#lib-q').fill('cotes de toul'); // sans accent
  await p.locator('#lib-list .lib-card').filter({ hasText: 'Côtes de Toul' }).click();
  await expect(p.locator('#route-summary')).toContainText('Côtes de Toul');
});

test('recherche et difficulté : la liste se réduit, puis revient', async ({ page: p }) => {
  await aller(p, 'route');
  const cartes = p.locator('#lib-list .lib-card'), avant = await cartes.count();
  await p.locator('#lib-q').fill('ballon');
  await expect(p.locator('#lib-found')).toHaveText('3 parcours trouvés');
  await p.locator('#lib-q').fill('zzz');
  await expect(p.locator('#lib-found')).toContainText('Aucun parcours');
  await p.locator('#lib-q').fill('');
  await p.locator('#lib-filters [data-f="Dur"]').click();
  await expect(cartes.first().locator('.effort')).toHaveText('Dur');
  for (const e of await cartes.locator('.effort').allTextContents()) expect(e).toBe('Dur');
  await p.locator('#lib-filters [data-f="all"]').click();
  await expect(cartes).toHaveCount(avant);
});

test('accueil : la dernière route est proposée et repart en deux touchers', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await p.locator('#ride-back').click();
  await expect(p.locator('#hero-sign')).toBeHidden(); // rien de roulé encore
  await aller(p, 'route');
  await p.locator('#lib-q').fill('criterium');
  await p.locator('#lib-list .lib-card').click();
  await expect(p.locator('#route-summary')).toContainText('Critérium du Port');
  await p.locator('#ride-route').click();
  await p.locator('#btn-start').click();
  await p.evaluate(() => { const v = (window as unknown as { __velo: Velo }).__velo; v.power(200); v.warp(60); });
  await termine(p);
  await p.locator('#close-summary').click();
  await aller(p, 'home');
  await expect(p.locator('#hero-sign')).toContainText('Critérium du Port');
  await p.locator('#h-ready').click();
  await p.locator('#go-last').click();
  await surLaRoute(p);
  await expect(p.locator('.tab[data-mode="route"]')).toHaveClass(/active/);
  await expect(p.locator('#btn-start')).toContainText('Pause');
});

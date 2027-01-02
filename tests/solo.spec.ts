// Rouler seul : home trainer, modes, pause, arrêt, enregistrement, export.
import { readFileSync } from 'node:fs';
import { Decoder, Stream } from '@garmin/fitsdk';
import { judgeRamp, rampAdvice, type EffortS } from '../src/ftptest';
import { bt, connecte, consigne, expect, libre, mode, nombre, ordres, page as aller, sorties, surLaRoute, termine, test } from './outils/appli';

test('premier lancement : deux questions, puis simulation et départ', async ({ telephone }) => {
  const p = await telephone({ neuf: true });
  await expect(p.locator('#onboard')).toBeVisible();
  await p.locator('#ob-weight').fill('82');
  await p.locator('#ob-next').click();
  await expect(p.locator('#onboard')).toBeHidden();
  await p.locator('#rd-sim').click();
  await surLaRoute(p);
  await expect.poll(() => nombre(p, 'm-speed')).toBeGreaterThan(5);
});

test('« Rouler seul » : connexion, départ au premier coup de pédale, enregistrement', async ({ page: p }) => {
  await p.locator('#h-ready').click();
  await p.locator('#go-free').click();
  await p.locator('#rd-go').click();
  await surLaRoute(p);
  await expect(p.locator('#btn-start')).toContainText('Pédale pour partir');
  await p.waitForTimeout(2500);
  expect(await nombre(p, 'm-dist')).toBe(0); // rien ne part sans pédaler
  await bt(p, { watts: 180, cadence: 88, kmh: 30 });
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect(p.locator('#m-power')).toHaveText('180');
  await expect(p.locator('#m-cadence')).toHaveText('88');
  await p.waitForTimeout(12_500);
  await termine(p);
  await expect(p.locator('#page-home')).toBeVisible();
  const [s, ...autres] = await sorties(p);
  expect(autres).toHaveLength(0);
  expect(s.durationS).toBeGreaterThan(10);
  expect(s.avgPower).toBeGreaterThan(160);
  expect(s.distanceM).toBeGreaterThan(20);
  expect(s.samples.map((x) => x.t)).toEqual(s.samples.map((_, i) => i + 1)); // une mesure par seconde, sans trou
});

test('connexion refusée : le motif est expliqué et on peut recommencer', async ({ page: p }) => {
  await bt(p, { refus: true });
  await p.locator('#h-ready').click();
  await p.locator('#go-free').click();
  await p.locator('#rd-go').click();
  await expect(p.locator('#rd-how')).toContainText('Aucun appareil choisi');
  await bt(p, { refus: false });
  await p.locator('#rd-go').click();
  await surLaRoute(p);
});

test('ERG : la puissance demandée arrive au home trainer, la sortie libre la relâche', async ({ page: p }) => {
  await connecte(p);
  await libre(p);
  await mode(p, 'erg');
  await bt(p, { watts: 150, cadence: 85, kmh: 28 });
  const vise = await nombre(p, 'erg-target');
  await expect.poll(() => consigne(p)).toBe(vise);
  await p.locator('#mode-erg [data-delta]').last().click();
  const plus = await nombre(p, 'erg-target');
  expect(plus).toBeGreaterThan(vise);
  await expect.poll(() => consigne(p)).toBe(plus);
  await mode(p, 'free');
  await expect.poll(async () => (await ordres(p)).pop()![0]).toBe(0x11); // pente simulée, plus aucune puissance imposée
});

test('pause : le temps et la distance s’arrêtent, puis reprennent', async ({ page: p }) => {
  await connecte(p);
  await bt(p, { watts: 200, cadence: 90, kmh: 32 });
  await libre(p); // il pédale déjà : ça part tout seul
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect.poll(() => nombre(p, 'm-dist')).toBeGreaterThan(0);
  await p.locator('#btn-start').click();
  await expect(p.locator('#btn-start')).toHaveText('Reprendre');
  const fige = await p.locator('#m-time').textContent();
  await p.waitForTimeout(3000);
  await expect(p.locator('#m-time')).toHaveText(fige!);
  await expect(p.locator('#m-speed')).toHaveText('0,0');
  await p.locator('#btn-start').click();
  await expect(p.locator('#m-time')).not.toHaveText(fige!);
});

test('coupure Bluetooth en route : les watts tombent à zéro, puis tout se rebranche avec la consigne', async ({ page: p }) => {
  await connecte(p);
  await bt(p, { watts: 170, cadence: 85, kmh: 28 });
  await bt(p, { watts: 0, cadence: 0 });
  await libre(p);
  await mode(p, 'erg');
  await bt(p, { watts: 170, cadence: 85 });
  await p.locator('#btn-start').click();
  await expect(p.locator('#m-power')).toHaveText('170');
  await p.evaluate(() => { const d = (window as unknown as { __bt: { dernier: { coupe(): void; injoignable: boolean } } }).__bt.dernier; d.injoignable = true; d.coupe(); });
  await expect(p.locator('#toasts, .toast').filter({ hasText: 'déconnecté' }).first()).toBeVisible();
  await expect(p.locator('#m-power')).toHaveText('0');
  const avant = (await ordres(p)).length;
  await p.evaluate(() => { (window as unknown as { __bt: { dernier: { injoignable: boolean } } }).__bt.dernier.injoignable = false; });
  await expect(p.locator('#m-power')).toHaveText('170', { timeout: 20_000 });
  expect((await ordres(p)).slice(avant).some((o) => o[0] === 0x05)).toBe(true);
});

const SEANCE = `<workout_file><name>Essai court</name><workout>
<SteadyState Duration="6" Power="0.60"/><SteadyState Duration="6" Power="1.00"/></workout></workout_file>`;
test('séance importée : chaque bloc impose ses watts, puis la séance se termine', async ({ page: p }) => {
  await aller(p, 'workouts');
  await p.locator('#wk-file').setInputFiles({ name: 'essai.zwo', mimeType: 'text/xml', buffer: Buffer.from(SEANCE) });
  await expect(p.locator('#workout-select')).toContainText('Essai court');
  await p.locator('#workout-select').selectOption({ label: 'Essai court (0:12)' });
  await connecte(p);
  await bt(p, { watts: 120, cadence: 88, kmh: 25 });
  await p.locator('#ride-workout').click();
  await p.locator('#btn-start').click();
  await expect.poll(() => consigne(p)).toBe(120);
  await expect.poll(() => consigne(p)).toBe(200);
  await expect(p.locator('#wk-step')).toHaveText('Séance terminée');
  await termine(p);
  await expect.poll(async () => (await sorties(p)).map((s) => s.name)).toEqual(['Essai court']);
});

test('historique : bilan, export .fit relu sans erreur, suppression', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await p.locator('#btn-start').click();
  await p.evaluate(() => { const v = (window as unknown as { __velo: { power(w: number): void; warp(n: number): void } }).__velo; v.power(210); v.warp(1800); });
  await termine(p);
  await expect(p.locator('#summary-sheet')).toBeVisible();
  await p.locator('#close-summary').click();
  await aller(p, 'history');
  await p.locator('#history li').first().click();
  await expect(p.locator('#ride-body')).toContainText('210 W');
  const [f] = await Promise.all([p.waitForEvent('download'), p.locator('#ride-fit').click()]);
  const d = new Decoder(Stream.fromBuffer(readFileSync(await f.path())));
  expect(d.isFIT() && d.checkIntegrity()).toBe(true);
  const { messages: m, errors } = d.read();
  expect(errors).toEqual([]);
  const [t] = m.sessionMesgs!;
  expect(m.recordMesgs!.length).toBeGreaterThanOrEqual(1800);
  expect(t.totalTimerTime).toBe(m.recordMesgs!.length);
  expect(Math.abs(t.avgPower! - 210)).toBeLessThan(4);
  expect(t.totalDistance).toBeGreaterThan(12_000);
  await p.locator('#ride-del').click();
  await expect(p.locator('#history')).toContainText('Aucune sortie');
});

test('appli fermée en pleine sortie : la séance est proposée à la réouverture', async ({ page: p }) => {
  await connecte(p);
  await bt(p, { watts: 190, cadence: 90, kmh: 30 });
  await libre(p); // il pédale déjà : ça part tout seul
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await p.waitForTimeout(31_000);
  await p.reload();
  await expect(p.locator('#draft-sheet')).toBeVisible();
  await p.locator('#draft-save').click();
  await expect.poll(async () => (await sorties(p)).length).toBe(1);
  expect((await sorties(p))[0].durationS).toBeGreaterThanOrEqual(20);
});

test('test FTP en rampe : puissance croissante, résultat, FTP mise à jour', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await mode(p, 'ftp');
  await p.locator('#ft-type').selectOption('ramp');
  await p.locator('#ft-go').click();
  await p.evaluate(() => { const v = (window as unknown as { __velo: { power(w: number): void; warp(n: number): void } }).__velo; v.power(280); v.warp(900); });
  await expect(p.locator('#ft-target')).toHaveText('270 W'); // 11e palier : 70 W au départ, +20 W par minute, quelle que soit l'ancienne FTP
  await p.locator('#ft-stop').click();
  await expect(p.locator('#ft-result-text')).toContainText('Ta FTP estimée');
  await expect(p.locator('#ft-how')).toContainText('Ta meilleure minute est à 280 W');
  await p.locator('#ft-apply').click();
  await expect(p.locator('#ftp')).toHaveValue('210'); // 75 % de la meilleure minute
});

test('test FTP quitté en route : le suivant repart de zéro', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await mode(p, 'ftp');
  await p.locator('#ft-type').selectOption('ramp');
  await p.locator('#ft-go').click();
  await p.evaluate(() => { const v = (window as unknown as { __velo: { power(w: number): void; warp(n: number): void } }).__velo; v.power(400); v.warp(700); });
  await termine(p);
  await p.locator('#close-summary').click();
  await expect(p.locator('#ft-result-text')).toContainText('300 W');
  await p.locator('#ft-close').click();
  await p.locator('#ft-go').click();
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect(p.locator('#ft-est')).toHaveText('--');
});

test('test FTP sans rien de branché : on choisit avec quoi rouler et il part tout seul', async ({ telephone }) => {
  const p = await telephone();
  await aller(p, 'workouts');
  await p.locator('#wk-ftp').click();
  await p.locator('#ft-go').click();
  await p.locator('#rd-sim').click();
  await expect(p.locator('#ft-phase')).toContainText('Échauffement');
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect(p.locator('#ft-target')).toHaveText('56 W'); // 0,8 W/kg pour 70 kg, sans rien saisir
});

test('test FTP de 20 minutes en simulation : la puissance se règle pendant l’effort libre', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#sim-start').click();
  await mode(p, 'ftp');
  await p.locator('#ft-type').selectOption('twenty');
  await p.locator('#ft-go').click();
  await expect(p.locator('#sim-effort')).toBeHidden(); // échauffement : la cible est imposée
  await p.evaluate(() => (window as unknown as { __velo: { warp(n: number): void } }).__velo.warp(1805));
  await expect(p.locator('#ft-phase')).toContainText('Effort 20 min');
  const avant = await nombre(p, 'se-v');
  await p.locator('#sim-effort [data-e="1"]').click();
  await expect.poll(() => nombre(p, 'se-v')).toBeGreaterThan(avant);
});

test('rampe : le résultat dit s’il est fiable, et l’écran quand s’arrêter', () => {
  const rampe = (min: number, cadence = 85, hr = 140): EffortS[] => Array.from({ length: min * 60 }, (_, i) => ({ power: 70 + 20 * Math.floor(i / 60), cadence, hr }));
  const n = (k: number, x: EffortS) => Array.from({ length: k }, () => x);
  const calme = n(120, { power: 70, cadence: 80, hr: 150 });
  expect(judgeRamp(rampe(12), 180)).toMatchObject({ level: 'maybe', bestMinute: 290, ftp: 218, steps: 12 });
  expect(judgeRamp([...rampe(12), ...calme], 180)?.level).toBe('maybe'); // le retour au calme n'est pas une défaillance
  expect(judgeRamp([...rampe(12), ...n(12, { power: 230, cadence: 60 })], 180)?.level).toBe('sure');
  expect(judgeRamp(rampe(12, 85, 172), 180)?.level).toBe('sure');
  expect(judgeRamp([...rampe(12).slice(0, -10), ...n(10, { power: 290, cadence: 62, hr: 150 })], 180)?.level).toBe('sure');
  expect(judgeRamp(rampe(3), 180)?.level).toBe('early');
  expect(judgeRamp(rampe(12).slice(0, 40), 180)).toBeNull();
  expect(rampAdvice(500, 230, n(10, { power: 228, cadence: 85 })).warn).toBe(false);
  expect(rampAdvice(500, 230, n(10, { power: 180, cadence: 85 })).text).toContain('arrête-toi');
  expect(rampAdvice(485, 230, n(10, { power: 180, cadence: 85 })).warn).toBe(false); // le palier vient de monter
});

test('Séances : « Test FTP » ne demande pas la FTP et lance le vrai test', async ({ telephone }) => {
  const p = await telephone();
  await aller(p, 'workouts');
  await p.locator('#ftp').click();
  await p.keyboard.type('245'); // taper remplace l'ancienne valeur
  await p.keyboard.press('Enter');
  await expect(p.locator('#wk-info')).toContainText('FTP 245 W');
  await p.locator('#workout-select').selectOption('ftp-ramp');
  await expect(p.locator('#ftp')).toBeHidden();
  await expect(p.locator('#wk-info')).not.toContainText(/TSS|kJ|245/);
  await p.locator('#ride-workout').click();
  await expect(p.locator('#ft-go')).toBeVisible();
});

test('test FTP sur le home trainer : il reçoit les watts du test, qui montent tout seuls', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  await p.locator('#ride-back').click();
  await connecte(p);
  await bt(p, { watts: 150, cadence: 85, kmh: 27 });
  await aller(p, 'workouts');
  await p.locator('#wk-ftp').click();
  await p.locator('#ft-go').click();
  await expect.poll(() => consigne(p)).toBe(55); // 0,8 W/kg pour 70 kg, à 5 W près
  await p.evaluate(() => (window as unknown as { __velo: { warp(n: number): void } }).__velo.warp(425));
  await expect.poll(() => consigne(p)).toBe(110); // 3e palier : 70 W, puis 20 W de plus par minute
});

test('ceinture cardio : le cœur s’affiche et s’enregistre', async ({ page: p }) => {
  await connecte(p);
  await bt(p, { prochain: 'cardio', bpm: 141, watts: 150, cadence: 85, kmh: 27 });
  await p.locator('#open-devices').click();
  await p.locator('#btn-hr').click();
  await p.locator('#close-devices').click();
  await libre(p); // il pédale déjà : ça part tout seul
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await expect(p.locator('#m-hr')).toHaveText('141');
  await p.waitForTimeout(12_500);
  await termine(p);
  await expect.poll(async () => (await sorties(p))[0]?.samples.at(-1)?.hr).toBe(141);
});

test('ceinture cardio coupée : la valeur s’efface au lieu de rester figée, puis revient', async ({ page: p }) => {
  await connecte(p);
  await bt(p, { prochain: 'cardio', bpm: 141, watts: 150, cadence: 85, kmh: 27 });
  await p.locator('#open-devices').click();
  await p.locator('#btn-hr').click();
  await p.locator('#close-devices').click();
  await libre(p);
  await expect(p.locator('#m-hr')).toHaveText('141');
  await p.evaluate(() => { const d = (window as unknown as { __bt: { dernier: { coupe(): void; injoignable: boolean } } }).__bt.dernier; d.injoignable = true; d.coupe(); });
  await expect(p.locator('#m-hr')).toHaveText('--');
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const b = (window as unknown as { __bt: { bpm: number; dernier: { injoignable: boolean } } }).__bt; b.bpm = 128; b.dernier.injoignable = false; });
  await expect(p.locator('#m-hr')).toHaveText('128', { timeout: 25_000 });
  await termine(p);
  await expect.poll(async () => (await sorties(p))[0]?.samples.some((x) => x.hr === undefined)).toBe(true);
});

test('tapis : la vitesse de la bande fait avancer, la sortie compte comme une course', async ({ page: p }) => {
  await bt(p, { prochain: 'tapis' });
  await p.locator('#open-devices').click();
  await p.locator('#btn-belt').click();
  await p.locator('#belt-find').click();
  await expect(p.locator('#belt-state')).toContainText('Faux tapis est connecté');
  await p.locator('#belt-ok').click();
  await p.locator('#rd-go').click();
  await expect(p.locator('#btn-start')).toContainText('Lance le tapis');
  await bt(p, { kmh: 10 });
  await expect(p.locator('#m-speed')).toHaveText('10,0');
  await expect(p.locator('#m-power')).toHaveText('6:00');
  await p.waitForTimeout(13_000);
  await termine(p);
  await expect.poll(async () => (await sorties(p))[0]?.sport).toBe('run');
  const [s] = await sorties(p);
  expect(Math.abs((s.distanceM / s.durationS) * 3.6 - 10)).toBeLessThan(1);
});

test('T900C : la bande ne part que sur un geste, STOP l’arrête, une reconnexion ne la relance pas', async ({ page: p }) => {
  const kmh = () => p.evaluate(() => (window as unknown as { __bt: { kmh: number } }).__bt.kmh);
  await bt(p, { prochain: 'domyos' });
  await p.locator('#open-devices').click();
  await p.locator('#btn-belt').click();
  await p.locator('#belt-find').click();
  await expect(p.locator('#belt-state')).toContainText('DOMYOS-FAUX est connecté');
  await p.locator('#belt-ok').click();
  await p.locator('#rd-go').click();
  await surLaRoute(p);
  await p.waitForTimeout(4000);
  expect(await kmh()).toBe(0); // connecté, en route : la bande reste arrêtée
  await p.locator('#belt-go').click();
  await expect.poll(kmh).toBe(1); // départ au plus lent
  await expect(p.locator('#btn-start')).toContainText('Pause');
  await bt(p, { touche: 0x0f }); // console : 10 km/h
  await expect.poll(kmh).toBeGreaterThan(1);
  expect(await kmh()).toBeLessThan(4); // par paliers, jamais d'un coup
  await expect.poll(kmh).toBeGreaterThan(3);
  await bt(p, { touche: 0x07 }); // console : STOP
  await expect.poll(kmh, { timeout: 2000 }).toBe(0);
  await p.waitForTimeout(3000);
  expect(await kmh()).toBe(0); // l'accélération en cours est bien oubliée
  await p.evaluate(() => (window as unknown as { __bt: { dernier: { coupe(): void } } }).__bt.dernier.coupe());
  await p.waitForTimeout(7000);
  expect(await kmh()).toBe(0);
});

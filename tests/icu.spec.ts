// Calendrier Intervals.icu : la semaine saisie là-bas remplit le plan de l'appli toute seule.
import type { BrowserContext, Page } from '@playwright/test';
import { blocs, planIcu, type IcuEvent } from '../src/icuplan';
import { expect, page as aller, sorties, surLaRoute, termine, test } from './outils/appli';

const iso = (n = 0) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const ev = (id: number, date: string, x: Partial<IcuEvent> = {}): IcuEvent => ({
  id, start_date_local: `${date}T00:00:00`, category: 'WORKOUT', type: 'Ride', name: `Séance ${id}`, moving_time: 3600,
  workout_doc: { ftp: 250, steps: [{ duration: 600, warmup: true, ramp: true, power: { start: 50, end: 70, units: '%ftp' } }, { reps: 3, steps: [{ duration: 480, power: { value: 95, units: '%ftp' } }, { duration: 240, power: { value: 55, units: '%ftp' } }] }] }, ...x,
});

test('les cibles d’Intervals.icu sont bien lues', () => {
  const lit = (st: object) => { const r = blocs(ev(1, '2027-01-04', { workout_doc: { ftp: 250, steps: [{ duration: 60, ...st }] } }), 200); return [r.steps[0].from, r.steps[0].to, r.estime]; };
  expect(lit({ power: { value: 90, units: '%ftp' } })).toEqual([90, 90, false]);
  expect(lit({ power: { start: 88, end: 94, units: '%ftp' } })).toEqual([91, 91, false]); // une fourchette, pas une rampe
  expect(lit({ ramp: true, power: { start: 50, end: 75, units: '%ftp' } })).toEqual([50, 75, false]);
  expect(lit({ power: { value: 180, units: 'w' } })).toEqual([90, 90, false]);
  expect(lit({ power: { value: 2, units: 'power_zone' }, _power: { value: 165, start: 140, end: 190 } })).toEqual([66, 66, false]); // la zone 2, pas 2 %
  expect(lit({ hr: { value: 70, units: '%hr' } })).toEqual([62, 62, true]);
  const r = blocs(ev(1, '2027-01-04'), 200).steps;
  expect(r).toHaveLength(7);
  expect(r.reduce((t, s) => t + s.durationS, 0)).toBe(2760);
  // sans détail : un bloc, à l'intensité de la charge
  expect(blocs(ev(1, '2027-01-04', { workout_doc: undefined, icu_training_load: 49 }), 200).steps).toMatchObject([{ durationS: 3600, from: 70 }]);
});

test('ce qui est fait suit la séance quand elle change de jour', () => {
  const now = new Date('2027-01-03T19:00:00'), lundi = '2026-12-28'; // dimanche soir
  const a = planIcu([ev(1, '2026-12-29'), ev(2, '2027-01-05'), ev(3, '2027-01-07', { type: 'Run' }), ev(4, '2027-01-08', { type: 'WeightTraining' }), ev(5, '2027-01-10', { category: 'RACE_B' })], 200, lundi, [], null, now);
  expect(a.plan.weeks.map((w) => [w.startDate, w.sessions.map((x) => `${x.day}${x.sport ?? ''}`)])).toEqual([['2026-12-28', ['1']], ['2027-01-04', ['1', '3run', '6race']]]);
  const b = planIcu([ev(9, '2026-12-28'), ev(1, '2026-12-30'), ev(2, '2027-01-05')], 200, lundi, [2], { plan: a.plan, prog: { ...a.prog, done: ['0-0'] } }, now);
  expect(b.prog.done).toEqual(['0-1', '1-0']);
  expect(planIcu([], 200, lundi, [], null, now).plan.weeks).toHaveLength(1);
});

/** Faux Intervals.icu : le calendrier du compte, et ce que l'appli a demandé. */
async function fauxIcu(p: Page | BrowserContext, etat: { evs: IcuEvent[]; faites?: number[]; panne?: boolean }) {
  const vus: { url: URL; auth?: string }[] = [];
  await p.route(/intervals\.icu\/api/, async (route) => {
    const q = route.request(), url = new URL(q.url()), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    vus.push({ url, auth: q.headers().authorization });
    if (etat.panne) return route.fulfill({ status: 500, headers });
    const json = url.pathname.endsWith('/events') ? etat.evs.filter((e) => e.start_date_local.slice(0, 10) >= url.searchParams.get('oldest')! && e.start_date_local.slice(0, 10) <= url.searchParams.get('newest')!) : (etat.faites ?? []).map((id) => ({ id: `i${id}`, paired_event_id: id }));
    return route.fulfill({ status: 200, headers, json });
  });
  return vus;
}
const cleIcu = { icu: JSON.stringify({ athleteId: 'i1', apiKey: 'cle-essai' }) };
const monPlan = async (p: Page) => { await aller(p, 'workouts'); await p.locator('#page-workouts .switch [data-page="plan"]').click(); };

test('à l’écran : relier son compte, et la semaine arrive', async ({ telephone }) => {
  const p = await telephone();
  const etat = { evs: [ev(1, iso(), { name: 'Sweet spot du jour' }), ev(2, iso(7), { name: 'Sortie longue' })], faites: [] as number[], panne: false };
  const vus = await fauxIcu(p.context(), etat);
  await monPlan(p);
  await p.locator('#pi-go').click();
  await p.locator('#icu-id').fill('i1');
  await p.locator('#icu-key').fill('cle-essai');
  await p.locator('#icu-key').blur();
  await p.locator('#close-devices').click();
  await expect(p.locator('#pf-name')).toHaveText('Mon calendrier Intervals.icu');
  await expect(p.locator('.plan-row.next b')).toHaveText('Sweet spot du jour');
  expect(vus[0].auth).toBe(`Basic ${btoa('API_KEY:cle-essai')}`);
  await expect(p.locator('#plan-icu')).toBeHidden(); // pas de renvoi en double
  await p.screenshot({ path: 'test-results/icu-plan.png', fullPage: true });
  // il change son calendrier : la séance faite dehors est cochée, la nouvelle arrive
  etat.evs.push(ev(3, iso(7), { name: 'Ajoutée après' })); etat.faites = [1];
  await p.locator('#pi-go').click();
  await expect(p.locator('#plan-weeks')).toContainText('Ajoutée après');
  await expect(p.locator('#pf-count')).toContainText('1 séance faite sur 3');
  // panne : on garde ce qu'on a
  etat.panne = true;
  await p.locator('#pi-go').click();
  await expect(p.locator('#pi-txt')).toContainText('ne répond pas');
  await expect(p.locator('#plan-weeks')).toContainText('Ajoutée après');
  // arrêté, il ne revient pas tout seul
  etat.panne = false;
  await p.locator('#page-plan details:has(#pf-stop) > summary').click();
  await p.locator('#pf-stop').click();
  await p.reload();
  await monPlan(p);
  await expect(p.locator('#pi-go')).toHaveText('Suivre mon calendrier Intervals.icu');
  await expect(p.locator('#pf-now')).toBeHidden();
});

test('un plan déjà en cours n’est pas remplacé sans demander', async ({ telephone }) => {
  const p = await telephone({ memoire: { ...cleIcu, planProgress: JSON.stringify({ planId: 'ftp8', startedAt: '2026-12-01T10:00:00Z', done: ['0-0'] }) } });
  await fauxIcu(p.context(), { evs: [ev(1, iso(), { name: 'Sweet spot du jour' })] });
  await p.reload();
  await monPlan(p);
  await expect(p.locator('#pf-count')).toContainText('1 séance faite sur 32');
  await p.locator('#pi-go').click(); // la question est acceptée d'office dans les essais
  await expect(p.locator('#pf-name')).toHaveText('Mon calendrier Intervals.icu');
  await aller(p, 'home');
  await p.locator('#h-today-head').click();
  await expect(p.locator('#h-today-name')).toHaveText('Sweet spot du jour');
  await expect(p.locator('#h-today-kicker')).toHaveText('Séance du jour · Intervals.icu');
  await p.screenshot({ path: 'test-results/icu-accueil.png', fullPage: true });
});

test('la sortie d’un proche ne part jamais sur le compte d’un autre', async ({ telephone }) => {
  const compte = { ...cleIcu, icuAuto: '1', icuPlan: '0' };
  const roule = async (p: Page, avant = async () => {}) => {
    const vus = await fauxIcu(p.context(), { evs: [] });
    await avant();
    await p.locator('#h-ready').click();
    await p.locator('#go-free').click();
    await p.locator('#rd-sim').click();
    await surLaRoute(p);
    await p.waitForTimeout(14_000);
    await termine(p);
    await expect.poll(async () => (await sorties(p, await p.evaluate(() => (localStorage.getItem('mpName') === 'Lou' ? '-abcd1234' : '')))).length).toBe(1);
    await p.waitForTimeout(1_500);
    return vus.filter((v) => v.url.pathname.endsWith('/activities') && !v.url.searchParams.has('oldest')).length;
  };
  const [moi, autreProfil, autrePrenom] = await Promise.all([
    telephone({ nom: 'Alix', memoire: compte }),
    telephone({ nom: 'Alix', memoire: { ...compte, profils: '["abcd1234"]', profilActif: 'abcd1234', 'p:abcd1234:mpName': 'Lou', 'p:abcd1234:onboarded': '1', 'p:abcd1234:avAsked': '1', 'p:abcd1234:profile': '{"weightKg":55,"ftp":140}' } }),
    telephone({ nom: 'Alix', memoire: compte }),
  ]);
  const [a, b, c] = await Promise.all([
    roule(moi), // la sienne part, sans question
    roule(autreProfil, async () => { await autreProfil.locator('#qui-list button', { hasText: 'Lou' }).click(); }),
    // une invitation a changé le prénom ; on répond non à la question
    roule(autrePrenom, async () => { await autrePrenom.evaluate(() => { localStorage.setItem('mpName', 'Papi'); window.confirm = () => false; }); }),
  ]);
  expect([a, b, c]).toEqual([1, 0, 0]);
});

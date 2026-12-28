// Plan d'entraînement : création en quatre questions, progression, ressenti, absence.
import { absence, adapte, decale, douce, joursDurs, noter, planFacile, pourquoi, prochaine, type But } from '../src/planfacile';
import { totalDuration, type Workout } from '../src/workout';
import { bt, connecte, expect, page as aller, surLaRoute, termine, test } from './outils/appli';

const LUNDI = new Date('2026-12-28T09:00:00');
const minutes = (w: Workout) => totalDuration(w) / 60;
const max = (w: Workout) => Math.max(...w.steps.map((x) => Math.max(x.from, x.to)));

test('tous les plans simples tiennent leurs promesses', () => {
  const ratés: string[] = [];
  for (const but of ['reprendre', 'forme', 'puissance', 'grimper'] as But[])
    for (const m of [30, 45, 60, 90]) for (const semaines of [4, 8, 12]) for (const jours of [[5, 6], [1, 3, 5], [0, 1, 2], [0, 2, 4, 6], [0, 1, 2, 3, 4, 5, 6]]) {
      const p = planFacile({ but, jours, minutes: m, semaines }, LUNDI);
      const vrai = (ok: boolean, quoi: string) => { if (!ok) ratés.push(`${but} ${m} min, ${semaines} sem., ${jours} : ${quoi}`); };
      vrai(p.weeks.length === semaines, 'nombre de semaines');
      p.weeks.forEach((w, wi) => {
        vrai(w.sessions.map((x) => x.day).join() === jours.join(), 'jours');
        const durs = w.sessions.filter((x) => !x.test && max(x) >= 76);
        vrai(durs.length <= (wi % 4 === 3 ? 0 : but === 'reprendre' ? 1 : 2), 'trop de séances dures');
        vrai(durs.length < 2 || Math.min(durs[1].day! - durs[0].day!, 7 + durs[0].day! - durs[1].day!) > 1, 'séances dures collées');
        for (const x of w.sessions) {
          vrai(!!x.test || (minutes(x) <= m + 0.1 && minutes(x) >= 19.9), `durée de ${x.name}, ${minutes(x)} min`);
          vrai(x.steps.every((s) => s.durationS > 0) && !!pourquoi(x), x.name);
        }
      });
    }
  expect(ratés).toEqual([]);
});

test('les efforts grandissent au fil du plan', () => {
  const p = planFacile({ but: 'puissance', jours: [1, 3, 5], minutes: 60, semaines: 12 }, LUNDI);
  const effort = (wi: number) => p.weeks[wi].sessions.flatMap((x) => (x.test ? [] : x.steps)).filter((s) => s.from >= 86).reduce((t, s) => t + s.durationS, 0) / 60;
  expect(effort(10)).toBeGreaterThan(effort(0) * 1.3);
  // un bloc de moins une semaine plus dure : la même séance ne régresse jamais
  for (const but of ['forme', 'puissance', 'grimper'] as But[]) for (const m of [30, 45, 60, 90]) {
    const vus = new Map<string, number>();
    for (const x of planFacile({ but, jours: [1, 3, 5], minutes: m, semaines: 12 }, LUNDI).weeks.flatMap((w) => w.sessions).filter((y) => !y.test && max(y) >= 76)) {
      const nom = `${x.name.replace(/ \d.*/, '')} ${max(x)}`, t = x.steps.filter((s) => s.from >= 76).reduce((a, s) => a + s.durationS, 0);
      expect(t, `${but} ${m} min : ${x.name}`).toBeGreaterThanOrEqual((vus.get(nom) ?? 0) * 0.9);
      vus.set(nom, t);
    }
  }
});

test('créé en milieu de semaine : on commence tout de suite, en douceur', () => {
  const p = planFacile({ but: 'forme', jours: [1, 3, 5], minutes: 45, semaines: 4 }, new Date('2026-12-31T20:00:00'));
  expect(p.weeks[0]).toMatchObject({ phase: 'Mise en route', startDate: '2026-12-28' });
  expect(p.weeks[0].sessions.map((x) => x.day)).toEqual([3, 5]);
  expect(p.weeks).toHaveLength(5);
  const q = planFacile({ but: 'forme', jours: [1, 3], minutes: 45, semaines: 4 }, new Date('2027-01-03T20:00:00'));
  expect(q.weeks[0].startDate).toBe('2027-01-04');
});

test('jours exigeants jamais collés, même du dimanche au lundi', () => {
  expect(joursDurs([5, 6])).toEqual([5]);
  expect(joursDurs([0, 6])).toEqual([0]);
  expect(joursDurs([0, 1, 6])).toEqual([1, 6]);
  expect(joursDurs([1, 3, 5])).toHaveLength(2);
});

test('ressenti : seuls les efforts changent, dans des limites', () => {
  const p = planFacile({ but: 'puissance', jours: [1, 3, 5], minutes: 60, semaines: 8 }, LUNDI);
  const w = p.weeks[0].sessions.find((x) => max(x) >= 86)!, a = adapte(w, -8);
  expect(max(a)).toBeLessThan(max(w));
  expect(totalDuration(a)).toBe(totalDuration(w));
  expect(a.steps.filter((_, i) => w.steps[i].from < 76)).toEqual(w.steps.filter((s) => s.from < 76));
  let adj = 0; for (let i = 0; i < 9; i++) adj = noter(adj, 'dur');
  expect(adj).toBe(-12);
  expect(max(douce(w))).toBeLessThan(60);
  expect(minutes(douce(w))).toBeLessThan(minutes(w));
});

test('absence : une semaine, on reprend ; trois, on recule un peu et moins fort', () => {
  const g = planFacile({ but: 'forme', jours: [1, 3, 5], minutes: 45, semaines: 8 }, LUNDI);
  const prog = { planId: 'goal', startedAt: '', done: ['0-0', '0-1', '1-0', '1-2', '2-0'] };
  expect(decale(g, prog, new Date('2027-01-17T09:00:00'))).toBeNull(); // semaine 3 en cours
  const un = new Date('2027-01-25T09:00:00'); // semaine 4 vide
  const a = decale(g, prog, un)!;
  expect(a.semaines).toBe(1);
  expect(a.prog.done).toEqual(prog.done);
  expect(prochaine(a.plan, a.prog.done, un)).toMatchObject({ week: 3, date: '2027-01-26' });
  expect(decale(a.plan, a.prog, un)).toBeNull();
  const trois = new Date('2027-02-10T09:00:00');
  const b = decale(g, prog, trois)!;
  expect(b.semaines).toBe(3);
  expect(b.prog).toMatchObject({ done: ['0-0', '0-1'], adj: -5 });
  expect(b.plan.weeks[1].startDate).toBe('2027-02-08');
  expect(absence(b.plan, b.prog.done, trois).semaines).toBe(0);
});

test('à l’écran : créer son plan, le rouler, dire que c’était trop dur', async ({ page: p }) => {
  await aller(p, 'workouts');
  await p.locator('#page-workouts .switch [data-page="plan"]').click();
  await p.locator('#pf-but').getByText('Rouler plus vite').click();
  // tous les jours : il y a toujours une séance aujourd'hui
  for (const b of await p.locator('#pf-jours button[aria-pressed="false"]').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label')!))) await p.locator(`#pf-jours button[aria-label="${b}"]`).click();
  await p.locator('#pf-min').getByText('30 min').click();
  await p.locator('#pf-go').click();
  await expect(p.locator('#pf-name')).toHaveText('Rouler plus vite');
  await expect(p.locator('.plan-week[open] > summary')).toContainText('Cette semaine');
  await expect(p.locator('.plan-row.next')).toHaveCount(1);
  await p.screenshot({ path: 'test-results/plan.png', fullPage: true });
  await connecte(p);
  await p.locator('.plan-row.next').getByRole('button', { name: 'Rouler' }).click();
  await surLaRoute(p);
  await bt(p, { watts: 120, cadence: 85, kmh: 28 });
  if (!(await p.locator('#btn-start').textContent())!.includes('Pause')) await p.locator('#btn-start').click();
  await p.waitForTimeout(62_000);
  await termine(p);
  await expect(p.locator('#sum-feel')).toContainText('Elle compte quand même ?');
  await p.locator('#sum-feel').getByRole('button', { name: 'Oui' }).click();
  await p.screenshot({ path: 'test-results/ressenti.png' });
  await p.locator('#sum-feel').getByRole('button', { name: 'Trop dur' }).click();
  await expect(p.locator('#sum-feel')).toContainText('un peu moins forts');
  const prog = await p.evaluate(() => JSON.parse(localStorage.getItem('planProgress')!));
  expect(prog.done).toHaveLength(1);
  expect(prog.adj).toBe(-4);
  await p.locator('#close-summary').click();
  await aller(p, 'home');
  await p.locator('#h-today-head').click();
  await expect(p.locator('#h-today-kicker')).toContainText('Séance du jour');
});

test('un plan tout fait commencé avant cette version continue', async ({ telephone }) => {
  const p = await telephone({ memoire: { planProgress: JSON.stringify({ planId: 'ftp8', startedAt: '2026-12-01T10:00:00Z', done: ['0-0', '0-1'] }) } });
  await aller(p, 'workouts');
  await p.locator('#page-workouts .switch [data-page="plan"]').click();
  await expect(p.locator('#pf-count')).toContainText('2 séances faites sur 32');
  await expect(p.locator('.plan-row.next b')).toHaveText('Sweet spot 3 × 10 min');
  await p.locator('.plan-row.next').getByRole('button', { name: 'Version douce' }).click();
  await surLaRoute(p);
  await expect(p.locator('#ride-title')).toHaveText('Version douce');
});

test('épreuve à date fixe : le plan se crée et contient des tests FTP', async ({ page: p }) => {
  await aller(p, 'workouts');
  await p.locator('#page-workouts .switch [data-page="plan"]').click();
  await p.locator('#goal-form summary').click();
  await p.locator('#g-create').click();
  await expect(p.locator('#pf-count')).toContainText('épreuve le');
  const g = await p.evaluate(() => JSON.parse(localStorage.getItem('goalPlan')!));
  const tests = g.weeks.filter((w: { sessions: { test?: boolean }[] }) => w.sessions.some((x) => x.test));
  expect(tests.length).toBeGreaterThan(0);
  await p.screenshot({ path: 'test-results/epreuve.png', fullPage: true });
});

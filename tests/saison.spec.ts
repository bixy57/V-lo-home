// Plan de saison : objectifs A, B, C et historique de la personne.
import type { Page } from '@playwright/test';
import { alertes, cocher, epreuvesIcu, niveau, planSaison, lireTemps, reunir, ressentir, trame, type Acte, type Epreuve, type Prio, type Saison } from '../src/saison';
import { temps, vmaDe } from '../src/seances';
import { lundiDe, plusJours } from '../src/icuplan';
import { expect, page as aller, test } from './outils/appli';

const LUNDI = '2026-12-28', NOW = new Date('2026-12-29T09:00:00');
const e = (nom: string, date: string, format: string, prio: Prio): Epreuve => ({ id: nom, nom, date, format, prio });
const EPS = [e('Dix nocturne', '2027-01-10', '10K', 'C'), e('Marathon', '2027-03-21', 'MARATHON', 'A'), e('Tri de mai', '2027-05-09', 'S', 'C'), e('Tri de juin', '2027-06-13', 'L_70_3', 'B'), e('Tri d’août', '2027-08-22', 'S', 'C'), e('Tri de septembre', '2027-09-05', 'M', 'A')];
const S: Saison = { epreuves: EPS, jours: [0, 1, 2, 3, 5, 6], heures: 10, vma: 14.5, css: 115 };
/** Six semaines régulières avant `lundi`. */
const passe = (lundi: string, f = 1): Acte[] => Array.from({ length: 6 }, (_, w) => ([[1, 'run', 50, 8], [3, 'run', 50, 8], [6, 'run', 90, 14], [2, 'bike', 60, 30], [5, 'bike', 90, 45], [4, 'swim', 45, 2]] as [number, Acte['sport'], number, number][])
  .map(([j, sport, min, km]) => ({ debut: `${plusJours(lundi, -7 * (w + 1) + j)}T10:00`, sport, min: min * f, km: km * f }))).flat();
const duree = (x: { steps: { durationS: number }[] }) => x.steps.reduce((t, y) => t + y.durationS, 0) / 60;

test('A, B et C ne se préparent pas pareil', () => {
  const t = trame(EPS, LUNDI), sem = (d: string) => t.find((c) => d >= c.lundi && d < plusJours(c.lundi, 7))!;
  const avant = (d: string, n: number) => sem(plusJours(d, -7 * n)).phase;
  expect([sem('2027-03-21').phase, avant('2027-03-21', 1), avant('2027-03-21', 2)]).toEqual(['Course', 'Affûtage', 'Affûtage']); // A : deux semaines pour un marathon
  expect([sem('2027-06-13').phase, avant('2027-06-13', 1), avant('2027-06-13', 2)]).toEqual(['Course', 'Affûtage', 'Pré-compétition']); // B : une seule
  expect(sem('2027-01-10').phase).toBe('Fondamentale'); // C : la préparation continue
  // chaque course C est rangée dans la préparation de l'objectif qui la suit
  expect(['2027-01-10', '2027-05-09', '2027-08-22'].map((d) => sem(d).but.nom)).toEqual(['Marathon', 'Tri de juin', 'Tri de septembre']);
  expect(sem('2027-03-24').phase).toBe('Récupération');
  expect(t.every((c) => c.phase)).toBe(true);
});

test('la saison respecte les règles, quel que soit le niveau', () => {
  const rates: string[] = [];
  for (const f of [0, 0.4, 1, 1.6]) for (const jours of [[1, 3, 6], [0, 2, 4, 6], [0, 1, 2, 3, 5, 6], [0, 1, 2, 3, 4, 5, 6]]) for (const heures of [5, 8, 12]) {
    const { plan } = planSaison({ ...S, jours, heures }, passe(LUNDI, f), null, NOW)!;
    let pic = 0;
    for (const w of plan.weeks) {
      const vrai = (ok: boolean, quoi: string) => { if (!ok) rates.push(`niveau ${f}, jours ${jours}, ${heures} h, ${w.startDate} : ${quoi}`); };
      const l = w.sessions.filter((x) => x.sport !== 'race'), courses = w.sessions.filter((x) => x.sport === 'race');
      const h = l.reduce((t, x) => t + duree(x), 0) / 60;
      vrai(h <= heures * 1.15 + 0.5, `${h.toFixed(1)} h`);
      vrai(new Set(w.sessions.map((x) => x.id)).size === w.sessions.length, 'identifiants en double');
      vrai(l.every((x) => jours.includes(x.day!) || w.phase === 'Course'), 'jour non choisi');
      vrai(new Set(l.map((x) => x.day)).size <= 6 || w.phase === 'Course', 'pas de repos');
      vrai(l.every((x) => duree(x) >= 10 && x.steps.every((y) => y.durationS > 0)), 'séance vide');
      for (const c of courses) vrai(!l.some((x) => x.day === c.day || (x.day === c.day! - 1 && duree(x) > 90)), 'grosse séance la veille ou le jour d’une course');
      if (/Fond|Spéc|Pré/.test(w.phase)) { vrai(!pic || h <= pic * 1.35 + 1, `de ${pic.toFixed(1)} à ${h.toFixed(1)} h`); pic = Math.max(pic, h); }
    }
  }
  expect(rates).toEqual([]);
});

test('le plan part de l’historique : qui court plus commence plus haut', () => {
  const kmPied = (f: number) => planSaison(S, passe(LUNDI, f), null, NOW)!.plan.weeks[2].runMin!;
  expect(kmPied(1)).toBeGreaterThan(kmPied(0.4) * 1.4);
  expect(niveau(S, passe(LUNDI), LUNDI)).toMatchObject({ run: 30, bike: 2.5, swim: 2, longRun: 90 });
  // trois semaines sans rien : on ne repart pas au même niveau
  expect(niveau(S, passe(LUNDI).filter((a) => a.debut < plusJours(LUNDI, -21)), LUNDI).run).toBeLessThan(16);
  // sans historique, ce que la personne indique
  expect(niveau({ ...S, saisie: { run: 25 } }, [], LUNDI).run).toBe(25);
  expect(alertes(planSaison(S, [], null, NOW)!.plan).join()).toContain('Vise de finir');
  // la même sortie, envoyée de l'appli vers Intervals.icu, ne compte qu'une fois
  const a: Acte = { debut: '2026-12-20T10:00', sport: 'bike', min: 60, km: 30 };
  expect(reunir([a, { ...a, sport: 'run' }], [{ ...a, debut: '2026-12-20T10:02' }])).toHaveLength(2);
});

test('gros volume et sortie longue courte : le plan ne fait pas baisser le kilométrage', () => {
  // 55 km par semaine en cinq sorties, la plus longue de 18 km
  const hist = Array.from({ length: 6 }, (_, w) => ([[1, 62, 11], [2, 57, 10], [3, 50, 9], [5, 40, 7], [6, 104, 18]] as const).map(([j, min, km]): Acte => ({ debut: `${plusJours(LUNDI, -7 * (w + 1) + j)}T10:00`, sport: 'run', min, km }))).flat();
  for (const [jours, heures] of [[[0, 1, 2, 3, 5, 6], 8], [[0, 1, 2, 3, 5, 6], 10], [[1, 3, 4, 5, 6], 8]] as const) {
    const w = planSaison({ ...S, jours: [...jours], heures }, hist, null, NOW)!.plan.weeks.slice(0, 9), km = (i: number) => w[i].sessions.reduce((t, x) => t + (x.sport === 'run' ? x.km ?? 0 : 0), 0);
    const longues = w.map((x) => Math.max(0, ...x.sessions.filter((y) => y.name.includes('longue') && y.sport === 'run').map(duree)));
    for (const i of [2, 4, 5, 6, 8]) expect(km(i), `semaine ${i}, ${jours.length} jours`).toBeGreaterThan(52);
    expect(Math.max(...[2, 4, 5, 6, 8].map(km))).toBeLessThan(72);
    // à côté : deux fois 45 min de vélo, pas de natation
    for (const i of [2, 4, 5, 6, 8]) { expect(w[i].sessions.filter((x) => !x.sport).map(duree)).toEqual([45, 45]); expect(w[i].swimKm).toBeUndefined(); }
    expect(Math.max(...longues)).toBeGreaterThanOrEqual(150);
    expect(longues[2]).toBeLessThanOrEqual(130); // on allonge petit à petit
  }
});

test('chaque semaine, la suite se recale sur ce qui a été fait', () => {
  const hist = passe(LUNDI), a = planSaison(S, hist, null, NOW)!;
  a.prog.done = cocher(a.plan, a.prog, [{ debut: `${plusJours(LUNDI, a.plan.weeks[0].sessions[0].day!)}T08:00`, sport: a.plan.weeks[0].sessions[0].sport as 'run' ?? 'bike', min: 80, km: 10 }]);
  expect(a.prog.done).toEqual(['0-0']);
  const plus3 = new Date('2027-01-19T09:00:00'), suivi: Acte[] = a.plan.weeks.slice(0, 3).flatMap((w) => w.sessions.filter((x) => x.sport !== 'gym').map((x): Acte => ({ debut: `${plusJours(w.startDate, x.day!)}T10:00`, sport: x.sport === 'swim' ? 'swim' : x.sport === 'run' ? 'run' : 'bike', min: duree(x), km: x.km ?? 10 })));
  const tout = planSaison(S, [...hist, ...suivi], a, plus3)!, rien = planSaison(S, hist, a, plus3)!;
  expect(tout.plan.weeks.slice(0, 3)).toEqual(a.plan.weeks.slice(0, 3)); // le passé ne bouge pas
  expect(tout.prog.done).toContain('0-0');
  const pied = (p: typeof tout) => p.plan.weeks.slice(4, 7).reduce((t, w) => t + (w.runMin ?? 0), 0);
  expect(pied(rien)).toBeLessThan(pied(tout) * 0.9);
  // un objectif ajouté en cours de semaine : ce qui est coché reste coché
  const coche = { ...tout, prog: { ...tout.prog, done: [...tout.prog.done, '3-0'] } }, nom = tout.plan.weeks[3].sessions[0].name;
  const plus = planSaison({ ...S, epreuves: [...EPS, e('Semi', '2027-02-14', 'SEMI', 'C')] }, hist, coche, new Date('2027-01-21T09:00:00'))!;
  expect(plus.plan.weeks[3].sessions[Number(plus.prog.done.find((k) => k.startsWith('3-'))!.split('-')[1])].name).toBe(nom);
  expect(plus.plan.weeks[6].sessions.some((x) => x.name.includes('Semi'))).toBe(true);
  expect(planSaison(S, hist, a, new Date('2027-09-20T09:00:00'))).toBeNull(); // saison finie
});

test('les courses A, B et C d’Intervals.icu sont reconnues', () => {
  const l = epreuvesIcu([{ id: 1, category: 'RACE_A', name: 'Marathon de printemps', type: 'Run', distance: 42195, start_date_local: '2027-03-21T09:00:00' }, { id: 2, category: 'RACE_B', name: 'Triathlon L du lac', start_date_local: '2027-06-13T08:00:00' }, { id: 3, category: 'RACE_C', name: 'Corrida', type: 'Run', distance: 10000, start_date_local: '2027-01-10T18:00:00' }, { id: 4, category: 'WORKOUT', start_date_local: '2027-01-10T18:00:00' }]);
  expect(l.map((x) => [x.format, x.prio])).toEqual([['MARATHON', 'A'], ['L_70_3', 'B'], ['10K', 'C']]);
});

test('les allures viennent d’un vrai chrono et restent réalistes', () => {
  expect(vmaDe({ km: 10, min: 50 })).toBeCloseTo(13.3, 0); // tables de Daniels : VDOT 40
  expect(vmaDe({ km: 5, min: 20 })).toBeGreaterThan(vmaDe({ km: 5, min: 25 }));
  // même chrono sur 10 km, moins de kilomètres par semaine : marathon plus lent
  expect(temps({ km: 10, min: 45 }, 42.2, 30)).toBeGreaterThan(temps({ km: 10, min: 45 }, 42.2, 70) + 8);
  const vise = (min?: number) => planSaison({ ...S, chrono: { km: 10, min: 46 }, epreuves: EPS.map((x) => (x.nom === 'Marathon' ? { ...x, vise: min } : x)) }, passe(LUNDI), null, NOW)!.plan;
  const allure = (p: ReturnType<typeof vise>) => p.weeks.flatMap((w) => w.sessions).find((x) => x.name.includes('Allure marathon'))!.note!;
  expect(vise().estim!.Marathon).toBeGreaterThan(205); expect(vise().estim!.Marathon).toBeLessThan(230);
  expect(allure(vise(150))).toBe(allure(vise(170))); // 2 h 30 ne fait pas courir à une allure intenable
  expect(alertes(vise(150)).join()).toContain('trop rapide');
  expect(allure(vise(240))).not.toBe(allure(vise()));
  expect(planSaison({ ...S, chrono: { km: 10, min: 46 } }, [], null, NOW)!.plan.estim!.Marathon).toBeUndefined(); // sans kilomètres, pas de promesse
  expect(ressentir(S, 'run', 'dur').adj!.run).toBe(-2);
  expect([lireTemps('48:30'), lireTemps('1:45:00'), lireTemps('3h45'), lireTemps('48')]).toEqual([48.5, 105, 225, undefined]);
});

test('la qualité : volume facile, séances variées, durées justes', () => {
  const rates: string[] = [];
  for (const f of [0.4, 1, 1.6]) for (const chrono of [{ km: 10, min: 40 }, { km: 10, min: 62 }]) {
    const { plan } = planSaison({ ...S, chrono }, passe(LUNDI, f), null, NOW)!, vrai = (ok: boolean, quoi: string) => { if (!ok) rates.push(`niveau ${f}, ${chrono.min} min : ${quoi}`); };
    let pic = 0;
    for (const w of plan.weeks) {
      const pied = w.sessions.filter((x) => x.sport === 'run');
      for (const x of w.sessions) {
        vrai(!/:60|NaN|undefined|Infinity/.test(`${x.name} ${x.note ?? ''} ${x.icu ?? ''}`), `texte de ${x.name}`);
        vrai(Math.abs(duree(x) / 5 - Math.round(duree(x) / 5)) < 0.01 || x.sport === 'race' || !!x.test, `durée de ${x.name} : ${duree(x)}`);
      }
      const dures = w.sessions.filter((x) => x.dure);
      vrai(dures.length <= 4, `${dures.length} séances dures`);
      const forts = dures.filter((x) => x.sport !== 'swim').map((x) => x.day!).sort();
      vrai(new Set(forts).size === forts.length, `deux grosses séances le même jour, ${w.startDate}`);
      const longue = Math.max(0, ...pied.filter((x) => x.name.includes('longue')).map(duree));
      if (/Fond|Spéc|Pré/.test(w.phase) && longue) { vrai(!pic || longue <= pic + 20, `sortie longue de ${pic} à ${longue} min`); pic = Math.max(pic, longue); }
    }
    // entre 70 et 95 % du temps à vélo sous 76 % de la FTP
    const blocs = plan.weeks.flatMap((w) => w.sessions).filter((x) => !x.sport && !x.test).flatMap((x) => x.steps), som = (l: typeof blocs) => l.reduce((t, x) => t + x.durationS, 0);
    const doux = som(blocs.filter((x) => Math.max(x.from, x.to) < 76)) / som(blocs);
    vrai(doux > 0.7 && doux < 0.95, `${Math.round(doux * 100)} % facile à vélo`);
    const sortes = new Set(plan.weeks.flatMap((w) => w.sessions).filter((x) => x.dure).map((x) => x.name.replace(/[\d×].*/, '')));
    if (f >= 1) vrai(sortes.size >= 12, `seulement ${sortes.size} sortes de séances dures`);
  }
  expect(rates).toEqual([]);
});

const monPlan = async (p: Page) => { await aller(p, 'workouts'); await p.locator('#page-workouts .switch [data-page="plan"]').click(); };
async function ajoute(p: Page, nom: string, format: string, date: string, prio: Prio) {
  await p.locator('#sa-add').click();
  await p.locator('#sa-nom').fill(nom); await p.locator('#sa-format').selectOption(format); await p.locator('#sa-date').fill(date);
  await p.locator(`#sa-prio button[aria-label="Priorité ${prio}"]`).click();
  await p.locator('#sa-ok').click();
}

test('à l’écran : ses objectifs, son historique, et le plan de chacun à part', async ({ telephone }) => {
  const lundi = lundiDe(new Date()), dans = (n: number) => plusJours(lundi, n);
  const p = await telephone({ memoire: { icu: JSON.stringify({ athleteId: 'i1', apiKey: 'cle-essai' }), icuPlan: '0', profils: '["abcd1234"]', 'p:abcd1234:mpName': 'Lou', 'p:abcd1234:onboarded': '1', 'p:abcd1234:avAsked': '1', 'p:abcd1234:profile': '{"weightKg":55,"ftp":140}' } });
  await p.context().route(/intervals\.icu\/api/, (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, q = route.request();
    if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    const json = !q.url().includes('/activities') ? [] : passe(lundi).map((a, i) => ({ id: `i${i}`, start_date_local: `${a.debut}:00`, type: { run: 'Run', bike: 'VirtualRide', swim: 'Swim' }[a.sport], moving_time: a.min * 60, distance: a.km * 1000 }));
    return route.fulfill({ status: 200, headers, json });
  });
  await p.reload();
  await p.locator('#qui-list button', { hasText: 'Alix' }).click();
  await monPlan(p);
  await ajoute(p, 'Marathon d’essai', 'MARATHON', dans(83), 'A');
  await ajoute(p, 'Dix d’essai', '10K', dans(13), 'C');
  await ajoute(p, 'Tri d’essai', 'M', dans(160), 'B');
  await expect(p.locator('#sa-list li').first()).toContainText('Prépare Marathon d’essai');
  await p.locator('#sa-histo > summary').click();
  await expect(p.locator('#sa-vol tr').first()).toContainText('30 km');
  await p.screenshot({ path: 'test-results/saison-objectifs.png', fullPage: true });
  await p.locator('#sa-histo > summary').click();
  await p.locator('#sa-go').click();
  await expect(p.locator('#pf-name')).toHaveText('Ma saison');
  await expect(p.locator('.plan-week').nth(1)).toContainText('Dix d’essai');
  await expect(p.locator('.plan-week[open]').first()).toContainText('Cap sur Marathon d’essai (A)');
  await p.locator('.plan-week').nth(1).locator('> summary').click();
  await p.screenshot({ path: 'test-results/saison-plan.png', fullPage: true });
  await p.locator('#sa-plus > summary').click();
  await p.locator('#sa-chrono-d').selectOption('10');
  await p.locator('#sa-chrono').fill('46:00'); await p.locator('#sa-chrono').blur();
  await expect(p.locator('#sa-list button.A', { hasText: 'Marathon d’essai' })).toContainText('Attendu : 3 h');
  await p.screenshot({ path: 'test-results/saison-allures.png', fullPage: true });
  // une date change : le plan suit
  const nb = await p.locator('.plan-week').count();
  await p.locator('#sa-list button', { hasText: 'Tri d’essai' }).click();
  await p.locator('#sa-date').fill(dans(167));
  await p.locator('#sa-ok').click();
  await expect(p.locator('.plan-week')).toHaveCount(nb + 1);
  await aller(p, 'home');
  await p.screenshot({ path: 'test-results/saison-accueil.png', fullPage: true });
  await expect(p.locator('#h-goal-name')).toContainText('Marathon d’essai');
  // l'autre personne de l'appareil n'a ni ces objectifs, ni cet historique
  await p.evaluate(() => { localStorage.setItem('profilActif', 'abcd1234'); sessionStorage.setItem('quiRoule', '1'); });
  await p.reload();
  await monPlan(p);
  await expect(p.locator('#sa-list li')).toHaveCount(0);
  await expect(p.locator('#sa-vol')).not.toContainText('km');
});

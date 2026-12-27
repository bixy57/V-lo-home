// Plusieurs personnes sur le même appareil : chacune ses mesures et ses sorties, la première ne perd rien.
import { expect, sorties, surLaRoute, termine, test } from './outils/appli';
import type { Page } from '@playwright/test';

const profil = async (p: Page) => { await p.locator('#open-profile').click(); };
const memoire = (p: Page) => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => !/^(p:|profil|meteo|gfxAuto|heroPic)/.test(k)).map((k) => [k, Object.getOwnPropertyDescriptor(localStorage, k)!.value as string])));

test('ajouter une personne, rouler, revenir : rien ne se mélange', async ({ telephone }) => {
  const p = await telephone({ nom: 'Alix', memoire: { onboarded: '1', planProgress: '{"planId":"x"}' } });
  await expect(p.locator('#qui-sheet')).toBeHidden(); // seul sur l'appareil : aucune question
  await p.locator('#h-ready').click();
  await p.locator('#go-free').click();
  await p.locator('#rd-sim').click();
  await surLaRoute(p);
  await p.waitForTimeout(12_000);
  await termine(p);
  await expect.poll(async () => (await sorties(p)).length).toBe(1);
  await p.goto('');
  const avant = await memoire(p);

  await profil(p);
  await p.locator('#open-qui').click();
  await p.locator('#qui-plus').click();
  await p.locator('#qui-nom').fill('Lou <b>');
  await p.locator('#qui-form button').click();
  await expect(p.locator('#ob-title')).toHaveText('Bienvenue Lou <b>');
  await p.locator('#ob-weight').fill('55');
  await p.locator('#ob-next').click();
  await p.locator('#rd-sim').click();
  await surLaRoute(p);
  await p.waitForTimeout(12_000);
  await termine(p);
  await expect(p.locator('#h-hello')).toContainText('Lou <b>');
  await expect(p.locator('#h-last-name')).not.toHaveText('Pas encore de sortie');
  expect(await sorties(p)).toHaveLength(1); // la base de la première personne n'a pas bougé
  expect(await memoire(p)).toEqual(avant);
  await profil(p);
  await expect(p.locator('#p-weight')).toHaveValue('55');

  await p.locator('#open-qui').click();
  await p.locator('#qui-list button', { hasText: 'Alix' }).click();
  await expect(p.locator('#h-hello')).toContainText('Alix');
  await profil(p);
  await expect(p.locator('#p-weight')).toHaveValue('70');
  await expect(p.locator('#p-ftp')).toHaveValue('200');

  // supprimer Lou n'enlève que Lou
  await p.locator('#open-qui').click();
  await p.locator('#qui-gerer').click();
  await p.locator('[data-del]').click();
  await expect(p.locator('#qui-list .qui-row')).toHaveCount(1);
  expect(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('p:')))).toEqual([]);
  expect(await sorties(p)).toHaveLength(1);
});

test('à plusieurs, l’ouverture demande qui roule', async ({ telephone }) => {
  const p = await telephone({ memoire: { profils: '["abcd1234"]', 'p:abcd1234:mpName': 'Lou', 'p:abcd1234:onboarded': '1', 'p:abcd1234:profile': '{"weightKg":55,"ftp":140}' } });
  await expect(p.locator('#qui-sheet')).toBeVisible();
  await p.locator('#qui-list button', { hasText: 'Lou' }).click();
  await expect(p.locator('#h-hello')).toContainText('Lou');
  await expect(p.locator('#qui-sheet')).toBeHidden(); // pas demandé deux fois
  await profil(p);
  await expect(p.locator('#p-ftp')).toHaveValue('140');
  await p.locator('#close-profile').click();
});

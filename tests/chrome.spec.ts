// Sur Android, l'accueil ouvert hors de Chrome y emmène : une seule tentative, jamais de boucle, et personne n'est bloqué.
import { test, expect } from './outils/appli';
import type { Page } from '@playwright/test';

const ua = (fin: string, modele = 'SM-A546B') => ({ userAgent: `Mozilla/5.0 (Linux; Android 14; ${modele}) AppleWebKit/537.36 (KHTML, like Gecko) ${fin}` });
const SAMSUNG = ua('SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36');
const CHROME = ua('Chrome/143.0.0.0 Mobile Safari/537.36');
const INTEGRE = ua('Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36', 'SM-A546B; wv');
const feuille = (p: Page) => p.locator('#chrome-sheet');
const tente = (p: Page) => p.evaluate(() => sessionStorage.getItem('chromeTente'));

test('Samsung Internet : tentative unique, puis le bouton, puis « Continuer ici »', async ({ telephone }) => {
  const p = await telephone({ neuf: true, contexte: SAMSUNG });
  await expect(feuille(p)).toBeVisible();
  expect(await tente(p)).toBe('1');
  const lien = (await p.locator('#chr-go').getAttribute('href'))!;
  expect(lien).toMatch(/^intent:\/\/localhost:4173\/#Intent;scheme=http;package=com\.android\.chrome;S\.browser_fallback_url=[^;]+;end$/);
  expect(decodeURIComponent(lien)).toContain('http://localhost:4173/?ici=1;end');
  // retour d'une tentative refusée : le bouton, sans nouvelle tentative
  await p.evaluate(() => sessionStorage.removeItem('chromeTente'));
  await p.goto('?essai=1');
  await expect(feuille(p)).toBeVisible();
  expect(await tente(p)).toBeNull();
  expect(new URL(p.url()).search).toBe('');
  await p.locator('#chr-ici').click();
  await expect(feuille(p)).toBeHidden();
  await expect(p.locator('#onboard')).toBeVisible();
});

test('sans Chrome sur le téléphone : retour à l’appli, premier lancement normal', async ({ telephone }) => {
  const p = await telephone({ neuf: true, contexte: SAMSUNG, adresse: '?ici=1' });
  await expect(p.locator('#onboard')).toBeVisible();
  await expect(feuille(p)).toBeHidden();
  await p.reload();
  await expect(p.locator('#onboard')).toBeVisible();
  await expect(feuille(p)).toBeHidden();
});

test('page intégrée d’une autre appli : le bouton seulement', async ({ telephone }) => {
  const p = await telephone({ neuf: true, contexte: INTEGRE });
  await expect(feuille(p)).toBeVisible();
  expect(await tente(p)).toBeNull();
});

test('dans Chrome, ou déjà utilisée ailleurs : rien ne change', async ({ telephone }) => {
  const a = await telephone({ neuf: true, contexte: CHROME });
  await expect(a.locator('#onboard')).toBeVisible();
  await expect(feuille(a)).toBeHidden();
  const b = await telephone({ contexte: SAMSUNG });
  await expect(b.locator('#h-ready')).toBeVisible();
  await expect(feuille(b)).toBeHidden();
  expect(await tente(b)).toBeNull();
});

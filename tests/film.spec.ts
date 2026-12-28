import { test, expect, connecte, libre, page as aller } from './outils/appli';

const lecture = () => { const v = document.querySelector<HTMLVideoElement>('#film')!; return { joue: !v.paused && v.currentTime > 0, sources: v.childElementCount, muet: v.muted, film: document.body.classList.contains('film') }; };

test('accueil : le film tourne sans son, et s’arrête dès qu’on quitte l’accueil', async ({ telephone }) => {
  const p = await telephone();
  await expect.poll(() => p.evaluate(lecture)).toEqual({ joue: true, sources: 2, muet: true, film: true });
  expect(await p.locator('#film').evaluate((v: HTMLVideoElement) => v.currentSrc)).toContain('film/haut.');
  await aller(p, 'route');
  await expect.poll(async () => (await p.evaluate(lecture)).joue).toBe(false);
  await aller(p, 'home');
  await expect.poll(async () => (await p.evaluate(lecture)).joue).toBe(true);
  await connecte(p);
  await libre(p);
  await expect.poll(() => p.evaluate(lecture)).toMatchObject({ joue: false, sources: 0, film: false }); // le décodeur est rendu au monde 3D
});

test('accueil : image fixe si on coupe le film ou si on demande moins d’animations', async ({ telephone }) => {
  const coupe = await telephone({ memoire: { film: '0' } }), calme = await telephone({ contexte: { reducedMotion: 'reduce' } });
  for (const p of [coupe, calme]) {
    await p.waitForTimeout(2500);
    expect(await p.evaluate(lecture)).toMatchObject({ joue: false, sources: 0, film: false });
    await expect(p.locator('.hero-bg')).toBeVisible();
  }
});

test('accueil : la musique part au premier toucher, se coupe au bouton et se tait dès qu’on quitte l’accueil', async ({ telephone }) => {
  const p = await telephone({ adresse: '?mesure' });
  const musique = () => p.evaluate(() => (window as unknown as { __velo: { musique: { playing: boolean; clock: string } } }).__velo.musique);
  // l'adresse de mesure ouvre l'écran de roulage : on en revient par la flèche
  const accueil = async () => { await p.locator('#sim-start').click(); await p.locator('#ride-back').click(); };
  const son = p.locator('#h-son');
  await expect(son).toHaveAttribute('aria-pressed', 'false');
  expect(await musique()).toEqual({ playing: false, clock: 'absent' }); // rien n'est chargé avant un geste
  await accueil();
  await expect(son).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(musique).toEqual({ playing: true, clock: 'running' });
  await aller(p, 'route');
  await expect.poll(musique).toEqual({ playing: false, clock: 'suspended' });
  await aller(p, 'home');
  await expect.poll(musique).toEqual({ playing: true, clock: 'running' });
  await son.click();
  await expect.poll(musique).toEqual({ playing: false, clock: 'suspended' });
  await p.reload();
  await accueil();
  await expect(son).toHaveAttribute('aria-pressed', 'false'); // le choix est retenu
  expect((await musique()).playing).toBe(false);
});

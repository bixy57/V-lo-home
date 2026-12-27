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

// Ajoute aux rues livrées de Gand les toits, hauteurs et arbres du relevé laser de la Flandre, avec le même code que l'appli (src/lidar.ts).
// À lancer depuis la racine, « npx vite --port 5199 » ouvert à côté : node tools/gand/laser.mjs
import { createRequire } from 'module'; import fs from 'fs';
const { chromium } = createRequire('/')('playwright'), b = await chromium.launch({ args: ['--ignore-certificate-errors'] });
await Promise.all([1, 2, 3, 4].map(async (n) => {
  const p = await b.newPage(), f = `public/real/gand-${n}.json`; p.on('pageerror', (e) => console.log(e.message));
  await p.goto('http://localhost:5199/tools/apercu.html');
  const out = await p.evaluate(async (n) => {
    const { scan } = await import('/src/lidar.ts'), { parseGpx, positionAt } = await import('/src/route.ts'), { KZ, kxAt } = await import('/src/real.ts');
    const c = await (await fetch(`/real/gand-${n}.json`)).json(), r = parseGpx(await (await fetch(`/routes/gand-${n}.gpx`)).text()), k = kxAt(c.lat), path = [];
    for (let d = 0; d <= r.lengthM; d += 15) { const q = positionAt(r, d); path.push([(q.lon - c.lon) * k, (q.lat - c.lat) * KZ]); }
    const before = c.n.length, t = performance.now(), ok = await scan(c, path, AbortSignal.timeout(280000), false);
    return { ok, s: Math.round((performance.now() - t) / 1000), arbres: c.n.length - before, toits: c.b.filter((q) => q[6] > 0).length, sur: c.b.length, c: JSON.stringify(c) };
  }, n);
  if (out.ok) fs.writeFileSync(f, out.c);
  console.log(n, { ...out, c: out.c.length });
}));
await b.close();

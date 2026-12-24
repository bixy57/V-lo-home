// Après la compilation, sur GitHub : ajoute à dist les fichiers de la version encore en ligne. Un téléphone qui garde
// l'ancienne page (jusqu'à 10 min) trouve ainsi toujours ses fichiers, au lieu d'un écran noir.
import { existsSync, writeFileSync } from 'node:fs';
const SITE = process.env.SITE ?? 'https://bixy57.github.io/V-lo-home/';
if (process.env.GITHUB_ACTIONS || process.env.SITE) {
  try {
    const get = async (p) => { const r = await fetch(SITE + p, { cache: 'no-store', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${p} : ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
    const names = (t) => [...String(t).matchAll(/[\w.-]+-[\w-]{8}\.(?:js|css|woff2?)/g)].map((m) => m[0]);
    const todo = [...names(await get('index.html')), ...names(await get('tv.html'))], seen = new Set();
    let kept = 0;
    while (todo.length) {
      const n = todo.pop();
      if (seen.has(n)) continue;
      seen.add(n);
      const to = `dist/assets/${n}`;
      if (existsSync(to)) continue;
      const data = await get(`assets/${n}`).catch(() => null);
      if (!data) continue;
      writeFileSync(to, data); kept++;
      if (/\.(js|css)$/.test(n)) todo.push(...names(data));
    }
    console.log(`Version précédente : ${kept} fichiers gardés`);
  } catch (e) { console.log(`Version précédente non gardée : ${e.message}`); } // ne bloque jamais une mise en ligne
}

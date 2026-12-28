// « Mon personnage » : portrait, tenue complète en un toucher, ou pièce par pièce.
import { loadProgress, saveProgress, levelOf, lookWorn, BIKES, GLASSES, GLOVES, HAIRS, HELMETS, JERSEYS, LOOKS, Outfit } from './progress';
import { chooseFace, myFace, setMyFace } from './faces';
import { $, show } from './ui';

/** Les tenues complètes, en images ; la même liste sert pour moi et pour la fiche d'un proche. */
export function lookCards(el: HTMLElement, sel: string | undefined, pick: (id: string) => void) {
  el.innerHTML = LOOKS.map((l) => `<button type="button" class="look${l.id === sel ? ' sel' : ''}" data-l="${l.id}" aria-pressed="${l.id === sel}"><img src="${l.img}" width="101" height="160" alt="" loading="lazy" />${l.name}</button>`).join('');
  el.onclick = (e) => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-l]')?.dataset.l; if (id) pick(id); };
}
/** Le portrait dans son rond, avec les boutons pour le choisir ou l'enlever. */
export function faceRow(id: string, img: string, set: (img: string) => void) {
  const el = $(id);
  el.innerHTML = `${img ? `<img src="${img}" alt="" />` : '<i></i>'}<div><button type="button" class="secondary">${img ? 'Changer de portrait' : 'Choisir un portrait'}</button>${img ? '<button type="button" class="linkbtn">Enlever</button>' : ''}</div>`;
  el.querySelector<HTMLElement>('.secondary')!.onclick = () => chooseFace(set);
  const off = el.querySelector<HTMLElement>('.linkbtn');
  if (off) off.onclick = () => set('');
}

export function setupCharacter(h: { changed(): void }) {
  const change = (o: Partial<Outfit>) => { saveProgress({ ...loadProgress(), ...o }); h.changed(); render(); };
  function render() {
    const p = loadProgress(), lv = levelOf(p.xp).level;
    faceRow('me-face', myFace(), (img) => { setMyFace(img); h.changed(); render(); });
    lookCards($('me-looks'), lookWorn(p)?.id, (id) => change(LOOKS.find((l) => l.id === id)!.wear));
    const row = <K extends keyof Outfit>(id: string, items: { id: string; name: string; level: number; badge?: string }[], key: K, color: (id: string) => string) => {
      const el = $(id), sel = items.find((x) => x.id === p[key]) ?? items[0];
      el.innerHTML = '';
      for (const it of items) {
        const b = document.createElement('button');
        b.className = `kit${it === sel ? ' sel' : ''}`;
        const ferme = it.badge ? !p.badges.includes(it.badge) : it.level > lv;
        b.disabled = ferme;
        b.innerHTML = `<i class="sw" style="background:${color(it.id)}"></i>${ferme ? (it.badge ? 'Mode histoire' : `Niveau ${it.level}`) : it.name}`;
        b.onclick = () => change({ [key]: it.id });
        el.append(b);
      }
    };
    const by = <T extends { id: string }>(l: T[], id: string) => l.find((x) => x.id === id)!;
    row('kit-jerseys', JERSEYS, 'jersey', (id) => { const j = by(JERSEYS, id); return j.pattern === 'duo' ? `linear-gradient(90deg, ${j.stripe} 20%, ${j.base} 80%)` : j.pattern === 'fade' ? `linear-gradient(${j.base} 35%, ${j.stripe} 75%)` : `linear-gradient(180deg, ${j.base} 55%, ${j.stripe} 55%)`; });
    row('kit-helmets', HELMETS, 'helmet', (id) => by(HELMETS, id).color);
    row('kit-bikes', BIKES, 'bike', (id) => { const b = by(BIKES, id); return b.fade ? `linear-gradient(90deg, #15171b 25%, ${b.color} 75%)` : b.color; });
    row('kit-glasses', GLASSES, 'glasses', (id) => { const g = by(GLASSES, id); return g.rim ? `radial-gradient(${g.color} 45%, ${g.rim} 50%)` : g.color; });
    row('kit-gloves', GLOVES, 'gloves', (id) => by(GLOVES, id).color);
    row('kit-hairs', HAIRS, 'hair', (id) => by(HAIRS, id).color);
  }
  for (const b of document.querySelectorAll<HTMLElement>('[data-me]')) b.onclick = () => { render(); show('me-sheet', true); };
  $('me-close').onclick = () => show('me-sheet', false);
  $('me-sheet').onclick = (e) => { if (e.target === $('me-sheet')) show('me-sheet', false); };
}

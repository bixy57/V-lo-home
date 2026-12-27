// « Qui roule ? » : choisir, ajouter ou supprimer une personne. Demandé à l'ouverture dès qu'il y a plusieurs profils.
import { actif, ajouter, choisir, personnes, supprimer } from './profils';
import { validFace } from './faces';
import { $, esc, ico, show, toast } from './ui';

const VU = 'quiRoule';

export function setupQuiRoule(h: { empeche(): string }) {
  const nom = $<HTMLInputElement>('qui-nom');
  let gerer = false;
  const fermer = () => { sessionStorage.setItem(VU, '1'); show('qui-sheet', false); };

  function render() {
    const l = personnes();
    $('qui-list').innerHTML = l.map((p) => `<div class="qui-row"><button class="h-row" data-id="${p.id}"${p.id === actif ? ' aria-current="true"' : ''}>${validFace(p.portrait) ? `<img src="${p.portrait}" alt="" />` : `<i>${ico('user')}</i>`}<span><b>${esc(p.nom)}</b></span>${p.id === actif ? ico('check') : ico('arrow')}</button>${gerer && !p.premier && p.id !== actif ? `<button class="ghost" data-del="${p.id}" aria-label="Supprimer ${esc(p.nom)}">${ico('trash')}</button>` : ''}</div>`).join('');
    show('qui-gerer', !gerer && l.some((p) => !p.premier && p.id !== actif));
  }
  $('qui-list').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.del) {
      const p = personnes().find((x) => x.id === b.dataset.del);
      if (p && confirm(`Supprimer ${p.nom}, avec ses réglages et toutes ses sorties ? C’est définitif.`)) { supprimer(p.id); render(); }
      return;
    }
    const non = b.dataset.id === actif ? '' : h.empeche();
    if (non) { toast(non); return; }
    fermer();
    if (b.dataset.id !== actif) choisir(b.dataset.id!);
  };
  $('qui-plus').onclick = () => { show('qui-form', true); show('qui-plus', false); nom.focus(); };
  $('qui-form').onsubmit = (e) => {
    e.preventDefault();
    const n = nom.value.trim(), non = h.empeche();
    if (!n) { nom.focus(); return; }
    if (non) { toast(non); return; }
    fermer();
    ajouter(n);
  };
  $('qui-gerer').onclick = () => { gerer = true; render(); };
  $('qui-close').onclick = fermer;
  $('qui-sheet').onclick = (e) => { if (e.target === $('qui-sheet')) fermer(); };

  function ouvrir() {
    gerer = false; nom.value = '';
    show('qui-form', false); show('qui-plus', true);
    render();
    show('qui-sheet', true);
  }
  $('open-qui').onclick = () => { show('profile-sheet', false); ouvrir(); };
  // un lien (invitation, retour de Strava) ouvre directement ce qu'il demande
  if (personnes().length > 1 && !sessionStorage.getItem(VU) && !location.search) ouvrir();
}

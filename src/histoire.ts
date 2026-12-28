// Mode histoire « D'Iron Bar à Ironman » : des scènes en images, puis un chapitre à rouler, puis la récompense.
// Le héros porte le prénom enregistré sur l'appareil : aucun nom n'est écrit ici, le site est public.
import { $, esc } from './ui';
import { loadProgress, saveProgress } from './progress';
import type { Step, Workout } from './workout';
import type { Boss, Phase } from './boss';

type Image = 'bar' | 'cadre' | 'pinte' | 'go' | 'escalier' | 'garage' | 'duel' | 'boss' | 'battu';
interface Plan {
  img: Image;
  /** partie de l'image visible sur un téléphone tenu droit, de 0 (gauche) à 100 (droite) : début et fin du mouvement */
  vue: [number, number];
  /** la montée des marches filmée ; l'image reste le secours si le film ne peut pas passer */
  film?: boolean;
  /** qui parle ; sans personne, c'est le narrateur */
  qui?: 'heros' | 'elle' | 'boss';
  texte: string;
  titre?: string;
  liste?: string[];
}
export interface Chapitre {
  id: string; numero: number; nom: string; resume: string;
  /** parcours livré avec l'appli */
  parcours: string;
  avant: Plan[]; apres: Plan[];
  /** une phrase du récit au début de chaque bloc, dans le même ordre que `seance.steps` */
  recit: string[];
  seance: Workout;
  /** badge gagné : il débloque la tenue du même nom */
  badge: string; gain: string;
  /** combat de boss : son rôle à chaque bloc, dans le même ordre que `seance.steps`, et les scènes si je perds */
  boss?: Boss & { phases: Phase[]; perdu: Plan[] };
}

const s = (label: string, min: number, from: number, to = from): Step => ({ label, durationS: Math.round(min * 60), from, to });
const TITRE = 'D’Iron Bar à Ironman';

const UN: [Step, string][] = [
  [s('Il fait encore nuit', 4, 45, 65), 'Cuvry dort encore. Tourne les jambes, tout doucement.'],
  [s('Sortie du village', 3, 70), 'Les dernières maisons. La pinte d’hier est loin, trouve ton rythme.'],
  [s('Premier round', 0.75, 100), 'Premier round ! Tape dans les pédales.'],
  [s('Dans le coin', 1.25, 58), 'Dans le coin. Souffle, bois une gorgée. De l’eau, cette fois.'],
  [s('Deuxième round', 0.75, 100), 'Deuxième round ! Garde les épaules souples.'],
  [s('Dans le coin', 1.25, 58), 'Souffle. Tu tiens debout, c’est déjà beaucoup.'],
  [s('Troisième round', 0.75, 100), 'Troisième round ! Pense à Gand.'],
  [s('Dans le coin', 1.25, 58), 'Souffle. Encore un, et tu passes à l’escalier.'],
  [s('Dernier round', 0.75, 100), 'Dernier round ! Ne baisse pas la garde.'],
  [s('Au pied de l’escalier', 2.25, 60), 'Au loin, la cathédrale. Tu vois les marches ? Prépare-toi.'],
  [s('L’escalier !', 1.5, 108), 'L’escalier ! Jusqu’en haut, sans t’arrêter !'],
  [s('Les bras en l’air', 2.5, 55, 40), 'Tu y es. Lève les bras, puis redescends tranquillement.'],
];

const BOSS = 'La Fusée de la Sarre';
const DEUX: [Step, Phase, string][] = [
  [s('Le long de la Sarre', 4, 45, 65), 'route', 'Völklingen, les vieux hauts fourneaux. Quelqu’un s’est calé à côté de toi…'],
  [s('Il t’observe', 2, 72), 'route', 'Il sourit. Il prépare quelque chose.'],
  [s('Il attaque !', 0.67, 115), 'attaque', 'Il attaque comme un fou ! Tiens sa roue !'],
  [s('Sa gourde !', 1.83, 55), 'oubli', 'Il fait demi-tour : il a oublié sa gourde. Souffle.'],
  [s('Il attaque !', 0.67, 115), 'attaque', 'Le revoilà ! Ne le laisse pas partir !'],
  [s('Sa chambre à air !', 1.83, 55), 'oubli', 'Sa chambre à air est restée sur la table du salon. Souffle.'],
  [s('Il attaque !', 0.67, 115), 'attaque', 'Encore lui ! Il commence à fatiguer.'],
  [s('Son compteur !', 1.83, 55), 'oubli', 'Il cherche son compteur dans toutes ses poches. Bois un coup.'],
  [s('Il attaque !', 0.67, 115), 'attaque', 'Sa dernière attaque avant le sprint ! Accroche-toi !'],
  [s('Ses barres !', 2.33, 55), 'oubli', 'Plus rien à manger, il a tout laissé dans la voiture. Prépare ton sprint.'],
  [s('Sprint !', 0.5, 130), 'final', 'Le panneau Saarlouis ! Sprinte, passe avant lui !'],
  [s('On discute', 3, 55, 40), 'fini', 'C’est fini. Tourne les jambes, il a déjà une excuse.'],
];

export const CHAPITRES: Chapitre[] = [{
  id: 'histoire-1', numero: 1, nom: 'Le réveil de Cuvry', resume: '20 minutes : quatre rounds, puis l’escalier.',
  parcours: 't-cuvry-15',
  avant: [
    { img: 'bar', vue: [0, 100], texte: 'Un soir, au QG. Une pinte, la famille, et deux photos de Nice au mur.' },
    { img: 'cadre', vue: [49, 51], qui: 'heros', texte: 'Nice… Quelle course c’était.' },
    { img: 'pinte', vue: [70, 55], qui: 'heros', texte: 'Tu sais quoi ? J’aimerais faire Hambourg.' },
    { img: 'go', vue: [30, 48], qui: 'elle', texte: 'Go {nom} ! Avant tes 40 ans !' },
    { img: 'escalier', vue: [15, 45], film: true, texte: 'Alors il a posé la pinte. Et le lendemain, il s’est levé avant le soleil.' },
    { img: 'garage', vue: [35, 62], texte: 'Au mur du garage, la saison 2027.', liste: ['Gand, le marathon', 'Basse-Ham, triathlon L', 'Gérardmer, triathlon M'] },
    { img: 'escalier', vue: [30, 40], titre: TITRE, texte: 'Chapitre 1. Le réveil de Cuvry.' },
  ],
  apres: [
    { img: 'escalier', vue: [45, 20], film: true, qui: 'heros', texte: 'Quatre rounds, et l’escalier jusqu’en haut. Je suis encore debout !' },
    { img: 'garage', vue: [30, 60], titre: 'Chapitre 1 réussi', texte: 'Tu gagnes le maillot « Boxeur de Cuvry ». Il t’attend dans ton profil. Gand se rapproche…' },
  ],
  recit: UN.map((x) => x[1]),
  seance: { id: 'histoire-1', name: 'Chapitre 1 · Le réveil de Cuvry', steps: UN.map((x) => x[0]) },
  badge: 'boxeur', gain: 'Boxeur de Cuvry',
}, {
  id: 'histoire-2', numero: 2, nom: BOSS, resume: '20 minutes : quatre attaques à tenir, puis le sprint.',
  parcours: 'h-sarre',
  avant: [
    { img: 'duel', vue: [70, 35], texte: 'Völklingen, au bord de la Sarre. Tu roules tranquille. Derrière toi, un bruit de roue…' },
    { img: 'boss', vue: [55, 62], qui: 'boss', texte: 'Alors, gamin ? Le premier au panneau Saarlouis !' },
    { img: 'boss', vue: [62, 55], titre: BOSS, texte: 'Boss du sprint. Quand il attaque, appuie pour vider sa jauge. Son point faible : il a toujours oublié quelque chose.' },
  ],
  apres: [
    { img: 'battu', vue: [30, 45], qui: 'boss', texte: 'Bon… Tu m’as eu. Mais j’avais oublié de gonfler mes pneus !' },
    { img: 'battu', vue: [45, 30], titre: 'Boss battu', texte: 'Tu gagnes le maillot « La Fusée ». Il t’attend dans ton profil. Au loin, une montagne…' },
  ],
  recit: DEUX.map((x) => x[2]),
  seance: { id: 'histoire-2', name: `Chapitre 2 · ${BOSS}`, steps: DEUX.map((x) => x[0]) },
  badge: 'fusee', gain: 'La Fusée',
  boss: {
    nom: BOSS, panneau: 'Saarlouis', kit: { base: '#d3ee14', stripe: '#14171d', pattern: 'band', helmet: '#f3f5f7', frame: '#d0601c' },
    phases: DEUX.map((x) => x[1]),
    perdu: [
      { img: 'boss', vue: [55, 62], qui: 'boss', texte: 'Trop tard, gamin ! Au fait… tu n’aurais pas vu mes clés ?' },
      { img: 'duel', vue: [35, 60], titre: 'Revanche ?', texte: 'Il a gagné cette fois. La prochaine, il aura les jambes un peu plus lourdes.' },
    ],
  },
}];

const DEFAITES = 'histoire-defaites:';
export const defaites = (c: Chapitre) => Number(localStorage.getItem(DEFAITES + c.id)) || 0;
export const compterDefaite = (c: Chapitre) => localStorage.setItem(DEFAITES + c.id, String(defaites(c) + 1));
/** Un chapitre s'ouvre quand le précédent est réussi. */
export const ouvert = (c: Chapitre) => c.numero === 1 || CHAPITRES.filter((x) => x.numero < c.numero).every(reussi);

export const reussi = (c: Chapitre) => loadProgress().badges.includes(c.badge);
/** Le chapitre est gagné quand on en a roulé au moins 90 %. Rend vrai la première fois. */
export function gagner(c: Chapitre): boolean {
  const p = loadProgress();
  if (p.badges.includes(c.badge)) return false;
  p.badges.push(c.badge);
  saveProgress(p);
  return true;
}

const DUREE = 6500;
/** Le film est préparé dès la première scène, pour partir sans attente. Il ne passe pas chez qui a demandé moins d'animations. */
function preparerFilm(): HTMLVideoElement | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
  const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  v.append(...['webm', 'mp4'].map((x) => Object.assign(document.createElement('source'), { src: `./histoire/montee.${x}`, type: `video/${x}` })));
  return v;
}
export function setupHistoire(nom: () => string) {
  let boss = '';
  const box = $('histoire');
  let plans: Plan[] = [], i = 0, timer = 0, fin: (() => void) | undefined, bouton = '', film: HTMLVideoElement | undefined;

  function montrer() {
    const p = plans[i], dernier = i === plans.length - 1, prenom = nom().trim();
    const texte = p.texte.replace('{nom}', prenom || 'champion').replace(/ ([:!?])/g, '\u00a0$1'); // jamais de « ! » seul en début de ligne
    const qui = p.qui === 'heros' ? prenom || 'Toi' : p.qui === 'boss' ? boss : '';
    clearTimeout(timer);
    // une image déjà à l'écran n'est pas rechargée : le mouvement repart, sans éclair noir
    $('hi-img').innerHTML = `<img src="./histoire/${p.img}.webp" alt="" style="--de:${p.vue[0]}%;--a:${p.vue[1]}%">`;
    if (p.film && film) {
      const v = film, secours = $('hi-img').firstElementChild!;
      v.currentTime = 0;
      secours.replaceWith(v);
      const image = () => { if (v.isConnected) v.replaceWith(secours); };
      v.lastElementChild!.addEventListener('error', image, { once: true });
      v.play().catch(() => { if (v.paused) image(); }); // lecture refusée (économie d'énergie) : l'image fixe
    }
    $('hi-titre').textContent = p.titre ?? '';
    $('hi-titre').classList.toggle('hidden', !p.titre);
    $('hi-liste').innerHTML = (p.liste ?? []).map((x) => `<li>${esc(x)}</li>`).join('');
    $('hi-texte').className = p.qui ? `bulle ${p.qui}` : 'recit';
    $('hi-texte').innerHTML = `${qui ? `<small>${esc(qui)}</small>` : ''}${esc(texte)}`;
    $('hi-pas').innerHTML = plans.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
    $('hi-go').textContent = dernier ? bouton : 'Suite';
    $('hi-plus-tard').classList.toggle('hidden', !dernier || !fin);
    $('hi-passer').classList.toggle('hidden', dernier);
    if (!dernier) timer = window.setTimeout(suite, DUREE);
  }
  function fermer() { clearTimeout(timer); box.classList.add('hidden'); film?.pause(); film = undefined; $('hi-img').innerHTML = ''; }
  function suite() {
    if (i < plans.length - 1) { i++; montrer(); return; }
    fermer();
    fin?.();
  }
  $('hi-go').onclick = (e) => { e.stopPropagation(); suite(); };
  $('hi-passer').onclick = (e) => { e.stopPropagation(); i = plans.length - 1; montrer(); };
  $('hi-plus-tard').onclick = (e) => { e.stopPropagation(); fermer(); };
  box.onclick = () => { if (i < plans.length - 1) suite(); }; // un toucher n'importe où avance, sauf sur la dernière image
  box.onkeydown = (e) => { if (e.key === 'Escape') fermer(); };

  /** Joue des scènes. `apres` : appelé par le bouton de la dernière image ; sans lui, il ferme seulement. */
  return {
    /** Liste des chapitres : réussis, ouverts ou encore fermés. */
    choisir(partir: (c: Chapitre) => void) {
      const l = $('hc-liste');
      l.replaceChildren(...CHAPITRES.map((c) => {
        const b = document.createElement('button'), ok = ouvert(c);
        b.className = 'h-row'; b.disabled = !ok; b.dataset.chapitre = c.id;
        b.innerHTML = `<span class="hc-num">${reussi(c) ? '✓' : ok ? c.numero : '🔒'}</span><span><b>${esc(c.boss ? `Boss : ${c.nom}` : c.nom)}</b><small>${esc(ok ? c.resume : `Réussis d’abord le chapitre ${c.numero - 1}.`)}</small></span>`;
        b.onclick = () => { $('chapitres-sheet').classList.add('hidden'); partir(c); };
        return b;
      }));
      $('chapitres-sheet').classList.remove('hidden');
    },
    jouer(p: Plan[], texteBouton: string, apres?: () => void, nomBoss = '') {
      boss = nomBoss;
      plans = p; i = 0; bouton = texteBouton; fin = apres;
      for (const n of new Set(p.map((x) => x.img))) new Image().src = `./histoire/${n}.webp`;
      film = p.some((x) => x.film) ? preparerFilm() : undefined;
      box.classList.remove('hidden');
      montrer();
      $('hi-go').focus({ preventScroll: true });
    },
    fermer,
  };
}

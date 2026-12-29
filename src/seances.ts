// Les séances du plan de saison : course à pied, vélo, natation, renforcement.
// Chaque séance est faite de blocs dont la somme tombe juste, avec ses allures, à quoi elle sert, et un texte que la montre sait suivre.
import { fmt, pace, type GoalSession } from './goalplan';
import { fmtPace100 } from './goalfit';
import { dur, endurance, type Dur } from './planfacile';
import type { Step, Workout } from './workout';

// ---------- Allures ----------
export interface Chrono { km: number; min: number }
/** VMA que vaut un chrono (formules de Daniels et Gilbert : coût de la course et part tenable selon la durée). */
export function vmaDe(c: Chrono): number {
  const v = (c.km * 1000) / c.min, part = 0.8 + 0.1894393 * Math.exp(-0.012778 * c.min) + 0.2989558 * Math.exp(-0.1932605 * c.min);
  const vo2 = (-4.6 + 0.182258 * v + 0.000104 * v * v) / part;
  return (((-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (vo2 + 4.6))) / (2 * 0.000104)) * 60) / 1000;
}
/**
 * Temps attendu sur `km` : on allonge le chrono (Riegel). Avec peu de kilomètres par semaine, on ralentit davantage
 * sur les longues distances : l'exposant va de 1,06 (70 km par semaine) à 1,13.
 */
export function temps(c: Chrono, km: number, kmSemaine: number): number {
  const e = km > c.km * 1.05 ? 1.06 + 0.07 * Math.min(1, Math.max(0, (70 - kmSemaine) / 70)) : 1.06;
  return c.min * (km / c.km) ** e;
}
const all = (v: number) => pace(v, 100);
const lent = (vma: number) => `${all(vma * 0.72)} à ${all(vma * 0.65)}`.replace('/km à', ' à');

// ---------- Course à pied ----------
interface Bloc { t: string; min: number; v: number }
const pas = (b: Bloc): Step => ({ label: b.t, durationS: Math.round(b.min * 60), from: 0, to: 0 });
const m = (min: number) => (min < 1 ? `${Math.round(min * 60)} s` : Number.isInteger(min) ? `${min} min` : `${Math.floor(min)} min ${Math.round((min % 1) * 60)}`);
const icuMin = (min: number) => `${Math.floor(min) ? `${Math.floor(min)}m` : ''}${min % 1 ? `${Math.round((min % 1) * 60)}s` : ''}`;
const icuV = (v: number) => `${all(v * 1.02)}-${all(v * 0.98)} Pace`;

/** `n` fois (effort, récup) entre un échauffement et un retour au calme. Les deux durées extrêmes absorbent le reste. */
function monter(id: string, nom: string, min: number, vma: number, n: number, blocs: Bloc[], pourquoi: string, chaud = 15): GoalSession {
  const fac = vma * 0.68, corps = n * blocs.reduce((t, b) => t + b.min, 0), reste = min - corps, av = n ? Math.max(8, Math.min(chaud, reste - 5)) : min, ap = n ? reste - av : 0;
  const steps = n ? [pas({ t: 'Échauffement', min: av, v: fac }), ...Array.from({ length: n }, () => blocs.map(pas)).flat(), pas({ t: 'Retour au calme', min: ap, v: fac })] : [pas({ t: 'Course facile', min, v: fac })];
  const km = ((n ? av + ap : min) * fac + n * blocs.reduce((t, b) => t + b.min * b.v, 0)) / 60;
  const dedans = blocs.map((b) => `${m(b.min)} ${b.t}${b.v > vma * 0.74 ? ` à ${all(b.v)}` : ''}`).join(', ');
  return {
    id, sport: 'run', name: `🏃 ${nom}`, steps, km: Math.round(km * 10) / 10,
    note: `${n ? `${m(av)} faciles, puis ${n > 1 ? `${n} fois : ${dedans}` : dedans}, et ${m(ap)} au calme.` : `Tout facile, de ${lent(vma)}.`} ${pourquoi}`,
    icu: n ? `- Echauffement ${icuMin(av)} ${icuV(fac)}\n\n${n}x\n${blocs.map((b) => `- ${icuMin(b.min)} ${icuV(b.v)}`).join('\n')}\n\n- Retour au calme ${icuMin(ap)} ${icuV(fac)}` : `- ${icuMin(min)} ${icuV(fac)}`,
  };
}

export type Qualite = 'cotes' | 'trente' | 'fartlek' | 'vo2' | 'seuil' | 'tempo' | 'allure';
interface Modele { nom: string; t: string; len: [number, number]; rec: number; tot: [number, number]; v: number; mot: string }
const QUAL: Record<Exclude<Qualite, 'allure'>, Modele> = {
  cotes: { nom: 'Côtes', t: 'en montée, fort et tonique', len: [0.75, 0.75], rec: 1.5, tot: [6, 9], v: 0.9, mot: 'Les côtes musclent la foulée sans la traumatiser. Choisis une pente de 5 à 8 %, et redescends en trottinant.' },
  trente: { nom: 'VMA courte', t: 'vite', len: [0.5, 0.5], rec: 0.5, tot: [7, 12], v: 1.02, mot: 'Du souffle et une foulée plus vive. Reste régulier : la dernière doit valoir la première.' },
  fartlek: { nom: 'Fartlek', t: 'soutenu', len: [2, 3], rec: 1.5, tot: [14, 21], v: 0.93, mot: 'Du jeu d’allure au ressenti, sur chemin ou sur route.' },
  vo2: { nom: 'VMA longue', t: 'fort', len: [3, 3], rec: 2, tot: [12, 21], v: 0.97, mot: 'Ce qui agrandit le plus le moteur. C’est dur, mais tu dois pouvoir finir la dernière sans ralentir.' },
  seuil: { nom: 'Seuil', t: 'au seuil', len: [6, 10], rec: 2, tot: [18, 32], v: 0.88, mot: 'L’allure que tu tiendrais une heure en course. Tu ne dis que quelques mots, sans finir vidé.' },
  tempo: { nom: 'Tempo', t: 'en continu, soutenu', len: [20, 35], rec: 0, tot: [20, 35], v: 0.83, mot: 'Un effort long et calme dans la tête : tu apprends à durer.' },
};
export function qualite(q: Qualite, id: string, min: number, vma: number, k: number, but: { v: number; nom: string; km: number }): GoalSession {
  const mix = ([a, b]: [number, number]) => a + (b - a) * k, long = but.km > 15;
  const d: Modele = q !== 'allure' ? QUAL[q] : { nom: `Allure ${but.nom}`, t: `à allure ${but.nom}`, len: but.km > 30 ? [10, 20] : long ? [8, 14] : [4, 7], rec: long ? 3 : 2, tot: but.km > 30 ? [24, 45] : long ? [20, 36] : [14, 24], v: but.v / vma, mot: 'Le but : que cette allure devienne naturelle, sans regarder la montre.' };
  const place = min - 20; // au moins 15 min avant et 5 après, ou presque
  let len = d.len[0] < 1 ? d.len[0] : Math.min(Math.round(mix(d.len)), place - d.rec), n = Math.max(1, Math.round(mix(d.tot) / len));
  // trop long pour la séance : le découpage qui garde le plus de travail
  if (n * (len + d.rec) > place) {
    if (len < 1) n = Math.floor(place / (len + d.rec));
    else { let best = [1, Math.min(len, place - d.rec)]; for (let i = 2; i <= n; i++) { const l = Math.min(len, Math.floor(place / i - d.rec)); if (l >= d.len[0] * 0.6 && i * l > best[0] * best[1]) best = [i, l]; } [n, len] = best; }
  }
  const rec: Bloc[] = d.rec ? [{ t: q === 'cotes' ? 'en redescendant' : 'en trottinant', min: d.rec, v: vma * 0.6 }] : [];
  return monter(id, `${d.nom} ${n > 1 ? `${n} × ` : ''}${m(len)}`, min, vma, n, [{ t: d.t, min: len, v: vma * d.v }, ...rec], d.mot);
}
export function footing(id: string, min: number, vma: number, lignes = false): GoalSession {
  if (!lignes || min < 35) return monter(id, `Footing ${fmt(min)}`, min, vma, 0, [], 'Tu dois pouvoir tenir une conversation : c’est ce volume tranquille qui construit l’endurance.');
  return monter(id, `Footing ${fmt(min)} et 6 lignes droites`, min, vma, 6, [{ t: 'vite et relâché', min: 1 / 3, v: vma * 1.05 }, { t: 'en trottinant', min: 2 / 3, v: vma * 0.6 }], 'Facile, avec un peu de vitesse à la fin pour garder une belle foulée, sans fatigue.', min - 11);
}
export function longue(id: string, min: number, vma: number, sorte: 'facile' | 'progressive' | 'allure', part: number, but: { v: number; nom: string }): GoalSession {
  if (sorte === 'facile' || min < 75) return monter(id, `Sortie longue ${fmt(min)}`, min, vma, 0, [], 'La séance la plus utile de la semaine : pars lentement et bois en route.');
  if (sorte === 'progressive') { const f = Math.round((min * 0.25) / 5) * 5; return monter(id, `Sortie longue ${fmt(min)}, fin progressive`, min, vma, 1, [{ t: 'un peu plus vite', min: f, v: Math.min(vma * 0.77, but.v) }], 'Finir plus vite que tu ne pars : la meilleure habitude avant une longue course.', min - f - 5); }
  const tot = min * part, n = tot > 35 ? 2 : 1, l = Math.round(tot / n / 5) * 5;
  return monter(id, `Sortie longue ${fmt(min)}, dont ${n > 1 ? `${n} × ` : ''}${l} min à allure ${but.nom}`, min, vma, n, n > 1 ? [{ t: `à allure ${but.nom}`, min: l, v: but.v }, { t: 'faciles', min: 5, v: vma * 0.68 }] : [{ t: `à allure ${but.nom}`, min: l, v: but.v }], `Répétition du jour J : mêmes chaussures, même petit déjeuner${min >= 100 ? ', et 40 à 60 g de glucides par heure' : ''}.`, min - n * (l + (n > 1 ? 5 : 0)) - 10);
}
export function enchaine(id: string, min: number, vma: number, but: { v: number; nom: string }): GoalSession {
  return { ...footing(id, min, vma), name: `🏃 Enchaînement ${fmt(min)} après le vélo`, steps: [{ label: 'Course à pied', durationS: min * 60, from: 0, to: 0 }], icu: `- ${icuMin(min)} ${icuV(but.v)}`, note: `Moins de 5 min après le vélo : 5 min pour trouver ta foulée, puis ${all(but.v)}. Tes jambes seront lourdes, c’est exactement ce qu’on vient apprendre.` };
}

// ---------- Vélo ----------
const s = (label: string, min: number, from: number, to = from): Step => ({ label, durationS: Math.round(min * 60), from, to });
export type Velo = Dur | 'dessus';
export function velo(q: Velo, id: string, min: number, k: number): Workout {
  if (q !== 'dessus') return dur(q, id, min, k);
  // autour du seuil : un peu dessous, un peu dessus, sans vraie récupération dans le bloc
  const place = min - 15, tours = min >= 70 ? 3 : 2, len = tours * 3, n = Math.max(1, Math.min(2 + Math.round(k), Math.floor(place / (len + 4))));
  const core = Array.from({ length: n }, () => [...Array.from({ length: tours }, () => [s('Juste dessous', 2, 92), s('Juste dessus', 1, 106)]).flat(), s('Récup', 4, 52)]).flat();
  return { id, name: `Autour du seuil ${n} × ${len} min`, steps: [s('Échauffement', 10, 45, 70), ...core, ...endurance(Math.max(0, place - n * (len + 4))), s('Retour au calme', 5, 60, 40)] };
}
/** Sortie longue : endurance, avec des blocs à l'allure de l'épreuve qui s'allongent. `race` en % de la FTP. */
export function veloLong(id: string, min: number, race: number, k: number, blocs: boolean): Workout {
  const manger = min >= 90;
  const n = !blocs ? 0 : min >= 150 ? 3 : 2, len = n ? Math.min(30, Math.max(10, Math.round((min * (0.3 + 0.2 * k)) / n / 5) * 5)) : 0;
  const reste = min - 15 - n * (len + 5), a = n ? Math.max(0, Math.round(reste * 0.6)) : reste;
  const x: GoalSession = { id, name: n ? `Sortie longue ${fmt(min)} avec ${n} × ${len} min à allure course` : `Sortie longue ${fmt(min)}`, steps: [s('Échauffement', 10, 45, 65), ...endurance(a), ...Array.from({ length: n }, () => [s('Allure course', len, race), s('Endurance', 5, 62)]).flat(), ...endurance(Math.max(0, reste - a)), s('Retour au calme', 5, 60, 40)] };
  if (manger) x.note = `${n ? 'Tiens la position que tu auras en course pendant les blocs.' : 'De l’endurance, dehors si tu peux.'} Bois et prends ${min >= 150 ? '60 à 80' : '40 à 60'} g de glucides par heure : l’estomac s’entraîne aussi.`;
  return x;
}

// ---------- Natation ----------
export type Nage = 'technique' | 'endurance' | 'css' | 'course' | 'test';
/** `tour` fait tourner les variantes. La somme des distances est celle du titre. */
export function nage(q: Nage, id: string, km: number, css: number, k: number, tour: number, lac: boolean): GoalSession {
  const tot = Math.max(800, Math.round((km * 1000) / 100) * 100), th = fmtPace100(css), fac = fmtPace100(css + 10);
  const chaud = tot >= 1600 ? 400 : 200, fin = tot >= 1600 ? 200 : 100;
  let nom = '', corps = '', fait = 0, mot = '';
  const place = tot - chaud - fin;
  if (q === 'css') {
    const [d, plus, rec] = ([[100, 0, 15], [200, 2, 20], [400, 5, 30], [50, -4, 15]] as const)[tour % (place >= 1200 ? 4 : 2)];
    const n = Math.max(2, Math.floor((place * (0.7 + 0.3 * k)) / d)); fait = n * d;
    nom = `Seuil ${n} × ${d} m`; corps = `${n} × ${d} m à ${fmtPace100(css + plus)}, récup ${rec} s`; mot = 'Même temps du premier au dernier : si tu ralentis, pars moins vite.';
  } else if (q === 'technique') {
    const [quoi, m1] = ([['rattrapé et poings fermés', 'Cherche l’appui : l’eau doit te pousser en avant.'], ['battements sur le côté et 6 temps', 'Allonge-toi et tourne les épaules, la tête reste calme.'], ['pull-buoy et respiration tous les 3 ou 5 temps', 'Gainé, les jambes hautes : tu glisses mieux pour le même effort.']] as const)[tour % 3];
    const n = Math.max(4, Math.round((place * 0.4) / 50)); fait = n * 50;
    nom = `Technique ${tot} m`; corps = `${n} × 50 m d’éducatifs (${quoi})`; mot = m1;
  } else if (q === 'course') {
    const n = Math.max(2, Math.floor((place - 200) / 400)); fait = 200 + n * 400;
    nom = `${lac ? 'Eau libre' : 'Comme en course'} ${tot} m`; corps = `4 × 50 m départ rapide, puis ${n} × 400 m à ${fmtPace100(css + 4)}, récup 15 s`; mot = `${lac ? 'Dehors avec la combinaison si l’eau le permet, jamais seul. ' : ''}Lève les yeux tous les 6 à 8 mouvements pour t’orienter.`;
  } else if (q === 'test') { fait = 600; nom = 'Test d’allure 400 m + 200 m'; corps = `400 m à fond, 5 min souples, puis 200 m à fond`; mot = 'Ton allure seuil aux 100 m = (temps du 400 − temps du 200) ÷ 2. Reporte-la dans « Mes jours et mes allures ».'; }
  else { const d = ([400, 300, 200] as const)[tour % 3], n = Math.max(2, Math.floor(place / d)); fait = n * d; nom = `Endurance ${tot} m`; corps = `${n} × ${d} m à ${fac}, récup 20 s`; mot = 'Nage long et souple.'; }
  const vrai = Math.max(tot, chaud + fait + fin), reste = vrai - chaud - fait - fin;
  const min = Math.max(20, Math.round(((vrai / 100) * (css + 13)) / 60 / 5) * 5);
  return { id, sport: 'swim', km: vrai / 1000, name: `🏊 ${nom}`, note: `${chaud} m souples, ${corps}${reste ? `, ${reste} m à ${fac}` : ''}, ${fin} m au calme. ${q === 'css' ? `Repère : ton seuil est à ${th}. ` : ''}${mot}`, steps: [{ label: 'Natation', durationS: min * 60, from: 0, to: 0 }] };
}

// ---------- Renforcement ----------
export function renfo(id: string, tour: number): GoalSession {
  const [nom, quoi] = ([['jambes et gainage', '3 tours : 12 squats, 10 fentes par jambe, 15 montées sur pointes par pied, 40 s de planche'], ['chaîne arrière et stabilité', '3 tours : 12 ponts sur une jambe, 10 soulevés de terre sur une jambe, 30 s de planche de chaque côté, 15 montées sur pointes']] as const)[tour % 2];
  return { id, sport: 'gym', name: '💪 Renforcement 20 min', note: `${quoi}, 1 min de pause entre les tours. Travail : ${nom}. Sans douleur, et jamais jusqu’à l’échec.`, steps: [{ label: 'Renforcement', durationS: 1200, from: 0, to: 0 }] };
}

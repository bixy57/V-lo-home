// Bibliothèque de parcours : quelques classiques de Lorraine et des Vosges.
// Cuvry et les Vosges : tracés livrés avec l'appli (public/routes), contrôlés 100 % route revêtue sur OpenStreetMap.
// Les autres sont calculés à la demande par BRouter (altitude incluse) avec le profil public/profil-route.brf,
// qui interdit chemins, pistes et voies non revêtues, puis gardés en cache sur le téléphone.

export interface LibraryRoute {
  id: string;
  name: string;
  region: string;
  description: string;
  /** points de passage [lat, lon] */
  via: [number, number][];
  /** boucle : on revient au point de départ */
  loop?: boolean;
  /** relief ressenti */
  terrain?: 'plat' | 'vallonné' | 'montagne';
  /** parcours imaginaire généré sur le téléphone (pas besoin de réseau, vue 3D) */
  virtual?: (t: number) => { r: number; ele: number };
  lengthKm?: number;
  /** département de départ, ex. « Vosges (88) » */
  dept?: string;
}

const DEPT: Record<string, string> = {
  'nocti-run': 'Moselle (57)', 'demo-michael': 'Moselle (57)', 'ballon-alsace': 'Vosges (88)', schlucht: 'Vosges (88)', 'route-des-cretes': 'Vosges (88)', donon: 'Vosges (88)',
  'nancy-10km': 'Meurthe-et-Moselle (54)', 'nancy-places': 'Meurthe-et-Moselle (54)',
  planche: 'Haute-Saône (70)', 'nancy-toul': 'Meurthe-et-Moselle (54)', 'metz-pam': 'Moselle (57)', 'cotes-meuse': 'Meuse (55)',
  'b-malzeville': 'Meurthe-et-Moselle (54)', 'b-sion': 'Meurthe-et-Moselle (54)', 'b-cotes-toul': 'Meurthe-et-Moselle (54)', 'b-luneville': 'Meurthe-et-Moselle (54)',
  'b-madine': 'Meuse (55)', 'b-gorze': 'Moselle (57)', 'b-trois-frontieres': 'Moselle (57)', 'b-bitche': 'Moselle (57)',
  'b-lacs-gerardmer': 'Vosges (88)', 'b-ballon': 'Vosges (88)', 'b-sainte-odile': 'Bas-Rhin (67)', 'b-vins': 'Haut-Rhin (68)',
  'b-grand-ballon': 'Haut-Rhin (68)', 'b-montagne-reims': 'Marne (51)', 'b-chevreuse': 'Yvelines (78)', 'b-annecy': 'Haute-Savoie (74)',
  'b-ventoux': 'Vaucluse (84)',
};
/** Numéro du département pour le tri (les boucles imaginaires d'abord). */
export const deptNum = (r: LibraryRoute) => Number(/\((\d+)\)/.exec(r.dept ?? '')?.[1] ?? 0);

const ONE_WAY: LibraryRoute[] = [
  {
    id: 'h-sarre',
    name: 'De Völklingen à Saarlouis',
    region: 'Sarre (Allemagne)',
    terrain: 'vallonné',
    lengthKm: 14,
    description: 'La vallée de la Sarre, des hauts fourneaux de Völklingen à Saarlouis. C’est aussi la route du boss du sprint, dans le mode histoire.',
    via: [[49.2506, 6.8506], [49.3128, 6.748]],
  },
  {
    id: 'nocti-run',
    name: 'Nocti’Run de Metz · 10 km',
    region: 'Moselle',
    terrain: 'vallonné',
    lengthKm: 10,
    description: 'Le tour de la course nocturne de Metz : place de la Comédie, quais, porte des Allemands, place Saint-Louis, Arsenal, plan d’eau et cathédrale. De jour, ou de nuit en cochant la case.',
    via: [[49.1215, 6.1738], [49.1179, 6.1847], [49.1133, 6.1671], [49.1192, 6.1546], [49.1204, 6.1762]],
  },
  {
    id: 'demo-michael',
    name: 'Démo Michael',
    region: 'Moselle',
    terrain: 'vallonné',
    lengthKm: 49,
    description: 'De Cuvry à Pont-à-Mousson par la cathédrale de Metz, un tour dans le Waves, l’aqueduc de Jouy et la côte d’Arry. Avec un bouton pour sauter d’un monument à l’autre.',
    via: [[49.0439, 6.1594], [49.1201, 6.1744], [49.083, 6.1043], [48.9917, 6.0648], [48.9029, 6.0545]],
  },
  {
    id: 'ballon-alsace',
    name: "Ballon d'Alsace par Saint-Maurice",
    region: 'Vosges',
    description: 'Montée régulière de 9 km vers le sommet, versant lorrain.',
    via: [[47.8566, 6.8226], [47.8370, 6.8330], [47.8222, 6.8406]],
  },
  {
    id: 'schlucht',
    name: 'Col de la Schlucht depuis Gérardmer',
    region: 'Vosges',
    description: 'Du lac de Gérardmer au col, par Xonrupt-Longemer.',
    via: [[48.0716, 6.8780], [48.0730, 6.9300], [48.0636, 7.0215]],
  },
  {
    id: 'route-des-cretes',
    name: 'Schlucht → Hohneck',
    region: 'Vosges',
    description: 'Le début de la route des Crêtes jusqu’au pied du Hohneck.',
    via: [[48.0636, 7.0215], [48.0450, 7.0130], [48.0320, 7.0060]],
  },
  {
    id: 'donon',
    name: 'Col du Donon depuis Raon-l’Étape',
    region: 'Vosges',
    description: 'Longue montée en forêt par la vallée de la Plaine.',
    via: [[48.4049, 6.8424], [48.4560, 6.9740], [48.5128, 7.1170]],
  },
  {
    id: 'planche',
    name: 'Planche des Belles Filles',
    region: 'Vosges saônoises',
    description: 'Montée courte et très raide, arrivée mythique du Tour.',
    via: [[47.7610, 6.7440], [47.7720, 6.7800]],
  },
  {
    id: 'nancy-toul',
    name: 'Nancy → Toul',
    region: 'Meurthe-et-Moselle',
    description: 'Roulant, par Villers et Gondreville. Idéal pour l’endurance.',
    via: [[48.6921, 6.1844], [48.6600, 6.0300], [48.6750, 5.8910]],
  },
  {
    id: 'metz-pam',
    name: 'Metz → Pont-à-Mousson',
    region: 'Moselle',
    description: 'Vallée de la Moselle par Ars-sur-Moselle et Novéant.',
    via: [[49.1193, 6.1757], [49.0820, 6.0730], [49.0280, 6.0480], [48.9050, 6.0550]],
  },
  {
    id: 'cotes-meuse',
    name: 'Côtes de Meuse : Saint-Mihiel → Hattonchâtel',
    region: 'Meuse',
    description: 'Vallonné, vue sur le lac de Madine depuis Hattonchâtel.',
    via: [[48.8880, 5.5420], [48.9600, 5.6500], [49.0040, 5.6990]],
  },
];

const L = (id: string, name: string, region: string, terrain: LibraryRoute['terrain'], description: string, via: [number, number][]): LibraryRoute =>
  ({ id, name, region, terrain, description, via, loop: true });

/**
 * Points de passage d'une boucle d'environ `km` depuis un départ : hexagone sur un cercle qui passe par le départ,
 * décalé dans la direction `bearingDeg` (0 = nord, 90 = est). Les routes font ~30 % de plus que les lignes droites.
 */
export function loopVia(lat: number, lon: number, km: number, bearingDeg: number): [number, number][] {
  const r = km / 7.8;
  const b = (bearingDeg * Math.PI) / 180;
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 110.54;
  const cx = Math.sin(b) * r, cy = Math.cos(b) * r; // centre du cercle (km, par rapport au départ)
  const pts: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = b + Math.PI + (i * Math.PI) / 3; // i = 0 : le départ
    const x = cx + Math.sin(a) * r, y = cy + Math.cos(a) * r;
    pts.push([Math.round((lat + y / ky) * 1e5) / 1e5, Math.round((lon + x / kx) * 1e5) / 1e5]);
  }
  pts[0] = [lat, lon];
  return pts;
}

/** Boucles autour d'une commune (départ au centre du village). */
const around = (key: string, town: string, lat: number, lon: number, list: { km: number; deg: number; terrain: 'plat' | 'vallonné'; desc: string }[]): LibraryRoute[] =>
  list.map((x) => ({ id: `t-${key}-${x.km}`, name: `${town} · boucle ${x.km} km`, region: 'Moselle', terrain: x.terrain, description: x.desc, via: loopVia(lat, lon, x.km, x.deg), loop: true, lengthKm: x.km }));

/** Boucle au départ de Cuvry : `slot` garde l'ancien identifiant, `km` est la longueur réelle du tracé. */
const cuvry = (slot: number, km: number, terrain: 'plat' | 'vallonné', description: string, via: [number, number][]): LibraryRoute =>
  ({ id: `t-cuvry-${slot}`, name: `Cuvry · boucle ${km} km`, region: 'Moselle', terrain, description, via, loop: true, lengthKm: km });

/** Boucles au départ de Cuvry et de Freyming-Merlebach (centres des communes). */
const TOWNS: LibraryRoute[] = [
  { id: 'nancy-10km', name: '10 km de Nancy', region: 'Meurthe-et-Moselle', terrain: 'vallonné', lengthKm: 10.2,
    description: 'La course de la Saint-Nicolas : rue Saint-Jean, parc Sainte-Marie, Artem, la Pépinière et l’arrivée place Stanislas.', via: [[48.6912, 6.1838], [48.6815, 6.1717], [48.6735, 6.1695], [48.6981, 6.1862], [48.6936, 6.1833]] },
  { id: 'nancy-places', name: 'Nancy, tour des places', region: 'Meurthe-et-Moselle', terrain: 'vallonné', lengthKm: 9.7, loop: true,
    description: 'Stanislas, la Carrière, la Pépinière, cours Léopold, place Carnot, Sainte-Marie, Artem et la rue Saint-Jean.', via: [[48.6936, 6.1833], [48.6975, 6.1744], [48.6942, 6.1769], [48.6735, 6.1695], [48.6901, 6.1803]] },
  cuvry(15, 20, 'plat', 'Petit tour par Fleury, Verny et Pournoy-la-Chétive, roulant.', [[49.0425, 6.1705], [49.0415, 6.1925], [49.027, 6.213], [49.008, 6.203], [49.0185, 6.158]]),
  cuvry(25, 23, 'vallonné', 'Vers la Moselle par Féy, Corny, Jouy-aux-Arches et Augny.', [[49.0425, 6.1705], [49.003, 6.16], [49.017, 6.1], [49.035, 6.061], [49.063, 6.08], [49.06, 6.115]]),
  cuvry(40, 44, 'plat', 'Plateau de la Seille par Sillegny, Goin, Orny et Peltre, longues lignes droites.', loopVia(49.0425, 6.1705, 29, 135)),
  cuvry(60, 60, 'vallonné', 'La longue : Ars, Gravelotte, vallon de Gorze, puis retour par Féy et Sillegny.', [[49.0425, 6.1705], [49.06, 6.115], [49.078, 6.073], [49.11, 6.027], [49.051, 6.001], [49.027, 6.047], [49.005, 6.1], [48.967, 6.183], [49.008, 6.203]]),
  ...around('freyming', 'Freyming-Merlebach', 49.1495, 6.8165, [
    { km: 15, deg: 0, terrain: 'vallonné', desc: 'Tour du Warndt : ça monte et descend sans arrêt.' },
    { km: 25, deg: 190, terrain: 'plat', desc: 'Vers le plateau lorrain, roulant.' },
    { km: 40, deg: 60, terrain: 'vallonné', desc: 'Vers Forbach et la frontière sarroise, terrain cassant.' },
    { km: 60, deg: 215, terrain: 'plat', desc: 'La longue : plateau vers Saint-Avold et Faulquemont.' },
  ]),
];

/** Boucles réelles : départ et arrivée au même endroit. */
const LOOPS: LibraryRoute[] = [
  L('b-malzeville', 'Plateau de Malzéville', 'Meurthe-et-Moselle', 'vallonné', 'Sortie de Nancy par le plateau, retour par Seichamps.',
    [[48.6921, 6.1844], [48.7120, 6.1840], [48.7330, 6.2370], [48.7130, 6.2650]]),
  L('b-sion', 'Colline de Sion', 'Meurthe-et-Moselle', 'vallonné', 'Le Saintois autour de la colline inspirée, par Vaudémont.',
    [[48.4870, 6.0880], [48.4300, 6.0830], [48.4150, 6.0480], [48.4520, 6.0350]]),
  L('b-cotes-toul', 'Côtes de Toul', 'Meurthe-et-Moselle', 'vallonné', 'Vignoble des côtes de Toul par Bruley et Lucey.',
    [[48.6750, 5.8910], [48.7100, 5.8600], [48.7150, 5.8430], [48.6900, 5.8480]]),
  L('b-luneville', 'Forêt de Mondon', 'Meurthe-et-Moselle', 'plat', 'Boucle roulante à l’est de Lunéville, idéale pour l’endurance.',
    [[48.5890, 6.4970], [48.6000, 6.5640], [48.5890, 6.6050], [48.5650, 6.5280]]),
  L('b-madine', 'Lac de Madine et Hattonchâtel', 'Meuse', 'vallonné', 'Tour du lac puis montée sur la côte de Meuse.',
    [[48.9330, 5.7600], [48.9380, 5.7140], [49.0040, 5.6990], [48.9830, 5.7070], [48.9990, 5.7880]]),
  L('b-gorze', 'Metz – Gorze', 'Moselle', 'vallonné', 'Vallée de la Moselle et plateau de Gravelotte.',
    [[49.1193, 6.1757], [49.0790, 6.0730], [49.0510, 6.0010], [49.1100, 6.0270]]),
  L('b-trois-frontieres', 'Trois frontières', 'Moselle', 'plat', 'Le long de la Moselle entre France, Luxembourg et Allemagne.',
    [[49.4400, 6.3580], [49.4700, 6.3640], [49.5450, 6.3670], [49.5300, 6.3810], [49.4730, 6.3900]]),
  L('b-bitche', 'Pays de Bitche', 'Moselle', 'vallonné', 'Forêts des Vosges du Nord par Sturzelbronn et Baerenthal.',
    [[49.0520, 7.4290], [49.0480, 7.5870], [48.9750, 7.5130]]),
  L('b-lacs-gerardmer', 'Lacs de Gérardmer et Longemer', 'Vosges', 'vallonné', 'Deux lacs, Xonrupt et la vallée des Bas-Rupts.',
    [[48.0716, 6.8780], [48.0820, 6.9270], [48.0640, 6.9500], [48.0560, 6.9010]]),
  L('b-ballon', "Ballon d'Alsace et col de Bussang", 'Vosges', 'montagne', 'Montée du Ballon, descente sur Sewen et Masevaux, retour par Thann et le col de Bussang.',
    [[47.8566, 6.8226], [47.8222, 6.8406], [47.8060, 6.9040], [47.7745, 6.9975], [47.8290, 7.0790], [47.8810, 6.9220], [47.8850, 6.8530]]),
  L('b-sainte-odile', 'Mont Sainte-Odile', 'Alsace', 'montagne', 'Obernai, Ottrott, le mont puis retour par Barr.',
    [[48.4620, 7.4820], [48.4560, 7.4250], [48.4370, 7.4040], [48.4080, 7.4490], [48.4340, 7.4700]]),
  L('b-vins', 'Route des vins', 'Alsace', 'vallonné', 'Colmar, Kaysersberg, Riquewihr et Ribeauvillé.',
    [[48.0790, 7.3580], [48.1380, 7.2630], [48.1660, 7.2980], [48.1950, 7.3190], [48.1880, 7.3970], [48.1280, 7.3850]]),
  L('b-grand-ballon', 'Grand Ballon et Markstein', 'Alsace', 'montagne', 'Le plus haut sommet des Vosges, retour par Guebwiller.',
    [[47.8060, 7.1760], [47.9010, 7.0980], [47.9230, 7.0330], [47.9100, 7.2100]]),
  L('b-montagne-reims', 'Montagne de Reims', 'Champagne', 'vallonné', 'Vignoble par Verzenay et Hautvillers.',
    [[49.2580, 4.0310], [49.1590, 4.1450], [49.0810, 3.9440]]),
  L('b-chevreuse', 'Vallée de Chevreuse', 'Île-de-France', 'vallonné', 'Les côtes classiques autour de Dampierre et Cernay.',
    [[48.7060, 2.0710], [48.7050, 1.9840], [48.6730, 1.9730]]),
  L('b-annecy', 'Tour du lac d’Annecy', 'Alpes', 'plat', 'Le tour complet du lac par Talloires et Duingt.',
    [[45.8990, 6.1290], [45.8410, 6.2130], [45.7770, 6.2240], [45.8270, 6.2000]]),
  L('b-ventoux', 'Mont Ventoux par Bédoin', 'Provence', 'montagne', 'Le Géant de Provence, descente sur Malaucène.',
    [[44.1250, 5.1780], [44.1740, 5.2790], [44.1740, 5.1320]]),
];

/** Boucles imaginaires, calculées sur le téléphone : toujours disponibles, même hors ligne. */
const bump = (t: number, c: number, w: number) => Math.exp(-(((t - c) / w) ** 2));
const VIRTUAL: LibraryRoute[] = [
  { id: 'v-etangs', name: 'Circuit des Étangs', region: 'Boucles imaginaires', terrain: 'plat', lengthKm: 18, via: [], loop: true, description: 'Tout plat, pour l’endurance ou les séances au seuil.',
    virtual: (t) => ({ r: 1 + 0.25 * Math.sin(3 * t * 6.283) + 0.1 * Math.cos(7 * t * 6.283), ele: 210 + 3 * Math.sin(t * 6.283 * 4) }) },
  { id: 'v-trois-cotes', name: 'Boucle des Trois Côtes', region: 'Boucles imaginaires', terrain: 'vallonné', lengthKm: 30, via: [], loop: true, description: 'Trois bosses de 1 à 2 km entre 4 et 6 %.',
    virtual: (t) => ({ r: 1 + 0.3 * Math.sin(2 * t * 6.283 + 1) + 0.12 * Math.sin(5 * t * 6.283), ele: 250 + 70 * bump(t, 0.2, 0.04) + 55 * bump(t, 0.5, 0.035) + 90 * bump(t, 0.8, 0.05) }) },
  { id: 'v-col', name: 'Col des Brumes', region: 'Boucles imaginaires', terrain: 'montagne', lengthKm: 26, via: [], loop: true, description: 'Un vrai col : 8 km à 6–7 %, puis une longue descente.',
    virtual: (t) => ({ r: 1 + 0.35 * Math.sin(t * 6.283 * 2) + 0.15 * Math.sin(t * 6.283 * 9), ele: 400 + 520 * (t < 0.42 ? Math.max(0, (t - 0.1) / 0.32) ** 1.1 : Math.max(0, 1 - (t - 0.42) / 0.45)) }) },
  { id: 'v-criterium', name: 'Critérium du Port', region: 'Boucles imaginaires', terrain: 'plat', lengthKm: 4.2, via: [], loop: true, description: 'Petit circuit rapide pour les sprints et les courses entre amis.',
    virtual: (t) => ({ r: 1 + 0.4 * Math.cos(2 * t * 6.283) ** 3, ele: 5 + 2 * bump(t, 0.6, 0.08) }) },
  { id: 'v-haute-vallee', name: 'Tour de la Haute-Vallée', region: 'Boucles imaginaires', terrain: 'montagne', lengthKm: 48, via: [], loop: true, description: 'Grande boucle variée : faux plats, deux cols moyens, fond de vallée.',
    virtual: (t) => ({ r: 1 + 0.3 * Math.sin(3 * t * 6.283) + 0.2 * Math.cos(4 * t * 6.283 + 2), ele: 320 + 260 * bump(t, 0.3, 0.07) + 340 * bump(t, 0.68, 0.08) + 30 * Math.sin(t * 40) }) },
];

export const LIBRARY: LibraryRoute[] = [...VIRTUAL, ...TOWNS, ...LOOPS, ...ONE_WAY.map((r) => ({ ...r, terrain: r.terrain ?? (/col|ballon|planche|donon|hohneck/i.test(r.name) ? 'montagne' as const : 'vallonné' as const) }))]
  .map((r) => ({ ...r, dept: r.virtual ? 'Boucles imaginaires' : r.id.startsWith('t-') ? 'Moselle (57)' : DEPT[r.id] ?? r.region }));

const CLIMB = 'route-climb:';
/** Dénivelé positif connu (m) : calculé pour les boucles imaginaires, mémorisé après le premier calcul pour les autres. */
export function knownClimb(r: LibraryRoute): number | undefined {
  if (r.virtual) {
    let c = 0, prev = r.virtual(0).ele;
    for (let i = 1; i <= 900; i++) { const e = r.virtual(i / 900).ele; if (e > prev) c += e - prev; prev = e; }
    return Math.round(c);
  }
  const v = localStorage.getItem(CLIMB + r.id);
  return v ? Number(v) : undefined;
}
export function rememberClimb(r: LibraryRoute, climbM: number, km?: number) {
  localStorage.setItem(CLIMB + r.id, String(Math.round(climbM)));
  if (km) localStorage.setItem('route-km:' + r.id, km.toFixed(1));
}
export const knownKm = (r: LibraryRoute) => Number(localStorage.getItem('route-km:' + r.id)) || undefined;

/** Forme du relief (25 altitudes régulières) pour le petit dessin de la liste ; même règle que le dénivelé. */
export function knownShape(r: LibraryRoute): number[] | undefined {
  if (r.virtual) return Array.from({ length: 25 }, (_, i) => Math.round(r.virtual!(i / 24).ele));
  try { return JSON.parse(localStorage.getItem('route-shape:' + r.id) ?? 'null') ?? undefined; } catch { return undefined; }
}
export function rememberShape(r: LibraryRoute, points: { d: number; ele: number }[]) {
  const end = points[points.length - 1].d;
  let j = 0;
  const e = Array.from({ length: 25 }, (_, i) => { while (j < points.length - 1 && points[j].d < (end * i) / 24) j++; return Math.round(points[j].ele); });
  localStorage.setItem('route-shape:' + r.id, JSON.stringify(e));
}
/** Tracé déjà sur l'appareil ou livré avec l'appli : aucun calcul à demander. */
export const isLocal = (r: LibraryRoute) => !!r.virtual || SHIPPED.has(r.id) || !!localStorage.getItem(CACHE + r.id);

/** Distance approximative (km) d'après les points de passage. */
export function approxKm(r: LibraryRoute) {
  if (r.lengthKm) return r.lengthKm;
  const pts = r.loop ? [...r.via, r.via[0]] : r.via;
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const dx = (b[1] - a[1]) * 111.32 * Math.cos((a[0] * Math.PI) / 180), dy = (b[0] - a[0]) * 110.54;
    d += Math.hypot(dx, dy);
  }
  return Math.round(d * 1.3); // les routes ne vont pas en ligne droite
}

function virtualGpx(r: LibraryRoute) {
  const lat0 = 46.9, lon0 = 4.2, N = 900;
  // rayon moyen pour obtenir la longueur voulue
  let per = 0, prev: [number, number] | undefined;
  const shape = (i: number) => { const t = i / N, a = t * Math.PI * 2, { r: rr } = r.virtual!(t); return [Math.cos(a) * rr * 1.15, Math.sin(a) * rr] as [number, number]; };
  for (let i = 0; i <= N; i++) { const p = shape(i); if (prev) per += Math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p; }
  const scale = (r.lengthKm! * 1000) / per;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const pts: string[] = [];
  for (let i = 0; i <= N; i++) {
    const [x, y] = shape(i);
    const ele = r.virtual!(i / N).ele;
    pts.push(`<trkpt lat="${(lat0 + (y * scale) / 110540).toFixed(6)}" lon="${(lon0 + (x * scale) / kx).toFixed(6)}"><ele>${ele.toFixed(1)}</ele></trkpt>`);
  }
  return `<?xml version="1.0"?><gpx version="1.1" creator="Velo Maison" data-imaginary="1"><trk><name>${r.name}</name><trkseg>${pts.join('')}</trkseg></trk></gpx>`;
}

/** Tracés livrés avec l'appli. */
const SHIPPED = new Set(['nocti-run', 'h-sarre', 'demo-michael', 'nancy-10km', 'nancy-places', 't-cuvry-15', 't-cuvry-25', 't-cuvry-40', 't-cuvry-60', 'ballon-alsace', 'schlucht', 'route-des-cretes', 'donon', 'planche',
  'b-bitche', 'b-lacs-gerardmer', 'b-ballon', 'b-sainte-odile', 'b-vins', 'b-grand-ballon']);

const CACHE = 'route-cache2:';
// Les anciens tracés pouvaient passer par des chemins : on les oublie, avec leurs distances et dénivelés.
if (!localStorage.getItem('routes-v2')) {
  for (const k of Object.keys(localStorage)) if (/^route-(cache|climb|km):/.test(k)) localStorage.removeItem(k);
  localStorage.setItem('routes-v2', '1');
}

/** Dépose le profil « route revêtue uniquement » sur BRouter (il ne le garde que quelque temps) et renvoie son identifiant. */
let profile: Promise<string> | undefined;
function roadProfile(): Promise<string> {
  return (profile ??= (async () => {
    const src = await fetch('./profil-route.brf');
    if (!src.ok) throw new Error(`Profil de route introuvable (${src.status})`);
    const res = await fetch('https://brouter.de/brouter/profile', { method: 'POST', body: await src.text() });
    if (!res.ok) throw new Error(`Calcul du parcours impossible (${res.status})`);
    const { profileid, error } = (await res.json()) as { profileid?: string; error?: string };
    if (!profileid || error) throw new Error('Calcul du parcours impossible (profil refusé)');
    return profileid;
  })().catch((e) => { profile = undefined; throw e; }));
}

/** Retire les allers-retours : un point de passage dans un cul-de-sac ne doit pas imposer de demi-tour. */
export function trimSpurs(gpx: string): string {
  const all = gpx.match(/<trkpt[\s\S]*?<\/trkpt>/g) ?? [];
  const out: { x: string; lat: number; lon: number }[] = [];
  const same = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
    Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 111000 * Math.cos((a.lat * Math.PI) / 180)) < 1;
  for (const x of all) {
    const p = { x, lat: Number(/lat="([^"]+)"/.exec(x)?.[1]), lon: Number(/lon="([^"]+)"/.exec(x)?.[1]) };
    if (out.length && same(out[out.length - 1], p)) continue;
    if (out.length > 1 && same(out[out.length - 2], p)) { out.pop(); continue; }
    out.push(p);
  }
  if (out.length < 2) return gpx;
  return `<?xml version="1.0"?><gpx version="1.1" creator="Velo Maison"><trk><name>x</name><trkseg>${out.map((p) => p.x).join('')}</trkseg></trk></gpx>`;
}

/** Renvoie le GPX du parcours (livré avec l'appli, sinon cache local, sinon calcul par BRouter). */
export async function fetchLibraryGpx(r: LibraryRoute): Promise<string> {
  const named = (g: string) => g.replace(/<name>[^<]*<\/name>/, `<name>${r.name}</name>`);
  if (r.virtual) return virtualGpx(r);
  if (SHIPPED.has(r.id)) {
    const res = await fetch(`./routes/${r.id}.gpx`);
    if (!res.ok) throw new Error(`Parcours introuvable (${res.status})`);
    return named(await res.text()).replace('<gpx', `<gpx data-real="${r.id}"`);
  }
  const cached = localStorage.getItem(CACHE + r.id);
  if (cached) return named(cached);
  const gpx = await roadGpx(r.loop ? [...r.via, r.via[0]] : r.via);
  try { localStorage.setItem(CACHE + r.id, gpx); } catch { /* cache plein : tant pis */ }
  return named(gpx);
}
/** Itinéraire sur route revêtue entre des points [lat, lon], calculé par BRouter. */
export async function roadGpx(via: [number, number][]): Promise<string> {
  const lonlats = via.map(([lat, lon]) => `${lon},${lat}`).join('|');
  // ce serveur gratuit refuse par moments (400 ou 504 quand il est chargé) : le même calcul passe un peu plus tard
  let raw = '';
  for (let n = 0; ; n++) {
    const url = `https://brouter.de/brouter?lonlats=${encodeURIComponent(lonlats)}&profile=${await roadProfile()}&alternativeidx=0&format=gpx`;
    const res = await fetch(url);
    if (res.ok) { raw = await res.text(); break; }
    profile = undefined;
    if (n === 2) throw new Error('le serveur de tracés est débordé. Réessaie dans quelques minutes, ou prends un parcours imaginaire.');
    await new Promise((r) => setTimeout(r, 2000 + 3000 * n));
  }
  if (!raw.includes('<trkpt')) throw new Error('Parcours introuvable');
  return trimSpurs(raw);
}

// ---------- Mon point de départ (gardé seulement sur le téléphone) ----------
export interface HomeStart { lat: number; lon: number; label: string }
const HOME = 'homeStart';
export const loadHome = (): HomeStart | null => { try { return JSON.parse(localStorage.getItem(HOME) ?? 'null'); } catch { return null; } };
export const HOME_LINK = 'homeLink';
export const saveHome = (h: HomeStart | null) => (localStorage.removeItem(HOME_LINK), h ? localStorage.setItem(HOME, JSON.stringify(h)) : localStorage.removeItem(HOME));
export const HOME_KMS = [15, 25, 40, 60];
const DIRS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
/** Boucle depuis mon point de départ, dans une des 8 directions. */
export function homeLoop(h: HomeStart, km: number, dir: number): LibraryRoute {
  const deg = (dir % 8) * 45;
  return { id: `home-${km}-${deg}-${h.lat.toFixed(4)}-${h.lon.toFixed(4)}`, name: `Depuis chez moi · ${km} km vers le ${DIRS[dir % 8]}`, region: 'Mon départ', description: '', via: loopVia(h.lat, h.lon, km, deg), loop: true, lengthKm: km };
}
/** Adresse → position (OpenStreetMap Nominatim), appelé depuis le téléphone. */
export async function geocode(q: string): Promise<HomeStart> {
  // en France, l'adresse exacte (numéro compris) vient du service public ; ailleurs ou sinon, OpenStreetMap
  try {
    const r = await fetch(`https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(q)}`), f = r.ok ? ((await r.json()) as { features: { geometry: { coordinates: [number, number] }; properties: { label: string; score: number } }[] }).features[0] : undefined;
    if (f && f.properties.score > 0.6) return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], label: f.properties.label };
  } catch { /* on essaie l'autre */ }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=fr,de,lu,be,ch&q=${encodeURIComponent(q)}`, { headers: { 'Accept-Language': 'fr' } });
  if (!res.ok) throw new Error(`recherche impossible (${res.status})`);
  const r = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  if (!r.length) throw new Error('adresse introuvable');
  return { lat: Number(r[0].lat), lon: Number(r[0].lon), label: r[0].display_name.split(',').slice(0, 2).join(',') };
}

// Nancy : emprises des monuments dessinés à la main (nancy.ts), rues commerçantes et sols de pierre ou de gravier.
// Données seules, sans import : lues par landmarks.ts et town.ts dès le chargement. Emprises : BD TOPO de l'IGN (Licence Ouverte).
type Pt = [number, number];

/** Contours (u, v) en mètres, dans le repère de chaque lieu : origine, puis direction de l'axe u (est, sud). */
export const PLANS: Record<string, { lat: number; lon: number; axis: Pt; rings: Record<string, Pt[]> }> = {
  stan: { lat: 48.69356, lon: 6.18331, axis: [0.899, -0.438], rings: {
    opera: [[55.9, -34.1], [55.7, -4.6], [119.2, -3.3], [121.4, -5.1], [127.9, -3.5], [129.4, -5.3], [131.1, -5.2], [131, -3.3], [145.5, -3], [145.5, -5.4], [147.4, -5.4], [150.2, -11.8], [152.5, -11.9], [152.8, -21.2], [153.8, -23], [137, -32.3], [131.7, -32.2], [131.7, -30.6], [130, -30.5], [129.2, -32.5], [124.8, -32.6], [123.1, -30.9], [121.4, -30.9], [120, -32.6]],
    hotel2: [[91.5, 41], [91.2, 37.2], [114.7, 36.9], [114.8, 12.3], [86.3, 11.6], [86.4, 40.8]],
    musee: [[-94.2, -38], [-94, -45.9], [-90.4, -45.8], [-90.4, -48.4], [-94, -48.5], [-93.8, -51.7], [-97.4, -52], [-97.6, -53], [-114.2, -53.1], [-115.9, -21.1], [-99.9, -20.3], [-100, -18.2], [-94.2, -18.1], [-94.2, -20], [-76.5, -19.3], [-76.8, -8.5], [-61.5, -8], [-60.3, -36.7], [-76, -37.5], [-76.2, -32.8], [-94.3, -33.5], [-94.3, -35.3], [-90.7, -35.2], [-90.7, -37.8]],
    ville: [[-49.8, 98.3], [-43.4, 98.8], [31.2, 100.6], [39.8, 99.8], [44.1, 94.8], [40.2, 48.1], [-51.2, 48.1], [-56.6, 92.2], [-53.1, 94.8], [-52.2, 96.9]],
    jacquet: [[-78.5, 8.2], [-78.4, 36.8], [-64.5, 36.8], [-62.8, 8.6]],
    hotel: [[86.4, 40.8], [86.3, 11.6], [54.8, 10.9], [53.9, 39.6]],
  } },
  gouv: { lat: 48.69709, lon: 6.18145, axis: [0.9, -0.436], rings: {
    palais: [[-75.7, -20.9], [-75.6, -19.6], [-73.5, -19.8], [-73.6, -16], [-70, -15.8], [-69.9, -1], [-59, -0.9], [-58.9, -1.7], [-56.1, -2.3], [-49.8, -2], [-48.6, -0.6], [-45.1, -0.4], [-35.2, -0.2], [-35.2, -1.1], [-32.4, -1.5], [-26.2, -1.3], [-25.2, 0.1], [-12.2, 0.5], [-12.1, -1.1], [-9.7, -0.7], [-9.1, 1], [-8.2, 0.1], [-9.6, -1.5], [-9.5, -6.3], [-13.2, -6.9], [-13.1, -12.6], [-9.6, -12.5], [-9.4, -18.4], [-6.6, -18.3], [-6.7, -19.5], [-24.4, -20], [-25.3, -19.6], [-25.4, -18.6], [-24.3, -18.5], [-25.3, -16.2], [-31.6, -16.3], [-57.4, -17], [-58.4, -17.6], [-57.4, -20.7]],
  } },
  thermal: { lat: 48.67982, lon: 6.16944, axis: [0.9, -0.436], rings: {
    bains: [[-38.3, 60], [-38.2, 56.5], [-21.8, 56.7], [-21.5, 50.5], [-31.5, 50.2], [-31.1, 15.2], [-21.9, 15.1], [-18.7, 18.8], [-13.8, 19.2], [-10.6, 16.9], [-9.2, 14], [-9.4, 11.1], [-11.5, 7.8], [-16.2, 6.2], [-18.7, 6.8], [-21.4, 9.2], [-21.4, 7.8], [-32.3, 7.6], [-32.3, 8.8], [-43.4, 8.5], [-43.3, 7.4], [-66.2, 7], [-66.3, 8.1], [-77.5, 7.9], [-77.4, 6.8], [-82.3, 6.8], [-82.3, 5.2], [-92.2, 5.1], [-92.3, 6.6], [-97.2, 6.5], [-97.3, 15.1], [-100.1, 15.1], [-100.2, 19], [-101.8, 19], [-101.9, 25.4], [-100.2, 25.4], [-100.6, 45.2], [-102, 45.2], [-102.2, 51.5], [-100.7, 51.5], [-100.7, 55.4], [-93.3, 55.6], [-93.3, 62.3], [-80.3, 62.4], [-80.1, 55.8], [-71.8, 55.9], [-71.8, 59.6]],
  } },
  carnot: { lat: 48.69422, lon: 6.1769, axis: [0.9, -0.436], rings: {
    droit: [[-144, 157.5], [-125.1, 157.8], [-125.1, 160.3], [-65.8, 161.2], [-65.7, 128.6], [-119, 128.3], [-119.1, 131.7], [-120.8, 132.4], [-120.7, 133.7], [-119.1, 134.2], [-120.2, 143.6], [-119.3, 143.6], [-119.6, 154.9], [-124.4, 154.8], [-124.3, 146.8], [-126.6, 146.7], [-126.5, 127.6], [-134.3, 127.5], [-134.3, 117], [-64.9, 117.9], [-64.7, 66.1], [-146.2, 65], [-146.1, 120.4], [-143.5, 120.5]],
  } },
  thiers: { lat: 48.69039, lon: 6.1746, axis: [1, 0], rings: {
    tour: [[6.5, -13.6], [-0.9, -9.9], [9.8, 12.4], [16.3, 9.3], [14.8, 6.2], [17.9, 4.6], [13.3, -4.9], [25.3, -10.8], [13.2, -36.4], [-0.9, -29.8]],
  } },
};

const at = (k: string, u: number, v: number) => { const p = PLANS[k], l = Math.hypot(...p.axis), x = (u * p.axis[0] - v * p.axis[1]) / l, z = (u * p.axis[1] + v * p.axis[0]) / l; return { lat: p.lat - z / 110540, lon: p.lon + x / (111320 * Math.cos((p.lat * Math.PI) / 180)) }; };
/** Lieux dessinés à la main ; box : [axe est, axe sud, u0, u1, v0, v1], emprise où les bâtiments de la carte sont retirés. */
export const NANCY: { id: string; lat: number; lon: number; clear: number; any?: number; box?: number[] }[] = [
  { id: 'stanislas', lat: 48.69356, lon: 6.18331, clear: 1, box: [0.899, -0.438, -62, 50, -96, 100] }, { id: 'stanislas-est', lat: 48.69356, lon: 6.18331, clear: 1, box: [0.899, -0.438, 44, 130, -62, 45] },
  { id: 'stanislas-ouest', lat: 48.69356, lon: 6.18331, clear: 1, box: [0.899, -0.438, -102, -60, -46, -14] }, { id: 'jacquet', lat: 48.69356, lon: 6.18331, clear: 1, box: [0.899, -0.438, -80, -60, 8, 38] },
  { id: 'archere', ...at('stan', 0, -110), clear: 1, box: [0.899, -0.438, -40, 40, -16, 16] }, { id: 'carriere', lat: 48.69709, lon: 6.18145, clear: 1, box: [0.9, -0.436, -72, -6, -26, 4] },
  { id: 'desilles', lat: 48.69797, lon: 6.17417, clear: 9, any: 0 }, { id: 'catherine', lat: 48.69557, lon: 6.18993, clear: 9, any: 0 },
  { id: 'carnot', lat: 48.69424, lon: 6.176865, clear: 1, box: [0.9, -0.436, -152, -60, 60, 166] }, { id: 'pepiniere', lat: 48.69714, lon: 6.1825, clear: 14, any: 0 },
  { id: 'saintemarie', lat: 48.6806, lon: 6.1705, clear: 1, box: [1, 0, 12, 34, -132, -108] }, { id: 'alsacienne', lat: 48.6806, lon: 6.1705, clear: 1, box: [1, 0, 90, 114, -32, -10] },
  { id: 'thermal', lat: 48.67982, lon: 6.16944, clear: 1, box: [0.9, -0.436, -104, -5, 4, 66] },
  { id: 'artem', lat: 48.6735, lon: 6.1695, clear: 0 }, { id: 'artem-nord', lat: 48.674802, lon: 6.170449, clear: 1, box: [0.437, 0.9, -5, 225, -1, 215] }, { id: 'artem-sud', lat: 48.674802, lon: 6.170449, clear: 1, box: [0.437, 0.9, 200, 292, -4, 62] },
  { id: 'thiers', lat: 48.69039, lon: 6.1746, clear: 1, box: [1, 0, 0, 20, -32, 8] }, { id: 'saintjean', lat: 48.69012, lon: 6.18025, clear: 0 }, { id: 'diamants', lat: 48.68991, lon: 6.18042, clear: 9, any: 500 },
  { id: 'cathedrale-nancy', lat: 48.69126, lon: 6.18594, clear: 30, any: 2000 }, { id: 'epvre', lat: 48.6958, lon: 6.17992, clear: 30, any: 1800 },
];

const M = (a: { lat: number; lon: number }, lat: number, lon: number): Pt => [(lon - a.lon) * 73500, (lat - a.lat) * 110540];
/** distance (m) d'un point à une ligne brisée [lat, lon] */
const off = (line: Pt[], lat: number, lon: number) => { let d = 1e9; for (let i = 0; i + 1 < line.length; i++) { const o = { lat, lon }, a = M(o, ...line[i]), b = M(o, ...line[i + 1]), l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.min(1, Math.max(0, -(a[0] * (b[0] - a[0]) + a[1] * (b[1] - a[1])) / l)); d = Math.min(d, Math.hypot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); } return d; };
/** rue Saint-Georges et rue Saint-Jean, de la cathédrale à la rue Lallement */
const JEAN: Pt[] = [[48.69135, 6.18415], [48.69055, 6.18192], [48.68935, 6.17855]];
const inNancy = (lat: number, lon: number) => lat > 48.66 && lat < 48.71 && lon > 6.15 && lon < 6.21;
/** Rue Saint-Jean et ses abords : des vitrines à tous les rez-de-chaussée. */
export const onSaintJean = (lat: number, lon: number, r = 14) => inNancy(lat, lon) && off(JEAN, lat, lon) < r;
/** Sol particulier sous la course : places de pierre claire, allées des parcs, béton beige de la rue Saint-Jean. [couleur, demi-largeur, parc] */
const SOILS: [Pt[], number, string, number, boolean][] = [
  [[[48.6950, 6.18262], [48.6929, 6.18365]], 60, '#cfc3ac', 9, false], [[[48.6966, 6.1816], [48.6950, 6.18262]], 16, '#c9bda6', 4.6, false],
  [[[48.69885, 6.18765], [48.6976, 6.1838], [48.69675, 6.18205]], 34, '#cdbfa3', 4.2, true], [[[48.6976, 6.1838], [48.6981, 6.1806]], 26, '#cdbfa3', 4.2, true],
  [[[48.6815, 6.1717], [48.6798, 6.1705]], 118, '#b3aca0', 4.2, true], [[[48.6741, 6.1702], [48.6728, 6.1672]], 30, '#c4bfb4', 4.2, false],
];
export function soilAt(lat: number, lon: number): { col: string; half: number; park: boolean } | undefined {
  if (!inNancy(lat, lon)) return undefined;
  if (onSaintJean(lat, lon)) return { col: '#b5a68c', half: 0, park: false };
  for (const [line, r, col, half, park] of SOILS) if (off(line, lat, lon) < r) return { col, half, park };
  return undefined;
}
/** Statues, obélisque, portes et kiosques que le relevé laser prend pour des arbres : [lat, lon, rayon]. */
const NOT_TREES: [number, number, number][] = [[48.69356, 6.18331, 48], [48.69424, 6.176865, 9], [48.69797, 6.17417, 10], [48.69557, 6.18993, 9], [48.69445, 6.1828, 14], [48.69711, 6.18255, 9], [48.68169, 6.17081, 9]];
export const noTree = (lat: number, lon: number) => inNancy(lat, lon) && NOT_TREES.some(([a, o, r]) => Math.hypot(...M({ lat: a, lon: o }, lat, lon)) < r);

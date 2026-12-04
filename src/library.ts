// Bibliothèque de parcours : quelques classiques de Lorraine et des Vosges.
// Les traces sont calculées à la demande par BRouter (routage vélo sur OpenStreetMap, altitude incluse),
// puis gardées en cache sur le téléphone.

export interface LibraryRoute {
  id: string;
  name: string;
  region: string;
  description: string;
  /** points de passage [lat, lon] */
  via: [number, number][];
}

export const LIBRARY: LibraryRoute[] = [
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

const CACHE = 'route-cache:';

/** Renvoie le GPX du parcours (cache local, sinon calcul par BRouter). */
export async function fetchLibraryGpx(r: LibraryRoute): Promise<string> {
  const named = (g: string) => g.replace(/<name>[^<]*<\/name>/, `<name>${r.name}</name>`);
  const cached = localStorage.getItem(CACHE + r.id);
  if (cached) return named(cached);
  const lonlats = r.via.map(([lat, lon]) => `${lon},${lat}`).join('|');
  const url = `https://brouter.de/brouter?lonlats=${encodeURIComponent(lonlats)}&profile=fastbike&alternativeidx=0&format=gpx`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Calcul du parcours impossible (${res.status})`);
  const gpx = await res.text();
  if (!gpx.includes('<trkpt')) throw new Error('Parcours introuvable');
  try { localStorage.setItem(CACHE + r.id, gpx); } catch { /* cache plein : tant pis */ }
  return named(gpx);
}

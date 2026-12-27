// Vraies rues d'après la BD TOPO de l'IGN (Licence Ouverte), pour n'importe quel parcours en France :
// maisons avec leur hauteur, leur toit et leurs murs, rues nommées, forêts selon l'essence, rivières, voies ferrées.
import { positionAt, type Route } from './route';
import { AREA, KZ, STYLE, covered, kxAt, type PlaceKind, type RealData } from './real';

type XY = [number, number];
interface Feature { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, string | number | boolean | null> }

const PAGE = 5000;
const LAYERS: Record<string, string> = {
  batiment: 'nature,usage_1,construction_legere,date_d_apparition,nombre_de_logements,nombre_d_etages,materiaux_des_murs,hauteur,altitude_minimale_sol,altitude_minimale_toit,altitude_maximale_toit',
  troncon_de_route: 'nature,importance,position_par_rapport_au_sol,nom_voie_ban_gauche,nom_voie_ban_droite,largeur_de_chaussee,urbain,fictif',
  zone_de_vegetation: 'nature', surface_hydrographique: 'nature,position_par_rapport_au_sol',
  troncon_hydrographique: 'nature,position_par_rapport_au_sol,cpx_toponyme_de_cours_d_eau,fictif,persistance',
  troncon_de_voie_ferree: 'nature,position_par_rapport_au_sol', zone_d_activite_ou_d_interet: 'nature,toponyme,nature_detaillee',
  equipement_de_transport: 'nature,toponyme', zone_d_habitation: 'nature,toponyme,importance', cimetiere: 'nature', terrain_de_sport: 'nature,nature_detaillee', detail_orographique: 'nature,toponyme',
};

async function layer(name: string, box: string, signal: AbortSignal): Promise<Feature[]> {
  const out: Feature[] = [];
  for (let page = 0; page < 5; page++) {
    const u = `https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&TYPENAMES=BDTOPO_V3:${name}`
      + `&PROPERTYNAME=geometrie,${LAYERS[name]}&COUNT=${PAGE}&STARTINDEX=${page * PAGE}&SORTBY=cleabs&BBOX=${box},urn:ogc:def:crs:EPSG::4326`;
    let got: Feature[] | undefined;
    for (let go = 0; !got; go++) {
      try {
        const r = await fetch(u, { signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]) });
        if (!r.ok) throw new Error(`IGN ${name} ${r.status}`);
        got = ((await r.json()) as { features: Feature[] }).features;
      } catch (e) { if (signal.aborted || go >= 2) throw e; await new Promise((r) => setTimeout(r, 800 * (go + 1))); }
    }
    out.push(...got);
    if (got.length < PAGE) break;
  }
  return out;
}

/** Découpe un contour au rectangle : une forêt de 20 km ne pèse que ce qu'on en voit. */
function clip(r: XY[], x0: number, y0: number, x1: number, y1: number): XY[] {
  for (const [axis, v, sg] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]] as const) {
    const out: XY[] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], ia = (a[axis] - v) * sg >= 0, ib = (b[axis] - v) * sg >= 0;
      if (ia) out.push(a);
      if (ia !== ib) { const t = (v - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    r = out;
  }
  return r;
}
/** Retire les points à moins de `gap` mètres du précédent. */
const thin = (r: XY[], gap: number) => { const out: XY[] = []; for (const p of r) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= gap) out.push(p); } return out; };

const PLACES: [RegExp, PlaceKind][] = [[/^Mairie/, 'mairie'], [/^Caserne de pompiers/, 'pompiers'], [/^Gendarmerie/, 'gendarmerie'], [/^(Police|Commissariat)/, 'police'], [/^Enseignement (primaire|secondaire)|^(Collège|Lycée)/, 'ecole'], [/^Hôtel$/, 'hotel']];

/** Vrai si la moitié du parcours au moins suit des routes connues (à 45 m près). */
function along(path: XY[], roads: Feature[], xy: (p: number[]) => XY) {
  const S = 30, on = new Set<string>();
  for (const f of roads) {
    const g = f.geometry; if (!g) continue;
    for (const l of (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) as number[][][]) for (let i = 0; i + 1 < l.length; i++) {
      const a = xy(l[i]), b = xy(l[i + 1]), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 15));
      for (let q = 0; q <= n; q++) on.add(`${Math.floor((a[0] + ((b[0] - a[0]) * q) / n) / S)},${Math.floor((a[1] + ((b[1] - a[1]) * q) / n) / S)}`);
    }
  }
  const near = path.filter(([x, y]) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (on.has(`${Math.floor(x / S) + i},${Math.floor(y / S) + j}`)) return true; return false; });
  return near.length * 2 >= path.length;
}

/** Morceau du parcours d'après l'IGN ; rien si l'on est hors de France. */
export async function fromIgn(route: Route, from: number, to: number, signal: AbortSignal, here = true): Promise<RealData | undefined> {
  const o = route.points[0], k = kxAt(o.lat), path: XY[] = [];
  let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
  for (let d = from; ; d = Math.min(to, d + 40)) {
    const p = positionAt(route, d);
    if (!covered(p.lat, p.lon)) return undefined;
    path.push([(p.lon - o.lon) * k, (p.lat - o.lat) * KZ]);
    la0 = Math.min(la0, p.lat); la1 = Math.max(la1, p.lat); lo0 = Math.min(lo0, p.lon); lo1 = Math.max(lo1, p.lon);
    if (d >= to) break;
  }
  const M = 450, box = [la0 - M / KZ, lo0 - M / k, la1 + M / KZ, lo1 + M / k].map((v) => v.toFixed(5)).join(',');
  const names = Object.keys(LAYERS), got = await Promise.all(names.map((n) => layer(n, box, signal))), L = Object.fromEntries(names.map((n, i) => [n, got[i]]));
  if (!L.batiment.length && !L.troncon_de_route.length) return undefined;
  // passé la frontière, l'IGN ne connaît plus que quelques routes isolées : ce n'est pas un décor
  if (here && !along(path, L.troncon_de_route, (p) => [(p[0] - o.lon) * k, (p[1] - o.lat) * KZ])) return undefined;

  const X0 = (lo0 - o.lon) * k - M, X1 = (lo1 - o.lon) * k + M, Y0 = (la0 - o.lat) * KZ - M, Y1 = (la1 - o.lat) * KZ + M;
  const xy = (p: number[]): XY => [(p[0] - o.lon) * k, (p[1] - o.lat) * KZ];
  const enc = (g: XY[]) => { const out: number[] = []; let a = 0, b = 0; for (const p of g) { const x = Math.round(p[0] * 10), y = Math.round(p[1] * 10); out.push(x - a, y - b); a = x; b = y; } return out; };
  const near = (p: XY, m: number) => path.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < m);
  const polys = (f: Feature): XY[][][] => {
    const g = f.geometry; if (!g) return [];
    const all = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as number[][][][];
    return all.map((p) => p.map((r) => r.slice(0, -1).map(xy)));
  };
  const lines = (f: Feature): XY[][] => {
    const g = f.geometry; if (!g) return [];
    return ((g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) as number[][][]).map((l) => l.map(xy));
  };
  const mid = (f: Feature): XY | undefined => {
    if (f.geometry?.type === 'Point') return xy(f.geometry.coordinates as number[]);
    const r = polys(f)[0]?.[0]; if (!r?.length) return undefined;
    return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  };
  const dm = (p: XY): XY => [Math.round(p[0] * 10), Math.round(p[1] * 10)];
  const ground = (f: Feature) => { const v = f.properties.position_par_rapport_au_sol; return v === null || v === undefined || String(v) === '0'; };
  const out: RealData = { lat: o.lat, lon: o.lon, from, to, b: [], w: [], a: [], l: [], n: [], p: [], t: [], c: [], f: [] };

  // l'année manque pour beaucoup de bâtiments : dans un lotissement, elle se déduit des maisons voisines
  const dated: [number, number, boolean][] = [];
  for (const f of L.batiment) { const y = parseInt(String(f.properties.date_d_apparition ?? '')), c = y && String(f.properties.usage_1) === 'Résidentiel' ? mid(f) : undefined; if (c) dated.push([...c, y >= 1978]); }
  const recent = (c: XY) => {
    const q = dated.map(([x, y, r]) => ({ r, d: Math.hypot(x - c[0], y - c[1]) })).filter((v) => v.d < 140).sort((a, b) => a.d - b.d).slice(0, 5);
    return q.length > 1 && q.filter((v) => v.r).length > q.length * 0.7;
  };

  for (const f of L.batiment) {
    const p = f.properties, nat = String(p.nature ?? ''), use = String(p.usage_1 ?? '');
    for (const [r] of polys(f)) {
      if (!r || r.length < 3 || !near(r[0], 260)) continue;
      let area = 0; r.forEach((q, i) => { const s = r[(i + 1) % r.length]; area += (q[0] * s[1] - s[0] * q[1]) / 2; }); area = Math.abs(area);
      const sol = Number(p.altitude_minimale_sol) || 0, lo = Number(p.altitude_minimale_toit) || 0, hi = Number(p.altitude_maximale_toit) || 0;
      let h = Number(p.hauteur) || 0, rise = lo && hi ? Math.max(0, hi - lo) : -1;
      if (!h && hi && sol) h = hi - sol;
      rise = Math.min(rise, 14);
      const fl = Number(p.nombre_d_etages) || 0, flats = Number(p.nombre_de_logements) || 0, year = parseInt(String(p.date_d_apparition ?? '')) || 0, wood = String(p.materiaux_des_murs ?? '').includes('6');
      let kind: string | 0 = 0;
      if (/^(Eglise|Église|Chapelle)/.test(nat)) kind = 'c';
      else if (/^(Tour, donjon|Château|Fort)/.test(nat)) kind = 'p';
      else if (h <= 6.5 && (p.construction_legere === true || (use === 'Annexe' && area < 90))) kind = 'd';
      else if (/^(Serre|Silo|Hangar)/.test(nat) || use === 'Agricole' || use === 'Industriel') kind = 'i';
      else if (nat.startsWith('Industriel')) kind = use === 'Commercial et services' ? 's' : 'i';
      else if (use === 'Résidentiel') kind = flats > 5 && h > 7 ? 'a' : 'h';
      const home = kind === 'h' || kind === 'a' || kind === 0;
      const block = (kind === 'a' || (kind === 0 && h > 8)) && year >= 1948;
      const style = kind === 'p' ? STYLE.stone : home && (block || year >= 1978 || (!year && area < 420 && recent(r[0]))) ? STYLE.modern : home && wood ? STYLE.timber : home && p.materiaux_des_murs ? STYLE.plain : 0;
      out.b.push([kind, Math.round(h * 10), 0, 0, 0, enc(r), rise < 0 ? -1 : Math.round(rise * 10), fl, style]);
    }
  }
  for (const f of L.troncon_de_route) {
    const p = f.properties, nat = String(p.nature ?? '');
    if (!ground(f) || p.fictif === true || nat === 'Escalier' || nat === 'Bac ou liaison maritime') continue;
    const imp = Number(p.importance) || 5, kind = nat === 'Sentier' ? 3 : /^(Chemin|Route empierrée)/.test(nat) ? 3 : /cyclable/i.test(nat) ? 4 : imp <= 3 ? 2 : imp === 4 || p.urbain === true || p.nom_voie_ban_gauche ? 1 : 0;
    const name = p.nom_voie_ban_gauche || p.nom_voie_ban_droite;
    for (const l of lines(f)) if (l.some((q) => near(q, 230))) out.w.push([kind, name ? String(name) : 0, enc(l)]);
  }
  for (const f of L.troncon_de_voie_ferree) if (ground(f)) for (const l of lines(f)) if (l.some((q) => near(q, 230))) out.w.push([5, 0, enc(l)]);

  const area = (kind: number, f: Feature, gap: number) => {
    for (const rs of polys(f)) {
      const c = rs.map((r) => thin(clip(r, X0, Y0, X1, Y1), gap)).filter((r) => r.length > 2);
      if (c.length && rs[0].length) out.a.push([kind, ...c.map(enc)]);
    }
  };
  for (const f of L.zone_de_vegetation) {
    const n = String(f.properties.nature ?? '');
    area(/conif/i.test(n) ? AREA.pine : /mixte/i.test(n) ? AREA.mixed : /^(Forêt|Bois|Peupleraie)/.test(n) ? AREA.forest : n === 'Haie' ? AREA.scrub : n === 'Vigne' ? AREA.vineyard : n === 'Verger' ? AREA.orchard : AREA.scrub, f, 3);
  }
  for (const f of L.surface_hydrographique) if (ground(f)) area(AREA.water, f, 1);
  for (const f of L.terrain_de_sport) {
    const n = `${f.properties.nature ?? ''} ${f.properties.nature_detaillee ?? ''}`, kind = /football|rugby/i.test(n) ? 'foot' : /tennis/i.test(n) ? 'tennis' : /multi|basket|stade$/i.test(n) ? 'multi' : undefined;
    if (kind) for (const [r] of polys(f)) if (r?.length > 3 && r.some((q) => near(q, 230))) out.f!.push([kind, enc(r)]);
  }
  for (const f of L.cimetiere) area(AREA.cemetery, f, 1);
  for (const f of L.zone_d_habitation) if (String(f.properties.nature) !== 'Ruines') area(AREA.built, f, 3);
  for (const f of L.equipement_de_transport) {
    const n = String(f.properties.nature ?? ''), c = mid(f);
    if (n === 'Parking') area(AREA.paved, f, 1);
    if (/^Gare voyageurs/.test(n) && c) out.p.push(['gare', String(f.properties.toponyme ?? '').slice(0, 32), ...dm(c)]);
  }
  for (const f of L.zone_d_activite_ou_d_interet) {
    const kind = PLACES.find(([re]) => re.test(String(f.properties.nature ?? '')))?.[1], c = mid(f);
    if (kind && c && near(c, 260)) out.p.push([kind, String(f.properties.toponyme ?? '').slice(0, 32), ...dm(c)]);
  }
  for (const f of L.troncon_hydrographique) {
    const p = f.properties;
    if (!ground(f) || p.fictif === true || /buse|souterrain/i.test(String(p.nature ?? ''))) continue;
    const big = /^(la|le|l'|les)? ?(rivière|canal|fleuve)/i.test(String(p.cpx_toponyme_de_cours_d_eau ?? '')) || p.nature === 'Canal';
    for (const l of lines(f)) if (l.some((q) => near(q, 230))) out.l.push([big ? 'river' : 'stream', enc(l)]);
  }
  for (const f of L.zone_d_habitation) { const c = mid(f), n = f.properties.toponyme; if (c && n && Number(f.properties.importance) <= 3) out.t.push([String(n), ...dm(c)]); }
  for (const f of L.detail_orographique) { const c = mid(f), n = f.properties.toponyme; if (c && n && f.properties.nature === 'Col') out.c!.push([String(n), 0, ...dm(c)]); }
  return out;
}

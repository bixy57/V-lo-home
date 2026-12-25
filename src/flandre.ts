// Flandre : photos aériennes et relief laser publics de Digitaal Vlaanderen (service gratuit), l'équivalent des services de l'IGN.

/** Zone couverte, à peu près. */
export const flemish = (lat: number, lon: number) => lat > 50.82 && lat < 51.4 && lon > 3 && lon < 5.8;

const API = 'https://geo.api.vlaanderen.be', W = 20037508.342789244;
/** Photo aérienne d'une case de carte web (mêmes cases que l'IGN), en JPEG. */
export function orthoUrl(z: number, x: number, y: number) {
  const s = (2 * W) / 2 ** z, x0 = x * s - W, y1 = W - y * s;
  return `${API}/OMWRGBMRVL/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortho&STYLES=&CRS=EPSG:3857&BBOX=${x0},${y1 - s},${x0 + s},${y1}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg`;
}

/** Grille d'altitudes : DTM = sol, DSM = tout ce qui dépasse. NaN hors de Flandre. box : ouest, sud, est, nord. */
export async function heights(what: 'DTM' | 'DSM', crs: 'EPSG:3857' | 'EPSG:4326', box: number[], w: number, h: number, signal: AbortSignal): Promise<Float32Array | undefined> {
  const r = await fetch(`${API}/DHMV/wcs?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=DHMVII_${what}_1m&CRS=${crs}&BBOX=${box.join(',')}&WIDTH=${w}&HEIGHT=${h}&FORMAT=GeoTIFF`, { signal });
  return r.ok ? tiff(await r.arrayBuffer(), w, h) : undefined;
}

/** Lit un GeoTIFF simple : une bande de réels sur 32 bits, sans compression, en bandes ou en carreaux. */
export function tiff(buf: ArrayBuffer, w: number, h: number): Float32Array | undefined {
  if (buf.byteLength < 16) return undefined;
  const v = new DataView(buf), le = v.getUint16(0) === 0x4949; if (v.getUint16(2, le) !== 42) return undefined;
  const at = v.getUint32(4, le), tags = new Map<number, number[]>();
  for (let i = 0; i < v.getUint16(at, le); i++) {
    const e = at + 2 + i * 12, type = v.getUint16(e + 2, le), n = v.getUint32(e + 4, le), size = type === 3 ? 2 : type === 4 ? 4 : 0; if (!size) continue;
    const from = n * size > 4 ? v.getUint32(e + 8, le) : e + 8;
    tags.set(v.getUint16(e, le), Array.from({ length: n }, (_, q) => (size === 2 ? v.getUint16(from + q * 2, le) : v.getUint32(from + q * 4, le))));
  }
  const one = (t: number, or: number) => tags.get(t)?.[0] ?? or;
  if (one(256, 0) !== w || one(257, 0) !== h || one(258, 0) !== 32 || one(259, 1) !== 1) return undefined;
  const tw = one(322, w), th = one(323, one(278, h)), offs = tags.get(324) ?? tags.get(273) ?? [], across = Math.ceil(w / tw), out = new Float32Array(w * h).fill(NaN);
  offs.forEach((o, k) => {
    const x0 = (k % across) * tw, y0 = Math.floor(k / across) * th;
    for (let j = 0; j < th && y0 + j < h; j++) for (let i = 0; i < tw && x0 + i < w; i++) { const p = o + (j * tw + i) * 4; if (p + 4 > buf.byteLength) return; const a = v.getFloat32(p, le); if (a > -50 && a < 5000) out[(y0 + j) * w + x0 + i] = a; }
  });
  return out;
}

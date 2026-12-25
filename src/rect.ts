/** Plus petit rectangle orienté qui contient le contour : centre, axe long, demi-côtés. */
export function rect(p: number[]) {
  let best = { a: Infinity, cx: 0, cz: 0, ux: 1, uz: 0, l: 1, w: 1 };
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const ux = dx / len, uz = dz / len;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let k = 0; k < p.length; k += 2) { const a = p[k] * ux + p[k + 1] * uz, b = -p[k] * uz + p[k + 1] * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const s = (a1 - a0) * (b1 - b0);
    if (s < best.a) {
      const a = (a0 + a1) / 2, b = (b0 + b1) / 2, long = a1 - a0 >= b1 - b0;
      best = { a: s, cx: a * ux - b * uz, cz: a * uz + b * ux, ux: long ? ux : -uz, uz: long ? uz : ux, l: Math.max(a1 - a0, b1 - b0) / 2, w: Math.min(a1 - a0, b1 - b0) / 2 };
    }
  }
  return best;
}

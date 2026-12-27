// Coureur 3D : corps sculpté d'un seul tenant, animé par un squelette, tenue peinte aux couleurs choisies.
// Pour ceux qui courent sur un tapis ; même interface que le cycliste (rider3d.ts). Repris de bixy57/zwift-t900c,
// où tools/sculpte.ts fabrique le corps (runnerbody.ts).
import * as THREE from 'three';
import type { Kit } from './avatar';
import type { Rider3D } from './rider3d';
import { BODY } from './runnerbody';
import { ATLAS, BIND, BONES, gait, makeBones, setPose, stride, Swatch, SWATCHES, v3 } from './runnerpose';

// ---------- Corps ----------
const bodies: Partial<Record<'hi' | 'lo', THREE.BufferGeometry>> = {};
function bodyGeometry(lod: 'hi' | 'lo') {
  if (bodies[lod]) return bodies[lod]!;
  const { v, t, data } = BODY[lod], buf = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
  let o = 0;
  const take = (n: number) => { const at = o; o += n; return buf.slice(at, o); };
  const p16 = new Uint16Array(take(v * 6)), nor = new Int8Array(take(v * 3)), uv = new Uint16Array(take(v * 4)), ao = new Uint8Array(take(v)), bi = new Uint8Array(take(v * 2)), bw = new Uint8Array(take(v)), idx = new Uint16Array(take(t * 6));
  const pos = new Float32Array(v * 3), nn = new Int8Array(v * 4), col = new Uint8Array(v * 4), si = new Uint8Array(v * 4), wt = new Uint8Array(v * 4);
  for (let i = 0; i < v * 3; i++) pos[i] = (p16[i] / 65535) * 2.6 - 0.6;
  for (let i = 0; i < v; i++) {
    for (let k = 0; k < 3; k++) { nn[i * 4 + k] = nor[i * 3 + k]; col[i * 4 + k] = ao[i]; }
    col[i * 4 + 3] = 255;
    si[i * 4] = bi[i * 2]; si[i * 4 + 1] = bi[i * 2 + 1];
    wt[i * 4] = bw[i]; wt[i * 4 + 1] = 255 - bw[i];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(wt, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return (bodies[lod] = g);
}

// ---------- Tenue ----------
const mix = (a: string, b: string, t: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const accentOf = (kit: Kit) => (!kit.stripe || kit.stripe.startsWith('rgba') ? '#ffffff' : kit.stripe);

function paintKit(ctx: CanvasRenderingContext2D, kit: Kit) {
  const base = kit.base, accent = accentOf(kit), dark = kit.pattern === 'fade' ? accent : mix(base, '#0b0e14', 0.62), [, , w, h] = ATLAS.torso;
  // buste : le milieu du dos est au centre, le cou en haut
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  switch (kit.pattern) {
    case 'stripes': ctx.fillStyle = accent; for (let i = 0; i < 5; i++) ctx.fillRect(0, 170 + i * 34, w, 8); break;
    case 'halves': ctx.fillStyle = accent; ctx.fillRect(0, 270, w, h); break;
    case 'chevron':
      ctx.strokeStyle = accent; ctx.lineWidth = 22;
      for (const m of [0, w / 2, w]) { ctx.beginPath(); ctx.moveTo(m - 256, 160); ctx.lineTo(m, 250); ctx.lineTo(m + 256, 160); ctx.stroke(); }
      break;
    case 'fade': case 'duo': { // de haut en bas : les deux manches ont le même dessin, un fondu de gauche à droite ne s'y raccorderait pas
      const g = ctx.createLinearGradient(0, 170, 0, 370);
      g.addColorStop(0, base); g.addColorStop(kit.pattern === 'duo' ? 0.45 : 0.8, accent); g.addColorStop(1, dark);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      break;
    }
    default: ctx.fillStyle = accent; ctx.fillRect(0, 196, w, 20); ctx.fillStyle = dark; ctx.fillRect(0, 216, w, 9);
  }
  // bande réfléchissante dans le dos, ourlet
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(w / 2 - 5, 90, 10, 74);
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 418, w, 4);
  ctx.restore();
  const [mx, my, mw, mh] = ATLAS.sleeve;
  ctx.fillStyle = base; ctx.fillRect(mx, my, mw, mh); ctx.fillStyle = accent; ctx.fillRect(mx, my + mh * 0.8, mw, mh * 0.08);
  const [cx, cy, cw, ch] = ATLAS.shorts;
  ctx.fillStyle = '#1a1e26'; ctx.fillRect(cx, cy, cw, ch); ctx.fillStyle = base; ctx.fillRect(cx, cy + ch * 0.86, cw, ch * 0.05);
  const [sx, sy, sw, sh] = ATLAS.sock;
  ctx.fillStyle = '#f3f4f5'; ctx.fillRect(sx, sy, sw, sh);
  const flat: Record<Swatch, string> = { skin: '#dba681', hair: kit.hair ?? '#3a2a20', shoe: '#f4f5f6', sole: '#dfe3e6', dark: '#121418', accent: base, black: '#1a1e26', collar: dark };
  SWATCHES.forEach((s, i) => { ctx.fillStyle = flat[s]; ctx.fillRect(i * ATLAS.swatch, ATLAS.swatchY, ATLAS.swatch, ATLAS.swatch); });
}

// les tenues servent à plusieurs coureurs : une seule image par tenue
const outfits = new Map<string, { mat: THREE.MeshStandardMaterial; used: number }>();
function wear(kit: Kit) {
  const key = JSON.stringify([kit.base, kit.stripe, kit.pattern, kit.hair]);
  let o = outfits.get(key);
  if (!o) {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    paintKit(c.getContext('2d')!, kit);
    const map = new THREE.CanvasTexture(c);
    map.flipY = false; map.anisotropy = 4; map.colorSpace = THREE.SRGBColorSpace;
    outfits.set(key, (o = { mat: new THREE.MeshStandardMaterial({ map, roughness: 0.78, vertexColors: true }), used: 0 }));
  }
  o.used++;
  return { mat: o.mat, release: () => { if (--o!.used) return; o!.mat.map!.dispose(); o!.mat.dispose(); outfits.delete(key); } };
}

function nameTag(name: string, color: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(10,14,20,.7)'; ctx.beginPath(); ctx.roundRect(4, 8, 248, 48, 24); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(32, 32, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '700 28px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name.slice(0, 14), 140, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  label.scale.set(1.3, 0.33, 1); label.position.set(0, 2.05, 0); label.renderOrder = 10;
  return label;
}

export function createRunner(kit: Kit, opts: { frame?: string; name?: string; fine?: boolean } = {}): Rider3D {
  const fine = !!opts.fine, group = new THREE.Group(), body = new THREE.Group(), outfit = wear(kit);
  const bones = makeBones(() => new THREE.Bone());
  const skin = new THREE.SkinnedMesh(bodyGeometry(fine ? 'hi' : 'lo'), outfit.mat);
  skin.castShadow = true; skin.receiveShadow = fine;
  skin.boundingSphere = new THREE.Sphere(v3(0, 0.9, 0), 1.3);
  body.add(skin, ...BONES.map((n) => bones[n]));
  group.add(body);
  setPose(bones, BIND);
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONES.map((n) => bones[n] as THREE.Bone));
  skin.bind(skeleton, new THREE.Matrix4());
  const label = opts.name ? nameTag(opts.name, kit.base) : undefined;
  if (label) group.add(label);

  let ph = Math.random(), t = Math.random() * 10, slope = 0;
  const update = (dt: number, _cadence: number, speedMs: number, gradePct: number) => {
    t += dt;
    const v = Math.max(0, speedMs);
    if (v > 0.05) ph = (ph + (stride(v).steps / 120) * dt) % 1;
    slope += (gradePct / 100 - slope) * Math.min(1, dt * 3);
    setPose(bones, gait(ph, v, slope, t));
  };
  update(0, 0, 0, 0);
  const dispose = () => { label?.material.map?.dispose(); label?.material.dispose(); skeleton.dispose(); outfit.release(); };
  const setFar = (on: boolean) => { skin.geometry = bodyGeometry(fine && !on ? 'hi' : 'lo'); };
  return { group, body, label, update, dispose, setDetail: () => {}, setFar, angles: () => ({ crank: 0, wheel: 0 }) };
}

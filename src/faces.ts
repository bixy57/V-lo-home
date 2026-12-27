// Portraits : chacun choisit une image dans sa galerie, elle est réduite ici et gardée sur ce téléphone.
// Pendant un groupe, elle passe aux autres par le canal du moment, comme les positions : rien n'est enregistré en ligne.
import { $, show, toast } from './ui';

const MINE = 'mpFace', FROM = 'mpFaceFrom', SIZE = 192;
/** Seulement une petite image encodée sur place : ce texte vient parfois d'un autre appareil. */
export const validFace = (s: unknown): s is string => typeof s === 'string' && s.length < 60_000 && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]{100,}={0,2}$/.test(s);

export function myFace() { const s = localStorage.getItem(MINE); return validFace(s) ? s : ''; }
/** `from` : numéro de la fiche du proche qui l'a préparé ; « moi » si je l'ai choisi, ou enlevé, moi-même. */
export function setMyFace(img: string, from = 'moi') {
  if (img) localStorage.setItem(MINE, img); else localStorage.removeItem(MINE);
  localStorage.setItem(FROM, from);
}
/** J'ai choisi (ou enlevé) mon portrait : celui préparé par un proche ne le remplace plus. */
export const ownFace = () => localStorage.getItem(FROM) === 'moi';

/** Portraits reçus pendant ce groupe, par membre. */
export const faces = new Map<string, string>();

// ---- Choisir une image et la cadrer : on la glisse, on la grossit ----
let img: ImageBitmap | undefined, done: ((img: string) => void) | undefined;
let cx = 0, cy = 0;
const canvas = () => $<HTMLCanvasElement>('face-canvas'), zoom = () => $<HTMLInputElement>('face-zoom');
const side = () => Math.min(img!.width, img!.height) / Number(zoom().value);
function draw(c: HTMLCanvasElement) {
  if (!img) return;
  const s = side(), keep = (v: number, max: number) => Math.min(max - s / 2, Math.max(s / 2, v));
  cx = keep(cx, img.width); cy = keep(cy, img.height);
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, cx - s / 2, cy - s / 2, s, s, 0, 0, c.width, c.height);
}
function close() { show('face-sheet', false); img?.close(); img = undefined; done = undefined; }

/** Ouvre la galerie, puis le cadrage ; `use` reçoit le portrait réduit. */
export function chooseFace(use: (img: string) => void) {
  const f = $<HTMLInputElement>('face-file');
  f.value = '';
  f.onchange = async () => {
    const file = f.files?.[0];
    if (!file) return;
    try { img = await createImageBitmap(file); } catch { toast('Cette image ne s’ouvre pas. Essaie avec une photo ou une capture d’écran.'); return; }
    done = use;
    cx = img.width / 2; cy = img.height > img.width ? img.height * 0.4 : img.height / 2;
    zoom().value = '1';
    show('face-sheet', true);
    draw(canvas());
  };
  f.click();
}

export function setupFaces() {
  const c = canvas(), held = new Map<number, { x: number; y: number }>();
  zoom().oninput = () => draw(c);
  c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); held.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  c.onpointerup = c.onpointercancel = (e) => { held.delete(e.pointerId); };
  c.onpointermove = (e) => {
    const was = held.get(e.pointerId);
    if (!was || !img) return;
    const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
    if (other) { // deux doigts : l'écart grossit ou réduit
      const d = (p: { x: number; y: number }) => Math.hypot(p.x - other.x, p.y - other.y);
      zoom().value = String(Number(zoom().value) * (d({ x: e.clientX, y: e.clientY }) / Math.max(20, d(was))));
    } else {
      const k = side() / c.clientWidth;
      cx -= (e.clientX - was.x) * k; cy -= (e.clientY - was.y) * k;
    }
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    draw(c);
  };
  $('face-ok').onclick = () => {
    const small = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    draw(small);
    const webp = small.toDataURL('image/webp', 0.85), out = webp.startsWith('data:image/webp') ? webp : small.toDataURL('image/jpeg', 0.85);
    const use = done;
    close();
    if (validFace(out)) use?.(out); else toast('Ce portrait n’a pas pu être enregistré. Essaie une autre image.');
  };
  $('face-no').onclick = close;
}

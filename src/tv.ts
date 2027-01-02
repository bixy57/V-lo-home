// Page pour la télé : affiche un code, attend le téléphone, puis dessine la route et les compteurs reçus.
import { SteadyChannel } from './multiplayer';
import { TvSetup, TvTick, TvCall, TvCallMsg, TV_ALPHABET, cleanCode, fullRoute, unpackRoute } from './tvlink';
import { Link, Signal, callSupported } from './call';
import { Route, virtualLoop } from './route';
import { drawQr } from './group';
import { newVersion } from './update';
import { drawElevation, esc } from './ui';
import type { World3D, TimeOfDay, Weather } from './world3d';
import { RealStream } from './stream';
import type { LiveSky } from './weather';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
const clock = (s: number) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(Math.floor(s % 60)).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

let code = cleanCode(localStorage.getItem('tvScreen') ?? '');
if (code.length !== 5) {
  code = Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => TV_ALPHABET[n % 32]).join('');
  localStorage.setItem('tvScreen', code);
}
el('code').textContent = code;
drawQr(el<HTMLCanvasElement>('qr'), `${location.origin}${location.pathname.replace(/tv(\.html)?$/, '')}?tv=${code}`);

let setup: TvSetup | undefined;
let route: Route | undefined;
let world: World3D | undefined;
let worldKey = '';
let worldReady = false; // décor construit : un survol peut commencer
let flown = 0;
let streets: RealStream | undefined;
let ftp = 200;
let lastTick = 0;
let riding = false;
let sky: LiveSky | undefined;
let paintSky = () => {};


async function applySetup(s: TvSetup) {
  setup = s;
  worldReady = false;
  ftp = s.ftp || 200;
  route = unpackRoute(s);
  const full = s.decor ? await fullRoute(s) : undefined;
  if (setup !== s) return; // un autre réglage est arrivé entre-temps
  route = full ?? route;
  try {
    const m = await import('./world3d');
    world ??= Object.assign(new m.World3D(el<HTMLCanvasElement>('world')), { minPr: 0.5 });
    (window as unknown as { __world: World3D }).__world = world;
    const key = route ? `${s.routeName}|${s.pts!.length}|${s.real !== false}|${JSON.stringify(s.home ?? 0)}` : 'libre';
    world.kit = s.kit;
    if (key !== worldKey) {
      worldKey = key;
      streets?.cancel(); streets = undefined;
      const now = (streets = route && !route.imaginary && s.real !== false ? new RealStream(route) : undefined);
      if (now) await Promise.race([now.ready, new Promise((r) => setTimeout(r, 6000))]);
      if (streets !== now) return; // un autre parcours est arrivé entre-temps
      world.build(route ?? virtualLoop(), !route, now && { dem: now.dem, chunks: now.chunks, home: s.home });
      flown = 0; // décor neuf : le survol en cours reprend
      if (now) now.onChunk = (c) => { world?.addReal(c); el('credit').hidden = false; };
      el('credit').hidden = !now;
    }
    worldReady = true;
    world.setKit(s.kit);
    world.camMode = s.cam as World3D['camMode'];
    world.setMarkers(route ? s.markers : []);
    paintSky = () => world?.setAmbience((s.ambience.time === 'auto' ? m.realTimeOfDay() : s.ambience.time) as TimeOfDay, s.ambience.weather as Weather, sky);
    paintSky();
    world.start();
  } catch (e) {
    console.warn('3D indisponible sur cette télé', e); // les compteurs restent affichés
    world = undefined;
  }
}

function drawProfile(d: number, others: TvTick['others']) {
  const c = el<HTMLCanvasElement>('prof');
  c.hidden = !route;
  if (!route || !c.clientWidth) return;
  drawElevation(c, route);
  const x = c.getContext('2d')!, w = c.width, h = c.height, X = (m: number) => (Math.min(m, route!.lengthM) / route!.lengthM) * w;
  x.fillStyle = 'rgba(18,21,24,.55)'; x.fillRect(X(d), 0, w, h);
  for (const o of others) { x.fillStyle = o.kit?.base ?? '#7cc4ff'; x.fillRect(X(o.d) - h * 0.02, h * 0.3, h * 0.04, h); }
  x.fillStyle = '#ffc914'; x.fillRect(X(d) - h * 0.035, 0, h * 0.07, h);
}

function applyTick(k: TvTick) {
  lastTick = Date.now();
  const now = JSON.stringify(k.sky);
  if (now !== JSON.stringify(sky)) { sky = k.sky; paintSky(); }
  riding = k.run;
  el('wait').hidden = true; el('hud').hidden = false;
  if (world) {
    if (streets) streets.d = k.d;
    world.d = k.d; world.speedMs = k.v / 3.6; world.cadence = k.run ? k.c ?? 0 : 0;
    world.otherStates = k.others;
    if (route && worldReady && (k.fly?.n ?? 0) !== flown) { flown = k.fly?.n ?? 0; world.flyover(k.fly?.look); }
  }
  const pct = k.p === undefined ? -1 : (k.p / ftp) * 100;
  const z = pct < 0 ? -1 : [55, 75, 90, 105, 120].findIndex((v) => pct < v);
  const zi = pct >= 120 ? 5 : z;
  el('zones').childNodes.forEach((n, i) => ((n as HTMLElement).className = i === zi ? 'on' : ''));
  el('p').textContent = k.p === undefined ? '--' : String(k.p);
  el('wkg').textContent = k.wkg === undefined ? '' : `${num(k.wkg)} W/kg`;
  el('hr').textContent = String(k.hr ?? '--'); el('c').textContent = String(k.c ?? '--');
  el('v').textContent = num(k.v); el('dist').textContent = num(k.dist / 1000, k.dist < 10000 ? 2 : 1); el('t').textContent = clock(k.t);
  el('g').textContent = `${num(k.g)} %`; el('climb').textContent = String(k.climb);
  el('air').textContent = k.air ?? ''; el('air').hidden = !k.air;
  el('line').textContent = k.line ?? ''; el('big').textContent = k.big ?? '';
  const all = [...k.others.map((o) => ({ n: o.name, d: o.d, c: o.kit?.base ?? '#7cc4ff', me: false })), { n: setup?.name || 'Toi', d: k.d, c: setup?.kit.base ?? '#ffc914', me: true }].sort((a, b) => b.d - a.d);
  el('race').hidden = all.length < 2;
  if (all.length > 1) {
    const i = all.findIndex((r) => r.me);
    el('pos').innerHTML = k.pos ? `<b>${esc(k.pos)}</b>` : '';
    el('list').innerHTML = all.slice(Math.max(0, Math.min(i - 3, all.length - 7)), Math.max(7, i + 4)).map((r) => {
      const gap = Math.round(r.d - k.d);
      return `<li class="${r.me ? 'me' : ''}"><i style="background:${esc(r.c)}"></i><span>${esc(r.n.split(' · ')[0])}</span><b>${r.me ? '' : Math.abs(gap) < 3 ? 'roue' : `${gap > 0 ? '+' : '−'}${Math.abs(gap)} m`}</b></li>`;
    }).join('');
  }
  drawProfile(k.d, k.others);
  el('cd').hidden = !k.cd; if (k.cd) el('cd').textContent = String(k.cd);
  el('note').innerHTML = !k.run && k.t > 0 ? '<span>En pause</span>' : '';
}

// ---- Appel du groupe : images des autres, relayées par le téléphone (la voix reste sur le téléphone) ----
const faces = new Map<string, { box: HTMLElement; link?: Link; at: number }>();
function face(id: string) {
  let f = faces.get(id);
  if (!f) {
    const box = document.createElement('div');
    box.innerHTML = '<video muted playsinline autoplay></video><b></b><span></span>';
    box.querySelector('video')!.muted = true;
    f = { box, at: Date.now() };
    faces.set(id, f);
  }
  return f;
}
function dropFace(id: string) { const f = faces.get(id); f?.link?.close(); f?.box.remove(); faces.delete(id); }
let callAt = 0;
function applyCall(list: TvCall['list']) {
  callAt = Date.now();
  // une image peut arriver juste avant la liste : on ne retire que ce qui a été affiché ou a plus de 5 s
  for (const [id, f] of [...faces]) if (!list.some((p) => p.id === id) && (f.box.parentNode || Date.now() - f.at > 5000)) dropFace(id);
  for (const p of list.slice(0, 6)) {
    const { box } = face(p.id);
    if (!box.parentNode) el('call').appendChild(box);
    box.className = `${p.talk ? 'talk ' : ''}${p.cam ? 'cam' : ''}`;
    box.querySelector('b')!.textContent = p.name.trim().slice(0, 1).toUpperCase();
    box.querySelector('span')!.textContent = p.name + (!p.on ? ' · connexion…' : p.mic ? '' : ' · micro coupé');
  }
}
function callSignal(m: { id: string } & Signal) {
  if (!callSupported()) return;
  callAt = Date.now();
  const f = face(m.id);
  f.link ??= new Link({ caller: false, kinds: ['video'], send: (s) => net.send('call', { id: m.id, ...s }), onState: () => {},
    onTrack: (t) => { const v = f.box.querySelector('video')!; v.srcObject = new MediaStream([t]); void v.play().catch(() => {}); } });
  f.link.signal(m);
}

const net: SteadyChannel = new SteadyChannel(`velo-tv:${code}`, 'tv', (ch) => {
  ch.on('broadcast', { event: 'setup' }, ({ payload }) => { void applySetup(payload as TvSetup); net.send('tv', {}); });
  ch.on('broadcast', { event: 'ping' }, () => net.send('tv', { hello: true }));
  ch.on('broadcast', { event: 'tick' }, ({ payload }) => { if (setup) applyTick(payload as TvTick); else net.send('tv', { hello: true }); });
  ch.on('broadcast', { event: 'call' }, ({ payload }) => { const m = payload as TvCallMsg; if ('list' in m) applyCall(m.list); else callSignal(m); });
}, () => net.send('tv', { hello: true }), (s) => { el('w-net').textContent = s === 'on' ? 'Prêt, en attente du téléphone' : s === 'lost' ? 'Pas de réseau, je réessaie…' : 'Connexion…'; });

setInterval(() => { if (net.status === 'on') net.send('tv', {}); }, 8000);
setInterval(() => {
  if (faces.size && Date.now() - callAt > 15000) for (const id of [...faces.keys()]) dropFace(id);
  if (!lastTick) return;
  const age = Date.now() - lastTick;
  if (age > 4000 && world) world.speedMs = 0;
  if (age > 6000) el('note').innerHTML = '<span>Téléphone injoignable. La séance reprend dès que tu rouvres Vélo Maison.</span>';
  if (age > 20 * 60000) { // bien plus long qu'un tour dans une autre appli
    lastTick = 0; setup = undefined; world?.stop(); el('hud').hidden = true; el('wait').hidden = false; }
}, 1000);

// la télé reste souvent ouverte des jours : elle prend la nouvelle version toute seule, jamais pendant qu'on roule
// (elle garde son code, le téléphone la retrouve sans rien refaire)
setInterval(() => {
  if (riding && Date.now() - lastTick < 20 * 60000) return;
  void newVersion().then((n) => { if (n && !riding) location.reload(); });
}, 3 * 60000);

// écran allumé et plein écran dès qu'on touche une touche de la télécommande
const awake = () => { void navigator.wakeLock?.request('screen').catch(() => {}); };
awake();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') awake(); });
for (const t of ['click', 'keydown']) addEventListener(t, () => { if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {}); });

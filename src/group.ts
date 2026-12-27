// « Rouler ensemble » : créer ou rejoindre un groupe, salon d'attente, départ commun, arrivée.
import qrcode from 'qrcode-generator';
import { Multiplayer, GroupMsg } from './multiplayer';
import { VeloEvent, createEvent, upcomingEvents, eventByCode, routeFromEvent, submitResult, eventResults, isOpenGroup, workoutOf, ownCodes, deleteEvent, circleKey, rememberCircle, rememberEvent, adoptCodes, HIDE_M } from './events';
import { roadFor, stretchRoute } from './groupwk';
import { Workout, totalDuration, stepAt } from './workout';
import { LIBRARY, approxKm, knownKm } from './library';
import { myRoutes, routeId, type MyRoute } from './myroutes';
import { trimEnds, type Route } from './route';
import type { Kit } from './avatar';
import { now, syncClock, clockSkew } from './clock';
import { diag } from './devices';
import { Pal, LIMITS, loadPals, savePal, dropPal, palHash, palFromHash } from './pals';
import { faces, myFace, ownFace, setMyFace, validFace } from './faces';
import { faceRow, lookCards } from './character';
import { LOOKS, lookOf } from './progress';
import { $, esc, ico, show, toast, drawElevation } from './ui';

/** Ce que le reste de l'appli prête au groupe. */
export interface GroupHost {
  mp: Multiplayer;
  route(): Route | undefined;
  /** trace à moi, ou qui part de chez moi : on en cache les bouts avant de l'envoyer */
  personal(r: Route): boolean;
  useRoute(r: Route): Promise<void>;
  loadLibrary(id: string): Promise<void>;
  loadMine(m: MyRoute): Promise<void>;
  openRide(): void;
  page(): string;
  showPage(p: 'home' | 'group' | 'ride'): void;
  /** lance la sortie sur le parcours du groupe, depuis la distance donnée, avec la séance commune s'il y en a une */
  launch(fromM: number, wk?: { w: Workout; startAt: number }): void;
  workouts(): Workout[];
  /** séance choisie dans l'onglet Séances */
  workout(): string;
  drawWorkout(c: HTMLCanvasElement, w: Workout): void;
  ftp(): number;
  jumpTo(d: number): void;
  running(): boolean;
  riding(): boolean;
  distance(): number;
  power(): number;
  trainer(): 'on' | 'sim' | 'run' | '';
  openDevices(): void;
  simulate(): Promise<void>;
  /** enregistre et termine la sortie en cours, sans bilan */
  finishRide(): Promise<void>;
  /** quitter pendant la sortie : la terminer, ou `solo` pour continuer sans le groupe */
  askLeave(solo: () => void): void;
  /** l'appli est ouverte dans un autre onglet, qui prend la suite */
  standDown(): void;
  kit(): Kit;
  setBody(kg: number, cm: number, age: number): void;
  /** enfile une tenue complète */
  wear(look: string): void;
  fmtTime(s: number): string;
}

const NICK = 'mpNick', NAME = 'mpName', CUR = 'mpGroup', MINE = 'mpMine', PAL = 'mpPal', PAL_LOOK = 'mpPalLook';
const SAYS = ['Allez !', 'On accélère ?', 'Doucement…', 'Attendez-moi', 'Beau relais !', 'Sprint !', 'Je bois un coup', 'Bravo !'];
const inputOf = (id: string) => $<HTMLInputElement>(id);

export function setupGroup(h: GroupHost) {
  const { mp } = h;
  let ev: VeloEvent | null = null;
  let evRoute: Route | null = null;
  let evWk: Workout | null = null;
  let startAt: number | null = null;
  let host = false, ready = false, started = false, finished = false;
  let catchUp = 0; // instant où j'ai rejoint une sortie déjà partie (0 : rien à rattraper)
  let power = { sum: 0, n: 0 };
  let prevDt = Infinity;
  let wkDone = false;
  let enteredAt = 0, starting = false;
  let armed = false; // le départ a été donné pendant que j'étais dans le salon : je pars avec les autres, quelle que soit l'heure

  const name = () => localStorage.getItem(NAME)?.trim() || 'Cycliste';
  const listOf = (key: string): string[] => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } };
  const mine = () => listOf(MINE);
  const url = (e: VeloEvent) => `${location.origin}${location.pathname}?event=${e.code}`;
  const when = (ms: number) => new Date(ms).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const rel = (ms: number) => {
    const m = Math.round((ms - now()) / 60000);
    return m < 60 ? `dans ${Math.max(1, m)} min` : m < 1440 ? `dans ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `dans ${Math.round(m / 1440)} j`;
  };
  const remember = () => { if (ev) localStorage.setItem(CUR, JSON.stringify({ code: ev.code, host, startAt, t: Date.now() })); else localStorage.removeItem(CUR); };
  const saved = () => { try { return JSON.parse(localStorage.getItem(CUR) ?? 'null') as { code: string; host: boolean; startAt: number | null; t: number } | null; } catch { return null; } };
  const nick = () => localStorage.getItem(NICK) || undefined;
  const who = () => ({ name: name(), nick: nick(), kit: h.kit(), pic: ownFace() || undefined, pal: localStorage.getItem(PAL) ?? undefined, circle: circleKey() });
  const announce = () => mp.update({ ...who(), ready, trainer: h.trainer(), host, startAt: startAt ?? undefined });

  // ---- Nom : pas de compte, il suffit ----
  function ensureName(force = false): Promise<string> {
    if (!force && localStorage.getItem(NAME)?.trim()) return Promise.resolve(name());
    show('name-sheet', true);
    inputOf('mp-name').value = localStorage.getItem(NAME) ?? '';
    setTimeout(() => inputOf('mp-name').focus(), 50);
    return new Promise((res) => {
      $('name-form').onsubmit = (e) => {
        e.preventDefault();
        const v = inputOf('mp-name').value.trim();
        if (!v) return;
        if (v !== localStorage.getItem(NAME)) localStorage.removeItem(NICK);
        localStorage.setItem(NAME, v);
        show('name-sheet', false);
        renderMe(); announce();
        res(v);
      };
    });
  }
  const renderMe = () => { $('mp-me-name').textContent = localStorage.getItem(NAME) || 'pas encore choisi'; };
  $('mp-rename').onclick = () => void ensureName(true);
  $('name-sheet').onclick = (e) => { if (e.target === $('name-sheet')) show('name-sheet', false); };

  /** groupes quittés ou refusés : on ne les repropose pas */
  const later = new Set<string>();
  // ---- Entrer dans un groupe ----
  async function enter(e: VeloEvent, opt: { host?: boolean; startAt?: number | null } = {}) {
    propose(null);
    const full = e.route_points ? e : await eventByCode(e.code);
    if (!full) throw new Error('il n’existe plus');
    rememberEvent(full);
    if (ev && ev.code !== full.code) leave(false);
    tabs?.postMessage(full.code);
    await Promise.race([syncClock(), new Promise((r) => setTimeout(r, 2500))]);
    if (Math.abs(clockSkew()) > 5000) diag(`Horloge de l’appareil décalée de ${Math.round(clockSkew() / 1000)} s : corrigée pour le groupe`);
    // déjà membre dans un autre onglet, ou avant un rechargement : je garde mon rôle et l'heure de départ
    const was = saved();
    if (was?.code === full.code && Date.now() - was.t < 3 * 3600e3) { opt = { host: opt.host ?? was.host, startAt: opt.startAt ?? was.startAt }; }
    ev = full;
    evRoute = routeFromEvent(full);
    evWk = workoutOf(full);
    host = !!opt.host; ready = false; started = false; finished = false; catchUp = 0; prevDt = Infinity; armed = false; enteredAt = Date.now();
    startAt = isOpenGroup(full) ? opt.startAt ?? null : Date.parse(full.start_at);
    localStorage.setItem(MINE, JSON.stringify([full.code, ...mine().filter((c) => c !== full.code)].slice(0, 20)));
    remember();
    mp.me = { ...mp.me, ...who(), trainer: h.trainer(), host, ready, startAt: startAt ?? undefined };
    mp.join(`evt-${full.code.toLowerCase()}`);
    if (!h.trainer() && sessionStorage.getItem('sim') === '1') void h.simulate().then(render);
    render();
  }
  function leave(refresh = true, keep = false) {
    if (ev) later.add(ev.code); // parti exprès : ne pas le reproposer aussitôt
    mp.leave();
    mp.onGroup?.();
    ev = null; evRoute = null; evWk = null; startAt = null; started = false; finished = false; armed = false;
    if (!keep) remember(); // sinon l'autre onglet en a encore besoin
    show('ev-banner', false); show('countdown', false);
    if (refresh) { render(); void renderList(); }
  }
  $('lob-leave').onclick = () => { if (started && h.riding()) h.askLeave(leave); else leave(); };

  mp.onMsg = (m: GroupMsg) => {
    if (m.type === 'start' && ev && !started) { const at = now() + m.in; setStart(Math.abs(m.at - at) > 1500 ? at : m.at); } // l'heure n'a pas pu être vérifiée : on se fie au délai
    if (m.type === 'say') toast(`<b>${esc(m.name)}</b> : ${esc(m.text)}`);
  };
  // Un seul onglet à la fois : le lien d'invitation ouvre souvent l'appli une deuxième fois, et l'ancienne page
  // continuait à rouler toute seule en arrière-plan, comme un cycliste de plus.
  const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('velo-groupe') : undefined;
  if (tabs) tabs.onmessage = () => {
    if (ev) leave(true, true);
    h.standDown();
  };
  let soon = 0, nudged = false;
  mp.onGroup = () => { clearTimeout(soon); soon = window.setTimeout(() => { greet(); nudge(); shareFaces(); render(); }, 60); };
  // ---- Portraits : chacun donne le sien aux arrivants, et celui qu'il a préparé pour un proche ----
  let served = new Set<string>();
  function shareFaces(again = false) {
    if (!mp.joined) { served = new Set(); faces.clear(); return; }
    if (mp.status !== 'on') return;
    const others = mp.members.filter((m) => m.id !== mp.id), fresh = again || others.some((m) => !served.has(m.id));
    served = new Set(others.map((m) => m.id));
    for (const id of faces.keys()) if (!served.has(id)) faces.delete(id);
    if (!fresh) return;
    if (myFace()) mp.sendFace({ id: mp.id, img: myFace() });
    for (const m of others) {
      const img = m.pal && !m.pic && loadPals().find((p) => p.id === m.pal)?.img;
      if (img) { faces.set(m.id, img); mp.sendFace({ id: m.id, pal: m.pal, img }); }
    }
  }
  mp.onFace = (m) => {
    if (m.id === mp.id) { // un proche a préparé mon portrait : je le garde, pour les groupes où il n'est pas
      if (!validFace(m.img) || !m.pal || m.pal !== localStorage.getItem(PAL) || ownFace() || m.img === myFace()) return;
      const had = !!myFace();
      setMyFace(m.img, m.pal);
      if (had) mp.sendFace({ id: mp.id, img: m.img }); // les autres ont pu recevoir l'ancien juste après
    } else if (validFace(m.img)) faces.set(m.id, m.img);
    else faces.delete(m.id); // portrait enlevé
    mp.onGroup?.();
  };
  /** prénoms déjà vus dans ce groupe */
  let met = new Set<string>(), metIn = '';
  /** Quelqu'un arrive : on le dit pendant la sortie, et on retient son prénom pour lui proposer nos prochains groupes. */
  function greet() {
    if (!ev) return;
    for (const m of mp.members) if (m.id !== mp.id && m.circle) rememberCircle(m.circle);
    if (metIn !== ev.code) { metIn = ev.code; met = new Set(); }
    const fresh = [...new Set(mp.members.filter((m) => m.id !== mp.id && !met.has(m.name)).map((m) => m.name))];
    if (!fresh.length) return;
    fresh.forEach((n) => met.add(n));
    if (started) toast(`${esc(names(fresh))} ${fresh.length > 1 ? 'arrivent' : 'arrive'} sur la route.`, true);
  }
  /** Tous les autres sont prêts et on n'attend que moi : le dire, où que je sois dans l'appli. */
  function nudge() {
    const others = mp.members.filter((m) => m.id !== mp.id);
    const onlyMe = !!ev && startAt === null && !ready && others.length > 0 && !missing().length;
    if (onlyMe && !nudged) { toast(`${esc(names(others.map((m) => m.name)))} ${others.length > 1 ? 'n’attendent' : 'n’attend'} plus que toi : touche « Je suis prêt ».`, true); navigator.vibrate?.(200); }
    nudged = onlyMe;
  }
  function setStart(at: number, live = true) { startAt = at; armed = live; remember(); announce(); render(); }

  // ---- Salon ----
  function render() {
    document.body.classList.toggle('with-group', !!ev && started);
    show('grp-none', !ev); show('grp-lobby', !!ev);
    const hg = $('h-group');
    show('h-group', !!ev && !started);
    show('ride-msg', !!ev && started && mp.members.length > 1);
    if (!ev || !evRoute) return;
    const others = mp.members.filter((m) => m.id !== mp.id);
    const t = now();
    hg.innerHTML = `<span><b>${esc(ev.title)}</b>${startAt === null ? 'Groupe ouvert' : startAt > t ? `Départ ${rel(startAt)}` : 'Le groupe roule'} · ${others.length + 1} dans le groupe</span>`;
    $('lob-title').textContent = ev.title;
    $('lob-route').textContent = `${ev.route_name} · ${(evRoute.lengthM / 1000).toFixed(1).replace('.', ',')} km · ${evRoute.climbM} m de montée${ev.kind === 'course' ? ' · course' : ''}`;
    if (evWk) $('lob-route').textContent = `${evWk.name} · ${h.fmtTime(totalDuration(evWk))} · sur ${ev.route_name}`;
    show('lob-wk-txt', !!evWk);
    if (evWk) $('lob-wk-txt').textContent = `Mêmes blocs au même moment pour tout le monde, à tes watts : ta FTP est réglée sur ${h.ftp()} W.`;
    $('lob-code').textContent = ev.code;
    show('lob-cal', !isOpenGroup(ev));
    const net = $('lob-net');
    net.className = `lob-net${mp.status === 'on' ? ' ok' : ''}`;
    net.textContent = mp.status === 'on' ? 'En ligne' : mp.status === 'lost' ? 'Réseau perdu, je réessaie…' : 'Connexion…';
    // participants : moi d'abord, puis l'organisateur
    const list = [{ ...mp.me, id: mp.id }, ...others.sort((a, b) => Number(!!b.host) - Number(!!a.host) || a.name.localeCompare(b.name))];
    $('lob-n').textContent = `(${list.length})`;
    $('lob-riders').innerHTML = list.map((m) => {
      const k = m.kit ?? { base: '#8a9299' };
      const state = m.trainer === 'on' ? 'Home trainer connecté' : m.trainer === 'sim' ? 'En simulation' : m.trainer === 'run' ? 'Sur un tapis de course' : 'Home trainer pas encore connecté';
      const face = m.id === mp.id ? myFace() : faces.get(m.id);
      return `<li>${face ? `<img class="face" src="${face}" alt="" style="border-color:${esc(k.base)}" />` : `<i class="jersey" style="background:linear-gradient(${esc(k.base)} 60%, ${esc(k.stripe ?? '#fff')} 60%)"></i>`}
        <div><b>${esc(m.name)}${m.id === mp.id ? ' (toi)' : ''}</b><small>${m.nick ? `${esc(m.nick)} · ` : ''}${m.host ? 'Organise · ' : ''}${state}</small></div><em class="${m.ready ? 'rdy' : ''}">${m.ready ? 'Prêt' : 'Se prépare'}</em></li>`;
    }).join('');
    show('lob-together-row', ev.kind === 'sortie');
    // un seul gros bouton : « Je suis prêt ». Le départ suit tout seul ; partir sans attendre reste possible une fois prêt.
    const late = startAt !== null && startAt < t - 3000 && !started && !armed;
    const soonGo = startAt !== null && !late && startAt - t < 15_000; // compte à rebours lancé
    const boss = host || !others.some((m) => m.host); // l'organisateur, ou n'importe qui s'il est parti
    const waitFor = missing();
    const go = $('lob-go');
    const early = ready && boss && !started && !late && !soonGo && mp.status === 'on';
    show('lob-go', started || late || early);
    go.textContent = started ? 'Revenir sur la route' : late ? 'Rejoindre la route' : !others.length ? 'Partir seul' : startAt === null ? 'Partir sans attendre' : 'Partir maintenant';
    go.classList.toggle('ghost', early);
    // seul dans le groupe : la première chose à faire est d'inviter
    const alone = !others.length && !started && !late && !soonGo;
    show('lob-send', alone);
    show('lob-ready', !started && !late && !soonGo && !(alone && early));
    $('lob-ready').classList.toggle('ghost', alone);
    $('lob-ready').innerHTML = ready ? `${ico('check')} Tu es prêt` : 'Je suis prêt';
    $('lob-ready').classList.toggle('on', ready);
    $('lob-wait').textContent = started ? '' : late ? (evWk ? 'Tu prendras la séance là où en est le groupe.' : ev.kind === 'sortie' ? 'Le groupe est déjà parti. Tu arriveras juste à côté.' : 'La course est partie : ton chrono tourne depuis le départ.')
      : soonGo ? 'C’est parti !'
      : mp.status !== 'on' ? 'Connexion au groupe…'
      : startAt !== null ? `Départ automatique ${when(startAt)}.${boss && !ready ? ' Pour partir avant, touche « Je suis prêt ».' : ''}`
      : !others.length ? (ready ? 'Tu es prêt. Envoie le lien : ça partira dès que les autres le seront aussi.' : 'Envoie le lien. Dès que vous êtes tous prêts, ça part tout seul.')
      : ready ? (waitFor.length ? `On attend ${names(waitFor)}. Ça partira tout seul.` : 'Tout le monde est prêt, c’est parti !')
      : waitFor.length ? 'Quand tout le monde a touché « Je suis prêt », ça part tout seul.' : `${names(others.map((m) => m.name))} ${others.length > 1 ? 'n’attendent' : 'n’attend'} plus que toi.`;
    renderCount();
  }
  function renderCount() {
    if (!ev) return;
    const dt = startAt === null ? null : Math.ceil((startAt - now()) / 1000);
    $('lob-when-l').textContent = dt === null ? 'Départ' : dt > 0 ? (dt > 3600 ? 'Départ' : 'Départ dans') : 'Parti depuis';
    $('lob-when').textContent = dt === null ? 'Quand vous serez prêts' : dt > 3600 ? when(startAt!) : h.fmtTime(Math.abs(dt));
    $('lob-when').style.fontSize = dt === null || dt > 3600 ? '1.35rem' : '';
  }
  function drawLobby() {
    if (!ev || !evRoute || h.page() !== 'group') return;
    if (evWk) h.drawWorkout($<HTMLCanvasElement>('lob-prof'), evWk); else drawElevation($<HTMLCanvasElement>('lob-prof'), evRoute);
    drawQr($<HTMLCanvasElement>('lob-qr'), url(ev));
  }
  const names = (l: string[]) => (l.length < 2 ? l[0] ?? 'les autres' : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);
  /** Les autres qui n'ont pas encore dit « prêt ». */
  const missing = () => mp.members.filter((m) => m.id !== mp.id && !m.ready).map((m) => m.name);
  /** Je suis prêt : si je n'ai pas encore dit avec quoi je roule, on le demande d'abord, et la fin de ce panneau me met prêt. */
  function getReady() {
    if (!ev || started) return;
    if (!h.trainer()) { h.openDevices(); return; }
    if (startAt !== null && startAt < now()) { if (!armed) void begin(true); return; } // le groupe est déjà parti : je le rejoins
    ready = true;
    announce(); render();
  }
  $('lob-ready').onclick = () => { if (!ready) { getReady(); return; } ready = false; announce(); render(); };
  let allAt = 0;
  /** Tout le monde est prêt : ça part. Un seul appareil donne le départ (le premier par identifiant), les autres prennent le relais s'il se tait. */
  function autoGo() {
    const all = !!ev && startAt === null && !started && ready && mp.status === 'on' && mp.members.some((m) => m.id !== mp.id) && !missing().length;
    if (!all) { allAt = 0; return; }
    allAt ||= Date.now();
    const first = mp.members.every((m) => m.id >= mp.id);
    if (Date.now() - allAt > (first ? 700 : 3500)) giveStart();
  }
  function giveStart() {
    const at = now() + 10_000;
    mp.tell({ type: 'start', at, in: 10_000 });
    setStart(at);
  }
  $('ev-banner').onclick = () => { if (!h.trainer()) h.openDevices(); else if (ev && mp.members.length < 2) void share(ev); };
  $('lob-go').onclick = () => {
    if (!ev) return;
    if (started) { h.showPage('ride'); return; }
    if (startAt !== null && startAt < now()) { getReady(); return; }
    giveStart();
  };
  const share = async (e: VeloEvent, pal?: Pal) => {
    const link = url(e) + (pal ? palHash(pal) : '');
    const text = isOpenGroup(e) ? `${name()} t’attend pour rouler sur Vélo Maison (${e.route_name}).` : `${e.title} sur Vélo Maison, ${when(Date.parse(e.start_at))} (${e.route_name}).`;
    if (navigator.share) { try { await navigator.share({ title: e.title, text, url: link }); } catch { /* annulé */ } return; }
    await copy(e, link);
  };
  const copy = async (e: VeloEvent, link = url(e)) => {
    try { await navigator.clipboard.writeText(link); toast('Lien copié : colle-le dans un message.'); } catch { toast(`Copie impossible. Donne le code ${e.code}.`); }
  };
  $('lob-share').onclick = $('lob-send').onclick = () => { if (ev) void share(ev); };
  $('lob-copy').onclick = () => { if (ev) void copy(ev); };
  // ---- Inviter un proche : sa fiche est remplie d'avance, il n'a plus qu'à dire « C'est moi » ----
  let palLook = LOOKS[0].id, palImg = '';
  const drawPal = () => {
    lookCards($('pal-looks'), palLook, (id) => { palLook = id; drawPal(); });
    faceRow('pal-face', palImg, (img) => { palImg = img; drawPal(); });
  };
  function fillPal(p?: Pal) {
    palLook = p?.look ?? LOOKS[0].id; palImg = p?.img ?? '';
    drawPal();
    inputOf('pal-name').value = p?.name ?? ''; inputOf('pal-nick').value = p?.nick ?? '';
    inputOf('pal-kg').value = String(p?.kg ?? ''); inputOf('pal-cm').value = String(p?.cm ?? ''); inputOf('pal-age').value = String(p?.age ?? '');
    $('pal-list').innerHTML = loadPals().map((x) => `<button type="button" class="${x.name === p?.name ? 'on' : ''}" data-n="${esc(x.name)}">${esc(x.name)}</button>`).join('');
    show('pal-list', loadPals().length > 0);
    show('pal-drop', !!p);
    palLabel();
  }
  const palLabel = () => { const n = inputOf('pal-name').value.trim(); $('pal-send').querySelector('span')!.textContent = n ? `Envoyer le lien à ${n}` : 'Envoyer son lien'; };
  $('lob-pal').onclick = () => { fillPal(loadPals()[0]); show('pal-sheet', true); };
  $('pal-list').onclick = (e) => { const n = (e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n; if (n) fillPal(loadPals().find((x) => x.name === n)); };
  inputOf('pal-name').oninput = palLabel;
  $('pal-form').onsubmit = (e) => {
    e.preventDefault();
    const n = inputOf('pal-name').value.trim();
    if (!n || !ev) return;
    const p = savePal({ name: n, nick: inputOf('pal-nick').value.trim(), kg: Number(inputOf('pal-kg').value), cm: Number(inputOf('pal-cm').value), age: Number(inputOf('pal-age').value), look: palLook, ...(palImg && { img: palImg }) });
    shareFaces(true);
    show('pal-sheet', false);
    void share(ev, p);
  };
  $('pal-drop').onclick = () => { dropPal(inputOf('pal-name').value.trim()); fillPal(); };
  $('pal-close').onclick = () => show('pal-sheet', false);
  $('pal-sheet').onclick = (e) => { if (e.target === $('pal-sheet')) show('pal-sheet', false); };
  $('lob-cal').onclick = () => {
    if (!ev) return;
    const f = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
    const s = Date.parse(ev.start_at);
    open(`https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: ev.title, dates: `${f(s)}/${f(s + 5400_000)}`, details: `Vélo Maison : ${url(ev)}` })}`, '_blank', 'noopener');
  };
  const tog = inputOf('lob-together');
  tog.checked = localStorage.getItem('together') !== '0';
  tog.onchange = () => localStorage.setItem('together', tog.checked ? '1' : '0');

  // ---- Départ, route, arrivée ----
  async function begin(late: boolean) {
    if (!ev || !evRoute || started || starting) return;
    if (h.riding()) { // avant « started » : terminer une sortie de groupe fait quitter le groupe
      starting = true;
      await h.finishRide().catch(() => {});
      starting = false;
      toast('Ta sortie précédente est enregistrée. En route avec le groupe !');
      if (!ev || !evRoute || started) return;
    }
    started = ready = true;
    armed = false;
    power = { sum: 0, n: 0 };
    wkDone = !!evWk && startAt !== null && !stepAt(evWk, (now() - startAt) / 1000);
    mp.racing = true;
    if (h.route() !== evRoute) await h.useRoute(evRoute);
    catchUp = late && ev.kind === 'sortie' ? Date.now() : 0;
    h.launch(0, evWk && startAt !== null ? { w: evWk, startAt } : undefined);
    if (!h.trainer()) h.openDevices(); // parti avec les autres sans avoir dit avec quoi je roule
    else if (h.trainer() === 'sim') toast('Simulation : ton cycliste pédale tout seul.');
    render();
  }
  /** Avec qui je roule, et où : l'autre peut être hors de l'image. */
  function company(who: string[]) {
    if (who.length > 1) return `Avec ${who.length > 3 ? `${who.length} cyclistes` : names(who)}`;
    const o = mp.active()[0];
    if (!o) return `${who[0]} n’est pas encore sur la route`;
    const gap = Math.round(o.d - h.distance()), m = Math.abs(gap);
    return m < 12 ? `Avec ${who[0]}` : `${who[0]} est ${m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`} ${gap > 0 ? 'devant' : 'derrière'}`;
  }
  /** Rattrapage : à l'arrivée d'une première position, je me place à hauteur du groupe. */
  function joinPack() {
    if (!catchUp) return;
    const ds = mp.active().map((r) => r.d);
    if (ds.length) { h.jumpTo(ds.reduce((a, b) => a + b, 0) / ds.length); toast('Tu as rejoint le groupe.'); catchUp = 0; }
    else if (Date.now() - catchUp > 8000) catchUp = 0;
  }
  function tick() {
    if (!ev || !evRoute) return;
    // un retardataire apprend l'heure de départ par la fiche des autres
    if (startAt === null) {
      const s = mp.members.find((m) => m.startAt)?.startAt;
      if (s) setStart(s, Date.now() - enteredAt > 8000);
      if (s && s < now() && ready && h.trainer()) void begin(true); // déjà prêt en arrivant : je file rejoindre les autres
    }
    // sortie prévue, mais les autres sont partis plus tôt : je pars avec eux
    else if (!started && !armed && startAt > now() + 15_000) { const s = mp.members.find((m) => m.id !== mp.id && m.startAt && m.startAt < startAt! - 15_000)?.startAt; if (s) setStart(s, Date.now() - enteredAt > 8000); }
    autoGo();
    const onRoute = h.riding() && h.route() === evRoute;
    const cd = $('countdown'), banner = $('ev-banner');
    if (startAt === null) { show('ev-banner', false); return; }
    const dt = (startAt - now()) / 1000;
    if (!started) {
      const free = !h.riding();
      if (dt > 0) {
        if (dt <= 12 && free && h.page() !== 'ride') {
          mp.racing = true;
          if (h.route() !== evRoute) void h.useRoute(evRoute);
          h.openRide();
        }
        const big = dt <= 10 && free && h.page() === 'ride';
        show('countdown', big);
        cd.classList.remove('word');
        if (big) cd.textContent = String(Math.ceil(dt));
      } else if (armed || (prevDt > 0 && prevDt !== Infinity)) {
        if (!starting) {
          cd.textContent = 'Partez !'; cd.classList.add('word'); show('countdown', true);
          setTimeout(() => show('countdown', false), 1500);
          void begin(dt < -4).then(render);
        }
      }
      if (h.page() === 'group') renderCount();
      prevDt = dt;
      return;
    }
    joinPack();
    const with_ = mp.members.filter((m) => m.id !== mp.id).map((m) => m.name);
    show('ev-banner', onRoute && !finished);
    if (onRoute && !finished) {
      if (h.running()) { power.sum += h.power() / 4; power.n += 0.25; }
      const t = Math.max(0, Math.round(-dt));
      const alone = !with_.length && mp.status === 'on' && ev.kind === 'sortie';
      banner.classList.toggle('warn', !h.trainer() || alone);
      banner.textContent = !h.trainer() ? 'Touche ici : home trainer ou simulation' : ev.kind === 'course' ? `Course · ${h.fmtTime(t)}` : mp.status !== 'on' ? 'Réseau perdu, je réessaie…' : alone ? 'Tu es seul ici. Touche pour inviter' : company(with_);
      if (evWk && !wkDone && t >= totalDuration(evWk)) { wkDone = true; toast('Séance terminée, bravo ! Tu peux continuer à rouler avec le groupe.', true); }
      if (h.distance() >= evRoute.lengthM - 1) {
        finished = true;
        const e = ev;
        if (e.kind === 'course') submitResult(e.id, name(), t, power.n ? power.sum / power.n : 0).catch(() => {}).finally(() => results(e));
        else toast('Arrivée ! Belle sortie.', true);
      }
    }
  }
  setInterval(tick, 250);
  setInterval(() => {
    if (!ev) return;
    remember();
    announce();
    // en pause, je reste visible à l'arrêt
    if (started && mp.racing && !h.running()) mp.send(h.distance(), 0, 0);
    if (h.page() === 'group' || h.page() === 'home') render();
  }, 3000);

  async function results(e: VeloEvent) {
    $('board-title').textContent = `Résultats · ${e.title}`;
    const ol = $('board');
    ol.innerHTML = '<li><span>Chargement…</span></li>';
    show('board-sheet', true);
    try {
      ol.innerHTML = (await eventResults(e.id)).map((r) => `<li class="${r.me ? 'me' : ''}"><span>${esc(r.name)}</span><b>${h.fmtTime(r.time)}${r.watts ? ` · ${r.watts} W` : ''}</b></li>`).join('');
    } catch (err) { ol.innerHTML = `<li><span>${esc((err as Error).message)}</span></li>`; }
  }

  // ---- Messages rapides ----
  $('msg-list').innerHTML = SAYS.map((s) => `<button>${s}</button>`).join('');
  $('msg-list').onclick = (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    mp.tell({ type: 'say', name: name(), text: b.textContent! });
    show('msg-sheet', false);
    toast('Message envoyé');
  };
  $('ride-msg').onclick = () => show('msg-sheet', true);
  $('msg-close').onclick = () => show('msg-sheet', false);
  $('msg-sheet').addEventListener('click', (e) => { if (e.target === $('msg-sheet')) show('msg-sheet', false); });

  // ---- Sorties prévues et code ----
  async function renderList() {
    const ul = $('ev-list');
    try {
      const codes = mine(), own = ownCodes();
      await adoptCodes(codes);
      const evs = (await upcomingEvents()).filter((e) => !isOpenGroup(e) || codes.includes(e.code));
      ul.innerHTML = evs.length ? '' : '<li class="hint">Rien de prévu. Lance un groupe, ou choisis un jour et envoie le lien.</li>';
      for (const e of evs) {
        const s = Date.parse(e.start_at), open_ = isOpenGroup(e);
        const li = document.createElement('li');
        li.className = 'ev-card';
        li.innerHTML = `<div class="ev-when">${open_ ? '<b>Ouvert</b>' : `<b>${new Date(s).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</b><i>${new Date(s).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', ...(s - Date.now() > 6 * 864e5 && { month: 'short' }) })}</i>`}</div>
          <div class="ev-main"><b>${esc(e.title)}</b><span class="hint">${esc(e.route_name)} · par ${esc(e.created_by)}</span><em>${e.kind === 'course' ? 'Course' : 'Sortie'}${open_ ? '' : s > Date.now() ? ` · ${rel(s)}` : ' · en cours'}</em></div>`;
        const b = document.createElement('button');
        b.textContent = codes.includes(e.code) ? 'Ouvrir' : 'Rejoindre';
        b.onclick = async () => { await ensureName(); await tryEnter(e); };
        li.append(b);
        if (own.includes(e.code)) li.append(dropButton(e));
        ul.append(li);
      }
    } catch { ul.innerHTML = '<li class="hint">La liste ne répond pas. Vérifie ta connexion internet.</li>'; }
  }
  /** Seulement sur les sorties créées ici : l'invité, lui, ne supprime rien. */
  function dropButton(e: VeloEvent) {
    const x = document.createElement('button');
    x.className = 'ev-del';
    x.textContent = 'Supprimer';
    x.onclick = async () => {
      if (!confirm(`Supprimer « ${e.title} » pour tout le monde ?${e.kind === 'course' ? ' Ses résultats seront effacés aussi.' : ''}`)) return;
      x.disabled = true;
      try {
        toast(await deleteEvent(e.code) ? 'Sortie supprimée.' : 'Cette sortie n’a pas pu être supprimée.');
      } catch { toast('Sortie non supprimée : pas de réponse du serveur, vérifie ta connexion.'); }
      void renderList();
    };
    return x;
  }
  // ---- Quelqu'un avec qui j'ai déjà roulé ouvre un groupe : le proposer, sans lien ni code ----
  let offer: VeloEvent | null = null, looking = false;
  async function lookForMates() {
    if (ev || looking || document.visibilityState !== 'visible' || !mp.available) return;
    const codes = mine(), own = ownCodes();
    looking = true;
    try {
      const open_ = (await upcomingEvents()).filter((e) => isOpenGroup(e) && now() - Date.parse(e.created_at) < 45 * 60e3 && !own.includes(e.code)
        && !(codes.includes(e.code) && e.created_by === name()) // créée ici avant que l'appareil ne retienne ses sorties
        && !later.has(e.code));
      propose(ev ? null : open_[open_.length - 1] ?? null);
    } catch { /* hors ligne : au prochain passage */ } finally { looking = false; }
  }
  function propose(e: VeloEvent | null) {
    if (e && offer?.code !== e.code) navigator.vibrate?.(200);
    offer = e;
    show('mate', !!e);
    if (!e) return;
    $('mate-who').textContent = `${e.created_by} t’attend pour rouler`;
    $('mate-what').textContent = e.route_name;
  }
  $('mate-no').onclick = () => { if (offer) later.add(offer.code); propose(null); };
  $('mate-go').onclick = async () => {
    const e = offer;
    if (!e) return;
    propose(null);
    await ensureName();
    await tryEnter(e);
    if (ev?.code === e.code) getReady();
  };
  setInterval(() => void lookForMates(), 15_000);
  document.addEventListener('visibilitychange', () => void lookForMates());

  async function tryEnter(e: VeloEvent) {
    try { await enter(e); h.showPage('group'); } catch (err) { toast(`Impossible d’ouvrir ce groupe : ${esc((err as Error).message)}`); }
  }
  const code = inputOf('ev-code');
  code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); $('ev-code-msg').textContent = ''; };
  $('grp-join').onsubmit = async (e) => {
    e.preventDefault();
    const msg = $('ev-code-msg');
    if (code.value.length !== 6) { msg.textContent = 'Le code fait 6 caractères.'; return; }
    try {
      const found = await eventByCode(code.value);
      if (!found) { msg.textContent = 'Aucun groupe avec ce code. Vérifie les caractères.'; return; }
      await ensureName();
      code.value = '';
      await tryEnter(found);
    } catch { msg.textContent = 'Le serveur ne répond pas. Vérifie ta connexion internet.'; }
  };

  // ---- Créer : maintenant ou plus tard ----
  let nowMode = true, kind: 'sortie' | 'course' | 'seance' = 'sortie';
  const date = inputOf('inv-date'), time = inputOf('inv-time');
  const MAX_DAYS = 59;
  const at = (days: number, hh: number, mm: number) => { const x = new Date(); x.setDate(x.getDate() + days); x.setHours(hh, mm, 0, 0); return x; };
  const evening = () => (new Date().getHours() >= 18 ? 1 : 0);
  const two = (n: number) => String(n).padStart(2, '0');
  const dayOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const hourOf = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
  /** à la minute supérieure, puisque l'heure se saisit sans les secondes */
  const inMin = (m: number) => new Date(Math.ceil(now() / 60_000 + m) * 60_000);
  /** Les raccourcis ne font que remplir la date et l'heure : ce qui est affiché est ce qui sera créé. */
  const shortcuts = (): [string, Date][] => [
    ['Dans 30 min', inMin(30)], ['Dans 1 h', inMin(60)],
    [evening() ? 'Demain 18 h 30' : 'Ce soir 18 h 30', at(evening(), 18, 30)],
    ['Samedi 10 h', at(((6 - new Date().getDay() + 7) % 7) || 7, 10, 0)],
  ];
  const plannedStart = () => new Date(`${date.value}T${time.value}`);
  function startError(): string {
    const t = plannedStart().getTime();
    if (Number.isNaN(t)) return 'Choisis la date et l’heure du départ.';
    if (t <= now()) return 'Cette heure est déjà passée : choisis une heure à venir.';
    if (t > Date.now() + MAX_DAYS * 864e5) return 'Choisis une date dans les deux mois.';
    return '';
  }
  function setPlanned(d: Date) { date.value = dayOf(d); time.value = hourOf(d); renderWhen(); }
  function renderWhen() {
    $('inv-when').innerHTML = shortcuts().map(([l, d], i) => `<button class="chip-f${dayOf(d) === date.value && hourOf(d) === time.value ? ' on' : ''}" data-w="${i}">${l}</button>`).join('');
    const err = startError(), txt = $('inv-when-txt');
    txt.classList.toggle('err', !!err);
    txt.textContent = err || `Départ ${when(plannedStart().getTime())}, ${rel(plannedStart().getTime())}`;
  }
  $('inv-when').onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-w]'); if (b) setPlanned(shortcuts()[Number(b.dataset.w)][1]); };
  date.oninput = time.oninput = renderWhen;
  function setMode(now: boolean) {
    nowMode = now;
    document.querySelectorAll<HTMLElement>('#inv-mode button').forEach((b) => b.classList.toggle('on', (b.dataset.m === 'now') === now));
    show('inv-when-box', !now);
    if (!now) renderWhen();
  }
  document.querySelectorAll<HTMLElement>('#inv-mode button').forEach((b) => (b.onclick = () => setMode(b.dataset.m === 'now')));
  document.querySelectorAll<HTMLButtonElement>('#inv-kind button').forEach((b) => (b.onclick = () => {
    kind = b.dataset.k as typeof kind;
    document.querySelectorAll('#inv-kind button').forEach((x) => x.classList.toggle('on', x === b));
    show('inv-wk-box', kind === 'seance');
    renderWk();
  }));
  const wkSel = $<HTMLSelectElement>('inv-wk');
  const chosenWk = () => h.workouts().find((w) => w.id === wkSel.value);
  function renderWk() {
    const w = chosenWk();
    if (kind !== 'seance' || !w) return;
    requestAnimationFrame(() => h.drawWorkout($<HTMLCanvasElement>('inv-wk-c'), w));
    $('inv-wk-txt').textContent = `${h.fmtTime(totalDuration(w))}. Le parcours est répété s’il est plus court que la séance.`;
  }
  wkSel.onchange = renderWk;
  let traces: MyRoute[] = []; // « Mes parcours » proposés dans la liste, valeur « mine:rang »
  const chosenTrace = () => { const v = $<HTMLSelectElement>('inv-route').value; return v.startsWith('mine:') ? traces[Number(v.slice(5))] : undefined; };
  async function openCreate(now: boolean) {
    if (!mp.available) { toast('Le serveur multijoueur n’est pas configuré.'); return; }
    const all = await myRoutes().catch(() => []), r = h.route();
    traces = all.filter((m) => !(r?.mine && m.id === routeId(r))); // celle déjà ouverte est en tête de liste
    $('inv-route').innerHTML = (r ? `<option value="__current">${esc(r.name)} (${(r.lengthM / 1000).toFixed(1).replace(".", ",")} km), déjà choisi</option>` : '')
      + (traces.length ? `<optgroup label="Mes parcours">${traces.map((m, i) => `<option value="mine:${i}">${esc(m.name)} · ${m.km.toFixed(1).replace('.', ',')} km</option>`).join('')}</optgroup>` : '')
      + `<optgroup label="Parcours de l’appli">${LIBRARY.map((x) => `<option value="${x.id}">${esc(x.name)}${x.virtual ? ' (imaginaire)' : ''} · ${knownKm(x) ?? approxKm(x)} km</option>`).join('')}</optgroup>`;
    wkSel.innerHTML = h.workouts().map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('');
    wkSel.value = h.workout();
    if (!wkSel.value) wkSel.selectedIndex = 0;
    date.min = dayOf(new Date());
    date.max = dayOf(at(MAX_DAYS, 0, 0));
    setPlanned(at(evening(), 18, 30));
    setMode(now);
    show('inv-sheet', true);
    renderWk();
  }
  $('grp-now').onclick = $('rt-group').onclick = () => void openCreate(true);
  $('grp-plan').onclick = () => void openCreate(false);
  $('inv-cancel').onclick = () => show('inv-sheet', false);
  $('inv-sheet').addEventListener('click', (e) => { if (e.target === $('inv-sheet')) show('inv-sheet', false); });
  $('inv-go').onclick = async () => {
    const start = nowMode ? null : plannedStart();
    if (start && startError()) { renderWhen(); toast(startError()); return; }
    const trace = chosenTrace();
    const cur = h.route(), own = !!trace || (inputOf('inv-route').value === '__current' && !!cur && h.personal(cur));
    if (own && !confirm(`Cette trace est à toi seul. Créer le groupe l’envoie en ligne sans ses ${HIDE_M} premiers et derniers mètres, pour ne pas montrer d’où tu pars. Seules les personnes qui ont le lien la verront. Continuer ?`)) return;
    await ensureName();
    const btn = $<HTMLButtonElement>('inv-go');
    btn.disabled = true; btn.textContent = 'Préparation du parcours…';
    try {
      const v = $<HTMLSelectElement>('inv-route').value;
      if (trace) await h.loadMine(trace);
      else if (v !== '__current') await h.loadLibrary(v);
      const wk = kind === 'seance' ? chosenWk() : undefined;
      const whole = h.route(), base = whole && own ? trimEnds(whole, HIDE_M) : whole;
      const r = base && wk ? stretchRoute(base, roadFor(wk)) : base;
      if (!r) throw new Error('parcours introuvable');
      btn.textContent = 'Création du groupe…';
      const title = inputOf('inv-title').value.trim() || (wk ? `${wk.name} avec ${name()}` : `${kind === 'course' ? 'Course' : 'Sortie'} de ${name()}`);
      const e = await createEvent(title, kind === 'course' ? 'course' : 'sortie', start, r, name(), wk);
      inputOf('inv-title').value = '';
      await enter(e, { host: true });
      show('inv-sheet', false);
      h.showPage('group');
    } catch (err) {
      const m = (err as Error).message;
      toast(`Groupe non créé : ${/fetch|network/i.test(m) ? 'pas de réponse du serveur, vérifie ta connexion' : esc(m)}.`);
    } finally { btn.disabled = false; btn.textContent = 'Créer le groupe'; }
  };

  /**
   * Le lien reçu s'ouvre dans le navigateur du téléphone, pas toujours Chrome : sur Android, un toucher y emmène
   * (le Bluetooth et l'appel n'ont été essayés que là). Ailleurs, on dit quoi faire si le Bluetooth manque.
   */
  function rightBrowser(code: string, stay: boolean, pal: Pal | null) {
    const ua = navigator.userAgent, android = /Android/.test(ua), ios = /iPhone|iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const other = android && !stay && (!/Chrome\//.test(ua) || /SamsungBrowser|EdgA|OPR|; wv\)/.test(ua));
    const none = !('bluetooth' in navigator);
    show('gst-bt', other || none);
    $('gst-bt').classList.toggle('warnbox', !other);
    show('gst-chrome', other); show('gst-here', other); show('gst-pal', !other && !!pal); show('gst-form', !other && !pal);
    $('gst-here').onclick = () => rightBrowser(code, true, pal);
    $('gst-bt-txt').textContent = other ? 'Pour que ton home trainer et l’appel marchent bien, on continue dans Chrome.'
      : ios ? 'Sur iPhone et iPad, Safari et Chrome ne savent pas se connecter à un home trainer. Il faut l’appli gratuite Bluefy : installe-la, puis ouvre ce lien dedans. Sinon, continue ici sans home trainer.'
      : 'Ce navigateur ne sait pas se connecter à un home trainer : ouvre ce lien dans Chrome. Ici, tu peux rejoindre le groupe sans home trainer.';
    // sans Chrome sur le téléphone, on revient ici, et la question n'est plus posée
    const here = `${location.host}${location.pathname}?event=${code}`, back = encodeURIComponent(`${location.protocol}//${here}&ici=1${pal ? palHash(pal) : ''}`);
    $<HTMLAnchorElement>('gst-chrome').href = `intent://${here}${pal ? palHash(pal) : ''}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;S.browser_fallback_url=${back};end`;
  }

  /** La tenue préparée par un proche : une fois par choix de sa part, pour ne pas défaire les miens. */
  function dress(p: Pal) {
    localStorage.setItem(PAL, p.id);
    if (localStorage.getItem(PAL_LOOK) === p.look) return;
    localStorage.setItem(PAL_LOOK, p.look);
    h.wear(p.look);
  }

  // ---- Invité : le lien ouvre une seule page (nom, poids, rejoindre) ----
  async function guest(c: string) {
    let e: VeloEvent | null = null;
    try { e = await eventByCode(c); } catch { toast('Le serveur ne répond pas. Recharge la page dans un instant.'); return; }
    if (!e) { toast('Cette invitation n’existe plus.'); return; }
    const stay = new URLSearchParams(location.search).has('ici'), pal = palFromHash(location.hash);
    history.replaceState(null, '', location.pathname);
    const known = !!localStorage.getItem('onboarded') && !!localStorage.getItem(NAME);
    if (known && (!pal || pal.name === name())) { if (pal) dress(pal); await tryEnter(e); return; }
    const r = routeFromEvent(e);
    $('gst-kind').textContent = `${e.created_by} t’invite`;
    $('gst-title').textContent = e.title;
    const gw = workoutOf(e);
    $('gst-info').textContent = `${gw ? `${gw.name}, ${h.fmtTime(totalDuration(gw))}` : `${e.route_name} · ${(r.lengthM / 1000).toFixed(1).replace('.', ',')} km`} · ${isOpenGroup(e) ? 'départ dès que vous êtes prêts' : when(Date.parse(e.start_at))}`;
    inputOf('gst-name').value = localStorage.getItem(NAME) ?? '';
    show('gst-body', !known); show('gst-body-why', !known);
    if (pal) {
      $<HTMLImageElement>('gst-pal-img').src = lookOf(pal.look).img;
      $('gst-pal-name').textContent = pal.name;
      $('gst-pal-nick').textContent = pal.nick;
      $('gst-pal-size').textContent = `${Math.floor(pal.cm / 100)} m ${String(Math.round(pal.cm % 100)).padStart(2, '0')} · ${String(pal.kg).replace('.', ',')} kg · ${pal.age} ans`;
    }
    rightBrowser(e.code, stay, pal);
    show('guest-sheet', true);
    requestAnimationFrame(() => (gw ? h.drawWorkout($<HTMLCanvasElement>('gst-prof'), gw) : drawElevation($<HTMLCanvasElement>('gst-prof'), r)));
    $('gst-no').onclick = () => show('guest-sheet', false);
    const join = async (n: string, surname: string, body?: { kg: number; cm: number; age: number }, mine?: Pal) => {
      localStorage.setItem(NAME, n);
      if (surname) localStorage.setItem(NICK, surname); else localStorage.removeItem(NICK);
      if (body) { h.setBody(body.kg, body.cm, body.age); localStorage.setItem('ftpTodo', '1'); }
      if (mine) dress(mine);
      localStorage.setItem('onboarded', '1');
      renderMe();
      show('guest-sheet', false);
      await tryEnter(e!);
      if (ev && !h.trainer()) h.openDevices(); // la suite : choisir son home trainer
    };
    $('gst-me').onclick = () => { if (pal) void join(pal.name, pal.nick, pal, pal); };
    $('gst-notme').onclick = () => rightBrowser(e!.code, true, null);
    $('gst-go').onclick = () => {
      const n = inputOf('gst-name').value.trim();
      if (!n) { inputOf('gst-name').focus(); return; }
      if (known) { void join(n, ''); return; }
      // chaque mesure compte : on montre celle qui manque plutôt que d'en inventer une
      const read = (id: string, [min, max]: readonly [number, number]) => { const v = Number(inputOf(id).value); if (v >= min && v <= max) return v; inputOf(id).focus(); toast('Il manque ton poids, ta taille ou ton âge.'); return 0; };
      const kg = read('gst-weight', LIMITS.kg), cm = kg && read('gst-height', LIMITS.cm), age = cm && read('gst-age', LIMITS.age);
      if (age) void join(n, '', { kg, cm, age });
    };
  }

  void syncClock();
  document.addEventListener('visibilitychange', () => { if (ev && document.visibilityState === 'visible') void syncClock(); });
  renderMe();
  render();
  void renderList();
  void lookForMates();
  const c = new URLSearchParams(location.search).get('event');
  if (c) void guest(c);
  else {
    // appli fermée ou rechargée : on retrouve son groupe s'il est encore d'actualité
    try {
      const s = saved();
      if (s && (s.startAt === null ? Date.now() - s.t < 3 * 3600e3 : s.startAt > now() - 3 * 3600e3)) {
        const fresh = Date.now() - s.t < 90_000; // simple rechargement : on revient dans le salon
        void eventByCode(s.code).then(async (e) => { if (!e) return; await enter(e, { host: s.host, startAt: s.startAt }); if (fresh && h.page() === 'home') h.showPage('group'); }).catch(() => {});
      }
    } catch { /* rien à reprendre */ }
  }

  return {
    render, name, ensureName,
    /** ma tenue ou mon portrait a changé */
    refresh() { if (!ev) return; announce(); mp.sendFace({ id: mp.id, img: myFace() }); render(); },
    /** le départ du groupe est proche, ou n'attend que nous : le bouton de l'accueil mène au salon */
    get waiting() { return !!ev && !started && (startAt === null || startAt - now() < 30 * 60e3); },
    /** « Prêt » dit depuis l'accueil ou le panneau « Prêt à rouler » */
    ready() { if (!ev) return; if (started) { h.showPage('ride'); return; } h.showPage('group'); getReady(); },
    /** la page Ensemble devient visible */
    onShow() { render(); requestAnimationFrame(drawLobby); if (!ev) void renderList(); },
    redraw: drawLobby,
    /** je roule avec un groupe qui ne fait pas la course */
    get friendly() { return started && ev?.kind === 'sortie'; },
    get live() { return started && !!ev; },
    /** « rester groupés » actif pour cette sortie ? */
    get together() { return started && !finished && ev?.kind === 'sortie' && tog.checked; },
    /** la sortie est terminée ou remise à zéro : je quitte la route, pas le salon */
    endRide() { if (started) leave(); },
    countdown: () => (startAt !== null && !started && startAt > now() && startAt - now() <= 10_000 ? Math.ceil((startAt - now()) / 1000) : undefined),
  };
}

export function drawQr(c: HTMLCanvasElement, text: string) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), m = 2, s = Math.max(3, Math.floor(420 / (n + 2 * m)));
  c.width = c.height = (n + 2 * m) * s;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#000';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + m) * s, (i + m) * s, s, s);
}

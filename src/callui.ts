// L'appel à l'écran : vignettes et boutons sur l'appareil, copie des images vers l'écran télé.
import { Call, Link, callSupported } from './call';
import type { Multiplayer } from './multiplayer';
import type { TvLink, TvCall } from './tvlink';
import { every, onWake } from './background';
import { $, esc, ico, show, toast } from './ui';
import type { CallRoute } from './callroute';
import { diag } from './devices';
import { faces } from './faces';

const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

export function setupCall(o: { mp: Multiplayer; tv: TvLink; name(): Promise<string>; onEnd(): void }) {
  const { mp, tv } = o;
  const call = new Call({
    id: mp.id,
    members: () => mp.members,
    announce: (c) => mp.update({ call: c }),
    send: (m) => mp.sendCall(m),
    sendAv: (b) => mp.sendAv(b),
    log: diag,
    onChange: () => render(),
    onError: (t) => toast(esc(t)),
    onDeaf: (who, muted) => toast(muted ? `${esc(who)} ne t’entend pas : ton micro est coupé. Touche le micro pour le rouvrir.` : `${esc(who)} ne t’entend pas bien : je relance ton micro. Dis quelque chose !`, true),
  });
  mp.onCall = (m) => call.signal(m);
  mp.onAv = (b) => call.av(b);

  // ---- Vignettes ----
  const box = $('call-tiles');
  const tiles = new Map<string, HTMLElement>();
  function tile(id: string, name: string, track: MediaStreamTrack | undefined, cls: string, note: string, face = '') {
    let t = tiles.get(id);
    if (!t) {
      t = document.createElement('div');
      t.innerHTML = '<video muted playsinline autoplay></video><b></b><img alt="" hidden><span></span>';
      t.onclick = () => { if (aside.parentElement === onRoad) bar(!aside.classList.contains('bar')); else aside.classList.toggle('large'); };
      tiles.set(id, t);
      box.append(t);
    }
    t.className = `call-tile ${cls}${track ? ' cam' : ''}`;
    const v = t.querySelector('video')!;
    v.muted = true; // le son passe par une balise audio à part
    if ((v.srcObject as MediaStream | null)?.getVideoTracks()[0] !== track) {
      v.srcObject = track ? new MediaStream([track]) : null;
      if (track) void v.play().catch(() => {});
    }
    const pic = t.querySelector('img')!;
    pic.hidden = !face;
    if (face && pic.src !== face) pic.src = face;
    t.querySelector('b')!.textContent = face ? '' : initials(name);
    t.querySelector('span')!.innerHTML = esc(name) + note;
  }
  // ---- Sortie du son : haut-parleur, téléphone à l'oreille ou écouteurs ----
  const OUT: Record<CallRoute, [icon: string, name: string]> = { speaker: ['volume', 'Haut-parleur'], phone: ['phone', 'Téléphone à l’oreille'], headset: ['headset', 'Écouteurs'] };
  let picking = false;
  function renderRoutes() {
    const can = !!call.me;
    if (!can) picking = false;
    show('call-out', can);
    show('call-routes', picking);
    if (!can) return;
    $('call-out').innerHTML = ico(OUT[call.route][0]);
    $('call-out').setAttribute('aria-label', `Son : ${OUT[call.route][1]}. Changer`);
    $('call-out').setAttribute('aria-expanded', String(picking));
    if (!picking) return;
    $('call-routes').innerHTML = (call.routes.speaker ? Object.keys(OUT) as CallRoute[] : []).map((r) => {
      const on = call.route === r, ok = !!call.routes[r];
      return ok || r === 'headset' ? `<button data-r="${r}" class="${on ? 'on' : ''}" aria-pressed="${on}"${ok ? '' : ' disabled'}>${ico(OUT[r][0])}<span>${OUT[r][1]}${ok ? '' : '<small>Branche-les ou connecte-les</small>'}</span></button>` : '';
    }).join('') + `<button data-deaf>${ico('mute')}<span>Je n’entends pas<small>Relance le son des deux côtés</small></span></button>`;
  }
  $('call-out').onclick = () => { picking = !picking; renderRoutes(); if (aside.parentElement === onRoad) bar(true); };
  /** « Je n'entends pas » : on relance tout, et on dit où ça coince d'après ce qui est vraiment arrivé. */
  function deaf() {
    picking = false;
    const dead = call.dead, { names, heard } = call.fixSound(), who = esc(names.join(', '));
    toast(dead ? 'Je relance ton micro. Si rien ne change, ferme les autres applis qui l’utilisent, puis raccroche et rappelle.'
      : !who ? 'Tu es seul dans l’appel pour l’instant.'
      : heard ? `La voix de ${who} arrive bien sur ton téléphone. Monte le son maintenant, avec les boutons sur le côté : pendant un appel, le volume est à part.`
      : `Aucune voix n’arrive de ${who}. Je relance le son des deux côtés : attends 5 secondes, puis dites quelque chose.`, true);
    renderRoutes();
  }
  $('lob-deaf').onclick = $('call-warn').onclick = deaf;
  $('call-routes').onclick = (e) => {
    if ((e.target as HTMLElement).closest('[data-deaf]')) { deaf(); return; }
    const r = (e.target as HTMLElement).closest<HTMLElement>('[data-r]')?.dataset.r as CallRoute | undefined;
    if (!r) return;
    picking = false;
    renderRoutes();
    void call.setRoute(r);
  };
  /** Dans le salon, l'appel fait partie de la page ; sur la route, les visages sont sous les compteurs (téléphone debout) ; ailleurs, il flotte. */
  const aside = $('call'), ask_ = $('ask'), floating = aside.parentElement!, page = $('page-group'), road = $('page-ride'), onRoad = $('ride-incall');
  const upright = matchMedia('(orientation: portrait)');
  function place() {
    const riding = !road.classList.contains('hidden') && upright.matches;
    const to = riding ? onRoad : page.classList.contains('hidden') || !mp.joined ? floating : $('lob-incall');
    const askTo = riding ? onRoad : floating;
    if (ask_.parentElement !== askTo) askTo.prepend(ask_);
    if (aside.parentElement === to) return;
    if (riding) to.append(aside); else to.prepend(aside);
    aside.classList.remove('large');
    if (riding && call.me) bar(true);
    for (const v of aside.querySelectorAll('video')) void v.play().catch(() => {}); // déplacée, une vidéo se met en pause
  }
  for (const p of [page, road]) new MutationObserver(place).observe(p, { attributeFilter: ['class'] });
  upright.addEventListener('change', place);
  /** Sur la route, les boutons de l'appel s'effacent : on touche un visage pour les revoir. */
  let barOff = 0;
  function bar(on: boolean) {
    clearTimeout(barOff);
    aside.classList.toggle('bar', on);
    if (on) barOff = window.setTimeout(() => { if (picking) bar(true); else aside.classList.remove('bar'); }, 6000);
  }
  let askedAt = 0;
  /** appels déjà proposés : une coupure de réseau ne repose pas la question */
  const seen = new Set<string>();
  // ---- « Veux-tu appeler ? » : une question, puis « avec la caméra ? ». Rien ne sonne. ----
  const ASK_MS = 45_000;
  let step: '' | 'call' | 'cam' = '', askedIn = '', roadS = 0, held = false;
  /** une chose à la fois : la question attend que le prénom et le home trainer soient réglés */
  const busy = () => ['guest-sheet', 'name-sheet', 'ready-sheet', 'devices', 'belt-sheet'].some((i) => document.getElementById(i)?.classList.contains('hidden') === false);
  function ask(s: typeof step, who = '', live = false) {
    if (s !== step) roadS = 0;
    step = s;
    show('ask', !!s);
    if (!s) return;
    $('ask-txt').textContent = s === 'cam' ? 'Avec la caméra ?' : live ? `${who} : appel en cours. Rejoindre ?` : `Veux-tu appeler ${who} ?`;
    $('ask-no').textContent = s === 'cam' ? 'Sans visio' : 'Non';
    $('ask-yes').textContent = s === 'cam' ? 'Avec visio' : 'Oui';
  }
  $('ask-yes').onclick = () => { if (step === 'cam') { ask(''); void enter(true); } else ask('cam'); };
  $('ask-no').onclick = () => { const cam = step === 'cam'; ask(''); if (cam) void enter(false); };
  // sans réponse sur la route, la question s'efface ; le bouton d'appel reste en haut
  every(1000, () => { if (held && !busy()) render(); if (step && !road.classList.contains('hidden') && ++roadS * 1000 > ASK_MS) ask(''); });
  function render() {
    const inCall = !!call.me, view = call.view();
    const others = mp.members.filter((m) => m.id !== mp.id && m.call);
    show('call', inCall);
    if (!inCall) askedAt = 0; else askedAt ||= Date.now();
    document.body.classList.toggle('in-call', inCall);
    if (inCall) {
      const keep = new Set(view.map((p) => p.sid));
      for (const p of view) tile(p.sid, p.name, p.cam ? p.video : undefined, `${p.talking ? 'talk' : ''}${p.connected ? '' : ' off'}`, p.connected ? (p.mic ? '' : ico('micoff')) + (p.dead ? ' · micro muet' : '') : p.blocked ? ' · liaison bloquée' : ' · connexion…', faces.get(mp.members.find((m) => m.call?.sid === p.sid)?.id ?? ''));
      if (call.cam) { keep.add('me'); tile('me', 'Toi', call.cam, 'self', ''); }
      for (const [id, t] of tiles) if (!keep.has(id)) { t.remove(); tiles.delete(id); }
      show('call-alone', !view.length);
      const rest = mp.members.filter((m) => m.id !== mp.id).map((m) => m.name);
      $('call-alone').textContent = rest.length ? (Date.now() - askedAt < 60_000 ? `J’ai proposé l’appel à ${rest.join(', ')}…` : 'Pas de réponse pour l’instant. Reste en ligne ou raccroche.') : 'Tu es seul dans le groupe : envoie le lien.';
      const mute = view.find((p) => p.dead);
      $('call-warn').textContent = call.silenced ? 'Touche ici pour entendre les autres' : call.dead ? 'Ton micro ne capte rien : les autres ne t’entendent pas. Touche ici pour le relancer.'
        : mute ? `Le micro de ${mute.name} ne capte rien. Touche ici pour le relancer.` : '';
      show('call-warn', !!$('call-warn').textContent);
      $('call-mic').innerHTML = ico(call.me!.mic ? 'mic' : 'micoff');
      $('call-mic').classList.toggle('hear', call.loud);
      $('call-mic').classList.toggle('cut', !call.me!.mic);
      $('call-mic').setAttribute('aria-label', call.me!.mic ? 'Couper mon micro' : 'Rouvrir mon micro');
      $('call-cam').innerHTML = ico(call.cam ? 'camera' : 'camoff');
      $('call-cam').setAttribute('aria-label', call.cam ? 'Couper ma caméra' : 'Allumer ma caméra');
    } else { for (const t of tiles.values()) t.remove(); tiles.clear(); }
    renderRoutes();
    // entrer dans l'appel : depuis le salon ou la route
    const can = mp.joined && callSupported();
    show('ride-call', can && !inCall);
    $('ride-call').classList.toggle('ring', others.length > 0);
    show('lob-call', can && !inCall);
    show('lob-incall', can && inCall);
    show('lob-deaf', view.length > 0);
    place();
    const who = others.map((m) => m.name).join(', ');
    $('lob-call-go').innerHTML = `${ico('call')} ${call.joining ? 'Réponds « Autoriser » à la fenêtre du navigateur…' : others.length ? 'Rejoindre l’appel' : 'Appeler'}`;
    $('lob-call-txt').textContent = others.length ? `${who} ${others.length > 1 ? 'sont' : 'est'} en appel.` : 'Vous vous parlez et vous vous voyez en roulant. Le son sort sur le haut-parleur ; pendant l’appel, tu peux passer au téléphone ou aux écouteurs.';
    const fresh = others.find((m) => !seen.has(m.call!.sid));
    const rest = mp.members.filter((m) => m.id !== mp.id).map((m) => m.name).join(', ');
    held = can && !inCall && !step && busy();
    if (!can || inCall || call.joining || !rest) ask('');
    else if (held) { /* plus tard */ }
    else if (step === 'cam') { /* la réponse est en cours */ }
    else if (fresh) { ask('call', who, true); navigator.vibrate?.(200); }
    else if (step === 'call' || (mp.me.ready && askedIn !== mp.room)) ask('call', others.length ? who : rest, others.length > 0); // une fois prêt, une seule fois par groupe
    if (step) askedIn = mp.room;
    if (!held) for (const m of others) seen.add(m.call!.sid);
    toTv();
  }
  async function enter(video: boolean) {
    await o.name();
    if (!mp.joined) return;
    await call.join(video);
    if (!call.me || aside.parentElement !== onRoad) return;
    bar(true);
    if (!localStorage.getItem('callTip')) { localStorage.setItem('callTip', '1'); toast('Touche un visage pour retrouver les boutons de l’appel.'); }
  }
  $('ride-call').onclick = $('lob-call-go').onclick = () => ask('cam');
  $('call-mic').onclick = () => void call.toggleMic();
  $('call-cam').onclick = () => void call.toggleCam();
  const end = () => { if (!call.me && !call.joining) return; call.hangup(); o.onEnd(); };
  $('call-end').onclick = end;

  // ---- Écran télé : il reçoit les images par le téléphone, sans son (la voix reste dans les écouteurs) ----
  const relays = new Map<string, { id: string; link: Link; track?: MediaStreamTrack }>();
  let sent = '';
  function toTv(force = false) {
    if (!tv.live) { for (const r of relays.values()) r.link.close(); relays.clear(); sent = ''; return; }
    const view = call.view();
    for (const [sid, r] of relays) if (!view.some((p) => p.sid === sid && p.cam)) { r.link.close(); relays.delete(sid); }
    for (const p of view) {
      if (!p.cam) continue;
      const had = relays.get(p.sid);
      if (had) { if (had.track !== p.video) { had.track = p.video; had.link.refresh(); } continue; }
      const id = crypto.randomUUID();
      const r = { id, track: p.video, link: undefined as unknown as Link };
      relays.set(p.sid, r);
      r.link = new Link({ caller: true, kinds: ['video'], tracks: () => [r.track ?? null], send: (s) => tv.sendCall({ id, ...s }), onState: () => {}, maxBitrate: () => 700_000 });
    }
    const list: TvCall['list'] = view.map((p) => ({ id: relays.get(p.sid)?.id ?? p.sid, name: p.name, cam: p.cam, mic: p.mic, talk: p.talking, on: p.connected }));
    const key = JSON.stringify(list);
    if (key === sent && !(force && list.length)) return;
    sent = key;
    tv.sendCall({ list });
  }
  tv.onCall = (m) => { for (const r of relays.values()) if (r.id === m.id) r.link.signal(m); };

  every(250, () => call.relayTick());
  every(500, () => { call.tick(); for (const r of relays.values()) r.link.check(); });
  every(3000, () => { toTv(true); if (call.me) render(); void call.checkRoutes(); });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => void call.checkRoutes());
  onWake(() => void call.revive());
  document.addEventListener('visibilitychange', () => void call.revive());
  addEventListener('online', () => void call.revive());
  addEventListener('pagehide', (e) => { if (!e.persisted) call.hangup(); });
  render();

  return {
    get on() { return !!call.me; },
    /** la liste du groupe a changé */
    sync() { if (!mp.joined) end(); call.sync(); render(); },
  };
}

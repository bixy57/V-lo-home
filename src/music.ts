// Musique de l'accueil : la musique originale de la vidéo, en boucle de 35 s. Les navigateurs interdisent tout son avant
// un premier toucher : elle part donc à ce moment-là, et se tait dès qu'on quitte l'accueil, qu'on roule ou qu'on est en groupe.
const KEY = 'musique', VOLUME = 0.4;
/** Le fichier a 0,2 s de marge de chaque côté : la boucle tombe juste, même si le décodeur décale un peu le début. */
const MARGIN = 0.2, LOOP = (64 * 60) / 109;
export const musicOn = () => localStorage.getItem(KEY) !== '0';

export function setupMusic(wanted: () => boolean) {
  const b = document.getElementById('h-son') as HTMLButtonElement;
  let ctx: AudioContext | undefined, gain: GainNode | undefined, touched = false, playing = false, pause = 0, retry = 0;

  function draw() {
    const on = touched && musicOn();
    b.querySelector('use')!.setAttribute('href', on ? '#i-volume' : '#i-mute');
    b.setAttribute('aria-pressed', String(on));
  }
  async function load() {
    ctx = new AudioContext(); gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
    const c = ctx, g = gain;
    try {
      const r = await fetch('./son/accueil.mp3');
      if (!r.ok) throw new Error(String(r.status));
      const s = c.createBufferSource();
      s.buffer = await c.decodeAudioData(await r.arrayBuffer());
      s.loop = true; s.loopStart = MARGIN; s.loopEnd = MARGIN + LOOP;
      s.connect(g); s.start(0, MARGIN);
    } catch { void c.close(); ctx = gain = undefined; playing = false; retry = Date.now() + 30_000; } // pas de réseau : silence, nouvel essai plus tard
  }
  function sync() {
    const on = touched && musicOn() && wanted() && !document.hidden;
    if (on && !ctx && Date.now() > retry) void load();
    if (!ctx || !gain || on === playing) return;
    playing = on;
    clearTimeout(pause);
    if (on) void ctx.resume();
    gain.gain.setTargetAtTime(on ? VOLUME : 0, ctx.currentTime, on ? 0.5 : 0.12);
    // une fois le fondu fini, plus rien ne tourne
    if (!on) { const c = ctx; pause = window.setTimeout(() => { if (!playing) void c.suspend(); }, 700); }
  }
  b.onclick = () => {
    localStorage.setItem(KEY, touched && musicOn() ? '0' : '1');
    touched = true;
    draw(); sync();
  };
  const first = (e: Event) => {
    if (b.contains(e.target as Node)) return; // le bouton décide lui-même
    touched = true;
    for (const t of ['click', 'keydown']) removeEventListener(t, first, true);
    draw(); sync();
  };
  for (const t of ['click', 'keydown']) addEventListener(t, first, true);
  document.addEventListener('visibilitychange', sync);
  setInterval(sync, 1000); // un proche rejoint, un appel commence : elle se tait sans qu'on ait changé de page
  draw();
  return { sync, get state() { return { playing, clock: ctx?.state ?? 'absent' }; } };
}

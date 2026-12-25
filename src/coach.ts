// Coach vocal : annonces des blocs de séance, bips de compte à rebours, repères de distance.
// Synthèse vocale du téléphone (fr-FR) et bips Web Audio : rien ne part sur Internet.

let ctx: AudioContext | null = null;
let voice: SpeechSynthesisVoice | null = null;

export const coachOn = () => localStorage.getItem('coachVoice') !== '0';
export const setCoachOn = (on: boolean) => localStorage.setItem('coachVoice', on ? '1' : '0');

function pickVoice() {
  const vs = speechSynthesis?.getVoices?.() ?? [];
  voice = vs.find((v) => v.lang === 'fr-FR' && /google/i.test(v.name)) ?? vs.find((v) => v.lang.startsWith('fr')) ?? null;
}
if (typeof speechSynthesis !== 'undefined') { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

/** À appeler sur un geste de l'utilisateur (bouton Démarrer) : le navigateur n'autorise le son qu'après. */
export function unlockAudio() {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); } catch { /* pas d'audio */ }
}

/** Sonnerie d'un appel : elle sonne même si le coach vocal est coupé. */
export function ringTone() { [0, 180, 360].forEach((t, i) => setTimeout(() => tone([660, 880, 1100][i], 170, 0.3), t)); }

export function beep(freq = 880, ms = 120, vol = 0.25) { if (coachOn()) tone(freq, ms, vol); }

function tone(freq: number, ms: number, vol: number) {
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + ms / 1000 + 0.02);
  } catch { /* pas d'audio */ }
}

export function say(text: string, interrupt = false) {
  if (!coachOn() || typeof speechSynthesis === 'undefined') return;
  if (interrupt) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR'; if (voice) u.voice = voice;
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

/** Durée parlée : « 3 minutes 30 », « 45 secondes ». */
export function spokenDur(s: number) {
  s = Math.round(s);
  if (s < 60) return `${s} secondes`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m >= 60) { const h = Math.floor(m / 60), mm = m % 60; return `${h} heure${h > 1 ? 's' : ''}${mm ? ` ${mm}` : ''}`; }
  return `${m} minute${m > 1 ? 's' : ''}${r ? ` ${r}` : ''}`;
}

import { Trainer, HeartRateStrap, SimulatedTrainer, BikeData } from './ftms';
import { WORKOUTS, Workout, stepAt, totalDuration } from './workout';
import { saveRide, listRides, deleteRide, Sample } from './storage';

type Mode = 'erg' | 'slope' | 'workout';
type AnyTrainer = Trainer | SimulatedTrainer;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---- État ----
const live: BikeData = {};
let trainer: AnyTrainer | undefined;
let hrStrap: HeartRateStrap | undefined;
let mode: Mode = 'erg';
let ergTarget = Number(localStorage.getItem('ergTarget') ?? 150);
let slope = 0;
let ftp = Number(localStorage.getItem('ftp') ?? 200);
let workout: Workout = WORKOUTS[0];
let running = false;
let elapsed = 0;
let distance = 0;
let samples: Sample[] = [];
let startedAt = '';
let wakeLock: WakeLockSentinel | null = null;

// ---- Appareils ----
function setStatus() {
  const parts = [];
  if (trainer?.connected) parts.push(`✓ ${trainer.name}`);
  if (hrStrap?.connected) parts.push(`✓ ${hrStrap.name}`);
  $('status').textContent = parts.length ? parts.join(' · ') : 'Non connecté';
}

function onData(d: BikeData) {
  Object.assign(live, d);
  if (d.heartRate && !hrStrap?.connected) live.heartRate = d.heartRate;
  render();
}

$('btn-trainer').onclick = async () => {
  if (!('bluetooth' in navigator)) {
    alert('Bluetooth web indisponible : ouvre l’appli dans Chrome (Android, Windows, Mac).');
    return;
  }
  try {
    const t = new Trainer(onData, () => { setStatus(); });
    await t.connect();
    trainer = t;
    setStatus();
    applyResistance();
  } catch (e) {
    $('status').textContent = `Échec de connexion : ${(e as Error).message}`;
  }
};

$('btn-hr').onclick = async () => {
  try {
    const h = new HeartRateStrap((bpm) => { live.heartRate = bpm; render(); });
    await h.connect();
    hrStrap = h;
    setStatus();
  } catch (e) {
    $('status').textContent = `Cardio : ${(e as Error).message}`;
  }
};

$('btn-sim').onclick = async () => {
  trainer?.disconnect?.();
  const s = new SimulatedTrainer(onData);
  await s.connect();
  trainer = s;
  setStatus();
  applyResistance();
};

// ---- Résistance ----
function currentErgTarget(): number | undefined {
  if (mode === 'erg') return ergTarget;
  if (mode === 'workout') {
    const at = stepAt(workout, elapsed);
    return at ? Math.round((at.pct / 100) * ftp) : undefined;
  }
  return undefined;
}

let lastSent = '';
function applyResistance() {
  if (!trainer?.connected) return;
  const target = currentErgTarget();
  const key = target !== undefined ? `p${target}` : `g${slope}`;
  if (key === lastSent) return;
  lastSent = key;
  const p = target !== undefined ? trainer.setTargetPower(target) : trainer.setSimulation(slope);
  p?.catch((e: Error) => console.warn('Commande refusée', e));
}

// ---- Onglets et réglages ----
document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => {
  b.onclick = () => {
    mode = b.dataset.mode as Mode;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.mode').forEach((m) => m.classList.toggle('hidden', m.id !== `mode-${mode}`));
    applyResistance();
    render();
  };
});

$('mode-erg').querySelectorAll<HTMLButtonElement>('[data-delta]').forEach((b) => {
  b.onclick = () => {
    ergTarget = Math.max(50, Math.min(1000, ergTarget + Number(b.dataset.delta)));
    localStorage.setItem('ergTarget', String(ergTarget));
    applyResistance();
    render();
  };
});

$('mode-slope').querySelectorAll<HTMLButtonElement>('[data-delta]').forEach((b) => {
  b.onclick = () => {
    slope = Math.max(-10, Math.min(20, slope + Number(b.dataset.delta)));
    applyResistance();
    render();
  };
});

const select = $<HTMLSelectElement>('workout-select');
for (const w of WORKOUTS) {
  const o = document.createElement('option');
  o.value = w.id;
  o.textContent = `${w.name} (${fmtTime(totalDuration(w))})`;
  select.append(o);
}
select.onchange = () => { workout = WORKOUTS.find((w) => w.id === select.value)!; drawWorkout(); render(); };

const ftpInput = $<HTMLInputElement>('ftp');
ftpInput.value = String(ftp);
ftpInput.onchange = () => {
  ftp = Math.max(50, Math.min(600, Number(ftpInput.value) || 200));
  localStorage.setItem('ftp', String(ftp));
  drawWorkout();
  applyResistance();
  render();
};

// ---- Enregistrement ----
$('btn-start').onclick = async () => {
  if (!running && !startedAt) {
    startedAt = new Date().toISOString();
    samples = [];
    elapsed = 0;
    distance = 0;
  }
  running = !running;
  $('btn-start').textContent = running ? 'Pause' : 'Reprendre';
  $<HTMLButtonElement>('btn-stop').disabled = false;
  if (running) wakeLock = await navigator.wakeLock?.request('screen').catch(() => null);
  else wakeLock?.release();
};

$('btn-stop').onclick = async () => {
  running = false;
  wakeLock?.release();
  if (samples.length > 10) {
    const powers = samples.map((s) => s.power ?? 0);
    await saveRide({
      startedAt,
      name: mode === 'workout' ? workout.name : 'Sortie libre',
      durationS: elapsed,
      distanceM: Math.round(distance),
      avgPower: Math.round(powers.reduce((a, b) => a + b, 0) / powers.length),
      samples,
    });
  }
  startedAt = '';
  $('btn-start').textContent = 'Démarrer';
  $<HTMLButtonElement>('btn-stop').disabled = true;
  renderHistory();
};

setInterval(() => {
  if (!running) return;
  elapsed += 1;
  distance += (live.speedKmh ?? 0) / 3.6;
  samples.push({
    t: elapsed,
    power: live.powerW,
    cadence: live.cadenceRpm,
    speed: live.speedKmh,
    hr: live.heartRate,
    distance: Math.round(distance),
  });
  if (mode === 'workout' && !stepAt(workout, elapsed)) {
    $('wk-step').textContent = 'Séance terminée 🎉';
  }
  applyResistance();
  render();
}, 1000);

// ---- Affichage ----
function fmtTime(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

function render() {
  $('m-power').textContent = live.powerW?.toString() ?? '--';
  $('m-cadence').textContent = live.cadenceRpm !== undefined ? Math.round(live.cadenceRpm).toString() : '--';
  $('m-speed').textContent = live.speedKmh !== undefined ? live.speedKmh.toFixed(1) : '--';
  $('m-hr').textContent = live.heartRate?.toString() ?? '--';
  $('m-time').textContent = fmtTime(elapsed);
  $('m-dist').textContent = (distance / 1000).toFixed(2);
  $('erg-target').textContent = String(ergTarget);
  $('slope-target').textContent = slope.toFixed(1);
  if (mode === 'workout') {
    const at = stepAt(workout, elapsed);
    if (at) {
      $('wk-step').textContent = `${at.step.label} (${at.index + 1}/${workout.steps.length})`;
      $('wk-target').textContent = String(Math.round((at.pct / 100) * ftp));
      $('wk-remaining').textContent = fmtTime(at.remainingS);
    }
    drawWorkout();
  }
}

function drawWorkout() {
  const c = $<HTMLCanvasElement>('wk-chart');
  const w = (c.width = c.clientWidth * devicePixelRatio);
  const h = (c.height = 80 * devicePixelRatio);
  const ctx = c.getContext('2d')!;
  const total = totalDuration(workout);
  const max = Math.max(...workout.steps.map((s) => Math.max(s.from, s.to)), 120);
  ctx.clearRect(0, 0, w, h);
  let t = 0;
  for (const st of workout.steps) {
    const x0 = (t / total) * w, x1 = ((t + st.durationS) / total) * w;
    const y0 = h - (st.from / max) * h, y1 = h - (st.to / max) * h;
    const pct = (st.from + st.to) / 2;
    ctx.fillStyle = pct < 60 ? '#3a6ea5' : pct < 76 ? '#3ad07a' : pct < 91 ? '#e6c229' : pct < 106 ? '#ff7a1a' : '#e5484d';
    ctx.beginPath();
    ctx.moveTo(x0, h); ctx.lineTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1, h); ctx.fill();
    t += st.durationS;
  }
  const x = (elapsed / total) * w;
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - devicePixelRatio, 0, 2 * devicePixelRatio, h);
}

async function renderHistory() {
  const ul = $('history');
  const rides = (await listRides()).reverse();
  ul.innerHTML = rides.length ? '' : '<li>Aucune sortie pour l’instant.</li>';
  for (const r of rides) {
    const li = document.createElement('li');
    const d = new Date(r.startedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    li.innerHTML = `<span>${d} · ${r.name}</span><span>${fmtTime(r.durationS)} · ${(r.distanceM / 1000).toFixed(1)} km · ${r.avgPower} W</span>`;
    const del = document.createElement('button');
    del.textContent = '✕';
    del.className = 'ghost';
    del.style.padding = '2px 8px';
    del.onclick = async () => { if (confirm('Supprimer cette sortie ?')) { await deleteRide(r.id!); renderHistory(); } };
    li.append(del);
    ul.append(li);
  }
}

drawWorkout();
render();
renderHistory();

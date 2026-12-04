import { Trainer, HeartRateStrap, SimulatedTrainer, BikeData } from './ftms';
import { WORKOUTS, Workout, stepAt, totalDuration, PLANS, workoutById, loadPlanProgress, savePlanProgress, nextSession } from './workout';
import { saveRide, listRides, deleteRide, Sample } from './storage';
import { Route, parseGpx, positionAt } from './route';
import { stepSpeed } from './physics';
import { Scenery } from './scenery';
import { Multiplayer } from './multiplayer';
import { LIBRARY, fetchLibraryGpx } from './library';
import { FORMATS, GoalInput, assess, generatePlan, loadGoalPlan, saveGoalPlan, VERDICT_LABEL } from './goalplan';

type Mode = 'erg' | 'slope' | 'workout' | 'route' | 'plan';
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
let planSessionKey: string | null = null; // séance du plan en cours
let route: Route | undefined;
let routeD = 0; // distance parcourue sur le parcours (m)
let virtSpeed = 0; // vitesse virtuelle (m/s)
let massKg = Number(localStorage.getItem('massKg') ?? 80);
let difficulty = Number(localStorage.getItem('difficulty') ?? 50);
const scenery = new Scenery($('scene'), $('streetview'), $<HTMLCanvasElement>('overlay'), $('minimap'), $<HTMLCanvasElement>('profile'));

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
  const grade = mode === 'route' ? routeGrade() : slope;
  const key = target !== undefined ? `p${target}` : `g${grade.toFixed(1)}`;
  if (key === lastSent) return;
  lastSent = key;
  const p = target !== undefined ? trainer.setTargetPower(target) : trainer.setSimulation(grade);
  p?.catch((e: Error) => console.warn('Commande refusée', e));
}

/** Pente envoyée au home trainer, atténuée selon la difficulté choisie (descentes écrêtées). */
function routeGrade() {
  if (!route) return 0;
  const g = positionAt(route, routeD).grade * (difficulty / 100);
  return Math.round(Math.max(-5, g) * 10) / 10;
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
select.onchange = () => { workout = WORKOUTS.find((w) => w.id === select.value) ?? findWorkout(select.value)!; drawWorkout(); render(); };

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
    routeD = 0;
    virtSpeed = 0;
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
      name: mode === 'workout' ? workout.name : mode === 'route' && route ? route.name : 'Sortie libre',
      durationS: elapsed,
      distanceM: Math.round(distance),
      avgPower: Math.round(powers.reduce((a, b) => a + b, 0) / powers.length),
      samples,
    });
  }
  if (planSessionKey && mode === 'workout' && elapsed >= totalDuration(workout) * 0.8) {
    const prog = loadPlanProgress();
    if (prog && !prog.done.includes(planSessionKey)) { prog.done.push(planSessionKey); savePlanProgress(prog); }
    planSessionKey = null;
    renderPlan();
  }
  startedAt = '';
  $('btn-start').textContent = 'Démarrer';
  $<HTMLButtonElement>('btn-stop').disabled = true;
  renderHistory();
};

setInterval(() => {
  if (!running) return;
  elapsed += 1;
  let pos: ReturnType<typeof positionAt> | undefined;
  if (mode === 'route' && route) {
    // Vitesse virtuelle calculée à partir de la puissance et de la vraie pente du parcours.
    const realGrade = positionAt(route, routeD).grade;
    for (let i = 0; i < 4; i++) {
      virtSpeed = stepSpeed(virtSpeed, live.powerW ?? 0, realGrade, { massKg, cda: 0.32, crr: 0.004 }, 0.25);
      routeD = Math.min(route.lengthM, routeD + virtSpeed * 0.25);
    }
    distance = routeD;
    pos = positionAt(route, routeD);
    scenery.update(routeD);
    if (mp.joined) mp.send(playerName(), routeD, live.powerW ?? 0, virtSpeed * 3.6);
    if (routeD >= route.lengthM) {
      $('route-info').textContent = `Arrivée ! ${route.name} terminé 🎉`;
      $('btn-start').click();
    }
  } else {
    distance += (live.speedKmh ?? 0) / 3.6;
  }
  samples.push({
    lat: pos?.lat,
    lon: pos?.lon,
    ele: pos?.ele,
    t: elapsed,
    power: live.powerW,
    cadence: live.cadenceRpm,
    speed: mode === 'route' ? virtSpeed * 3.6 : live.speedKmh,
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
  const speed = mode === 'route' ? virtSpeed * 3.6 : live.speedKmh;
  scenery.overlay.cadence = running && (speed ?? 0) > 1 ? live.cadenceRpm ?? 0 : 0;
  scenery.overlay.speedKmh = running ? speed ?? 0 : 0;
  $('m-speed').textContent = speed !== undefined ? speed.toFixed(1) : '--';
  if (mode === 'route' && route) {
    const p = positionAt(route, routeD);
    $('rt-grade').textContent = p.grade.toFixed(1);
    $('rt-left').textContent = ((route.lengthM - routeD) / 1000).toFixed(2);
    $('rt-ele').textContent = Math.round(p.ele).toString();
  }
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
    const fit = document.createElement('button');
    fit.textContent = '⇪ Garmin';
    fit.className = 'secondary';
    fit.style.padding = '2px 8px';
    fit.onclick = () => import('./fit').then((m) => m.shareOrDownloadFit(r)).catch((e) => alert(`Export impossible : ${e.message}`));
    li.append(fit, del);
    ul.append(li);
  }
}

// ---- Parcours ----
const massInput = $<HTMLInputElement>('mass');
massInput.value = String(massKg);
massInput.onchange = () => { massKg = Math.max(40, Math.min(150, Number(massInput.value) || 80)); localStorage.setItem('massKg', String(massKg)); };
const diffInput = $<HTMLInputElement>('difficulty');
diffInput.value = String(difficulty);
diffInput.onchange = () => { difficulty = Math.max(25, Math.min(100, Number(diffInput.value) || 50)); localStorage.setItem('difficulty', String(difficulty)); applyResistance(); };
const keyInput = $<HTMLInputElement>('gkey');
keyInput.value = localStorage.getItem('gkey') ?? '';
keyInput.onchange = () => { localStorage.setItem('gkey', keyInput.value.trim()); if (route) scenery.setRoute(route, keyInput.value.trim()); };

async function loadRoute(getGpx: () => Promise<string>, fallbackName: string) {
  $('route-info').textContent = 'Chargement du parcours…';
  try {
    route = parseGpx(await getGpx(), fallbackName);
    routeD = 0;
    virtSpeed = 0;
    $('route-info').textContent = `${route.name} · ${(route.lengthM / 1000).toFixed(1)} km · D+ ${route.climbM} m`;
    $('route-live').classList.remove('hidden');
    await scenery.setRoute(route, keyInput.value.trim());
    applyResistance();
    render();
  } catch (err) {
    $('route-info').textContent = `Erreur : ${(err as Error).message}`;
  }
}

$<HTMLInputElement>('gpx').onchange = (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) loadRoute(() => file.text(), file.name.replace(/\.gpx$/i, ''));
};

const libSelect = $<HTMLSelectElement>('lib-select');
for (const region of [...new Set(LIBRARY.map((r) => r.region))]) {
  const g = document.createElement('optgroup');
  g.label = region;
  for (const r of LIBRARY.filter((x) => x.region === region)) {
    const o = document.createElement('option');
    o.value = r.id;
    o.textContent = r.name;
    g.append(o);
  }
  libSelect.append(g);
}
libSelect.onchange = () => {
  const r = LIBRARY.find((x) => x.id === libSelect.value);
  $('lib-desc').textContent = r?.description ?? '';
  if (r) loadRoute(() => fetchLibraryGpx(r), r.name);
};

// ---- Multijoueur ----
const mp = new Multiplayer(() => renderRiders());
const mpName = $<HTMLInputElement>('mp-name');
const mpRoom = $<HTMLInputElement>('mp-room');
mpName.value = localStorage.getItem('mpName') ?? '';
mpName.onchange = () => localStorage.setItem('mpName', mpName.value.trim());
const playerName = () => mpName.value.trim() || 'Cycliste';
const slug = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

$('mp-join').onclick = async () => {
  const btn = $<HTMLButtonElement>('mp-join');
  if (mp.joined) { await mp.leave(); btn.textContent = 'Rejoindre le salon'; return; }
  if (!route) { alert('Charge d’abord la trace GPX du parcours.'); return; }
  const room = slug(mpRoom.value || route.name);
  if (!room) return;
  btn.disabled = true;
  try {
    await mp.join(room, playerName());
    mp.send(playerName(), routeD, live.powerW ?? 0, virtSpeed * 3.6);
    btn.textContent = `Quitter « ${room} »`;
  } catch (e) {
    alert((e as Error).message);
  } finally {
    btn.disabled = false;
  }
};
if (!mp.available) {
  $<HTMLButtonElement>('mp-join').disabled = true;
  $('mp-join').textContent = 'Multijoueur bientôt disponible';
}

function renderRiders() {
  const others = mp.active();
  scenery.setOthers(others);
  const ul = $('mp-list');
  ul.innerHTML = '';
  if (!mp.joined) return;
  const all = [...others.map((o) => ({ ...o, me: false })), { id: mp.id, name: playerName(), d: routeD, power: live.powerW ?? 0, speed: virtSpeed * 3.6, me: true }]
    .sort((a, b) => b.d - a.d);
  for (const r of all) {
    const li = document.createElement('li');
    if (r.me) li.className = 'me';
    const gap = Math.round(r.d - routeD);
    const name = document.createElement('span');
    name.textContent = r.name;
    const info = document.createElement('span');
    info.textContent = r.me ? `${(r.d / 1000).toFixed(2)} km` : `${gap >= 0 ? '+' : ''}${gap} m · ${Math.round(r.power)} W`;
    li.append(name, info);
    ul.append(li);
  }
}
setInterval(renderRiders, 2000);

// ---- Plans d'entraînement ----
interface WeekMeta { title: string }
function planFor(id: string) {
  if (id === 'goal') {
    const g = loadGoalPlan();
    if (!g) return null;
    return {
      id: 'goal', name: g.name, description: g.description,
      weeks: g.weeks.map((w) => w.sessions.map((x) => x.id)),
      meta: g.weeks.map((w): WeekMeta => ({ title: `${w.phase} · ${w.hours} h · dès le ${new Date(w.startDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` })),
    };
  }
  const p = PLANS.find((x) => x.id === id);
  return p ? { ...p, meta: p.weeks.map((_, i): WeekMeta => ({ title: `Semaine ${i + 1}` })) } : null;
}
const findWorkout = (id: string) => workoutById(id) ?? loadGoalPlan()?.weeks.flatMap((w) => w.sessions).find((x) => x.id === id);

const planSelect = $<HTMLSelectElement>('plan-select');
function fillPlanSelect() {
  planSelect.innerHTML = '';
  const g = loadGoalPlan();
  if (g) {
    const o = document.createElement('option');
    o.value = 'goal';
    o.textContent = `🎯 ${g.name}`;
    planSelect.append(o);
  }
  for (const p of PLANS) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = `${p.name} (${p.weeks.length} sem.)`;
    planSelect.append(o);
  }
}
fillPlanSelect();
planSelect.value = loadPlanProgress()?.planId ?? (loadGoalPlan() ? 'goal' : PLANS[0].id);
if (!planSelect.value) planSelect.value = PLANS[0].id;

// Formulaire de plan sur objectif
const gFormat = $<HTMLSelectElement>('g-format');
for (const grp of ['Triathlon', 'Cyclosportive']) {
  const og = document.createElement('optgroup');
  og.label = grp;
  for (const f of FORMATS.filter((x) => x.group === grp)) {
    const o = document.createElement('option');
    o.value = f.id;
    o.textContent = f.label;
    og.append(o);
  }
  gFormat.append(og);
}
const gIn = (id: string) => $<HTMLInputElement>(id);
function applyFormatDefaults() {
  const f = FORMATS.find((x) => x.id === gFormat.value)!;
  gIn('g-h').value = String(Math.floor(f.defaultTimeMin / 60));
  gIn('g-m').value = String(f.defaultTimeMin % 60);
  gIn('g-km').value = String(f.bikeKm);
  gIn('g-climb').value = String(f.climbM);
  const d = new Date(Date.now() + f.defaultWeeks * 7 * 86400000);
  if (!gIn('g-date').value) gIn('g-date').value = d.toISOString().slice(0, 10);
  updateVerdict();
}
function goalInput(): GoalInput {
  return {
    formatId: gFormat.value,
    raceDate: gIn('g-date').value,
    targetMin: Number(gIn('g-h').value) * 60 + Number(gIn('g-m').value),
    distanceKm: Number(gIn('g-km').value) || undefined,
    climbM: Number(gIn('g-climb').value),
    ftp,
    massKg,
    peakHours: Math.max(3, Number(gIn('g-hours').value) || 8),
    sessionsPerWeek: Math.max(3, Math.min(6, Number(gIn('g-sessions').value) || 4)),
  };
}
function updateVerdict() {
  const inp = goalInput();
  if (!inp.raceDate || inp.targetMin < 10) { $('g-verdict').textContent = ''; return; }
  const a = assess(inp);
  const color = a.verdict === 'hors_portee' ? '#e5484d' : a.verdict === 'ambitieux' ? '#ff7a1a' : '#3ad07a';
  $('g-verdict').innerHTML = `<b style="color:${color}">${VERDICT_LABEL[a.verdict]}</b><br>
    Il faut environ <b>${a.requiredW} W</b> de moyenne, soit ${a.requiredPct} % de ta FTP (${ftp} W).
    Sur cette durée, tu peux tenir environ ${a.sustainablePct} %.
    Les blocs « allure course » seront à ${a.racePct} % (${Math.round((a.racePct / 100) * ftp)} W).`;
}
gFormat.onchange = () => { gIn('g-date').value = ''; applyFormatDefaults(); };
for (const id of ['g-date', 'g-h', 'g-m', 'g-km', 'g-climb', 'g-sessions', 'g-hours']) gIn(id).oninput = updateVerdict;
$('goal-form').addEventListener('toggle', updateVerdict);
$('g-create').onclick = () => {
  const inp = goalInput();
  if (!inp.raceDate) { alert('Choisis la date de l’épreuve.'); return; }
  if (loadGoalPlan() && !confirm('Remplacer ton plan sur objectif actuel ?')) return;
  const plan = generatePlan(inp);
  saveGoalPlan(plan);
  savePlanProgress({ planId: 'goal', startedAt: new Date().toISOString(), done: [] });
  fillPlanSelect();
  planSelect.value = 'goal';
  ($('goal-form') as HTMLDetailsElement).open = false;
  renderPlan();
};
applyFormatDefaults();
planSelect.onchange = () => renderPlan();

$('plan-start').onclick = () => {
  const cur = loadPlanProgress();
  if (cur && cur.planId === planSelect.value) {
    if (!confirm('Arrêter ce plan ? Ta progression sera effacée.')) return;
    savePlanProgress(null);
  } else {
    if (cur && !confirm('Remplacer ton plan en cours ?')) return;
    savePlanProgress({ planId: planSelect.value, startedAt: new Date().toISOString(), done: [] });
  }
  renderPlan();
};

function startPlanSession(key: string, workoutId: string) {
  const w = findWorkout(workoutId);
  if (!w) return;
  workout = w;
  if (!select.querySelector(`option[value="${w.id}"]`)) {
    select.querySelectorAll('option.plan-opt').forEach((o) => o.remove());
    const o = document.createElement('option');
    o.value = w.id;
    o.className = 'plan-opt';
    o.textContent = `🎯 ${w.name}`;
    select.prepend(o);
  }
  select.value = w.id;
  planSessionKey = key;
  (document.querySelector('.tab[data-mode="workout"]') as HTMLButtonElement).click();
  drawWorkout();
}

function renderPlan() {
  const plan = planFor(planSelect.value) ?? planFor(PLANS[0].id)!;
  const prog = loadPlanProgress();
  const active = prog?.planId === plan.id ? prog : null;
  $('plan-desc').textContent = plan.description;
  $('plan-start').textContent = active ? 'Arrêter ce plan' : 'Commencer ce plan';
  const next = $('plan-next');
  next.innerHTML = '';
  if (active) {
    const n = nextSession(plan, active);
    const total = plan.weeks.flat().length;
    if (n) {
      const w = findWorkout(n.workoutId)!;
      next.textContent = `Prochaine séance (sem. ${n.week + 1}) : ${w.name} · ${active.done.length}/${total} faites`;
      const go = document.createElement('button');
      go.textContent = 'Go';
      go.onclick = () => startPlanSession(`${n.week}-${n.index}`, n.workoutId);
      next.append(go);
    } else next.textContent = `Plan terminé, bravo ! 🎉 (${total} séances)`;
  }
  const weeks = $('plan-weeks');
  weeks.innerHTML = '';
  plan.weeks.forEach((ids, wi) => {
    const div = document.createElement('div');
    div.className = 'plan-week';
    const h = document.createElement('h3');
    h.textContent = plan.id === 'goal' ? `Semaine ${wi + 1} · ${plan.meta[wi].title}` : plan.meta[wi].title;
    const ul = document.createElement('ul');
    ids.forEach((id, i) => {
      const w = findWorkout(id)!;
      const key = `${wi}-${i}`;
      const li = document.createElement('li');
      const isDone = !!active?.done.includes(key);
      if (isDone) li.className = 'done';
      const name = document.createElement('span');
      name.textContent = `${w.name} · ${fmtTime(totalDuration(w))}`;
      li.append(name);
      if (active) {
        const mark = document.createElement('button');
        mark.className = 'ghost';
        mark.textContent = isDone ? '↺' : '✓';
        mark.title = isDone ? 'Marquer à faire' : 'Marquer comme faite';
        mark.onclick = () => {
          active.done = isDone ? active.done.filter((k) => k !== key) : [...active.done, key];
          savePlanProgress(active);
          renderPlan();
        };
        const go = document.createElement('button');
        go.textContent = 'Faire';
        go.onclick = () => startPlanSession(key, id);
        li.append(mark, go);
      }
      ul.append(li);
    });
    div.append(h, ul);
    weeks.append(div);
  });
}
renderPlan();

drawWorkout();
render();
renderHistory();

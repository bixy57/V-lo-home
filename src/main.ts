import './profils'; // en premier : dit à qui sont les réglages lus ensuite
import './chrome'; // ensuite : passe dans Chrome si besoin, avant que l'adresse soit lue
import { Trainer, HeartRateStrap, SimulatedTrainer, PowerMeter, SteadyDevice, BikeData, CalibrationEvent } from './ftms';
import { Treadmill, ManualBelt, runKcal, pace } from './treadmill';
import { diag, diagLog, loadIcu, saveIcu, icuFtp, icuPlanned, icuUpload, icuFitness, icuWorkoutText, icuPushWorkouts, icuCalendrier, icuFaites, icuActivites, IcuNewEvent } from './devices';
import { planIcu, lundiDe, plusJours } from './icuplan';
import { TYPES, PRIO_AIDE, planSaison, semainesFaites, reunir, prochainBut, sertA, alertes, appointDe, cocher, partFaite, epreuvesIcu, ressentir, lireTemps, ecrireTemps, hms, vmaDuMoment, type Acte, type Epreuve, type Prio, type Saison } from './saison';
import { loadStrava, saveStrava, stravaLinked, stravaForget, stravaConnect, stravaReturn, stravaUpload, stravaSent, stravaQueued, markSent, queueRide, unqueue, StravaError, STRAVA_APPS, STRAVA_UPLOAD } from './strava';
import { loadPhys, savePhys, loadWind, saveWind, loadTrainerMode, loadClimbDelay, rhoAt, windAt, windLabel, TrainerMode, WindNow } from './env';
import { LiveWeather, LiveSky, Weather1, ROAD_WIND, easeSky, liveWind, weatherLabel } from './weather';
import { WORKOUTS, Workout, stepAt, totalDuration, PLANS, workoutById, loadPlanProgress, savePlanProgress, nextSession, type PlanProgress } from './workout';
import { Block, CustomWorkout, loadCustom, saveCustom, makeCustom, stepsToBlocks, importWorkoutFile, toZwo } from './wkfile';
import { Bot, makeBots, botWatts, Prime, makePrimes, GapClock, makeGroups, assignLanes, RaceRider, packEffort, stayWithMe, FINALE_M, Legs, tire, crackedSpeed, CHASE } from './race';
import { saveRide, listRides, deleteRide, Sample, Ride } from './storage';
import { Route, haversine, parseGpx, positionAt, gradeAt, virtualLoop } from './route';
import { stepSpeed } from './physics';
import { Scenery } from './scenery';
import { Multiplayer, togetherFactor, refreshNet } from './multiplayer';
import { every, onWake, isAndroid, KeepAlive, FloatingWindow } from './background';
import { newVersion, reloadIfStale } from './update';
import { Draft, saveDraft, clearDraft, findDraft } from './draft';
import { setupGroup } from './group';
import { setupCall } from './callui';
import { setupReady } from './ready';
import { now as clock } from './clock';
import { RACES, raceKey, LEVELS, RaceCfg, RaceLevel, loadRaceCfg, saveRaceCfg, crossTime, finalOrder } from './racesetup';
import { stretchRoute } from './groupwk';
import { HARE_ID, HARE_KIT, HARE_START_M, loadHare, saveHare, clampWkg, harePace, wkgText } from './hare';
import { TvLink, TvTick, packRoute, packLead, cleanCode } from './tvlink';
import { $, esc, ico, toast, drawElevation } from './ui';
import { apart, kitFor } from './kits';
import { loadProgress, saveProgress, levelOf, xpForLevel, awardRide, kitOf, lookOf, BADGES } from './progress';
import { setupCharacter } from './character';
import { setupFaces } from './faces';
import { personnes } from './profils';
import { setupQuiRoule } from './quiroule';
import { filmOn, setupFilm } from './film';
import { setupMusic } from './music';
import { CHAPITRES, compterDefaite, defaites, gagner, ouvert, reussi, setupHistoire, type Chapitre } from './histoire';
import { BOSS_ID, nouveauDuel, seconde, type Duel, type Phase } from './boss';
import { detectSegments, routeKey, SegmentTracker, getPR } from './segments';
import { submitEffort, fetchBoard } from './leaderboard';
import { CHAINRINGS, CASSETTE, DEFAULT_GEAR, Gear, gearDevelopment, gearLabel, gearSpeed, roadForce, trainerGrade, draftFactor, PowerUps, POWERUPS } from './game';
import { TESTS, TestType, phaseAt, rampWatts, computeFtp, totalTestS, judgeRamp, rampAdvice, type EffortS } from './ftptest';
import { loadProfile, saveProfile, totalMass, cdaOf, crrOf, hrMaxOf, SURFACES, POSITIONS, Surface, Position } from './profile';
import { haltsOf, fromHome, NEAR_HOME, type Halt, type Look } from './demo';
import { LOOK0, loadLook, saveLook, lookFromHash, startFromHash, type HouseLook } from './house';
import { keepRoute, myRoutes, dropRoute, type MyRoute } from './myroutes';
import { loadHome, saveHome, homeLoop, geocode, HOME_KMS, LIBRARY, fetchLibraryGpx, approxKm, deptNum, knownClimb, rememberClimb, knownKm, knownShape, rememberShape, isLocal, LibraryRoute } from './library';
import { placeOf, recentRoutes, routeEffort, libEffort, workoutEffort, effortHtml, regionOf, matches, profileSvg, signHtml, shortName, IMAGINARY, ELSEWHERE, type Recent } from './places';
import { rideNp, rideTss, pmc, formLabel, dayKey } from './fitness';
import { bestCurve, newRecords, zoneTimes, ftpFromCurve, weeklyVolume, ZONES, RECORD_S, durLabel } from './analysis';
import { coachOn, setCoachOn, say, beep, spokenDur, unlockAudio } from './coach';
import { drawPmc, drawCurve, drawBars, drawRide } from './charts';
import { FORMATS, GoalInput, assess, generatePlan, loadGoalPlan, saveGoalPlan, VERDICT_LABEL, dayName, GoalSession, type GoalPlan } from './goalplan';
import { BUTS, planFacile, pourquoi, expliquePhase, noter, adapte, douce, dateDe, semaineDe, prochaine, absence, decale, type But, type Ressenti } from './planfacile';
import { Level, Since, startCtl, restartWeeks, sinceOf, levelFromRides, fmtMin, aimVolume, volumeForChance, TRI_VOLUME, FORMAT_MIN, parsePace100, steadySpeed } from './goalfit';

type Mode = 'free' | 'erg' | 'slope' | 'workout' | 'route' | 'plan' | 'ftp';
type AnyTrainer = Trainer | SimulatedTrainer | Treadmill | ManualBelt;

// ---- État ----
const live: BikeData = {};
let trainer: AnyTrainer | undefined;
/** Le tapis de course, si c'est lui qui est branché : on avance alors à la vitesse de la bande, sans watts. */
const belt = () => (trainer instanceof Treadmill || trainer instanceof ManualBelt ? trainer : undefined);
let sport: 'run' | undefined; // sport de la sortie en cours
let hrStrap: HeartRateStrap | undefined;
let mode: Mode = 'free';
let ergTarget = Number(localStorage.getItem('ergTarget') ?? 150);
let slope = 0;
let ftp = loadProfile().ftp;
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
let joinD = 0; // sortie de groupe rejointe en route : distance que je n'ai pas roulée (m)
let virtSpeed = 0; // vitesse virtuelle (m/s)
let profile = loadProfile();
let massKg = totalMass(profile);
let energyKj = 0;
let virtEle = 200; // altitude virtuelle (mode Pente) pour le .fit
let laps: number[] = []; // instants (s) de début de tour
let lapStep = -1;
/** Statistiques de la sortie : D+, puissance normalisée (NP), TSS, moyennes et max. */
const st = { climb: 0, np30: [] as number[], np4: 0, npN: 0, pSum: 0, pMax: 0, pN: 0, hSum: 0, hMax: 0, hN: 0, cSum: 0, cMax: 0, cN: 0, lastEle: NaN };
function resetStats() { Object.assign(st, { climb: 0, np30: [], np4: 0, npN: 0, pSum: 0, pMax: 0, pN: 0, hSum: 0, hMax: 0, hN: 0, cSum: 0, cMax: 0, cN: 0, lastEle: NaN }); }
function tickStats(ele: number | undefined, grade: number) {
  const p = live.powerW ?? 0, h = live.heartRate, c = live.cadenceRpm;
  st.np30.push(p); if (st.np30.length > 30) st.np30.shift();
  if (st.np30.length === 30) { const a = st.np30.reduce((x, y) => x + y, 0) / 30; st.np4 += a ** 4; st.npN++; }
  st.pSum += p; st.pN++; st.pMax = Math.max(st.pMax, p);
  if (h) { st.hSum += h; st.hN++; st.hMax = Math.max(st.hMax, h); }
  if (c && c > 0) { st.cSum += c; st.cN++; st.cMax = Math.max(st.cMax, c); }
  if (ele !== undefined) { if (!Number.isNaN(st.lastEle)) st.climb += Math.max(0, ele - st.lastEle); st.lastEle = ele; }
  else if (grade > 0) st.climb += (virtSpeed * grade) / 100;
}
const npOf = () => (st.npN ? Math.round((st.np4 / st.npN) ** 0.25) : st.pN ? Math.round(st.pSum / st.pN) : 0);
/** TSS = durée × NP × IF / (FTP × 3600) × 100. */
const tssOf = () => { const np = npOf(); return Math.round(((elapsed * np * (np / ftp)) / (ftp * 3600)) * 100); };
let difficulty = Number(localStorage.getItem('difficulty') ?? 50);
let phys = loadPhys();
let windCfg = loadWind();
const meteo = new LiveWeather();
let here: Weather1 | undefined; // météo en direct là où l'on roule, remise à jour chaque seconde
let hereAir: Weather1 | undefined; // la même, si le vrai vent et la vraie température comptent dans la vitesse
let skyNow: LiveSky | undefined;
let skyKey = '';
const weatherHere = () => { const p = mode === 'route' && route && !route.imaginary ? positionAt(route, routeD) : undefined; return meteo.at(p ? routeD : 0, p?.ele); };
/** Vent et température utilisés par la physique : ceux du lieu s'ils sont connus, sinon les réglages. */
const windUsed = () => (hereAir ? liveWind(hereAir, windCfg.headingDeg) : windCfg);
const airTemp = () => hereAir?.tempC ?? phys.tempC;
let trainerMode: TrainerMode = loadTrainerMode();
let climbDelay = loadClimbDelay();
let powerMeter: PowerMeter | undefined;
let pmCadence = false; // le capteur de puissance donne aussi la cadence
let windNow: WindNow = { kmh: 0, fromDeg: 0, head: 0, cross: 0 };
const gradeHist: number[] = []; // pente ressentie, une valeur par seconde (pour l'ERG + pente différée)
const powerHist: { t: number; w: number }[] = []; // pour la moyenne 3 s affichée
/** CdA de base : réglage manuel, sinon calculé d'après la taille, le poids et la position. */
const baseCda = () => phys.cda ?? cdaOf(profile);
/** Conditions physiques du moment : revêtement, air (altitude + température), vent, transmission. */
function envNow() {
  const pos = mode === 'route' && route ? positionAt(route, routeD) : undefined;
  const heading = pos ? pos.heading : windCfg.headingDeg;
  windNow = windAt(windUsed(), elapsed + performance.now() / 1000 * (running ? 0 : 1), heading);
  return { crr: phys.crr ?? crrOf(profile), rho: rhoAt(pos?.ele ?? 200, airTemp()), wind: windNow.head / 3.6, eta: phys.drivetrain };
}
const scenery = new Scenery($('scene'), $('streetview'), $<HTMLCanvasElement>('overlay'), $('minimap'), $<HTMLCanvasElement>('profile'), $<HTMLCanvasElement>('world3d'));
scenery.onSvGap = (gap, keyProblem) => {
  toast(!gap ? 'Retour sur Street View' : keyProblem ? 'Clé Google refusée : vue 3D. Touche « Street View : réessayer » pour le détail.' : 'Pas de photo ici : vue 3D en attendant');
  renderSvStatus();
};
// ---- Plein écran : l'écran de roulage occupe déjà toute la page, on masque aussi les barres du téléphone ----
async function setFullscreen(on: boolean) {
  try {
    if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch { /* plein écran refusé : la scène occupe quand même toute la page */ }
}
$('btn-full').onclick = () => { void setFullscreen(!document.fullscreenElement); $('menu-sheet').classList.add('hidden'); };
setInterval(() => {
  document.body.classList.toggle('running', running);
  document.body.classList.toggle('paused', !running && !!startedAt);
}, 250);
function renderSvStatus() { $('sv-status').classList.toggle('hidden', !scenery.svFallback); }
setInterval(renderSvStatus, 2000);
$('sv-status').onclick = async () => {
  const b = $<HTMLButtonElement>('sv-status');
  b.disabled = true; b.textContent = 'Street View : recherche…';
  try { toast(await scenery.retryStreetView()); }
  finally { b.disabled = false; b.textContent = 'Street View : réessayer'; renderSvStatus(); }
};

// ---- Appareils ----
function setStatus() {
  const parts = [];
  if (trainer?.connected) parts.push(`✓ ${trainer.name}`);
  if (hrStrap?.connected) parts.push(`✓ ${hrStrap.name}`);
  if (powerMeter?.connected) parts.push(`✓ ${powerMeter.name}`);
  $('status').textContent = parts.length ? parts.join(' · ') : 'Non connecté';
  const t = !!trainer?.connected, h = !!hrStrap?.connected || live.heartRate !== undefined && t;
  $('chip-trainer').classList.toggle('on', t);
  $('chip-hr').classList.toggle('on', !!hrStrap?.connected);
  const b = trainer?.connected ? belt() : undefined;
  const realT = t && !b && !(trainer instanceof SimulatedTrainer);
  document.body.classList.toggle('on-belt', !!b);
  $('btn-belt').classList.toggle('connected', !!b);
  $('tile-belt').textContent = b ? (b instanceof ManualBelt ? 'Vitesse à la main' : `Connecté · ${b.name}`) : 'Rechercher';
  if (!!scenery.overlay.kit.run !== !!b) applyKit();
  $('btn-trainer').classList.toggle('connected', realT);
  $('btn-sim').classList.toggle('connected', isSim());
  $('btn-sim').querySelector('.tile-state')!.textContent = isSim() ? 'Active' : 'Lancer';
  $('tile-trainer').textContent = realT ? `Connecté · ${trainer!.name}` : 'Rechercher';
  $('btn-pm').classList.toggle('connected', !!powerMeter?.connected);
  $('tile-pm').textContent = powerMeter?.connected ? `Connecté · ${powerMeter.name} (prioritaire)` : 'Rechercher';
  document.querySelectorAll<HTMLButtonElement>('[data-tmode]').forEach((b) => {
    b.classList.toggle('connected', b.dataset.tmode === trainerMode);
    b.querySelector('.tile-state')!.textContent = b.dataset.tmode === trainerMode ? 'Actif' : 'Choisir';
  });
  $('tmode-climb-sub').textContent = `Puissance cible qui monte avec la pente · délai ${climbDelay} s`;
  $('btn-hr').classList.toggle('connected', !!hrStrap?.connected);
  $('tile-hr').textContent = hrStrap?.connected ? `Connecté · ${hrStrap.name}` : 'Rechercher';
  $<HTMLButtonElement>('btn-calib').disabled = !t || !!b;
  void h;
}

// ---- Étalonnage ----
let calibrating = false;
function calibUi(step: string, hint: string, cls = '') {
  const p = $('calib-panel');
  p.classList.remove('hidden', 'ok', 'err');
  if (cls) p.classList.add(cls);
  $('calib-step').textContent = step;
  $('calib-hint').textContent = hint;
  $('calib-cancel').textContent = cls ? 'Fermer' : 'Annuler';
}
$('btn-calib').onclick = async () => {
  if (!trainer?.connected || belt() || calibrating) return;
  if (running) { alert('Mets d’abord ta sortie en pause.'); return; }
  if (trainer.spinDownSupported === false) {
    calibUi('Pas nécessaire', 'Ton home trainer n’annonce pas d’étalonnage en Bluetooth : il se calibre tout seul. Si besoin, fais-le depuis l’appli du fabricant.', 'ok');
    return;
  }
  calibrating = true;
  calibUi('Préparation…', 'Reste sur le vélo, sans pédaler pour l’instant.');
  const onEvent = (e: CalibrationEvent) => {
    if (e.kind === 'speedUp') calibUi('Accélère !', e.lowKmh ? `Monte entre ${Math.round(e.lowKmh)} et ${Math.round(e.highKmh ?? e.lowKmh + 5)} km/h et tiens la vitesse.` : 'Pédale fort jusqu’à ce que l’appli te dise d’arrêter.');
    else if (e.kind === 'stopPedaling') calibUi('Arrête de pédaler', 'Laisse la roue ralentir toute seule, sans toucher aux pédales.');
    else if (e.kind === 'success') { localStorage.setItem('lastCalib', String(Date.now())); calibrating = false; lastSent = ''; calibUi('Étalonnage réussi ✓', 'Ton home trainer est prêt.', 'ok'); applyResistance(); }
    else { calibrating = false; calibUi('Échec', e.message, 'err'); }
  };
  try {
    await (trainer as Trainer | SimulatedTrainer).calibrate(onEvent);
  } catch (e) {
    calibrating = false;
    calibUi('Échec', `Le home trainer a refusé l’étalonnage (${(e as Error).message}).`, 'err');
  }
};
$('calib-cancel').onclick = async () => {
  if (calibrating) { await (trainer as Trainer | SimulatedTrainer | undefined)?.cancelCalibration().catch(() => {}); calibrating = false; lastSent = ''; applyResistance(); }
  $('calib-panel').classList.add('hidden');
};

/** Rappel d'étalonnage : jamais fait ou plus de 14 jours. À faire après 10 min d'échauffement. */
function calibReminder() {
  const last = Number(localStorage.getItem('lastCalib') ?? 0);
  const days = last ? Math.floor((Date.now() - last) / 864e5) : -1;
  if (days >= 0 && days < 14) return;
  toast(`${days < 0 ? 'Home trainer jamais étalonné dans l’appli' : `Dernier étalonnage il y a ${days} jours`} : fais-le après 10 min d’échauffement (Appareils › Étalonnage).`, true);
}
let calibNagged = false;
setInterval(() => {
  if (calibNagged || !running || elapsed < 600 || isSim() || belt() || !trainer?.connected) return;
  const last = Number(localStorage.getItem('lastCalib') ?? 0);
  if (!last || Date.now() - last > 14 * 864e5) { calibNagged = true; toast('Tu es chaud : c’est le bon moment pour étalonner (mets en pause, Appareils › Étalonnage).', true); }
}, 5000);

// ---- Navigation ----
const film = setupFilm(() => currentPage === 'home' && !startedAt);
const music = setupMusic(() => currentPage === 'home' && !startedAt && !mp.joined);
type Page = 'home' | 'ride' | 'workouts' | 'route' | 'group' | 'plan' | 'history' | 'settings';
let currentPage: Page = 'home';
let backPage: Page = 'home'; // page où revenir en quittant l'écran de roulage
function showPage(p: Page) {
  if (p === 'ride' && currentPage !== 'ride') backPage = currentPage;
  currentPage = p;
  if (p !== 'ride' && !startedAt) chapitre = null; // chapitre quitté avant d'être parti
  document.querySelectorAll<HTMLElement>('.page').forEach((el) => el.classList.toggle('hidden', el.id !== `page-${p}`));
  document.body.classList.toggle('riding', p === 'ride');
  scenery.setVisible(p === 'ride');
  film.sync();
  music.sync();
  if (p === 'home') renderToday();
  if (p === 'plan') { renderPlan(); void lireIcu(); void lireHisto(); }
  if (p === 'history') renderHistory();
  if (p === 'group') group.onShow();
  if (p === 'route') { renderRouteCard(); void loadRecents(); }
  if (p === 'settings') fillPhys();
  if (p !== 'ride') void setFullscreen(false);
  const tab = p === 'plan' ? 'workouts' : p;
  document.querySelectorAll<HTMLButtonElement>('.bottomnav button').forEach((b) => b.classList.toggle('active', b.dataset.page === tab));
  window.scrollTo(0, 0);
  renderPill();
  requestAnimationFrame(() => { drawWorkout(); scenery.refresh(); });
}
document.querySelectorAll<HTMLButtonElement>('.bottomnav button, .switch button').forEach((b) => (b.onclick = () => showPage(b.dataset.page as Page)));
$('ride-back').onclick = () => { if (startedAt) askStop({ menus: () => showPage(backPage) }); else showPage(backPage); };
$('pill-go').onclick = () => showPage('ride');
$('pill-stop').onclick = () => askStop();
/** Sortie en cours : un rappel reste au-dessus du menu tant qu'elle n'est pas terminée. */
function renderPill() {
  $('ride-pill').classList.toggle('hidden', !startedAt || currentPage === 'ride');
  if (startedAt) $('pill-txt').textContent = `${running ? 'Sortie en cours' : 'Sortie en pause'} · ${fmtTime(elapsed)}`;
  $('menu-stop').classList.toggle('hidden', !startedAt);
}
setInterval(renderPill, 1000);
$('open-settings').onclick = () => { $('close-profile').click(); showPage('settings'); };
$('ride-menu').onclick = () => { renderHare(); $('menu-sheet').classList.remove('hidden'); };
$('menu-close').onclick = () => $('menu-sheet').classList.add('hidden');
$('menu-sheet').onclick = (e) => { if (e.target === $('menu-sheet')) $('menu-sheet').classList.add('hidden'); };
$('menu-dev').onclick = () => { $('menu-sheet').classList.add('hidden'); $('devices').classList.remove('hidden'); };
$('ride-sim').onclick = () => $('menu-sheet').classList.remove('hidden');
$('open-devices').onclick = () => $('devices').classList.remove('hidden');
$('close-devices').onclick = () => $('devices').classList.add('hidden');
$('devices').onclick = (e) => { if (e.target === $('devices')) $('devices').classList.add('hidden'); };
const selectMode = (m: Mode) => (document.querySelector(`.tab[data-mode="${m}"]`) as HTMLButtonElement).click();

/**
 * Cadence du cycliste simulé (sans vitesses virtuelles) : un vrai cycliste change de braquet mais
 * mouline plus vite quand il va vite. 10 km/h → ≈ 63 tr/min, 30 km/h → ≈ 84, 50 km/h → ≈ 105.
 */
function simCadence() {
  const kmh = virtSpeed * 3.6;
  if ((live.powerW ?? 0) < 3 || kmh < 2) return 0;
  return Math.round(Math.min(118, 52 + kmh * 1.06));
}
/** dernières mesures reçues (ms) : une liaison coupée ne doit pas laisser les derniers watts affichés */
let dataAt = 0, pmAt = 0;
function onData(d: BikeData) {
  dataAt = Date.now();
  if (hrStrap?.connected || !d.heartRate) delete d.heartRate; // la ceinture est plus juste que les poignées ; 0 = pas de mesure
  else hrAt = performance.now();
  if (powerMeter?.connected) { delete d.powerW; if (pmCadence) delete d.cadenceRpm; }
  if (isSim() && !gearUsed()) d.cadenceRpm = simCadence();
  if (d.powerW !== undefined && !isSim()) d.powerW = corrected(d.powerW);
  Object.assign(live, d);
  if (d.powerW !== undefined) pushPower(d.powerW);
  if (calibrating) $('calib-speed').textContent = d.speedKmh !== undefined ? d.speedKmh.toFixed(1).replace('.', ',') : '--';
  render();
}

let linkLost = false;
/** Ce qui a raté dans la fenêtre Bluetooth, en clair. */
function btWhy(e: unknown, what: string) {
  const { name, message } = e as Error;
  if (name === 'NotFoundError' && /adapter/i.test(message)) return 'Le Bluetooth est éteint : allume-le, puis recommence.';
  if (name === 'NotFoundError') return `Aucun appareil choisi. ${what} absent de la liste ? Réveille-le, ferme les autres applis qui s’en servent, puis recommence.`;
  if (name === 'NoBeltError') return 'Cet appareil n’envoie pas de vitesse lisible. Choisis le tapis dans la liste, ou règle la vitesse à la main.';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Le Bluetooth est refusé. Autorise « Appareils à proximité » pour Chrome dans les réglages du téléphone, puis recommence.';
  return `${what} : la connexion a échoué. Rapproche-toi, ferme les autres applis qui s’en servent, puis recommence.`;
}
/** Changer d'appareil pendant que la bande tourne laisserait le tapis sans commande. */
function beltBusy() {
  if (!(trainer instanceof Treadmill && trainer.connected && trainer.drives && trainer.moving)) return false;
  toast('Arrête d’abord la bande du tapis.');
  return true;
}
/** Renvoie ce qui a raté, ou rien si l'appareil est branché. */
const connectTrainer = () => plug(new Trainer(onData), 'Home trainer');
async function plug(t: Trainer | Treadmill, what: string): Promise<string | undefined> {
  if (beltBusy()) return 'Arrête d’abord la bande du tapis.';
  try {
    t.onLink = (on) => {
      setStatus(); renderSim();
      diag(`${what} : liaison ${on ? 'active' : 'coupée'}`);
      if (on) {
        if (linkLost) toast(`${what} rebranché`);
        linkLost = false;
        lastSent = ''; applyResistance(); // il a pu oublier la consigne
      } else if (t.reconnecting || running) { linkLost = true; toast(`${what} déconnecté, je le rebranche…`); }
    };
    await t.connect();
    if (trainer instanceof SteadyDevice) trainer.replacedBy(t); else trainer?.disconnect();
    diag(`${what} connecté : ${t.name}`);
    trainer = t;
    if (t instanceof Treadmill) onBelt(); else sessionStorage.removeItem('sim');
    lastSent = '';
    setStatus();
    applyResistance();
  } catch (e) {
    $('status').textContent = `Échec de connexion : ${(e as Error).message}`;
    diag(`✗ ${what} : ${(e as Error).message}`);
    return btWhy(e, what);
  }
}
$('btn-trainer').onclick = async () => {
  if (!('bluetooth' in navigator)) {
    alert('Bluetooth web indisponible : ouvre l’appli dans Chrome (Android, Windows, Mac).');
    return;
  }
  if (!(await connectTrainer())) calibReminder();
};

// ---- Tapis de course ----
/** Un tapis vient d'être branché : plus de watts, on affiche l'allure. */
function onBelt() {
  sessionStorage.removeItem('sim');
  powerHist.length = 0;
  Object.assign(live, { powerW: undefined, cadenceRpm: undefined });
  if (mode === 'erg' || mode === 'slope' || mode === 'ftp') selectMode('free'); // réglages du home trainer, sans effet sur un tapis
}
async function connectBelt(all: boolean) {
  const t = new Treadmill(onData, all);
  t.display = () => ({ seconds: elapsed, meters: distance, hr: live.heartRate });
  t.follows = beltSlopeOn();
  t.onNote = (m) => toast(m);
  return plug(t, 'Tapis');
}
async function beltByHand() {
  if (beltBusy()) return;
  trainer?.disconnect();
  const b = new ManualBelt(onData);
  await b.connect();
  trainer = b;
  onBelt();
  setStatus(); renderSim(); renderEffort();
}
let beltWhy = '';
function renderBeltSheet() {
  const b = trainer?.connected ? belt() : undefined, hasBt = 'bluetooth' in navigator;
  const real = b instanceof Treadmill ? b : undefined;
  $('belt-state').textContent = beltWhy || (real ? `${real.name} est connecté.${real.drives ? ' Les touches de la console marchent toujours : START, STOP, vitesse et pente. Pendant la course, le tapis monte et redescend avec la route ; la vitesse, elle, ne change que si tu la changes.' : ' Règle la vitesse sur le tapis.'}`
    : b ? 'Pendant la course, règle avec moins et plus la vitesse affichée par ton tapis.'
    : hasBt ? 'Allume le tapis et ferme son appli, puis choisis-le dans la liste qui s’ouvre.' : 'Ce navigateur ne sait pas se connecter en Bluetooth. Ouvre l’appli dans Chrome, ou règle la vitesse à la main.');
  $('belt-state').classList.toggle('warnbox', !!beltWhy);
  $('belt-key').classList.toggle('hidden', !real?.drives);
  $('belt-find').classList.toggle('hidden', !!b || !hasBt);
  $('belt-all').classList.toggle('hidden', !!b || !hasBt);
  $('belt-hand').classList.toggle('hidden', !!b);
  $('belt-ok').classList.toggle('hidden', !b);
  $('belt-off').classList.toggle('hidden', !b);
}
function openBelt() { beltWhy = ''; renderBeltSheet(); $('belt-sheet').classList.remove('hidden'); }
const closeBelt = () => $('belt-sheet').classList.add('hidden');
async function findBelt(all: boolean) {
  for (const id of ['belt-find', 'belt-all']) $<HTMLButtonElement>(id).disabled = true;
  $('belt-state').textContent = 'Connexion au tapis…';
  beltWhy = '';
  try { beltWhy = (await connectBelt(all)) ?? ''; } finally {
    for (const id of ['belt-find', 'belt-all']) $<HTMLButtonElement>(id).disabled = false;
    renderBeltSheet();
  }
}
$('belt-find').onclick = () => void findBelt(false);
$('belt-all').onclick = () => void findBelt(true);
$('belt-hand').onclick = () => { beltWhy = ''; void beltByHand().then(renderBeltSheet); };
$('belt-ok').onclick = () => { closeBelt(); if (startedAt) showPage('ride'); else ready.open(mp.joined && currentPage === 'group' ? true : undefined); };
$('belt-off').onclick = () => {
  if (beltBusy()) return;
  trainer?.disconnect(); trainer = undefined;
  Object.assign(live, { speedKmh: undefined, cadenceRpm: undefined });
  setStatus(); render(); renderSim(); renderEffort(); renderBeltSheet();
};
$('belt-close').onclick = closeBelt;
$('belt-sheet').onclick = (e) => { if (e.target === $('belt-sheet')) closeBelt(); };
$('btn-belt').onclick = () => { $('devices').classList.add('hidden'); openBelt(); };
// ---- Pente du tapis : celle de la route, à sa vraie valeur (la « difficulté » ne concerne que le home trainer) ----
const BELT_SLOPE = 'beltSlope';
const beltSlopeOn = () => localStorage.getItem(BELT_SLOPE) !== '0';
function beltSlope() {
  const b = trainer instanceof Treadmill && trainer.connected && trainer.drives ? trainer : undefined;
  $('btn-slope').classList.toggle('hidden', !b);
  if (!b) return;
  $('btn-slope').querySelector('em')!.textContent = b.follows ? 'Suit la route' : 'À la main';
  if (!startedAt) { b.flatten(); return; }
  if (!running) return;
  // un peu en avance : le moteur met quelques secondes à lever le tapis
  if (mode === 'route' && route) b.follow(positionAt(route, Math.min(route.lengthM, routeD + virtSpeed * 3)).grade);
  else if (mode === 'free') b.follow(freeGrade());
}
every(1000, beltSlope);
$('btn-slope').onclick = () => {
  if (!(trainer instanceof Treadmill)) return;
  trainer.follows = !trainer.follows;
  localStorage.setItem(BELT_SLOPE, trainer.follows ? '1' : '0');
  toast(trainer.follows ? 'Le tapis monte et redescend avec la route.' : 'La pente du tapis ne bouge plus : règle-la sur la console.');
  beltSlope();
};
$('belt-go').onclick = () => { if (trainer instanceof Treadmill) { if (trainer.moving) trainer.stopBelt(); else trainer.startBelt(); } };

function pushPower(w: number) {
  const t = performance.now();
  powerHist.push({ t, w });
  while (powerHist.length && t - powerHist[0].t > 3000) powerHist.shift();
}
/** Puissance moyenne sur 3 s, comme sur un compteur : l'instantané saute trop pour être lu. */
function power3() {
  if (!powerHist.length || performance.now() - powerHist[powerHist.length - 1].t > 4000) return live.powerW;
  return Math.round(powerHist.reduce((a, b) => a + b.w, 0) / powerHist.length);
}

$('btn-pm').onclick = async () => {
  if (!('bluetooth' in navigator)) { alert('Bluetooth web indisponible : ouvre l’appli dans Chrome.'); return; }
  if (powerMeter?.connected) { powerMeter.disconnect(); powerMeter = undefined; setStatus(); return; }
  try {
    const pm = new PowerMeter((m) => {
      pmAt = Date.now();
      live.powerW = corrected(m.powerW);
      pushPower(live.powerW);
      if (m.cadenceRpm !== undefined) { pmCadence = true; live.cadenceRpm = m.cadenceRpm; }
      render();
    });
    pm.onLink = () => setStatus();
    await pm.connect();
    powerMeter = pm;
    setStatus();
  } catch (e) {
    $('status').textContent = `Capteur de puissance : ${(e as Error).message}`;
  }
};

/** Ceinture coupée ou muette : on efface le cardio, sinon la dernière valeur resterait figée jusqu'à la fin. */
let hrAt = 0;
function forgetStaleHr() {
  if (live.heartRate === undefined || performance.now() - hrAt < 8000) return;
  live.heartRate = undefined;
  diag('✗ Cardio : plus de mesure, valeur effacée');
  render();
}
every(1000, forgetStaleHr);
async function connectHr(): Promise<string | undefined> {
  try {
    const h = new HeartRateStrap((bpm) => { live.heartRate = bpm; hrAt = performance.now(); render(); });
    h.onLink = () => setStatus();
    await h.connect();
    hrStrap?.replacedBy(h);
    hrStrap = h;
    setStatus();
  } catch (e) {
    $('status').textContent = `Cardio : ${(e as Error).message}`;
    return btWhy(e, 'Ceinture cardio');
  }
}
$('btn-hr').onclick = () => void connectHr();

// ---- Mode simulation ----
async function startSimulation() {
  if (beltBusy()) return;
  trainer?.disconnect?.();
  const s = new SimulatedTrainer(onData, () => ftp, () => running);
  await s.connect();
  trainer = s;
  lastSent = '';
  sessionStorage.setItem('sim', '1');
  setStatus();
  applyResistance();
  renderSim();
}
$('btn-sim').onclick = async () => {
  if (trainer instanceof SimulatedTrainer) { $('devices').classList.add('hidden'); return; }
  await startSimulation();
  $('devices').classList.add('hidden');
  showPage('ride');
};
$('sim-start').onclick = () => startSimulation();
$('sim-off').onclick = () => {
  if (startedAt) { $('menu-sheet').classList.add('hidden'); askStop({ then: simOff }); } else simOff();
};
function simOff() {
  if (!isSim()) return;
  trainer?.disconnect?.();
  trainer = undefined;
  sessionStorage.removeItem('sim');
  powerHist.length = 0;
  Object.assign(live, { powerW: undefined, cadenceRpm: undefined, speedKmh: undefined, heartRate: hrStrap?.connected ? live.heartRate : undefined });
  setStatus(); render(); renderSim();
}
document.querySelectorAll<HTMLButtonElement>('.sim-toggle button').forEach((b) => {
  b.onclick = () => {
    if (!(trainer instanceof SimulatedTrainer)) return;
    trainer.simMode = b.dataset.sm as 'auto' | 'manual';
    renderSim();
  };
});
/** Plafond de la simulation : au-dessus d'un sprint de très haut niveau. */
const SIM_MAX_W = 2000;
const simMaxPct = () => Math.max(150, Math.floor((SIM_MAX_W / ftp) * 20) * 5);
/** Au-delà, c'est un sprint : un bouton maintenu s'y arrête, et le curseur ne va pas beaucoup plus loin. */
const SIM_HARD_PCT = 150;
const simInputs: [string, (s: SimulatedTrainer, v: number) => void][] = [
  ['sim-pct', (s, v) => { s.autoPct = v; }],
  ['sim-power', (s, v) => { s.manualPower = v; }],
  ['sim-cad', (s, v) => { s.manualCadence = v; }],
];
for (const [id, set] of simInputs) {
  $<HTMLInputElement>(id).oninput = (e) => {
    if (!(trainer instanceof SimulatedTrainer)) return;
    set(trainer, Number((e.target as HTMLInputElement).value));
    renderSim();
  };
}
function renderSim() {
  const s = trainer instanceof SimulatedTrainer ? trainer : undefined;
  const real = !!trainer?.connected && !s;
  $('sim-start').classList.toggle('hidden', !!trainer?.connected);
  $('ride-sim').classList.toggle('hidden', !s);
  $('sim-bar').classList.toggle('hidden', !s);
  document.body.classList.toggle('sim-on', !!s);
  document.body.classList.toggle('sim-manual', s?.simMode === 'manual');
  document.body.classList.toggle('no-trainer', !trainer?.connected);
  void real;
  if (!s) return;
  document.querySelectorAll<HTMLButtonElement>('.sim-toggle button').forEach((b) => b.classList.toggle('on', b.dataset.sm === s.simMode));
  $('sim-auto').classList.toggle('hidden', s.simMode !== 'auto');
  $('sim-manual').classList.toggle('hidden', s.simMode !== 'manual');
  $<HTMLInputElement>('sim-pct').max = String(Math.max(SIM_HARD_PCT, s.autoPct));
  $<HTMLInputElement>('sim-pct').value = String(s.autoPct);
  $<HTMLInputElement>('sim-power').value = String(s.manualPower);
  $<HTMLInputElement>('sim-cad').value = String(s.manualCadence);
  $('sim-pct-v').textContent = `${s.autoPct} % · ${Math.round((s.autoPct / 100) * ftp)} W`;
  $('sim-power-v').textContent = `${s.manualPower} W`;
  $('sim-cad-v').textContent = `${s.manualCadence} rpm`;
  const geared = gearUsed() && s.simMode === 'manual';
  $('sim-power').closest('.sim-row')!.classList.toggle('hidden', !!geared);
  $('sim-cad').closest('.sim-row')!.classList.toggle('hidden', !gearUsed()); // sans braquet, la cadence suit la vitesse
  const note = $('sim-note');
  note.classList.toggle('hidden', false);
  note.textContent = currentErgTarget() !== undefined ? 'En ERG et en séance, la puissance suit la cible, comme un vrai home trainer.'
    : s.simMode === 'manual' && gearUsed() ? `Puissance calculée selon ta cadence, ton braquet ${gearLabel(gear)} et la pente : ${s.manualPower} W.`
    : s.simMode === 'manual' ? 'Puissance au curseur ; la vitesse en découle (pente, poids, air) et la cadence suit la vitesse.'
    : gearUsed() ? `Le pilote garde sa puissance ; sa cadence dépend du braquet (${gearLabel(gear)}).`
    : 'La cadence du cycliste suit sa vitesse (≈ 63 tr/min à 10 km/h, 105 à 50 km/h).';
}
setInterval(renderSim, 1500);
setTimeout(renderSim, 0);

// ---- Séance suivie : la mienne, ou celle du groupe pendant qu'on roule ensemble ----
let groupWk: { w: Workout; startAt: number; shift: number } | null = null;
/** Chapitre du mode histoire : une séance guidée sur un vrai parcours. */
let chapitre: { c: Chapitre; w: Workout; pas: number; duel?: Duel } | null = null;
/** Ce que fait le boss en ce moment ; rien s'il n'y a pas de combat. */
const phaseBoss = (): Phase | undefined => { const p = chapitre?.c.boss?.phases; return p && (p[stepAt(chapitre!.w, elapsed)?.index ?? p.length - 1]); };
/** Séance en cours et secondes écoulées ; celle du groupe avance avec l'heure de départ commune, pas avec mon chrono. */
function currentWk(): { w: Workout; t: number } | null {
  if (mode === 'workout') return { w: workout, t: elapsed };
  if (mode === 'route' && chapitre) return { w: chapitre.w, t: elapsed };
  if (mode !== 'route' || !groupWk) return null;
  const real = (clock() - groupWk.startAt) / 1000;
  if (Math.abs(real - elapsed - groupWk.shift) > 1.5) groupWk.shift = Math.round(real - elapsed);
  return { w: groupWk.w, t: Math.max(0, elapsed + groupWk.shift) };
}
const currentStep = () => { const k = currentWk(); return k && stepAt(k.w, k.t); };

// ---- Résistance ----
function currentErgTarget(): number | undefined {
  if (mode === 'erg') return ergTarget;
  // face au boss, pas de puissance imposée : c'est à moi d'appuyer, avec la pente et mes vitesses
  if (mode === 'route' && chapitre?.duel && /attaque|final/.test(phaseBoss() ?? '')) return undefined;
  if (mode === 'workout' || groupWk || (mode === 'route' && chapitre)) {
    const at = currentStep();
    if (at || mode === 'workout') return at ? Math.round((at.pct / 100) * ftp) : undefined;
  }
  if (mode === 'ftp' && ftpTest && !ftpTest.done) {
    const ph = phaseAt(ftpTest.type, elapsed - ftpTest.start);
    if (!ph) return undefined;
    if (ftpTest.type === 'ramp' && ph.phase.measured) return rampWatts(profile.weightKg, ph.t);
    if (ph.phase.wkg) {
      const [a, b] = ph.phase.wkg;
      const k = ph.t / ph.phase.durationS;
      return Math.round((a + (b - a) * k) * profile.weightKg);
    }
  }
  return undefined;
}

// ---- Test FTP ----
interface FtpTestState { type: TestType; start: number; baseFtp: number; measured: Record<number, number[]>; /** montée de la rampe, pour juger l'effort */ ramp: EffortS[]; done: boolean; result: number | null }
let ftpTest: FtpTestState | null = null;
let ftpSlope = 2;
let lowCadenceS = 0;

const ftType = $<HTMLSelectElement>('ft-type');
for (const [id, t] of Object.entries(TESTS)) {
  const o = document.createElement('option');
  o.value = id;
  o.textContent = t.name;
  ftType.append(o);
}
const ftDesc = () => { $('ft-desc').textContent = TESTS[ftType.value as TestType].description; };
ftType.onchange = ftDesc;
ftDesc();

function ftView(v: 'setup' | 'live' | 'result') {
  for (const k of ['setup', 'live', 'result']) $(`ft-${k}`).classList.toggle('hidden', k !== v);
}
$('ft-go').onclick = () => {
  if (!trainer?.connected) { ready.open(false); return; } // une fois l'appareil choisi, le test part tout seul
  if (belt()) { toast('Le test FTP se fait sur le vélo.'); return; }
  if (!running) $('btn-start').click();
  ftpTest = { type: ftType.value as TestType, start: elapsed, baseFtp: ftp, measured: {}, ramp: [], done: false, result: null };
  lowCadenceS = 0;
  ftView('live');
  applyResistance();
  renderFtpTest();
};
/** Ce que vaut une rampe, et comment sa FTP est calculée. */
function rampHtml(s: EffortS[]) {
  const j = judgeRamp(s, hrMaxOf(profile));
  if (!j) return '';
  const head = { sure: 'Résultat fiable.', maybe: 'Résultat à confirmer.', early: 'Résultat peu fiable.' }[j.level];
  return `<b>${head}</b> ${j.why}<br><b>Comment c’est calculé.</b> Ta meilleure minute est à ${j.bestMinute} W, et on tient environ 75 % de cette puissance pendant une heure : ${j.ftp} W. C’est une estimation, à quelques pour cent près.`;
}
/** Une rampe déjà enregistrée, jugée d'après la sortie : la montée commence après 5 min d'échauffement. */
const rideRamp = (r: Ride) => (/^Test FTP — Rampe.* : \d+ W$/.test(r.name) ? rampHtml(r.samples.filter((x) => x.t > 300)) : '');
function finishFtpTest() {
  if (!ftpTest || ftpTest.done) return;
  ftpTest.done = true;
  const order = Object.keys(ftpTest.measured).map(Number).sort((a, b) => a - b).map((k) => ftpTest!.measured[k]);
  ftpTest.result = computeFtp(ftpTest.type, order);
  lastSent = '';
  ergTarget = Math.round(profile.weightKg);
  if (trainer?.connected && 'setTargetPower' in trainer) trainer.setTargetPower(ergTarget).catch(() => {});
  const r = ftpTest.result;
  $('ft-result-text').innerHTML = r
    ? `Ta FTP estimée : <b>${r} W</b><br>soit ${(r / profile.weightKg).toFixed(2).replace('.', ',')} W/kg (avant : ${ftpTest.baseFtp} W, ${r >= ftpTest.baseFtp ? '+' : ''}${r - ftpTest.baseFtp} W).${isSim() ? '<br>C’était une simulation : ce chiffre n’est pas le tien.' : ''}`
    : 'Test trop court pour calculer une FTP fiable. Réessaie en allant au bout de l’effort.';
  $('ft-how').innerHTML = !r ? '' : ftpTest.type === 'ramp' ? rampHtml(ftpTest.ramp)
    : `<b>Comment c’est calculé.</b> ${ftpTest.type === 'twenty' ? '95 % de ta moyenne sur 20 minutes' : '90 % de ta moyenne sur les deux efforts de 8 minutes'}. C’est juste si tu as donné tout ce que tu pouvais, sans t’écrouler avant la fin.`;
  $<HTMLButtonElement>('ft-apply').classList.toggle('hidden', !r);
  ftView('result');
}
$('ft-stop').onclick = () => {
  if (ftpTest?.type === 'ramp' || confirm('Arrêter le test maintenant ?')) finishFtpTest();
};
$('ft-apply').onclick = () => {
  if (ftpTest?.result) {
    setFtp(ftpTest.result); profileSummary();
    const prog = loadPlanProgress(); // la nouvelle FTP remplace les corrections faites au ressenti
    if (prog?.adj) { savePlanProgress({ ...prog, adj: 0 }); renderPlan(); }
  }
  $<HTMLButtonElement>('ft-apply').classList.add('hidden');
  $('ft-result-text').innerHTML += '<br>✓ FTP mise à jour : zones, séances et plans en tiennent compte.';
};
$('ft-close').onclick = () => { ftpTest = null; ftView('setup'); render(); };
$('ft-slope-down').onclick = () => { ftpSlope = Math.max(-2, ftpSlope - 0.5); applyResistance(); renderFtpTest(); };
$('ft-slope-up').onclick = () => { ftpSlope = Math.min(15, ftpSlope + 0.5); applyResistance(); renderFtpTest(); };

/** Appelé chaque seconde pendant la sortie. */
function tickFtpTest() {
  if (mode !== 'ftp' || !ftpTest || ftpTest.done) return;
  const ph = phaseAt(ftpTest.type, elapsed - ftpTest.start);
  if (!ph) { finishFtpTest(); return; }
  if (ph.phase.measured) {
    (ftpTest.measured[ph.index] ??= []).push(live.powerW ?? 0);
    if (ftpTest.type === 'ramp') ftpTest.ramp.push({ power: live.powerW, cadence: live.cadenceRpm, hr: live.heartRate });
    // Rampe : fin automatique si la cadence s'effondre pendant 8 s
    if (ftpTest.type === 'ramp' && ph.t > 60) {
      lowCadenceS = (live.cadenceRpm ?? 0) < 45 ? lowCadenceS + 1 : 0;
      if (lowCadenceS >= 8) finishFtpTest();
    }
  }
}

function renderFtpTest() {
  if (!ftpTest || ftpTest.done) return;
  const t = elapsed - ftpTest.start;
  const ph = phaseAt(ftpTest.type, t);
  if (!ph) return;
  const name = TESTS[ftpTest.type].phases.length;
  $('ft-phase').textContent = `${ph.phase.label} (${ph.index + 1}/${name})`;
  const total = totalTestS(ftpTest.type);
  $('ft-rem').textContent = Number.isFinite(ph.remainingS)
    ? `${fmtTime(Math.ceil(ph.remainingS))} · total ${fmtTime(Math.max(0, total - t))}`
    : `palier ${Math.floor(ph.t / 60) + 1} · ${60 - (ph.t % 60)} s`;
  const target = currentErgTarget();
  $('ft-target').textContent = target !== undefined ? `${target} W` : 'libre';
  const cur = ftpTest.measured[ph.index];
  const avg = cur?.length ? Math.round(cur.reduce((a, b) => a + b, 0) / cur.length) : undefined;
  const ramp = ftpTest.type === 'ramp';
  $('ft-avg-l').textContent = ramp ? 'Meilleure minute' : 'Moyenne effort';
  $('ft-avg').textContent = ramp ? (cur && cur.length >= 60 ? `${judgeRamp(ftpTest.ramp, 200)!.bestMinute} W` : '--') : ph.phase.measured && avg !== undefined ? `${avg} W` : '--';
  const say = ramp && ph.phase.measured ? rampAdvice(ph.t, target ?? 0, ftpTest.ramp)
    : { text: ramp ? 'Échauffement : pédale tranquille. Ensuite, les watts montent chaque minute.'
      : ph.phase.measured ? 'Donne le maximum que tu peux garder jusqu’à la fin du temps. Ne t’arrête pas avant.'
      : ph.phase.wkg ? 'Pédale tranquille, ce passage ne compte pas dans le résultat.' : 'Force sans te vider : ce passage prépare l’effort qui compte.', warn: false };
  $('ft-say').textContent = say.text;
  $('ft-say').classList.toggle('warn', say.warn);
  const order = Object.keys(ftpTest.measured).map(Number).sort((a, b) => a - b).map((k) => ftpTest!.measured[k]);
  const est = ftpTest.type === 'ramp' ? computeFtp('ramp', order)
    : avg !== undefined && ph.phase.measured ? Math.round(avg * (ftpTest.type === 'twenty' ? 0.95 : 0.9)) : null;
  $('ft-est').textContent = est ? `${est} W` : '--';
  $('ft-free').classList.toggle('hidden', !!ph.phase.wkg || ftpTest.type === 'ramp');
  renderEffort();
  $('ft-slope').textContent = ftpSlope.toFixed(1).replace('.', ',');
  $('ft-stop').textContent = ftpTest.type === 'ramp' ? 'Je m’arrête (fin du test)' : 'Arrêter le test';
}

// ---- Vitesses virtuelles, aspiration, bonus ----
let gear: Gear = (() => { try { return { ...DEFAULT_GEAR, ...JSON.parse(localStorage.getItem('gear') ?? '{}') }; } catch { return { ...DEFAULT_GEAR }; } })();
let draft = 0;
const powerUps = new PowerUps();
let bots: Bot[] = [];
let botsAt = 0; // où j'étais à la seconde d'avant
const mateLegs: (Legs & { lag: number })[] = []; // compagnons hors parcours
let packPct = 0.65; // effort du peloton virtuel, calé sur le mien
let push = 0; // mon effort des 5 dernières secondes, par rapport à la FTP : une attaque les fait craquer
const tickPush = () => { push += ((belt() ? 0 : (live.powerW ?? 0) / Math.max(1, ftp)) - push) / 5; };
const hare = loadHare();
/** Course contre des coureurs virtuels en cours (grille, route, arrivée). */
let halts: Halt[] = []; // monuments du parcours, en mode démo
let race: { level: number; n: number; state: 'grid' | 'run' | 'end'; done: Map<string, number>; name: string } | null = null;
const botsSel = $<HTMLSelectElement>('bots');
const botCount = () => Number(botsSel.value) || 0;
botsSel.value = localStorage.getItem('botCount') ?? (localStorage.getItem('bots') === '0' ? '0' : '3');
botsSel.onchange = () => { localStorage.setItem('botCount', botsSel.value); resetBots(); renderRiders(); };
let primes: Prime[] = [];
const gapClock = new GapClock();
let lanes = new Map<string, number>();
const primePts = new Map<string, number>();
function resetBots() {
  if (chapitre?.c.boss) { placerBoss(chapitre.c); return; }
  const myWkg = ftp / profile.weightKg;
  // en groupe, on roule entre vrais cyclistes : pas de partenaires virtuels
  bots = mp.racing ? [] : race ? makeBots(race.n, myWkg * race.level, 0, true) : makeBots(botCount(), myWkg, routeD, routeD < 5);
  packPct = race ? 0.9 : 0.65;
  push = 0;
  mateLegs.length = 0;
  race?.done.clear();
  placeHare();
  gapClock.clear();
  lanes = new Map();
  primePts.clear();
  primes = route && !groupWk ? makePrimes(detectSegments(route)) : [];
  scenery.setMarkers(route ? [...primes.map((p) => ({ d: p.atM, kind: p.kind === 'climb' ? 'climb' as const : 'sprint' as const, label: p.name })), ...(route.lengthM > 300 ? [{ d: route.lengthM - 2, kind: 'finish' as const, label: 'Arrivée' }] : [])] : []);
}
/** Combat de boss : lui et moi, personne d'autre. Le panneau d'arrivée apparaît au dernier sprint. */
function placerBoss(c: Chapitre) {
  chapitre!.duel = nouveauDuel(defaites(c));
  mateLegs.length = 0; gapClock.clear(); lanes = new Map(); primePts.clear(); primes = [];
  bots = [{ id: BOSS_ID, first: c.gain, name: c.gain, lane: 0, wkg: ftp / profile.weightKg, role: 'sprinteur', d: routeD + 4, v: 0, phase: 0, wkgRel: 1, slot: 4, reserve: 0 }];
  scenery.setMarkers([]);
}
/** Une seconde de combat, une fois ma propre position connue. */
function tickBoss() {
  const d = chapitre?.duel, b = bots.find((x) => x.id === BOSS_ID), phase = phaseBoss();
  if (!d || !b || !route || !phase) return;
  if (phase === 'final' && d.panneauM === undefined) {
    d.panneauM = Math.min(route.lengthM - 2, routeD + Math.max(120, virtSpeed * 1.1 * (stepAt(chapitre!.w, elapsed)?.remainingS ?? 30)));
    scenery.setMarkers([{ d: d.panneauM, kind: 'finish', label: chapitre!.c.boss!.panneau }]);
  }
  seconde(d, phase, belt() ? undefined : (live.powerW ?? 0) / Math.max(1, ftp));
  if (!d.issue && d.panneauM !== undefined) {
    if (d.vie <= 0) d.issue = 'gagne';
    else if (phase === 'fini' || routeD >= d.panneauM) d.issue = 'perdu';
    if (d.issue) toast(d.issue === 'gagne' ? 'Il craque ! Tu passes le panneau devant lui !' : 'Il te bat d’une roue, juste sur le panneau.');
  }
  const avant = b.d;
  b.d = Math.max(0, Math.min(route.lengthM, routeD + d.ecart));
  b.v = Math.max(0, b.d - avant);
  b.watts = Math.round(ftp * (phase === 'attaque' || phase === 'final' ? 1.3 : 0.6));
}
function renderBoss() {
  const d = mode === 'route' ? chapitre?.duel : undefined, phase = phaseBoss();
  $('boss-bar').classList.toggle('hidden', !d);
  if (!d) return;
  $('boss-nom').textContent = chapitre!.c.boss!.nom;
  $('boss-vie').style.width = `${Math.round(d.vie)}%`;
  $('boss-bar').classList.toggle('attaque', !d.issue && (phase === 'attaque' || phase === 'final'));
  $('boss-dit').textContent = d.issue === 'gagne' ? 'Battu !' : d.issue === 'perdu' ? 'Il a gagné cette fois' : phase === 'attaque' || phase === 'final'
    ? belt() ? 'Tiens l’allure !' : `Vise ${Math.round(((d.seuil + 0.3) * ftp) / 5) * 5} W !` : phase === 'oubli' ? 'Il cherche ses affaires, souffle' : 'Il t’observe';
}
/** Le lièvre se place juste devant moi (jamais en groupe : on y roule entre vrais cyclistes). */
function placeHare() {
  bots = bots.filter((b) => b.id !== HARE_ID);
  if (!hare.on || mp.racing || race) return;
  bots.push({ id: HARE_ID, first: 'Lièvre', name: `Lièvre · ${wkgText(hare.wkg)} W/kg`, wkg: hare.wkg, role: 'rouleur', d: routeD + HARE_START_M, v: running ? virtSpeed : 0, phase: 0, wkgRel: 1, slot: HARE_START_M, reserve: 0 });
}
/** Prochaine prime devant une position. */
const nextPrime = (d: number) => primes.find((p) => p.atM > d) ?? null;
/** Passages de ligne : ordre d'arrivée aux primes, points, annonce. */
function checkPrimes(passes: { id: string; name: string; from: number; to: number; me: boolean }[]) {
  for (const pr of primes) {
    const crossing = passes.filter((x) => x.from < pr.atM && x.to >= pr.atM && !pr.order.includes(x.id))
      .sort((a, b) => (pr.atM - a.from) / Math.max(0.1, a.to - a.from) - (pr.atM - b.from) / Math.max(0.1, b.to - b.from));
    for (const x of crossing) {
      const rank = pr.order.push(x.id);
      const pts = pr.points[rank - 1] ?? 0;
      if (pts) primePts.set(x.id, (primePts.get(x.id) ?? 0) + pts);
      const icon = pr.kind === 'sprint' ? 'Sprint' : 'Grimpeur';
      if (x.me) toast(`${icon} ${pr.name} : tu passes <b>${rank}${rank === 1 ? 'er' : 'e'}</b>${pts ? ` (+${pts} pts)` : ''}`, rank === 1);
      else if (rank === 1) toast(`${icon} ${pr.name} remporté par ${x.name.split(' · ')[0]}`);
    }
  }
}
/** Vitesses virtuelles : seulement quand le home trainer simule la route (pas en ERG, où il impose la puissance). */
const virtualGears = () => localStorage.getItem('virtualGears') === '1';
const gearUsed = () => virtualGears() && (mode === 'free' || ((mode === 'slope' || mode === 'route') && trainerMode === 'sim') || (mode === 'ftp' && ftpTest && !ftpTest.done && currentErgTarget() === undefined));
/** Dérailleur arrière : +1 = pignon plus petit (plus dur). */
function shift(delta: number) {
  gear = { ...gear, rear: Math.max(0, Math.min(CASSETTE.length - 1, gear.rear + delta)) };
  afterShift();
}
/** Dérailleur avant : grand plateau (50) / petit plateau (34). */
function shiftFront(to?: number) {
  gear = { ...gear, front: to ?? 1 - gear.front };
  afterShift();
}
function afterShift() {
  localStorage.setItem('gear', JSON.stringify(gear));
  applyResistance();
  renderGear();
}
$('gear-up').onclick = () => shift(1);
$('gear-down').onclick = () => shift(-1);
$('gear-front').onclick = () => shiftFront();
// Raccourcis clavier (clavier Bluetooth, télécommande) : haut/bas = pignons, gauche/droite = plateaux
document.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((e.target as HTMLElement).tagName);
  if (currentPage === 'ride' && !typing && !e.ctrlKey && !e.metaKey && !document.querySelector('.sheet:not(.hidden)')) {
    const press = (sel: string) => { document.querySelector<HTMLButtonElement>(sel)?.click(); e.preventDefault(); };
    if (e.key === ' ') { (document.activeElement as HTMLElement | null)?.blur(); if (!e.repeat) press('#btn-start'); }
    if (e.key === 'c') press('#cam-btn');
    if (e.key === 'f') press('#btn-full');
    if (!gearUsed() && e.key === 'ArrowUp') press('.setter:not(.hidden) button:last-child');
    if (!gearUsed() && e.key === 'ArrowDown') press('.setter:not(.hidden) button:first-child');
  }
  if (e.key === 'ArrowUp') shift(1);
  if (e.key === 'ArrowDown') shift(-1);
  if (e.key === 'ArrowRight') shiftFront(1);
  if (e.key === 'ArrowLeft') shiftFront(0);
});
function renderGear() {
  $('gear-widget').classList.toggle('hidden', !gearUsed());
  document.body.classList.toggle('with-slope', mode === 'slope');
  $('gear').textContent = gearLabel(gear);
  const dev = gearDevelopment(gear);
  $('gear-dev').textContent = `${dev.toFixed(2).replace('.', ',')} m · ${(gearSpeed(gear, 90) * 3.6).toFixed(0)} km/h à 90`;
  $('gear-front').textContent = `Plateau ${CHAINRINGS[gear.front]}`;
  const bars = $('gear-bars');
  if (!bars.childElementCount) for (let i = 0; i < CASSETTE.length; i++) { const el = document.createElement('span'); el.style.height = `${(CASSETTE[i] / 34) * 100}%`; bars.append(el); }
  [...bars.children].forEach((el, i) => { el.classList.toggle('cur', i === gear.rear); el.classList.toggle('on', false); });
}
$('pu-btn').onclick = () => { if (powerUps.use()) { puUsed++; lastSent = ''; applyResistance(); renderPowerUp(); } };
function renderPowerUp() {
  const b = $('pu-btn');
  const id = powerUps.active ?? powerUps.held;
  b.classList.toggle('hidden', !id || mode !== 'route');
  b.classList.toggle('active', !!powerUps.active);
  if (!id) return;
  $('pu-icon').textContent = POWERUPS[id].icon;
  $('pu-label').textContent = powerUps.active ? `${powerUps.remainingS} s` : POWERUPS[id].name;
  b.title = POWERUPS[id].desc;
}
function renderDraft() {
  const eff = Math.min(0.5, draft + powerUps.extraDraft);
  $('draft-badge').classList.toggle('hidden', mode !== 'route' || eff < 0.02);
  $('draft-pct').textContent = `−${Math.round(eff * 100)} %`;
}
/** Ce qui change ma vitesse à watts égaux : vent et aspiration. Rien sur un tapis, où la bande décide. */
function airText() {
  if (!running || belt()) return '';
  const eff = mode === 'route' ? Math.min(0.5, draft + powerUps.extraDraft) : 0, kmh = Math.round(windNow.kmh / (hereAir ? ROAD_WIND : 1));
  return [kmh >= 1 ? `Vent ${kmh} km/h ${windLabel(windNow)}` : '', eff >= 0.02 ? `Aspiration −${Math.round(eff * 100)} %` : ''].filter(Boolean).join(' · ');
}

// ---- Segments ----
let segTracker: SegmentTracker | null = null;
let segPower = { sum: 0, n: 0 };
let draftS = 0;
let puUsed = 0;
function setupSegments() {
  if (!route) return;
  // en séance à plusieurs, le parcours est répété et la puissance imposée : pas de chrono
  segTracker = new SegmentTracker(groupWk ? [] : detectSegments(route), routeKey(route));
  renderSegList();
}
function renderSegList() {
  const ul = $('seg-list');
  ul.innerHTML = '';
  if (!segTracker || !segTracker.segs.length) { ul.innerHTML = '<li class="hint">Aucun segment détecté sur ce parcours.</li>'; return; }
  for (const sg of segTracker.segs) {
    const li = document.createElement('li');
    const pr = getPR(segTracker.rk, sg.id);
    const name = document.createElement('span');
    name.textContent = `${sg.kind === 'climb' ? 'Montée' : 'Sprint'} · ${sg.name} · km ${(sg.startM / 1000).toFixed(1).replace('.', ',')}${pr ? ` · record ${fmtTime(pr)}` : ''}`;
    const b = document.createElement('button');
    b.textContent = 'Classement';
    b.onclick = () => openBoard(sg.id, sg.name);
    li.append(name, b);
    ul.append(li);
  }
}
async function openBoard(segId: string, title: string) {
  if (!segTracker) return;
  $('board-title').textContent = title;
  const ol = $('board');
  ol.innerHTML = '<li><span>Chargement…</span></li>';
  $('board-sheet').classList.remove('hidden');
  try {
    const rows = await fetchBoard(segTracker.rk, segId);
    ol.innerHTML = rows.length ? '' : '<li><span>Personne n’a encore de temps ici. À toi !</span></li>';
    for (const r of rows) {
      const li = document.createElement('li');
      if (r.me) li.className = 'me';
      const n = document.createElement('span'); n.textContent = r.name;
      const t = document.createElement('b'); t.textContent = `${fmtTime(r.time)}${r.watts ? ` · ${r.watts} W` : ''}`;
      li.append(n, t);
      ol.append(li);
    }
  } catch (e) { ol.innerHTML = `<li><span>Classement indisponible (${(e as Error).message})</span></li>`; }
}
$('close-board').onclick = () => $('board-sheet').classList.add('hidden');
function tickSegments() {
  if (!segTracker) return;
  if (segTracker.current) { segPower.sum += live.powerW ?? 0; segPower.n++; }
  const res = segTracker.update(routeD, elapsed);
  if (res) {
    const watts = segPower.n ? segPower.sum / segPower.n : 0;
    segPower = { sum: 0, n: 0 };
    const delta = res.pr ? res.time - res.pr : 0;
    toast(res.isPR
      ? `${res.seg.name}<br>${fmtTime(res.time)} · ${res.pr ? `nouveau record (${delta} s)` : 'premier temps !'}`
      : `${res.seg.name}<br>${fmtTime(res.time)} · record ${fmtTime(res.pr!)} (+${delta} s)`, res.isPR);
    if (!route?.mine && !group.together && !belt()) submitEffort(segTracker.rk, res.seg.id, playerName(), res.time, watts).catch(() => {});
    renderSegList();
  }
  const el = $('seg-live');
  const cur = segTracker.current;
  el.classList.toggle('hidden', !cur || mode !== 'route');
  if (cur) {
    const t = elapsed - cur.startT;
    const pr = getPR(segTracker.rk, cur.seg.id);
    el.innerHTML = `<b>${cur.seg.name.split(' · ')[0]}</b> · ${fmtTime(t)} · reste ${Math.max(0, Math.round(cur.seg.endM - routeD))} m${pr ? ` · record ${fmtTime(pr)}` : ''}`;
  }
}

// ---- Progression ----
function applyKit() {
  scenery.setKit({ ...kitOf(loadProgress()), ...(trainer?.connected && belt() ? { run: true } : {}) });
}
function renderProgress() {
  const p = loadProgress();
  const lv = levelOf(p.xp);
  $('lvl').textContent = String(lv.level);
  $('xp-text').textContent = `${lv.cur} / ${lv.next} XP · ${Math.round(p.totalKm)} km au total`;
  $('xpbar').style.width = `${Math.round((lv.cur / lv.next) * 100)}%`;
  const bd = $('badges');
  bd.innerHTML = '';
  for (const b of BADGES) {
    const d = document.createElement('div');
    d.className = `badge${p.badges.includes(b.id) ? ' on' : ''}`;
    d.title = b.desc;
    d.innerHTML = `<span>${b.icon}</span>${b.name}`;
    bd.append(d);
  }
  $('badge-count').textContent = `${p.badges.length}/${BADGES.length}`;
}
$('close-summary').onclick = () => $('summary-sheet').classList.add('hidden');
void xpForLevel;

let lastSent = '';
function applyResistance() {
  const ht = trainer;
  if (!ht?.connected || calibrating || ht instanceof Treadmill || ht instanceof ManualBelt) return; // la vitesse de la bande ne suit jamais le parcours ; sa pente, voir beltSlope
  const base = smoothGrade(mode === 'route' ? routeGrade() : mode === 'free' ? feltGrade(freeGrade()) : mode === 'ftp' ? ftpSlope : slope);
  const rawTarget = currentErgTarget() ?? freeErgTarget();
  const target = rawTarget === undefined ? undefined : trainerTarget(antiSpiral(rawTarget));
  let key: string, send: () => Promise<unknown> | undefined;
  if (target !== undefined) {
    key = `p${target}`;
    send = () => ht.setTargetPower(target);
  } else {
    const cad = live.cadenceRpm ?? 0, vReal = (live.speedKmh ?? 0) / 3.6;
    const cda = mode === 'route' ? lastCda : baseCda();
    const env = envNow();
    if (gearUsed() && cad > 15 && vReal > 1.5) {
      // vitesses virtuelles : effort à la pédale du rapport choisi, à la vitesse qu'il donne
      // (revêtement, air et vent compris, la transmission perd ~2,5 %)
      const g = trainerGrade({ gradePct: base, vVirt: gearSpeed(gear, cad), vReal, massKg, cda, crr: env.crr, rho: env.rho, wind: env.wind }) / env.eta;
      key = `v${g.toFixed(1)}`;
      send = () => ht.setSimulation(Math.round(Math.max(-10, Math.min(20, g)) * 10) / 10, 0, 0, 0);
    } else {
      const g = Math.max(-10, Math.min(20, base));
      const cw = 0.5 * env.rho * cda; // ½ ρ CdA
      const w = Math.round(env.wind * 10) / 10;
      key = `g${g.toFixed(1)}c${cw.toFixed(2)}w${w}r${env.crr}`;
      send = () => ht.setSimulation(g, w, env.crr, cw);
    }
  }
  if (key === lastSent) return;
  lastSent = key;
  diag(`→ home trainer : ${key.startsWith('p') ? `ERG ${key.slice(1)} W` : key.startsWith('v') ? `pente équivalente (vitesses) ${key.slice(1)} %` : `simulation ${key}`}`);
  send()?.catch((e: Error) => { console.warn('Commande refusée', e); diag(`✗ commande refusée : ${e.message}`); });
}

/**
 * Pente envoyée au home trainer lissée à 1,5 %/s : un vrai changement de pente se sent en quelques mètres,
 * et un saut brutal fait patiner/claquer le frein. Les clics manuels (mode Pente) restent rapides.
 */
let gSmooth: number | undefined, gSmoothT = 0;
function smoothGrade(target: number) {
  const now = performance.now();
  const dt = Math.min(2, (now - gSmoothT) / 1000);
  gSmoothT = now;
  if (gSmooth === undefined || mode === 'slope') gSmooth = target;
  else gSmooth += Math.max(-3 * dt, Math.min(3 * dt, target - gSmooth)); // 3 %/s : un passage de 0 à 2 % prend < 0,7 s
  return Math.round(gSmooth * 10) / 10;
}

/**
 * Anti-spirale ERG : si la cadence s'effondre, un ERG classique durcit (même puissance à cadence plus basse
 * = plus de couple) jusqu'à bloquer les jambes. Sous 60 tr/min on allège la cible, puis on la rend
 * progressivement quand la cadence revient.
 */
let ergRelief = 1;
function antiSpiral(target: number) {
  if (isSim()) return target;
  const cad = live.cadenceRpm ?? 90;
  const want = cad >= 60 || cad === 0 && (live.powerW ?? 0) === 0 ? 1 : Math.max(0.4, (cad - 25) / 35);
  ergRelief = want < ergRelief ? want : Math.min(want, ergRelief + 0.05); // relâche tout de suite, reprend doucement
  if (ergRelief < 0.97) $('erg-relief').classList.remove('hidden'); else $('erg-relief').classList.add('hidden');
  return Math.round((target * ergRelief) / 5) * 5;
}
/** Correction de puissance (%) : on demande au home trainer la cible dans SON échelle. */
const powerOffset = () => Number(localStorage.getItem('powerOffset') ?? 0);
const trainerTarget = (w: number) => Math.round(w / (1 + powerOffset() / 100));
const corrected = (w: number) => Math.round(w * (1 + powerOffset() / 100));

/** En parcours ou en pente libre, l'ERG peut remplacer la simulation (choix « Mode du home trainer »). */
function freeErgTarget(): number | undefined {
  if (!(mode === 'route' || mode === 'slope') || trainerMode === 'sim') return undefined;
  if (trainerMode === 'erg') return ergTarget;
  // ERG + pente : la cible monte de 3 % par % de pente (et baisse en descente), avec un délai réglable
  const g = gradeHist[Math.max(0, gradeHist.length - 1 - climbDelay)] ?? 0;
  return Math.round(ergTarget * Math.max(0.5, Math.min(1.6, 1 + 0.03 * g)) / 5) * 5;
}

/** Pente envoyée au home trainer, atténuée selon la difficulté choisie (descentes écrêtées). */
let tickAt = performance.now();
/** Position estimée maintenant (la distance n'avance qu'une fois par seconde) : la pente part sans attendre. */
const routeDNow = () => (route ? Math.min(route.lengthM, routeD + (running ? virtSpeed * Math.min(1.2, (performance.now() - tickAt) / 1000) : 0)) : 0);
function routeGrade() {
  if (!route) return 0;
  return feltGrade(positionAt(route, routeDNow()).grade);
}
const feltGrade = (g: number) => Math.round(Math.max(-5, g * (difficulty / 100)) * 10) / 10;
/** Sortie libre : pente de la boucle dessinée à l'écran. Aucune puissance visée, même si le home trainer est réglé sur ERG. */
const freeLoop = virtualLoop();
const freeGrade = () => Math.round(gradeAt(freeLoop, distance % freeLoop.lengthM) * 10) / 10 + 0; // + 0 : jamais « -0,0 »

/** En sortie de groupe, tout le monde reste sur la même route : une autre séance ou un autre parcours ferait quitter les autres. */
function withGroup() {
  if (!group.live) return false;
  toast('Tu roules avec ton groupe. Pour faire autre chose, termine d’abord cette sortie.');
  showPage('ride');
  return true;
}

// ---- Onglets et réglages ----
document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) => {
  b.onclick = () => {
    if (b.dataset.mode !== 'route' && withGroup()) return;
    // « Test FTP » se choisit comme une séance, mais il lance le vrai test, qui mesure et calcule
    if (b.dataset.mode === 'workout' && isFtpTest(workout) && !startedAt) { selectMode('ftp'); return; }
    mode = b.dataset.mode as Mode;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.mode').forEach((m) => m.classList.toggle('hidden', m.id !== `mode-${mode}`));
    scenery.overlay.groundFrac = mode === 'ftp' ? 0.72 : mode === 'workout' || mode === 'route' ? 0.8 : 0.97;
    scenery.setRouteMode(mode === 'route');
    renderGear();
    renderPowerUp();
    renderDraft();
    requestAnimationFrame(() => { drawWorkout(); scenery.refresh(); });
    applyResistance();
    render();
  };
});

$('mode-erg').querySelectorAll<HTMLButtonElement>('[data-delta]').forEach((b) => {
  b.onclick = () => {
    ergTarget = Math.max(50, Math.min(2000, ergTarget + Number(b.dataset.delta)));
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
function fillWorkoutSelect(keep = select.value || workout.id) {
  const plan = [...select.querySelectorAll('option.plan-opt')];
  select.innerHTML = '';
  plan.forEach((o) => select.append(o));
  const group = (label: string, list: Workout[]) => {
    if (!list.length) return;
    const g = document.createElement('optgroup');
    g.label = label;
    for (const w of list) {
      const o = document.createElement('option');
      o.value = w.id;
      o.textContent = `${w.name} (${w.id === 'ftp-ramp' ? 'environ 20 min' : fmtTime(totalDuration(w))})`;
      g.append(o);
    }
    select.append(g);
  };
  group('Mes séances', loadCustom());
  group('Bibliothèque', WORKOUTS);
  if (select.querySelector(`option[value="${CSS.escape(keep)}"]`)) select.value = keep;
}
fillWorkoutSelect(WORKOUTS[0].id);
select.onchange = () => { planSessionKey = null; workout = findWorkout(select.value) ?? WORKOUTS[0]; drawWorkout(); render(); };

const ftpInput = $<HTMLInputElement>('ftp');
ftpInput.value = String(ftp);
function setFtp(v: number) {
  ftp = Math.max(50, Math.min(600, Math.round(v) || 200));
  ftpInput.value = String(ftp);
  $<HTMLInputElement>('ph-ftp').value = String(ftp);
  $<HTMLInputElement>('p-ftp').value = String(ftp);
  wkInfo();
  if (profile.ftp !== ftp) { profile.ftp = ftp; saveProfile(profile); }
  drawWorkout();
  applyResistance();
  render();
}
ftpInput.onchange = () => setFtp(Number(ftpInput.value));
// Champs FTP : en haut de Séances et dans le profil, toujours synchronisés
ftpInput.onfocus = () => ftpInput.select(); // taper remplace l'ancienne valeur, sans avoir à l'effacer
$('wk-ftp').onclick = () => { if (withGroup()) return; selectMode('ftp'); showPage('ride'); };
$<HTMLInputElement>('ph-ftp').onchange = (e) => setFtp(Number((e.target as HTMLInputElement).value));
setFtp(ftp);

// ---- Enregistrement ----
$('btn-start').onclick = async (e) => {
  // rien de branché : partir ferait tourner le chrono à 0 km/h, on demande d'abord avec quoi rouler
  if (e.isTrusted && !startedAt && !race && !trainer && !powerMeter?.connected && !hrStrap?.connected) { ready.open(false); return; }
  if (race?.state === 'grid') return; // le départ est donné par le compte à rebours
  if (race?.state === 'end') { showRaceEnd(); return; }
  waitPedal = false;
  if (!running && !startedAt) {
    startedAt = new Date().toISOString();
    samples = [];
    elapsed = 0;
    distance = 0;
    if (!halts.length || groupWk || mp.joined) routeD = 0; // en démo, on part du monument choisi
    joinD = routeD;
    virtSpeed = 0;
    sport = undefined;
    if (trainer instanceof Treadmill) trainer.follows = beltSlopeOn();
    energyKj = 0;
    virtEle = 200; laps = [0]; lapStep = -1;
    resetStats();
    powerUps.reset();
    resetBots();
    draftS = 0;
    puUsed = 0;
    setupSegments();
  }
  running = !running;
  startLabel();
  $<HTMLButtonElement>('btn-stop').disabled = false;
  if (running) wakeLock = await navigator.wakeLock?.request('screen').catch(() => null);
  else wakeLock?.release();
};
$('btn-start').addEventListener('click', () => { syncKeep(); keepAlive.state(running); });

// ---- Séance gardée en vie quand on change d'appli ----
const rideTitle = () => (mode === 'route' && route ? route.name : currentWk()?.w.name ?? 'Séance en cours');
const keepOn = () => localStorage.getItem('keepAlive') !== '0' && isAndroid;
// « pause » reçue alors qu'on est déjà en pause (écouteurs retirés, appel) : surtout ne pas repartir
const keepAlive = new KeepAlive((a) => { if (startedAt && running === (a === 'pause')) $('btn-start').click(); }, diag);
/** Utile dès que la télé ou le home trainer est branché, pas seulement une fois parti. */
function syncKeep() {
  // rien ne roule et l'appli est quittée depuis une demi-heure : on laisse le téléphone se reposer
  const left = !running && document.hidden && hiddenAt > 0 && Date.now() - hiddenAt > 30 * 60000;
  const need = keepOn() && !left && (!!startedAt || tv.paired || (trainer instanceof SteadyDevice && trainer.connected));
  if (need) keepAlive.start(startedAt ? rideTitle() : 'Prêt à rouler'); else if (keepAlive.on) keepAlive.stop();
}
document.addEventListener('click', () => setTimeout(syncKeep, 0));
every(2000, syncKeep);

/** « Prêt à rouler » : la sortie part au premier coup de pédale, une seule fois. */
let waitPedal = false, waitMode: Mode = 'free';
function startLabel() { $('btn-start').innerHTML = running ? `${ico('pause')} Pause` : startedAt ? 'Reprendre' : waitPedal ? (belt() ? 'Lance le tapis' : 'Pédale pour partir') : 'Démarrer'; }
startLabel();

// ---- Remise à zéro (sans enregistrer) et départ/pause automatiques ----
function resetRide() {
  running = false;
  endKeep();
  wakeLock?.release();
  groupWk = null; chapitre = null; endRaceMode(); scenery.setFriends(false);
  startedAt = ''; samples = []; elapsed = 0; distance = 0; routeD = 0; joinD = 0; virtSpeed = 0; energyKj = 0;
  resetStats(); powerUps.reset(); resetBots(); draftS = 0; puUsed = 0;
  if (route) scenery.update(0); else scenery.freeRide(0);
  startLabel();
  $<HTMLButtonElement>('btn-stop').disabled = true;
  render();
}
$('btn-reset').onclick = () => { if (!running && confirm('Effacer cette sortie sans l’enregistrer ?')) { group.endRide(); resetRide(); $('menu-sheet').classList.add('hidden'); } };
const floating = new FloatingWindow(() => {
  const p3 = power3(), pct = p3 === undefined ? -1 : (p3 / ftp) * 100;
  const zone = [55, 75, 90, 105, 120].findIndex((v) => pct < v);
  const k = tvLines();
  return {
    power: p3 === undefined ? '--' : String(p3), color: pct < 0 ? '#c0c7cc' : ['#c3cad1', '#4b9bff', '#3ad07a', '#f2d02c', '#ff8a2b', '#ff4d55'][zone < 0 ? 5 : zone],
    time: fmtTime(elapsed), line: k.big ?? k.line ?? '', paused: !running && !!startedAt,
    cells: [[live.cadenceRpm === undefined ? '--' : String(Math.round(live.cadenceRpm)), 'tr/min'], [live.heartRate === undefined ? '--' : String(live.heartRate), 'bpm'], [(virtSpeed * 3.6).toFixed(1).replace('.', ','), 'km/h']],
  };
}, () => renderKeep());
function endKeep() { void floating.close(); void clearDraft().catch(() => {}); }
function renderKeep() {
  $('btn-keep').classList.toggle('hidden', !isAndroid);
  $('btn-keep').querySelector('em')!.textContent = keepOn() ? 'Oui' : 'Non';
  $('btn-float').classList.toggle('hidden', !FloatingWindow.available);
  $('btn-float').querySelector('em')!.textContent = floating.open ? 'Ouverte' : 'Ouvrir';
}
$('btn-keep').onclick = () => {
  localStorage.setItem('keepAlive', keepOn() ? '0' : '1');
  syncKeep();
  renderKeep();
};
$('btn-float').onclick = () => {
  void floating.toggle().then(() => $('menu-sheet').classList.add('hidden')).catch((e: Error) => { diag(`✗ fenêtre flottante : ${e.message}`); toast('Fenêtre flottante refusée par ce navigateur.'); });
};
renderKeep();

/** Rebranche tout ce que le téléphone a pu couper. */
function reviveDevices() {
  if (trainer instanceof SteadyDevice) void trainer.check();
  void powerMeter?.check();
  void hrStrap?.check();
}
onWake((s) => {
  diag(`Appli endormie par le téléphone pendant ${s} s`);
  reviveDevices();
  void refreshNet();
  if (running) toast(`Le téléphone a endormi l’appli pendant ${s < 90 ? `${s} s` : `${Math.round(s / 60)} min`}. Ta séance reprend où elle en était.${FloatingWindow.available ? '<br><small>Pour l’éviter : menu « … » › Fenêtre flottante, avant de changer d’appli.</small>' : ''}`);
});
// liaison en apparence ouverte mais muette : on vérifie que le home trainer répond, au plus toutes les 15 s
let checkedAt = 0;
every(2000, () => {
  const now = Date.now();
  if (!running || !(trainer instanceof SteadyDevice) || !trainer.connected || now - dataAt < 10000 || now - checkedAt < 15000) return;
  checkedAt = now;
  void trainer.check();
});
// décor introuvable ou image perdue : on répare si possible, sinon on le dit, jamais d'écran noir muet
scenery.onWorldError = (e) => {
  $('scene-err').classList.toggle('hidden', !e);
  if (!e) return;
  diag(`✗ Décor 3D : ${e.message}`);
  $('scene-why').textContent = e.message.replace(/https?:\S*\//, '').slice(0, 110);
  void reloadIfStale(() => !running && !startedAt && !mp.joined);
};
scenery.onNote = (t) => diag(`✗ ${t}`);
$('scene-reload').onclick = () => { keepDraft(); location.reload(); };
// le monde 3D se charge dès l'accueil : prêt plus vite, et une version périmée se voit avant de partir
setTimeout(() => { import('./world3d').catch(() => reloadIfStale(() => !running && !startedAt && !mp.joined)); }, 1500);
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); keepDraft(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  if (away > 5000) reviveDevices();
  // rien en cours : on en profite pour prendre la dernière version
  if (away > 10 * 60000 && !startedAt && !trainer?.connected && !mp.joined && currentPage === 'home') void newVersion().then((n) => { if (n && !startedAt) location.reload(); });
});

// ---- Copie de secours de la séance ----
function keepDraft() {
  if (!startedAt || elapsed < 20) return;
  const d: Draft = {
    at: Date.now(), startedAt, mode, samples: samples.slice(), elapsed, distance, routeD, joinD, energyKj, virtEle, laps, lapStep, stats: { ...st },
    route: mode === 'route' ? route : undefined, workoutId: mode === 'workout' ? workout.id : undefined, planSessionKey, sport,
  };
  void saveDraft(d).catch((e: Error) => diag(`✗ copie de secours : ${e.message}`));
}
every(10000, () => { if (running) keepDraft(); });
addEventListener('pagehide', keepDraft);
document.addEventListener('freeze', keepDraft);

async function restoreDraft(d: Draft) {
  if (d.route) {
    $('minimap').classList.toggle('hidden', !!d.route.imaginary);
    selectMode('route');
    await useRoute(d.route);
  } else {
    const w = d.workoutId ? findWorkout(d.workoutId) : undefined;
    if (w) { workout = w; $<HTMLSelectElement>('workout-select').value = w.id; }
    selectMode(w ? 'workout' : d.mode === 'slope' || d.mode === 'erg' ? d.mode : 'free');
  }
  ({ startedAt, samples, elapsed, distance, routeD, joinD, energyKj, virtEle, laps, lapStep, planSessionKey, sport } = d);
  Object.assign(st, d.stats);
  virtSpeed = 0;
  for (const b of bots) b.d += routeD;
  if (d.route) scenery.update(routeD); else scenery.freeRide(distance);
  startLabel();
  $<HTMLButtonElement>('btn-stop').disabled = false;
  render();
}
setTimeout(() => void findDraft().then((d) => {
  if (!d || startedAt) return;
  const close = () => $('draft-sheet').classList.add('hidden');
  $('draft-info').textContent = `${d.route?.name ?? 'Sortie libre'} · ${fmtTime(d.elapsed)} · ${(d.distance / 1000).toFixed(1).replace('.', ',')} km`;
  $('draft-go').onclick = async () => { close(); if (withGroup()) return; await restoreDraft(d); showPage('ride'); if (!trainer?.connected) $('devices').classList.remove('hidden'); };
  $('draft-save').onclick = async () => { close(); if (withGroup()) return; await restoreDraft(d); $('btn-stop').click(); };
  $('draft-del').onclick = () => { if (confirm('Supprimer cette séance interrompue ?')) { close(); void clearDraft(); } };
  $('draft-sheet').classList.remove('hidden');
}).catch(() => {}), 800);

let autoStart = localStorage.getItem('autoStart') === '1';
let activeS = 0, idleS = 0;
/** Pause ou fin demandée pendant qu'on pédale : pas de départ automatique tant qu'on n'a pas cessé de pédaler. */
let restFirst = false, wasRunning = false;
function renderAuto() {
  $('btn-auto').querySelector('em')!.textContent = autoStart ? 'Oui' : 'Non';
  $('btn-auto').classList.toggle('on', autoStart);
  $<HTMLButtonElement>('btn-reset').disabled = running || !startedAt;
}
$('btn-auto').onclick = () => { autoStart = !autoStart; localStorage.setItem('autoStart', autoStart ? '1' : '0'); renderAuto(); };
every(1000, () => {
  renderAuto();
  if (wasRunning && !running) restFirst = true;
  wasRunning = running;
  if (waitPedal && (currentPage !== 'ride' || mode !== waitMode || startedAt || isSim())) { waitPedal = false; startLabel(); } // parti faire autre chose
  if (!trainer?.connected || isSim() || trainer instanceof ManualBelt) { activeS = idleS = 0; return; } // le pilote simulé, lui, obéit aux boutons
  const pedaling = trainer instanceof Treadmill ? trainer.moving : (live.powerW ?? 0) > 25 || (live.cadenceRpm ?? 0) > 20;
  if (waitPedal && pedaling) { $('btn-start').click(); return; }
  if (!autoStart) return;
  activeS = pedaling ? activeS + 1 : 0;
  idleS = pedaling ? 0 : idleS + 1;
  if (idleS >= 2) restFirst = false;
  if (!running && !restFirst && activeS >= 2) $('btn-start').click(); // on repart dès 2 s de pédalage
  if (running && idleS >= 5) $('btn-start').click(); // pause après 5 s sans pédaler
});
renderAuto();

let lastRide: Ride | undefined;
$('sum-fit').onclick = () => { if (lastRide) import('./fit').then((m) => m.shareOrDownloadFit(lastRide!)).catch((e) => alert(`Export impossible : ${e.message}`)); };
$('btn-stop').onclick = $('menu-stop').onclick = () => {
  $('menu-sheet').classList.add('hidden');
  if (running) askStop(); else void stopRide();
};
/**
 * « Terminer ? » : la sortie se met en pause pendant la question.
 * `menus` propose de laisser rouler et de sortir de l'écran, `solo` de quitter le groupe sans terminer, `then` suit la fin.
 */
function askStop(o: { menus?: () => void; solo?: () => void; then?: () => void } = {}) {
  const was = running, sheet = $('stop-sheet');
  if (was) $('btn-start').click();
  const close = (resume: boolean) => { sheet.classList.add('hidden'); if (resume && was && !running && startedAt) $('btn-start').click(); };
  $('stop-title').textContent = o.solo ? 'Quitter le groupe ?' : 'Terminer la séance ?';
  $('stop-info').textContent = `${fmtTime(elapsed)} · ${(distance / 1000).toFixed(2).replace('.', ',')} km`;
  $('stop-yes').onclick = () => { close(false); void stopRide().then(o.then); };
  $('stop-no').textContent = o.solo ? 'Rester dans le groupe' : was ? 'Continuer à rouler' : 'Revenir';
  $('stop-no').onclick = () => close(true);
  $('stop-other').classList.toggle('hidden', !o.menus && !o.solo);
  $('stop-other').textContent = o.solo ? 'Quitter le groupe et continuer seul' : was ? 'Laisser rouler et voir les menus' : 'Rester en pause et voir les menus';
  $('stop-other').onclick = () => { close(true); (o.solo ?? o.menus)?.(); };
  sheet.onclick = (e) => { if (e.target === sheet) close(true); };
  sheet.classList.remove('hidden');
}
/** `quiet` : enregistre sans montrer le bilan (une autre sortie commence aussitôt). */
async function stopRide(quiet = false) {
  running = false;
  // test FTP en cours : il finit avec la sortie, sinon le suivant reprendrait ses mesures
  if (ftpTest && !ftpTest.done) { if (mode === 'ftp') finishFtpTest(); else { ftpTest = null; ftView('setup'); } }
  void floating.close();
  wakeLock?.release();
  if (samples.length > 10) {
    const powers = samples.map((s) => s.power ?? 0);
    lastRide = {
      startedAt,
      name: mode === 'ftp' && ftpTest ? `Test FTP — ${TESTS[ftpTest.type].name}${ftpTest.result ? ` : ${ftpTest.result} W` : ''}` : mode === 'workout' ? workout.name : groupWk ? `${groupWk.w.name}, à plusieurs` : chapitre && mode === 'route' ? chapitre.w.name : race ? race.name : mode === 'route' && route ? route.name : sport ? 'Course sur tapis' : 'Sortie libre',
      durationS: elapsed,
      distanceM: Math.round(distance),
      avgPower: Math.round(powers.reduce((a, b) => a + b, 0) / powers.length),
      samples,
      laps: [...new Set(laps)].sort((a, b) => a - b),
      ftp,
      kcal: Math.round(energyKj),
      ...(sport ? { sport } : {}),
    };
    await saveRide(lastRide);
    void lireHisto();
    void clearDraft().catch(() => {}); // enregistrée pour de bon
    const versIcu = !!icuCfg.apiKey && localStorage.getItem('icuAuto') === '1', versStrava = stravaLinked() && loadStrava().auto && elapsed >= 60;
    const envoi = (versIcu || versStrava) && cEstMoi(versIcu ? 'Intervals.icu' : 'Strava');
    if (versIcu && envoi) {
      const r = lastRide;
      import('./fit').then((m) => icuUpload(icuCfg, m.rideToFit(r), `${r.name}.fit`))
        .then(() => { toast('Sortie envoyée sur Intervals.icu'); diag('Sortie envoyée sur Intervals.icu'); })
        .catch((e: Error) => { toast(`Intervals.icu : envoi impossible (${e.message})`); diag(`✗ Intervals.icu : ${e.message}`); });
    }
    if (versStrava && envoi) void sendStrava(lastRide);
  } else { lastRide = undefined; void clearDraft().catch(() => {}); }
  renderStravaRide();
  $('sum-fit').classList.toggle('hidden', !lastRide);
  const planDone = !!planSessionKey && (mode === 'ftp' ? isFtpTest(workout) && !!ftpTest?.result : mode === 'workout' && elapsed >= totalDuration(workout) * 0.8);
  if (elapsed >= 60) {
    let climb = 0;
    for (let i = 1; i < samples.length; i++) climb += Math.max(0, (samples[i].ele ?? 0) - (samples[i - 1].ele ?? 0));
    const rw = awardRide({
      durationS: elapsed, distanceM: distance, kj: energyKj, climbM: climb, draftS, powerUpsUsed: puUsed,
      segmentPRs: segTracker?.prs ?? 0, segmentsDone: segTracker?.done ?? 0,
      ftpTest: mode === 'ftp' && !!ftpTest?.result, planSession: planDone, route: mode === 'route',
    });
    const lv = levelOf(loadProgress().xp);
    $('sum-body').innerHTML = `<div class="sum-xp">+${rw.xp} XP</div>
      <p class="sum-line">${rw.levelAfter > rw.levelBefore ? `<b>Niveau ${rw.levelAfter} atteint !</b>` : `Niveau ${lv.level} · encore ${lv.next - lv.cur} XP pour le suivant`}</p>
      <p class="sum-line hint">${fmtTime(elapsed)} · ${(distance / 1000).toFixed(1).replace('.', ',')} km · ${Math.round(energyKj)} ${sport ? 'kcal' : 'kJ'}${segTracker?.done ? ` · ${segTracker.done} segment(s)` : ''}</p>
      ${rw.newBadges.length ? `<div class="sum-badges">${rw.newBadges.map((b) => `<div class="badge on"><span>${b.icon}</span>${b.name}</div>`).join('')}</div>` : ''}
      ${rw.unlocked.length ? `<p class="sum-line">Débloqué : ${rw.unlocked.join(', ')} (dans ton profil)</p>` : ''}`;
    $('sum-report').innerHTML = '';
    if (lastRide) {
      const r = lastRide;
      listRides().then((all) => { $('sum-report').innerHTML = rideReport(r, all); drawReports($('sum-report'), r); });
    }
    if (!quiet) $('summary-sheet').classList.remove('hidden');
    renderProgress();
  }
  $('sum-feel').innerHTML = '';
  if (planSessionKey && !quiet && mode === 'workout' && elapsed >= 60) askFeel(planSessionKey, Math.min(100, Math.round((elapsed / totalDuration(workout)) * 100)), workout.id.endsWith('~douce'));
  if (planDone && planSessionKey) {
    const prog = loadPlanProgress();
    if (prog && !prog.done.includes(planSessionKey)) { prog.done.push(planSessionKey); savePlanProgress(prog); }
    planSessionKey = null;
    renderPlan();
  }
  startedAt = '';
  const chapFait = !quiet && mode === 'route' && !!chapitre && elapsed >= totalDuration(chapitre.w) * 0.9 ? { c: chapitre.c, issue: chapitre.duel?.issue } : null;
  groupWk = null; chapitre = null; endRaceMode(); scenery.setFriends(false);
  group.endRide();
  startLabel();
  $<HTMLButtonElement>('btn-stop').disabled = true;
  if (trainer instanceof ManualBelt) trainer.rest();
  if (trainer instanceof SimulatedTrainer) { trainer.calm(); powerHist.length = 0; Object.assign(live, { powerW: 0, cadenceRpm: 0 }); }
  if (mode !== 'ftp') { // le test FTP garde son résultat à l'écran
    const kept = !!lastRide, short = elapsed < 60;
    resetRide(); // plus de watts ni de vitesse figés d'une sortie finie
    if (!quiet) {
      if (currentPage === 'ride') showPage('home');
      if (short) toast(kept ? 'Séance terminée et enregistrée.' : 'Séance terminée.');
    }
  }
  renderHistory();
  if (chapFait) finChapitre(chapFait.c, chapFait.issue);
}

let lastCda = 0.32;
let lastAutoShift = 0;
/** Pente ressentie actuelle (route, pente simulée ou test FTP libre). */
function currentGrade() {
  return mode === 'route' && route ? positionAt(route, routeD).grade : mode === 'free' ? freeGrade() : mode === 'slope' ? slope
    : mode === 'ftp' && ftpTest && !ftpTest.done && currentErgTarget() === undefined ? ftpSlope : 0;
}
const isSim = () => trainer instanceof SimulatedTrainer;

/**
 * Avance d'une seconde la vitesse virtuelle et renvoie la distance parcourue.
 * Quand on pédale, c'est le rapport engagé × la cadence qui fixe la vitesse, comme sur un vrai vélo ;
 * si l'on pédale moins vite que la roue (descente, arrêt de pédalage), on est en roue libre.
 * Le pilote automatique du mode simulation, lui, pédale une puissance : sa cadence découle du rapport.
 */
function advanceVirtual(grade: number, cda: number, mass: number) {
  if (belt()) return (virtSpeed = (live.speedKmh ?? 0) / 3.6); // un mètre de bande fait un mètre de route
  const env = envNow();
  const rider = { massKg: mass, cda, crr: env.crr, rho: env.rho, wind: env.wind, eta: env.eta };
  const auto = trainer instanceof SimulatedTrainer && trainer.simMode === 'auto';
  let dist = 0;
  // À l'arrêt sans pédaler, on garde les freins : personne ne part tout seul parce que la route descend ou que le vent pousse.
  if (virtSpeed < 0.3 && (live.powerW ?? 0) < 5) { virtSpeed = 0; if (isSim() && !gearUsed()) live.cadenceRpm = 0; return 0; }
  // C'est la puissance MESURÉE (home trainer ou capteur de puissance) qui fait avancer le cycliste :
  // le rapport engagé change l'effort demandé au home trainer, donc la puissance, donc la vitesse.
  // Sans pédaler, roue libre : la pente, le roulement et l'air ralentissent ou accélèrent la roue.
  for (let i = 0; i < 4; i++) {
    virtSpeed = stepSpeed(virtSpeed, live.powerW ?? 0, grade, rider, 0.25);
    dist += virtSpeed * 0.25;
  }
  if (isSim() && !gearUsed()) live.cadenceRpm = simCadence();
  if (auto && gearUsed()) {
    // cadence du pilote automatique selon le rapport engagé
    live.cadenceRpm = (live.powerW ?? 0) < 10 ? 0 : Math.min(130, Math.round((virtSpeed * 60) / gearDevelopment(gear)));
    // le pilote change de vitesse comme un cycliste : il garde une cadence de 80 à 95 tr/min
    const c = live.cadenceRpm;
    if (c > 0 && elapsed - lastAutoShift >= 2) {
      if (c < 78) {
        if (gear.rear > 0) { lastAutoShift = elapsed; shift(-1); }
        else if (gear.front === 1) { lastAutoShift = elapsed; gear = { front: 0, rear: Math.min(CASSETTE.length - 1, 5) }; afterShift(); }
      } else if (c > 98) {
        if (gear.front === 0 && gear.rear >= 7) { lastAutoShift = elapsed; gear = { front: 1, rear: 3 }; afterShift(); }
        else if (gear.rear < CASSETTE.length - 1) { lastAutoShift = elapsed; shift(1); }
      }
    }
  }
  if (trainer instanceof SimulatedTrainer && trainer.simMode === 'manual' && gearUsed()) {
    // simulation manuelle : la puissance découle de la cadence, du rapport et de la pente
    const v = gearSpeed(gear, trainer.manualCadence);
    // un gros braquet en pleine côte demanderait 1500 W : personne ne tient cette cadence, l'effort est plafonné
    trainer.manualPower = Math.max(0, Math.min(Math.round((SIM_HARD_PCT / 100) * ftp), Math.round((roadForce(v, grade, mass, cda, env.crr, env.rho, env.wind) * v) / env.eta)));
  }
  return dist;
}

// la résistance est recalculée 4 fois par seconde (une commande n'est envoyée que si elle change de 0,1 %)
every(250, () => { if (running && (mode === 'free' || mode === 'route' || mode === 'slope')) applyResistance(); });
function simTick() {
  if (!running) return;
  tickAt = performance.now();
  elapsed += 1;
  const b = belt();
  if (b) sport = 'run';
  energyKj += b ? runKcal(live.speedKmh ?? 0, b instanceof Treadmill ? b.incline : 0, profile.weightKg) : (live.powerW ?? 0) / 1000; // 1 kJ au vélo ≈ 1 kcal
  tickFtpTest();
  gradeHist.push(currentGrade());
  if (gradeHist.length > 60) gradeHist.shift();
  let pos: ReturnType<typeof positionAt> | undefined;
  tickPush();
  if (mode === 'route' && route) {
    // Vitesse virtuelle calculée à partir de la puissance et de la vraie pente du parcours.
    const realGrade = positionAt(route, routeD).grade;
    const passes: { id: string; name: string; from: number; to: number; me: boolean }[] = [];
    // ils restent avec moi, à mon effort ; en course, le dernier kilomètre se joue à la pédale
    const finale = !!race && routeD > route.lengthM - FINALE_M;
    packPct = belt() ? 0.65 : packEffort(packPct, live.powerW ?? 0, ftp);
    const jumped = Math.abs(routeD - botsAt) > 60; // j'ai changé d'endroit d'un coup (monument choisi)
    botsAt = routeD;
    for (const b of bots) {
      if (b.id === BOSS_ID) continue; // sa place dépend de la mienne : voir tickBoss
      const g = positionAt(route, b.d).grade;
      const np = nextPrime(b.d);
      const ahead = [...bots.filter((x) => x !== b).map((x) => ({ d: x.d, v: x.v })), { d: routeD, v: virtSpeed }, ...mp.active().map((o) => ({ d: o.d, v: o.speed / 3.6 }))];
      const front = ahead.filter((x) => x.d > b.d + 0.3).sort((x, y) => x.d - y.d)[0];
      const followed = ahead.some((x) => x.d < b.d && x.d > b.d - 8);
      const bd0 = draftFactor(ahead.map((x) => x.d - b.d));
      const bp = positionAt(route, b.d);
      // même vent pour tout le monde, chacun selon le cap de la route là où il est
      const env0 = { crr: phys.crr ?? crrOf(profile), rho: rhoAt(bp.ele, airTemp()), wind: windAt(windUsed(), elapsed, bp.heading).head / 3.6 };
      const isHare = b.id === HARE_ID;
      const loss = isHare ? 0 : tire(b, (b.wkg * profile.weightKg) / ftp, push);
      const watts = isHare ? hare.wkg * profile.weightKg : botWatts(b, {
        massKg: profile.weightKg, effort: finale ? 1 : b.cracked ? Math.min(packPct, 0.8) : packPct, grade: g, t: elapsed, toPrime: np ? { kind: np.kind, m: np.atM - b.d } : null,
        // au sprint final on ne reste plus dans les roues : chacun à son vrai niveau
        wheel: front && !finale ? { gapM: front.d - b.d, v: front.v } : null, followed: followed && !finale,
        powerFor: (v) => (roadForce(v, g, massKg, baseCda() * (1 - bd0), env0.crr, env0.rho, env0.wind) * v + massKg * (v - b.v) * 0.5 * v) / 0.975,
      });
      b.watts = watts;
      const from = b.d, v0 = b.v;
      // ils s'abritent aussi : un peloton roule plus vite qu'un coureur seul, une attaque en solo coûte cher
      // le lièvre, lui, tient ses watts sans jamais prendre de roue, et peut m'attendre
      const pace = isHare && hare.waits ? harePace(b.d - routeD) : 1;
      b.pace = pace;
      const bd = isHare ? 0 : draftFactor([...bots.filter((x) => x !== b).map((x) => x.d), routeD, ...mp.active().map((o) => o.d)].map((d) => d - b.d));
      for (let i = 0; i < 4; i++) {
        b.v = stepSpeed(b.v, watts, g, { massKg, cda: baseCda() * (1 - bd), ...env0 }, 0.25);
        if (isHare || finale) b.d = Math.min(route.lengthM, b.d + b.v * pace * 0.25);
      }
      if (!isHare && !finale) {
        const strong = b.wkgRel > 1.05 && g > 3, attack = !!b.attackUntil && elapsed < b.attackUntil;
        const sprint = !!np && np.atM - b.d < (np.kind === 'sprint' ? 250 : 400);
        // distancé, il ne redevient un coureur du peloton qu'une fois revenu
        b.v = b.cracked ? crackedSpeed(b.v, v0, virtSpeed, loss) : stayWithMe(b, v0, b.d - routeD, virtSpeed, strong || attack || sprint ? 20 : 0);
        b.d = Math.min(route.lengthM, jumped ? Math.max(0, routeD + b.slot) : b.d + b.v);
      }
      if (race && !race.done.has(b.id) && b.d >= route.lengthM) race.done.set(b.id, crossTime(from, b.v, route.lengthM, elapsed));
      if (!isHare) passes.push({ id: b.id, name: b.name, from, to: b.d, me: false });
    }
    const myFrom = routeD;
    const gaps = [...mp.active().map((o) => o.d), ...bots.map((b) => b.d)].map((d) => d - routeD);
    draft = draftFactor(gaps);
    powerUps.tick();
    const cda = baseCda() * (1 - Math.min(0.5, draft + powerUps.extraDraft)) * powerUps.cdaFactor;
    lastCda = cda;
    // « rester groupés » : ma progression s'adapte à l'écart avec le groupe, jamais ma puissance ni ma résistance
    const pack = group.together ? mp.active().filter((o) => o.speed > 3) : [];
    const keep = pack.length && virtSpeed > 0.8 ? togetherFactor(pack.reduce((a, o) => a + o.d, 0) / pack.length - routeD) : 1;
    routeD = Math.min(route.lengthM, routeD + advanceVirtual(realGrade, cda, massKg * powerUps.massFactor) * keep);
    tickBoss();
    powerUps.onDistance(routeD);
    passes.push({ id: mp.id, name: 'Toi', from: myFrom, to: routeD, me: true });
    checkPrimes(passes);
    gapClock.record(mp.id, elapsed, routeD);
    for (const b of bots) gapClock.record(b.id, elapsed, b.d);
    for (const o of mp.active()) gapClock.record(o.id, elapsed, o.d);
    if (draft + powerUps.extraDraft > 0.05) draftS++;
    tickSegments();
    renderPowerUp();
    renderDraft();
    distance = routeD - joinD;
    pos = positionAt(route, routeD);
    scenery.update(routeD);
    if (mp.racing) mp.send(routeD, live.powerW ?? 0, virtSpeed * 3.6 * keep);
    if (routeD >= route.lengthM) {
      $('route-info').textContent = `Arrivée ! ${route.name} terminé`;
      $('btn-start').click();
      if (race) finishRace(crossTime(myFrom, virtSpeed, route.lengthM, elapsed));
    }
  } else {
    // Pente, test FTP, ERG, séance : même calcul que sur un parcours. La pente ressentie (currentGrade :
    // celle de la boucle en sortie libre, choisie en mode Pente, 0 en ERG/séance) entre dans la physique : m·g·sin θ freine en montée.
    lastCda = baseCda();
    distance += advanceVirtual(currentGrade(), lastCda, massKg);
    scenery.freeRide(distance);
    tickMates(1);
  }
  samples.push({
    lat: pos?.lat,
    lon: pos?.lon,
    ele: pos?.ele,
    t: elapsed,
    power: live.powerW,
    cadence: live.cadenceRpm,
    speed: virtSpeed * 3.6,
    hr: live.heartRate,
    distance: Math.round(distance),
  });
  if (!pos) virtEle += (virtSpeed * currentGrade()) / 100;
  // tours : un par bloc de séance, sinon tous les 5 km
  if (currentWk()) { const at = currentStep(); if (at && at.index !== lapStep) { if (lapStep >= 0) laps.push(elapsed); lapStep = at.index; } }
  else if (Math.floor(distance / 5000) > Math.floor((samples[samples.length - 2]?.distance ?? 0) / 5000)) laps.push(elapsed);
  if (!pos && samples.length) samples[samples.length - 1].ele = Math.round(virtEle * 10) / 10;
  tickStats(pos?.ele ?? virtEle, currentGrade());
  coachTick();
  if (currentWk() && !currentStep()) {
    $('wk-step').textContent = 'Séance terminée';
  }
  applyResistance();
  render();
}
/** Une seconde de séance par vraie seconde : les petits retards sont rattrapés, un vrai sommeil du téléphone ne compte pas. */
let clockAt = Date.now();
function rideClock() {
  const now = Date.now();
  if (!running) { clockAt = now; return; }
  const n = Math.floor((now - clockAt) / 1000);
  if (n < 0 || n > 8) { clockAt = now; return; }
  clockAt += n * 1000;
  if (!isSim()) {
    // plus de mesures depuis 4 s : on ne pédale plus, ou la liaison est coupée
    const at = powerMeter?.connected ? pmAt : dataAt;
    if (now - at > 4000 && belt()) live.speedKmh = 0; // tapis muet : on n'invente pas de distance
    else if (now - at > 4000 && (live.powerW || live.cadenceRpm)) { live.powerW = 0; live.cadenceRpm = 0; }
  }
  for (let i = 0; i < n && running; i++) simTick();
}
every(250, rideClock);

// ---- Affichage ----
function fmtTime(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

function render() {
  const p3 = power3();
  const run = !!belt();
  $('m-power').textContent = run ? pace(running ? virtSpeed * 3.6 : 0) : p3?.toString() ?? '--';
  const pct = p3 !== undefined ? (p3 / ftp) * 100 : -1;
  const zone = pct < 0 ? -1 : pct < 55 ? 0 : pct < 75 ? 1 : pct < 90 ? 2 : pct < 105 ? 3 : pct < 120 ? 4 : 5;
  const ZC = ['#c3cad1', '#4b9bff', '#3ad07a', '#f2d02c', '#ff8a2b', '#ff4d55'];
  document.querySelectorAll('#zones span').forEach((el, i) => el.classList.toggle('on', i === zone));
  $('m-power').style.color = zone >= 0 ? ZC[zone] : '';
  const g = currentGrade();
  $('hud-grade').textContent = g.toFixed(1).replace('.', ',');
  $('hud-met').classList.toggle('hidden', !here);
  if (here) $('hud-met').textContent = `${Math.round(here.tempC)} °C, ${weatherLabel(here)}`;
  if (windUsed().kmh > 0) {
    if (!running) envNow();
    $('hud-wind').classList.remove('hidden');
    $('hud-wind-arrow').style.transform = `rotate(${Math.round(Math.atan2(windNow.cross, windNow.head) * 180 / Math.PI) + 180}deg)`;
    $('hud-wind-txt').textContent = `${Math.round(windNow.kmh / (hereAir ? ROAD_WIND : 1))} km/h ${windLabel(windNow)}`;
  } else $('hud-wind').classList.add('hidden');
  const air = airText();
  $('air').textContent = air;
  $('air').classList.toggle('hidden', !air);
  const showProfile = mode === 'route' && !!route;
  $('grade-bar').classList.toggle('hidden', showProfile);
  $('hud-profile').classList.toggle('hidden', !showProfile);
  if (showProfile) drawHudProfile();
  $('hud-grade-bar').style.transform = `rotate(${-Math.max(-15, Math.min(15, g)) * 2}deg)`;
  $('m-cadence').textContent = live.cadenceRpm !== undefined ? Math.round(live.cadenceRpm).toString() : '--';
  // vitesse = celle du cycliste virtuel, calculée depuis la puissance (aussi en ERG, comme sur une route plate)
  const speed = running ? virtSpeed * 3.6 : 0; // en pause, on est arrêté
  scenery.setGrade(g);
  scenery.motion(running && (speed ?? 0) > 1 ? run ? Math.min(95, 50 + speed * 3) : live.cadenceRpm ?? 0 : 0, running ? speed ?? 0 : 0);
  $('m-speed').textContent = speed !== undefined ? speed.toFixed(1).replace('.', ',') : '--';
  if (mode === 'route' && route) {
    const p = positionAt(route, routeD);
    $('rt-grade').textContent = p.grade.toFixed(1).replace('.', ',');
    $('rt-left').textContent = ((route.lengthM - routeD) / 1000).toFixed(2).replace('.', ',');
    $('rt-ele').textContent = Math.round(p.ele).toString();
  }
  $('m-hr').textContent = live.heartRate?.toString() ?? '--';
  $('m-time').textContent = fmtTime(elapsed);
  if (mode === 'ftp') renderFtpTest();
  $('m-kcal').textContent = String(Math.round(energyKj));
  $('m-wkg').textContent = p3 !== undefined ? (p3 / profile.weightKg).toFixed(1).replace('.', ',') : '--';
  $('ride-title').textContent = mode === 'route' && route ? race?.name ?? route.name : mode === 'workout' ? workout.name : mode === 'ftp' ? 'Test FTP' : 'Sortie libre';
  drawPowerChart();
  renderDemo();
  $('m-dist').textContent = (distance / 1000).toFixed(2).replace('.', ',');
  $('m-avgspd').textContent = elapsed ? ((distance / elapsed) * 3.6).toFixed(1).replace('.', ',') : '0,0';
  $('m-climb').textContent = String(Math.round(st.climb));
  $('m-tss').textContent = String(tssOf());
  $('m-np').textContent = st.pN ? String(npOf()) : '--';
  const mm = (sum: number, n: number, max: number) => (n ? `moy ${Math.round(sum / n)} · max ${Math.round(max)}` : 'moy – · max –');
  $('mm-power').textContent = mm(st.pSum, st.pN, st.pMax);
  $('mm-hr').textContent = mm(st.hSum, st.hN, st.hMax);
  $('mm-cad').textContent = mm(st.cSum, st.cN, st.cMax);
  $('erg-target').textContent = String(ergTarget);
  $('slope-target').textContent = slope.toFixed(1).replace('.', ',');
  const wk = currentWk();
  $('mode-workout').classList.toggle('hidden', !wk);
  if (wk) {
    const at = stepAt(wk.w, wk.t);
    if (at) {
      $('wk-step').textContent = `${at.step.label} (${at.index + 1}/${wk.w.steps.length})`;
      $('wk-target').textContent = String(Math.round((at.pct / 100) * ftp));
      $('wk-remaining').textContent = fmtTime(at.remainingS);
    } else { $('wk-target').textContent = '--'; $('wk-remaining').textContent = '--'; }
    if ((groupWk || chapitre) && mode === 'route') drawWorkoutOn($<HTMLCanvasElement>('wk-chart'), wk.w, true, wk.t);
    else drawWorkout();
  }
}

/** Graphique de puissance en direct : 2 dernières minutes, barres colorées par zone, ligne de FTP. */
function drawPowerChart() {
  const c = $<HTMLCanvasElement>('power-chart');
  if (!c.clientWidth) return;
  const dpr = devicePixelRatio, w = (c.width = c.clientWidth * dpr), h = (c.height = c.clientHeight * dpr);
  const ctx = c.getContext('2d')!;
  const pts = samples.slice(-120).map((x) => x.power ?? 0);
  const top = Math.max(ftp * 1.5, ...pts) || 1;
  const bw = w / 120;
  const ZC = ['#9aa4ae', '#2b7de9', '#3ad07a', '#f2d02c', '#ff8a2b', '#e5484d'];
  pts.forEach((p, i) => {
    const pct = (p / ftp) * 100, z = pct < 55 ? 0 : pct < 75 ? 1 : pct < 90 ? 2 : pct < 105 ? 3 : pct < 120 ? 4 : 5;
    ctx.fillStyle = ZC[z];
    const bh = (p / top) * h;
    ctx.fillRect(w - (pts.length - i) * bw, h - bh, Math.max(1, bw - 0.5 * dpr), bh);
  });
  ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.setLineDash([4 * dpr, 3 * dpr]); ctx.lineWidth = dpr;
  const fy = h - (ftp / top) * h; ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(w, fy); ctx.stroke();
}

/** Mini-profil des 1,5 km à venir, coloré selon la pente. */
function drawHudProfile() {
  const c = $<HTMLCanvasElement>('hud-profile');
  if (!route || !c.clientWidth) return;
  const dpr = devicePixelRatio, w = (c.width = c.clientWidth * dpr), h = (c.height = c.clientHeight * dpr);
  const ctx = c.getContext('2d')!;
  const span = 1500, n = 30;
  const pts = Array.from({ length: n + 1 }, (_, i) => positionAt(route!, routeD + (i / n) * span));
  const eles = pts.map((p) => p.ele);
  const min = Math.min(...eles), max = Math.max(...eles, min + 15);
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const g = ((pts[i + 1].ele - pts[i].ele) / (span / n)) * 100;
    ctx.fillStyle = g > 8 ? '#e5484d' : g > 5 ? '#ff8a2b' : g > 2 ? '#f2d02c' : g > -1 ? '#3ad07a' : '#4b9bff';
    const x0 = (i / n) * w, x1 = ((i + 1) / n) * w + 1;
    const y = (e: number) => h - ((e - min) / (max - min)) * (h - 3);
    ctx.beginPath(); ctx.moveTo(x0, h); ctx.lineTo(x0, y(pts[i].ele)); ctx.lineTo(x1, y(pts[i + 1].ele)); ctx.lineTo(x1, h); ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 2 * dpr, h);
}

function drawWorkout() {
  for (const id of ['wk-chart', 'wk-preview']) drawWorkoutOn($<HTMLCanvasElement>(id));
  wkInfo();
}
/** Durée et TSS prévus d'une séance (à la FTP actuelle). */
function wkStats(w: Workout) {
  let tss = 0;
  for (const st of w.steps) {
    const ifq = (st.from * st.from + st.from * st.to + st.to * st.to) / 3 / 10000; // moyenne de IF² sur une rampe
    tss += (st.durationS * ifq * 100) / 3600;
  }
  const t = totalDuration(w);
  const kj = w.steps.reduce((a, st) => a + (st.durationS * ftp * (st.from + st.to)) / 200 / 1000, 0);
  return { t, tss: Math.round(tss), kj: Math.round(kj) };
}
function isFtpTest(w: Workout) { return w.id === 'ftp-ramp' || !!(w as GoalSession).test; }
function wkInfo() {
  const el = document.getElementById('wk-info');
  if (!el) return;
  // le test sert à trouver la FTP : ni champ à remplir, ni chiffres calculés avec elle
  const test = isFtpTest(workout);
  for (const id of ['wk-ftp-row', 'wk-edit-row', 'wk-ftp']) $(id).classList.toggle('hidden', test);
  $('ride-workout').querySelector('span')!.textContent = test ? 'Faire le test' : 'Rouler cette séance';
  if (test) { el.textContent = 'Rien à régler : ça commence facile, puis ça durcit un peu chaque minute. Quand tu n’en peux plus, tu t’arrêtes et l’appli te donne ta FTP. Compte environ 20 minutes.'; return; }
  const k = wkStats(workout);
  el.textContent = `${fmtTime(k.t)} · TSS prévu ≈ ${k.tss} · ${k.kj} kJ à FTP ${ftp} W`;
}
function drawWorkoutOn(c: HTMLCanvasElement, workout = currentWorkout(), cursor = true, at = elapsed) {
  if (!c.clientWidth) return;
  const w = (c.width = c.clientWidth * devicePixelRatio);
  const h = (c.height = c.clientHeight * devicePixelRatio);
  const ctx = c.getContext('2d')!;
  const total = totalDuration(workout);
  const max = Math.max(...workout.steps.map((s) => Math.max(s.from, s.to)), 120);
  ctx.clearRect(0, 0, w, h);
  let t = 0;
  for (const st of workout.steps) {
    const x0 = (t / total) * w, x1 = ((t + st.durationS) / total) * w;
    const y0 = h - (st.from / max) * h, y1 = h - (st.to / max) * h;
    const pct = (st.from + st.to) / 2;
    ctx.fillStyle = pct < 60 ? '#3a6ea5' : pct < 76 ? '#3ad07a' : pct < 91 ? '#f2d02c' : pct < 106 ? '#ff8a2b' : '#e5484d';
    ctx.beginPath();
    ctx.moveTo(x0, h); ctx.lineTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1, h); ctx.fill();
    t += st.durationS;
  }
  if (!cursor) return;
  const x = (Math.min(at, total) / total) * w;
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - devicePixelRatio, 0, 2 * devicePixelRatio, h);
}
function currentWorkout() { return workout; }

async function renderHistory() {
  const ul = $('history');
  const all = await listRides();
  const rides = [...all].reverse();
  ul.innerHTML = rides.length ? '' : '<li>Aucune sortie pour l’instant. Ta première sortie remplira la forme, les records et les zones.</li>';
  for (const r of rides.slice(0, 60)) {
    const li = document.createElement('li');
    const d = new Date(r.startedAt).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    li.innerHTML = `<span>${esc(r.name)}</span><span>${d} · ${fmtTime(r.durationS)} · ${(r.distanceM / 1000).toFixed(1).replace('.', ',')} km · ${r.sport ? `${pace((r.distanceM / r.durationS) * 3.6)} /km</span><span class="hl-tss">Course</span>` : `${r.avgPower} W</span><span class="hl-tss">TSS ${rideTss(r, ftp)}</span>`}`;
    li.onclick = () => openRide(r, all);
    ul.append(li);
  }
  // forme
  const series = pmc(all, ftp, 90);
  const last = series[series.length - 1];
  $('hi-ctl').textContent = String(Math.round(last.ctl));
  $('hi-atl').textContent = String(Math.round(last.atl));
  const tsb = Math.round(last.ctl - last.atl);
  $('hi-tsb').textContent = `${tsb > 0 ? '+' : ''}${tsb}`;
  // records
  const c90 = bestCurve(all, 90), cAll = bestCurve(all);
  const recent = (d?: string) => !!d && Date.now() - new Date(d).getTime() < 14 * 864e5;
  $('hi-records').innerHTML = RECORD_S.map((sec) => {
    const p = cAll.find((x) => x.s === sec)!;
    return `<div class="${recent(p.date) ? 'rec' : ''}"><i>${durLabel(sec)}</i><b>${p.w || '—'}</b><em>${p.w ? `${(p.w / profile.weightKg).toFixed(1).replace('.', ',')} W/kg` : ''}</em><em>${p.date ? new Date(p.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''}</em></div>`;
  }).join('');
  // FTP probable
  const est = ftpFromCurve(c90);
  const box = $('hi-ftp');
  box.classList.toggle('hidden', !(est.ftp > ftp * 1.02));
  if (est.ftp > ftp * 1.02) {
    box.innerHTML = `<p><b>Ta FTP a sans doute progressé :</b> environ <b>${est.ftp} W</b> (${est.from}, 90 derniers jours), contre ${ftp} W réglés.</p><button id="hi-ftp-go" class="big">Passer à ${est.ftp} W</button>`;
    $('hi-ftp-go').onclick = () => { setFtp(est.ftp); profile = { ...profile, ftp: est.ftp }; saveProfile(profile); localStorage.removeItem('ftpTodo'); toast(`FTP mise à jour : ${est.ftp} W`); renderHistory(); };
  }
  // zones sur 4 semaines
  const z = zoneTimes(all.filter((r) => Date.now() - new Date(r.startedAt).getTime() < 28 * 864e5), ftp);
  const zt = z.reduce((a, b) => a + b, 0) || 1;
  $('hi-zones').innerHTML = ZONES.map((zz, k) => `<div class="zrow"><span>${zz.name}</span><i><em style="--c:${zz.color};width:${(z[k] / zt) * 100}%"></em></i><span>${fmtMin(z[k] / 60)}</span></div>`).join('');
  requestAnimationFrame(() => {
    drawPmc($<HTMLCanvasElement>('hi-pmc'), series);
    drawCurve($<HTMLCanvasElement>('hi-curve'), [{ pts: cAll, color: '#4b9bff' }, { pts: c90, color: '#ffb340' }]);
    const vol = weeklyVolume(all, 12);
    drawBars($<HTMLCanvasElement>('hi-vol'), vol.map((v) => Math.round(v.h * 10) / 10), vol.map((v) => `${v.start.getDate()}/${v.start.getMonth() + 1}`), (v) => `${v}`);
  });
}

/** Bilan détaillé d'une sortie : chiffres, graphique, zones, records, comparaison. */
function rideReport(r: Ride, all: Ride[]) {
  const np = rideNp(r), f = r.ftp || ftp, ifv = np / f, tss = rideTss(r, ftp);
  const hrs = r.samples.map((x) => x.hr ?? 0).filter((v) => v > 0);
  const cads = r.samples.map((x) => x.cadence ?? 0).filter((v) => v > 0);
  let climb = 0;
  for (let i = 1; i < r.samples.length; i++) climb += Math.max(0, (r.samples[i].ele ?? 0) - (r.samples[i - 1].ele ?? 0));
  const spd = r.durationS ? (r.distanceM / r.durationS) * 3.6 : 0;
  const kpi = (l: string, v: string) => `<div><i>${l}</i><b>${v}</b></div>`;
  const z = zoneTimes([r], ftp), zt = z.reduce((a, b) => a + b, 0) || 1;
  const recs = newRecords(r, all.filter((x) => x !== r && x.id !== r.id));
  const run = r.sport === 'run';
  const prev = all.filter((x) => x.name === r.name && x.sport === r.sport && x.startedAt < r.startedAt).pop();
  const delta = (a: number, b: number, unit: string, better: 'up' | 'down' = 'up', dec = 0) => {
    const d = a - b;
    const good = better === 'up' ? d >= 0 : d <= 0;
    return `<b class="${Math.abs(d) < 10 ** -dec ? '' : good ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d.toFixed(dec)} ${unit}</b>`;
  };
  return `<div class="rep-head"><h3>${esc(r.name)}</h3><p class="hint">${new Date(r.startedAt).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p></div>
    ${(() => { const h = rideRamp(r); return h && `<p class="rep-cmp rep-ftp">${h}</p>`; })()}
    <div class="rep-kpis">${kpi('Durée', fmtTime(r.durationS))}${kpi('Distance', `${(r.distanceM / 1000).toFixed(1).replace('.', ',')} km`)}${kpi('Vitesse', `${spd.toFixed(1).replace('.', ',')} km/h`)}${kpi('D+', `${Math.round(climb)} m`)}
    ${run ? kpi('Allure', `${pace(spd)} /km`) : `${kpi('P. moy.', `${r.avgPower} W`)}${kpi('NP', `${np} W`)}${kpi('IF', ifv.toFixed(2).replace('.', ','))}${kpi('TSS', String(tss))}`}
    ${kpi('FC moy.', hrs.length ? `${Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length)}` : '—')}${kpi('FC max', hrs.length ? String(Math.max(...hrs)) : '—')}${kpi('Cadence', cads.length ? `${Math.round(cads.reduce((a, b) => a + b, 0) / cads.length)}` : '—')}${kpi('Énergie', `${r.kcal ?? Math.round((r.avgPower * r.durationS) / 1000)} ${run ? 'kcal' : 'kJ'}`)}</div>
    ${run ? '' : `<canvas class="rep-chart" data-ride="1"></canvas>
    <div class="legend"><span style="--c:#2b8cff">Puissance (couleur = zone)</span><span style="--c:#ff4d6d">FC</span><span style="--c:#ffffff33">Relief</span></div>
    <div class="rep-sec">Temps par zone</div>
    <div class="rep-zones">${ZONES.map((zz, k) => z[k] ? `<div class="zrow"><span>${zz.name}</span><i><em style="--c:${zz.color};width:${(z[k] / zt) * 100}%"></em></i><span>${fmtMin(z[k] / 60)}</span></div>` : '').join('')}</div>
    <div class="rep-sec">Meilleurs efforts</div>
    <div class="rep-recs">${recs.filter((x) => x.w > 0).map((x) => `<span class="${x.all ? 'all' : x.d90 ? 'd90' : ''}">${durLabel(x.s)} : <b>${x.w} W</b></span>`).join('') || '<span>Sortie trop courte</span>'}</div>`}
    ${recs.some((x) => x.all) ? '<p class="hint">En jaune : record absolu.</p>' : recs.some((x) => x.d90) ? '' : ''}
    ${prev ? `<div class="rep-cmp">Par rapport à la dernière fois (${new Date(prev.startedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}) : temps ${delta(r.durationS / 60, prev.durationS / 60, 'min', 'down', 1)}${run ? '' : `, puissance ${delta(r.avgPower, prev.avgPower, 'W')}`}, vitesse ${delta(spd, prev.durationS ? (prev.distanceM / prev.durationS) * 3.6 : 0, 'km/h', 'up', 1)}</div>` : ''}`;
}
function drawReports(root: HTMLElement, r: Ride) {
  requestAnimationFrame(() => root.querySelectorAll<HTMLCanvasElement>('canvas[data-ride]').forEach((c) => drawRide(c, r, ftp)));
}
let openedRide: Ride | null = null;
function openRide(r: Ride, all: Ride[]) {
  openedRide = r;
  renderStravaRide();
  $('ride-body').innerHTML = rideReport(r, all);
  $('ride-sheet').classList.remove('hidden');
  drawReports($('ride-body'), r);
}
$('close-ride').onclick = () => $('ride-sheet').classList.add('hidden');
$('ride-sheet').onclick = (e) => { if (e.target === $('ride-sheet')) $('ride-sheet').classList.add('hidden'); };
$('ride-fit').onclick = () => { const r = openedRide; if (r) import('./fit').then((m) => m.shareOrDownloadFit(r)).catch((e) => alert(`Export impossible : ${e.message}`)); };
$('ride-del').onclick = async () => { const r = openedRide; if (r && confirm('Supprimer cette sortie ?')) { await deleteRide(r.id!); $('ride-sheet').classList.add('hidden'); renderHistory(); } };

// ---- Parcours ----
// ---- Profil ----
const P = {
  weight: $<HTMLInputElement>('p-weight'), bike: $<HTMLInputElement>('p-bike'), height: $<HTMLInputElement>('p-height'),
  age: $<HTMLInputElement>('p-age'), sex: $<HTMLSelectElement>('p-sex'), ftp: $<HTMLInputElement>('p-ftp'),
  hrmax: $<HTMLInputElement>('p-hrmax'), hrrest: $<HTMLInputElement>('p-hrrest'),
};
function fillProfileForm() {
  P.weight.value = String(profile.weightKg); P.bike.value = String(profile.bikeKg); P.height.value = String(profile.heightCm);
  P.age.value = String(profile.age); P.sex.value = profile.sex; P.ftp.value = String(ftp);
  P.hrmax.value = profile.hrMax ? String(profile.hrMax) : ''; P.hrrest.value = profile.hrRest ? String(profile.hrRest) : '';
  profileSummary();
}
function readProfileForm() {
  const n = (el: HTMLInputElement, def: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number(el.value) || def));
  profile = { ...profile,
    weightKg: n(P.weight, 72, 30, 200), bikeKg: n(P.bike, 9, 5, 30), heightCm: n(P.height, 178, 120, 220),
    age: n(P.age, 40, 10, 99), sex: P.sex.value === 'f' ? 'f' : 'h', ftp: n(P.ftp, 200, 50, 600),
    hrMax: Number(P.hrmax.value) || undefined, hrRest: Number(P.hrrest.value) || undefined,
  };
  saveProfile(profile);
  massKg = totalMass(profile);
  setFtp(profile.ftp);
  profileSummary();
  fillPhys();
}
function profileSummary() {
  const wkg = (ftp / profile.weightKg).toFixed(2).replace('.', ',');
  const hm = hrMaxOf(profile);
  $('p-summary').innerHTML = `<b>${wkg} W/kg</b> au seuil · masse totale ${totalMass(profile)} kg · CdA ${cdaOf(profile)} m²<br>
    FC max ${profile.hrMax ? '' : 'estimée '}${hm} bpm · zones FC : Z2 ${Math.round(hm * 0.6)}–${Math.round(hm * 0.7)}, seuil ≈ ${Math.round(hm * 0.88)} bpm`;
}
Object.values(P).forEach((el) => (el.onchange = readProfileForm));
$('open-profile').onclick = () => { fillProfileForm(); renderProgress(); $('profile-sheet').classList.remove('hidden'); };
$('close-profile').onclick = () => { readProfileForm(); $('profile-sheet').classList.add('hidden'); updateVerdict(); };
$('profile-sheet').onclick = (e) => { if (e.target === $('profile-sheet')) $('profile-sheet').classList.add('hidden'); };
const diffInput = $<HTMLInputElement>('difficulty');
diffInput.value = String(difficulty);
diffInput.onchange = () => { difficulty = Math.max(25, Math.min(100, Number(diffInput.value) || 50)); localStorage.setItem('difficulty', String(difficulty)); applyResistance(); };
// ---- Physique et vent (modifiables) ----
const PH = {
  weight: $<HTMLInputElement>('ph-weight'), bike: $<HTMLInputElement>('ph-bike'), surface: $<HTMLSelectElement>('ph-surface'),
  position: $<HTMLSelectElement>('ph-position'), crr: $<HTMLInputElement>('ph-crr'), cda: $<HTMLInputElement>('ph-cda'),
  eta: $<HTMLInputElement>('ph-eta'), temp: $<HTMLInputElement>('ph-temp'),
};
for (const [k, v] of Object.entries(SURFACES)) PH.surface.add(new Option(`${v.name} (Crr ${v.crr})`, k));
for (const [k, v] of Object.entries(POSITIONS)) PH.position.add(new Option(v.name, k));
function fillPhys() {
  PH.weight.value = String(profile.weightKg); PH.bike.value = String(profile.bikeKg);
  PH.surface.value = profile.surface ?? 'road'; PH.position.value = profile.position ?? 'hoods';
  PH.crr.value = phys.crr ? String(phys.crr) : ''; PH.cda.value = phys.cda ? String(phys.cda) : '';
  PH.eta.value = String(phys.drivetrain); PH.temp.value = String(phys.tempC);
  const rho = rhoAt(200, phys.tempC);
  $('ph-summary').textContent = `Masse totale ${totalMass(profile)} kg · Crr ${phys.crr ?? crrOf(profile)} · CdA ${baseCda()} m²${phys.cda ? '' : ' (calculé)'} · air ${rho.toFixed(3)} kg/m³ à 200 m (baisse avec l'altitude du parcours)`;
}
function readPhys() {
  const n = (el: HTMLInputElement, lo: number, hi: number) => { const v = Number(el.value.replace(',', '.')); return el.value && v ? Math.max(lo, Math.min(hi, v)) : undefined; };
  profile.weightKg = n(PH.weight, 30, 200) ?? profile.weightKg;
  profile.bikeKg = n(PH.bike, 5, 30) ?? profile.bikeKg;
  profile.surface = PH.surface.value as Surface;
  profile.position = PH.position.value as Position;
  saveProfile(profile);
  massKg = totalMass(profile);
  phys = { crr: n(PH.crr, 0.002, 0.02), cda: n(PH.cda, 0.15, 0.6), drivetrain: n(PH.eta, 0.9, 1) ?? 0.975, tempC: Number(PH.temp.value) || 0 };
  savePhys(phys);
  lastSent = '';
  fillPhys();
  applyResistance();
}
Object.values(PH).forEach((el) => (el.onchange = readPhys));
fillPhys();
const offInput = $<HTMLInputElement>('ph-offset');
offInput.value = String(powerOffset());
offInput.onchange = () => { const v = Math.max(-15, Math.min(15, Number(offInput.value.replace(',', '.')) || 0)); localStorage.setItem('powerOffset', String(v)); offInput.value = String(v); lastSent = ''; applyResistance(); };
const vgBox = $<HTMLInputElement>('ph-vgears');
vgBox.checked = virtualGears();
vgBox.onchange = () => { localStorage.setItem('virtualGears', vgBox.checked ? '1' : '0'); lastSent = ''; renderGear(); renderSim(); applyResistance(); };
const WI = { kmh: $<HTMLInputElement>('w-kmh'), from: $<HTMLInputElement>('w-from'), heading: $<HTMLInputElement>('w-heading'), gust: $<HTMLInputElement>('w-gust'), veer: $<HTMLInputElement>('w-veer') };
function fillWind() {
  WI.kmh.value = String(windCfg.kmh); WI.from.value = String(windCfg.fromDeg); WI.heading.value = String(windCfg.headingDeg);
  WI.gust.value = String(windCfg.gust); WI.veer.value = String(windCfg.veer);
}
Object.values(WI).forEach((el) => (el.onchange = () => {
  windCfg = { kmh: Math.max(0, Math.min(80, Number(WI.kmh.value) || 0)), fromDeg: ((Number(WI.from.value) || 0) % 360 + 360) % 360,
    headingDeg: ((Number(WI.heading.value) || 0) % 360 + 360) % 360, gust: Number(WI.gust.value), veer: Number(WI.veer.value) };
  saveWind(windCfg);
  lastSent = '';
  applyResistance();
  render();
}));
fillWind();
// modes du home trainer
document.querySelectorAll<HTMLButtonElement>('[data-tmode]').forEach((b) => (b.onclick = () => {
  trainerMode = b.dataset.tmode as TrainerMode;
  localStorage.setItem('trainerMode', trainerMode);
  lastSent = '';
  setStatus();
  applyResistance();
  renderGear();
  if (trainerMode !== 'sim') toast(`Mode ${trainerMode === 'erg' ? 'ERG' : 'ERG + pente'} : cible ${ergTarget} W (réglable dans l'onglet ERG). En parcours, la vitesse dépend toujours de ta puissance et de la pente.`);
}));
const delayInput = $<HTMLInputElement>('climb-delay');
delayInput.value = String(climbDelay);
delayInput.onchange = () => { climbDelay = Math.max(0, Math.min(15, Math.round(Number(delayInput.value) || 0))); localStorage.setItem('climbDelay', String(climbDelay)); setStatus(); };
setStatus();

const viewSelect = $<HTMLSelectElement>('view-select');
viewSelect.value = scenery.view;
viewSelect.onchange = () => scenery.setView(viewSelect.value as 'auto' | '3d' | 'streetview' | '2d');
localStorage.removeItem('mlyToken');
if (localStorage.getItem('view') === 'photos') scenery.setView('auto');
const keyInput = $<HTMLInputElement>('gkey');
keyInput.value = localStorage.getItem('gkey') ?? '';
keyInput.onchange = () => {
  localStorage.setItem('gkey', keyInput.value.trim());
  // Google Maps ne se recharge pas avec une autre clé : on relance l'appli
  if ((window as unknown as { google?: unknown }).google) { if (!running) location.reload(); }
  else if (route) scenery.setRoute(route, keyInput.value.trim());
};

// ---- Tester la clé Google : même chemin que la vue Street View (Maps JavaScript API) ----
$('gkey-test').onclick = async () => {
  const key = keyInput.value.trim();
  const out = $('gkey-result');
  if (!key) { out.textContent = 'Colle d’abord ta clé.'; return; }
  out.textContent = 'Test en cours…';
  const r = await scenery.testKey(key);
  out.textContent = `${r.ok ? '✓' : '✗'} ${r.text}`;
};
$('gkey-show').onclick = () => {
  const hidden = keyInput.type === 'password';
  keyInput.type = hidden ? 'text' : 'password';
  $('gkey-show').textContent = hidden ? 'Masquer' : 'Afficher';
};
const basemapSel = $<HTMLSelectElement>('basemap');
basemapSel.value = localStorage.getItem('basemap') ?? 'osm';
basemapSel.onchange = () => scenery.setBasemap(basemapSel.value);
// ---- Thème ----
const themeSel = $<HTMLSelectElement>('theme');
function applyTheme() {
  const t = localStorage.getItem('theme') ?? 'dark';
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  themeSel.value = t;
}
const filmSel = $<HTMLSelectElement>('film-sel');
filmSel.value = filmOn() ? '1' : '0';
filmSel.onchange = () => film.set(filmSel.value === '1');
themeSel.onchange = () => { localStorage.setItem('theme', themeSel.value); applyTheme(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
applyTheme();

// ---- Mode démo : d'un monument à l'autre ----
let flight: { n: number; look?: Look } | undefined;
/** Survol ici et sur l'écran relié. */
function fly(look?: Look) { scenery.flyover(look); flight = { n: Date.now(), look }; }
function jumpTo(d: number) { joinD += d - routeD; routeD = d; if (route) scenery.update(d); }
function demoOn() { return halts.length > 0 && mode === 'route' && !race && !mp.joined; }
/** Monument en cours : le dernier passé, ou celui juste devant. */
function haltAt(d: number) { return halts.reduce((k, h, i) => (h.d <= d + 60 ? i : k), 0); }
function renderDemo() {
  $('demo-bar').classList.toggle('hidden', !demoOn());
  $('rt-demo').classList.toggle('hidden', !halts.length);
  $('rt-home').classList.toggle('hidden', !nearHome());
  $('rt-night').classList.toggle('hidden', route?.real !== 'nocti-run');
  if (!demoOn()) return;
  const sel = $<HTMLSelectElement>('demo-list'), i = haltAt(routeD);
  if (sel.dataset.of !== route!.name + halts.length) {
    sel.dataset.of = route!.name + halts.length;
    sel.replaceChildren(...halts.map((h, k) => new Option(h.name, String(k))));
  }
  if (document.activeElement !== sel) sel.value = String(i);
  $<HTMLButtonElement>('demo-prev').disabled = i === 0;
  $<HTMLButtonElement>('demo-next').disabled = i === halts.length - 1;
  $<HTMLButtonElement>('demo-look').disabled = !halts[i].look;
}
function see3d() {
  if (scenery.view === '3d') return;
  scenery.setView('3d'); viewSelect.value = '3d';
  toast('Vue 3D choisie pour montrer les monuments (à changer dans Options).');
}
function goHalt(i: number) {
  const h = halts[i]; if (!h) return;
  see3d();
  jumpTo(Math.max(0, h.d - 15));
  st.lastEle = NaN; // sauter n'est pas monter
  setupSegments(); // ni battre un record
  fly(h.look);
  $<HTMLSelectElement>('demo-list').value = String(i);
  applyResistance(); render();
}
$('demo-prev').onclick = () => goHalt(haltAt(routeD) - 1);
$('demo-next').onclick = () => goHalt(haltAt(routeD) + 1);
$('demo-look').onclick = () => { see3d(); fly(halts[haltAt(routeD)]?.look); };
$('demo-list').onchange = (e) => { const s = e.target as HTMLSelectElement; s.blur(); goHalt(Number(s.value)); };
$('rt-demo').onclick = async () => {
  if (!scenery.daylight) { scenery.daylight = 'day'; void scenery.paintSky(); toast('Démo en plein jour. Pour l’heure réelle : Options › Heure.'); }
  selectMode('route'); showPage('ride'); see3d();
  if (!trainer?.connected) await startSimulation();
  if (!running) $('btn-start').click();
  fly(halts[haltAt(routeD)]?.look);
  renderDemo();
};

/** Départ de chez moi possible : adresse enregistrée sur l'appareil, assez près d'un parcours de démo. */
function nearHome() {
  const h = loadHome(), b = route?.base ?? route;
  return !!h && !!b && haltsOf(b).length > 0 && haversine(h, b.points[0]) < NEAR_HOME;
}
/** Nocti'Run : en plein jour, ou de nuit si la case est cochée. */
const noctiTime = () => (localStorage.getItem('noctiNight') === '1' ? 'night' : 'day');
$<HTMLInputElement>('rt-night-on').checked = noctiTime() === 'night';
$<HTMLInputElement>('rt-night-on').onchange = (e) => {
  localStorage.setItem('noctiNight', (e.target as HTMLInputElement).checked ? '1' : '0');
  if (route?.real === 'nocti-run') { scenery.daylight = noctiTime(); void scenery.paintSky(); }
};
const homeFirst = () => localStorage.getItem('demoFromHome') !== '0';
$<HTMLInputElement>('rt-home-on').checked = homeFirst();
$<HTMLInputElement>('rt-home-on').onchange = async (e) => {
  const box = e.target as HTMLInputElement;
  if (startedAt) { box.checked = !box.checked; toast('Termine d’abord ta sortie.'); return; }
  localStorage.setItem('demoFromHome', box.checked ? '1' : '0');
  if (route) await useRoute(await withHome(route.base ?? route));
};
/** Le parcours, prolongé depuis chez moi si c'est demandé et possible. */
async function withHome(r: Route): Promise<Route> {
  const h = loadHome();
  if (!h || !homeFirst() || !haltsOf(r).length || haversine(h, r.points[0]) > NEAR_HOME) return r;
  try { return await fromHome(r, h); }
  catch { toast('Trajet depuis chez toi non calculé : le parcours part du village.'); return r; }
}

async function loadRoute(getGpx: () => Promise<string>, fallbackName: string) {
  if (withGroup()) return;
  $('route-info').textContent = 'Chargement du parcours…';
  try {
    await useRoute(await withHome(parseGpx(await getGpx(), fallbackName)));
  } catch (err) {
    $('route-info').textContent = `Erreur : ${(err as Error).message}`;
    toast(`Parcours non chargé : ${/fetch|network/i.test((err as Error).message) ? 'le serveur de tracés ne répond pas. Réessaie, ou prends un parcours imaginaire.' : (err as Error).message}`);
  }
}

/** Carte du parcours choisi, en haut de la page Parcours. */
function renderRouteCard() {
  $('rt-card').classList.toggle('hidden', !route);
  if (route && currentPage === 'route') drawElevation($<HTMLCanvasElement>('rt-preview'), route);
}
async function useRoute(r: Route) {
  st.lastEle = NaN; // changer de parcours n'est pas monter
  {
    route = r;
    routeD = 0;
    virtSpeed = 0;
    resetBots();
    halts = haltsOf(r);
    scenery.daylight = r.real === 'nocti-run' ? noctiTime() : halts.length && scenery.daylight === 'day' ? 'day' : false;
    void loadGhost(r);
    setupSegments();
    $('route-info').textContent = `${(route.lengthM / 1000).toFixed(1).replace('.', ',')} km · ${route.climbM} m de montée`;
    $('route-summary').textContent = `${route.name} · ${(route.lengthM / 1000).toFixed(1).replace('.', ',')} km · ${route.climbM} m de montée`;
    $('route-desc').textContent = LIBRARY.find((x) => x.name === r.name)?.description ?? '';
    renderRouteCard();
    await scenery.setRoute(route, keyInput.value.trim());
    applyResistance();
    render();
  }
}

$<HTMLInputElement>('gpx').onchange = (e) => {
  const input = e.target as HTMLInputElement, files = [...(input.files ?? [])];
  input.value = ''; // choisir deux fois le même fichier doit marcher
  if (files.length) void importRoutes(files);
};

// ---- Liste des parcours : recherche, filtre, régions ouvertes ----
let libFilter = 'all', libQuery = '', libHits = 0;
let recents: Recent[] = [], ridesAll: Ride[] = [], mineAll: MyRoute[] = [];
let mineSeen = false;
const regionsOpen = new Set<string>(), regionsFull = new Set<string>();
const searching = () => libFilter !== 'all' || !!libQuery.trim();
const libHit = (km: number, e: string, loop: boolean, ...texts: (string | undefined)[]) =>
  (libFilter === 'all' || (libFilter === 'loop' ? loop : libFilter === e)) && matches(libQuery, km, ...texts);

// ---- Mes parcours : traces importées, gardées sur l'appareil ----
const loadMine = (m: Pick<MyRoute, 'name' | 'gpx'>) => useRoute({ ...parseGpx(m.gpx, m.name), name: m.name, mine: true });
async function openMine(m: Pick<MyRoute, 'name' | 'gpx'>) {
  if (withGroup()) return false;
  $('minimap').classList.remove('hidden');
  try { await loadMine(m); }
  catch (err) { toast(`Parcours non chargé : ${esc((err as Error).message)}`); return false; }
  renderLibrary(); void renderMine();
  if (currentPage === 'route') window.scrollTo({ top: 0, behavior: 'smooth' });
  return true;
}
/** Lit, garde puis ouvre une ou plusieurs traces. */
async function importRoutes(files: File[]) {
  const ok: MyRoute[] = [], bad: string[] = [];
  let kept = true;
  for (const f of files) {
    try {
      const gpx = await f.text(), r = parseGpx(gpx, f.name.replace(/(\.(gpx|xml|txt))+$/i, ''));
      ok.push(await keepRoute(r, gpx).catch(() => { kept = false; return { id: '', name: r.name, km: r.lengthM / 1000, climbM: r.climbM, addedAt: 0, gpx }; }));
    } catch (e) { bad.push(`${esc(f.name)} : ${esc((e as Error).message)}`); }
  }
  if (ok.length) await openMine(ok[0]);
  const n = ok.length > 1 ? `${ok.length} parcours` : ok.length ? `« ${esc(ok[0].name)} »` : '';
  toast([n && (kept ? `${n} dans « Mes parcours », sur cet appareil.` : `${n} : ouvert, mais l’appareil n’a pas pu le garder.`), ...bad].filter(Boolean).join('<br>'));
}
async function renderMine() {
  const all = await myRoutes().catch(() => []);
  mineAll = all;
  renderRecents();
  const box = $<HTMLDetailsElement>('my-routes'), hits = all.filter((m) => libHit(m.km, routeEffort(m.km, m.climbM), false, m.name));
  box.classList.toggle('hidden', !hits.length);
  if (searching() || route?.mine || (!mineSeen && all.length && all.length <= 3)) box.open = true; // quelques traces : autant les montrer
  mineSeen ||= !!all.length;
  $('my-n').textContent = String(hits.length);
  countFound();
  $('my-list').replaceChildren(...hits.map((m) => {
    const row = document.createElement('div'); row.className = 'my-row';
    const b = document.createElement('button');
    b.className = 'lib-card' + (route?.mine && route.name === m.name ? ' sel' : '');
    b.innerHTML = `<span class="borne"><b>${Math.round(m.km)}<small>km</small></b></span><span><span class="n">${esc(m.name)}</span><span class="lib-meta">${effortHtml(routeEffort(m.km, m.climbM))} ${m.climbM} m de montée</span></span>`;
    b.onclick = () => void openMine(m);
    const x = document.createElement('button');
    x.className = 'my-del'; x.innerHTML = ico('trash'); x.setAttribute('aria-label', `Supprimer ${m.name}`);
    x.onclick = async () => { if (confirm(`Supprimer « ${m.name} » de cet appareil ?`)) { await dropRoute(m.id).catch(() => {}); void renderMine(); } };
    row.append(b, x);
    return row;
  }));
}
void renderMine();

// ---- Lien Garmin Connect ----
// Garmin ne laisse pas lire ses traces depuis une autre appli sans connexion : on ouvre la page
// Garmin (où tu es déjà connecté), tu exportes le GPX et tu le partages vers Vélo Maison.
function parseGarmin(link: string) {
  const m = link.match(/(?:connect\.garmin\.com|garmin\.com)\/\S*?(course|activity)\/(\d+)/i);
  if (m) return { kind: m[1].toLowerCase() as 'course' | 'activity', id: m[2] };
  if (/gar\.mn\//i.test(link)) return { kind: 'short' as const, id: '' };
  return null;
}
function garminSteps(kind: 'course' | 'activity' | 'short') {
  const what = kind === 'activity' ? 'l’activité' : 'le parcours';
  return `<b>La page Garmin vient de s’ouvrir.</b> Pour récupérer ${what} :<ol>
    <li>Sur la page Garmin Connect, touche la roue ⚙ (ou ⋯) en haut à droite.</li>
    <li>Choisis <b>Exporter au format GPX</b> : le fichier se télécharge.</li>
    <li>Dans la notification de téléchargement, touche <b>Partager</b> puis <b>Vélo Maison</b> (appli installée sur l’écran d’accueil), ou reviens ici et utilise « Charger ta trace GPX ».</li></ol>
    Ça marche pour tes parcours et activités, même privés, puisque c’est toi qui es connecté.`;
}
function openGarmin(link: string) {
  const g = parseGarmin(link);
  const help = $('garmin-help');
  if (!g) { help.textContent = 'Lien non reconnu. Il faut un lien Garmin Connect de parcours (…/course/123…) ou d’activité (…/activity/123…).'; return false; }
  const url = g.kind === 'short' ? link.trim() : `https://connect.garmin.com/modern/${g.kind}/${g.id}`;
  window.open(url, '_blank', 'noopener');
  help.innerHTML = garminSteps(g.kind);
  return true;
}
$('garmin-go').onclick = () => openGarmin($<HTMLInputElement>('garmin-url').value);

// Fichier ou lien partagé vers l'appli (menu Partager d'Android)
navigator.serviceWorker?.register('./sw.js').catch(() => {});
if (new URLSearchParams(location.search).has('shared')) {
  history.replaceState(null, '', location.pathname);
  (async () => {
    const c = await caches.open('share');
    const f = await c.match('shared.gpx');
    const t = await c.match('shared.txt');
    await c.delete('shared.gpx'); await c.delete('shared.txt');
    if (f && /\.(zwo|erg|mrc)$/i.test(decodeURIComponent(f.headers.get('X-Name') ?? ''))) {
      showPage('workouts');
      await importWorkoutFiles([new File([await f.text()], decodeURIComponent(f.headers.get('X-Name')!))]);
    } else if (f) {
      const file = new File([await f.text()], decodeURIComponent(f.headers.get('X-Name') ?? 'Parcours'));
      showPage('route');
      await importRoutes([file]);
    } else if (t) {
      const text = await t.text();
      showPage('route');
      $<HTMLInputElement>('garmin-url').value = text;
      if (parseGarmin(text)) $('garmin-help').innerHTML = 'Lien Garmin reçu. Touche <b>Importer</b> pour ouvrir la page Garmin et exporter le GPX.';
    }
  })().catch(() => {});
}

function renderLibrary() {
  const list = $('lib-list'), flat = searching();
  const items = LIBRARY.filter((r) => libHit(knownKm(r) ?? approxKm(r), libEffort(r), !!r.loop, r.name, r.description, r.region, r.dept))
    .sort((a, b) => (knownKm(a) ?? approxKm(a)) - (knownKm(b) ?? approxKm(b)));
  libHits = items.length;
  countFound();
  const groups = new Map<string, LibraryRoute[]>();
  for (const r of items) groups.set(regionOf(r), [...(groups.get(regionOf(r)) ?? []), r]);
  // la région où l'on roule d'abord, puis les plus fournies ; le reste du monde et l'imaginaire ferment la liste
  const near = recents.find((r) => r.lib && !r.lib.virtual)?.lib, home = near && regionOf(near);
  const rank = (k: string) => (k === IMAGINARY ? 3 : k === ELSEWHERE ? 2 : k === home ? 0 : 1);
  const names = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || groups.get(b)!.length - groups.get(a)!.length);
  if (!regionsOpen.size && names.length && !flat) regionsOpen.add(names[0]);
  list.replaceChildren(...names.map((k) => {
    const box = document.createElement('details'), rs = groups.get(k)!, sum = document.createElement('summary'), cards = document.createElement('div');
    box.className = 'region';
    box.open = flat || regionsOpen.has(k);
    box.ontoggle = () => { if (!searching()) { if (box.open) regionsOpen.add(k); else { regionsOpen.delete(k); regionsOpen.add(''); } } };
    sum.innerHTML = `<b>${esc(k)}</b><span>${rs.length}</span>`;
    cards.className = 'lib-list';
    const cut = !flat && !regionsFull.has(k) && rs.length > 5 && !rs.slice(4).some((r) => r.name === route?.name);
    cards.append(...rs.slice(0, cut ? 4 : undefined).map(libCard));
    box.append(sum, cards);
    if (cut) {
      const more = document.createElement('button');
      more.className = 'linkbtn center lib-more';
      more.textContent = `Voir les ${rs.length - 4} autres`;
      more.onclick = () => { regionsFull.add(k); cards.append(...rs.slice(4).map(libCard)); more.remove(); };
      box.append(more);
    }
    return box;
  }));
  void fillClimbs();
}
const cardHtml = (r: LibraryRoute) => {
  const climb = knownClimb(r), e = libEffort(r);
  return `<span class="borne b-${e.toLowerCase()}"><b>${Math.round(knownKm(r) ?? approxKm(r))}<small>km</small></b></span><span><span class="n">${esc(r.name)}</span><span class="lib-meta">${effortHtml(e)} ${climb !== undefined ? `${climb} m de montée` : ''}</span></span>${profileSvg(knownShape(r))}`;
};
function libCard(r: LibraryRoute) {
  const b = document.createElement('button');
  b.className = 'lib-card' + (route?.name === r.name && !route.mine ? ' sel' : '');
  b.dataset.id = r.id;
  b.innerHTML = cardHtml(r);
  b.onclick = () => void openLib(r);
  return b;
}
/** Charge un parcours de l'appli ; vrai s'il est prêt à rouler. */
async function openLib(r: LibraryRoute) {
  document.querySelectorAll<HTMLElement>('#lib-list .lib-card').forEach((c) => c.classList.toggle('sel', c.dataset.id === r.id));
  toast('Chargement du parcours…');
  $('minimap').classList.toggle('hidden', !!r.virtual); // parcours imaginaire : pas de vraie carte
  await loadRoute(() => fetchLibraryGpx(r), r.name);
  void renderMine();
  if (route?.name !== r.name) return false;
  $('toast').classList.add('hidden');
  if (currentPage === 'route') window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!r.virtual) { rememberClimb(r, route.climbM, route.lengthM / 1000); rememberShape(r, route.points); renderLibrary(); }
  return true;
}
/** Derniers parcours roulés : en images sur la page Parcours, et sur le panneau de l'accueil. */
async function loadRecents(rides?: Ride[]) {
  const [rs, mine] = await Promise.all([rides ?? listRides().catch(() => [] as Ride[]), myRoutes().catch(() => [])]);
  const first = !recents.length;
  ridesAll = rs; mineAll = mine;
  renderRecents();
  if (first && recents.length) { regionsOpen.clear(); renderLibrary(); }
}
const openRecent = async (r: Recent) => (r.lib ? openLib(r.lib) : r.mine ? openMine(r.mine) : false);
function renderRecents() {
  recents = recentRoutes(ridesAll, mineAll);
  $('recent').classList.toggle('hidden', !recents.length || searching());
  $('recent-list').replaceChildren(...recents.map((r) => {
    const b = document.createElement('button');
    b.className = 'recent';
    b.innerHTML = `<i style="background-image:url(./lieux/${placeOf(r)}-carte.webp)"></i><b>${esc(shortName(r.name))}</b><small>${r.lib?.loop ? 'Boucle, ' : ''}${r.km} km</small>`;
    b.onclick = () => void openRecent(r);
    return b;
  }));
}
function countFound() {
  const n = libHits + Number($('my-n').textContent || 0);
  $('lib-found').classList.toggle('hidden', !searching());
  $('lib-found').textContent = n ? `${n} parcours trouvé${n > 1 ? 's' : ''}` : 'Aucun parcours trouvé. Essaie un autre mot, ou importe ta trace plus bas.';
}
/** Calcule en arrière-plan, une trace après l'autre, le D+ des parcours réels (une seule fois, puis en cache). */
let climbsBusy = false;
async function fillClimbs() {
  if (climbsBusy) return;
  const todo = LIBRARY.filter((r) => !r.virtual && (knownClimb(r) === undefined || !knownShape(r))).sort((a, b) => Number(isLocal(b)) - Number(isLocal(a)));
  if (!todo.length) return;
  climbsBusy = true;
  for (const r of todo as LibraryRoute[]) {
    try {
      const free = isLocal(r), rt = parseGpx(await fetchLibraryGpx(r));
      rememberClimb(r, rt.climbM, rt.lengthM / 1000); rememberShape(r, rt.points);
      const card = document.querySelector(`#lib-list .lib-card[data-id="${r.id}"]`);
      if (card) card.innerHTML = cardHtml(r);
      if (free) continue;
    } catch { /* hors ligne : on réessaiera plus tard */ break; }
    await new Promise((res) => setTimeout(res, 1200)); // reste poli avec le serveur de calcul
  }
  climbsBusy = false;
}
document.querySelectorAll<HTMLButtonElement>('#lib-filters button').forEach((btn) => {
  btn.onclick = () => {
    libFilter = btn.dataset.f!;
    document.querySelectorAll('#lib-filters button').forEach((x) => x.classList.toggle('on', x === btn));
    renderLibrary(); void renderMine();
  };
});
$<HTMLInputElement>('lib-q').oninput = (e) => { libQuery = (e.target as HTMLInputElement).value; renderLibrary(); void renderMine(); };
renderLibrary();

$('ride-workout').onclick = () => { selectMode('workout'); showPage('ride'); };
$('ride-route').onclick = () => {
  if (!route) { alert('Choisis d’abord un parcours.'); return; }
  selectMode('route');
  showPage('ride');
};

// ---- Multijoueur ----
const mp = new Multiplayer(() => renderRiders());
const playerName = () => group.name();
const group = setupGroup({
  mp,
  route: () => route?.base ?? route, // le trajet depuis chez moi ne se partage pas
  personal: (r) => {
    if (r.mine) return true;
    const h = loadHome();
    return !!h && !LIBRARY.some((x) => x.name === r.name) && [r.points[0], r.points[r.points.length - 1]].some((p) => haversine(h, p) < 1000);
  },
  useRoute,
  async loadLibrary(id) {
    const r = LIBRARY.find((x) => x.id === id)!;
    await useRoute(parseGpx(await fetchLibraryGpx(r), r.name));
    if (route && !r.virtual) rememberClimb(r, route.climbM, route.lengthM / 1000);
  },
  async loadMine(m) { await loadMine(m); void renderMine(); },
  openRide() { selectMode('route'); showPage('ride'); },
  page: () => currentPage,
  showPage,
  launch(fromM, wk) {
    selectMode('route');
    showPage('ride');
    if (startedAt) resetRide();
    groupWk = wk ? { ...wk, shift: 0 } : null;
    scenery.setFriends(true);
    $('btn-start').click();
    routeD = joinD = fromM;
  },
  jumpTo,
  running: () => running,
  riding: () => !!startedAt,
  distance: () => routeD,
  power: () => live.powerW ?? 0,
  trainer: () => (!trainer?.connected ? '' : isSim() ? 'sim' : belt() ? 'run' : 'on'),
  openDevices: () => ready.open(true),
  simulate: async () => { if (!trainer?.connected) await startSimulation(); },
  finishRide: () => stopRide(true),
  askLeave: (solo) => askStop({ solo }),
  standDown() {
    if (running) $('btn-start').click();
    // le home trainer ne parle qu'à une page à la fois
    if (trainer?.connected) { trainer.disconnect(); trainer = undefined; Object.assign(live, { powerW: 0, cadenceRpm: 0 }); setStatus(); renderSim(); }
    toast('Le groupe est ouvert dans un autre onglet : cette page se met en pause.');
  },
  kit: () => scenery.overlay.kit,
  wear(look) { saveProgress({ ...loadProgress(), ...lookOf(look).wear }); applyKit(); },
  setBody(kg, cm, age) {
    // FTP inconnue : estimation prudente, qui baisse avec l'âge ; l'accueil propose ensuite le test
    const guess = Math.max(50, Math.round((kg * 2.4 * (1 - 0.008 * Math.max(0, age - 35))) / 5) * 5);
    profile = { ...profile, weightKg: kg, heightCm: cm, age, ftp: guess };
    saveProfile(profile); massKg = totalMass(profile); setFtp(profile.ftp); fillProfileForm();
  },
  fmtTime,
  workouts: () => [...loadCustom(), ...WORKOUTS.filter((w) => w.id !== 'ftp-ramp')],
  workout: () => workout.id,
  drawWorkout: (c, w) => drawWorkoutOn(c, w, false),
  ftp: () => ftp,
});

setupFaces();
setupCharacter({ changed() { applyKit(); group.refresh(); } });

// ---- Lièvre : mêmes réglages sur la fiche du parcours et dans les options pendant la sortie ----
function renderHare() {
  for (const box of document.querySelectorAll<HTMLElement>('.hare')) {
    const q = <T extends HTMLElement>(s: string) => box.querySelector<T>(s)!;
    q<HTMLInputElement>('[data-h=on]').checked = hare.on;
    q('.hare-set').classList.toggle('hidden', !hare.on);
    q('[data-h=wkg]').textContent = wkgText(hare.wkg);
    const w = Math.round(hare.wkg * profile.weightKg);
    q('[data-h=info]').textContent = `${w} W pour toi, soit ${Math.round((w / ftp) * 100)} % de ta FTP.`;
    q<HTMLInputElement>('[data-h=waits]').checked = hare.waits;
  }
  $('hare-menu').classList.toggle('hidden', mode !== 'route' || mp.racing);
}
for (const box of document.querySelectorAll<HTMLElement>('.hare')) {
  const change = () => { saveHare(hare); renderHare(); renderRiders(); };
  box.querySelector<HTMLInputElement>('[data-h=on]')!.onchange = (e) => { hare.on = (e.target as HTMLInputElement).checked; placeHare(); change(); };
  box.querySelector<HTMLInputElement>('[data-h=waits]')!.onchange = (e) => { hare.waits = (e.target as HTMLInputElement).checked; change(); };
  box.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => (b.onclick = () => {
    hare.wkg = clampWkg(hare.wkg + Number(b.dataset.step));
    const h = bots.find((x) => x.id === HARE_ID);
    if (h) { h.wkg = hare.wkg; h.name = `Lièvre · ${wkgText(hare.wkg)} W/kg`; }
    change();
  }));
}
renderHare();

function renderRiders() {
  const botRiders = mode === 'route' && route ? bots.map((b) => ({ id: b.id, name: b.name, d: b.d, lane: b.lane, power: b.watts ?? b.wkg * profile.weightKg, speed: running ? b.v * (b.pace ?? 1) * 3.6 : 0, at: Date.now(), kit: b.id === HARE_ID ? HARE_KIT : b.id === BOSS_ID ? chapitre?.c.boss?.kit ?? HARE_KIT : kitFor(b.id) })) : [];
  const g = mode === 'route' && route && ghost && $<HTMLInputElement>('ghost-on').checked && (running || elapsed > 0)
    ? [{ id: 'ghost', name: `Fantôme ${ghost.date}`, d: ghost.d[Math.min(elapsed, ghost.d.length - 1)], lane: undefined, power: 0, speed: running ? ((ghost.d[Math.min(elapsed + 1, ghost.d.length - 1)] - ghost.d[Math.min(elapsed, ghost.d.length - 1)]) * 3.6) : 0, at: Date.now(), kit: { base: '#cfe8ff', stripe: '#ffffff', helmet: '#e8f4ff', frame: '#9fb6cc' } }]
    : [];
  // en petit groupe, les amis prennent la file voisine de la mienne : c'est là que la caméra les voit
  const raw = [...mp.active().map((o) => ({ ...o, lane: group.friendly ? 0 : undefined, kit: apart(o.id, scenery.overlay.kit, o.kit) })), ...botRiders, ...g];
  lanes = assignLanes(raw, routeD, lanes);
  const others = raw.map((o) => ({ ...o, lane: lanes.get(o.id) }));
  scenery.setOthers(others);
  const ul = $('mp-list');
  ul.innerHTML = '';
  const board = $('race-board');
  renderBoss();
  board.classList.toggle('hidden', mode !== 'route' || !others.length || !!chapitre?.duel);
  document.body.classList.toggle('racing', mode === 'route' && others.length > 0);
  if (mode !== 'route' || !others.length) return;
  const me: RaceRider = { id: mp.id, name: 'Toi', d: routeD, speed: virtSpeed * 3.6, me: true, kit: scenery.overlay.kit };
  const all: RaceRider[] = [...others.map((o) => ({ id: o.id, name: o.name, d: o.d, speed: o.speed ?? 0, me: false, kit: o.kit })), me].sort((a, b) => b.d - a.d);
  // avec le lièvre seul, ou dans une sortie de groupe sans course : pas de classement, juste qui est où
  if (group.friendly || others.every((o) => o.id === HARE_ID || o.id === 'ghost')) {
    $('race-pos').innerHTML = '';
    const mine = all.findIndex((r) => r.me), from = Math.max(0, Math.min(mine - 3, all.length - 7));
    for (const r of all.slice(from, from + 7)) {
      const li = document.createElement('li');
      if (r.me) li.className = 'me';
      const dot = document.createElement('i'); dot.className = 'dot'; dot.style.background = r.kit?.base ?? '#888';
      const name = document.createElement('span'); name.textContent = r.id === HARE_ID ? `Lièvre ${wkgText(hare.wkg)}` : r.name.split(' · ')[0];
      const b = document.createElement('b'), gap = Math.round(r.d - routeD);
      b.textContent = r.me ? '' : Math.abs(gap) < 3 ? 'à côté' : `${gap > 0 ? '+' : '−'}${fmtGapM(Math.abs(gap))}`;
      li.append(dot, name, b);
      ul.append(li);
    }
    return;
  }
  const meIdx = all.findIndex((r) => r.me);
  const np = nextPrime(routeD);
  const pts = primePts.get(mp.id);
  $('race-pos').innerHTML = `<b>${meIdx + 1}<sup>${meIdx ? 'e' : 'er'}</sup></b> / ${all.length}${pts ? ` · <span class="pts">${pts} pts</span>` : ''}`
    + (np ? `<div class="race-prime">${np.name} · ${fmtKm(np.atM - routeD)}</div>` : '');
  const groups = makeGroups(all, gapClock, elapsed);
  const line = (r: RaceRider, rank: number, info: string) => {
    const li = document.createElement('li');
    if (r.me) li.className = 'me';
    const pos = document.createElement('em'); pos.textContent = String(rank);
    const dot = document.createElement('i'); dot.className = 'dot'; dot.style.background = r.kit?.base ?? '#888';
    const name = document.createElement('span'); name.textContent = r.name.split(' · ')[0];
    const b = document.createElement('b'); b.textContent = info;
    li.append(pos, dot, name, b);
    ul.append(li);
  };
  /** écart en secondes entre moi et un coureur (positif : il est devant) */
  const vsMe = (r: RaceRider) => r.d >= routeD
    ? Math.round(gapClock.gap(r.id, routeD, elapsed, r.d, virtSpeed))
    : -Math.round(gapClock.gap(mp.id, r.d, elapsed, routeD, r.speed / 3.6));
  let rank = 0, lines = 0;
  const mi = groups.findIndex((g) => g.riders.some((r) => r.me));
  const keep = new Set([0, mi - 1, mi, mi + 1]);
  for (const [gi, g] of groups.entries()) {
    const mine = gi === mi;
    if (!keep.has(gi)) { rank += g.riders.length; continue; }
    const h = document.createElement('li');
    h.className = `grp${mine ? ' mine' : ''}`;
    const gn = document.createElement('span'); gn.textContent = `${g.name}${g.riders.length > 1 ? ` · ${g.riders.length}` : ''}`;
    const gg = document.createElement('b'); gg.textContent = g.gapS < 1 ? 'tête' : `+${fmtGap(Math.round(g.gapS))}`;
    h.append(gn, gg);
    ul.append(h);
    if (mine) {
      const i = g.riders.findIndex((r) => r.me);
      g.riders.forEach((r, k) => {
        if (Math.abs(k - i) > 2) return;
        const sec = vsMe(r);
        line(r, rank + k + 1, r.me ? `${(r.d / 1000).toFixed(1).replace('.', ',')} km` : sec === 0 ? 'roue' : `${sec > 0 ? '+' : '−'}${fmtGap(Math.abs(sec))}`);
      });
    } else if (g.riders.length <= 2 && lines < 4) {
      g.riders.forEach((r, k) => line(r, rank + k + 1, ''));
      lines += g.riders.length;
    }
    rank += g.riders.length;
  }
}
const fmtKm = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const fmtGapM = (m: number) => (m < 1000 ? `${m} m` : fmtKm(m));
function fmtGap(s: number) { return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`; }
setInterval(renderRiders, 1000);

// ---- Compagnons hors parcours : ils roulent avec toi, devant puis derrière, sans jamais te semer ----
const MATE_LANES = [0, 2.4, -1.2, 0.2, 2.2, -0.9, 0.4, 2.4];
let mateT = 0;
function tickMates(dt: number) {
  const n = Math.min(botCount(), MATE_LANES.length), v = virtSpeed;
  mateT += dt * Math.min(1, v / 6); // à l'arrêt, tout le monde attend
  const names = makeBots(n, 1, 0, false);
  scenery.setMates(names.map((b, i) => {
    const m = (mateLegs[i] ??= { lag: 0 }), was = m.lag;
    if (dt) {
      // une attaque les distance eux aussi, puis ils reviennent
      m.lag += tire(m, b.wkgRel, push);
      if (!m.cracked) m.lag = Math.max(0, m.lag - Math.min(CHASE, 0.3 + m.lag * 0.1));
    }
    const amp = 9 + i * 3, w = 0.02 + i * 0.004, mid = [7, 16, -9, 30, -16, 42, 24, -24][i];
    return { id: b.id, name: b.first, kit: kitFor(b.id), lane: MATE_LANES[i], d: distance + mid + amp * Math.sin(mateT * w + i * 1.9) - m.lag, speed: running ? Math.max(0, v + was - m.lag + amp * w * Math.cos(mateT * w + i * 1.9) * Math.min(1, v / 6)) * 3.6 : 0 };
  }));
}
// à l'arrêt, ils sont déjà là
setInterval(() => { if (!running && mode !== 'route' && currentPage === 'ride') tickMates(0); }, 1000);

// ---- Course contre des coureurs virtuels ----
let raceCd = 0, raceTimer = 0, raceRows: ReturnType<typeof finalOrder> = [];
const raceCfg: RaceCfg = loadRaceCfg();
function endRaceMode() {
  clearInterval(raceTimer);
  if (!race) return;
  race = null;
  $('countdown').classList.add('hidden');
  scenery.setRace(false);
}
function openRace() {
  if (startedAt) { toast('Termine d’abord ta sortie en cours.'); showPage('ride'); return; }
  if (group.live || mp.racing) { toast('Quitte d’abord ton groupe pour faire une course en solo.'); return; }
  raceFind = false;
  renderRaceSheet();
  $('race-sheet').classList.remove('hidden');
}
/** Un circuit proposé pour la course : une boucle de l'appli, une trace à moi, ou le parcours déjà ouvert. */
interface RacePick { key: string; name: string; info: string; km: number; lib?: LibraryRoute; mine?: MyRoute; laps: number }
let raceFind = false; // la liste complète est ouverte
const frKm = (km: number) => `${Math.round(km) || 1} km`;
const isRace = (id: string) => RACES.some((c) => c.id === id);
function racePicks(): RacePick[] {
  const ofLib = (r: LibraryRoute): RacePick => {
    const km = knownKm(r) ?? approxKm(r);
    return { key: raceKey({ id: r.id, laps: 1 }), name: r.name, info: `${frKm(km)}, ${libEffort(r).toLowerCase()}`, km, lib: r, laps: 1 };
  };
  const mine = mineAll.map((m): RacePick => ({ key: `mine:${m.id}`, name: m.name, info: `${frKm(m.km)}, à toi`, km: m.km, mine: m, laps: 1 }));
  // d'abord les boucles : on y repasse devant la ligne de départ, comme sur une vraie course
  const real = LIBRARY.filter((r) => !isRace(r.id)).map(ofLib).sort((a, b) => Number(!!b.lib!.loop) - Number(!!a.lib!.loop) || a.km - b.km);
  const circuits = RACES.map((c): RacePick => { const lib = LIBRARY.find((r) => r.id === c.id)!; return { key: raceKey(c), name: c.name, info: c.info, km: (knownKm(lib) ?? approxKm(lib)) * c.laps, lib, laps: c.laps }; });
  const all = [...mine, ...real, ...circuits];
  if (route && !all.some((p) => p.name === route!.name || route!.name.startsWith(`${p.name}, `))) all.unshift({ key: 'now', name: route.name, info: `${frKm(route.lengthM / 1000)}, ton parcours ouvert`, km: route.lengthM / 1000, laps: 1 });
  return all;
}
/** Cinq circuits au plus : celui qui est choisi, mes dernières boucles, puis les circuits de l'appli. */
function shortPicks(all: RacePick[]): RacePick[] {
  const base = [
    ...all.filter((p) => p.key === 'now'),
    ...recents.map((r) => all.find((p) => p.name === r.name && p.laps === 1)).filter((p): p is RacePick => !!p && !(p.lib && isRace(p.lib.id))).slice(0, 2),
    ...RACES.map((c) => all.find((p) => p.key === raceKey(c))!),
  ].slice(0, 5);
  const sel = all.find((p) => p.key === raceCfg.course)!;
  return base.includes(sel) ? base : [sel, ...base.slice(0, 4)];
}
const pickHtml = (p: RacePick) => `<button data-v="${esc(p.key)}" class="${p.key === raceCfg.course ? 'on' : ''}"><b>${esc(p.name)}</b><span>${esc(p.info)}</span></button>`;
function renderRaceFound(all = racePicks()) {
  const q = $<HTMLInputElement>('rc-q').value;
  const hits = all.filter((p) => matches(q, p.km, p.name, p.lib?.description, p.lib?.region, p.lib?.dept, p.mine && 'mes parcours'));
  $('rc-found').innerHTML = hits.map(pickHtml).join('') || '<p class="hint">Aucun parcours trouvé. Essaie une ville ou une distance.</p>';
}
function renderRaceSheet() {
  const all = racePicks();
  if (!all.some((p) => p.key === raceCfg.course)) raceCfg.course = raceKey(RACES[0]);
  $('rc-course').innerHTML = shortPicks(all).map(pickHtml).join('');
  $('rc-other').textContent = `Autre parcours (${all.length})`;
  $('rc-main').classList.toggle('hidden', raceFind);
  $('rc-find').classList.toggle('hidden', !raceFind);
  if (raceFind) renderRaceFound(all);
  document.querySelectorAll<HTMLElement>('#rc-n button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === raceCfg.n));
  document.querySelectorAll<HTMLElement>('#rc-level button').forEach((b) => b.classList.toggle('on', b.dataset.v === raceCfg.level));
  const real = !!trainer?.connected && !isSim();
  $('rc-go').textContent = real ? 'Prendre le départ' : 'Prendre le départ en simulation';
  $('rc-connect').classList.toggle('hidden', real);
  $('rc-hint').textContent = real ? 'Pédale pour avancer : reste dans les roues pour t’abriter, garde des forces pour le sprint.'
    : 'Sans home trainer, tu règles ton effort avec les boutons moins et plus, ou les flèches du clavier.';
}
$('rc-course').onclick = $('rc-found').onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]'); if (b) { raceCfg.course = b.dataset.v!; raceFind = false; renderRaceSheet(); } };
$('rc-other').onclick = () => { $<HTMLInputElement>('rc-q').value = ''; raceFind = true; renderRaceSheet(); $('rc-found').scrollTop = 0; };
$('rc-back').onclick = () => { raceFind = false; renderRaceSheet(); };
$('rc-q').oninput = () => renderRaceFound();
$('rc-n').onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]'); if (b) { raceCfg.n = Number(b.dataset.v); renderRaceSheet(); } };
$('rc-level').onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]'); if (b) { raceCfg.level = b.dataset.v as RaceLevel; renderRaceSheet(); } };
$('rc-cancel').onclick = () => $('race-sheet').classList.add('hidden');
$('race-sheet').onclick = (e) => { if (e.target === $('race-sheet')) $('race-sheet').classList.add('hidden'); };
$('rc-connect').onclick = () => { $('race-sheet').classList.add('hidden'); $('devices').classList.remove('hidden'); };
$('rc-go').onclick = async () => {
  const go = $<HTMLButtonElement>('rc-go');
  go.disabled = true;
  try {
    saveRaceCfg(raceCfg);
    if (!trainer?.connected) await startSimulation();
    if (trainer instanceof SimulatedTrainer) { trainer.simMode = 'auto'; trainer.autoPct = 90; } // effort de course, réglable en route
    const c = racePicks().find((p) => p.key === raceCfg.course);
    let r = c?.key === 'now' ? route : undefined;
    if (c?.mine) r = parseGpx(c.mine.gpx, c.mine.name);
    else if (c?.lib) {
      r = parseGpx(await fetchLibraryGpx(c.lib), c.lib.name);
      if (c.laps > 1) r = { ...stretchRoute(r, r.lengthM * c.laps - 5), name: `${c.name}, ${c.laps} tours` };
    }
    if (!r) throw new Error('parcours introuvable');
    race = { level: LEVELS[raceCfg.level], n: raceCfg.n, state: 'grid', done: new Map(), name: `Course · ${r.name}` };
    $('minimap').classList.toggle('hidden', !!c?.lib?.virtual); // parcours imaginaire : pas de vraie carte
    selectMode('route');
    await useRoute(r);
    scenery.setRace(true);
    $('race-sheet').classList.add('hidden');
    showPage('ride');
    unlockAudio();
    renderSim(); renderRiders();
    raceCd = 5;
    const cd = $('countdown');
    const show = () => { cd.classList.toggle('word', raceCd <= 0); cd.textContent = raceCd > 0 ? String(raceCd) : 'Partez !'; cd.classList.remove('hidden'); if (coachOn()) beep(raceCd > 0 ? 700 : 1100, raceCd > 0 ? 120 : 400); };
    show();
    clearInterval(raceTimer);
    raceTimer = window.setInterval(() => {
      if (!race) return;
      if (--raceCd > 0) { show(); return; }
      clearInterval(raceTimer);
      show();
      setTimeout(() => cd.classList.add('hidden'), 1200);
      race.state = 'run';
      $('btn-start').click();
    }, 1000);
  } catch (e) { endRaceMode(); toast(`Course impossible : ${(e as Error).message}`); }
  finally { go.disabled = false; }
};
function finishRace(t: number) {
  if (!race || !route) return;
  race.state = 'end';
  raceRows = finalOrder(t, bots.map((b) => ({ id: b.id, name: b.first, d: b.d, v: b.v })), race.done, route.lengthM);
  showRaceEnd();
}
function showRaceEnd() {
  const place = raceRows.findIndex((r) => r.me) + 1, win = raceRows[0]?.time ?? 0;
  $('re-title').textContent = place === 1 ? 'Victoire !' : `${place}e sur ${raceRows.length}`;
  $('re-sub').textContent = race?.name ?? '';
  $('re-list').innerHTML = raceRows.map((r) => `<li class="${r.me ? 'me' : ''}"><span>${r.name}</span><b>${r.time === win ? fmtTime(Math.round(r.time)) : `+${fmtGap(Math.max(1, Math.round(r.time - win)))}`}</b></li>`).join('');
  $('race-end').classList.remove('hidden');
}
$('re-save').onclick = () => { $('race-end').classList.add('hidden'); $('btn-stop').click(); };

// Effort en simulation, sur un parcours ou en sortie libre : boutons (et flèches) sans ouvrir les options
/** Effort libre du test FTP (20 ou 2 × 8 min) : c'est à moi de choisir ma puissance, le home trainer ne l'impose pas. */
const ftpFree = () => mode === 'ftp' && !!ftpTest && !ftpTest.done && currentErgTarget() === undefined;
function renderEffort() {
  const b = trainer?.connected ? belt() : undefined, real = b instanceof Treadmill ? b : undefined;
  $('belt-go').classList.toggle('hidden', !real?.drives);
  if (real) $('belt-go').textContent = real.moving ? 'Arrêter le tapis' : 'Lancer le tapis';
  $('se-l').textContent = real?.drives ? `km/h · tapis à ${real.incline.toFixed(1).replace('.', ',')} %` : b ? 'km/h sur le tapis' : 'effort simulé';
  if (b) {
    $('sim-effort').classList.toggle('hidden', !!real && !real.drives);
    $('se-v').textContent = b.aim.toFixed(1).replace('.', ',');
    return;
  }
  const s = trainer instanceof SimulatedTrainer && (mode === 'route' || mode === 'free' || ftpFree()) && !currentWk() && !gearUsed() ? trainer : null;
  $('sim-effort').classList.toggle('hidden', !s);
  if (s) $('se-v').textContent = `${s.simMode === 'auto' ? Math.round((s.autoPct / 100) * ftp) : s.manualPower} W`;
}
function changeEffort(k: number, step = 1) {
  const b = belt();
  if (b) { b.nudge(k); renderEffort(); return; }
  if (!(trainer instanceof SimulatedTrainer)) return;
  if (trainer.simMode === 'auto') trainer.autoPct = Math.max(40, Math.min(simMaxPct(), trainer.autoPct + k * 5 * step));
  else trainer.manualPower = Math.max(0, Math.min(SIM_MAX_W, trainer.manualPower + k * 10 * step));
  renderSim(); renderEffort();
}
for (const b of document.querySelectorAll<HTMLButtonElement>('#sim-effort button')) {
  const k = Number(b.dataset.e);
  let timer = 0, held = false;
  const effortPct = () => (trainer instanceof SimulatedTrainer ? (trainer.simMode === 'auto' ? trainer.autoPct : (trainer.manualPower / ftp) * 100) : 0);
  const release = () => { clearTimeout(timer); timer = 0; };
  // bouton maintenu : l'effort défile jusqu'à un effort dur ; pour un sprint au-delà, il faut relâcher et appuyer encore
  b.onpointerdown = (e) => {
    if (e.button) return;
    release(); held = false;
    const sprint = effortPct() >= SIM_HARD_PCT;
    let n = 0;
    const repeat = () => {
      if (!b.offsetParent) return release();
      held = true;
      if (k > 0 && !sprint && effortPct() >= SIM_HARD_PCT) return release();
      changeEffort(k, sprint && ++n > 12 ? 3 : 1);
      timer = window.setTimeout(repeat, 100);
    };
    timer = window.setTimeout(repeat, 450);
  };
  b.onpointerup = release;
  b.onpointercancel = b.onpointerleave = () => { release(); held = false; };
  b.oncontextmenu = (e) => e.preventDefault();
  b.onclick = () => { if (held) held = false; else changeEffort(k); };
}
setInterval(renderEffort, 500);
// le navigateur dessine sans carte graphique : on le dit, c'est la première cause de saccades sur ordinateur
setInterval(() => {
  if (!scenery.soft || currentPage !== 'ride' || sessionStorage.getItem('softTold')) return;
  sessionStorage.setItem('softTold', '1');
  diag('3D sans carte graphique : accélération matérielle coupée dans le navigateur');
  toast('Ton navigateur n’utilise pas la carte graphique, l’image restera saccadée. Dans Chrome ou Edge : <b>Paramètres › Système</b>, active l’<b>accélération graphique</b>, puis relance le navigateur.');
}, 1500);

// ---- Plans d'entraînement ----
const icuCfg = loadIcu();
/** Prénom de la personne à qui sont les comptes reliés (Intervals.icu, Strava) dans ce profil. */
const PROPRIO = 'compteNom', prenom = () => localStorage.getItem('mpName')?.trim() ?? '';
if ((icuCfg.apiKey || stravaLinked()) && localStorage.getItem(PROPRIO) === null) localStorage.setItem(PROPRIO, prenom());
/**
 * La sortie finie est-elle bien celle du propriétaire des comptes ? Dans le doute, on demande : un proche a pu rouler sur cet appareil
 * après une invitation (elle change le prénom) ou par un lien, qui ne demande pas « Qui roule ? ».
 */
function cEstMoi(ou: string): boolean {
  const a = localStorage.getItem(PROPRIO) ?? prenom();
  if (a === prenom() && (personnes().length < 2 || sessionStorage.getItem('quiRoule'))) return true;
  if (confirm(`C’est ${a ? `bien ${a}` : 'bien toi'} qui a roulé ? La sortie va partir sur son compte ${ou}.`)) return true;
  toast('Sortie gardée sur cet appareil, rien n’a été envoyé.');
  return false;
}
/** Le plan en cours est-il recopié du calendrier Intervals.icu ? */
const suitIcu = () => loadPlanProgress()?.planId === 'goal' && !!loadGoalPlan()?.icu;
const SAISON_VIDE: Saison = { epreuves: [], jours: [0, 1, 2, 3, 5, 6], heures: 8, vma: 14, css: 120 };
/** Tout ce que la personne a fait : sorties de l'appli et, si le compte est relié, activités d'Intervals.icu. */
let chronoKm = '';
let actes: Acte[] = [], actesPrets = false, histoLu = 0;
let icuLu = 0, icuPanne = '', icuEnCours: Promise<void> | null = null;
interface WeekMeta { title: string }
function planFor(id: string) {
  if (id === 'goal') {
    const g = loadGoalPlan();
    if (!g) return null;
    return {
      id: 'goal', name: g.name, description: g.description,
      weeks: g.weeks.map((w) => w.sessions.map((x) => x.id)),
      meta: g.weeks.map((w): WeekMeta => ({ title: `${w.phase} · ${w.hours} h vélo${w.runMin ? ` + ${fmtMin(w.runMin)} CAP` : ''}${w.swimKm ? ` + ${String(w.swimKm).replace('.', ',')} km nage` : ''}${w.weightKg ? ` · ${String(w.weightKg).replace('.', ',')} kg` : ''} · dès le ${new Date(w.startDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` })),
    };
  }
  const p = PLANS.find((x) => x.id === id);
  return p ? { ...p, meta: p.weeks.map((_, i): WeekMeta => ({ title: `Semaine ${i + 1}` })) } : null;
}
const icuWorkouts = new Map<string, Workout>();
/** Une séance par son numéro ; « ~douce » en donne la version facile. Celles du plan tiennent compte du ressenti. */
function findWorkout(id: string): Workout | undefined {
  if (id.endsWith('~douce')) { const w = findWorkout(id.slice(0, -6)); return w && douce(w); }
  return workoutById(id) ?? loadCustom().find((w) => w.id === id) ?? icuWorkouts.get(id) ?? loadGoalPlan()?.weeks.flatMap((w) => w.sessions).filter((x) => x.id === id).map((x) => adapte(x, loadPlanProgress()?.adj))[0];
}

const planSelect = $<HTMLSelectElement>('plan-select');
function fillPlanSelect() {
  planSelect.innerHTML = '';
  for (const p of PLANS) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = `${p.name} (${p.weeks.length} sem.)`;
    planSelect.append(o);
  }
}
fillPlanSelect();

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
  $('g-tri').classList.toggle('hidden', f.group !== 'Triathlon');
  syncSpeed();
  updateVerdict();
}
const gTargetMin = () => Number(gIn('g-h').value) * 60 + Number(gIn('g-m').value);
/** moyenne ↔ temps : on saisit l'un, l'autre suit */
function syncSpeed() {
  const km = Number(gIn('g-km').value), t = gTargetMin();
  if (km && t) gIn('g-speed').value = (km / (t / 60)).toFixed(1);
}
function setTargetMin(t: number) {
  t = Math.round(t / 5) * 5;
  gIn('g-h').value = String(Math.floor(t / 60));
  gIn('g-m').value = String(t % 60);
}
gIn('g-speed').oninput = () => {
  const km = Number(gIn('g-km').value), v = Number(gIn('g-speed').value);
  if (km && v >= 10) { const t = (km / v) * 60; gIn('g-h').value = String(Math.floor(t / 60)); gIn('g-m').value = String(Math.round(t % 60)); }
  updateVerdict();
};
/** Niveau de départ : historique de l'appli, complété par ta saisie (et Intervals.icu si tu le demandes). */
let levelSrc = '';
async function prefillLevel() {
  gIn('g-ftp').value = String(ftp);
  gIn('g-weight').value = String(profile.weightKg);
  try {
    const rides = await listRides();
    const lv = levelFromRides(rides.filter((r) => !r.sport).map((r) => ({ startedAt: r.startedAt, durationS: r.durationS, avgPower: r.avgPower, np: rideNp(r), ftp: r.ftp })), ftp);
    const saved = JSON.parse(localStorage.getItem('goalLevel') ?? '{}') as { since?: string; brk?: number; runSince?: string; runBrk?: number; swimSince?: string; swimBrk?: number; css?: string; swimkm?: number; swims?: number; kg?: number; kgTarget?: number; hours?: number; longest?: number; ctl?: number; vma?: number; runkm?: number; runs?: number };
    gIn('g-cur-hours').value = String(saved.hours ?? (lv.hoursPerWeek || 4));
    gIn('g-longest').value = String(saved.longest ?? (lv.longestMin || 90));
    gIn('g-ctl').value = String(saved.ctl ?? Math.max(lv.ctl, Math.round((saved.hours ?? (lv.hoursPerWeek || 4)) * 7)));
    if (saved.kg) gIn('g-weight').value = String(saved.kg);
    gIn('g-weight-target').value = String(saved.kgTarget ?? gIn('g-weight').value);
    if (saved.vma) gIn('g-vma').value = String(saved.vma);
    if (saved.css) gIn('g-css').value = saved.css;
    for (const [id, v] of [['g-since', saved.since], ['g-run-since', saved.runSince], ['g-swim-since', saved.swimSince]] as const) if (v) $<HTMLSelectElement>(id).value = v;
    for (const [id, v] of [['g-break', saved.brk], ['g-run-break', saved.runBrk], ['g-swim-break', saved.swimBrk]] as const) if (v) gIn(id).value = String(v);
    syncBreakRows();
    if (saved.swimkm !== undefined) gIn('g-swimkm').value = String(saved.swimkm);
    if (saved.swims) gIn('g-swims').value = String(saved.swims);
    if (saved.runkm !== undefined) gIn('g-runkm').value = String(saved.runkm);
    if (saved.runs) gIn('g-runs').value = String(saved.runs);
    levelSrc = lv.count
      ? `D’après tes ${lv.count} sortie(s) enregistrée(s) dans l’appli : ${lv.hoursPerWeek} h/sem. ces 6 dernières semaines, CTL ${lv.ctl}. Si tu roules aussi dehors, corrige ou lis ta CTL sur Intervals.icu.`
      : 'Aucune sortie dans l’appli pour l’instant : indique ton volume actuel, ou lis ta forme sur Intervals.icu.';
    $('g-level-src').textContent = levelSrc;
  } catch { /* historique indisponible */ }
  updateVerdict();
}
function saveLevelInputs() {
  localStorage.setItem('goalLevel', JSON.stringify({ since: $<HTMLSelectElement>('g-since').value, brk: Number(gIn('g-break').value), runSince: $<HTMLSelectElement>('g-run-since').value, runBrk: Number(gIn('g-run-break').value), swimSince: $<HTMLSelectElement>('g-swim-since').value, swimBrk: Number(gIn('g-swim-break').value), css: gIn('g-css').value, swimkm: Number(gIn('g-swimkm').value), swims: Number(gIn('g-swims').value), kg: Number(gIn('g-weight').value), kgTarget: Number(gIn('g-weight-target').value), hours: Number(gIn('g-cur-hours').value), longest: Number(gIn('g-longest').value), ctl: Number(gIn('g-ctl').value), vma: Number(gIn('g-vma').value), runkm: Number(gIn('g-runkm').value), runs: Number(gIn('g-runs').value) }));
}
function goalLevel(): Level {
  const w = Number(gIn('g-weight').value) || profile.weightKg;
  return {
    ftp: Number(gIn('g-ftp').value) || ftp,
    massKg: w,
    systemKg: w + profile.bikeKg,
    cda: baseCda(),
    crr: phys.crr ?? crrOf(profile),
    ctl: Number(gIn('g-ctl').value) || 0,
    hoursPerWeek: Number(gIn('g-cur-hours').value) || 0,
    longestMin: Number(gIn('g-longest').value) || 0,
    source: levelSrc,
    since: $<HTMLSelectElement>('g-since').value as Since,
    breakMonths: Number(gIn('g-break').value) || 0,
  };
}
function goalInput(): GoalInput {
  const f = FORMATS.find((x) => x.id === gFormat.value)!;
  const level = goalLevel();
  const inp: GoalInput = {
    formatId: gFormat.value,
    raceDate: gIn('g-date').value,
    targetMin: gTargetMin(),
    distanceKm: Number(gIn('g-km').value) || undefined,
    climbM: Number(gIn('g-climb').value),
    ftp: level.ftp,
    massKg: level.systemKg,
    peakHours: Math.max(3, Number(gIn('g-hours').value) || 8),
    sessionsPerWeek: Math.max(3, Math.min(6, Number(gIn('g-sessions').value) || 4)),
    minHours: Number(gIn('g-min-hours').value) || undefined,
    level,
    weight: Number(gIn('g-weight-target').value) > 30 ? { startKg: level.massKg, targetKg: Number(gIn('g-weight-target').value) } : undefined,
    swim: f.group === 'Triathlon' ? { cssS: parsePace100(gIn('g-css').value) || 120, kmPerWeek: Number(gIn('g-swimkm').value) || 0, sessions: Math.max(1, Math.min(3, Number(gIn('g-swims').value) || 2)), since: $<HTMLSelectElement>('g-swim-since').value as Since, breakMonths: Number(gIn('g-swim-break').value) || 0 } : undefined,
    run: f.group === 'Triathlon' ? { vmaKmh: Number(gIn('g-vma').value) || 14, kmPerWeek: Number(gIn('g-runkm').value) || 0, sessions: Math.max(1, Math.min(4, Number(gIn('g-runs').value) || 2)), since: $<HTMLSelectElement>('g-run-since').value as Since, breakMonths: Number(gIn('g-run-break').value) || 0 } : undefined,
  };
  aimInfo = null;
  if (gIn('g-aim').checked && inp.raceDate && inp.targetMin >= 10) {
    aimInfo = aimVolume({ km: inp.distanceKm ?? f.bikeKm, climbM: inp.climbM ?? f.climbM, targetMin: inp.targetMin, raceDate: inp.raceDate, peakHours: inp.peakHours, triathlon: f.group === 'Triathlon', weight: inp.weight, formatId: inp.formatId }, level);
    inp.peakHours = Math.max(3, aimInfo.peak, inp.minHours ?? 0);
    inp.aim = true;
    gIn('g-hours').value = String(inp.peakHours);
  }
  gIn('g-hours').disabled = gIn('g-aim').checked;
  if (inp.minHours) {
    // au-delà de ~2 h 40 par séance, ça ne tient plus : on ajoute une séance
    const need = Math.min(6, Math.ceil(inp.minHours / 2.7));
    if (inp.sessionsPerWeek < need) { inp.sessionsPerWeek = need; gIn('g-sessions').value = String(need); }
  }
  if (inp.minHours && inp.peakHours < inp.minHours) { inp.peakHours = inp.minHours; gIn('g-hours').value = String(inp.minHours); }
  localStorage.setItem('goalMinHours', gIn('g-min-hours').value);
  return inp;
}
let aimInfo: ReturnType<typeof aimVolume> | null = null;
const fmtDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
function updateVerdict() {
  const inp = goalInput();
  if (!inp.raceDate || inp.targetMin < 10) { $('g-verdict').textContent = ''; return; }
  const a = assess(inp);
  const o = a.outlook!;
  const lv = inp.level!;
  const color = o.chance >= 60 ? '#3ad07a' : o.chance >= 30 ? '#ff8a2b' : '#e5484d';
  const kmh = ((inp.distanceKm ?? 0) / (inp.targetMin / 60)).toFixed(1).replace('.', ',');
  const realKmh = ((inp.distanceKm ?? 0) / (o.realisticMin / 60)).toFixed(1).replace('.', ',');
  let html = `<div class="chance"><span class="chance-n" style="color:${color}">${o.chance} %</span><span style="flex:1"><b style="color:${color}">${VERDICT_LABEL[a.verdict]}</b><br><small>chances de réussir au ${fmtDate(inp.raceDate)}</small><span class="chance-bar"><i style="width:${o.chance}%;background:${color}"></i></span></span></div>
    Pour ${inp.distanceKm} km et ${inp.climbM} m de D+ à <b>${kmh} km/h</b> (${FORMATS.find((x) => x.id === inp.formatId)!.group === 'Triathlon' ? 'seul, en position aéro' : 'en profitant des roues dans les groupes'}), il faut rouler autour de <b>${o.req.cruiseW} W</b> (${(o.req.cruiseW / (o.raceWeightKg ?? lv.massKg)).toFixed(1).replace('.', ',')} W/kg) : c’est ${o.req.pct} % d’une FTP de <b>${o.req.ftp} W</b>.<br>
    Ta FTP aujourd’hui : <b>${lv.ftp} W</b>. Dans ${Math.round(o.weeks)} semaines, avec ${inp.peakHours} h/sem. au pic et une CTL de départ de ${lv.ctl}, on peut attendre environ <b>${o.expected.mean} W</b> (+${o.expected.gainPct} %, à ±${Math.round(o.expected.sigma)} W selon ta réponse à l’entraînement).`;
  const wp = inp.weight;
  if (wp && wp.targetKg < wp.startKg && o.raceWeightKg !== undefined) {
    const lost = wp.startKg - o.raceWeightKg, need = Math.ceil((wp.startKg - wp.targetKg) / 0.5) + 1;
    $('g-weight-hint').textContent = o.raceWeightKg <= wp.targetKg + 0.05
      ? `Perte prudente de 0,5 kg/sem. au plus : ${wp.targetKg} kg atteints avant le jour J.`
      : `À 0,5 kg/sem. au plus, tu seras à ${o.raceWeightKg.toFixed(1).replace('.', ',')} kg le jour J (−${lost.toFixed(1).replace('.', ',')} kg). Il faudrait ${need} semaines pour atteindre ${wp.targetKg} kg.`;
    html += `<br>Poids prévu le jour J : <b>${o.raceWeightKg.toFixed(1).replace('.', ',')} kg</b> (−${lost.toFixed(1).replace('.', ',')} kg), soit ${(o.expected.mean / o.raceWeightKg).toFixed(2).replace('.', ',')} W/kg avec la FTP attendue, contre ${(lv.ftp / wp.startKg).toFixed(2).replace('.', ',')} aujourd’hui. Le calcul de vitesse et de chances en tient compte.`;
  } else $('g-weight-hint').textContent = 'Indique un poids visé plus bas pour que le plan en tienne compte (0,5 kg/sem. au plus).';
  const rw = restartWeeks(lv.since, lv.breakMonths);
  const c0 = startCtl(lv.ctl, lv.hoursPerWeek, lv.since, lv.breakMonths);
  if (rw || c0 !== lv.ctl) html += `<br>${lv.since === 'restart' ? `Reprise après ${lv.breakMonths} mois d’arrêt` : 'Pratique récente'} : plan construit comme pour une CTL de ${c0}${c0 !== lv.ctl ? ` (au lieu de ${lv.ctl})` : ''}, ${rw ? `${rw} semaine${rw > 1 ? 's' : ''} d’endurance seule avant l’intensité, ` : ''}montée en charge de ${Math.round((sinceOf(lv.since).ramp - 1) * 100)} % par semaine au plus. La marge d’incertitude est plus large et les chances ne dépassent jamais celles d’un cycliste régulier depuis plus de 6 mois.`;
  if (o.enduranceGapMin > 20) html += `<br>Ta plus longue sortie récente (${lv.longestMin} min) est loin de la durée de l’épreuve : le plan allongera progressivement la sortie longue.`;
  html += `<br>Temps réaliste à cette date (3 chances sur 4) : <b>${fmtMin(o.realisticMin)}</b>, soit ${realKmh} km/h.`;
  if (o.dateOk && o.chance < 75) html += `<br>Date compatible avec ton objectif : <b>${fmtDate(o.dateOk.date)}</b> (${o.dateOk.chance} % de chances).`;
  else if (!o.dateOk) html += `<br>Même dans un an, l’objectif reste peu probable avec ce volume : vise plutôt ${realKmh} km/h, ou plus d’heures d’entraînement.`;
  if (aimInfo) {
    html += `<h4 class="g-sub">Viser l’objectif</h4>Volume de vélo visé au pic : <b>${String(aimInfo.peak).replace('.', ',')} h/sem.</b>${aimInfo.peak < aimInfo.hours ? ` (il en faudrait ${String(aimInfo.hours).replace('.', ',')})` : ''}, atteint en montant de 10 % par semaine au plus, avec une semaine allégée sur quatre.`;
    html += aimInfo.dateOk ? `<br>Avec ce volume, les 75 % de chances sont atteints le <b>${fmtDate(aimInfo.dateOk.date)}</b>.` : '<br>Même avec ce volume, 75 % de chances ne sont pas atteignables dans l’année.';
    const warn = [...aimInfo.warnings];
    if (FORMATS.find((x) => x.id === inp.formatId)!.group === 'Triathlon' && inp.run && inp.swim) {
      const tv = TRI_VOLUME[inp.formatId];
      const tot = aimInfo.peak + Math.max(tv.runKm, inp.run.kmPerWeek) / (inp.run.vmaKmh * 0.7) + (Math.max(tv.swimKm, inp.swim.kmPerWeek) * 10 * (inp.swim.cssS + 12)) / 3600;
      if (tot > 15) warn.push(`Au total, environ ${fmtMin(tot * 60)} d’entraînement par semaine au pic (3 sports) : c’est beaucoup, garde au moins un jour de repos complet.`);
    }
    if (warn.length) html += `<div class="warn">${warn.map((w) => w).join('<br>')}</div>`;
  }
  html += volumeHtml(inp, lv);
  html += `<br><small>Les blocs « allure course » du plan seront à ${a.racePct} % de ta FTP.</small><div class="alt">`;
  if (o.dateOk && o.chance < 75) html += `<button type="button" class="ghost" data-date="${o.dateOk.date}">Prendre le ${fmtDate(o.dateOk.date)}</button>`;
  if (o.chance < 75) html += `<button type="button" class="ghost" data-time="${o.realisticMin}">Viser ${realKmh} km/h</button>`;
  html += '</div>';
  $('g-verdict').innerHTML = html;
  $('g-verdict').querySelector<HTMLButtonElement>('[data-date]')?.addEventListener('click', (e) => { gIn('g-date').value = (e.currentTarget as HTMLElement).dataset.date!; updateVerdict(); });
  $('g-verdict').querySelector<HTMLButtonElement>('[data-time]')?.addEventListener('click', (e) => { setTargetMin(Number((e.currentTarget as HTMLElement).dataset.time)); syncSpeed(); updateVerdict(); });
}
/** Volume théorique pour réussir, par discipline, comparé au volume actuel, et chances selon le volume de vélo. */
function volumeHtml(inp: GoalInput, lv: Level) {
  const f = FORMATS.find((x) => x.id === inp.formatId)!;
  const oin = { km: inp.distanceKm ?? f.bikeKm, climbM: inp.climbM ?? f.climbM, targetMin: inp.targetMin, raceDate: inp.raceDate, peakHours: inp.peakHours, triathlon: f.group === 'Triathlon', weight: inp.weight, formatId: inp.formatId };
  const v = volumeForChance(oin, lv);
  const kmh = steadySpeed(lv.ftp * 0.68, 0, lv) * 3.6 * 0.9; // allure d'endurance dehors, relances comprises
  const fm = FORMAT_MIN[f.id];
  const bikePeak = Math.max(v.need ?? 16, fm?.bikeH ?? 0);
  const row = (sport: string, now: string, peak: string, avg: string) => `<tr><td>${sport}</td><td>${now}</td><td><b>${peak}</b></td><td>${avg}</td></tr>`;
  const longNeed = Math.max(fm?.longMin ?? 0, Math.min(inp.targetMin * 0.85, 300));
  let rows = row('Vélo', `${lv.hoursPerWeek} h`, v.need ? `${bikePeak} h · ${Math.round(bikePeak * kmh)} km` : '> 16 h', v.need ? `${Math.round(bikePeak * 0.75 * 2) / 2} h · ${Math.round(bikePeak * 0.75 * kmh)} km` : '—');
  rows += row('↳ Sortie longue', `${fmtMin(lv.longestMin)}`, fmtMin(longNeed), '—');
  let totalPeak = bikePeak, totalNow = lv.hoursPerWeek;
  if (f.group === 'Triathlon' && inp.run && inp.swim) {
    const tv = TRI_VOLUME[f.id];
    const runH = (km: number) => km / (inp.run!.vmaKmh * 0.7);
    const swimH = (km: number) => (km * 10 * (inp.swim!.cssS + 12)) / 3600;
    const runPeak = Math.max(tv.runKm, inp.run.kmPerWeek), swimPeak = Math.max(tv.swimKm, inp.swim.kmPerWeek);
    rows += row('Course à pied', `${inp.run.kmPerWeek} km`, `${runPeak} km · ${fmtMin(runH(runPeak) * 60)}`, `${Math.round(runPeak * 0.75)} km`);
    rows += row('Natation', `${inp.swim.kmPerWeek} km`, `${swimPeak} km · ${fmtMin(swimH(swimPeak) * 60)}`, `${Math.round(swimPeak * 0.75 * 10) / 10} km`);
    totalPeak += runH(runPeak) + swimH(swimPeak);
    totalNow += runH(inp.run.kmPerWeek) + swimH(inp.swim.kmPerWeek);
    const tp = Math.max(totalPeak, fm?.totalH ?? 0);
    rows += row('Total', fmtMin(totalNow * 60), v.need ? fmtMin(tp * 60) : `> ${fmtMin(tp * 60)}`, v.need ? fmtMin(tp * 0.75 * 60) : '—');
  }
  const chances = v.table.map((t) => `${String(t.h).replace('.', ',')} h : <b>${t.chance} %</b>`).join(' · ');
  const warn: string[] = [];
  if (fm && inp.peakHours < fm.bikeH) warn.push(`${String(inp.peakHours).replace('.', ',')} h de vélo au pic, c’est trop peu pour ce format : compte au moins ${fm.bikeH} h, avec une sortie longue de ${fmtMin(longNeed)}.`);
  if (!lv.hoursPerWeek) warn.push('Ton volume de vélo actuel est à 0 h : l’appli ne voit que les sorties faites sur le home trainer. Indique ton vrai volume (sorties dehors comprises) dans « Vélo actuellement ».');
  return `${warn.length ? `<div class="warn">${warn.map((w) => w).join('<br>')}</div>` : ''}<h4 class="g-sub">Volume pour réussir (3 chances sur 4)</h4>
    <table class="vol"><tr><th></th><th>Actuel</th><th>Au pic</th><th>Moyenne</th></tr>${rows}</table>
    <small>Chances selon tes heures de vélo au pic : ${chances}.${f.group === 'Triathlon' ? ' Les repères CAP et natation sont ceux qu’il faut pour finir bien le format, sans te griller pour le vélo.' : ''}</small>`;
}
function syncBreakRows() {
  for (const k of ['', 'run-', 'swim-']) $(`g-${k}break-row`).classList.toggle('hidden', $<HTMLSelectElement>(`g-${k}since`).value !== 'restart');
}
for (const id of ['g-since', 'g-run-since', 'g-swim-since', 'g-break', 'g-run-break', 'g-swim-break'])
  $(id).addEventListener(id.includes('since') ? 'change' : 'input', () => { syncBreakRows(); saveLevelInputs(); updateVerdict(); });
gFormat.onchange = () => { gIn('g-date').value = ''; applyFormatDefaults(); };
gIn('g-min-hours').value = localStorage.getItem('goalMinHours') ?? '';
for (const id of ['g-date', 'g-km', 'g-climb', 'g-sessions', 'g-hours', 'g-min-hours', 'g-ftp', 'g-weight', 'g-weight-target', 'g-cur-hours', 'g-longest', 'g-ctl', 'g-vma', 'g-runkm', 'g-runs', 'g-css', 'g-swimkm', 'g-swims', 'g-aim'])
  gIn(id).oninput = () => { if (id === 'g-km') syncSpeed(); saveLevelInputs(); updateVerdict(); };
for (const id of ['g-h', 'g-m']) gIn(id).oninput = () => { syncSpeed(); updateVerdict(); };
$('goal-form').addEventListener('toggle', () => { if (($('goal-form') as HTMLDetailsElement).open) prefillLevel(); });
$('g-icu').onclick = async () => {
  const cfg = loadIcu();
  if (!cfg.apiKey) { alert('Configure d’abord Intervals.icu (Appareils › Intervals.icu).'); return; }
  try {
    const [fit, f] = await Promise.all([icuFitness(cfg), icuFtp(cfg).catch(() => undefined)]);
    if (fit) gIn('g-ctl').value = String(fit.ctl);
    if (f) gIn('g-ftp').value = String(f);
    levelSrc = `Forme lue sur Intervals.icu : CTL ${fit?.ctl ?? '?'} (toutes tes activités)${f ? `, FTP ${f} W` : ''}.`;
    $('g-level-src').textContent = levelSrc;
    saveLevelInputs();
    updateVerdict();
  } catch (e) { alert(`Intervals.icu : ${(e as Error).message}`); }
};
$('g-create').onclick = () => {
  const inp = goalInput();
  if (!inp.raceDate) { alert('Choisis la date de l’épreuve.'); return; }
  if (loadPlanProgress() && !confirm('Remplacer ton plan en cours ?')) return;
  const plan = generatePlan(inp);
  saveGoalPlan(plan);
  savePlanProgress({ planId: 'goal', startedAt: new Date().toISOString(), done: [] });
  ($('goal-form') as HTMLDetailsElement).open = false;
  renderPlan();
  window.scrollTo(0, 0);
};
applyFormatDefaults();
planSelect.onchange = () => renderPlan();

$('plan-start').onclick = () => {
  if (loadPlanProgress() && !confirm('Remplacer ton plan en cours ?')) return;
  savePlanProgress({ planId: planSelect.value, startedAt: new Date().toISOString(), done: [] });
  renderPlan();
  window.scrollTo(0, 0);
};

function startPlanSession(key: string, workoutId: string) {
  if (withGroup()) return;
  const found = findWorkout(workoutId);
  if (!found) return;
  const w = key ? adapte(found, workoutById(workoutId) ? loadPlanProgress()?.adj : 0) : found; // celles du plan sur mesure le sont déjà
  workout = w;
  if (!select.querySelector(`option[value="${w.id}"]`)) {
    select.querySelectorAll('option.plan-opt').forEach((o) => o.remove());
    const o = document.createElement('option');
    o.value = w.id;
    o.className = 'plan-opt';
    o.textContent = w.name;
    select.prepend(o);
  }
  select.value = w.id;
  planSessionKey = key;
  selectMode('workout');
  showPage('ride');
  drawWorkout();
}

/** Plan simple laissé de côté : il a attendu, on le recale sur la semaine en cours sans rien demander. */
function recalePlan() {
  const g = loadGoalPlan(), prog = loadPlanProgress();
  if (!g || prog?.planId !== 'goal') return;
  if (g.saison) { recaleSaison(g, prog); return; }
  const d = decale(g, prog);
  if (!d) return;
  d.prog.mot = `Ton plan t’a attendu ${d.semaines} semaine${d.semaines > 1 ? 's' : ''}. ${d.semaines > 1 ? 'On repart un peu en arrière et un peu moins fort.' : 'On reprend où tu en étais.'}`;
  saveGoalPlan(d.plan); savePlanProgress(d.prog);
}

const jourMois = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const hardest = (w: Workout) => Math.max(0, ...w.steps.filter((x) => x.durationS >= 10).map((x) => Math.max(x.from, x.to)));
const canSoften = (w: Workout) => !(w as GoalSession).sport && !isFtpTest(w) && (hardest(w) > 76 || totalDuration(w) > 2700);

function renderPlan() {
  recalePlan();
  renderSaison();
  const prog = loadPlanProgress();
  const plan = planFor(prog?.planId ?? '');
  $('pf-now').classList.toggle('hidden', !plan);
  $('pf-new-t').textContent = plan ? 'Changer de plan' : 'Créer mon plan';
  $('pf-stop').classList.toggle('hidden', !plan);
  $<HTMLDetailsElement>('pf-new').open = !plan;
  const suivi = suitIcu();
  $('plan-icu').classList.toggle('hidden', !plan || suivi); // ces séances en viennent : les renvoyer les doublerait
  $('plan-icu-hint').classList.toggle('hidden', !plan || suivi);
  renderPi();
  const lib = PLANS.find((x) => x.id === planSelect.value) ?? PLANS[0];
  $('plan-desc').textContent = lib.description;
  const weeks = $('plan-weeks');
  weeks.innerHTML = '';
  if (!prog || !plan) return;
  const g = plan.id === 'goal' ? loadGoalPlan() : null;
  const n = g ? prochaine(g, prog.done) : nextSession(plan, prog);
  const total = plan.weeks.flat().length, wNow = g ? semaineDe(g) : n?.week ?? -1;
  $('pf-name').textContent = plan.name;
  $('pf-bar').style.width = `${(prog.done.length / Math.max(1, total)) * 100}%`;
  $('pf-count').textContent = `${prog.done.length} séance${prog.done.length > 1 ? 's' : ''} faite${prog.done.length > 1 ? 's' : ''} sur ${total}${g?.saison ? ' cette saison' : g && !g.icu ? ` · ${g.simple ? 'fin' : 'épreuve'} le ${jourMois(g.input.raceDate)}` : ''}`;
  // épreuve à date fixe : le plan ne peut pas attendre, on propose de le refaire
  const vide = g && !g.simple && !g.icu && !g.saison && wNow >= 0 ? absence(g, prog.done).semaines : 0;
  $('pf-redo').classList.toggle('hidden', !vide);
  const mot = vide ? `${vide > 1 ? `${vide} semaines` : 'Une semaine'} sans séance faite. Tu peux continuer comme prévu, ou refaire le plan à partir d’aujourd’hui.` : prog.mot ?? (prog.adj ? `Efforts ${prog.adj < 0 ? 'baissés' : 'augmentés'} de ${Math.abs(prog.adj)} % d’après ton ressenti.` : '');
  $('pf-mot').textContent = mot;
  $('pf-mot').classList.toggle('hidden', !mot);
  $('plan-next').textContent = n ? '' : g?.icu ? 'Rien d’autre de prévu pour l’instant. Saisis ta semaine sur Intervals.icu, elle arrivera ici.' : 'Plan terminé, bravo ! Tu peux en créer un autre juste en dessous.';
  if (!n && !g?.icu) $<HTMLDetailsElement>('pf-new').open = true;
  // une saison est longue : on montre la semaine en cours et les quatre suivantes, le reste se déplie
  const range = (titre: string) => { const d = document.createElement('details'); d.className = 'sa-suite'; d.innerHTML = `<summary>${titre}</summary>`; return d; };
  const avant = g?.saison && wNow > 0 ? range('Les semaines passées') : null, apres = g?.saison && plan.weeks.length > Math.max(0, wNow) + 5 ? range('La suite de la saison') : null;
  if (avant) weeks.append(avant);
  plan.weeks.forEach((ids, wi) => {
    const box = document.createElement('details');
    box.className = 'plan-week';
    box.open = wi === wNow || (wNow < 0 && wi === n?.week);
    const phase = g?.weeks[wi].phase ?? '', faits = ids.filter((_, i) => prog.done.includes(`${wi}-${i}`)).length;
    const when = wi === wNow ? 'Cette semaine' : g ? `Semaine du ${jourMois(g.weeks[wi].startDate)}` : `Semaine ${wi + 1}`;
    box.innerHTML = `<summary><b>${when}</b><small>${esc(phase)}${phase ? ' · ' : ''}${faits}/${ids.length} faites</small></summary>${phase ? `<p class="hint">${expliquePhase(phase)} ${g!.weeks[wi].vers ? `Cap sur ${esc(g!.weeks[wi].vers!)}. ` : ''}${g!.simple ? '' : esc(plan.meta[wi].title.split(' · ').slice(1, -1).join(' · '))}</p>` : ''}${g?.saison && wNow >= 0 && wi <= wNow ? `<p class="hint">Fait : ${faitSemaine(g.weeks[wi].startDate)}</p>` : ''}`;
    const order = ids.map((id, i) => ({ id, i, w: findWorkout(id)! })).sort((a, b) => (g ? ((a.w as GoalSession).day ?? 9) - ((b.w as GoalSession).day ?? 9) : 0));
    for (const { id, i, w: base } of order) box.append(planRow(g, prog, wi, i, g ? base : adapte(base, prog.adj), id, n?.week === wi && n.index === i));
    // les dessins ont besoin de la largeur réelle
    box.addEventListener('toggle', () => drawPlanRows(box));
    (avant && wi < wNow ? avant : apres && wi >= Math.max(0, wNow) + 5 ? apres : weeks).append(box);
  });
  if (apres) weeks.append(apres);
  requestAnimationFrame(() => weeks.querySelectorAll<HTMLElement>('.plan-week[open]').forEach(drawPlanRows));
}
const rowWorkout = new WeakMap<HTMLCanvasElement, Workout>();
function drawPlanRows(box: HTMLElement) {
  box.querySelectorAll('canvas').forEach((c) => { const w = rowWorkout.get(c); if (w) drawWorkoutOn(c, w, false); });
}
/** Une séance du plan : une ligne ; on l'ouvre pour savoir à quoi elle sert, la rouler, l'alléger ou la déplacer. */
function planRow(g: GoalPlan | null, prog: PlanProgress, wi: number, i: number, w: Workout, id: string, isNext: boolean) {
  const key = `${wi}-${i}`, done = prog.done.includes(key), gs = w as GoalSession;
  const missed = !done && !!g && dateDe(g, wi, i) < dayKey(new Date());
  const row = document.createElement('details');
  row.className = `plan-row ${gs.sport ?? ''} ${done ? 'done' : missed ? 'missed' : ''} ${isNext ? 'next' : ''}`;
  row.open = isNext;
  const day = g ? dayName(gs.day) : `${i + 1}`;
  const test = isFtpTest(w), mins = test ? 'environ 20 min' : fmtMin(totalDuration(w) / 60);
  row.innerHTML = `<summary><em class="day">${day}</em><span><b>${esc(w.name)}</b><small>${gs.sport || test ? '' : effortHtml(workoutEffort(hardest(w), totalDuration(w) / 60))}${mins}${done ? ' · faite' : missed ? ' · passée' : ''}</small></span></summary>
    ${gs.sport ? '' : '<canvas></canvas>'}<p>${esc(gs.note ?? pourquoi(w))}</p>${missed ? '<p class="hint">Pas grave : inutile de la rattraper, passe à la suivante.</p>' : ''}<div class="plan-acts"></div>`;
  const c = row.querySelector('canvas'), acts = row.querySelector('.plan-acts')!;
  if (c) { rowWorkout.set(c, w); row.addEventListener('toggle', () => drawWorkoutOn(c, w, false)); }
  const btn = (label: string, cls: string, go: () => void) => { const b = document.createElement('button'); b.className = cls; b.textContent = label; b.onclick = go; acts.append(b); return b; };
  if (!gs.sport) btn(done ? 'La refaire' : 'Rouler', isNext ? 'main' : 'secondary', () => startPlanSession(key, id));
  if (!done && canSoften(w)) btn('Version douce', 'ghost', () => startPlanSession(key, `${id}~douce`));
  btn(done ? 'Pas faite' : 'Déjà faite', 'ghost', () => {
    savePlanProgress({ ...prog, done: done ? prog.done.filter((k) => k !== key) : [...prog.done, key] });
    if (g?.saison) { g.weeks[wi].sessions[i].pasFaite = done || undefined; saveGoalPlan(g); }
    renderPlan();
  });
  // « C'était comment ? » après une séance dure à pied ou dans l'eau : les allures de la suite s'ajustent
  if (g?.saison && done && gs.dure && (gs.sport === 'run' || gs.sport === 'swim')) {
    const sport = gs.sport, q = document.createElement('p'), box = document.createElement('div');
    q.className = 'hint'; box.className = 'feel';
    q.textContent = gs.avis ? { facile: 'Trop facile : la suite est un peu plus rapide.', bien: 'Bien dosée : on continue comme ça.', dur: 'Trop dure : la suite est un peu moins rapide.' }[gs.avis] : 'C’était comment ?';
    if (!gs.avis) for (const [label, avis] of [['Trop facile', 'facile'], ['Bien', 'bien'], ['Trop dur', 'dur']] as const) {
      const b = document.createElement('button');
      b.className = 'secondary'; b.textContent = label;
      b.onclick = () => { g.weeks[wi].sessions[i].avis = avis; saveGoalPlan(g); saisonChange(ressentir(lireSaison(), sport, avis)); };
      box.append(b);
    }
    row.append(q, box);
  }
  if (g && !g.icu && !done && gs.sport !== 'race') { // sur Intervals.icu, c'est là-bas qu'on déplace
    const move = document.createElement('div');
    move.className = 'chips wrap plan-days hidden';
    ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach((d, k) => {
      const b = document.createElement('button');
      b.className = `chip-f${k === gs.day ? ' on' : ''}`;
      b.textContent = d;
      b.setAttribute('aria-label', dayName(k));
      b.onclick = () => { g.weeks[wi].sessions[i].day = k; saveGoalPlan(g); renderPlan(); };
      move.append(b);
    });
    btn('Changer de jour', 'ghost', () => move.classList.toggle('hidden'));
    row.append(move);
  }
  return row;
}

// ---- Objectifs A, B, C et plan de saison ----
function lireSaison(): Saison {
  try {
    const l = JSON.parse(localStorage.getItem('goalLevel') ?? '{}') as { vma?: number; css?: string }, css = l.css ? parsePace100(l.css) : 0;
    return { ...SAISON_VIDE, ...(l.vma ? { vma: l.vma } : {}), ...(css >= 60 && css <= 240 ? { css } : {}), ...JSON.parse(localStorage.getItem('saison') ?? '{}') };
  } catch { return { ...SAISON_VIDE }; }
}
async function lireHisto() {
  const depuis = plusJours(dayKey(new Date()), -400);
  const heure = (x: string) => { const d = new Date(x); return `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  let icu: Acte[] = [];
  try { icu = icuCfg.apiKey ? JSON.parse(localStorage.getItem('histoIcu') ?? '[]') as Acte[] : []; } catch { /* relu juste après */ }
  // la lecture d'Intervals.icu passe avant tout calcul, sinon le plan repartirait d'un historique incomplet
  if (icuCfg.apiKey && Date.now() - histoLu > 15 * 60000 && (lireSaison().epreuves.length || currentPage === 'plan')) {
    histoLu = Date.now();
    try { icu = await icuActivites(icuCfg, depuis); localStorage.setItem('histoIcu', JSON.stringify(icu)); }
    catch (e) { histoLu = 0; diag(`✗ Intervals.icu historique : ${(e as Error).message}`); }
  }
  const appli = (await listRides().catch(() => [])).map((r): Acte => ({ debut: heure(r.startedAt), sport: r.sport ?? 'bike', min: Math.round(r.durationS / 60), km: Math.round(r.distanceM / 100) / 10 })).filter((x) => x.debut >= depuis);
  actes = reunir(appli, icu); actesPrets = true;
  const g = loadGoalPlan(), prog = loadPlanProgress();
  if (g?.saison && prog?.planId === 'goal') {
    const done = cocher(g, prog, actes);
    if (done.length !== prog.done.length) savePlanProgress({ ...prog, done });
  }
  if (currentPage === 'plan') renderPlan(); else if (currentPage === 'home' && g?.saison) void renderToday();
}
const nb1 = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
function faitSemaine(lundi: string) {
  const [v] = semainesFaites(actes, plusJours(lundi, 7), 1);
  return [v.bike ? `${fmtMin(v.bike * 60)} de vélo` : '', v.run ? `${nb1(v.run)} km à pied` : '', v.swim ? `${nb1(v.swim)} km de nage` : ''].filter(Boolean).join(', ') || 'rien d’enregistré';
}
/** Au premier passage de chaque semaine, la suite est recalculée sur ce qui a vraiment été fait. Jamais pendant une séance. */
function recaleSaison(g: GoalPlan, prog: PlanProgress) {
  if (!actesPrets || running || planSessionKey || g.saison!.recale! >= lundiDe(new Date())) return;
  const part = partFaite(g, prog.done), r = planSaison(g.saison!, actes, { plan: g, prog });
  if (!r) return;
  r.prog.mot = part === null ? undefined : part < 70 ? `Semaine passée faite à ${part} %. La suite repart de ce que tu as vraiment fait, sans rien rattraper.` : 'Bonne semaine. La suite est recalculée sur ce que tu as fait.';
  saveGoalPlan(r.plan); savePlanProgress(r.prog);
}
/** Un objectif ou un réglage a changé : la saison en cours s'adapte tout de suite, ce qui est fait reste coché. */
function saisonChange(s: Saison) {
  localStorage.setItem('saison', JSON.stringify(s));
  const g = loadGoalPlan(), prog = loadPlanProgress();
  if (g?.saison && prog?.planId === 'goal' && actesPrets && !planSessionKey) {
    const r = planSaison(s, actes, { plan: g, prog });
    if (r) { saveGoalPlan(r.plan); savePlanProgress(r.prog); } else toast('Plus aucune épreuve à venir : ajoutes-en une pour continuer.');
  }
  renderPlan();
}
let saEdit: Epreuve | null = null, saPrio: Prio = 'A';
const saIn = (id: string) => $<HTMLInputElement>(id);
/** Temps visé avant une course à pied, temps réalisé après. */
function champTemps() {
  const d = saIn('sa-date').value;
  $('sa-temps-l').classList.toggle('hidden', TYPES[$<HTMLSelectElement>('sa-format').value]?.genre !== 'run');
  $('sa-temps-t').textContent = d && d < dayKey(new Date()) ? 'Ton temps' : 'Temps visé (facultatif)';
}
$('sa-date').onchange = $('sa-format').onchange = champTemps;
for (const [k, t] of Object.entries(TYPES)) $<HTMLSelectElement>('sa-format').add(new Option(t.label, k));
function puces(id: string, list: [string, boolean, string, () => void][]) {
  const el = $(id);
  el.innerHTML = '';
  for (const [label, on, aria, go] of list) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `chip-f${on ? ' on' : ''}`; b.textContent = label;
    b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', aria); b.onclick = go;
    el.append(b);
  }
}
function renderPrio() {
  puces('sa-prio', (['A', 'B', 'C'] as Prio[]).map((p) => [p, p === saPrio, `Priorité ${p}`, () => { saPrio = p; renderPrio(); }]));
  $('sa-prio-aide').textContent = PRIO_AIDE[saPrio];
}
function ouvreEpreuve(e: Epreuve | null) {
  saEdit = e; saPrio = e?.prio ?? 'A';
  saIn('sa-nom').value = e?.nom ?? ''; saIn('sa-date').value = e?.date ?? ''; $<HTMLSelectElement>('sa-format').value = e?.format ?? '10K';
  $('sa-del').classList.toggle('hidden', !e);
  saIn('sa-temps').value = ecrireTemps(e && e.date < dayKey(new Date()) ? e.fait : e?.vise);
  champTemps();
  $('sa-form').classList.remove('hidden'); $('sa-add').classList.add('hidden');
  renderPrio();
  $('sa-form').scrollIntoView({ block: 'center' });
}
const fermeEpreuve = () => { $('sa-form').classList.add('hidden'); $('sa-add').classList.remove('hidden'); };
$('sa-add').onclick = () => ouvreEpreuve(null);
$('sa-non').onclick = fermeEpreuve;
$('sa-del').onclick = () => {
  if (!saEdit || !confirm(`Supprimer ${saEdit.nom} ?`)) return;
  const s = lireSaison(), id = saEdit.id;
  fermeEpreuve();
  saisonChange({ ...s, epreuves: s.epreuves.filter((x) => x.id !== id) });
};
$<HTMLFormElement>('sa-form').onsubmit = (ev) => {
  ev.preventDefault();
  const s = lireSaison(), e: Epreuve = { id: saEdit?.id ?? Date.now().toString(36), nom: saIn('sa-nom').value.trim(), date: saIn('sa-date').value, format: $<HTMLSelectElement>('sa-format').value, prio: saPrio };
  const passee = e.date < dayKey(new Date()), pied = TYPES[e.format].genre === 'run', tps = saIn('sa-temps').value.trim() ? lireTemps(saIn('sa-temps').value) : undefined;
  if (pied && saIn('sa-temps').value.trim() && !tps) { toast('Écris le temps comme 48:30 ou 1:45:00.'); return; }
  if (pied) { e.vise = passee ? saEdit?.vise : tps; e.fait = passee ? tps : undefined; }
  if (!e.nom || !e.date) return;
  if (!saEdit && e.date < dayKey(new Date())) { toast('Cette date est déjà passée.'); return; }
  fermeEpreuve();
  // une course finie donne les nouvelles allures
  if (passee && pied && tps) { s.chrono = { km: TYPES[e.format].km!, min: tps }; s.adj = { ...s.adj, run: 0 }; toast('Tes allures sont recalées sur cette course.'); }
  saisonChange({ ...s, epreuves: [...s.epreuves.filter((x) => x.id !== e.id), e].sort((a, b) => a.date.localeCompare(b.date)) });
};
$('sa-icu').onclick = async () => {
  try {
    const auj = dayKey(new Date()), lues = epreuvesIcu(await icuCalendrier(icuCfg, auj, plusJours(auj, 365))), s = lireSaison();
    const neuves = lues.filter((e) => !s.epreuves.some((x) => x.id === e.id || x.date === e.date));
    toast(neuves.length ? `${neuves.length} course${neuves.length > 1 ? 's' : ''} ajoutée${neuves.length > 1 ? 's' : ''}. Vérifie leur format.` : lues.length ? 'Tes courses d’Intervals.icu sont déjà là.' : 'Aucune course A, B ou C dans ton calendrier Intervals.icu.');
    if (neuves.length) saisonChange({ ...s, epreuves: [...s.epreuves, ...neuves].sort((a, b) => a.date.localeCompare(b.date)) });
  } catch (e) { toast(`Intervals.icu : ${(e as Error).message}`, true); }
};
function renderSaison() {
  const s = lireSaison(), auj = dayKey(new Date()), but = prochainBut(s.epreuves), plan = loadPlanProgress()?.planId === 'goal' ? loadGoalPlan() : null, actif = !!plan?.saison;
  const libre = !actif && actesPrets && but ? planSaison(s, actes, null)?.plan : null, estim = (actif ? plan!.estim : libre?.estim) ?? {};
  $('sa-intro').classList.toggle('hidden', s.epreuves.length > 0);
  $('sa-list').innerHTML = '';
  for (const e of s.epreuves) {
    const li = document.createElement('li'), b = document.createElement('button'), j = Math.round((Date.parse(e.date) - Date.parse(auj)) / 864e5), pour = sertA(e, s.epreuves);
    b.className = `${e.prio}${j < 0 ? ' passee' : ''}`;
    b.innerHTML = `<em>${e.prio}</em><span><b>${esc(e.nom)}</b><small>${fmtDate(e.date)} · ${TYPES[e.format]?.court ?? ''}${pour ? `<br>Prépare ${esc(pour.nom)}` : ''}${e.fait ? `<br>Fait en ${hms(e.fait)}` : j >= 0 && estim[e.id] ? `<br>Attendu : ${hms(estim[e.id] * 0.98)} à ${hms(estim[e.id] * 1.04)}` : ''}</small></span><i>${j < 0 ? 'passée' : j === 0 ? 'aujourd’hui' : `J-${j}`}</i>`;
    b.setAttribute('aria-label', `Modifier ${e.nom}, priorité ${e.prio}`);
    b.onclick = () => ouvreEpreuve(e);
    li.append(b); $('sa-list').append(li);
  }
  $('sa-icu').classList.toggle('hidden', !icuCfg.apiKey);
  $('sa-reg').classList.toggle('hidden', !but);
  $('sa-go').classList.toggle('hidden', actif);
  $('sa-go').textContent = suitIcu() ? 'Remplacer mon calendrier par ce plan' : 'Créer mon plan de saison';
  // il prépare ses semaines sur Intervals.icu : on lui donne le cap de la semaine, sans toucher à ses séances
  let cap = '';
  if (but && actesPrets && suitIcu()) {
    const w = libre?.weeks[0];
    if (w) cap = `${w.startDate > auj ? 'Semaine prochaine' : 'Cette semaine'} : ${w.phase.toLowerCase()}, cap sur ${w.vers}. ${expliquePhase(w.phase)}`;
  }
  $('sa-cap').textContent = cap; $('sa-cap').classList.toggle('hidden', !cap);
  $('sa-vol').innerHTML = semainesFaites(actes, lundiDe(new Date())).map((w) => `<tr><td>${jourMois(w.lundi)}</td><td>${w.bike ? fmtMin(w.bike * 60) : '–'}</td><td>${w.run ? `${nb1(w.run)} km` : '–'}</td><td>${w.swim ? `${nb1(w.swim)} km` : '–'}</td></tr>`).join('');
  $('sa-src').textContent = icuCfg.apiKey ? 'Lu sur Intervals.icu et dans l’appli. Le plan part de là, et se recalcule chaque semaine.' : 'L’appli ne voit que ce que tu fais avec elle. Relie Intervals.icu, juste en dessous, pour compter aussi tes sorties dehors et la piscine.';
  const champ = (id: string, v: string) => { if (document.activeElement !== saIn(id)) saIn(id).value = v; };
  for (const k of ['bike', 'run', 'swim'] as const) champ(`sa-${k}`, s.saisie?.[k] ? String(s.saisie[k]) : '');
  puces('sa-jours', ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => [d, s.jours.includes(i), dayName(i), () => {
    const l = s.jours.includes(i) ? s.jours.filter((x) => x !== i) : [...s.jours, i].sort((a, b) => a - b);
    if (l.length < 3) toast('Il faut au moins trois jours pour préparer une épreuve.'); else saisonChange({ ...s, jours: l });
  }]));
  const ap = appointDe(s);
  $<HTMLSelectElement>('sa-ap-velo').value = String(ap.velo); $<HTMLSelectElement>('sa-ap-min').value = String(ap.min); saIn('sa-ap-nage').checked = !!ap.nage;
  $('sa-ap-min-l').classList.toggle('hidden', !ap.velo);
  champ('sa-heures', String(s.heures)); champ('sa-vma', String(s.vma)); champ('sa-css', `${Math.floor(s.css / 60)}:${String(Math.round(s.css % 60)).padStart(2, '0')}`);
  champ('sa-chrono', ecrireTemps(s.chrono?.min));
  $<HTMLSelectElement>('sa-chrono-d').value = s.chrono ? String(s.chrono.km) : chronoKm;
  $('sa-chrono-l').classList.toggle('hidden', !s.chrono && !chronoKm); $('sa-vma-l').classList.toggle('hidden', !!s.chrono);
  const vma = vmaDuMoment(s);
  $('sa-allures').textContent = `Footing vers ${pace(vma * 0.68)}/km, seuil ${pace(vma * 0.88)}/km, VMA ${pace(vma)}/km.${s.chrono ? '' : ' Avec le temps d’une vraie course, ce sera bien plus juste qu’avec une VMA.'}`;
  const al = actif ? alertes(plan!) : libre ? alertes(libre) : [];
  $('sa-alertes').innerHTML = al.length ? `<div class="warn-t">${al.map(esc).join('<br>')}</div>` : '';
}
for (const k of ['bike', 'run', 'swim'] as const) saIn(`sa-${k}`).onchange = () => { const s = lireSaison(); saisonChange({ ...s, saisie: { ...s.saisie, [k]: Math.max(0, Number(saIn(`sa-${k}`).value) || 0) || undefined } }); };
const borneIn = (id: string, a: number, b: number, si: number) => Math.min(b, Math.max(a, Number(saIn(id).value) || si));
$('sa-chrono-d').onchange = () => { const s = lireSaison(); chronoKm = $<HTMLSelectElement>('sa-chrono-d').value; saIn('sa-chrono').value = ''; saisonChange({ ...s, chrono: undefined }); };
saIn('sa-chrono').onchange = () => {
  const s = lireSaison(), km = Number($<HTMLSelectElement>('sa-chrono-d').value), min = lireTemps(saIn('sa-chrono').value);
  if (!km || !min || min / km < 2.5 || min / km > 12) { toast('Écris le temps comme 48:30 ou 1:45:00.'); return; }
  saisonChange({ ...s, chrono: { km, min }, adj: { ...s.adj, run: 0 } });
};
for (const id of ['sa-ap-velo', 'sa-ap-min', 'sa-ap-nage']) $(id).onchange = () => saisonChange({ ...lireSaison(), appoint: { velo: Number($<HTMLSelectElement>('sa-ap-velo').value), min: Number($<HTMLSelectElement>('sa-ap-min').value), nage: saIn('sa-ap-nage').checked } });
saIn('sa-heures').onchange = () => { const s = lireSaison(); saisonChange({ ...s, heures: borneIn('sa-heures', 3, 25, s.heures) }); };
saIn('sa-vma').onchange = () => { const s = lireSaison(); saisonChange({ ...s, vma: borneIn('sa-vma', 8, 25, s.vma) }); };
saIn('sa-css').onchange = () => { const s = lireSaison(), v = parsePace100(saIn('sa-css').value); saisonChange({ ...s, css: v >= 60 && v <= 240 ? v : s.css }); };
$('sa-go').onclick = async () => {
  if (loadPlanProgress() && !confirm('Remplacer ton plan en cours ?')) return;
  if (!actesPrets) await lireHisto();
  const r = planSaison(lireSaison(), actes, null);
  if (!r) { toast('Ajoute d’abord un objectif à venir.'); return; }
  r.prog.done = cocher(r.plan, r.prog, actes);
  saveGoalPlan(r.plan); savePlanProgress(r.prog);
  renderPlan();
  window.scrollTo(0, 0);
};

// ---- Créer un plan en quatre questions ----
const pf: { but: But; jours: number[]; minutes: number; semaines: number } = { but: 'forme', jours: [1, 3, 5], minutes: 45, semaines: 8 };
function renderPf() {
  const chips = (id: string, list: [string, string | number, string?][], on: (v: string | number) => boolean, pick: (v: string | number) => void) => {
    const el = $(id);
    el.innerHTML = '';
    for (const [label, v, aria] of list) {
      const b = document.createElement('button');
      b.className = `chip-f${on(v) ? ' on' : ''}`;
      b.textContent = label;
      b.setAttribute('aria-pressed', String(on(v)));
      if (aria) b.setAttribute('aria-label', aria);
      b.onclick = () => { pick(v); renderPf(); };
      el.append(b);
    }
  };
  chips('pf-but', (Object.keys(BUTS) as But[]).map((k) => [BUTS[k].label, k]), (v) => v === pf.but, (v) => { pf.but = v as But; });
  chips('pf-jours', ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => [d, i, dayName(i)]), (v) => pf.jours.includes(v as number), (v) => {
    const d = v as number;
    if (!pf.jours.includes(d)) pf.jours = [...pf.jours, d];
    else if (pf.jours.length > 2) pf.jours = pf.jours.filter((x) => x !== d);
    else toast('Il faut au moins deux jours par semaine pour progresser.');
  });
  chips('pf-min', [['30 min', 30], ['45 min', 45], ['1 h', 60], ['1 h 30', 90]], (v) => v === pf.minutes, (v) => { pf.minutes = v as number; });
  chips('pf-sem', [['4 semaines', 4], ['8 semaines', 8], ['12 semaines', 12]], (v) => v === pf.semaines, (v) => { pf.semaines = v as number; });
  $('pf-aide').textContent = BUTS[pf.but].aide;
  const repos = pf.jours.length > 6 ? ' Garde au moins un jour de repos.' : '';
  $('pf-resume').textContent = `${pf.jours.length} séances par semaine, jamais plus de ${fmtMin(pf.minutes)}. Une semaine sur quatre est plus légère.${repos}`;
}
renderPf();
$('pf-go').onclick = () => {
  if (loadPlanProgress() && !confirm('Remplacer ton plan en cours ?')) return;
  saveGoalPlan(planFacile(pf, new Date(), !!localStorage.getItem('ftpTodo')));
  savePlanProgress({ planId: 'goal', startedAt: new Date().toISOString(), done: [] });
  renderPlan();
  window.scrollTo(0, 0);
};
$('pf-stop').onclick = () => {
  if (!confirm('Arrêter ce plan ? Ta progression sera effacée.')) return;
  if (loadGoalPlan()?.icu) localStorage.setItem('icuPlan', '0'); // sinon il reviendrait à la prochaine lecture
  savePlanProgress(null);
  renderPlan();
};
$('pf-redo').onclick = () => {
  const g = loadGoalPlan();
  if (!g || g.simple || !confirm('Refaire le plan à partir d’aujourd’hui ? Les séances déjà faites restent dans ton historique.')) return;
  const inp = g.input as GoalInput;
  saveGoalPlan(generatePlan({ ...inp, ftp, level: inp.level && { ...inp.level, ftp } }));
  savePlanProgress({ planId: 'goal', startedAt: new Date().toISOString(), done: [] });
  renderPlan();
};

// ---- Après une séance du plan : « C'était comment ? » ----
/** `pct` : part de la séance roulée. En dessous de 80 %, on demande si elle compte. */
function askFeel(key: string, pct: number, soft: boolean) {
  const box = $('sum-feel');
  const say = (t: string) => { box.innerHTML = `<p class="sum-line">${t}</p>`; };
  const ask = (q: string, list: [string, () => void][]) => {
    box.innerHTML = `<h3>${q}</h3><div class="feel"></div>`;
    for (const [label, go] of list) { const b = document.createElement('button'); b.className = 'secondary'; b.textContent = label; b.onclick = () => { go(); renderPlan(); }; box.lastElementChild!.append(b); }
  };
  const feel = () => {
    if (suitIcu()) { say('Séance comptée.'); return; } // ses séances à lui : on ne touche pas à ses watts
    if (soft) { say('Séance douce comptée. Bien vu de t’écouter.'); return; }
    const rate = (r: Ressenti) => () => {
      const prog = loadPlanProgress();
      if (!prog) return;
      const adj = noter(prog.adj ?? 0, r);
      savePlanProgress({ ...prog, adj, mot: undefined });
      say(r === 'bien' ? 'Parfait, on continue comme ça.' : adj === (prog.adj ?? 0) || adj <= -8 ? 'C’est noté. Refais le test FTP dès que tu es reposé : tes watts sont sans doute mal réglés.' : r === 'dur' ? 'C’est noté : les prochains efforts seront un peu moins forts.' : 'C’est noté : les prochains efforts seront un peu plus forts.');
    };
    ask('C’était comment ?', [['Trop facile', rate('facile')], ['Bien', rate('bien')], ['Trop dur', rate('dur')]]);
  };
  if (pct >= 80) { feel(); return; }
  ask(`Tu as fait ${pct} % de la séance. Elle compte quand même ?`, [
    ['Oui', () => { const prog = loadPlanProgress(); if (prog && !prog.done.includes(key)) savePlanProgress({ ...prog, done: [...prog.done, key] }); planSessionKey = null; feel(); }],
    ['Non, je la referai', () => say('Elle reste à faire dans ton plan.')],
  ]);
}
renderPlan();

applyKit();
drawWorkout();
render();
renderHistory();

// ---- Strava ----
const stravaBusy = new Set<string>();
const stravaMsg = (t: string) => { $('strava-msg').textContent = t; };
/** Envoie une sortie ; si le réseau manque, elle repart toute seule plus tard. */
async function sendStrava(r: Ride, quiet = false) {
  if (stravaBusy.has(r.startedAt)) return;
  stravaBusy.add(r.startedAt);
  queueRide(r.startedAt); // gardée jusqu'à confirmation, même si l'appli est fermée entre-temps
  renderStravaRide();
  try {
    const { rideToFit } = await import('./fit');
    const id = await stravaUpload(r, rideToFit(r), r.samples.some((s) => s.lat !== undefined));
    markSent(r.startedAt, id);
    toast('Sortie envoyée sur Strava'); diag('Sortie envoyée sur Strava');
  } catch (e) {
    const err = e as StravaError;
    if (!err.retry) unqueue(r.startedAt);
    diag(`✗ Strava : ${err.message}`);
    if (!quiet) toast(`Strava : ${err.message}.${err.retry ? ' La sortie est gardée, je réessaierai.' : ''}`);
  } finally { stravaBusy.delete(r.startedAt); renderStrava(); renderStravaRide(); }
}
async function flushStrava() {
  if (!stravaLinked() || !stravaQueued().length || !navigator.onLine) return;
  const wait = new Set(stravaQueued());
  const rides = (await listRides()).filter((r) => wait.has(r.startedAt));
  for (const s of wait) if (!rides.some((r) => r.startedAt === s)) unqueue(s); // sortie supprimée depuis
  for (const r of rides) await sendStrava(r, true);
}
/** Bouton Strava sur le bilan et sur la fiche d'une sortie. */
function renderStravaRide() {
  for (const [id, r] of [['sum-strava', lastRide], ['ride-strava', openedRide]] as const) {
    const b = $<HTMLButtonElement>(id);
    b.classList.toggle('hidden', !r);
    if (!r) continue;
    const sent = stravaSent(r.startedAt), busy = stravaBusy.has(r.startedAt);
    b.disabled = busy || sent === '';
    b.textContent = busy ? 'Envoi sur Strava…' : sent ? 'Voir sur Strava' : sent === '' ? 'Envoyée sur Strava' : 'Envoyer sur Strava';
    b.onclick = () => {
      if (sent) open(`https://www.strava.com/activities/${sent}`, '_blank', 'noopener');
      else if (stravaLinked()) void sendStrava(r);
      else void stravaByHand(r);
    };
  }
}
/** Sans compte relié : le fichier est enregistré et la page d'import de Strava s'ouvre. */
async function stravaByHand(r: Ride) {
  try { (await import('./fit')).downloadFit(r); open(STRAVA_UPLOAD, '_blank', 'noopener'); toast('Fichier enregistré : choisis-le sur la page Strava qui vient de s’ouvrir.'); }
  catch (e) { toast(`Export impossible : ${(e as Error).message}`); }
}
function renderStrava() {
  const c = loadStrava(), on = stravaLinked(), n = stravaQueued().length;
  $('tile-strava').textContent = on ? `Relié${c.athlete ? ` · ${c.athlete}` : ''}${n ? ` · ${n} en attente` : ''}` : 'Relier';
  $('strava-setup').classList.toggle('hidden', on);
  $('strava-on').classList.toggle('hidden', !on);
  $('strava-domain').textContent = location.hostname;
}
{
  const c = loadStrava();
  const id = $<HTMLInputElement>('strava-id'), sec = $<HTMLInputElement>('strava-secret'), auto = $<HTMLInputElement>('strava-auto');
  id.value = c.clientId; sec.value = c.clientSecret; auto.checked = c.auto;
  id.onchange = sec.onchange = () => saveStrava({ clientId: id.value.trim(), clientSecret: sec.value.trim() });
  auto.onchange = () => saveStrava({ auto: auto.checked });
  $('btn-strava').onclick = () => { const d = $<HTMLDetailsElement>('strava-panel'); d.open = !d.open; if (d.open) d.scrollIntoView({ behavior: 'smooth' }); };
  $('strava-apps').onclick = () => open(STRAVA_APPS, '_blank', 'noopener');
  $('strava-go').onclick = () => {
    saveStrava({ clientId: id.value.trim(), clientSecret: sec.value.trim() });
    if (!/^\d+$/.test(id.value.trim())) { stravaMsg('L’identifiant client est un nombre.'); return; }
    if (sec.value.trim().length < 20) { stravaMsg('Colle aussi le code secret du client.'); return; }
    stravaConnect();
  };
  $('strava-out').onclick = () => { if (confirm('Ne plus envoyer tes sorties sur Strava ?')) { stravaForget(); renderStrava(); renderStravaRide(); stravaMsg('Compte détaché.'); } };
  renderStrava();
  stravaReturn().then((ok) => {
    if (!ok) return;
    stravaMsg('C’est fait. Tes prochaines sorties partiront toutes seules.');
    toast('Strava est relié', true); diag('Strava relié');
  }).catch((e: Error) => { stravaMsg(`${e.message}.`); toast(`Strava : ${e.message}`); diag(`✗ Strava : ${e.message}`); }).finally(() => { renderStrava(); void flushStrava(); });
  addEventListener('online', () => void flushStrava());
  setInterval(() => void flushStrava(), 5 * 60_000);
}

// ---- Intervals.icu ----
const icuId = $<HTMLInputElement>('icu-id'), icuKey = $<HTMLInputElement>('icu-key'), icuAuto = $<HTMLInputElement>('icu-auto');
icuId.value = icuCfg.athleteId; icuKey.value = icuCfg.apiKey; icuAuto.checked = localStorage.getItem('icuAuto') === '1';
const icuMsg = (t: string) => { $('icu-msg').textContent = t; };
function renderIcuTile() { $('tile-icu').textContent = icuCfg.apiKey ? `Configuré · ${icuCfg.athleteId || 'athlète'}` : 'Configurer'; }
renderIcuTile();
icuId.onchange = icuKey.onchange = () => { icuCfg.athleteId = icuId.value.trim(); icuCfg.apiKey = icuKey.value.trim(); saveIcu(icuCfg); localStorage.setItem(PROPRIO, prenom()); localStorage.removeItem('histoIcu'); histoLu = 0; renderIcuTile(); renderPi(); void lireIcu(true); void lireHisto(); };
icuAuto.onchange = () => localStorage.setItem('icuAuto', icuAuto.checked ? '1' : '0');
$('btn-icu').onclick = () => { const d = $<HTMLDetailsElement>('icu-panel'); d.open = !d.open; if (d.open) d.scrollIntoView({ behavior: 'smooth' }); };
$('icu-ftp').onclick = async () => {
  if (!icuCfg.apiKey) { icuMsg('Renseigne d’abord ta clé API.'); return; }
  icuMsg('Lecture de ta FTP…');
  try {
    const f = await icuFtp(icuCfg);
    if (f) { setFtp(f); icuMsg(`FTP Intervals.icu : ${f} W, reprise dans l’appli.`); diag(`FTP Intervals.icu : ${f} W`); }
    else icuMsg('Aucune FTP vélo trouvée dans tes réglages Intervals.icu.');
  } catch (e) { icuMsg(`Échec : ${(e as Error).message}. Si le message parle de réseau, Intervals.icu refuse peut-être les appels depuis une page web.`); diag(`✗ Intervals.icu FTP : ${(e as Error).message}`); }
};
$('icu-plan').onclick = async () => {
  if (!icuCfg.apiKey) { icuMsg('Renseigne d’abord ta clé API.'); return; }
  icuMsg('Lecture de ton calendrier…');
  const ul = $('icu-list');
  ul.innerHTML = '';
  try {
    const list = await icuPlanned(icuCfg, ftp);
    icuMsg(list.length ? `${list.length} séance(s) prévue(s) sur 14 jours.` : 'Aucune séance vélo prévue sur les 14 prochains jours.');
    for (const p of list) {
      const li = document.createElement('li');
      const day = new Date(`${p.date}T12:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
      li.innerHTML = `<span><b></b><br><small></small></span>`;
      li.querySelector('b')!.textContent = p.name;
      li.querySelector('small')!.textContent = `${day} · ${fmtTime(p.durationS)}${p.load ? ` · charge ${p.load}` : ''}`;
      const btn = document.createElement('button');
      btn.className = 'secondary';
      btn.textContent = p.steps.length ? 'Rouler' : 'Sans blocs';
      btn.disabled = !p.steps.length;
      btn.onclick = () => {
        const w: Workout = { id: `icu-${p.id}`, name: p.name, steps: p.steps };
        icuWorkouts.set(w.id, w);
        startPlanSession('', w.id);
        planSessionKey = null;
        $('devices').classList.add('hidden');
      };
      li.append(btn);
      ul.append(li);
    }
  } catch (e) { icuMsg(`Échec : ${(e as Error).message}.`); diag(`✗ Intervals.icu calendrier : ${(e as Error).message}`); }
};

// ---- Diagnostic ----
function renderDiag() {
  const row = (k: string, v: string) => `<dt>${k}</dt><dd>${v}</dd>`;
  const b = (x?: number, u = '') => (x === undefined ? '—' : `${Math.round(x * 10) / 10}${u}`);
  const env = envNow();
  $('diag-body').innerHTML = `<dl class="diag">${[
    row('Bluetooth web', 'bluetooth' in navigator ? '✓ disponible' : '✗ indisponible (ouvre dans Chrome)'),
    row('Home trainer', trainer?.connected ? (isSim() ? '✓ mode simulation' : `✓ ${trainer.name}`) : 'non connecté'),
    ...(trainer instanceof Treadmill ? [row('Tapis', `${b(trainer.speedKmh, ' km/h')} · pente ${b(trainer.incline, ' %')} · ${trainer.drives ? 'piloté par l’appli' : 'lecture seule'}`)] : []),
    row('Capteur de puissance', powerMeter?.connected ? `✓ ${powerMeter.name}` : 'non connecté'),
    row('Cardio', hrStrap?.connected ? `✓ ${hrStrap.name}` : live.heartRate ? 'via le home trainer' : 'non connecté'),
    row('Puissance reçue', `${b(live.powerW, ' W')} (moy. 3 s ${b(power3(), ' W')})`),
    row('Cadence reçue', b(live.cadenceRpm, ' tr/min')),
    row('Vitesse roue HT', b(live.speedKmh, ' km/h')),
    row('Vitesse virtuelle', b(virtSpeed * 3.6, ' km/h')),
    row('FC', b(live.heartRate, ' bpm')),
    row('Mode', `${mode} · home trainer ${trainerMode}${gearUsed() ? ` · braquet ${gearLabel(gear)}` : ''}`),
    row('Dernière commande', lastSent || '—'),
    row('Physique', `masse ${massKg} kg · CdA ${lastCda.toFixed(3)} · Crr ${env.crr} · air ${env.rho.toFixed(3)} · vent ${windNow.head.toFixed(0)} km/h de face`),
    row('Écran', `${innerWidth}×${innerHeight} · ×${devicePixelRatio}`),
    row('3D', scenery.graphics),
    row('Navigateur', navigator.userAgent.replace(/^Mozilla\/5.0 /, '').slice(0, 90)),
  ].join('')}</dl>`;
  $('diag-log').textContent = diagLog.slice(-60).reverse().map((l) => `${new Date(l.t).toLocaleTimeString('fr-FR')}  ${l.msg}`).join('\n') || 'Rien pour l’instant.';
}
let diagTimer = 0;
$('btn-diag').onclick = () => { $('devices').classList.add('hidden'); $('diag-sheet').classList.remove('hidden'); renderDiag(); diagTimer = window.setInterval(renderDiag, 1000); };
$('diag-close').onclick = () => { $('diag-sheet').classList.add('hidden'); clearInterval(diagTimer); };
$('diag-copy').onclick = async () => {
  const txt = `${$('diag-body').innerText}\n\n${$('diag-log').textContent}`;
  try { await navigator.clipboard.writeText(txt); toast('Diagnostic copié : colle-le dans la discussion'); } catch { toast('Copie impossible'); }
};
window.addEventListener('error', (e) => diag(`✗ erreur : ${e.message}`));
window.addEventListener('unhandledrejection', (e) => diag(`✗ ${String(e.reason?.message ?? e.reason)}`));
diag('Appli démarrée');

// ---- Mesures de cohérence (?mesure dans l'adresse) : fixe une vitesse stable en mode simulation ----
if (location.search.includes('mesure')) {
  (window as unknown as { __velo: unknown }).__velo = {
    ambience: (a: { time: string; weather: string }) => scenery.applyAmbience(a),
    /** vitesse stable : on met le cycliste à cette vitesse et on lui donne exactement la puissance qui la maintient à plat */
    hold(kmh: number) {
      const v = kmh / 3.6, env = envNow();
      virtSpeed = v;
      if (trainer instanceof SimulatedTrainer) {
        trainer.simMode = 'manual';
        trainer.manualPower = Math.round((roadForce(v, 0, massKg, lastCda, env.crr, env.rho, env.wind) * v) / env.eta);
      }
    },
    slope(g: number) { slope = g; applyResistance(); render(); },
    power(w: number) { if (trainer instanceof SimulatedTrainer) { trainer.simMode = 'manual'; trainer.manualPower = w; } },
    /** journal horodaté des pentes envoyées au home trainer */
    sent: [] as { t: number; g: number }[],
    hookTrainer() {
      const self = (window as unknown as { __velo: { sent: { t: number; g: number }[] } }).__velo;
      if (trainer instanceof SimulatedTrainer) { const orig = trainer.setSimulation.bind(trainer); trainer.setSimulation = async (g: number) => { self.sent.push({ t: performance.now(), g }); return orig(g); }; }
    },
    gradeAtMe: () => (route ? positionAt(route, routeDNow()).grade : 0),
    /** accélère le temps : n secondes de course d'un coup */
    get musique() { return music.state; },
    warp(n: number) { for (let i = 0; i < n; i++) { live.powerW = (trainer as SimulatedTrainer | null)?.manualPower ?? live.powerW; simTick(); } renderRiders(); },
    race: () => ({
      me: { d: routeD, v: virtSpeed * 3.6, pts: primePts.get(mp.id) ?? 0 },
      bots: bots.map((b) => ({ n: b.first, role: b.role, wkg: +b.wkg.toFixed(2), d: Math.round(b.d), v: +(b.v * 3.6).toFixed(1), pts: primePts.get(b.id) ?? 0 })),
      primes: primes.map((p) => ({ name: p.name, at: Math.round(p.atM), order: p.order.map((id) => (id === mp.id ? 'Toi' : bots.find((b) => b.id === id)?.first ?? id)) })),
      groups: makeGroups([...bots.map((b) => ({ id: b.id, name: b.first, d: b.d, speed: b.v * 3.6, me: false })), { id: mp.id, name: 'Toi', d: routeD, speed: virtSpeed * 3.6, me: true }], gapClock, elapsed)
        .map((g) => ({ name: g.name, n: g.riders.length, gap: Math.round(g.gapS), who: g.riders.map((r) => r.name).join(',') })),
      lanes: [...lanes.values()],
    }),
    world: () => (scenery as unknown as { world?: { drawCalls: number; shadowRiders: number } }).world,
    state: () => ({ speed: $('m-speed').textContent, cadence: $('m-cadence').textContent, power: $('m-power').textContent, virt: virtSpeed * 3.6, cad: live.cadenceRpm }),
  };
}

// ---- Mes séances : liste, éditeur, import/export ----
const escHtml = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
function parseDur(v: string) {
  v = v.trim().replace(',', '.');
  if (!v) return 0;
  if (v.includes(':')) { const [m, sec] = v.split(':'); return Math.max(0, Math.round(Number(m || 0) * 60 + Number(sec || 0))); }
  return Math.max(0, Math.round(Number(v) * 60)) || 0;
}
const zoneColor = (pct: number) => (pct < 60 ? '#3a6ea5' : pct < 76 ? '#3ad07a' : pct < 91 ? '#f2d02c' : pct < 106 ? '#ff8a2b' : '#e5484d');

function renderMyWorkouts() {
  const ul = $('my-wk');
  const list = loadCustom();
  ul.innerHTML = list.length ? '' : '<li class="hint">Aucune séance perso. Crée-en une ou importe un fichier .zwo, .erg ou .mrc.</li>';
  for (const w of list) {
    const li = document.createElement('li');
    li.innerHTML = '<span><b></b><br><small></small></span><span class="wk-btns"></span>';
    li.querySelector('b')!.textContent = w.name;
    const k = wkStats(w);
    li.querySelector('small')!.textContent = `${fmtTime(k.t)} · TSS ≈ ${k.tss} · ${w.blocks.length} bloc${w.blocks.length > 1 ? 's' : ''}`;
    const btns = li.querySelector('.wk-btns')!;
    const mk = (txt: string, cls: string, fn: () => void, title = '') => {
      const b = document.createElement('button');
      b.className = cls; b.textContent = txt; b.title = title; b.onclick = fn; btns.append(b);
    };
    mk('Rouler', 'secondary', () => { if (withGroup()) return; fillWorkoutSelect(w.id); workout = w; startPlanSession('', w.id); planSessionKey = null; }, 'Rouler');
    mk('Modifier', 'ghost', () => openEditor(w), 'Modifier');
    mk('⤓', 'ghost', () => downloadZwo(w), 'Exporter .zwo');
    mk('Supprimer', 'ghost', () => {
      if (!confirm(`Supprimer « ${w.name} » ?`)) return;
      saveCustom(loadCustom().filter((x) => x.id !== w.id));
      if (workout.id === w.id) workout = WORKOUTS[0];
      fillWorkoutSelect(workout.id); renderMyWorkouts(); drawWorkout();
    }, 'Supprimer');
    ul.append(li);
  }
}

function storeCustom(w: CustomWorkout) {
  const list = loadCustom();
  const i = list.findIndex((x) => x.id === w.id);
  if (i >= 0) list[i] = w; else list.unshift(w);
  saveCustom(list);
  fillWorkoutSelect(w.id);
  workout = w;
  renderMyWorkouts();
  drawWorkout();
}

function downloadZwo(w: Workout) {
  const blob = new Blob([toZwo(w as CustomWorkout)], { type: 'application/xml' });
  const name = `${w.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'seance'}.zwo`;
  const file = new File([blob], name, { type: 'application/xml' });
  if (navigator.canShare?.({ files: [file] })) { navigator.share({ files: [file], title: w.name }).catch(() => {}); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function importWorkoutFiles(files: File[]) {
  const ok: string[] = [], bad: string[] = [];
  let last: CustomWorkout | null = null;
  for (const f of files) {
    try {
      const w = importWorkoutFile(f.name, await f.text(), ftp);
      const list = loadCustom();
      list.unshift(w);
      saveCustom(list);
      ok.push(w.name); last = w;
    } catch (e) { bad.push(`${f.name} : ${(e as Error).message}`); }
  }
  if (last) { fillWorkoutSelect(last.id); workout = last; drawWorkout(); }
  renderMyWorkouts();
  if (ok.length) toast(`Importé : ${escHtml(ok.join(', '))}`);
  if (bad.length) alert(`Import impossible\n${bad.join('\n')}`);
}
$<HTMLInputElement>('wk-file').onchange = (e) => {
  const input = e.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';
  if (files.length) importWorkoutFiles(files);
};
$('wk-zwo').onclick = () => downloadZwo(workout);
$('wk-copy').onclick = () => {
  const w = workout as Partial<CustomWorkout> & Workout;
  openEditor(w.custom ? (w as CustomWorkout) : makeCustom(`${w.name.replace(/^[📅🎯] /u, '')} (perso)`, stepsToBlocks(w.steps), ''));
};
$('wk-new').onclick = () => openEditor(makeCustom('', [
  { kind: 'ramp', label: 'Échauffement', durationS: 600, from: 45, to: 70 },
  { kind: 'reps', label: '', reps: 4, onS: 240, onPct: 100, offS: 120, offPct: 55 },
  { kind: 'ramp', label: 'Retour au calme', durationS: 300, from: 55, to: 40 },
], ''));

// Éditeur
let edBlocks: Block[] = [];
let edId = '';
function openEditor(w: CustomWorkout) {
  edId = w.id;
  edBlocks = structuredClone(w.blocks);
  $<HTMLInputElement>('wke-name').value = w.name;
  $('wk-editor').classList.remove('hidden');
  renderEditor();
}
function edPreview() {
  const w = makeCustom($<HTMLInputElement>('wke-name').value, edBlocks, edId || 'tmp');
  const c = $<HTMLCanvasElement>('wke-preview');
  if (w.steps.length) drawWorkoutOn(c, w, false); else c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  const k = wkStats(w);
  $('wke-sum').textContent = w.steps.length ? `${fmtTime(k.t)} · TSS prévu ≈ ${k.tss} · ${k.kj} kJ à FTP ${ftp} W` : 'Ajoute au moins un bloc.';
  return w;
}
function renderEditor() {
  const ol = $('wke-blocks');
  ol.innerHTML = '';
  edBlocks.forEach((b, i) => {
    const li = document.createElement('li');
    const title = b.kind === 'steady' ? 'Palier' : b.kind === 'ramp' ? 'Rampe' : 'Intervalles';
    li.style.setProperty('--zc', zoneColor(b.kind === 'steady' ? b.pct : b.kind === 'ramp' ? Math.max(b.from, b.to) : b.onPct));
    li.innerHTML = `<div class="wke-head"><b>${i + 1}. ${title}</b><button class="ghost" data-a="up" title="Monter">↑</button><button class="ghost" data-a="down" title="Descendre">↓</button><button class="ghost" data-a="dup" title="Dupliquer">⧉</button><button class="ghost" data-a="del" title="Supprimer">✕</button></div><div class="wke-row"></div>`;
    const row = li.querySelector('.wke-row')!;
    const field = (key: string, value: string, kind: 'dur' | 'pct' | 'n' | 'lbl', pre = '', post = '') => {
      if (pre) row.append(pre);
      const inp = document.createElement('input');
      inp.value = value;
      inp.dataset.k = key;
      if (kind === 'lbl') { inp.className = 'lbl'; inp.placeholder = 'Nom (facultatif)'; inp.maxLength = 30; }
      else inp.inputMode = kind === 'dur' ? 'decimal' : 'numeric';
      inp.oninput = () => {
        const v = inp.value;
        const bb = edBlocks[i] as Record<string, unknown>;
        if (kind === 'lbl') bb[key] = v;
        else if (kind === 'dur') bb[key] = parseDur(v);
        else bb[key] = Math.max(kind === 'n' ? 1 : 0, Math.min(kind === 'n' ? 50 : 300, Math.round(Number(v) || 0)));
        edPreview();
      };
      inp.onchange = () => renderEditor();
      row.append(inp);
      if (post) row.append(post);
    };
    if (b.kind === 'steady') { field('durationS', fmtDur(b.durationS), 'dur', '', 'min à'); field('pct', String(b.pct), 'pct', '', '%'); }
    else if (b.kind === 'ramp') { field('durationS', fmtDur(b.durationS), 'dur', '', 'min de'); field('from', String(b.from), 'pct', '', '% à'); field('to', String(b.to), 'pct', '', '%'); }
    else {
      field('reps', String(b.reps), 'n', '', '×');
      field('onS', fmtDur(b.onS), 'dur', '', 'à'); field('onPct', String(b.onPct), 'pct', '', '%, récup');
      field('offS', fmtDur(b.offS), 'dur', '', 'à'); field('offPct', String(b.offPct), 'pct', '', '%');
    }
    field('label', b.label, 'lbl');
    li.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((btn) => {
      btn.onclick = () => {
        const a = btn.dataset.a;
        if (a === 'del') edBlocks.splice(i, 1);
        else if (a === 'dup') edBlocks.splice(i + 1, 0, structuredClone(b));
        else {
          const j = a === 'up' ? i - 1 : i + 1;
          if (j < 0 || j >= edBlocks.length) return;
          [edBlocks[i], edBlocks[j]] = [edBlocks[j], edBlocks[i]];
        }
        renderEditor();
      };
    });
    ol.append(li);
  });
  edPreview();
}
$('wk-editor').querySelectorAll<HTMLButtonElement>('[data-add]').forEach((b) => {
  b.onclick = () => {
    const k = b.dataset.add;
    edBlocks.push(k === 'steady' ? { kind: 'steady', label: '', durationS: 300, pct: 75 }
      : k === 'ramp' ? { kind: 'ramp', label: '', durationS: 300, from: 60, to: 90 }
      : { kind: 'reps', label: '', reps: 5, onS: 60, onPct: 120, offS: 60, offPct: 50 });
    renderEditor();
    $('wke-blocks').lastElementChild?.scrollIntoView({ block: 'nearest' });
  };
});
$<HTMLInputElement>('wke-name').oninput = () => edPreview();
$('wke-cancel').onclick = () => $('wk-editor').classList.add('hidden');
$('wke-save').onclick = () => {
  const w = makeCustom($<HTMLInputElement>('wke-name').value, edBlocks, edId || undefined);
  if (!w.steps.length) { alert('Ajoute au moins un bloc avec une durée.'); return; }
  storeCustom(w);
  $('wk-editor').classList.add('hidden');
  toast(`Séance enregistrée : ${escHtml(w.name)}`);
};
renderMyWorkouts();

// ---- Boucles depuis mon point de départ (position gardée sur le téléphone) ----
let homeKm = Number(localStorage.getItem('homeKm')) || 25;
function renderHome() {
  const h = loadHome();
  $('home-set').classList.toggle('hidden', !!h);
  $('home-on').classList.toggle('hidden', !h);
  $('rt-home').classList.toggle('hidden', !nearHome());
  if (!h) return;
  $('home-label').textContent = h.label;
  const box = $('home-km');
  box.innerHTML = '';
  for (const km of HOME_KMS) {
    const b = document.createElement('button');
    b.className = km === homeKm ? 'on' : '';
    b.textContent = `${km} km`;
    b.onclick = () => { homeKm = km; localStorage.setItem('homeKm', String(km)); renderHome(); };
    box.append(b);
  }
  $<HTMLSelectElement>('home-dir').value = localStorage.getItem('homeDir') ?? '0';
}
$<HTMLSelectElement>('home-dir').onchange = () => localStorage.setItem('homeDir', $<HTMLSelectElement>('home-dir').value);
$('home-rot').onclick = () => { const s = $<HTMLSelectElement>('home-dir'); s.value = String((Number(s.value) + 3) % 8); localStorage.setItem('homeDir', s.value); };
$('home-change').onclick = (e) => { e.preventDefault(); saveHome(null); renderHome(); };
$('home-find').onclick = async () => {
  const q = $<HTMLInputElement>('home-q').value.trim();
  if (!q) return;
  $('home-find').textContent = '…';
  try { saveHome(await geocode(q)); $<HTMLInputElement>('home-q').value = ''; renderHome(); }
  catch (e) { alert(`Adresse : ${(e as Error).message}`); }
  finally { $('home-find').textContent = 'Chercher'; }
};
$('home-gps').onclick = () => {
  if (!navigator.geolocation) { alert('Pas de GPS disponible.'); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => { saveHome({ lat: Math.round(p.coords.latitude * 1e4) / 1e4, lon: Math.round(p.coords.longitude * 1e4) / 1e4, label: 'Ma position' }); renderHome(); },
    (err) => alert(`Position indisponible : ${err.message}`), { enableHighAccuracy: true, timeout: 15000 });
};
$('home-go').onclick = async () => {
  const h = loadHome();
  if (!h) return;
  const r = homeLoop(h, homeKm, Number($<HTMLSelectElement>('home-dir').value));
  $('minimap').classList.remove('hidden');
  $('home-go').textContent = 'Calcul en cours…';
  try { await loadRoute(() => fetchLibraryGpx(r), r.name); }
  finally { $('home-go').textContent = 'Calculer la boucle'; }
};
renderHome();

// ---- Ma maison : son apparence reste sur l'appareil, comme l'adresse ----
{
  const ids = ['type', 'side', 'tree', 'walls', 'roof', 'porch', 'garage'] as const;
  const field = (k: string) => $<HTMLInputElement>(`hs-${k}`);
  /** Lien privé ouvert : tout s'enregistre ici, l'adresse de la page est nettoyée, et la démo est prête à partir de chez moi. */
  const receive = () => {
    const look = lookFromHash(location.hash), start = startFromHash(location.hash);
    if (!look && !start) return;
    if (look) saveLook(look);
    if (start) { saveHome(start); localStorage.setItem('demoFromHome', '1'); renderHome(); }
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(() => toast(loadHome() ? 'Ta maison est enregistrée sur cet appareil.' : 'Ta maison est enregistrée. Indique ton adresse dans Parcours › Boucles depuis chez moi.'), 800);
    fill();
    const demo = LIBRARY.find((r) => r.id === 'demo-michael');
    if (start && demo && !startedAt) setTimeout(() => { showPage('route'); void loadRoute(() => fetchLibraryGpx(demo), demo.name); }, 0); // une fois la page d'accueil en place
  };
  const fill = () => {
    const l = loadLook(), v = l ?? LOOK0;
    field('on').checked = !!l; $('hs-set').classList.toggle('hidden', !l);
    for (const k of ids) field(k).value = v[k];
  };
  const keep = () => {
    saveLook(field('on').checked ? (Object.fromEntries(ids.map((k) => [k, field(k).value])) as unknown as HouseLook) : undefined);
    $('hs-set').classList.toggle('hidden', !field('on').checked);
    if (route) scenery.redraw();
  };
  for (const k of ['on', ...ids]) field(k).onchange = keep;
  fill();
  receive();
  addEventListener('hashchange', receive); // appli déjà ouverte
}

// ===================== Accueil « Aujourd'hui » =====================
const todayIdx = () => (new Date().getDay() + 6) % 7; // 0 = lundi
interface TodayPick { w: Workout; key?: string; kicker: string; done?: boolean; rest?: boolean; why?: string }
function pickToday(tsb: number, ctl: number): TodayPick {
  recalePlan();
  const prog = loadPlanProgress();
  const plan = prog ? planFor(prog.planId) : null;
  if (prog && plan) {
    const g = prog.planId === 'goal' ? loadGoalPlan() : null;
    if (g) {
      const today = dayKey(new Date());
      const wi = g.weeks.findIndex((w) => { const d = (new Date(today).getTime() - new Date(w.startDate).getTime()) / 864e5; return d >= 0 && d < 7; });
      if (wi >= 0) {
        const week = { ...g.weeks[wi], sessions: g.weeks[wi].sessions.map((x) => adapte(x, prog.adj)) };
        const list = week.sessions.map((x, i) => ({ x, i })).filter(({ x }) => x.day === todayIdx());
        const pick = list.find(({ x, i }) => !x.sport && !prog.done.includes(`${wi}-${i}`)) ?? list.find(({ i }) => !prog.done.includes(`${wi}-${i}`)) ?? list[0];
        const kicker = g.icu ? 'Séance du jour · Intervals.icu' : `Séance du jour · sem. ${wi + 1}${g.simple ? '' : ` · ${week.phase}`}`;
        if (pick) return { w: pick.x, key: `${wi}-${pick.i}`, kicker, done: prog.done.includes(`${wi}-${pick.i}`), why: [tsb < -25 && canSoften(pick.x) ? 'Tu es très fatigué : prends plutôt la version douce.' : '', pick.x.note ? '' : pourquoi(pick.x), list.length > 1 ? `Aussi aujourd’hui : ${list.filter((y) => y !== pick).map((y) => y.x.name).join(', ')}.` : ''].filter(Boolean).join(' ') };
        const n = prochaine(g, prog.done);
        if (n) return { w: findWorkout(plan.weeks[n.week][n.index])!, key: `${n.week}-${n.index}`, kicker: 'Jour de repos', rest: true, why: `Prochaine séance : ${dayName((g.weeks[n.week].sessions[n.index] as GoalSession).day)}. Tu peux l’avancer si tu te sens bien.` };
      }
    }
    const n = g ? prochaine(g, prog.done) : null, m = g ? null : nextSession(plan, prog);
    if (n) return { w: findWorkout(plan.weeks[n.week][n.index])!, key: `${n.week}-${n.index}`, kicker: `Ton plan commence le ${jourMois(n.date)}`, rest: true, why: plan.name };
    if (m) { const w = adapte(findWorkout(m.workoutId)!, prog.adj); return { w, key: `${m.week}-${m.index}`, kicker: `Prochaine séance · sem. ${m.week + 1}`, why: pourquoi(w) }; }
  }
  if (localStorage.getItem('ftpTodo') && !prog) return { w: workoutById('ftp-ramp') ?? WORKOUTS[0], kicker: 'Première étape : ta FTP', why: 'Ta FTP est une estimation : fais le test pour caler les zones et le mode ERG.' };
  // pas de plan : une séance qui colle à la forme du jour
  if (ctl >= 5 && tsb < -25) return { w: workoutById('recup30')!, kicker: 'Suggestion du jour', why: 'Tu es très fatigué : récupération facile.' };
  if (ctl >= 5 && tsb < -10) return { w: workoutById('endurance60')!, kicker: 'Suggestion du jour', why: 'Fatigue présente : endurance tranquille.' };
  if (ctl >= 5 && tsb > 5) return { w: workoutById(ctl > 40 ? 'seuil2x15' : 'sweetspot3x10')!, kicker: 'Suggestion du jour', why: 'Tu es frais : bon jour pour une séance de qualité.' };
  return { w: workoutById(ctl < 5 ? 'endurance45' : 'tempo3x12')!, kicker: 'Suggestion du jour', why: suitIcu() ? 'Plus rien de prévu sur Intervals.icu.' : 'Pas de plan en cours : crée le tien en quatre questions dans Séances, « Mon plan ».' };
}

let todayPick: TodayPick | null = null;
async function renderToday() {
  const now = new Date();
  const h = now.getHours();
  $('h-hello').textContent = `${h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour'} ${localStorage.getItem('mpName')?.trim() ?? ''}`.trim();
  const rides = await listRides().catch(() => [] as Ride[]);
  void loadRecents(rides).then(renderHero);
  const series = pmc(rides, ftp, 42);
  const last = series[series.length - 1];
  const tsbToday = last.ctl - last.atl;
  // forme
  const fl = formLabel(tsbToday, last.ctl);
  const lab = $('h-form-label');
  lab.textContent = fl.label; lab.className = fl.tone;
  $('h-ctl').textContent = String(Math.round(last.ctl));
  $('h-atl').textContent = String(Math.round(last.atl));
  $('h-tsb').textContent = `${tsbToday > 0 ? '+' : ''}${Math.round(tsbToday)}`;
  $('h-form-tip').textContent = fl.tip;
  drawSpark($<HTMLCanvasElement>('h-form-chart'), series);
  // séance du jour
  const t = (todayPick = pickToday(tsbToday, last.ctl));
  $('h-today-kicker').textContent = t.kicker;
  $('h-today-name').textContent = t.w.name;
  const gs = t.w as GoalSession;
  const k = wkStats(t.w);
  const hard = Math.max(0, ...t.w.steps.filter((st) => st.durationS >= 10).map((st) => Math.max(st.from, st.to)));
  const zi = gs.sport ? -1 : ZONES.findIndex((z) => hard / 100 <= z.max);
  const zname = gs.sport === 'run' ? 'Course à pied' : gs.sport === 'swim' ? 'Natation' : gs.sport === 'gym' ? 'Renforcement' : gs.sport === 'race' ? 'Jour J' : ZONES[zi].name.replace(/^Z\d /, '');
  $('ht-dur').textContent = isFtpTest(t.w) ? '≈ 20 min' : fmtMin(k.t / 60);
  $('ht-zone').textContent = zname;
  const noLoad = gs.sport || isFtpTest(t.w); // le test ne dépend pas de la FTP : sa charge n'est pas connue d'avance
  $('ht-tss').textContent = noLoad ? '—' : String(k.tss);
  $('ht-kj').textContent = noLoad ? '—' : String(k.kj);
  $('h-today').style.setProperty('--zc', zi >= 0 ? (hard < 60 ? '#5b8fd0' : hard < 76 ? '#3ad07a' : hard < 91 ? '#f2d02c' : hard < 106 ? '#ff8a2b' : '#e5484d') : gs.sport === 'run' ? '#3ad07a' : '#4b9bff');
  $('h-today-sub').textContent = [t.why, gs.note].filter(Boolean).join(' ');
  const badge = $('h-today-badge');
  badge.classList.toggle('hidden', !t.done);
  badge.textContent = 'Faite';
  $('h-today-effort').innerHTML = gs.sport ? zname : effortHtml(workoutEffort(hard, k.t / 60));
  $('go-today-sub').textContent = `${t.w.name}${gs.sport ? '' : `, ${workoutEffort(hard, k.t / 60).toLowerCase()}`}`;
  for (const id of ['h-today-chart', 'h-today-mini']) {
    const c = $<HTMLCanvasElement>(id);
    c.classList.toggle('hidden', !!gs.sport);
    if (!gs.sport) requestAnimationFrame(() => { if (c.clientWidth) drawWorkoutOn(c, t.w, false); });
  }
  $('h-today-go').textContent = gs.sport ? (t.done ? 'Pas faite' : 'Marquer comme faite') : t.rest ? 'La faire quand même' : t.done ? 'La refaire' : 'C’est parti';
  $('h-today-soft').classList.toggle('hidden', !t.key || !!t.done || !canSoften(t.w));
  // objectif
  const g = loadGoalPlan();
  const prog = loadPlanProgress();
  $('h-goal').classList.toggle('hidden', !g || !!g.icu || prog?.planId !== 'goal');
  if (g) {
    const cap = g.saison && prochainBut(g.saison.epreuves), quand = cap ? cap.date : g.input.raceDate;
    const days = Math.round((Date.parse(quand) - Date.parse(dayKey(new Date()))) / 864e5);
    $('h-goal-days').textContent = String(Math.max(0, days));
    $('h-goal-kicker').textContent = g.simple ? 'Mon plan' : cap ? `Objectif ${cap.prio}` : 'Objectif';
    $('h-goal-name').textContent = `${cap?.nom ?? g.name} · ${new Date(quand + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
    const ch = g.feasibility?.outlook?.chance;
    $<HTMLElement>('h-goal-bar').style.width = `${ch ?? Math.round(((prog?.done.length ?? 0) / Math.max(1, g.weeks.flatMap((w) => w.sessions).length)) * 100)}%`;
    $('h-goal-chance').textContent = ch !== undefined ? `${ch} % de chances (au calcul du plan)` : `${prog?.done.length ?? 0} séances faites`;
  }
  // semaine (lundi → dimanche)
  const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - todayIdx());
  const week = rides.filter((r) => new Date(r.startedAt) >= monday);
  const perDay = Array.from({ length: 7 }, (_, i) => week.filter((r) => (new Date(r.startedAt).getDay() + 6) % 7 === i).reduce((a, r) => a + r.durationS, 0));
  const sec = week.reduce((a, r) => a + r.durationS, 0);
  $('h-w-time').textContent = sec ? fmtMin(sec / 60) : '0 h';
  $('h-w-km').textContent = `${Math.round(week.reduce((a, r) => a + r.distanceM, 0) / 1000)} km`;
  $('h-w-tss').textContent = String(week.reduce((a, r) => a + rideTss(r, ftp), 0));
  let planDays: number[] = [], planH = 0;
  if (g && prog?.planId === 'goal') {
    const gw = g.weeks.find((w) => { const d = (now.getTime() - new Date(w.startDate).getTime()) / 864e5; return d >= 0 && d < 7.99; });
    if (gw) { planDays = gw.sessions.filter((x) => !x.sport).map((x) => x.day ?? -1); planH = gw.hours; }
  }
  const maxS = Math.max(3600, ...perDay);
  $('h-w-days').innerHTML = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => `<div class="${i === todayIdx() ? 'today' : ''}"><i class="${planDays.includes(i) ? 'plan' : ''}"><em style="height:${Math.round((perDay[i] / maxS) * 100)}%"></em></i>${d}</div>`).join('');
  $('h-w-plan').textContent = planH ? `Plan : ${planH} h de vélo cette semaine (pointillés = jours prévus)` : '';
  // dernière sortie
  const lr = rides[rides.length - 1];
  if (lr) {
    $('h-last-name').textContent = lr.name;
    $('h-last-sub').textContent = `${new Date(lr.startedAt).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(lr.durationS)} · ${(lr.distanceM / 1000).toFixed(1).replace('.', ',')} km · ${lr.sport ? `${pace((lr.distanceM / lr.durationS) * 3.6)} /km sur tapis` : `${lr.avgPower} W moy. · TSS ${rideTss(lr, ftp)}`}`;
  }
}

function drawSpark(c: HTMLCanvasElement, s: { ctl: number; atl: number; tsb: number }[]) {
  if (!c.clientWidth) return;
  const w = (c.width = c.clientWidth * devicePixelRatio), h = (c.height = c.clientHeight * devicePixelRatio);
  const x = c.getContext('2d')!;
  const max = Math.max(20, ...s.map((d) => Math.max(d.ctl, d.atl)));
  const minT = Math.min(-10, ...s.map((d) => d.tsb)), maxT = Math.max(10, ...s.map((d) => d.tsb));
  const X = (i: number) => (i / (s.length - 1)) * w;
  // fraîcheur en barres
  const zero = h - ((0 - minT) / (maxT - minT)) * h;
  s.forEach((d, i) => { x.fillStyle = d.tsb >= 0 ? 'rgba(58,208,122,.25)' : 'rgba(229,72,77,.22)'; const y = h - ((d.tsb - minT) / (maxT - minT)) * h; x.fillRect(X(i) - w / s.length / 2, Math.min(y, zero), Math.max(1, w / s.length - 1), Math.abs(y - zero)); });
  const line = (k: 'ctl' | 'atl', col: string) => { x.beginPath(); s.forEach((d, i) => { const y = h - (d[k] / max) * (h - 4) - 2; i ? x.lineTo(X(i), y) : x.moveTo(X(i), y); }); x.strokeStyle = col; x.lineWidth = 2 * devicePixelRatio; x.stroke(); };
  line('atl', '#f2d02c'); line('ctl', '#4b9bff');
}

const HERO_V = 1;
const ready = setupReady({
  trainer: () => (!trainer?.connected ? '' : isSim() ? 'sim' : trainer.name),
  hr: () => (hrStrap?.connected ? hrStrap.name : ''),
  connectTrainer, connectHr,
  simulate: async () => { if (!trainer?.connected) await startSimulation(); },
  riding: () => !!startedAt,
  choose: openGo,
  inGroup: () => group.waiting,
  groupReady: () => group.ready(),
  openDevices: () => $('devices').classList.remove('hidden'),
  belt: () => (trainer?.connected && belt() ? (trainer instanceof ManualBelt ? 'hand' : 'auto') : ''),
  openBelt,
  ride() {
    if (startedAt) { showPage('ride'); return; }
    if (currentPage !== 'ride') selectMode('free'); // demandé depuis la route : on garde le parcours ou la séance choisis
    showPage('ride');
    unlockAudio();
    if (mode === 'ftp' && !ftpTest) { $('ft-go').click(); return; }
    if (isSim()) { $('btn-start').click(); return; }
    if (trainer instanceof ManualBelt) { $('btn-start').click(); toast('Règle avec moins et plus la vitesse affichée par ton tapis.'); return; }
    waitPedal = true; waitMode = mode;
    startLabel();
    ready.hint();
  },
});
setInterval(ready.render, 1000);

// ---- Accueil : mon cycliste sur ma dernière route ----
let heroKit = '';
function renderHero() {
  const last = recents[0], place = last ? placeOf(last) : 'campagne';
  $('hero-bg').style.backgroundImage = `url(./lieux/${place}.webp)`;
  $('hero-sign').classList.toggle('hidden', !last);
  if (last) $('hero-sign').innerHTML = signHtml(last.name, 'Ta dernière route');
  const { run: _, ...kit } = scenery.overlay.kit, key = JSON.stringify(kit), img = $<HTMLImageElement>('hero-me');
  if (key === heroKit) return;
  heroKit = key;
  const put = (url: string) => { if (heroKit === key) { img.src = url; img.hidden = false; } };
  try { const c = JSON.parse(localStorage.getItem('heroPic') ?? 'null'); if (c?.v === HERO_V && c.key === key) { put(c.url); return; } } catch { /* image illisible : on la refait */ }
  // sans carte 3D, le décor reste seul
  void import('./hero').then((m) => {
    const url = m.drawHero(kit);
    put(url);
    try { localStorage.setItem('heroPic', JSON.stringify({ v: HERO_V, key, url })); } catch { /* mémoire pleine : refaite au prochain lancement */ }
  }).catch(() => {});
}
const goClose = () => $('go-sheet').classList.add('hidden');
function openGo() {
  const last = recents[0];
  for (const id of ['go-pic', 'go-last']) $(id).classList.toggle('hidden', !last);
  if (last) {
    $('go-pic').style.backgroundImage = `url(./lieux/${placeOf(last)}-carte.webp)`;
    $('go-sign').innerHTML = `<b>${esc(shortName(last.name))}</b>`;
    const e = last.lib ? libEffort(last.lib) : routeEffort(last.km, last.mine!.climbM);
    $('go-last-sub').textContent = `${shortName(last.name)}, ${last.lib?.loop ? 'boucle de ' : ''}${last.km} km, ${e.toLowerCase()}`;
  }
  $('go-route-sub').textContent = `${LIBRARY.length} routes, ${mineAll.length ? 'et les tiennes' : 'ou ta propre trace'}`;
  $('go-sheet').classList.remove('hidden');
}
$('go-close').onclick = goClose;
$('go-sheet').onclick = (e) => { if (e.target === $('go-sheet')) goClose(); };
$('go-route').onclick = () => { goClose(); showPage('route'); };
$('go-today').onclick = () => {
  goClose();
  if ((todayPick?.w as GoalSession | undefined)?.sport) { toggleToday(true); $('h-today').scrollIntoView({ behavior: 'smooth' }); } // course à pied ou natation : rien à rouler
  else $('h-today-go').click();
};
$('go-free').onclick = () => { goClose(); ready.go(); };
$('go-last').onclick = async () => {
  goClose();
  if (!recents[0] || !(await openRecent(recents[0]))) return;
  selectMode('route');
  showPage('ride');
  ready.go();
};
$('h-ens').onclick = () => showPage('group');
function toggleToday(open = $('h-today-body').classList.contains('hidden')) {
  $('h-today-body').classList.toggle('hidden', !open);
  $('h-today-head').setAttribute('aria-expanded', String(open));
  if (open) void renderToday();
}
$('h-today-head').onclick = () => toggleToday();
$('h-today-alt').onclick = () => showPage('workouts');
$('h-today-soft').onclick = () => { if (todayPick?.key) startPlanSession(todayPick.key, `${todayPick.w.id}~douce`); };
$('h-last').onclick = () => showPage('history');
$('h-goal').onclick = () => showPage('plan');
$('h-today-go').onclick = () => {
  const t = todayPick;
  if (!t) return;
  const gs = t.w as GoalSession;
  if (gs.sport && t.key) {
    const prog = loadPlanProgress();
    if (prog) { prog.done = prog.done.includes(t.key) ? prog.done.filter((k) => k !== t.key) : [...prog.done, t.key]; savePlanProgress(prog); }
    renderToday();
    return;
  }
  if (t.key) { startPlanSession(t.key, t.w.id); return; }
  if (withGroup()) return;
  if (t.w.id === 'ftp-ramp') { selectMode('ftp'); showPage('ride'); return; }
  workout = t.w;
  select.value = t.w.id;
  selectMode('workout');
  showPage('ride');
  drawWorkout();
};
// ---- Mode histoire ----
const histoire = setupHistoire(() => localStorage.getItem('mpName') ?? '');
function renderHistoire() {
  const c = CHAPITRES.find((x) => !reussi(x));
  $('h-histoire-sub').textContent = c ? `Chapitre ${c.numero} : ${c.nom}` : `${CHAPITRES.length} chapitres réussis. La suite arrive.`;
}
renderHistoire();
async function lancerChapitre(c: Chapitre) {
  const r = LIBRARY.find((x) => x.id === c.parcours)!;
  if (!(await openLib(r))) return;
  selectMode('route');
  showPage('ride');
  chapitre = { c, w: adapte(c.seance, loadPlanProgress()?.adj), pas: -1 };
  resetBots();
  applyResistance();
  render();
  ready.go();
}
$('h-histoire').onclick = () => {
  if (startedAt) { toast('Termine d’abord ta sortie en cours.'); return; }
  if (withGroup()) return;
  histoire.choisir((c) => { if (ouvert(c)) histoire.jouer(c.avant, `Commencer (${Math.round(totalDuration(c.seance) / 60)} min)`, () => void lancerChapitre(c), c.boss?.nom); });
};
$('hc-fermer').onclick = () => $('chapitres-sheet').classList.add('hidden');
/** Le récit avance avec la séance, et le chapitre se termine tout seul à la fin. */
every(1000, () => {
  if (!chapitre || !running || mode !== 'route') return;
  const at = stepAt(chapitre.w, elapsed);
  if (!at) { void stopRide(); return; }
  if (at.index === chapitre.pas) return;
  chapitre.pas = at.index;
  toast(esc(chapitre.c.recit[at.index]));
});
function finChapitre(c: Chapitre, issue?: Duel['issue']) {
  if (c.boss && issue !== 'gagne') {
    compterDefaite(c);
    histoire.jouer(c.boss.perdu, 'Voir ma sortie', undefined, c.boss.nom);
    return;
  }
  gagner(c);
  renderProgress(); renderHistoire();
  histoire.jouer(c.apres, 'Voir ma sortie', undefined, c.boss?.nom);
}
document.querySelector<HTMLButtonElement>('.h-quick [data-q="race"]')!.onclick = () => openRace();

// ===================== Compteurs compacts, hauteur d'écran, paysage =====================
let paintHud = () => {};
{
  // téléphone : l'essentiel seulement ; le reste s'ouvre à la demande et se replie seul, sauf s'il est choisi dans le menu
  const phone = matchMedia('(orientation: portrait) and (max-width: 639px), (orientation: landscape) and (max-height: 520px)');
  let open = false, pinned = false, fold = 0, wide = localStorage.getItem('hudCompact') === '0';
  const isOpen = () => (phone.matches ? open : wide);
  paintHud = () => {
    const all = isOpen();
    document.body.classList.toggle('hud-compact', !all);
    document.body.classList.toggle('lean', phone.matches && !all && !document.body.classList.contains('tv-eco')); // image sur la télé : pas de route à dégager
    $('hud-more').querySelector('em')!.textContent = all ? 'Oui' : 'Non';
    $('hud-peek').setAttribute('aria-expanded', String(all));
    requestAnimationFrame(() => { render(); scenery.refresh(); });
  };
  const later = () => { clearTimeout(fold); if (open && !pinned) fold = window.setTimeout(shut, 12000); };
  const shut = () => { if (!open) return; open = pinned = false; paintHud(); };
  const toggle = () => {
    if (phone.matches) { open = !open; pinned = false; later(); }
    else { wide = !wide; localStorage.setItem('hudCompact', wide ? '0' : '1'); }
    paintHud();
  };
  phone.addEventListener('change', paintHud);
  paintHud();
  $('hud-peek').onclick = toggle;
  $('hud-more').onclick = () => { toggle(); pinned = open; later(); };
  $('ride-back').addEventListener('click', shut);
  $('btn-start').addEventListener('click', () => { if (!pinned) shut(); });
  $('scene').addEventListener('pointerdown', later);
  const fromMenu = (id: string, target: string) => { $(id).onclick = () => { $('menu-sheet').classList.add('hidden'); $(target).click(); }; };
  fromMenu('menu-tv', 'ride-tv'); fromMenu('menu-msg', 'ride-msg');
  // toucher les compteurs ouvre ou replie ; toucher la route replie seulement, sinon un doigt posé par erreur couvre tout l'écran
  $('scene').addEventListener('click', (e) => {
    // composedPath : l'icône touchée a pu être remplacée par l'action du bouton (Pause devient Reprendre)
    const on = (sel: string) => e.composedPath().some((el) => el instanceof Element && el.matches(sel));
    if (phone.matches && !on('.ride-top, .ride-bottom, .gear-widget, button, a') && (open || on('.meters'))) toggle();
  });
  // glisser le doigt sur les compteurs : plus / moins de détails
  let sx = 0, sy = 0;
  const hud = document.querySelector<HTMLElement>('.hud')!;
  hud.style.pointerEvents = 'auto';
  hud.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  hud.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) && (open || !phone.matches)) toggle();
  });
}

// ===================== Premier lancement : deux questions, puis « Prêt à rouler » =====================
{
  const obIn = (id: string) => $<HTMLInputElement>(id);
  const levels = [...document.querySelectorAll<HTMLButtonElement>('#ob-level button')];
  for (const b of levels) b.onclick = () => levels.forEach((x) => x.classList.toggle('on', x === b));
  $('ob-next').onclick = () => {
    const n = (id: string, d: number) => { const i = obIn(id), v = Number(i.value); return v >= Number(i.min) && v <= Number(i.max) ? v : d; };
    const weightKg = n('ob-weight', profile.weightKg), known = n('ob-ftp', 0);
    // FTP inconnue : estimation prudente selon l'habitude, à remplacer par le test que l'accueil propose
    const guess = Math.max(50, Math.round((weightKg * Number(levels.find((b) => b.classList.contains('on'))?.dataset.k ?? 2.4)) / 5) * 5);
    profile = { ...profile, weightKg, bikeKg: n('ob-bike', profile.bikeKg), heightCm: n('ob-height', profile.heightCm), age: n('ob-age', profile.age), ftp: known || guess };
    saveProfile(profile);
    massKg = totalMass(profile);
    setFtp(profile.ftp);
    if (!known) localStorage.setItem('ftpTodo', '1');
    localStorage.setItem('onboarded', '1');
    fillProfileForm();
    $('onboard').classList.add('hidden');
    void renderToday();
    ready.open();
  };
  if (!localStorage.getItem('onboarded') && !localStorage.getItem('profile') && !location.search) {
    obIn('ob-weight').value = String(profile.weightKg); obIn('ob-bike').value = String(profile.bikeKg);
    obIn('ob-height').value = String(profile.heightCm); obIn('ob-age').value = String(profile.age);
    const nom = localStorage.getItem('mpName'); // profil ajouté sur un appareil déjà utilisé
    if (nom) $('ob-title').textContent = `Bienvenue ${nom}`;
    $('onboard').classList.remove('hidden');
  } else if (!localStorage.getItem('onboarded') && !/[?&]event=/.test(location.search)) localStorage.setItem('onboarded', '1'); // un invité remplit sa fiche en rejoignant
}

setupQuiRoule({ empeche: () => (startedAt ? 'Termine d’abord la sortie en cours.' : group.waiting ? 'Quitte d’abord le groupe.' : '') });

// page de départ : l'accueil (sauf liens spéciaux)
showPage(/mesure/.test(location.search) ? 'ride' : /shared/.test(location.search) ? 'route' : 'home');
$('ft-apply').addEventListener('click', () => localStorage.removeItem('ftpTodo'));

// ===================== Coach vocal + écran allumé =====================
let coachStep = -1, lastCoachKm = 0;
function coachTick() {
  if (!coachOn()) return;
  const W = (p: number) => Math.round((p / 100) * ftp);
  const k = currentWk();
  if (k) {
    const at = stepAt(k.w, k.t);
    if (!at) { if (coachStep >= 0) { coachStep = -1; beep(660, 450); say('Séance terminée. Bravo !', true); } return; }
    const st = at.step;
    if (at.index !== coachStep) {
      coachStep = at.index;
      beep(1046, 350);
      say(`${st.label}. ${W(st.from)}${st.to !== st.from ? ` à ${W(st.to)}` : ''} watts, ${spokenDur(st.durationS)}.`, true);
    }
    const next = k.w.steps[at.index + 1];
    if (next && at.remainingS === 15 && st.durationS >= 45) say(`Dans 15 secondes : ${next.label}, ${W(next.from)} watts.`);
    if (next && at.remainingS >= 1 && at.remainingS <= 3) beep(880, 120);
    const sinceStart = st.durationS - at.remainingS;
    if (st.durationS >= 300 && st.from >= 88 && sinceStart === Math.round(st.durationS / 2)) say('Mi-parcours. Tiens bon !');
  } else {
    if (distance < lastCoachKm * 1000) lastCoachKm = 0;
    const km = Math.floor(distance / 5000) * 5;
    if (km > lastCoachKm) { lastCoachKm = km; say(`${km} kilomètres. Moyenne ${((distance / Math.max(1, elapsed)) * 3.6).toFixed(1).replace('.', ',')} kilomètres heure.`); }
  }
}
$('btn-start').addEventListener('click', unlockAudio);
{
  const b = $('btn-coach');
  const show = () => { b.querySelector('em')!.textContent = coachOn() ? 'Oui' : 'Non'; };
  b.onclick = () => { setCoachOn(!coachOn()); unlockAudio(); show(); if (coachOn()) say('Coach vocal activé.', true); };
  show();
}
// l'écran s'éteint quand l'appli passe en arrière-plan : on redemande à le garder allumé au retour
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && (running || currentPage === 'ride')) wakeLock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
});

// ===================== Calendrier Intervals.icu → plan =====================
function renderPi() {
  const suivi = suitIcu();
  $('pi-txt').textContent = !icuCfg.apiKey ? 'Tu prépares tes semaines sur Intervals.icu ? Relie ton compte une seule fois, et tes séances arriveront ici toutes seules.'
    : !suivi ? 'Tes séances d’Intervals.icu peuvent remplir ton plan toutes seules.'
      : icuPanne ? `Intervals.icu ne répond pas (${icuPanne}). Voici les dernières séances reçues.`
        : `Tes séances viennent d’Intervals.icu.${icuLu ? ` Lu à ${new Date(icuLu).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : ''}`;
  $('pi-go').textContent = !icuCfg.apiKey ? 'Relier Intervals.icu' : suivi ? 'Mettre à jour' : 'Suivre mon calendrier Intervals.icu';
}
/**
 * Recopie le calendrier dans le plan : à l'ouverture, au retour dans l'appli et sur la page du plan, tous les quarts d'heure au plus.
 * Un autre plan en cours n'est jamais remplacé sans le demander (`prendre`).
 */
function lireIcu(force = false, prendre = false): Promise<void> {
  if (icuEnCours) return icuEnCours;
  const libre = () => prendre || suitIcu() || (!loadPlanProgress() && localStorage.getItem('icuPlan') !== '0');
  if (!icuCfg.apiKey || !libre() || (!force && Date.now() - icuLu < 15 * 60000)) return Promise.resolve();
  return (icuEnCours = (async () => {
    try {
      const lundi = lundiDe(new Date()), vieux = plusJours(lundi, -28);
      const premiere = suitIcu() ? loadGoalPlan()!.weeks[0].startDate : lundi, debut = premiere < vieux ? vieux : premiere;
      const [evs, faites] = await Promise.all([icuCalendrier(icuCfg, debut, plusJours(lundi, 27)), icuFaites(icuCfg, debut, dayKey(new Date())).catch(() => [])]);
      icuLu = Date.now(); icuPanne = '';
      if (!libre()) return; // un autre plan a été créé pendant la lecture
      const suivi = suitIcu(), plan = suivi ? loadGoalPlan()! : null, avant = plan && { plan, prog: loadPlanProgress()! };
      const r = planIcu(evs, ftp, debut, faites, avant);
      if (!r.total && !suivi) { if (prendre) toast('Aucune séance prévue sur Intervals.icu pour les quatre semaines à venir.'); return; }
      // la séance en train d'être roulée garde sa place, même si le calendrier a bougé
      if (planSessionKey && plan) {
        const [w, i] = planSessionKey.split('-').map(Number), id = plan.weeks[w]?.sessions[i]?.id;
        planSessionKey = r.plan.weeks.flatMap((x, wi) => x.sessions.map((y, k) => (y.id === id ? `${wi}-${k}` : ''))).find(Boolean) ?? null;
      }
      saveGoalPlan(r.plan); savePlanProgress(r.prog);
      if (!suivi) { localStorage.removeItem('icuPlan'); toast(`${r.total} séance${r.total > 1 ? 's' : ''} reçue${r.total > 1 ? 's' : ''} d’Intervals.icu`); }
      diag(`Calendrier Intervals.icu : ${r.total} séances`);
      if (currentPage === 'home') void renderToday();
    } catch (e) {
      icuPanne = (e as Error).message === 'Failed to fetch' ? 'pas de réseau' : (e as Error).message;
      if (prendre) toast(`Intervals.icu : ${icuPanne}`, true);
      diag(`✗ Intervals.icu plan : ${icuPanne}`);
    } finally { icuEnCours = null; renderPlan(); }
  })());
}
$('pi-go').onclick = () => {
  if (!icuCfg.apiKey) { $('devices').classList.remove('hidden'); $<HTMLDetailsElement>('icu-panel').open = true; $('icu-panel').scrollIntoView(); return; }
  if (suitIcu()) { void lireIcu(true); return; }
  if (loadPlanProgress() && !confirm('Remplacer ton plan en cours par ton calendrier Intervals.icu ?')) return;
  void lireIcu(true, true);
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void lireIcu(); });
void lireIcu();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void lireHisto(); });
void lireHisto();

// ===================== Plan → calendrier Intervals.icu =====================
function planEvents(weeksAhead = 4): IcuNewEvent[] {
  const prog = loadPlanProgress();
  const plan = planFor(prog?.planId ?? '');
  if (!plan) return [];
  const out: IcuNewEvent[] = [];
  const today = dayKey(new Date());
  const horizon = dayKey(new Date(Date.now() + weeksAhead * 7 * 864e5));
  const g = plan.id === 'goal' ? loadGoalPlan() : null;
  const tag = `velo-${plan.id}-${(prog?.planId === plan.id ? prog.startedAt : today).slice(0, 10)}`;
  // plans de la bibliothèque : 3 séances par semaine (mar., jeu., sam.) à partir du début du plan
  const start = new Date(prog?.planId === plan.id ? prog.startedAt : Date.now());
  start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  plan.weeks.forEach((ids, wi) => ids.forEach((id, i) => {
    const w = findWorkout(id);
    if (!w) return;
    let date: string;
    if (g) { const d = new Date(g.weeks[wi].startDate + 'T12:00:00'); d.setDate(d.getDate() + ((w as GoalSession).day ?? i)); date = dayKey(d); }
    else { const d = new Date(start.getTime() + (wi * 7 + [1, 3, 5, 6, 0, 2, 4][i % 7]) * 864e5); date = dayKey(d); }
    if (date < today || date > horizon) return;
    if (prog?.planId === plan.id && prog.done.includes(`${wi}-${i}`)) return;
    const gs = w as GoalSession;
    const type = gs.sport === 'run' ? 'Run' : gs.sport === 'swim' ? 'Swim' : gs.sport === 'gym' ? 'WeightTraining' : 'Ride';
    if (gs.sport === 'race') return;
    out.push({ date, name: w.name.replace(/^[🏃🏊💪]\s*/u, ''), type, durationS: totalDuration(w), externalId: `${tag}-${wi}-${i}`,
      description: type === 'Ride' ? `${icuWorkoutText(w.steps)}${gs.note ? `\n\n${gs.note}` : ''}` : [gs.note, gs.icu].filter(Boolean).join('\n\n') });
  }));
  return out;
}
$('plan-icu').onclick = async () => {
  const b = $<HTMLButtonElement>('plan-icu');
  if (!icuCfg.apiKey) { toast('Renseigne d’abord ta clé Intervals.icu (Appareils › Intervals.icu).', true); return; }
  const evs = planEvents(4);
  if (!evs.length) { toast('Aucune séance à envoyer sur les 4 prochaines semaines.'); return; }
  b.disabled = true; b.textContent = 'Envoi…';
  try { await icuPushWorkouts(icuCfg, evs); toast(`${evs.length} séances envoyées sur Intervals.icu`); diag(`Plan envoyé sur Intervals.icu : ${evs.length} séances`); }
  catch (e) { toast(`Intervals.icu : envoi impossible (${(e as Error).message})`, true); diag(`✗ Intervals.icu plan : ${(e as Error).message}`); }
  finally { b.disabled = false; b.textContent = 'Envoyer les 4 prochaines semaines sur Intervals.icu'; }
};

// ===================== Vues caméra =====================
{
  const CAMS = [['chase', 'Derrière'], ['side', 'De côté'], ['drone', 'Drone'], ['bars', 'Guidon']] as const;
  const TIMES = [['auto', 'Heure réelle'], ['morning', 'Matin'], ['day', 'Plein jour'], ['evening', 'Coucher de soleil'], ['night', 'Nuit']] as const;
  const WEATHERS = [['live', 'En direct'], ['clear', 'Beau temps'], ['cloudy', 'Nuageux'], ['rain', 'Pluie'], ['snow', 'Neige'], ['fog', 'Brouillard']] as const;
  const GFX = [['auto', 'Automatiques'], ['light', 'Légers'], ['high', 'Au maximum']] as const;
  const after = (l: readonly (readonly [string, string])[], cur: string) => l[(l.findIndex(([m]) => m === cur) + 1) % l.length][0];
  const label = (l: readonly (readonly [string, string])[], cur: string) => l.find(([m]) => m === cur)?.[1] ?? l[0][1];
  const svOn = () => scenery.view === 'streetview' || scenery.view === 'auto';
  const paint = () => {
    const a = scenery.ambience;
    $('cam-btn').querySelector('em')!.textContent = label(CAMS, scenery.camMode);
    $('sv-btn').querySelector('em')!.textContent = !localStorage.getItem('gkey') ? 'Clé à saisir' : svOn() ? 'Oui' : 'Non';
    $('key-btn').querySelector('em')!.textContent = localStorage.getItem('gkey') ? 'Enregistrée' : 'À saisir';
    $('gfx-btn').querySelector('em')!.textContent = label(GFX, scenery.quality);
    $('decor-btn').querySelector('em')!.textContent = scenery.decor ? 'Vraies rues' : 'Paysage inventé';
    $('amb-btn').querySelector('em')!.textContent = label(TIMES, scenery.daylight || a.time);
    $('met-btn').querySelector('em')!.textContent = a.weather !== 'live' ? label(WEATHERS, a.weather) : here ? `En direct : ${weatherLabel(here)}, ${Math.round(here.tempC)} °C` : 'En direct (en attente)';
  };
  $('cam-btn').onclick = () => { scenery.setCamMode(after(CAMS, scenery.camMode) as typeof scenery.camMode); paint(); };
  // la clé se saisit et se retrouve dans les réglages : on y va directement
  const openKey = () => {
    $('menu-sheet').classList.add('hidden');
    showPage('settings');
    $<HTMLDetailsElement>('set-view').open = true;
    $('gkey').scrollIntoView({ block: 'center' }); $('gkey').focus();
  };
  $('key-btn').onclick = openKey;
  $('sv-btn').onclick = () => {
    if (!localStorage.getItem('gkey')) { openKey(); return; }
    const v = svOn() ? '3d' : 'streetview';
    $<HTMLSelectElement>('view-select').value = v;
    scenery.setView(v);
    paint();
  };
  $('ride-menu').addEventListener('click', paint);
  $('decor-btn').onclick = () => { scenery.setDecor(!scenery.decor); paint(); };
  $('gfx-btn').onclick = () => { scenery.setQuality(after(GFX, scenery.quality) as typeof scenery.quality); paint(); };
  $('amb-btn').onclick = () => { const a = scenery.ambience; a.time = after(TIMES, scenery.daylight || a.time); scenery.daylight = false; void scenery.applyAmbience(a); skyTick(); paint(); };
  $('met-btn').onclick = () => { scenery.daylight = false; const a = scenery.ambience; a.weather = after(WEATHERS, a.weather); skyNow = undefined; void scenery.applyAmbience(a); skyTick(); paint(); };
  paint();
  skyTick();
  every(1000, skyTick);
}

// ===================== Météo en direct =====================
scenery.live = () => skyNow;
let meteoOk = true;
meteo.onChange = (ok, detail) => {
  diag(ok ? `Météo en direct · ${detail}` : `✗ Météo en direct : ${detail}`);
  if (!ok && meteoOk && !here && scenery.ambience.weather === 'live') toast('Météo en direct indisponible : beau temps en attendant, je réessaie.');
  meteoOk = ok;
};
{
  const box = $<HTMLInputElement>('w-live');
  box.checked = localStorage.getItem('meteoPhys') !== '0';
  box.onchange = () => { localStorage.setItem('meteoPhys', box.checked ? '1' : '0'); skyTick(); lastSent = ''; applyResistance(); render(); };
}
/** Suit la météo et le soleil du lieu où l'on roule : relevé, physique, ciel. */
function skyTick() {
  const a = scenery.ambience;
  if (currentPage === 'ride' || running) meteo.follow(mode === 'route' ? route?.base ?? route : undefined, a.weather === 'live');
  const w = a.weather === 'live' ? weatherHere() : undefined, cover = meteo.cover();
  const shown = !!here !== !!w;
  here = w;
  hereAir = localStorage.getItem('meteoPhys') !== '0' ? w : undefined;
  if (shown && !running) render();
  const to: LiveSky = {};
  if (a.time === 'auto') to.sun = meteo.sun().map((v) => Math.round(v * 10) / 10) as [number, number];
  if (w && cover) to.air = { cloud: w.cloud, rain: w.precip * (1 - w.snowShare), snow: w.precip * w.snowShare, visM: w.visM, windKmh: w.windKmh, fromDeg: Math.round(w.fromDeg), cover };
  skyNow = easeSky(skyNow, to, 0.08);
  const key = JSON.stringify(skyNow, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
  if (key !== skyKey) { skyKey = key; void scenery.paintSky(); }
}

// ===================== Fantôme : ta meilleure sortie sur ce parcours =====================
let ghost: { d: number[]; date: string; timeS: number } | null = null;
async function loadGhost(r: Route) {
  ghost = null;
  const rides = (await listRides().catch(() => [] as Ride[])).filter((x) => x.name === r.name && x.samples.length > 60);
  const full = rides.filter((x) => x.distanceM >= r.lengthM * 0.95);
  // la plus rapide parmi celles qui ont fini le parcours, sinon celle qui est allée le plus loin
  const best = full.sort((a, b) => a.durationS - b.durationS)[0] ?? rides.sort((a, b) => b.distanceM - a.distanceM)[0];
  if (best) {
    const d0 = best.samples[0].distance;
    ghost = { d: best.samples.map((x) => x.distance - d0), date: new Date(best.startedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), timeS: best.durationS };
  }
  $('ghost-info').textContent = ghost ? `Fantôme : ta sortie du ${ghost.date} (${fmtTime(ghost.timeS)}${full.includes(best!) ? ', parcours complet' : `, ${(best!.distanceM / 1000).toFixed(1).replace('.', ',')} km`}).` : 'Pas encore de sortie enregistrée sur ce parcours : roule-le une fois pour créer ton fantôme.';
  $<HTMLInputElement>('ghost-on').disabled = !ghost;
}
{
  const cb = $<HTMLInputElement>('ghost-on');
  cb.checked = localStorage.getItem('ghost') !== '0';
  cb.onchange = () => { localStorage.setItem('ghost', cb.checked ? '1' : '0'); renderRiders(); };
}

// ===================== Séances en cartes, filtres par type et durée =====================
{
  const CATS = [['all', 'Toutes'], ['easy', 'Récup / endurance'], ['tempo', 'Tempo / sweet spot'], ['thr', 'Seuil'], ['vo2', 'VO2max / sprint'], ['mine', 'Mes séances']] as const;
  const DURS = [['all', 'Toutes durées'], ['s', '< 45 min'], ['m', '45 – 75 min'], ['l', '> 75 min']] as const;
  let cat = 'all', dur = 'all';
  const catOf = (w: Workout) => {
    const hard = Math.max(0, ...w.steps.filter((st) => st.durationS >= 10).map((st) => Math.max(st.from, st.to)));
    return hard <= 78 ? 'easy' : hard <= 93 ? 'tempo' : hard <= 106 ? 'thr' : 'vo2';
  };
  const chips = (el: HTMLElement, list: readonly (readonly [string, string])[], get: () => string, set: (v: string) => void) => {
    el.innerHTML = '';
    for (const [id, label] of list) {
      const b = document.createElement('button');
      b.className = `chip-f${get() === id ? ' on' : ''}`; b.textContent = label;
      b.onclick = () => { set(id); render2(); };
      el.append(b);
    }
  };
  const render2 = () => {
    chips($('wk-cats'), CATS, () => cat, (v) => (cat = v));
    chips($('wk-durs'), DURS, () => dur, (v) => (dur = v));
    const mine = loadCustom();
    const list = (cat === 'mine' ? mine : [...mine, ...WORKOUTS]).filter((w) => {
      const m = totalDuration(w) / 60;
      if (dur === 's' && m >= 45) return false;
      if (dur === 'm' && (m < 45 || m > 75)) return false;
      if (dur === 'l' && m <= 75) return false;
      return cat === 'all' || cat === 'mine' || catOf(w) === cat;
    });
    const box = $('wk-cards');
    box.innerHTML = list.length ? '' : '<p class="hint">Aucune séance avec ces filtres.</p>';
    for (const w of list) {
      const k = wkStats(w);
      const card = document.createElement('button');
      card.className = `wk-card${w.id === workout.id ? ' sel' : ''}`;
      card.innerHTML = `<b>${esc(w.name)}</b><span class="hint">${isFtpTest(w) ? 'Pour trouver ta FTP' : `${fmtTime(k.t)} · TSS ${k.tss}`}</span><canvas></canvas>`;
      card.onclick = () => { select.value = w.id; select.onchange?.(new Event('change')); render2(); $('page-workouts').scrollIntoView({ behavior: 'smooth' }); };
      box.append(card);
      requestAnimationFrame(() => drawWorkoutOn(card.querySelector('canvas')!, w, false));
    }
  };
  render2();
  document.querySelector<HTMLButtonElement>('.bottomnav button[data-page="workouts"]')!.addEventListener('click', () => render2());
}

// ===================== Télé : la route et les compteurs sur grand écran =====================
const tvLines = (): Pick<TvTick, 'line' | 'big'> => {
  const k = currentWk();
  if (k) {
    const at = stepAt(k.w, k.t);
    return at ? { line: `${at.step.label} (${at.index + 1}/${k.w.steps.length})`, big: `${Math.round((at.pct / 100) * ftp)} W · ${fmtTime(at.remainingS)}` } : { line: 'Séance terminée' };
  }
  if (mode === 'route' && route) return { line: route.name, big: `reste ${((route.lengthM - routeD) / 1000).toFixed(1).replace('.', ',')} km` };
  if (mode === 'free') return { line: 'Sortie libre' };
  if (mode === 'erg') return { line: 'Puissance visée', big: `${ergTarget} W` };
  if (mode === 'slope') return { line: 'Pente simulée', big: `${slope.toFixed(1).replace('.', ',')} %` };
  return { line: 'Test FTP', big: $('ft-rem').textContent ?? '' };
};
const tv = new TvLink(() => ({
  name: playerName(), ftp, kit: scenery.overlay.kit, ambience: scenery.daylight ? { time: scenery.daylight, weather: 'clear' } : { ...scenery.ambience, weather: scenery.ambience.weather === 'live' ? 'clear' : scenery.ambience.weather }, cam: scenery.camMode,
  ...(mode === 'route' && route ? { pts: packRoute(route), routeName: route.name, decor: route.real, lead: packLead(route), lengthM: route.lengthM, home: route.start && { ...route.start, look: loadLook() }, climbM: route.climbM, real: scenery.decor && !route.imaginary } : {}),
  markers: mode === 'route' ? scenery.currentMarkers : [],
}), renderTv);
const call = setupCall({
  mp, tv,
  name: () => group.ensureName(),
  // le micro a pu interrompre le son de fond qui garde l'appli éveillée : on le relance (raccrocher est un geste)
  onEnd() { if (keepAlive.on && !keepAlive.playing) { keepAlive.stop(); syncKeep(); keepAlive.state(running); } },
});
{ const before = mp.onGroup; mp.onGroup = () => { before?.(); call.sync(); }; }
let tvError = 0;
function renderTv() {
  $('tv-off').classList.toggle('hidden', tv.live);
  $('tv-on').classList.toggle('hidden', !tv.live);
  for (const id of ['open-tv', 'ride-tv']) $(id).classList.toggle('on', tv.live);
  const eco = tv.live && localStorage.getItem('tvEco') !== '0';
  document.body.classList.toggle('tv-eco', eco);
  paintHud();
  scenery.setSuspended(eco);
  if (tv.live) { clearTimeout(tvError); $('tv-msg').textContent = ''; localStorage.setItem('tvCode', tv.code); $('tv-state').textContent = tv.status === 'on' ? 'Télé reliée' : 'Réseau perdu, je réessaie…'; }
}
{
  const input = $<HTMLInputElement>('tv-code'), eco = $<HTMLInputElement>('tv-eco');
  $('tv-url').textContent = `${location.host}${location.pathname.replace(/index\.html$/, '')}tv`;
  const openTv = () => {
    renderTv();
    $('tv-sheet').classList.remove('hidden');
    if (!input.value) input.value = localStorage.getItem('tvCode') ?? '';
  };
  $('open-tv').onclick = $('ride-tv').onclick = openTv;
  $('tv-close').onclick = () => $('tv-sheet').classList.add('hidden');
  $('tv-sheet').addEventListener('click', (e) => { if (e.target === $('tv-sheet')) $('tv-sheet').classList.add('hidden'); });
  input.oninput = () => { input.value = cleanCode(input.value); $('tv-msg').textContent = ''; };
  $('tv-form').onsubmit = (e) => {
    e.preventDefault();
    if (input.value.length !== 5) { $('tv-msg').textContent = 'Le code de la télé fait 5 caractères.'; return; }
    tv.connect(input.value);
    $('tv-go').textContent = 'Recherche…';
    clearTimeout(tvError);
    tvError = window.setTimeout(() => {
      $('tv-go').textContent = 'Relier';
      if (!tv.live) { tv.close(); $('tv-msg').textContent = 'La télé ne répond pas. Vérifie que la page est ouverte sur la télé et que le code est le bon.'; }
    }, 9000);
  };
  $('tv-stop').onclick = () => { tv.close(); localStorage.removeItem('tvCode'); $('tv-go').textContent = 'Relier'; renderTv(); };
  eco.checked = localStorage.getItem('tvEco') !== '0';
  eco.onchange = () => { localStorage.setItem('tvEco', eco.checked ? '1' : '0'); renderTv(); };
  // la télé garde son code : elle se relie toute seule la fois suivante si sa page est ouverte
  const asked = cleanCode(new URLSearchParams(location.search).get('tv') ?? '');
  if (asked.length === 5) { history.replaceState(null, '', location.pathname); input.value = asked; openTv(); $('tv-form').dispatchEvent(new Event('submit', { cancelable: true })); }
  const known = asked ? '' : localStorage.getItem('tvCode');
  if (known) { tv.connect(known); setTimeout(() => { if (!tv.live) tv.close(); }, 20 * 60000); } // la télé peut être allumée après le téléphone
  const other = scenery.others3d;
  every(1000, () => {
    if (!tv.live) return; // la télé se signale toutes les 8 s : inutile de diffuser dans le vide
    tv.sendSetup();
    const p3 = power3();
    tv.tick({
      run: running, t: elapsed, d: mode === 'route' ? routeD : distance, dist: distance, v: running ? virtSpeed * 3.6 : 0,
      p: p3, c: live.cadenceRpm !== undefined ? Math.round(live.cadenceRpm) : undefined, hr: live.heartRate,
      g: currentGrade(), wkg: p3 !== undefined ? +(p3 / profile.weightKg).toFixed(1) : undefined, climb: Math.round(st.climb),
      air: airText() || undefined, ...tvLines(), pos: $('race-board').classList.contains('hidden') ? undefined : $('race-pos').querySelector('b')?.textContent ?? undefined,
      others: other().filter((o) => Math.abs(o.d - (mode === 'route' ? routeD : distance)) < 900).slice(0, 20).map((o) => ({ id: o.id, name: o.name, d: Math.round(o.d * 10) / 10, speed: o.speed, lane: o.lane, kit: o.kit })),
      cd: race?.state === 'grid' ? raceCd : group.countdown(),
      fly: demoOn() ? flight : undefined,
      sky: skyKey && !scenery.daylight ? JSON.parse(skyKey) as LiveSky : undefined,
    });
  });
}

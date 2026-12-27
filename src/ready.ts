// « Prêt à rouler » : un seul gros bouton qui enchaîne les demandes d'autorisation du navigateur, puis lance la sortie.
// Le navigateur garde ses propres fenêtres (choix de l'appareil Bluetooth, micro et caméra) : on ne peut pas les supprimer,
// seulement les faire venir l'une après l'autre avec un mot d'explication.
import { $, ico, show, toast } from './ui';

export interface ReadyHost {
  /** nom de l'appareil branché, 'sim' en simulation, '' sinon */
  trainer(): string;
  hr(): string;
  /** ouvre la fenêtre Bluetooth ; renvoie ce qui a raté, en clair, ou rien */
  connectTrainer(): Promise<string | undefined>;
  connectHr(): Promise<string | undefined>;
  simulate(): Promise<void>;
  /** lance la sortie (appelé sur un toucher) */
  ride(): void;
  riding(): boolean;
  /** demande où rouler : dernier parcours, un autre, la séance ou rien de spécial */
  choose(): void;
  /** un groupe attend son départ */
  inGroup(): boolean;
  /** me met prêt dans mon groupe, ou me ramène sur la route avec lui */
  groupReady(): void;
  openDevices(): void;
  /** tapis de course branché : relié en Bluetooth, ou vitesse réglée à la main */
  belt(): 'auto' | 'hand' | '';
  openBelt(): void;
}

type Av = 'granted' | 'prompt' | 'denied' | 'none';
const ASKED = 'avAsked';
const hasBt = 'bluetooth' in navigator;

async function avState(): Promise<Av> {
  if (!navigator.mediaDevices?.getUserMedia) return 'none';
  try {
    const s = await Promise.all(['microphone', 'camera'].map((name) => navigator.permissions.query({ name: name as PermissionName })));
    return s.some((x) => x.state === 'denied') ? 'denied' : s.every((x) => x.state === 'granted') ? 'granted' : 'prompt';
  } catch { return 'prompt'; }
}
/** Une seule demande pour les deux ; micro et caméra sont relâchés aussitôt, rien n'est enregistré. */
async function askAv(): Promise<Av> {
  localStorage.setItem(ASKED, '1');
  const ask = async (c: MediaStreamConstraints) => { (await navigator.mediaDevices.getUserMedia(c)).getTracks().forEach((t) => t.stop()); };
  try { await ask({ audio: true, video: { facingMode: 'user' } }); return 'granted'; } catch (e) {
    if ((e as Error).name !== 'NotFoundError') return (await avState()) === 'denied' ? 'denied' : 'prompt';
  }
  try { await ask({ audio: true }); return 'granted'; } catch (e) { return (e as Error).name === 'NotFoundError' ? 'none' : avState(); }
}

export function setupReady(h: ReadyHost) {
  let av: Av = 'prompt', busy: '' | 'bt' | 'av' | 'hr' = '', problem = '', group = false;
  const isOpen = () => !$('ready-sheet').classList.contains('hidden');

  // En solo, le micro et la caméra ne sont proposés qu'une fois. En groupe, on ne les demande qu'à celui qui répond « Oui » à l'appel :
  // un invité n'a que son home trainer à choisir.
  const needAv = () => av === 'prompt' && !group && !localStorage.getItem(ASKED);
  const needBt = () => hasBt && !h.trainer();

  function row(id: string, state: 'ok' | 'todo' | 'wait' | 'off', text: string) {
    const b = $<HTMLButtonElement>(id);
    b.className = `rd-row ${state}`;
    b.disabled = !!busy || state === 'ok' || state === 'off';
    b.querySelector('small')!.textContent = text;
    b.querySelector('em')!.innerHTML = state === 'ok' ? ico('check') : state === 'wait' ? '…' : state === 'off' ? '' : 'À faire';
  }

  function render() {
    const t = h.trainer(), belt = h.belt();
    $('h-ready-sub').textContent = h.riding() ? 'Ta sortie est en cours, touche pour y revenir'
      : h.inGroup() ? 'Touche ici pour partir avec ton groupe'
      : t === 'sim' ? 'Simulation prête' : belt ? 'Tapis prêt' : t ? `${t} connecté` : 'Je te guide jusqu’au départ';
    $('h-ready-t').textContent = h.riding() ? 'Reprendre ma sortie' : h.inGroup() ? 'Partir avec mon groupe' : 'Rouler seul';
    if (!isOpen()) return;
    row('rd-bt', !hasBt ? 'off' : t ? 'ok' : busy === 'bt' ? 'wait' : 'todo',
      !hasBt ? 'Ce navigateur ne sait pas s’y connecter. Ouvre l’appli dans Chrome, sur Android ou sur ordinateur.'
        : t === 'sim' ? 'Simulation, sans vélo' : belt === 'hand' ? 'Vitesse réglée à la main' : t ? `${t} connecté` : 'Branche-le et donne un tour de pédale pour le réveiller');
    $('rd-bt').querySelector('b')!.textContent = belt ? 'Tapis de course' : 'Home trainer';
    row('rd-av', av === 'granted' ? 'ok' : av === 'none' ? 'off' : busy === 'av' ? 'wait' : 'todo',
      av === 'granted' ? 'Autorisés' : av === 'none' ? 'Introuvables sur cet appareil'
        : av === 'denied' ? 'Refusés. Touche l’icône à gauche de l’adresse du site, puis Autorisations.' : 'Pour se parler et se voir en groupe');
    show('rd-av', !group);
    const hr = h.hr();
    show('rd-hr', hasBt);
    row('rd-hr', hr ? 'ok' : busy === 'hr' ? 'wait' : 'todo', hr ? `${hr} connectée` : 'Facultatif, si tu en as une');
    if (!hr && busy !== 'hr') $('rd-hr').querySelector('em')!.textContent = 'Ajouter';
    if (av !== 'granted' && av !== 'none' && busy !== 'av' && !needAv()) $('rd-av').querySelector('em')!.textContent = av === 'denied' ? '' : 'Ajouter';

    const steps = [needBt() && 'choisis ton home trainer dans la liste, puis touche « Associer »', needAv() && 'autorise le micro et la caméra'].filter(Boolean) as string[];
    const go = $<HTMLButtonElement>('rd-go');
    go.disabled = !!busy;
    go.textContent = busy ? 'Réponds à la fenêtre du navigateur…'
      : steps.length === 2 ? 'Tout autoriser' : needAv() ? 'Autoriser le micro et la caméra'
      : needBt() ? (group ? 'Connecter mon home trainer' : 'Connecter et rouler')
      : group ? (h.riding() ? 'Continuer avec le groupe' : t ? 'Je suis prêt' : 'Rouler sans vélo') : belt ? 'Courir' : t ? 'Rouler' : 'Rouler sans vélo';
    $('rd-title').textContent = !steps.length && t ? 'Tout est prêt' : 'Prêt à rouler ?';
    $('rd-how').textContent = problem || (steps.length === 2 ? `Le navigateur ouvre deux fenêtres : ${steps[0]}, et ${steps[1]}.`
      : steps.length ? `Le navigateur ouvre une fenêtre : ${steps[0]}.`
      : t && group && !h.riding() ? 'Touche « Je suis prêt ». Dès que tout le monde l’est, ça part tout seul.'
      : t && !group ? (t === 'sim' ? 'Le cycliste roule tout seul.' : belt === 'hand' ? 'Tu avances à la vitesse que tu règles.' : belt ? 'Touche « Courir » et lance la bande : ça part tout seul.' : 'Touche « Rouler » et pédale : ça part tout seul.') : '');
    $('rd-how').classList.toggle('warnbox', !!problem);
    show('rd-sim', !t && hasBt);
    show('rd-run', !t);
    ($('rd-run') as HTMLButtonElement).disabled = !!busy;
    ($('rd-sim') as HTMLButtonElement).disabled = !!busy;
  }

  async function step(kind: 'bt' | 'av' | 'hr', run: () => Promise<string | undefined>) {
    busy = kind; problem = ''; render();
    try { problem = (await run()) ?? ''; } finally { busy = ''; render(); }
    return !problem;
  }
  const doAv = () => step('av', async () => { av = await askAv(); return undefined; });
  const close = () => { show('ready-sheet', false); render(); };
  function leave() {
    close();
    if (group) h.groupReady(); else h.ride();
  }

  $('rd-go').onclick = async () => {
    if (busy) return;
    const both = needBt() && needAv(), bt = needBt();
    // le Bluetooth d'abord : lui seul exige un toucher tout récent
    let missed = '';
    if (bt && !(await step('bt', h.connectTrainer))) missed = problem;
    if (needAv()) await doAv();
    if (missed) { problem = missed; render(); return; }
    if (both || (bt && group && !h.riding())) return; // on montre que tout est vert : c'est lui qui dit « Je suis prêt »
    if (!isOpen()) return; // fermé pendant la recherche
    if (!h.trainer()) await h.simulate();
    leave();
  };
  $('rd-bt').onclick = () => void step('bt', h.connectTrainer);
  $('rd-hr').onclick = () => void step('hr', h.connectHr);
  $('rd-av').onclick = () => void doAv();
  $('rd-sim').onclick = async () => { await h.simulate(); leave(); };
  $('rd-run').onclick = () => { close(); h.openBelt(); };
  $('rd-more').onclick = () => { close(); h.openDevices(); };
  $('rd-close').onclick = close;
  $('ready-sheet').onclick = (e) => { if (e.target === $('ready-sheet') && !busy) close(); };

  /** `withGroup` : ouvert depuis le salon ou la route du groupe */
  async function open(withGroup = h.inGroup()) {
    group = withGroup;
    problem = '';
    show('ready-sheet', true);
    render();
    av = await avState();
    render();
    if (hasBt && !h.trainer() && (await navigator.bluetooth.getAvailability?.().catch(() => true)) === false) { problem = 'Le Bluetooth est éteint : allume-le, puis reviens ici.'; render(); }
  }
  $('h-ready').onclick = () => {
    if (h.riding()) h.ride();
    else if (!h.inGroup()) h.choose();
    else go();
  };
  /** Part tout de suite si un appareil est branché, sinon demande avec quoi rouler. */
  function go() { if (!h.trainer()) void open(); else if (h.inGroup()) h.groupReady(); else h.ride(); }
  // garde l'historique des sorties même si le téléphone manque de place (aucune fenêtre dans Chrome)
  void navigator.storage?.persist?.().catch(() => {});
  render();
  return { go, open: (withGroup?: boolean) => void open(withGroup), render, hint: () => toast(h.belt() ? 'Lance la bande : ça part tout seul.' : 'Pédale : ça part tout seul.') };
}

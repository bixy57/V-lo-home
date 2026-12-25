// Par où sort la voix pendant un appel, sur un téléphone Android.
// Chrome n'y laisse pas choisir la sortie du son : elle suit le micro ouvert, et il en présente un par sortie, sous ces noms fixes.
// Sans choix, un appareil Bluetooth ou une prise branchée passe avant le haut-parleur (Chromium, CommunicationDeviceSelector.java).
export type CallRoute = 'speaker' | 'phone' | 'headset';
export type CallRoutes = Partial<Record<CallRoute, { id: string; wired: boolean }>>;
const NAMES: [string, CallRoute][] = [
  ['Speakerphone', 'speaker'], ['Headset earpiece', 'phone'], ['Wired headset', 'headset'], ['USB audio', 'headset'], ['Bluetooth headset', 'headset'],
];

/** Sorties proposées par le téléphone. Vide sur ordinateur et iPhone, ou tant que le micro n'est pas autorisé. */
export async function callRoutes(): Promise<CallRoutes> {
  const out: CallRoutes = {};
  const mics = (await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? []).filter((d) => d.kind === 'audioinput');
  for (const [label, r] of NAMES) {
    const d = mics.find((x) => x.label === label);
    if (d) out[r] ??= { id: d.deviceId, wired: r === 'headset' && !label.startsWith('Bluetooth') };
  }
  return out.speaker ? out : {};
}

/** Sortie voulue : le choix fait la dernière fois, sinon des écouteurs branchés par un fil, sinon le haut-parleur. */
export function wantedRoute(can: CallRoutes): CallRoute {
  const saved = localStorage.getItem('callOut') as CallRoute | null;
  return saved && can[saved] ? saved : can.headset?.wired ? 'headset' : 'speaker';
}
export const saveRoute = (r: CallRoute) => localStorage.setItem('callOut', r);

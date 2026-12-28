// Plusieurs personnes sur le même appareil, chacune avec ses mesures, sa tenue, ses plans et ses sorties.
// La première garde ses données exactement où elles ont toujours été : rien n'est déplacé ni copié.
// Pour les autres, chaque réglage personnel est rangé sous un nom à part (« p:numéro:… »), sans que le reste de l'appli le sache.
// À importer en premier dans main.ts : les réglages sont lus dès le chargement des autres fichiers.

const LISTE = 'profils', ACTIF = 'profilActif', PREMIER = '';
/** Réglages de l'appareil, communs à tous. Tout ce qui n'est pas ici est personnel : un oubli ne mélange donc personne. */
const COMMUN = new Set([LISTE, ACTIF, 'routes-v2', 'gfx', 'gfxAuto', 'gfxAuto2', 'gkey', 'mlyToken', 'theme', 'film', 'musique', 'view', 'basemap', 'decor', 'ambience', 'camMode', 'meteo', 'meteoLieu',
  'keepAlive', 'callOut', 'avAsked', 'tvCode', 'tvEco', 'tvScreen', 'mpDev', 'gear', 'virtualGears', 'trainerMode', 'climbDelay', 'powerOffset', 'lastCalib',
  'homeStart', 'homeLink', 'homeKm', 'homeDir', 'homeLook']);
const commun = (k: string) => COMMUN.has(k) || /^route-(cache2?|climb|km|shape):/.test(k);

const { getItem, setItem, removeItem } = Storage.prototype;
const lire = (k: string) => getItem.call(localStorage, k) as string | null;
const ecrire = (k: string, v: string) => setItem.call(localStorage, k, v);
const cle = (id: string, k: string) => (id === PREMIER ? k : `p:${id}:${k}`);

function autres(): string[] {
  try { const l = JSON.parse(lire(LISTE) ?? '[]') as unknown; return Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string' && /^[a-z0-9]{8}$/.test(x)) : []; } catch { return []; }
}
/** Profil de cette page, fixé à l'ouverture : en changer recharge la page. */
export const actif = (() => { const a = lire(ACTIF) ?? PREMIER; return autres().includes(a) ? a : PREMIER; })();

if (actif !== PREMIER) {
  const vers = (s: Storage, k: string) => (s === localStorage && !commun(k) ? cle(actif, k) : k);
  Storage.prototype.getItem = function (k) { return getItem.call(this, vers(this, String(k))) as string | null; };
  Storage.prototype.setItem = function (k, v) { setItem.call(this, vers(this, String(k)), v); };
  Storage.prototype.removeItem = function (k) { removeItem.call(this, vers(this, String(k))); };
}

const base = (id: string, nom: string) => (id === PREMIER ? nom : `${nom}-${id}`);
/** Nom de la base de la personne active : l'historique et la séance en cours sont séparés. */
export const baseDe = (nom: string) => base(actif, nom);

export interface Personne { id: string; nom: string; portrait: string; premier: boolean }
export const personnes = (): Personne[] => [PREMIER, ...autres()].map((id, i) => ({
  id, nom: lire(cle(id, 'mpName'))?.trim() || `Profil ${i + 1}`, portrait: lire(cle(id, 'mpFace')) ?? '', premier: id === PREMIER,
}));

export function choisir(id: string) {
  ecrire(ACTIF, id);
  location.reload();
}
/** Crée la personne et ouvre l'appli à son nom ; ses mesures lui sont demandées comme à un premier lancement. */
export function ajouter(nom: string) {
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => (x % 36).toString(36)).join('');
  ecrire(cle(id, 'mpName'), nom);
  ecrire(LISTE, JSON.stringify([...autres(), id]));
  choisir(id);
}
/** Efface une personne et ses sorties. Jamais la première, ni celle qui est active. */
export function supprimer(id: string) {
  if (id === PREMIER || id === actif || !autres().includes(id)) return;
  ecrire(LISTE, JSON.stringify(autres().filter((x) => x !== id)));
  for (const k of Object.keys(localStorage)) if (k.startsWith(`p:${id}:`)) removeItem.call(localStorage, k);
  for (const nom of ['velo-maison', 'velo-maison-en-cours']) indexedDB.deleteDatabase(base(id, nom));
}

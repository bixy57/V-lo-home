// Mécaniques de jeu pendant la sortie : vitesses virtuelles, aspiration (drafting) et bonus temporaires.

// ---- Vitesses virtuelles : vraie transmission de vélo de route ----
// Compact 50/34 et cassette 12 vitesses 11-34. Le rapport choisi et la cadence donnent la vitesse ;
// la vitesse, la pente, le poids et la traînée donnent l'effort à la pédale, que l'on reproduit sur le home trainer.
export const CHAINRINGS = [34, 50];
export const CASSETTE = [34, 30, 27, 24, 21, 19, 17, 15, 14, 13, 12, 11]; // du plus facile au plus dur
export const WHEEL_CIRC = 2.105; // m, pneu 700 × 28
export interface Gear { front: number; rear: number } // indices dans CHAINRINGS / CASSETTE
export const DEFAULT_GEAR: Gear = { front: 1, rear: 6 }; // 50 × 17
export const gearRatio = (g: Gear) => CHAINRINGS[g.front] / CASSETTE[g.rear];
export const gearDevelopment = (g: Gear) => gearRatio(g) * WHEEL_CIRC;
export const gearLabel = (g: Gear) => `${CHAINRINGS[g.front]}×${CASSETTE[g.rear]}`;
/** Vitesse (m/s) obtenue avec ce rapport à cette cadence. */
export const gearSpeed = (g: Gear, cadenceRpm: number) => (cadenceRpm / 60) * gearDevelopment(g);

const G = 9.81;
/** Force résistante (N) sur la route virtuelle à la vitesse v (revêtement crr, air de masse volumique rho). */
export function roadForce(v: number, gradePct: number, massKg: number, cda: number, crr = 0.004, rho = 1.225, wind = 0) {
  const th = Math.atan(gradePct / 100);
  const va = v + wind;
  return massKg * G * (Math.sin(th) + crr * Math.cos(th)) + 0.5 * rho * cda * va * Math.abs(va);
}

/**
 * Pente à envoyer au home trainer pour que la force à la pédale soit celle du rapport virtuel.
 * À cadence égale, le couple à la pédale vaut F × rayon de roue / rapport. Le home trainer, lui, tourne
 * au rythme du rapport réellement engagé sur le vélo (vitesse mesurée vReal). Pour ressentir le rapport
 * virtuel (vitesse vVirt), il faut donc lui demander F_trainer = F_virtuelle × vVirt / vReal,
 * exprimée en pente équivalente (sans frottements ni vent côté home trainer).
 */
export function trainerGrade(o: { gradePct: number; vVirt: number; vReal: number; massKg: number; cda: number; crr?: number; rho?: number; wind?: number }) {
  const fVirt = roadForce(o.vVirt, o.gradePct, o.massKg, o.cda, o.crr, o.rho, o.wind);
  const fTrainer = fVirt * (o.vVirt / Math.max(0.5, o.vReal));
  return Math.max(-10, Math.min(20, (fTrainer / (o.massKg * G)) * 100));
}

// ---- Aspiration ----
/** Réduction de traînée selon l'écart (m) avec le cycliste devant : jusqu'à −35 % collé, rien au-delà de 12 m. */
export function draftFactor(gapsAheadM: number[]): number {
  // Valeurs de soufflerie : collé à 0,5 m ≈ −45 % de traînée, 2 m ≈ −33 %, 5 m ≈ −20 %, plus rien vers 15 m.
  const g = gapsAheadM.filter((d) => d > 0.3 && d < 15).sort((a, b) => a - b)[0];
  if (g === undefined) return 0;
  const base = g <= 0.5 ? 0.45 : 0.45 * Math.exp(-(g - 0.5) / 4.6);
  // au cœur d'un peloton on gagne encore : jusqu'à −60 %
  const pack = gapsAheadM.filter((d) => d > 0.3 && d < 25).length;
  return Math.min(0.6, base + Math.min(4, pack - 1) * 0.04);
}

// ---- Bonus temporaires ----
export type PowerUpId = 'plume' | 'aero' | 'aspi';

export const POWERUPS: Record<PowerUpId, { name: string; icon: string; desc: string; durationS: number }> = {
  plume: { name: 'Plume', icon: '🪶', desc: '−10 % de poids pendant 15 s', durationS: 15 },
  aero: { name: 'Profilé', icon: '💨', desc: '−20 % de traînée pendant 15 s', durationS: 15 },
  aspi: { name: 'Aspiration', icon: '🧲', desc: 'comme dans une roue pendant 20 s', durationS: 20 },
};

export class PowerUps {
  held: PowerUpId | null = null;
  active: PowerUpId | null = null;
  remainingS = 0;
  private nextAtM = 1500;

  /** Un bonus est gagné tous les 1,5 km environ en parcours. */
  onDistance(d: number): PowerUpId | null {
    if (d < this.nextAtM || this.held) return null;
    this.nextAtM = d + 1200 + Math.random() * 800;
    const ids = Object.keys(POWERUPS) as PowerUpId[];
    this.held = ids[Math.floor(Math.random() * ids.length)];
    return this.held;
  }

  use() {
    if (!this.held || this.active) return false;
    this.active = this.held;
    this.remainingS = POWERUPS[this.held].durationS;
    this.held = null;
    return true;
  }

  tick() {
    if (!this.active) return;
    if (--this.remainingS <= 0) this.active = null;
  }

  reset() { this.held = null; this.active = null; this.remainingS = 0; this.nextAtM = 1500; }

  get massFactor() { return this.active === 'plume' ? 0.9 : 1; }
  get cdaFactor() { return this.active === 'aero' ? 0.8 : 1; }
  get extraDraft() { return this.active === 'aspi' ? 0.3 : 0; }
}

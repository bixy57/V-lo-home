// Mécaniques de jeu pendant la sortie : vitesses virtuelles, aspiration (drafting) et bonus temporaires.

// ---- Vitesses virtuelles ----
export const GEARS = 24;
export const NEUTRAL_GEAR = 12;
/** Chaque vitesse ajoute ou retire ~0,5 % de pente ressentie (en mode pente / parcours). */
export const gearGradeOffset = (gear: number) => (gear - NEUTRAL_GEAR) * 0.5;
/** Développement indicatif (m par tour de pédale), du 34×32 au 53×11. */
export const gearDevelopment = (gear: number) => {
  const min = 2.24, max = 10.2;
  return min * (max / min) ** ((gear - 1) / (GEARS - 1));
};

// ---- Aspiration ----
/** Réduction de traînée selon l'écart (m) avec le cycliste devant : jusqu'à −35 % collé, rien au-delà de 12 m. */
export function draftFactor(gapsAheadM: number[]): number {
  const g = gapsAheadM.filter((d) => d > 0.5 && d < 12).sort((a, b) => a - b)[0];
  if (g === undefined) return 0;
  const base = g <= 2 ? 0.35 : 0.35 * (1 - (g - 2) / 10);
  // un petit bonus si plusieurs coureurs sont devant (effet peloton)
  const pack = gapsAheadM.filter((d) => d > 0.5 && d < 20).length;
  return Math.min(0.45, base + (pack - 1) * 0.04);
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

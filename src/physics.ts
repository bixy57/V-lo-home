// Modèle physique simple : la puissance mesurée fait avancer un cycliste virtuel sur la pente.

export interface Rider {
  massKg: number; // cycliste + vélo
  cda: number; // m²
  crr: number;
}

const G = 9.81;
const RHO = 1.2;

/** Nouvelle vitesse (m/s) après dt secondes, avec l'inertie du cycliste. */
export function stepSpeed(v: number, powerW: number, gradePct: number, r: Rider, dt: number) {
  const theta = Math.atan(gradePct / 100);
  const resist = r.massKg * G * (Math.sin(theta) + r.crr * Math.cos(theta)) + 0.5 * RHO * r.cda * v * v;
  const drive = powerW / Math.max(v, 1); // évite la division par zéro au départ
  const a = (drive - resist) / (r.massKg * 1.05); // +5 % pour l'inertie des roues
  return Math.max(0, v + a * dt);
}

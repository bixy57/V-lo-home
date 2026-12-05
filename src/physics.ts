// Modèle physique : la puissance mesurée (home trainer ou capteur de puissance) fait avancer
// un cycliste virtuel sur la pente, avec son poids, sa traînée, le revêtement et l'altitude.

export interface Rider {
  massKg: number; // cycliste + vélo
  cda: number; // m²
  crr: number;
  rho?: number; // masse volumique de l'air (kg/m³)
  wind?: number; // vent de face (m/s, négatif = de dos)
  eta?: number; // rendement de transmission
}

const G = 9.81;

/** Masse volumique de l'air selon l'altitude (atmosphère standard, 15 °C au niveau de la mer). */
export const airDensity = (altM = 0) => 1.225 * Math.exp(-Math.max(-200, Math.min(5000, altM)) / 8434);

/** Rendement de la transmission (chaîne propre) : la roue reçoit ~97,5 % de la puissance mesurée au pédalier. */
export const DRIVETRAIN = 0.975;

/**
 * Nouvelle vitesse (m/s) après dt secondes.
 * Inertie : masse + équivalent des roues en rotation (~1,4 kg pour deux roues de route).
 * Sans pédaler, on est en roue libre : seules la pente et les frottements comptent.
 */
export function stepSpeed(v: number, powerW: number, gradePct: number, r: Rider, dt: number) {
  const theta = Math.atan(gradePct / 100);
  const rho = r.rho ?? 1.225;
  const va = v + (r.wind ?? 0); // vitesse de l'air
  const resist = r.massKg * G * (Math.sin(theta) + r.crr * Math.cos(theta)) + 0.5 * rho * r.cda * va * Math.abs(va);
  // au démarrage, la force motrice est bornée (adhérence, couple max des jambes)
  const drive = Math.min((Math.max(0, powerW) * (r.eta ?? DRIVETRAIN)) / Math.max(v, 0.5), 600);
  const a = (drive - resist) / (r.massKg + 1.4);
  return Math.max(0, v + a * dt);
}

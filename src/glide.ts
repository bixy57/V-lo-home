/**
 * Position affichée entre deux mises à jour (une par seconde) : la cible avance elle aussi à la vitesse
 * courante, donc l'allure à l'écran reste régulière au lieu de pulser à chaque mise à jour.
 */
export class Glide {
  shown: number;
  private aim: number;
  private given: number;
  /** vitesse affichée (m/s), sans à-coups */
  v = 0;
  constructor(d: number) { this.shown = this.aim = this.given = d; }
  step(d: number, speed: number, dt: number) {
    if (d !== this.given) { this.given = this.aim = d; } else this.aim += speed * dt;
    this.v += (speed - this.v) * Math.min(1, dt * 2.5);
    const err = this.aim - this.shown;
    if (Math.abs(err) > 40) { this.shown = d; return; }
    // rattrapage borné : jamais de marche arrière ni de bond visible
    const fix = Math.max(-0.35 * this.v - 0.05, Math.min(0.35 * this.v + 1, err * 0.8));
    this.shown += (this.v + fix) * dt;
  }
}

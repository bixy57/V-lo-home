// Profil du cycliste : sert à la physique (poids, surface frontale), aux zones et à l'énergie.

export interface Profile {
  weightKg: number;
  bikeKg: number;
  heightCm: number;
  age: number;
  sex: 'h' | 'f';
  ftp: number;
  hrMax?: number;
  hrRest?: number;
  /** Position sur le vélo : cocottes, bas du cintre ou prolongateurs. */
  position?: Position;
  /** Revêtement / pneus : route lisse, route dégradée, chemin. */
  surface?: Surface;
}

export type Position = 'hoods' | 'drops' | 'aero';
export type Surface = 'road' | 'rough' | 'gravel';
export const POSITIONS: Record<Position, { name: string; k: number }> = {
  hoods: { name: 'Mains sur les cocottes', k: 1 },
  drops: { name: 'Mains en bas du cintre', k: 0.88 },
  aero: { name: 'Prolongateurs (CLM)', k: 0.78 },
};
export const SURFACES: Record<Surface, { name: string; crr: number }> = {
  road: { name: 'Bonne route, pneus 28 mm', crr: 0.004 },
  rough: { name: 'Route dégradée', crr: 0.006 },
  gravel: { name: 'Chemin / gravel', crr: 0.009 },
};
/** Coefficient de résistance au roulement du profil. */
export const crrOf = (p: Profile) => SURFACES[p.surface ?? 'road'].crr;

const DEFAULT: Profile = { weightKg: 72, bikeKg: 9, heightCm: 178, age: 40, sex: 'h', ftp: 200 };

export function loadProfile(): Profile {
  try {
    const p = { ...DEFAULT, ...JSON.parse(localStorage.getItem('profile') ?? '{}') };
    // reprise des anciens réglages
    if (!localStorage.getItem('profile')) {
      const ftp = Number(localStorage.getItem('ftp'));
      const mass = Number(localStorage.getItem('massKg'));
      if (ftp) p.ftp = ftp;
      if (mass) p.weightKg = Math.max(35, mass - p.bikeKg);
    }
    return p;
  } catch { return { ...DEFAULT }; }
}

export function saveProfile(p: Profile) {
  localStorage.setItem('profile', JSON.stringify(p));
}

export const totalMass = (p: Profile) => p.weightKg + p.bikeKg;

/** Surface frontale (formule de Bassett) × Cd ≈ 0,95 aux cocottes, réduit selon la position. */
export function cdaOf(p: Profile) {
  const area = 0.0293 * (p.heightCm / 100) ** 0.725 * p.weightKg ** 0.425 + 0.0604;
  return Math.round(area * 0.95 * POSITIONS[p.position ?? 'hoods'].k * 1000) / 1000;
}

/** FC max mesurée, sinon estimation de Tanaka (208 − 0,7 × âge). */
export const hrMaxOf = (p: Profile) => p.hrMax || Math.round(208 - 0.7 * p.age);

/** Énergie dépensée : 1 kJ mécanique ≈ 1 kcal (rendement humain d'environ 24 %). */
export const kcalFromKj = (kj: number) => Math.round(kj);

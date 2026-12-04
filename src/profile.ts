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
}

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

/** Surface frontale (formule de Bassett) × Cd ≈ 0,95 (mains en haut du cintre). */
export function cdaOf(p: Profile) {
  const area = 0.0293 * (p.heightCm / 100) ** 0.725 * p.weightKg ** 0.425 + 0.0604;
  return Math.round(area * 0.95 * 1000) / 1000;
}

/** FC max mesurée, sinon estimation de Tanaka (208 − 0,7 × âge). */
export const hrMaxOf = (p: Profile) => p.hrMax || Math.round(208 - 0.7 * p.age);

/** Énergie dépensée : 1 kJ mécanique ≈ 1 kcal (rendement humain d'environ 24 %). */
export const kcalFromKj = (kj: number) => Math.round(kj);

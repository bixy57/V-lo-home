// Serveur multijoueur (Supabase, projet « velo-home »). La clé « publishable » est faite pour être publique :
// ce sont les règles de la base (supabase/migrations) qui protègent les données.
export const SUPABASE_URL = 'https://wleqcbzuirkwmwzkvjak.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_bb5tkRd5owZEH7e7FjB_DA_v-6AALza';

/**
 * Appels : ces serveurs disent seulement à chaque appareil son adresse vue d'internet, la voix ne passe pas par eux.
 * Certains réseaux (4G surtout) bloquent la liaison directe : il faudrait alors ajouter ici un relais « turn: ».
 */
export const ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];

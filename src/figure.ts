// Silhouette d'un participant : cycliste, ou coureur à pied s'il est sur un tapis.
// Le coureur n'est chargé que lorsqu'il y en a un : en attendant, on voit un cycliste.
import type { Kit } from './avatar';
import { createRider, Rider3D } from './rider3d';

export type Figure = Rider3D & { run: boolean };

let runner: typeof import('./runner3d') | undefined;
let loading = false;
function load() {
  if (loading) return;
  loading = true;
  import('./runner3d').then((m) => { runner = m; }, () => setTimeout(() => { loading = false; }, 15000)); // réseau coupé : on réessaiera
}

export function createFigure(kit: Kit, opts: { frame?: string; name?: string; fine?: boolean } = {}): Figure {
  if (kit.run && runner) return Object.assign(runner.createRunner(kit, opts), { run: true });
  return Object.assign(createRider(kit, opts), { run: false });
}
/** À refaire : la personne est passée du vélo au tapis (ou l'inverse), et sa silhouette est prête. */
export function outdated(f: Figure, kit?: Kit) {
  if (kit?.run && !runner) { load(); return false; }
  return f.run !== !!kit?.run;
}

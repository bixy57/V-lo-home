-- Rien ne reste après la sortie (choix de Cédric, 27 déc. 2026) : toutes les heures, on efface pour de bon les sorties
-- parties (ou créées, si elles n'ont pas d'heure) depuis plus de 24 heures, avec leur trace et leurs résultats (cascade).
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('effacer-les-sorties-finies', '7 * * * *', $$
  delete from public.events where greatest(start_at, created_at) < now() - interval '24 hours'
$$);

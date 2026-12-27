-- Groupes privés, étape 2, à appliquer une fois la nouvelle version en ligne : la liste n'est plus lisible.
-- Une page restée sur l'ancienne version crée encore des sorties « publiques » et les relit aussitôt : on lui laisse 2 minutes.
update public.events set is_public = false where is_public;

drop policy "lecture publique" on public.events;
create policy "relecture juste après création" on public.events for select to anon, authenticated
  using (is_public and created_at > now() - interval '2 minutes');

drop policy "lecture publique" on public.event_results;

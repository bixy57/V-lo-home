-- Supprimer une sortie qu'on a créée. Il n'y a pas de compte : l'appareil garde une clé secrète,
-- la sortie n'en porte que l'empreinte, et seule cette fonction peut supprimer (aucune règle DELETE sur la table).
alter table public.events
  add column if not exists owner_hash text check (owner_hash ~ '^[0-9a-f]{64}$');

create or replace function public.delete_event(p_code text, p_key text)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.events
    where code = p_code
      and owner_hash = encode(sha256(convert_to(p_key || ':' || code, 'UTF8')), 'hex')
    returning 1
  )
  select exists (select 1 from gone);
$$;

revoke all on function public.delete_event(text, text) from public;
grant execute on function public.delete_event(text, text) to anon, authenticated;

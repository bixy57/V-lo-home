-- Groupes privés, étape 1 : ajouts seulement, les versions déjà ouvertes de l'appli continuent de marcher.
-- Une sortie s'ouvre avec son code (le lien). Aucune fonction ne donne la liste des sorties.
alter table public.events
  add column if not exists circle_hash text check (circle_hash ~ '^[0-9a-f]{64}$');

-- Une sortie par son code. Plus rien 24 h après le départ (ou la création, s'il n'y a pas d'heure).
create or replace function public.event_by_code(p_code text)
returns table (id uuid, code text, title text, kind text, start_at timestamptz, route_name text, route_points jsonb, created_by text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.code, e.title, e.kind, e.start_at, e.route_name, e.route_points, e.created_by, e.created_at
  from public.events e
  where e.code = upper(trim(p_code))
    and greatest(e.start_at, e.created_at) > now() - interval '24 hours';
$$;

-- Mes sorties : celles que l'appareil connaît déjà (identifiants impossibles à deviner), et les groupes
-- « rouler maintenant » que vient d'ouvrir quelqu'un avec qui il a déjà roulé (il en a reçu la clé dans le groupe).
create or replace function public.my_events(p_ids uuid[], p_circles text[])
returns table (id uuid, code text, title text, kind text, start_at timestamptz, route_name text, created_by text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.code, e.title, e.kind, e.start_at, e.route_name, e.created_by, e.created_at
  from public.events e
  where e.start_at > now() - interval '2 hours'
    and (e.id = any (p_ids[1:50])
      or (e.start_at < e.created_at - interval '1 minute'
        and e.created_at > now() - interval '45 minutes'
        and e.circle_hash in (select encode(sha256(convert_to(k, 'UTF8')), 'hex') from unnest(p_circles[1:50]) k where length(k) >= 32)))
  order by e.start_at
  limit 20;
$$;

-- Résultats d'une course, pour qui en connaît l'identifiant.
create or replace function public.results_of(p_event uuid)
returns table (rider_id uuid, rider_name text, time_s integer, avg_watts integer)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rider_id, r.rider_name, r.time_s, r.avg_watts
  from public.event_results r
  where r.event_id = p_event
  order by r.time_s
  limit 100;
$$;

revoke all on function public.event_by_code(text), public.my_events(uuid[], text[]), public.results_of(uuid) from public;
grant execute on function public.event_by_code(text), public.my_events(uuid[], text[]), public.results_of(uuid) to anon, authenticated;

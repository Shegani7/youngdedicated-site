-- Gesprek inplannen vanuit het portaal (5 dec 2026)
alter table public.vacancies add column if not exists berichten_live boolean not null default false;

create table if not exists public.interviews (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  slots timestamptz[] not null,
  duur_min integer not null default 45 check (duur_min between 10 and 240),
  soort text not null default 'op_locatie' check (soort in ('op_locatie','bellen','video')),
  locatie text,
  bericht text,
  starts_at timestamptz,
  status text not null default 'aangeboden' check (status in ('aangeboden','bevestigd','ander_moment','afgezegd','geannuleerd','vervangen')),
  kandidaat_bericht text,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  verstuurd jsonb not null default '{}'::jsonb,
  chosen_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists interviews_app_idx on public.interviews(application_id);
create index if not exists interviews_starts_idx on public.interviews(starts_at) where status = 'bevestigd';
alter table public.interviews enable row level security;
drop policy if exists iv_admin on public.interviews;
create policy iv_admin on public.interviews for all to authenticated using (is_yd_admin()) with check (is_yd_admin());
drop policy if exists iv_own_read on public.interviews;
create policy iv_own_read on public.interviews for select to authenticated using (organization_id = my_org());

-- Werkgever biedt 1 tot 3 momenten aan
create or replace function public.gesprek_aanbieden(p_app uuid, p_slots timestamptz[], p_duur int default 45, p_soort text default 'op_locatie', p_locatie text default null, p_bericht text default null)
returns table(id uuid, token uuid) language plpgsql security definer set search_path to 'public' as $$
declare a record; pr record; nid uuid; ntok uuid; s timestamptz[];
begin
  select ap.id, ap.organization_id, ap.vacancy_id, ap.stage into a from applications ap where ap.id = p_app;
  if a.id is null then raise exception 'sollicitatie onbekend'; end if;
  if not (is_yd_admin() or a.organization_id = my_org()) then raise exception 'geen toegang'; end if;
  if not coalesce((select v.berichten_live from vacancies v where v.id = a.vacancy_id), false) then raise exception 'gesprek plannen staat nog niet aan voor deze vacature'; end if;
  select array_agg(x order by x) into s from (select distinct x from unnest(p_slots) x where x > now()) q;
  if s is null or array_length(s,1) < 1 or array_length(s,1) > 3 then raise exception 'kies 1 tot 3 momenten in de toekomst'; end if;
  select p.full_name, p.email into pr from profiles p where p.id = auth.uid();
  update interviews i set status = 'vervangen', updated_at = now() where i.application_id = p_app and i.status in ('aangeboden','bevestigd','ander_moment');
  insert into interviews (organization_id, application_id, slots, duur_min, soort, locatie, bericht, created_by, created_by_name, created_by_email)
  values (a.organization_id, p_app, s, coalesce(p_duur,45), coalesce(p_soort,'op_locatie'), nullif(trim(p_locatie),''), nullif(trim(p_bericht),''), auth.uid(), pr.full_name, pr.email)
  returning interviews.id, interviews.token into nid, ntok;
  insert into application_events (organization_id, application_id, type, body, actor_id, actor_name)
  values (a.organization_id, p_app, 'contact', 'Gesprek aangeboden: ' || array_to_string(array(select to_char(x at time zone 'Europe/Amsterdam', 'DD-MM HH24:MI') from unnest(s) x), ', '), auth.uid(), pr.full_name);
  if a.stage in ('nieuw','gebeld') then update applications set stage = 'gesprek' where applications.id = p_app; end if;
  return query select nid, ntok;
end $$;

create or replace function public.gesprek_annuleren(p_id uuid, p_tekst text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare i record; pr record;
begin
  select * into i from interviews where interviews.id = p_id;
  if i.id is null then raise exception 'gesprek onbekend'; end if;
  if not (is_yd_admin() or i.organization_id = my_org()) then raise exception 'geen toegang'; end if;
  select p.full_name into pr from profiles p where p.id = auth.uid();
  update interviews set status = 'geannuleerd', kandidaat_bericht = coalesce(nullif(trim(p_tekst),''), kandidaat_bericht), updated_at = now() where interviews.id = p_id;
  insert into application_events (organization_id, application_id, type, body, actor_id, actor_name)
  values (i.organization_id, i.application_id, 'contact', 'Gesprek geannuleerd' || coalesce(': ' || nullif(trim(p_tekst),''), ''), auth.uid(), pr.full_name);
end $$;

-- Publieke pagina /gesprek/?k=token
create or replace function public.gesprek_info(t uuid)
returns table(first_name text, vacature text, organisatie text, slots timestamptz[], duur_min int, soort text, locatie text, bericht text, status text, starts_at timestamptz, werkgever text)
language sql security definer set search_path to 'public' as $$
  select c.first_name, v.title, o.name, i.slots, i.duur_min, i.soort, i.locatie, i.bericht, i.status, i.starts_at, i.created_by_name
  from interviews i join applications a on a.id = i.application_id
  left join candidates c on c.id = a.candidate_id left join vacancies v on v.id = a.vacancy_id
  join organizations o on o.id = i.organization_id where i.token = t;
$$;

create or replace function public.gesprek_kies(t uuid, p_slot timestamptz)
returns text language plpgsql security definer set search_path to 'public' as $$
declare i record;
begin
  select * into i from interviews where token = t for update;
  if i.id is null then raise exception 'link onbekend'; end if;
  if i.status not in ('aangeboden','ander_moment') then return i.status; end if;
  if not (p_slot = any(i.slots)) or p_slot < now() then raise exception 'dit moment is niet meer beschikbaar'; end if;
  update interviews set starts_at = p_slot, status = 'bevestigd', chosen_at = now(), updated_at = now() where id = i.id;
  insert into application_events (organization_id, application_id, type, body, actor_name)
  values (i.organization_id, i.application_id, 'contact', 'Gesprek bevestigd door kandidaat: ' || to_char(p_slot at time zone 'Europe/Amsterdam', 'DD-MM-YYYY HH24:MI'), 'Kandidaat');
  return 'bevestigd';
end $$;

create or replace function public.gesprek_reactie(t uuid, p_soort text, p_tekst text default null)
returns text language plpgsql security definer set search_path to 'public' as $$
declare i record;
begin
  if p_soort not in ('ander_moment','afgezegd') then raise exception 'onbekende reactie'; end if;
  select * into i from interviews where token = t for update;
  if i.id is null then raise exception 'link onbekend'; end if;
  if i.status not in ('aangeboden','bevestigd') then return i.status; end if;
  update interviews set status = p_soort, kandidaat_bericht = left(nullif(trim(p_tekst),''), 1000), updated_at = now(),
    verstuurd = verstuurd - 'reactie' where id = i.id;
  insert into application_events (organization_id, application_id, type, body, actor_name)
  values (i.organization_id, i.application_id, 'contact', (case p_soort when 'afgezegd' then 'Kandidaat zegt gesprek af' else 'Kandidaat vraagt ander moment' end) || coalesce(': ' || left(nullif(trim(p_tekst),''), 300), ''), 'Kandidaat');
  return p_soort;
end $$;

-- Alleen n8n (service role): claim een verzending, geeft context terug of null als al verstuurd / niet van toepassing
create or replace function public.gesprek_claim(p_token uuid, p_kind text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare i record; ok boolean; ctx jsonb;
begin
  select * into i from interviews where token = p_token for update;
  if i.id is null then return null; end if;
  ok := case p_kind
    when 'uitnodiging' then i.status = 'aangeboden'
    when 'bevestiging' then i.status = 'bevestigd'
    when 'reactie' then i.status in ('ander_moment','afgezegd')
    when 'annulering' then i.status = 'geannuleerd'
    when 'herinnering' then i.status = 'bevestigd' and i.starts_at between now() + interval '2 hours' and now() + interval '30 hours'
    else false end;
  if not ok or i.verstuurd ? p_kind then return null; end if;
  if not coalesce((select v.berichten_live from applications a join vacancies v on v.id = a.vacancy_id where a.id = i.application_id), false) then return null; end if;
  update interviews set verstuurd = verstuurd || jsonb_build_object(p_kind, now()) where id = i.id;
  select jsonb_build_object('id', i.id, 'token', i.token, 'status', i.status, 'slots', to_jsonb(i.slots), 'starts_at', i.starts_at, 'duur_min', i.duur_min,
    'soort', i.soort, 'locatie', i.locatie, 'bericht', i.bericht, 'kandidaat_bericht', i.kandidaat_bericht,
    'werkgever_naam', i.created_by_name, 'werkgever_email', coalesce(i.created_by_email, o.contact_email, 'team@youngdedicated.nl'),
    'first_name', c.first_name, 'last_name', c.last_name, 'email', c.email, 'phone', c.phone,
    'vacature', v.title, 'organisatie', o.name, 'application_id', i.application_id)
  into ctx from applications a left join candidates c on c.id = a.candidate_id left join vacancies v on v.id = a.vacancy_id
  join organizations o on o.id = a.organization_id where a.id = i.application_id;
  return ctx;
end $$;

create or replace function public.gesprek_herinneringen()
returns table(token uuid) language sql security definer set search_path to 'public' as $$
  select i.token from interviews i where i.status = 'bevestigd' and not (i.verstuurd ? 'herinnering')
    and i.starts_at between now() + interval '2 hours' and now() + interval '30 hours';
$$;

revoke all on function public.gesprek_aanbieden(uuid, timestamptz[], int, text, text, text) from public, anon;
revoke all on function public.gesprek_annuleren(uuid, text) from public, anon;
grant execute on function public.gesprek_aanbieden(uuid, timestamptz[], int, text, text, text) to authenticated;
grant execute on function public.gesprek_annuleren(uuid, text) to authenticated;
grant execute on function public.gesprek_info(uuid) to anon, authenticated;
grant execute on function public.gesprek_kies(uuid, timestamptz) to anon, authenticated;
grant execute on function public.gesprek_reactie(uuid, text, text) to anon, authenticated;
revoke all on function public.gesprek_claim(uuid, text) from public, anon, authenticated;
revoke all on function public.gesprek_herinneringen() from public, anon, authenticated;
grant execute on function public.gesprek_claim(uuid, text) to service_role;
grant execute on function public.gesprek_herinneringen() to service_role;

update public.vacancies set berichten_live = true where id = 'e43b127b-ae20-4c2c-87f6-0bd61cb15ab3';

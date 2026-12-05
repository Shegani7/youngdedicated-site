-- Vacaturestudio (5 dec 2026): vacature in 2 minuten (AI) + kanaaladvies vooraf.
-- Patroon zoals berichten: portaal maakt een rij aan via RPC, n8n claimt hem met service_role en schrijft de uitkomst terug.

create table if not exists public.vacature_studio (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  created_by uuid,
  invoer jsonb not null,
  uitkomst jsonb,
  status text not null default 'wachtrij' check (status in ('wachtrij','bezig','klaar','fout')),
  fout text,
  created_at timestamptz not null default now(),
  klaar_at timestamptz
);
create index if not exists vacature_studio_org_idx on public.vacature_studio(organization_id, created_at desc);
alter table public.vacature_studio enable row level security;
drop policy if exists vs_admin on public.vacature_studio;
create policy vs_admin on public.vacature_studio for all to authenticated using (is_yd_admin()) with check (is_yd_admin());
drop policy if exists vs_own_read on public.vacature_studio;
create policy vs_own_read on public.vacature_studio for select to authenticated using (organization_id = my_org());

-- Werkgever start een AI-vacature. Max 25 per organisatie per dag.
create or replace function public.vacature_studio_start(p_org uuid, p_invoer jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare nid uuid; tekst text := coalesce(p_invoer->>'tekst','') || coalesce(p_invoer->>'functie','') || coalesce(p_invoer->>'werk','');
begin
  if auth.uid() is null then raise exception 'niet ingelogd'; end if;
  if not (is_yd_admin() or p_org = my_org()) then raise exception 'geen toegang'; end if;
  if length(trim(tekst)) < 3 then raise exception 'vul je vacature of de vragen in'; end if;
  if length(p_invoer::text) > 12000 then raise exception 'vacaturetekst is te lang (max ongeveer 10.000 tekens)'; end if;
  if (select count(*) from vacature_studio where organization_id = p_org and created_at > now() - interval '1 day') >= 25 then
    raise exception 'je hebt vandaag al 25 vacatures laten schrijven, morgen weer'; end if;
  insert into vacature_studio (organization_id, created_by, invoer) values (p_org, auth.uid(), p_invoer) returning id into nid;
  return nid;
end $$;

-- n8n: pak een aanvraag eenmalig op
create or replace function public.vacature_studio_claim(p_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  update vacature_studio set status = 'bezig' where id = p_id and status = 'wachtrij' returning * into r;
  if r.id is null then return null; end if;
  return jsonb_build_object('id', r.id, 'invoer', r.invoer, 'organisatie', (select name from organizations where id = r.organization_id));
end $$;

create or replace function public.vacature_studio_klaar(p_id uuid, p_uitkomst jsonb, p_fout text default null)
returns void language sql security definer set search_path to 'public' as $$
  update vacature_studio set uitkomst = p_uitkomst, fout = left(p_fout, 500), klaar_at = now(),
    status = case when p_uitkomst is not null and p_fout is null then 'klaar' else 'fout' end
  where id = p_id and status = 'bezig';
$$;

-- Kanaaladvies: wat we per kanaal gemeten hebben, over alle klanten samen. Geen namen, alleen totalen.
create or replace function public.kanaaladvies_data()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with src as (
    select a.vacancy_id, a.created_at, a.stage::text stage,
      case
        when a.source = 'Facebook en Instagram' then 'meta'
        when a.source = 'Indeed' then 'indeed'
        when a.source = 'Google Ads' then 'google'
        when a.source in ('Google for Jobs','Google (organisch)') then 'gfj'
        when a.source in ('Vacaturesites','Jooble','Adzuna','Careerjet','Talent.com','Jobrapido','Werkzoeken','Nationale Vacaturebank') then 'sites'
        when a.source ilike 'pool%' or a.source = 'Monteurspool' then 'pool'
      end kanaal
    from applications a
    where a.source is not null and a.source <> 'test'
  ), per_vac as (
    select kanaal, vacancy_id, count(*) n, count(*) filter (where stage = 'aangenomen') aangenomen,
      greatest(30, extract(epoch from (max(created_at) - min(created_at))) / 86400) dagen
    from src where kanaal is not null group by 1, 2
  ), agg as (
    select kanaal, sum(n)::int sollicitanten, sum(aangenomen)::int aangenomen, count(*)::int vacatures, round(sum(dagen))::int vacaturedagen
    from per_vac group by 1
  ), kosten as (
    select channel kanaal, sum(c)::bigint spend_cents, sum(l)::int leads, count(*)::int vacatures,
      min(case when l >= 20 then c / l end)::int cpl_min, max(case when l >= 20 then c / l end)::int cpl_max
    from (select channel, vacancy_id, sum(spend_cents) c, sum(leads) l from campaign_stats_daily group by 1, 2) x
    group by 1
  )
  select jsonb_build_object(
    'bijgewerkt', now(),
    'kanalen', coalesce(jsonb_agg(jsonb_build_object(
      'kanaal', coalesce(agg.kanaal, kosten.kanaal),
      'sollicitanten', coalesce(agg.sollicitanten, 0), 'aangenomen', coalesce(agg.aangenomen, 0),
      'vacatures', coalesce(agg.vacatures, 0), 'vacaturedagen', coalesce(agg.vacaturedagen, 0),
      'spend_cents', kosten.spend_cents, 'leads', kosten.leads, 'cpl_min', kosten.cpl_min, 'cpl_max', kosten.cpl_max
    )), '[]'::jsonb))
  from agg full join kosten on kosten.kanaal = agg.kanaal;
$$;

revoke all on function public.vacature_studio_start(uuid, jsonb) from public, anon;
grant execute on function public.vacature_studio_start(uuid, jsonb) to authenticated;
revoke all on function public.vacature_studio_claim(uuid) from public, anon, authenticated;
revoke all on function public.vacature_studio_klaar(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.vacature_studio_claim(uuid) to service_role;
grant execute on function public.vacature_studio_klaar(uuid, jsonb, text) to service_role;
revoke all on function public.kanaaladvies_data() from public, anon;
grant execute on function public.kanaaladvies_data() to authenticated;

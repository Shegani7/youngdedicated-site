-- Wervingsmotor (7 dec 2026): fase 2 budgetpot + testtranche, fase 3 blijvers, fase 4 wervingsacties met één tik.
-- Alleen toevoegingen: nieuwe kolom, twee nieuwe tabellen, functies. Kan opnieuw gedraaid worden.

-- ========== Fase 2 + 4: budgetplafond en wervingsacties ==========
alter table public.vacancies add column if not exists budget_plafond_cents int;

create table if not exists public.wervingsacties (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vacancy_id uuid not null references public.vacancies(id) on delete cascade,
  soort text not null check (soort in ('test','opschalen','pauzeren','herstarten','nieuwe_advertentie','pool_uitnodigen','oude_sollicitanten','vacature_verbeteren')),
  bedrag_cents int not null default 0 check (bedrag_cents between 0 and 500000),
  params jsonb not null default '{}'::jsonb,
  status text not null default 'aangevraagd' check (status in ('aangevraagd','goedgekeurd','loopt','klaar','afgewezen')),
  uitkomst text,
  aangevraagd_door uuid,
  aangevraagd_naam text,
  gemeld_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wervingsacties_vac_idx on public.wervingsacties(vacancy_id, created_at desc);
alter table public.wervingsacties enable row level security;
drop policy if exists wa_admin on public.wervingsacties;
create policy wa_admin on public.wervingsacties for all to authenticated using (is_yd_admin()) with check (is_yd_admin());
drop policy if exists wa_own_read on public.wervingsacties;
create policy wa_own_read on public.wervingsacties for select to authenticated using (organization_id = my_org());

-- Werkgever zet een plafond op het mediabudget van een vacature (null = geen plafond).
create or replace function public.budget_plafond_zetten(p_vac uuid, p_cents int)
returns int language plpgsql security definer set search_path to 'public' as $$
declare o uuid;
begin
  select organization_id into o from vacancies where id = p_vac;
  if o is null then raise exception 'vacature niet gevonden'; end if;
  if not (is_yd_admin() or o = my_org()) then raise exception 'geen toegang'; end if;
  if p_cents is not null and (p_cents < 0 or p_cents > 10000000) then raise exception 'kies een plafond tussen €0 en €100.000'; end if;
  update vacancies set budget_plafond_cents = p_cents where id = p_vac;
  return p_cents;
end $$;

-- Werkgever vraagt een wervingsactie aan. Niets gaat live of kost geld voordat YoungDedicated hem goedkeurt.
create or replace function public.wervingsactie_aanvragen(p_vac uuid, p_soort text, p_bedrag int default 0, p_params jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare o uuid; plafond int; besteed bigint; open_bedrag bigint; nid uuid; naam text;
begin
  if auth.uid() is null then raise exception 'niet ingelogd'; end if;
  select organization_id, budget_plafond_cents into o, plafond from vacancies where id = p_vac;
  if o is null then raise exception 'vacature niet gevonden'; end if;
  if not (is_yd_admin() or o = my_org()) then raise exception 'geen toegang'; end if;
  p_bedrag := coalesce(p_bedrag, 0);
  if p_soort in ('test','opschalen') and p_bedrag not in (15000, 30000, 60000) then raise exception 'kies €150, €300 of €600'; end if;
  if p_soort not in ('test','opschalen') then p_bedrag := 0; end if;
  if length(coalesce(p_params::text, '')) > 4000 then raise exception 'te veel gegevens'; end if;
  if exists (select 1 from wervingsacties where vacancy_id = p_vac and soort = p_soort and status = 'aangevraagd') then
    raise exception 'deze actie staat al klaar, we pakken hem op'; end if;
  if (select count(*) from wervingsacties where vacancy_id = p_vac and status in ('aangevraagd','goedgekeurd','loopt')) >= 10 then
    raise exception 'er lopen al 10 acties op deze vacature'; end if;
  if plafond is not null and p_bedrag > 0 then
    select coalesce(sum(spend_cents), 0) into besteed from campaign_stats_daily where vacancy_id = p_vac;
    select coalesce(sum(bedrag_cents), 0) into open_bedrag from wervingsacties where vacancy_id = p_vac and status in ('aangevraagd','goedgekeurd','loopt');
    if besteed + open_bedrag + p_bedrag > plafond then raise exception 'dit gaat boven je plafond; verhoog het plafond of kies een kleiner bedrag'; end if;
  end if;
  select coalesce(nullif(trim(full_name), ''), email) into naam from profiles where id = auth.uid();
  insert into wervingsacties (organization_id, vacancy_id, soort, bedrag_cents, params, aangevraagd_door, aangevraagd_naam)
    values (o, p_vac, p_soort, p_bedrag, coalesce(p_params, '{}'::jsonb), auth.uid(), naam) returning id into nid;
  return nid;
end $$;

-- YoungDedicated werkt de status bij en schrijft wat we deden (ziet de werkgever terug).
create or replace function public.wervingsactie_bijwerken(p_id uuid, p_status text, p_uitkomst text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not is_yd_admin() then raise exception 'alleen YoungDedicated'; end if;
  if p_status not in ('aangevraagd','goedgekeurd','loopt','klaar','afgewezen') then raise exception 'onbekende status'; end if;
  update wervingsacties set status = p_status, uitkomst = coalesce(left(p_uitkomst, 600), uitkomst), updated_at = now() where id = p_id;
end $$;

-- n8n: eenmalig de gegevens ophalen voor de melding aan team@.
create or replace function public.wervingsactie_melding(p_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  update wervingsacties set gemeld_at = now() where id = p_id and gemeld_at is null returning * into r;
  if r.id is null then return null; end if;
  return jsonb_build_object('id', r.id, 'soort', r.soort, 'bedrag_cents', r.bedrag_cents, 'params', r.params, 'aangevraagd_naam', r.aangevraagd_naam, 'created_at', r.created_at,
    'organisatie', (select name from organizations where id = r.organization_id),
    'vacature', (select title from vacancies where id = r.vacancy_id),
    'plafond_cents', (select budget_plafond_cents from vacancies where id = r.vacancy_id),
    'besteed_cents', (select coalesce(sum(spend_cents), 0) from campaign_stats_daily where vacancy_id = r.vacancy_id));
end $$;

-- ========== Fase 3: blijvers ==========
create table if not exists public.blijver_checkins (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  moment text not null check (moment in ('1w','1m','3m','6m')),
  token uuid not null unique default gen_random_uuid(),
  due_at timestamptz not null,
  verstuurd_at timestamptz,
  beantwoord_at timestamptz,
  antwoord jsonb,
  signaal text check (signaal in ('goed','let_op','risico')),
  thema text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (application_id, moment)
);
create index if not exists blijver_checkins_org_idx on public.blijver_checkins(organization_id, due_at);
alter table public.blijver_checkins enable row level security;
-- Alleen YoungDedicated ziet de antwoorden zelf. De werkgever ziet via blijvers_overzicht alleen het signaal.
drop policy if exists bc_admin on public.blijver_checkins;
create policy bc_admin on public.blijver_checkins for all to authenticated using (is_yd_admin()) with check (is_yd_admin());

-- Plant check-ins voor aangenomen sollicitanten. Alleen momenten die nog komen of hooguit 14 dagen geleden vielen.
create or replace function public.blijvers_plannen()
returns int language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  insert into blijver_checkins (organization_id, application_id, moment, due_at)
  select a.organization_id, a.id, m.moment, a.stage_changed_at + m.na
  from applications a
  cross join (values ('1w', interval '7 days'), ('1m', interval '30 days'), ('3m', interval '91 days'), ('6m', interval '182 days')) m(moment, na)
  where a.stage = 'aangenomen' and a.stage_changed_at is not null
    and a.stage_changed_at + m.na > now() - interval '14 days'
    and a.stage_changed_at > now() - interval '200 days'
  on conflict (application_id, moment) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- n8n: check-ins die nu verstuurd moeten worden (max 50 per keer), met wat nodig is voor het bericht.
create or replace function public.blijvers_te_versturen()
returns table (id uuid, token uuid, moment text, voornaam text, telefoon text, email text, organisatie text, vacature text)
language sql security definer set search_path to 'public' as $$
  select b.id, b.token, b.moment, c.first_name, c.phone, c.email, o.name, v.title
  from blijver_checkins b
  join applications a on a.id = b.application_id
  join candidates c on c.id = a.candidate_id
  join organizations o on o.id = b.organization_id
  left join vacancies v on v.id = a.vacancy_id
  where b.verstuurd_at is null and b.due_at <= now() and b.due_at > now() - interval '14 days' and a.stage = 'aangenomen'
  order by b.due_at limit 50;
$$;

create or replace function public.blijver_verstuurd(p_id uuid)
returns void language sql security definer set search_path to 'public' as $$
  update blijver_checkins set verstuurd_at = now() where id = p_id and verstuurd_at is null;
$$;

-- Monteur (geen account): korte check-in via link met token.
create or replace function public.blijver_info(t uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('voornaam', c.first_name, 'organisatie', o.name, 'vacature', v.title, 'moment', b.moment, 'beantwoord', b.beantwoord_at is not null)
  from blijver_checkins b
  join applications a on a.id = b.application_id
  join candidates c on c.id = a.candidate_id
  join organizations o on o.id = b.organization_id
  left join vacancies v on v.id = a.vacancy_id
  where b.token = t;
$$;

create or replace function public.blijver_antwoord(t uuid, a jsonb)
returns text language plpgsql security definer set search_path to 'public' as $$
declare b record; cijfer int; th text[] := '{}'; s text;
begin
  select * into b from blijver_checkins where token = t;
  if b.id is null then raise exception 'link niet gevonden'; end if;
  if b.beantwoord_at is not null then return b.signaal; end if;
  if length(a::text) > 3000 then raise exception 'te lang'; end if;
  cijfer := nullif(a->>'cijfer', '')::int;
  if cijfer is null or cijfer < 1 or cijfer > 5 then raise exception 'kies een cijfer van 1 tot 5'; end if;
  if (a->>'reistijd') = 'te_lang' then th := th || 'reistijd'::text; end if;
  if (a->>'afspraken') = 'nee' then th := th || 'afspraken'::text; end if;
  if (a->>'werk') = 'anders' then th := th || 'werk'::text; end if;
  if (a->>'begeleiding') = 'nee' then th := th || 'begeleiding'::text; end if;
  if (a->>'spullen') = 'nee' then th := th || 'spullen'::text; end if;
  s := case when cijfer <= 2 or (a->>'blijven') = 'twijfel' then 'risico'
            when cijfer = 3 or cardinality(th) > 0 then 'let_op' else 'goed' end;
  update blijver_checkins set antwoord = a, beantwoord_at = now(), signaal = s, thema = th where id = b.id;
  insert into application_events (organization_id, application_id, type, body)
    values (b.organization_id, b.application_id, 'systeem', 'Blijverscheck ' || b.moment || ': ' || case s when 'goed' then 'gaat goed' when 'let_op' then 'let op' else 'risico' end);
  return s;
end $$;

-- Werkgever: per aangenomen sollicitant het signaal per moment, nooit de woorden.
create or replace function public.blijvers_overzicht(p_org uuid)
returns table (application_id uuid, moment text, due_at timestamptz, verstuurd_at timestamptz, beantwoord_at timestamptz, signaal text, thema text[])
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not (is_yd_admin() or p_org = my_org()) then raise exception 'geen toegang'; end if;
  return query select b.application_id, b.moment, b.due_at, b.verstuurd_at, b.beantwoord_at, b.signaal, b.thema
    from blijver_checkins b where b.organization_id = p_org order by b.due_at;
end $$;

-- ========== Kanaaladvies: ook blijvers per kanaal ==========
create or replace function public.kanaaladvies_data()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with src as (
    select a.id, a.vacancy_id, a.created_at, a.stage::text stage,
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
  ), ret as (
    select application_id, bool_or(body ilike '%: ja%') ja, bool_or(body ilike '%: nee%') nee
    from application_events where type = 'systeem' and body like 'Na 3 maanden nog in dienst%' group by 1
  ), per_vac as (
    select s.kanaal, s.vacancy_id, count(*) n, count(*) filter (where s.stage = 'aangenomen') aangenomen,
      count(*) filter (where r.ja) blijvers, count(*) filter (where r.ja or r.nee) retentie_bekend,
      greatest(30, extract(epoch from (max(s.created_at) - min(s.created_at))) / 86400) dagen
    from src s left join ret r on r.application_id = s.id where s.kanaal is not null group by 1, 2
  ), agg as (
    select kanaal, sum(n)::int sollicitanten, sum(aangenomen)::int aangenomen, sum(blijvers)::int blijvers, sum(retentie_bekend)::int retentie_bekend,
      count(*)::int vacatures, round(sum(dagen))::int vacaturedagen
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
      'blijvers', coalesce(agg.blijvers, 0), 'retentie_bekend', coalesce(agg.retentie_bekend, 0),
      'vacatures', coalesce(agg.vacatures, 0), 'vacaturedagen', coalesce(agg.vacaturedagen, 0),
      'spend_cents', kosten.spend_cents, 'leads', kosten.leads, 'cpl_min', kosten.cpl_min, 'cpl_max', kosten.cpl_max
    )), '[]'::jsonb))
  from agg full join kosten on kosten.kanaal = agg.kanaal;
$$;

-- ========== Rechten ==========
revoke all on function public.budget_plafond_zetten(uuid, int) from public, anon;
grant execute on function public.budget_plafond_zetten(uuid, int) to authenticated;
revoke all on function public.wervingsactie_aanvragen(uuid, text, int, jsonb) from public, anon;
grant execute on function public.wervingsactie_aanvragen(uuid, text, int, jsonb) to authenticated;
revoke all on function public.wervingsactie_bijwerken(uuid, text, text) from public, anon;
grant execute on function public.wervingsactie_bijwerken(uuid, text, text) to authenticated;
revoke all on function public.wervingsactie_melding(uuid) from public, anon, authenticated;
grant execute on function public.wervingsactie_melding(uuid) to service_role;
revoke all on function public.blijvers_plannen() from public, anon, authenticated;
grant execute on function public.blijvers_plannen() to service_role;
revoke all on function public.blijvers_te_versturen() from public, anon, authenticated;
grant execute on function public.blijvers_te_versturen() to service_role;
revoke all on function public.blijver_verstuurd(uuid) from public, anon, authenticated;
grant execute on function public.blijver_verstuurd(uuid) to service_role;
revoke all on function public.blijver_info(uuid) from public;
grant execute on function public.blijver_info(uuid) to anon, authenticated;
revoke all on function public.blijver_antwoord(uuid, jsonb) from public;
grant execute on function public.blijver_antwoord(uuid, jsonb) to anon, authenticated;
revoke all on function public.blijvers_overzicht(uuid) from public, anon;
grant execute on function public.blijvers_overzicht(uuid) to authenticated;
revoke all on function public.kanaaladvies_data() from public, anon;
grant execute on function public.kanaaladvies_data() to authenticated;

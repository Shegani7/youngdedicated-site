-- Belsnelheid als platform: seintje na 1 uur niet gebeld + werkgeversscore.
-- 7 dec 2026. Klok loopt alleen in werktijd (ma-vr 08:00-18:00, Europe/Amsterdam).

alter table public.vacancies add column if not exists belseintje_live boolean not null default false;
alter table public.applications add column if not exists belseintje_at timestamptz;

-- Starttijd van de belklok: binnen werktijd = sollicitatiemoment, anders volgende werkdag 08:00.
create or replace function public.yd_klok_start(ts timestamptz)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare l timestamp := ts at time zone 'Europe/Amsterdam'; d date := l::date; t time := l::time;
begin
  if extract(isodow from d) <= 5 and t >= time '08:00' and t < time '18:00' then return ts; end if;
  if extract(isodow from d) <= 5 and t < time '08:00' then return (d + time '08:00') at time zone 'Europe/Amsterdam'; end if;
  d := d + 1;
  while extract(isodow from d) > 5 loop d := d + 1; end loop;
  return (d + time '08:00') at time zone 'Europe/Amsterdam';
end $$;

-- Uren tot eerste contact, gerekend vanaf de belklok (nooit negatief).
create or replace function public.yd_beluren(created timestamptz, contact timestamptz)
returns numeric language sql stable set search_path = '' as $$
  select round(greatest(0, extract(epoch from contact - public.yd_klok_start(created)) / 3600)::numeric, 2);
$$;

-- Seintje: sollicitaties die 1 werkuur wachten en nog niet gebeld, gemaild of uitgenodigd zijn.
-- Alleen vacatures met belseintje_live. Claimt atomisch (belseintje_at) zodat er nooit twee seintjes gaan.
create or replace function public.belseintje_claim()
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare r jsonb;
begin
  if public.yd_klok_start(now()) <> now() then return '[]'::jsonb; end if;
  with due as (
    select a.id from applications a join vacancies v on v.id = a.vacancy_id
    where v.belseintje_live and a.first_contact_at is null and a.belseintje_at is null and a.stage = 'nieuw'
      and not (coalesce(a.answers, '{}'::jsonb) ? 'recruitee_id')
      and a.created_at > now() - interval '3 days'
      and now() >= public.yd_klok_start(a.created_at) + interval '1 hour'
      and not exists (select 1 from interviews i where i.application_id = a.id)
    order by a.created_at limit 20
    for update of a skip locked
  ), upd as (
    update applications a set belseintje_at = now() from due where a.id = due.id returning a.*
  ), ev as (
    insert into application_events (organization_id, application_id, type, body, actor_name)
    select u.organization_id, u.id, 'systeem', 'Belseintje: na 1 werkuur nog niet gebeld', 'YoungDedicated' from upd u
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'application_id', u.id, 'first_name', c.first_name, 'last_name', c.last_name, 'phone', c.phone, 'email', c.email, 'city', c.city,
    'vacature', v.title, 'organisatie', o.name, 'source', u.source, 'created_at', u.created_at,
    'wacht_min', round(extract(epoch from now() - public.yd_klok_start(u.created_at)) / 60),
    'naar', coalesce(o.contact_email, 'team@youngdedicated.nl'), 'kopie_team', o.contact_email is not null
  ) order by u.created_at), '[]'::jsonb)
  into r from upd u left join candidates c on c.id = u.candidate_id join vacancies v on v.id = u.vacancy_id join organizations o on o.id = u.organization_id;
  return r;
end $$;
revoke all on function public.belseintje_claim() from public, anon, authenticated;

-- Werkgeversscore: wat de werkgever doet na de sollicitatie, afgezet tegen andere werkgevers via YoungDedicated.
-- Imports uit Recruitee tellen niet mee voor bellen; retentie telt wel mee (is een echte uitkomst).
create or replace function public.werkgever_score(p_org uuid, p_dagen int default 180)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare me jsonb; ref jsonb; n_ref int;
begin
  if p_org is null or not coalesce(p_org = public.my_org() or public.is_yd_admin(), false) then raise exception 'geen toegang'; end if;
  with base as (
    select a.organization_id org, a.id, a.stage, a.created_at, a.first_contact_at,
      public.yd_beluren(a.created_at, a.first_contact_at) uren,
      now() >= public.yd_klok_start(a.created_at) + interval '1 hour' telt,
      exists (select 1 from interviews i where i.application_id = a.id) or a.stage in ('gesprek', 'aangenomen') uitgenodigd
    from applications a
    where not (coalesce(a.answers, '{}'::jsonb) ? 'recruitee_id') and a.created_at > now() - make_interval(days => p_dagen)
  ), per as (
    select org, count(*) filter (where telt) n,
      count(*) filter (where telt and first_contact_at is not null and uren <= 1) binnen_uur,
      count(*) filter (where telt and first_contact_at is not null and uren <= 24) binnen_dag,
      count(*) filter (where first_contact_at is not null) gebeld,
      percentile_cont(0.5) within group (order by uren) filter (where first_contact_at is not null) mediaan,
      count(*) filter (where uitgenodigd) uitgenodigd
    from base group by org
  ), ret as (
    select e.organization_id org, count(*) filter (where e.body ilike '%: ja%') ja, count(*) n
    from application_events e where e.type = 'systeem' and e.body like 'Na % maanden nog in dienst%' group by 1
  ), sc as (
    select p.*, r.ja ret_ja, r.n ret_n,
      case when p.n >= 3 then round(
        case when coalesce(r.n, 0) > 0
          then 60.0 * p.binnen_uur / p.n + 20.0 * p.binnen_dag / p.n + 20.0 * r.ja / r.n
          else 75.0 * p.binnen_uur / p.n + 25.0 * p.binnen_dag / p.n end) end score
    from per p left join ret r on r.org = p.org
  )
  select jsonb_build_object('n', coalesce(n, 0), 'binnen_uur', coalesce(binnen_uur, 0), 'binnen_dag', coalesce(binnen_dag, 0), 'gebeld', coalesce(gebeld, 0),
      'mediaan_uren', round(mediaan::numeric, 2), 'uitgenodigd', coalesce(uitgenodigd, 0), 'ret_ja', coalesce(ret_ja, 0), 'ret_n', coalesce(ret_n, 0), 'score', score,
      'keurmerk', coalesce(n >= 5 and binnen_uur::numeric / nullif(n, 0) >= 0.8, false))
    into me from sc where org = p_org;
  -- Vergelijking: alleen tonen als minstens 3 andere werkgevers een score hebben (anders herleidbaar en niet eerlijk).
  with base as (
    select a.organization_id org, public.yd_beluren(a.created_at, a.first_contact_at) uren, a.first_contact_at,
      now() >= public.yd_klok_start(a.created_at) + interval '1 hour' telt
    from applications a where not (coalesce(a.answers, '{}'::jsonb) ? 'recruitee_id') and a.created_at > now() - make_interval(days => p_dagen) and a.organization_id <> p_org
  ), per as (
    select org, count(*) filter (where telt) n, count(*) filter (where telt and first_contact_at is not null and uren <= 1) binnen_uur,
      percentile_cont(0.5) within group (order by uren) filter (where first_contact_at is not null) mediaan
    from base group by org having count(*) filter (where telt) >= 3
  )
  select count(*), jsonb_build_object('werkgevers', count(*), 'pct_binnen_uur', round(avg(100.0 * binnen_uur / n)), 'mediaan_uren', round(avg(mediaan)::numeric, 2))
    into n_ref, ref from per;
  return coalesce(me, jsonb_build_object('n', 0, 'score', null, 'keurmerk', false)) || jsonb_build_object('regio', case when n_ref >= 3 then ref end, 'dagen', p_dagen);
end $$;
revoke all on function public.werkgever_score(uuid, int) from public, anon;
grant execute on function public.werkgever_score(uuid, int) to authenticated;

-- Test eerst alleen op de sales recruiter (eigen vacature). Andere klanten pas na ja Ransder.
update public.vacancies set belseintje_live = true where id = 'e43b127b-ae20-4c2c-87f6-0bd61cb15ab3';

-- ---------------------------------------------------------------------------
-- Antwoordgarantie (Ransder ja 7 dec): elke monteur krijgt antwoord.
-- 48 uur (vanaf belklok) geen reactie = seintje werkgever. Daarna nog 2 dagen stil =
-- YoungDedicated stuurt namens de werkgever een nette afwijzing + uitnodiging monteurspool.
-- Alleen sollicitaties vanaf 7 dec 2026 en alleen vacatures met antwoordgarantie_live.
alter table public.vacancies add column if not exists antwoordgarantie_live boolean not null default false;
alter table public.vacancies add column if not exists auto_afwijzing_live boolean not null default false; -- pas aan na ja Ransder op de tekst
alter table public.applications add column if not exists antwoord_seintje_at timestamptz;
alter table public.applications add column if not exists auto_afgewezen_at timestamptz;

create or replace function public.antwoord_claim(p_kind text)
returns jsonb language plpgsql security definer set search_path = 'public' as $$
declare r jsonb;
begin
  if p_kind not in ('seintje', 'afwijzing') then raise exception 'onbekend'; end if;
  if public.yd_klok_start(now()) <> now() then return '[]'::jsonb; end if;
  with due as (
    select a.id from applications a join vacancies v on v.id = a.vacancy_id left join candidates c on c.id = a.candidate_id
    where v.antwoordgarantie_live and a.stage = 'nieuw' and a.first_contact_at is null
      and not (coalesce(a.answers, '{}'::jsonb) ? 'recruitee_id')
      and a.created_at >= timestamptz '2026-12-07 00:00+01'
      and not exists (select 1 from interviews i where i.application_id = a.id)
      and not exists (select 1 from candidate_messages m where m.application_id = a.id and m.richting = 'uit')
      and case p_kind
        when 'seintje' then a.antwoord_seintje_at is null and now() >= public.yd_klok_start(a.created_at) + interval '48 hours'
        else v.auto_afwijzing_live and a.antwoord_seintje_at is not null and a.auto_afgewezen_at is null and now() >= a.antwoord_seintje_at + interval '48 hours'
          and nullif(trim(c.email), '') is not null end
    order by a.created_at limit 20
    for update of a skip locked
  ), upd as (
    update applications a set
      antwoord_seintje_at = case when p_kind = 'seintje' then now() else a.antwoord_seintje_at end,
      auto_afgewezen_at = case when p_kind = 'afwijzing' then now() else a.auto_afgewezen_at end,
      stage = case when p_kind = 'afwijzing' then 'afgewezen'::public.stage else a.stage end,
      stage_changed_at = case when p_kind = 'afwijzing' then now() else a.stage_changed_at end
    from due where a.id = due.id returning a.*
  ), ev as (
    insert into application_events (organization_id, application_id, type, body, actor_name)
    select u.organization_id, u.id, 'systeem', case when p_kind = 'seintje'
      then 'Antwoordgarantie: 48 uur geen reactie, seintje naar werkgever'
      else 'Antwoordgarantie: YoungDedicated stuurde namens jullie een nette afwijzing en een uitnodiging voor de monteurspool' end,
      'YoungDedicated' from upd u
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'soort', p_kind, 'application_id', u.id, 'first_name', c.first_name, 'last_name', c.last_name, 'phone', c.phone, 'email', c.email, 'city', c.city,
    'vacature', v.title, 'organisatie', o.name, 'source', u.source, 'created_at', u.created_at,
    'dagen', round(extract(epoch from now() - u.created_at) / 86400),
    'naar', coalesce(o.contact_email, 'team@youngdedicated.nl'), 'kopie_team', o.contact_email is not null
  ) order by u.created_at), '[]'::jsonb)
  into r from upd u left join candidates c on c.id = u.candidate_id join vacancies v on v.id = u.vacancy_id join organizations o on o.id = u.organization_id;
  return r;
end $$;
revoke all on function public.antwoord_claim(text) from public, anon, authenticated;

update public.vacancies set antwoordgarantie_live = true where id = 'e43b127b-ae20-4c2c-87f6-0bd61cb15ab3';
-- ---------------------------------------------------------------------------
-- Testsollicitaties (answers.test = true) tellen nooit mee in score of keurmerk.
-- Keurmerken (verdiend op gemeten gedrag, nooit te koop) + score zichtbaar voor monteurs.
-- 'Belt binnen een uur': minstens 5 sollicitanten en 80% binnen 1 werkuur gebeld.
-- 'Topwerkgever': minstens 10 sollicitanten, score >= 80, retentie bekend en >= 75% blijft,
--   en niemand hoefde door YoungDedicated afgewezen te worden (antwoordgarantie).
create or replace function public._werkgever_stats(p_org uuid, p_dagen int default 180)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare s record; rj int; rn int; auto int; ant_n int; ant int; score numeric;
begin
  select count(*) filter (where telt) n,
    count(*) filter (where telt and first_contact_at is not null and uren <= 1) binnen_uur,
    count(*) filter (where telt and first_contact_at is not null and uren <= 24) binnen_dag,
    count(*) filter (where first_contact_at is not null) gebeld,
    percentile_cont(0.5) within group (order by uren) filter (where first_contact_at is not null) mediaan,
    count(*) filter (where uitgenodigd) uitgenodigd,
    count(*) filter (where oud) ant_n,
    count(*) filter (where oud and auto_afgewezen_at is null and (first_contact_at is not null or stage <> 'nieuw' or uitgenodigd)) ant,
    count(*) filter (where auto_afgewezen_at is not null) auto
  into s from (
    select a.*, public.yd_beluren(a.created_at, a.first_contact_at) uren,
      now() >= public.yd_klok_start(a.created_at) + interval '1 hour' telt,
      now() >= public.yd_klok_start(a.created_at) + interval '48 hours' oud,
      exists (select 1 from interviews i where i.application_id = a.id) or a.stage in ('gesprek', 'aangenomen') uitgenodigd
    from applications a
    where a.organization_id = p_org and not (coalesce(a.answers, '{}'::jsonb) ? 'recruitee_id') and coalesce(a.answers->>'test', '') <> 'true' and a.created_at > now() - make_interval(days => p_dagen)
  ) b;
  select count(*) filter (where e.body ilike '%: ja%'), count(*) into rj, rn
    from application_events e where e.organization_id = p_org and e.type = 'systeem' and e.body like 'Na % maanden nog in dienst%';
  if s.n >= 3 then
    score := round(case when rn > 0 then 60.0 * s.binnen_uur / s.n + 20.0 * s.binnen_dag / s.n + 20.0 * rj / rn
                        else 75.0 * s.binnen_uur / s.n + 25.0 * s.binnen_dag / s.n end);
  end if;
  return jsonb_build_object('n', s.n, 'binnen_uur', s.binnen_uur, 'binnen_dag', s.binnen_dag, 'gebeld', s.gebeld,
    'mediaan_uren', round(s.mediaan::numeric, 2), 'uitgenodigd', s.uitgenodigd, 'ret_ja', rj, 'ret_n', rn,
    'antwoord_n', s.ant_n, 'antwoord', s.ant, 'auto_afgewezen', s.auto, 'score', score,
    'keurmerk', s.n >= 5 and s.binnen_uur::numeric / nullif(s.n, 0) >= 0.8,
    'topwerkgever', coalesce(s.n >= 10 and score >= 80 and rn > 0 and rj::numeric / rn >= 0.75 and s.auto = 0, false));
end $$;
revoke all on function public._werkgever_stats(uuid, int) from public, anon, authenticated;

create or replace function public.werkgever_score(p_org uuid, p_dagen int default 180)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare me jsonb; ref jsonb;
begin
  if p_org is null or not coalesce(p_org = public.my_org() or public.is_yd_admin(), false) then raise exception 'geen toegang'; end if;
  me := public._werkgever_stats(p_org, p_dagen);
  -- Vergelijking alleen bij minstens 3 andere werkgevers met een score (anders herleidbaar en niet eerlijk).
  select case when count(*) >= 3 then jsonb_build_object('werkgevers', count(*),
      'pct_binnen_uur', round(avg(100.0 * (x->>'binnen_uur')::int / (x->>'n')::int)),
      'mediaan_uren', round(avg((x->>'mediaan_uren')::numeric), 2), 'score', round(avg((x->>'score')::numeric))) end
    into ref from (select public._werkgever_stats(o.id, p_dagen) x from organizations o where o.id <> p_org) t where (x->>'n')::int >= 3;
  return me || jsonb_build_object('regio', ref, 'dagen', p_dagen);
end $$;
revoke all on function public.werkgever_score(uuid, int) from public, anon;
grant execute on function public.werkgever_score(uuid, int) to authenticated;

-- Publiek (vacaturepagina): alleen geaggregeerd en pas vanaf 5 gemeten sollicitanten.
create or replace function public.werkgever_keurmerk(p_key text)
returns jsonb language plpgsql stable security definer set search_path = 'public' as $$
declare org uuid; s jsonb;
begin
  select v.organization_id into org from vacancies v where v.intake_key = p_key and v.status::text = 'live' limit 1;
  if org is null then return null; end if;
  s := public._werkgever_stats(org, 180);
  if (s->>'n')::int < 5 then return jsonb_build_object('gemeten', false); end if;
  return jsonb_build_object('gemeten', true, 'n', s->'n',
    'pct_binnen_uur', round(100.0 * (s->>'binnen_uur')::int / (s->>'n')::int),
    'mediaan_min', round((s->>'mediaan_uren')::numeric * 60),
    'pct_antwoord', case when (s->>'antwoord_n')::int > 0 then round(100.0 * (s->>'antwoord')::int / (s->>'antwoord_n')::int) end,
    'belt_binnen_uur', s->'keurmerk', 'topwerkgever', s->'topwerkgever');
end $$;
revoke all on function public.werkgever_keurmerk(text) from public;
grant execute on function public.werkgever_keurmerk(text) to anon, authenticated;

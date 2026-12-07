-- Monteurspool: 60-seconden intake op /monteur/ (7 dec 2026)
-- Live 7 dec 2026 (Ransder ja), zonder ads.
-- Nieuwe intakes krijgen status 'nieuw' en zijn dus onzichtbaar in talent_list (die toont alleen 'actief').
-- YD zet een profiel op 'actief' na controle.

alter table public.talent add column if not exists postcode text;
alter table public.talent add column if not exists radius_km smallint;
alter table public.talent add column if not exists salary_wish text;
alter table public.talent add column if not exists wants text[] not null default '{}';
alter table public.talent add column if not exists bron jsonb not null default '{}'::jsonb;
alter table public.talent add column if not exists updated_at timestamptz;

alter table public.talent drop constraint if exists talent_status_check;
alter table public.talent add constraint talent_status_check
  check (status = any (array['nieuw','actief','gepauzeerd','geplaatst','verwijderd']));

create unique index if not exists talent_phone_uniq on public.talent (phone) where phone is not null;

create or replace function public.talent_intake(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_phone text := regexp_replace(coalesce(p->>'phone',''), '[^0-9+]', '', 'g');
  v_first text := left(btrim(coalesce(p->>'first_name','')), 60);
  v_role  text := left(btrim(coalesce(p->>'role','')), 80);
  v_id uuid;
  v_new boolean := false;
begin
  if coalesce((p->>'consent')::boolean, false) is not true then
    raise exception 'toestemming ontbreekt';
  end if;
  if v_first = '' or v_role = '' then
    raise exception 'voornaam en vak zijn verplicht';
  end if;
  -- 06-nummers naar +316
  if v_phone ~ '^06[0-9]{8}$' then v_phone := '+31' || substr(v_phone, 2);
  elsif v_phone ~ '^0031' then v_phone := '+' || substr(v_phone, 3);
  elsif v_phone ~ '^31[0-9]{9}$' then v_phone := '+' || v_phone;
  end if;
  if v_phone !~ '^\+[0-9]{10,14}$' then
    raise exception 'telefoonnummer klopt niet';
  end if;

  update public.talent set
    first_name = v_first,
    role = v_role,
    city = coalesce(nullif(left(btrim(coalesce(p->>'city','')), 80), ''), city),
    postcode = coalesce(nullif(upper(left(regexp_replace(coalesce(p->>'postcode',''), '\s', '', 'g'), 6)), ''), postcode),
    radius_km = case when coalesce(p->>'radius_km','') <> '' then least(greatest((p->>'radius_km')::int, 5), 100) else radius_km end,
    available = coalesce(nullif(left(coalesce(p->>'available',''), 40), ''), available),
    salary_wish = coalesce(nullif(left(coalesce(p->>'salary_wish',''), 40), ''), salary_wish),
    years_experience = coalesce(nullif(p->>'years','')::smallint, years_experience),
    email = coalesce(nullif(lower(btrim(coalesce(p->>'email',''))), ''), email),
    consent_pool = true, consent_at = now(), updated_at = now()
  where phone = v_phone
  returning id into v_id;

  if v_id is null then
    insert into public.talent (first_name, phone, email, city, postcode, radius_km, role, available, salary_wish,
                               years_experience, source, bron, consent_pool, consent_at, status)
    values (v_first, v_phone, nullif(lower(btrim(coalesce(p->>'email',''))), ''),
            nullif(left(btrim(coalesce(p->>'city','')), 80), ''),
            nullif(upper(left(regexp_replace(coalesce(p->>'postcode',''), '\s', '', 'g'), 6)), ''),
            least(greatest(coalesce((p->>'radius_km')::int, 25), 5), 100),
            v_role, nullif(left(coalesce(p->>'available',''), 40), ''), nullif(left(coalesce(p->>'salary_wish',''), 40), ''),
            nullif(p->>'years','')::smallint,
            left(coalesce(nullif(p->'bron'->>'utm_source',''), nullif(p->>'source',''), 'website'), 40),
            coalesce(p->'bron', '{}'::jsonb), true, now(), 'nieuw')
    returning id into v_id;
    v_new := true;
  end if;

  return jsonb_build_object('ok', true, 'nieuw', v_new);
end $$;

revoke all on function public.talent_intake(jsonb) from public;
grant execute on function public.talent_intake(jsonb) to anon, authenticated;

-- Stand van de pool voor het dagdashboard
create or replace function public.talent_pool_stand()
returns table(totaal bigint, nieuw bigint, actief bigint, deze_week bigint)
language sql stable security definer set search_path to 'public' as $$
  select count(*), count(*) filter (where status='nieuw'), count(*) filter (where status='actief'),
         count(*) filter (where created_at > now() - interval '7 days')
  from public.talent where consent_pool
$$;
revoke all on function public.talent_pool_stand() from public, anon;

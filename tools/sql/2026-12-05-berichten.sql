-- Mailen en appen vanuit het portaal (5 dec 2026)
-- Elke sollicitatie krijgt een eigen antwoordadres: team+k<msg_key>@ (mail) en team+w<msg_key>@ (WhatsApp-draad).
alter table public.applications add column if not exists msg_key text;
update public.applications set msg_key = substr(md5(random()::text || id::text), 1, 8) where msg_key is null;
alter table public.applications alter column msg_key set default substr(md5(random()::text), 1, 8);
create unique index if not exists applications_msg_key_idx on public.applications(msg_key);

create table if not exists public.candidate_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  kanaal text not null check (kanaal in ('mail','whatsapp')),
  richting text not null check (richting in ('uit','in')),
  van_rol text not null check (van_rol in ('werkgever','kandidaat','onbekend')),
  via text not null default 'portaal' check (via in ('portaal','eigen_mail','mail','whatsapp')),
  afzender_naam text,
  afzender_email text,
  onderwerp text,
  body text not null,
  status text not null default 'wachtrij' check (status in ('wachtrij','bezig','verstuurd','fout','ontvangen')),
  fout text,
  extern_id text unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists candidate_messages_app_idx on public.candidate_messages(application_id, created_at);
alter table public.candidate_messages enable row level security;
drop policy if exists cm_admin on public.candidate_messages;
create policy cm_admin on public.candidate_messages for all to authenticated using (is_yd_admin()) with check (is_yd_admin());
drop policy if exists cm_own_read on public.candidate_messages;
create policy cm_own_read on public.candidate_messages for select to authenticated using (organization_id = my_org());

create or replace function public.yd_tel(p text) returns text language sql immutable as $$
  select case when d like '00%' then substr(d, 3) when d like '0%' then '31' || substr(d, 2) else d end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') d) x;
$$;

-- Werkgever verstuurt vanuit het portaal
create or replace function public.bericht_versturen(p_app uuid, p_kanaal text, p_onderwerp text, p_body text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare a record; pr record; nid uuid;
begin
  if p_kanaal not in ('mail','whatsapp') then raise exception 'onbekend kanaal'; end if;
  if length(trim(coalesce(p_body,''))) < 2 then raise exception 'bericht is leeg'; end if;
  select ap.id, ap.organization_id, ap.vacancy_id, c.email, c.phone into a
    from applications ap left join candidates c on c.id = ap.candidate_id where ap.id = p_app;
  if a.id is null then raise exception 'sollicitatie onbekend'; end if;
  if not (is_yd_admin() or a.organization_id = my_org()) then raise exception 'geen toegang'; end if;
  if not coalesce((select v.berichten_live from vacancies v where v.id = a.vacancy_id), false) then raise exception 'berichten staan nog niet aan voor deze vacature'; end if;
  if p_kanaal = 'mail' and coalesce(a.email,'') !~ '@' then raise exception 'kandidaat heeft geen mailadres'; end if;
  if p_kanaal = 'whatsapp' and length(yd_tel(a.phone)) < 10 then raise exception 'kandidaat heeft geen mobiel nummer'; end if;
  select p.full_name, p.email into pr from profiles p where p.id = auth.uid();
  insert into candidate_messages (organization_id, application_id, kanaal, richting, van_rol, via, afzender_naam, afzender_email, onderwerp, body, created_by)
  values (a.organization_id, p_app, p_kanaal, 'uit', 'werkgever', 'portaal', pr.full_name, pr.email, nullif(left(trim(coalesce(p_onderwerp,'')), 200), ''), left(trim(p_body), 4000), auth.uid())
  returning id into nid;
  update applications set first_contact_at = coalesce(first_contact_at, now()) where id = p_app;
  return nid;
end $$;

-- n8n: pak een bericht uit de wachtrij (eenmalig) met alles wat nodig is om te versturen
create or replace function public.bericht_claim(p_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare m record; ctx jsonb;
begin
  update candidate_messages set status = 'bezig' where id = p_id and status = 'wachtrij' and richting = 'uit' returning * into m;
  if m.id is null then return null; end if;
  select jsonb_build_object('id', m.id, 'kanaal', m.kanaal, 'via', m.via, 'onderwerp', m.onderwerp, 'body', m.body,
    'werkgever_naam', coalesce(m.afzender_naam, o.name), 'werkgever_email', m.afzender_email,
    'first_name', c.first_name, 'last_name', c.last_name, 'email', c.email, 'telefoon', yd_tel(c.phone),
    'vacature', v.title, 'organisatie', o.name, 'msg_key', a.msg_key,
    'live', coalesce(v.berichten_live, false),
    'wa_venster', exists (select 1 from candidate_messages x where x.application_id = a.id and x.kanaal = 'whatsapp' and x.richting = 'in' and x.created_at > now() - interval '23 hours'))
  into ctx from applications a left join candidates c on c.id = a.candidate_id left join vacancies v on v.id = a.vacancy_id
  join organizations o on o.id = a.organization_id where a.id = m.application_id;
  return ctx;
end $$;

create or replace function public.bericht_resultaat(p_id uuid, p_ok boolean, p_extern text default null, p_fout text default null)
returns void language sql security definer set search_path to 'public' as $$
  update candidate_messages set status = case when p_ok then 'verstuurd' else 'fout' end, sent_at = case when p_ok then now() end,
    extern_id = coalesce(nullif(p_extern, ''), extern_id), fout = left(p_fout, 500) where id = p_id;
$$;

-- Wie krijgt een seintje bij een antwoord van de kandidaat
create or replace function public.bericht_ontvanger(p_app uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    (select m.afzender_email from candidate_messages m where m.application_id = p_app and m.richting = 'uit' and m.van_rol = 'werkgever' and m.afzender_email like '%@%' order by m.created_at desc limit 1),
    (select o.contact_email from applications a join organizations o on o.id = a.organization_id where a.id = p_app and o.contact_email like '%@%'),
    'team@youngdedicated.nl');
$$;

-- n8n: binnengekomen mail op team+k<key>@ of team+w<key>@
create or replace function public.bericht_inkomend(p_key text, p_kanaal text, p_van text, p_naam text, p_onderwerp text, p_body text, p_extern text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare a record; rol text; nid uuid; van text := lower(trim(coalesce(p_van,'')));
begin
  if p_extern is not null and exists (select 1 from candidate_messages where extern_id = p_extern) then return null; end if;
  select ap.id, ap.organization_id, c.email, c.first_name, c.last_name, c.phone, v.title, o.name org, ap.msg_key into a
    from applications ap left join candidates c on c.id = ap.candidate_id left join vacancies v on v.id = ap.vacancy_id
    join organizations o on o.id = ap.organization_id where ap.msg_key = lower(p_key);
  if a.id is null then return null; end if;
  rol := case
    when van <> '' and van = lower(coalesce(a.email,'')) then 'kandidaat'
    when van = 'team@youngdedicated.nl'
      or exists (select 1 from profiles p where lower(p.email) = van and (p.organization_id = a.organization_id or p.role = 'yd_admin'))
      or exists (select 1 from portal_users u where lower(u.email) = van and u.organization_id = a.organization_id and coalesce(u.actief, true)) then 'werkgever'
    else 'onbekend' end;
  if length(trim(coalesce(p_body,''))) = 0 then return null; end if;
  if rol = 'werkgever' then
    insert into candidate_messages (organization_id, application_id, kanaal, richting, van_rol, via, afzender_naam, afzender_email, onderwerp, body, extern_id)
    values (a.organization_id, a.id, case when p_kanaal = 'whatsapp' then 'whatsapp' else 'mail' end, 'uit', 'werkgever', 'eigen_mail',
      coalesce((select p.full_name from profiles p where lower(p.email) = van limit 1), nullif(p_naam,''), a.org), van, left(p_onderwerp, 200), left(trim(p_body), 4000), p_extern)
    returning id into nid;
    return jsonb_build_object('id', nid, 'rol', rol);
  end if;
  insert into candidate_messages (organization_id, application_id, kanaal, richting, van_rol, via, afzender_naam, afzender_email, onderwerp, body, status, extern_id)
  values (a.organization_id, a.id, 'mail', 'in', rol, 'mail', nullif(p_naam,''), van, left(p_onderwerp, 200), left(trim(p_body), 4000), 'ontvangen', p_extern)
  returning id into nid;
  return jsonb_build_object('id', nid, 'rol', rol, 'naam', trim(coalesce(a.first_name,'') || ' ' || coalesce(a.last_name,'')), 'vacature', a.title, 'organisatie', a.org,
    'email', a.email, 'telefoon', a.phone, 'msg_key', a.msg_key, 'kanaal', 'mail', 'onderwerp', p_onderwerp, 'body', left(trim(p_body), 4000), 'notify', bericht_ontvanger(a.id));
end $$;

-- n8n: binnengekomen WhatsApp op 085. Alleen vastleggen als de kandidaat een portaalbericht via WhatsApp kreeg.
create or replace function public.bericht_inkomend_wa(p_tel text, p_naam text, p_body text, p_extern text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare a record; nid uuid;
begin
  if p_extern is not null and exists (select 1 from candidate_messages where extern_id = p_extern) then return null; end if;
  select ap.id, ap.organization_id, c.first_name, c.last_name, c.email, c.phone, v.title, o.name org, ap.msg_key into a
    from candidate_messages m join applications ap on ap.id = m.application_id left join candidates c on c.id = ap.candidate_id
    left join vacancies v on v.id = ap.vacancy_id join organizations o on o.id = ap.organization_id
    where m.kanaal = 'whatsapp' and m.richting = 'uit' and yd_tel(c.phone) = yd_tel(p_tel) and length(yd_tel(p_tel)) >= 10
    order by m.created_at desc limit 1;
  if a.id is null or length(trim(coalesce(p_body,''))) = 0 then return null; end if;
  insert into candidate_messages (organization_id, application_id, kanaal, richting, van_rol, via, afzender_naam, body, status, extern_id)
  values (a.organization_id, a.id, 'whatsapp', 'in', 'kandidaat', 'whatsapp', nullif(p_naam,''), left(trim(p_body), 4000), 'ontvangen', p_extern)
  returning id into nid;
  return jsonb_build_object('id', nid, 'rol', 'kandidaat', 'naam', trim(coalesce(a.first_name,'') || ' ' || coalesce(a.last_name,'')), 'vacature', a.title, 'organisatie', a.org,
    'email', a.email, 'telefoon', a.phone, 'msg_key', a.msg_key, 'kanaal', 'whatsapp', 'body', left(trim(p_body), 4000), 'notify', bericht_ontvanger(a.id));
end $$;

revoke all on function public.bericht_versturen(uuid, text, text, text) from public, anon;
grant execute on function public.bericht_versturen(uuid, text, text, text) to authenticated;
revoke all on function public.bericht_claim(uuid) from public, anon, authenticated;
revoke all on function public.bericht_resultaat(uuid, boolean, text, text) from public, anon, authenticated;
revoke all on function public.bericht_ontvanger(uuid) from public, anon, authenticated;
revoke all on function public.bericht_inkomend(text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.bericht_inkomend_wa(text, text, text, text) from public, anon, authenticated;
grant execute on function public.bericht_claim(uuid) to service_role;
grant execute on function public.bericht_resultaat(uuid, boolean, text, text) to service_role;
grant execute on function public.bericht_ontvanger(uuid) to service_role;
grant execute on function public.bericht_inkomend(text, text, text, text, text, text, text) to service_role;
grant execute on function public.bericht_inkomend_wa(text, text, text, text) to service_role;

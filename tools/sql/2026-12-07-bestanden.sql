-- Bestanden per sollicitatie + bijlagen bij berichten (7 dec 2026)
insert into storage.buckets (id, name, public, file_size_limit)
values ('bestanden', 'bestanden', false, 15728640)
on conflict (id) do update set public = false, file_size_limit = 15728640;

drop policy if exists bestanden_admin on storage.objects;
create policy bestanden_admin on storage.objects for all to authenticated
  using (bucket_id = 'bestanden' and is_yd_admin()) with check (bucket_id = 'bestanden' and is_yd_admin());
drop policy if exists bestanden_own_read on storage.objects;
create policy bestanden_own_read on storage.objects for select to authenticated
  using (bucket_id = 'bestanden' and (storage.foldername(name))[1] = my_org()::text);
drop policy if exists bestanden_own_insert on storage.objects;
create policy bestanden_own_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'bestanden' and (storage.foldername(name))[1] = my_org()::text);
drop policy if exists bestanden_own_delete on storage.objects;
create policy bestanden_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'bestanden' and (storage.foldername(name))[1] = my_org()::text);

create table if not exists public.candidate_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  path text not null unique,
  naam text not null,
  mime text,
  grootte integer,
  bron text not null default 'werkgever' check (bron in ('werkgever','kandidaat')),
  afzender_naam text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists candidate_files_app_idx on public.candidate_files(application_id, created_at);
alter table public.candidate_files enable row level security;
drop policy if exists cf_admin on public.candidate_files;
create policy cf_admin on public.candidate_files for all to authenticated using (is_yd_admin()) with check (is_yd_admin());
drop policy if exists cf_own_read on public.candidate_files;
create policy cf_own_read on public.candidate_files for select to authenticated using (organization_id = my_org());
drop policy if exists cf_own_insert on public.candidate_files;
create policy cf_own_insert on public.candidate_files for insert to authenticated
  with check (organization_id = my_org() and exists (select 1 from applications a where a.id = application_id and a.organization_id = my_org()));
drop policy if exists cf_own_delete on public.candidate_files;
create policy cf_own_delete on public.candidate_files for delete to authenticated using (organization_id = my_org());

alter table public.candidate_messages add column if not exists bijlagen jsonb;

-- Versturen met bijlagen (alleen bestanden van dezelfde sollicitatie, max 5, alleen mail)
drop function if exists public.bericht_versturen(uuid, text, text, text);
create or replace function public.bericht_versturen(p_app uuid, p_kanaal text, p_onderwerp text, p_body text, p_bijlagen uuid[] default null)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare a record; pr record; nid uuid; bl jsonb;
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
  if coalesce(array_length(p_bijlagen, 1), 0) > 0 then
    if p_kanaal <> 'mail' then raise exception 'bijlagen kunnen alleen per mail'; end if;
    if array_length(p_bijlagen, 1) > 5 then raise exception 'maximaal 5 bijlagen'; end if;
    select jsonb_agg(jsonb_build_object('path', f.path, 'naam', f.naam, 'mime', f.mime, 'grootte', f.grootte))
      into bl from candidate_files f where f.id = any(p_bijlagen) and f.application_id = p_app;
    if bl is null or jsonb_array_length(bl) <> array_length(p_bijlagen, 1) then raise exception 'bijlage hoort niet bij deze kandidaat'; end if;
    if (select sum(coalesce(f.grootte,0)) from candidate_files f where f.id = any(p_bijlagen)) > 20971520 then raise exception 'bijlagen samen groter dan 20 MB'; end if;
  end if;
  select p.full_name, p.email into pr from profiles p where p.id = auth.uid();
  insert into candidate_messages (organization_id, application_id, kanaal, richting, van_rol, via, afzender_naam, afzender_email, onderwerp, body, bijlagen, created_by)
  values (a.organization_id, p_app, p_kanaal, 'uit', 'werkgever', 'portaal', pr.full_name, pr.email, nullif(left(trim(coalesce(p_onderwerp,'')), 200), ''), left(trim(p_body), 4000), bl, auth.uid())
  returning id into nid;
  update applications set first_contact_at = coalesce(first_contact_at, now()) where id = p_app;
  return nid;
end $$;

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
    'live', coalesce(v.berichten_live, false), 'bijlagen', coalesce(m.bijlagen, '[]'::jsonb),
    'wa_venster', exists (select 1 from candidate_messages x where x.application_id = a.id and x.kanaal = 'whatsapp' and x.richting = 'in' and x.created_at > now() - interval '23 hours'))
  into ctx from applications a left join candidates c on c.id = a.candidate_id left join vacancies v on v.id = a.vacancy_id
  join organizations o on o.id = a.organization_id where a.id = m.application_id;
  return ctx;
end $$;

-- Antwoord binnen: geeft nu ook application_id en organization_id terug (voor bijlagen van de kandidaat)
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
    return jsonb_build_object('id', nid, 'rol', rol, 'application_id', a.id, 'organization_id', a.organization_id);
  end if;
  insert into candidate_messages (organization_id, application_id, kanaal, richting, van_rol, via, afzender_naam, afzender_email, onderwerp, body, status, extern_id)
  values (a.organization_id, a.id, 'mail', 'in', rol, 'mail', nullif(p_naam,''), van, left(p_onderwerp, 200), left(trim(p_body), 4000), 'ontvangen', p_extern)
  returning id into nid;
  return jsonb_build_object('id', nid, 'rol', rol, 'application_id', a.id, 'organization_id', a.organization_id, 'naam', trim(coalesce(a.first_name,'') || ' ' || coalesce(a.last_name,'')), 'vacature', a.title, 'organisatie', a.org,
    'email', a.email, 'telefoon', a.phone, 'msg_key', a.msg_key, 'kanaal', 'mail', 'onderwerp', p_onderwerp, 'body', left(trim(p_body), 4000), 'notify', bericht_ontvanger(a.id));
end $$;

-- n8n: bijlage van de kandidaat is in storage gezet, nu vastleggen
create or replace function public.bestand_inkomend(p_app uuid, p_path text, p_naam text, p_mime text, p_grootte integer, p_afzender text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare a record; nid uuid;
begin
  select id, organization_id into a from applications where id = p_app;
  if a.id is null or split_part(p_path, '/', 1) <> a.organization_id::text or split_part(p_path, '/', 2) <> a.id::text then return null; end if;
  insert into candidate_files (organization_id, application_id, path, naam, mime, grootte, bron, afzender_naam, created_by)
  values (a.organization_id, a.id, p_path, left(p_naam, 200), p_mime, p_grootte, 'kandidaat', nullif(p_afzender,''), null)
  on conflict (path) do nothing returning id into nid;
  return nid;
end $$;

revoke all on function public.bericht_versturen(uuid, text, text, text, uuid[]) from public, anon;
grant execute on function public.bericht_versturen(uuid, text, text, text, uuid[]) to authenticated;
revoke all on function public.bericht_claim(uuid) from public, anon, authenticated;
grant execute on function public.bericht_claim(uuid) to service_role;
revoke all on function public.bericht_inkomend(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.bericht_inkomend(text, text, text, text, text, text, text) to service_role;
revoke all on function public.bestand_inkomend(uuid, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.bestand_inkomend(uuid, text, text, text, integer, text) to service_role;
grant select, insert, delete on public.candidate_files to authenticated;
grant all on public.candidate_files to service_role;
notify pgrst, 'reload schema';

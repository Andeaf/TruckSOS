-- pgTAP: migrarea 20261205000100_anon_hide_announcement_location — locația scrisă de șofer (`location`) nu mai ajunge
-- la oaspeți (anon): nici prin public.announcements (coloana nu mai e permisă), nici prin guest_announcements /
-- guest_announcements_near (NULL); restul coloanelor publice și RLS-ul (doar anunțurile deschise) rămân; utilizatorii
-- autentificați văd locația întreagă prin public.announcements.
-- Rulează ca postgres (supabase test db); fiecare persoană e simulată cu SET LOCAL ROLE + request.jwt.claims.
-- Numărătorile sunt restrânse la fixturile acestui test (baza din CI are și datele porții 4.1), cu excepția testului 6,
-- care cere 0 locații pe TOT ce vede anon.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

create function pg_temp.as_user(p_uid uuid, p_role text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
  execute format('set local role %I', p_role);
end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

insert into app.profiles (id, full_name, role, phone, lang)
values
  ('7a000000-0000-4000-8000-0000000000a1', 'L Driver A', 'driver', '+40700000001', 'ro'),
  ('7a000000-0000-4000-8000-0000000000c1', 'L Mechanic M1', 'mechanic', '+40700000011', 'ro');
-- un anunț deschis (cu locație scrisă și coordonate), unul anulat (anon nu-l vede deloc)
insert into app.announcements (id, driver_id, description, location, status, created_at, latitude, longitude)
values
  ('7a111111-0000-4000-8000-0000000000a1', '7a000000-0000-4000-8000-0000000000a1', 'L deschis', 'DN1 km 42, parcarea Lukoil', 'open', now() - interval '1 hour', 44.4268, 26.1025),
  ('7a111111-0000-4000-8000-0000000000a2', '7a000000-0000-4000-8000-0000000000a1', 'L anulat', 'A2 km 10', 'cancelled', now() - interval '2 hours', 44.4268, 26.1025);

-- ── 1–8. Oaspete (anon) ───────────────────────────────────────────────────────────────────────
select pg_temp.as_anon();
select throws_ok($$select location from public.announcements$$, '42501', null,
          '1. anon nu poate cere location din public.announcements');
select throws_ok($$select * from public.announcements$$, '42501', null,
          '2. anon nu poate cere select * din public.announcements (location nu mai e permisă)');
select lives_ok($$select id, driver_id, description, status, created_at, truck_make, truck_model, truck_year, lat_approx, lng_approx from public.announcements$$,
          '3. anon citește în continuare celelalte coloane publice din public.announcements');
select is((select count(*)::int from public.announcements where driver_id = '7a000000-0000-4000-8000-0000000000a1'),
          1, '4. RLS neschimbat: anon vede doar anunțul deschis (1 din 2)');
select is((select count(*)::int from public.guest_announcements where driver_id = '7a000000-0000-4000-8000-0000000000a1'),
          1, '5. guest_announcements ca anon: doar anunțul deschis (security_invoker păstrat)');
select is((select count(*)::int from public.guest_announcements where location is not null),
          0, '6. guest_announcements ca anon: nicio locație scrisă, pe niciun anunț');
select is((select coalesce(location, 'NULL') || '|' || lat_approx::text || '|' || lng_approx::text || '|' || description
             from public.guest_announcements where id = '7a111111-0000-4000-8000-0000000000a1'),
          'NULL|44.43|26.10|L deschis', '7. guest_announcements ca anon: location NULL, zona aproximativă (~1 km) și restul rămân');
select is((select count(*) filter (where location is not null)::text || '|' || count(*)::text
             from public.guest_announcements_near(44.43, 26.10, 50) where driver_id = '7a000000-0000-4000-8000-0000000000a1'),
          '0|1', '8. guest_announcements_near ca anon: anunțul deschis, fără locație');
reset role;

-- ── 9–11. Utilizatori autentificați ───────────────────────────────────────────────────────────
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000a1', 'authenticated');
select is((select location from public.announcements where id = '7a111111-0000-4000-8000-0000000000a1'),
          'DN1 km 42, parcarea Lukoil', '9. șoferul își vede locația scrisă');
reset role;
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select location from public.announcements where id = '7a111111-0000-4000-8000-0000000000a1'),
          'DN1 km 42, parcarea Lukoil', '10. mecanicul vede locația scrisă întreagă a anunțului deschis');
select is((select coalesce(location, 'NULL') from public.guest_announcements where id = '7a111111-0000-4000-8000-0000000000a1'),
          'NULL', '11. guest_announcements dă NULL și utilizatorilor autentificați (comportament declarat: ei citesc public.announcements)');
reset role;

-- ── 12–15. Catalogul ──────────────────────────────────────────────────────────────────────────
select ok(coalesce((select reloptions from pg_class where oid = 'public.guest_announcements'::regclass) @> array['security_invoker=true'], false),
          '12. guest_announcements rămâne security_invoker');
select is(has_column_privilege('anon', 'public.announcements', 'location', 'SELECT')::text || '|'
          || has_column_privilege('anon', 'public.announcements', 'lat_approx', 'SELECT')::text || '|'
          || has_column_privilege('authenticated', 'public.announcements', 'location', 'SELECT')::text,
          'false|true|true', '13. drepturi pe coloane: anon fără location, cu lat_approx; authenticated cu location');
select is((select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum)
             from pg_attribute a where a.attrelid = 'public.guest_announcements'::regclass and a.attnum > 0 and not a.attisdropped),
          'id:uuid,driver_id:uuid,description:text,location:text,status:text,created_at:timestamp with time zone,truck_make:text,truck_model:text,truck_year:smallint,lat_approx:numeric,lng_approx:numeric',
          '14. guest_announcements are aceeași formă (11 coloane, location text pe locul 4): clientul 1.1 nu se rupe');
select ok(has_table_privilege('anon', 'public.guest_announcements', 'SELECT') and has_table_privilege('authenticated', 'public.guest_announcements', 'SELECT'),
          '15. grant-urile pe guest_announcements rămân (anon, authenticated)');

select * from finish();
rollback;

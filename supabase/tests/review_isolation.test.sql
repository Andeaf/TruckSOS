-- pgTAP: migrarea 20261214000100_review_accounts_isolation — conturile demo pentru recenzori nu ajung la utilizatori
-- reali: canalul închis, conversații / mesaje / candidaturi / favorite doar spre alte conturi demo (și
-- admini pentru suport); sesizările și blocarea merg peste tot (testul Apple), conținutul lor invizibil pentru reali și oaspeți, niciun push spre reali, căutările fără ele.
-- Utilizatorii reali nu primesc nicio eroare nouă (regresii: canal, push la anunț real).
-- Conturi sintetice (id-urile 79… nu se ciocnesc cu poarta, bench-ul sau celelalte pgTAP-uri): D = șofer demo,
-- M = mecanic demo, X = mecanic real, R = șofer real, A = admin. Toți la (0.1, -25.0), ca feed-ul pe rază să conțină
-- doar anunțurile testului.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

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
create function pg_temp.as_postgres() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on function pg_temp.as_user(uuid, text), pg_temp.as_anon(), pg_temp.as_postgres() to authenticated, anon;

-- ── Fixturi ──────────────────────────────────────────────────────────────────────────────────────────
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, phone_change,
                        phone_change_token, email_change_token_current, reauthentication_token, is_sso_user, is_anonymous)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now() - interval '40 days',
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now() - interval '40 days', now() - interval '40 days',
       '', '', '', '', '', '', '', '', false, false
  from (values
    ('79000000-0000-4000-8000-0000000000d1'::uuid, 'ri-demo-driver@example.com'),
    ('79000000-0000-4000-8000-0000000000c1', 'ri-demo-mech@example.com'),
    ('79000000-0000-4000-8000-0000000000c2', 'ri-real-mech@example.com'),
    ('79000000-0000-4000-8000-0000000000a2', 'ri-real-driver@example.com'),
    ('79000000-0000-4000-8000-0000000000e1', 'ri-admin@example.com')
  ) as u(id, email);
insert into app.profiles (id, full_name, role, phone, lang, push_enabled, market_push_enabled, latitude, longitude, notify_radius_km, created_at)
values
  ('79000000-0000-4000-8000-0000000000d1', 'RI Sofer Demo',   'driver',   '+40700790001', 'ro', true, true, 0.1, -25.0, null, now() - interval '30 days'),
  ('79000000-0000-4000-8000-0000000000c1', 'RI Mecanic Demo', 'mechanic', '+40700790002', 'ro', true, true, 0.1, -25.0, null, now() - interval '30 days'),
  ('79000000-0000-4000-8000-0000000000c2', 'RI Mecanic Real', 'mechanic', '+40700790003', 'ro', true, true, 0.1, -25.0, null, now() - interval '30 days'),
  ('79000000-0000-4000-8000-0000000000a2', 'RI Sofer Real',   'driver',   '+40700790004', 'ro', true, true, 0.1, -25.0, null, now() - interval '30 days'),
  ('79000000-0000-4000-8000-0000000000e1', 'RI Admin',        'admin',    '+40700790005', 'ro', true, true, 0.1, -25.0, null, now() - interval '30 days');
insert into app.review_accounts (user_id, note) values
  ('79000000-0000-4000-8000-0000000000d1', 'pgTAP'), ('79000000-0000-4000-8000-0000000000c1', 'pgTAP');
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[ri-d1]', '79000000-0000-4000-8000-0000000000d1', 'android'),
  ('ExponentPushToken[ri-c1]', '79000000-0000-4000-8000-0000000000c1', 'android'),
  ('ExponentPushToken[ri-c2]', '79000000-0000-4000-8000-0000000000c2', 'android'),
  ('ExponentPushToken[ri-a2]', '79000000-0000-4000-8000-0000000000a2', 'android'),
  ('ExponentPushToken[ri-e1]', '79000000-0000-4000-8000-0000000000e1', 'android');
insert into public.channels (id, name, type) values ('79444444-0000-4000-8000-000000000001', 'RI canal', 'regional');

-- ── 1–9. Anunțul de depanare al lui D ────────────────────────────────────────────────────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select lives_ok($$insert into public.announcements (id, driver_id, description, location, status, latitude, longitude)
                  values ('79111111-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000d1', 'RI demo', 'RI', 'open', 0.1, -25.0)$$,
          '1. contul demo D publică normal un anunț de depanare');
select pg_temp.as_postgres();
select is((select count(*)::int from app.push_queue where data ->> 'id' = '79111111-0000-4000-8000-0000000000d1'
             and user_id not in ('79000000-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000c1')),
          0, '2. anunțul demo nu pune niciun push în coadă pentru conturi care nu sunt demo');
select is((select count(*)::int from app.push_queue where data ->> 'id' = '79111111-0000-4000-8000-0000000000d1'
             and user_id = '79000000-0000-4000-8000-0000000000c1'),
          1, '3. … dar mecanicul demo M primește push-ul');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select is((select count(*)::int from public.announcements where id = '79111111-0000-4000-8000-0000000000d1'),
          0, '4. mecanicul real X nu vede anunțul demo (public.announcements)');
select is((select count(*)::int from public.open_announcements_near(0.1, -25.0, 50, 50) where id = '79111111-0000-4000-8000-0000000000d1'),
          0, '5. … nici în feed-ul pe rază');
select pg_temp.as_anon();
select is((select count(*)::int from public.guest_announcements where id = '79111111-0000-4000-8000-0000000000d1'),
          0, '6. oaspetele nu vede anunțul demo (guest_announcements)');
select is((select count(*)::int from public.guest_announcements_near(0.1, -25.0, 50, 50) where id = '79111111-0000-4000-8000-0000000000d1'),
          0, '7. … nici pe harta oaspeților');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select count(*)::int from public.announcements where id = '79111111-0000-4000-8000-0000000000d1'),
          1, '8. mecanicul demo M vede anunțul demo');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000e1', 'authenticated');
select is((select count(*)::int from public.announcements where id = '79111111-0000-4000-8000-0000000000d1'),
          1, '9. adminul vede anunțul demo');

-- ── 10–11. Canalul comunității ───────────────────────────────────────────────────────────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select throws_ok($$insert into public.channel_messages (channel_id, sender_id, content)
                   values ('79444444-0000-4000-8000-000000000001', '79000000-0000-4000-8000-0000000000d1', 'RI')$$,
          '42501', null, '10. contul demo nu poate scrie în canal (eroarea RLS obișnuită)');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select lives_ok($$insert into public.channel_messages (channel_id, sender_id, content)
                  values ('79444444-0000-4000-8000-000000000001', '79000000-0000-4000-8000-0000000000c2', 'RI real')$$,
          '11. regresie: un utilizator real scrie în continuare în canal');

-- ── 12–19. Conversații și mesaje ─────────────────────────────────────────────────────────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select throws_ok($$select public.start_direct_conversation('79000000-0000-4000-8000-0000000000c2')$$,
          '42501', 'not_allowed', '12. D nu poate porni o conversație cu un utilizator real (RPC SECURITY DEFINER prins de trigger)');
select lives_ok($$select public.start_direct_conversation('79000000-0000-4000-8000-0000000000c1')$$,
          '13. D poate porni o conversație cu mecanicul demo M');
select lives_ok($$select public.start_direct_conversation('79000000-0000-4000-8000-0000000000e1')$$,
          '14. D poate porni o conversație cu un admin (suport)');
select lives_ok($$insert into public.messages (conversation_id, sender_id, content)
                  select c.id, '79000000-0000-4000-8000-0000000000d1', 'RI catre M' from public.conversations c
                   where c.driver_id = '79000000-0000-4000-8000-0000000000d1' and c.mechanic_id = '79000000-0000-4000-8000-0000000000c1'$$,
          '15. D îi scrie lui M');
select lives_ok($$insert into public.messages (conversation_id, sender_id, content)
                  select c.id, '79000000-0000-4000-8000-0000000000d1', 'RI catre admin' from public.conversations c
                   where c.driver_id = '79000000-0000-4000-8000-0000000000d1' and c.mechanic_id = '79000000-0000-4000-8000-0000000000e1'$$,
          '16. D îi scrie adminului');
select pg_temp.as_postgres();
select is((select count(*)::int from app.push_queue q join public.conversations c on c.id::text = q.data ->> 'id'
            where c.driver_id = '79000000-0000-4000-8000-0000000000d1' and q.user_id in ('79000000-0000-4000-8000-0000000000c1', '79000000-0000-4000-8000-0000000000e1')),
          2, '17. push-urile de mesaj ajung la M și la admin');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select lives_ok($$select public.start_direct_conversation('79000000-0000-4000-8000-0000000000d1')$$,
          '18. un utilizator real poate porni o conversație cu un cont demo (gărzile sunt doar pe apelantul demo)');
select lives_ok($$insert into public.messages (conversation_id, sender_id, content)
                  select c.id, '79000000-0000-4000-8000-0000000000c2', 'RI de la X' from public.conversations c
                   where c.driver_id = '79000000-0000-4000-8000-0000000000c2' and c.mechanic_id = '79000000-0000-4000-8000-0000000000d1'$$,
          '18b. … și îi poate scrie');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select throws_ok($$insert into public.messages (conversation_id, sender_id, content)
                   select c.id, '79000000-0000-4000-8000-0000000000d1', 'RI raspuns' from public.conversations c
                    where c.driver_id = '79000000-0000-4000-8000-0000000000c2' and c.mechanic_id = '79000000-0000-4000-8000-0000000000d1'$$,
          '42501', 'not_allowed', '19. … dar contul demo nu-i poate răspunde');

-- ── 20–22. Candidaturi ───────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000a2', 'authenticated');
select lives_ok($$insert into public.announcements (id, driver_id, description, location, status, latitude, longitude)
                  values ('79111111-0000-4000-8000-0000000000a2', '79000000-0000-4000-8000-0000000000a2', 'RI real', 'RI', 'open', 0.1, -25.0)$$,
          '20. regresie: șoferul real publică un anunț');
select pg_temp.as_postgres();
select is((select count(*)::int from app.push_queue where data ->> 'id' = '79111111-0000-4000-8000-0000000000a2'
             and user_id = '79000000-0000-4000-8000-0000000000c2'),
          1, '21. regresie: mecanicul real primește push-ul anunțului real');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c1', 'authenticated');
select throws_ok($$select public.apply_to_announcement('79111111-0000-4000-8000-0000000000a2', 'fixed', 100, 'RON', 'RI')$$,
          '42501', 'not_allowed', '22. mecanicul demo nu poate candida la anunțul unui utilizator real');
select lives_ok($$select public.apply_to_announcement('79111111-0000-4000-8000-0000000000d1', 'fixed', 100, 'RON', 'RI')$$,
          '23. mecanicul demo poate candida la anunțul șoferului demo');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select lives_ok($$select public.apply_to_announcement('79111111-0000-4000-8000-0000000000d1', 'fixed', 90, 'RON', 'RI real')$$,
          '24. un mecanic real poate candida (după id) la anunțul demo: apelantul nu e demo');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select throws_ok($$select public.accept_application(a.id) from public.applications a
                    where a.announcement_id = '79111111-0000-4000-8000-0000000000d1' and a.mechanic_id = '79000000-0000-4000-8000-0000000000c2'$$,
          '42501', 'not_allowed', '24b. … dar șoferul demo nu-l poate accepta (acceptarea l-ar pune în legătură cu un real)');

-- ── 25–28. Market ────────────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select lives_ok($$insert into public.market_listings (id, seller_id, title, description, price, currency, category)
                  values ('79555555-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000d1', 'RI zqxw izolare', 'RI', 1, 'RON', 'tires')$$,
          '25. contul demo publică normal în Market');
select pg_temp.as_postgres();
select is((select count(*) filter (where user_id not in ('79000000-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000c1'))::text
               || '|' || count(*) filter (where user_id = '79000000-0000-4000-8000-0000000000c1')::text
             from app.push_queue where data ->> 'id' = '79555555-0000-4000-8000-0000000000d1'),
          '0|1', '26. anunțul demo din Market: niciun push spre conturi reale, unul spre M');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select is((select count(*)::int from public.market_listings where id = '79555555-0000-4000-8000-0000000000d1')
          + (select count(*)::int from public.search_market_listings('zqxw') where id = '79555555-0000-4000-8000-0000000000d1'),
          0, '27. utilizatorul real nu vede anunțul demo din Market (tabel și căutare)');
select pg_temp.as_anon();
select is((select count(*)::int from public.guest_market_listings where id = '79555555-0000-4000-8000-0000000000d1'),
          0, '28. oaspetele nu vede anunțul demo din Market');

-- ── 29–32. Descoperire ───────────────────────────────────────────────────────────────────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select is((select string_agg(full_name, ',' order by full_name) from public.search_mechanics('RI Mecanic')),
          'RI Mecanic Real', '29. search_mechanics pentru un utilizator real: fără mecanicul demo');
select is((select count(*)::int from public.search_users('RI ') where id in ('79000000-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000c1')),
          0, '30. search_users pentru un utilizator real: fără conturile demo');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000e1', 'authenticated');
select is((select string_agg(full_name, ',' order by full_name) from public.search_mechanics('RI Mecanic')),
          'RI Mecanic Demo,RI Mecanic Real', '31. adminul vede și mecanicul demo în search_mechanics');
select pg_temp.as_anon();
select is((select count(*)::int from public.guest_search_mechanics('RI Mecanic') where id = '79000000-0000-4000-8000-0000000000c1'),
          0, '32. guest_search_mechanics (oaspeți): fără mecanicul demo');

-- ── 33–36. Favorite, sesizări (permise), vizualizări, profil după id ──────────────────────────────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select throws_ok($$insert into public.favorite_mechanics (driver_id, mechanic_id) values ('79000000-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000c2')$$,
          '42501', 'not_allowed', '33. contul demo nu poate pune la favorite un mecanic real');
select lives_ok($$insert into public.reports (reporter_id, reported_user_id, reason) values ('79000000-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000c2', 'spam')$$,
          '34. contul demo poate face o sesizare despre un utilizator real (testul de raportare cerut de Apple)');
select lives_ok($$insert into public.reports (reporter_id, announcement_id, reason) values ('79000000-0000-4000-8000-0000000000d1', '79111111-0000-4000-8000-0000000000a2', 'spam')$$,
          '34b. … și despre anunțul unui utilizator real');
select public.record_announcement_view('79111111-0000-4000-8000-0000000000a2');
select pg_temp.as_postgres();
select is((select count(*)::int from app.push_queue q where q.data ->> 'type' = 'report'
             and q.data ->> 'id' in (select r.id::text from public.reports r where r.reporter_id = '79000000-0000-4000-8000-0000000000d1')),
          0, '34c. sesizările contului demo ajung doar în panoul adminilor, fără push');
select is((select count(*)::int from public.announcement_views where viewer_id = '79000000-0000-4000-8000-0000000000d1'),
          0, '35. vizualizarea contului demo pe un anunț real nu se înregistrează');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select is((select count(*)::int from public.profiles where id in ('79000000-0000-4000-8000-0000000000d1', '79000000-0000-4000-8000-0000000000c1')),
          2, '36. profilul unui cont demo citit după id rămâne accesibil utilizatorilor reali');
select pg_temp.as_postgres();

-- ── 37–40. Catalogul ─────────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_policies where policyname like '%review_isolation%' and permissive = 'RESTRICTIVE'),
          5, '37. cinci politici RESTRICTIVE noi');
select is((select count(*)::int from pg_trigger where tgname = 'zz_review_isolation' and not tgisinternal),
          9, '38. nouă triggere zz_review_isolation (fără gardă pe sesizări)');
select is(has_table_privilege('anon', 'app.review_accounts', 'SELECT')::text || '|' || has_table_privilege('authenticated', 'app.review_accounts', 'SELECT')::text,
          'false|false', '39. clientul nu citește lista conturilor demo');
select is(has_function_privilege('anon', 'app.review_account_ids()', 'EXECUTE')::text || '|'
          || has_function_privilege('anon', 'app.viewer_sees_review_content()', 'EXECUTE')::text || '|'
          || has_function_privilege('anon', 'app.is_review_account(uuid)', 'EXECUTE')::text,
          'true|false|false', '40. anon execută doar review_account_ids()');

-- ── 41–45. Date vechi mixte: contul demo nu mai editează, dar poate șterge (ștergerea contului, anunțurile) ─────
-- Mesaje „vechi” ale lui D, puse ca postgres: în conversația pornită de X (18) și în canal.
insert into public.messages (id, conversation_id, sender_id, content, announcement_id)
select v.id, c.id, '79000000-0000-4000-8000-0000000000d1', v.content, '79111111-0000-4000-8000-0000000000d1'
  from public.conversations c,
       (values ('79666666-0000-4000-8000-000000000001'::uuid, 'RI vechi text'), ('79666666-0000-4000-8000-000000000002'::uuid, '')) v(id, content)
 where c.driver_id = '79000000-0000-4000-8000-0000000000c2' and c.mechanic_id = '79000000-0000-4000-8000-0000000000d1';
insert into public.messages (id, conversation_id, sender_id, content)
select '79666666-0000-4000-8000-000000000003', c.id, '79000000-0000-4000-8000-0000000000d1', 'RI de editat'
  from public.conversations c
 where c.driver_id = '79000000-0000-4000-8000-0000000000c2' and c.mechanic_id = '79000000-0000-4000-8000-0000000000d1';
insert into public.channel_messages (id, channel_id, sender_id, content) values
  ('79777777-0000-4000-8000-000000000001', '79444444-0000-4000-8000-000000000001', '79000000-0000-4000-8000-0000000000d1', 'RI vechi in canal');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select throws_ok($$select public.edit_message('messages', '79666666-0000-4000-8000-000000000003', 'RI editat')$$,
          '42501', 'not_allowed', '41. contul demo nu-și poate edita un mesaj vechi trimis unui utilizator real');
select throws_ok($$select public.edit_message('channel_messages', '79777777-0000-4000-8000-000000000001', 'RI editat')$$,
          '42501', 'not_allowed', '42. contul demo nu-și poate edita un mesaj vechi din canal');
select lives_ok($$select public.delete_message('channel_messages', '79777777-0000-4000-8000-000000000001')$$,
          '43. … dar și-l poate șterge');
select lives_ok($$select public.delete_message('messages', '79666666-0000-4000-8000-000000000003')$$,
          '44. contul demo își poate șterge mesajul din conversația mixtă');
select lives_ok($$delete from public.announcements where id = '79111111-0000-4000-8000-0000000000d1'$$,
          '45. contul demo își poate șterge anunțul atașat în mesaje din conversația mixtă (SET NULL + tombstone trec)');

-- ── 46–53. Blocarea merge peste tot; respingerea automată a candidaturilor nu e refuzată ─────────────────
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select lives_ok($$insert into public.announcements (id, driver_id, description, location, status, latitude, longitude)
                  values ('79111111-0000-4000-8000-0000000000d2', '79000000-0000-4000-8000-0000000000d1', 'RI demo 2', 'RI', 'open', 0.1, -25.0)$$,
          '46. șoferul demo publică al doilea anunț');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c1', 'authenticated');
select lives_ok($$select public.apply_to_announcement('79111111-0000-4000-8000-0000000000d2', 'fixed', 100, 'RON', 'RI')$$,
          '47. mecanicul demo candidează');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c2', 'authenticated');
select lives_ok($$select public.apply_to_announcement('79111111-0000-4000-8000-0000000000d2', 'fixed', 90, 'RON', 'RI real')$$,
          '48. mecanicul real candidează după id');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000d1', 'authenticated');
select lives_ok($$select public.block_user('79000000-0000-4000-8000-0000000000c2')$$,
          '49. contul demo blochează un utilizator real (candidatura lui în așteptare se respinge)');
select lives_ok($$select public.accept_application(a.id) from public.applications a
                   where a.announcement_id = '79111111-0000-4000-8000-0000000000d2' and a.mechanic_id = '79000000-0000-4000-8000-0000000000c1'$$,
          '50. șoferul demo acceptă mecanicul demo (celelalte candidaturi se resping)');
select pg_temp.as_user('79000000-0000-4000-8000-0000000000c1', 'authenticated');
select lives_ok($$select public.block_user('79000000-0000-4000-8000-0000000000a2')$$,
          '51. mecanicul demo blochează un șofer real');
select pg_temp.as_postgres();
select is((select string_agg(status, ',') from public.applications
            where announcement_id = '79111111-0000-4000-8000-0000000000d2' and mechanic_id = '79000000-0000-4000-8000-0000000000c2'),
          'rejected', '52. candidatura mecanicului real a fost respinsă');
select is((select count(*)::int from public.blocked_users
            where (blocker_id, blocked_id) in (('79000000-0000-4000-8000-0000000000d1'::uuid, '79000000-0000-4000-8000-0000000000c2'::uuid),
                                               ('79000000-0000-4000-8000-0000000000c1'::uuid, '79000000-0000-4000-8000-0000000000a2'::uuid))),
          2, '53. ambele blocări sunt salvate');

select * from finish();
rollback;

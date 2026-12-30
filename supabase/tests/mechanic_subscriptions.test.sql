begin;
create extension if not exists pgtap with schema extensions;
select plan(70);

create function pg_temp.as_user(p_uid uuid, p_role text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
  execute format('set local role %I', p_role);
end $$;
create function pg_temp.as_postgres() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on function pg_temp.as_user(uuid, text), pg_temp.as_postgres() to authenticated, anon;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, phone_change,
                        phone_change_token, email_change_token_current, reauthentication_token, is_sso_user, is_anonymous)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '', '', '', '', '', false, false
  from (values
    ('7a000000-0000-4000-8000-0000000000d1'::uuid, 'sb-d@example.com'),
    ('7a000000-0000-4000-8000-0000000000c1'::uuid, 'sb-l@example.com'),
    ('7a000000-0000-4000-8000-0000000000c2'::uuid, 'sb-t@example.com'),
    ('7a000000-0000-4000-8000-0000000000c3'::uuid, 'sb-s@example.com'),
    ('7a000000-0000-4000-8000-0000000000e1'::uuid, 'sb-a@example.com'),
    ('7a000000-0000-4000-8000-0000000000c4'::uuid, 'sb-r@example.com'),
    ('7a000000-0000-4000-8000-0000000000c5'::uuid, 'sb-n@example.com')
  ) as u(id, email);
insert into app.profiles (id, full_name, role, phone, lang, push_enabled, market_push_enabled, latitude, longitude, notify_radius_km, created_at)
values
  ('7a000000-0000-4000-8000-0000000000d1', 'SB Sofer', 'driver', '+40700791000', 'ro', true, true, 0.2, -26.0, null, now() - interval '90 days'),
  ('7a000000-0000-4000-8000-0000000000c1', 'SB Mecanic Expirat', 'mechanic', '+40700791001', 'ro', true, true, 0.2, -26.0, null, now() - interval '90 days'),
  ('7a000000-0000-4000-8000-0000000000c2', 'SB Mecanic Proba', 'mechanic', '+40700791002', 'ro', true, true, 0.2, -26.0, null, now() - interval '90 days'),
  ('7a000000-0000-4000-8000-0000000000c3', 'SB Mecanic Abonat', 'mechanic', '+40700791003', 'ro', true, true, 0.2, -26.0, null, now() - interval '90 days'),
  ('7a000000-0000-4000-8000-0000000000e1', 'SB Admin', 'admin', '+40700791004', 'ro', true, true, 0.2, -26.0, null, now() - interval '90 days'),
  ('7a000000-0000-4000-8000-0000000000c4', 'SB Mecanic Demo', 'mechanic', '+40700791005', 'ro', true, true, 0.2, -26.0, null, now() - interval '90 days');
insert into app.review_accounts (user_id, note) values ('7a000000-0000-4000-8000-0000000000c4', 'pgTAP');
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[sb-d]', '7a000000-0000-4000-8000-0000000000d1', 'android'),
  ('ExponentPushToken[sb-l]', '7a000000-0000-4000-8000-0000000000c1', 'android'),
  ('ExponentPushToken[sb-t]', '7a000000-0000-4000-8000-0000000000c2', 'android'),
  ('ExponentPushToken[sb-s]', '7a000000-0000-4000-8000-0000000000c3', 'android'),
  ('ExponentPushToken[sb-a]', '7a000000-0000-4000-8000-0000000000e1', 'android'),
  ('ExponentPushToken[sb-r]', '7a000000-0000-4000-8000-0000000000c4', 'android');
insert into public.channels (id, name, type) values ('7a444444-0000-4000-8000-000000000001', 'SB canal', 'regional');
insert into app.announcements (id, driver_id, description, location, status, mechanic_id, latitude, longitude, created_at)
values
  ('7a111111-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-0000000000d1', 'SB 01', 'SB loc', 'open', null, 0.2, -26.0, now() - interval '1 hour'),
  ('7a111111-0000-4000-8000-000000000002', '7a000000-0000-4000-8000-0000000000d1', 'SB 02', 'SB loc', 'accepted', '7a000000-0000-4000-8000-0000000000c1', 0.2, -26.0, now() - interval '1 hour'),
  ('7a111111-0000-4000-8000-000000000003', '7a000000-0000-4000-8000-0000000000d1', 'SB 03', 'SB loc', 'resolved', '7a000000-0000-4000-8000-0000000000c1', 0.2, -26.0, now() - interval '1 hour'),
  ('7a111111-0000-4000-8000-000000000004', '7a000000-0000-4000-8000-0000000000d1', 'SB 04', 'SB loc', 'open', null, 0.2, -26.0, now() - interval '1 hour'),
  ('7a111111-0000-4000-8000-000000000005', '7a000000-0000-4000-8000-0000000000c1', 'SB 05', 'SB loc', 'cancelled', null, 0.2, -26.0, now() - interval '40 hours'),
  ('7a111111-0000-4000-8000-000000000006', '7a000000-0000-4000-8000-0000000000c1', 'SB 06', 'SB loc', 'open', null, 0.2, -26.0, now() - interval '1 hour'),
  ('7a111111-0000-4000-8000-000000000008', '7a000000-0000-4000-8000-0000000000d1', 'SB 08', 'SB loc', 'open', null, 0.2, -26.0, now() - interval '1 hour');
insert into public.applications (id, announcement_id, mechanic_id, price_type, price_amount, currency, status)
values
  ('7a333333-0000-4000-8000-000000000001', '7a111111-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-0000000000c1', 'fixed', 100, 'RON', 'rejected'),
  ('7a333333-0000-4000-8000-000000000004', '7a111111-0000-4000-8000-000000000004', '7a000000-0000-4000-8000-0000000000c1', 'fixed', 100, 'RON', 'pending'),
  ('7a333333-0000-4000-8000-000000000006', '7a111111-0000-4000-8000-000000000006', '7a000000-0000-4000-8000-0000000000c2', 'fixed', 100, 'RON', 'pending');
insert into public.conversations (id, announcement_id, driver_id, mechanic_id, is_direct)
values
  ('7a222222-0000-4000-8000-000000000002', '7a111111-0000-4000-8000-000000000002', '7a000000-0000-4000-8000-0000000000d1', '7a000000-0000-4000-8000-0000000000c1', false),
  ('7a222222-0000-4000-8000-000000000003', '7a111111-0000-4000-8000-000000000003', '7a000000-0000-4000-8000-0000000000d1', '7a000000-0000-4000-8000-0000000000c1', false),
  ('7a222222-0000-4000-8000-00000000000d', null, '7a000000-0000-4000-8000-0000000000d1', '7a000000-0000-4000-8000-0000000000c1', true),
  ('7a222222-0000-4000-8000-00000000000a', null, '7a000000-0000-4000-8000-0000000000c1', '7a000000-0000-4000-8000-0000000000e1', true);
insert into public.messages (conversation_id, sender_id, content)
values
  ('7a222222-0000-4000-8000-000000000002', '7a000000-0000-4000-8000-0000000000d1', 'SB vechi'),
  ('7a222222-0000-4000-8000-000000000003', '7a000000-0000-4000-8000-0000000000d1', 'SB vechi'),
  ('7a222222-0000-4000-8000-00000000000d', '7a000000-0000-4000-8000-0000000000d1', 'SB vechi'),
  ('7a222222-0000-4000-8000-00000000000a', '7a000000-0000-4000-8000-0000000000e1', 'SB vechi');
insert into public.market_listings (id, seller_id, title, description, price, currency, category, status)
values
  ('7a555555-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-0000000000c1', 'SB anvelope', 'SB', 10, 'RON', 'tires', 'active'),
  ('7a555555-0000-4000-8000-000000000002', '7a000000-0000-4000-8000-0000000000c1', 'SB jante', 'SB', 10, 'RON', 'tires', 'sold');
insert into storage.objects (bucket_id, name) values ('photos', 'chat/7a222222-0000-4000-8000-000000000002/sb.jpg'), ('photos', 'chat/7a222222-0000-4000-8000-00000000000d/sb.jpg');
insert into public.messages (id, conversation_id, sender_id, content, image_path) values ('7a333333-0000-4000-8000-00000000000f', '7a222222-0000-4000-8000-000000000003', '7a000000-0000-4000-8000-0000000000c1', 'SB poza', 'chat/7a222222-0000-4000-8000-000000000003/sb.jpg');

select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select enforced::text || '|' || locked::text || '|' || coalesce(trial_ends_at::text, '-') from public.my_subscription_status()), 'false|false|-', '1. blocajul oprit: starea mecanicului');
select is((select count(*)::int from public.open_announcements_near(0.2, -26.0, 50, 50) where id in ('7a111111-0000-4000-8000-000000000001', '7a111111-0000-4000-8000-000000000004')), 2, '2. blocajul oprit: feed-ul e neschimbat');
select is((select count(*)::int from public.messages where content = 'SB vechi'), 4, '3. blocajul oprit: mesajele sunt neschimbate');
select pg_temp.as_postgres();
select is((select count(*)::int from app.mechanic_trials where user_id::text like '7a000000-%'), 0, '4. blocajul oprit: nu se acordă nicio perioadă');
select throws_ok('select app.start_subscription_enforcement()', 'P0001', 'trial_days_new_not_set', '5. pornirea e refuzată fără durata pentru mecanicii noi');
select throws_ok('update app.subscription_settings set enforcement_enabled = true', '23514', null, '6. nici direct în setări nu se poate porni fără ea');
update app.subscription_settings set trial_days_new = 7;
select throws_ok('update app.subscription_settings set enforcement_enabled = true', '23514', null, '7. pornirea direct în setări e refuzată și cu durata pusă: doar funcția de pornire');
select lives_ok($t$select app.start_subscription_enforcement()$t$, '8. pornirea reușește');
select is((select source || '|' || (ends_at = now() + interval '30 days')::text from app.mechanic_trials where user_id = '7a000000-0000-4000-8000-0000000000c1'), 'existing|true', '9. mecanicul existent primește 30 de zile de la pornire');
select is((select count(*)::int from app.mechanic_trials where user_id in ('7a000000-0000-4000-8000-0000000000d1', '7a000000-0000-4000-8000-0000000000e1')), 0, '10. șoferul și adminul nu primesc perioadă');
update app.subscription_settings set trial_days_existing = 1, trial_days_new = 14;
select lives_ok($t$select app.start_subscription_enforcement()$t$, '11. a doua pornire nu dă eroare');
select is((select (ends_at = now() + interval '30 days')::text from app.mechanic_trials where user_id = '7a000000-0000-4000-8000-0000000000c1'), 'true', '12. perioada deja acordată nu se schimbă odată cu setările');
insert into app.profiles (id, full_name, role, phone, lang) values ('7a000000-0000-4000-8000-0000000000c5', 'SB Mecanic Nou', 'mechanic', '+40700791009', 'ro');
select is((select source || '|' || (ends_at = now() + interval '14 days')::text from app.mechanic_trials where user_id = '7a000000-0000-4000-8000-0000000000c5'), 'new|true', '13. mecanicul nou primește durata pentru conturi noi');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select enforced::text || '|' || locked::text from public.my_subscription_status()), 'true|false', '14. în perioada gratuită mecanicul nu e blocat');
select pg_temp.as_postgres();
update app.mechanic_trials set started_at = now() - interval '31 days', ends_at = now() - interval '1 day' where user_id in ('7a000000-0000-4000-8000-0000000000c1', '7a000000-0000-4000-8000-0000000000c3', '7a000000-0000-4000-8000-0000000000c4');
insert into app.mechanic_subscriptions (user_id, store, environment, product_id, expires_at) values ('7a000000-0000-4000-8000-0000000000c3', 'play_store', 'production', 'sb', now() + interval '20 days');
select is((select string_agg(app.mechanic_is_locked(u)::text, '|' order by o) from unnest(array['7a000000-0000-4000-8000-0000000000c1', '7a000000-0000-4000-8000-0000000000c2', '7a000000-0000-4000-8000-0000000000c3', '7a000000-0000-4000-8000-0000000000c4', '7a000000-0000-4000-8000-0000000000d1', '7a000000-0000-4000-8000-0000000000e1', '7a000000-0000-4000-8000-0000000000c5', null]::uuid[]) with ordinality x(u, o)), 'true|false|false|false|false|false|false|false', '15. blocat e doar mecanicul expirat: L|probă|abonat|demo|șofer|admin|nou|null');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select enforced::text || '|' || locked::text from public.my_subscription_status()), 'true|true', '16. starea mecanicului expirat');
select is((select count(*)::int from public.open_announcements_near(0.2, -26.0, 50, 50)), 0, '17. feed-ul complet e gol pentru mecanicul blocat');
select is((select string_agg(description, ',' order by description) from public.announcements where description like 'SB %'), 'SB 02,SB 03,SB 05,SB 06', '18. vede doar anunțurile lui și lucrările la care a fost acceptat');
select is((select string_agg(description || '|' || coalesce(location, 'NULL') || '|' || lat_approx::text, ',' order by description) from public.visitor_announcements_near(0.2, -26.0, 50, 50)), 'SB 01|NULL|0.20,SB 04|NULL|0.20,SB 08|NULL|0.20', '19. lista de vizitator: anunțurile deschise ale altora, fără locația scrisă, cu poziția aproximativă');
select is((select string_agg(c.id::text, ',' order by c.id) from public.conversations c where exists (select 1 from public.messages m where m.conversation_id = c.id)), '7a222222-0000-4000-8000-000000000002,7a222222-0000-4000-8000-00000000000a', '20. citește mesajele doar în lucrarea acceptată și în conversația cu adminul');
select throws_ok($t$select public.resubmit_application('7a333333-0000-4000-8000-000000000001', 'fixed', 100, 'RON', 'SB')$t$, '42501', 'subscription_required', '21. nu poate retrimite o ofertă');
select throws_ok($t$select public.apply_to_announcement('7a111111-0000-4000-8000-000000000008', 'fixed', 100, 'RON', 'SB')$t$, '42501', 'subscription_required', '22. nu poate trimite o ofertă');
select pg_temp.as_postgres();
select set_config('request.jwt.claims', json_build_object('sub', '7a000000-0000-4000-8000-0000000000c1', 'role', 'authenticated')::text, true);
select throws_ok($t$select public.accept_announcement('7a111111-0000-4000-8000-000000000001')$t$, '42501', 'subscription_required', '23. nu poate accepta direct un anunț');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select throws_ok($t$insert into public.messages (conversation_id, sender_id, content) values ('7a222222-0000-4000-8000-00000000000d', '7a000000-0000-4000-8000-0000000000c1', 'SB')$t$, '42501', 'subscription_required', '24. nu poate scrie într-o conversație directă');
select throws_ok($t$insert into public.messages (conversation_id, sender_id, content, deleted_at) values ('7a222222-0000-4000-8000-00000000000d', '7a000000-0000-4000-8000-0000000000c1', 'SB', now())$t$, '42501', 'subscription_required', '25. nici cu un mesaj marcat din start ca șters');
select throws_ok($t$insert into public.channel_messages (channel_id, sender_id, content, deleted_at) values ('7a444444-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-0000000000c1', 'SB', now())$t$, '42501', 'subscription_required', '26. … și nici în canal');
select is((select string_agg((storage.foldername(name))[2], ',' order by name) from storage.objects where name like 'chat/7a222222-%'), '7a222222-0000-4000-8000-000000000002', '27. vede fișierele doar din lucrarea acceptată');
select throws_ok($t$insert into storage.objects (bucket_id, name, owner_id) values ('photos', 'chat/7a222222-0000-4000-8000-00000000000d/sb2.jpg', '7a000000-0000-4000-8000-0000000000c1')$t$, '42501', null, '28. nu poate încărca fișiere într-o conversație închisă');
select throws_ok($t$insert into public.market_listing_photos (listing_id, storage_path) values ('7a555555-0000-4000-8000-000000000001', 'market/7a000000-0000-4000-8000-0000000000c1/sb.jpg')$t$, '42501', 'subscription_required', '29. nu poate adăuga poze la un anunț din Market');
select pg_temp.as_postgres();
delete from app.mechanic_trials where user_id = '7a000000-0000-4000-8000-0000000000c1';
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select lives_ok($t$update public.profiles set full_name = 'SB Mecanic Expirat 2' where id = '7a000000-0000-4000-8000-0000000000c1'$t$, '30. își poate modifica profilul');
select pg_temp.as_postgres();
select is((select count(*)::int from app.mechanic_trials where user_id = '7a000000-0000-4000-8000-0000000000c1'), 0, '31. modificarea profilului nu dă o perioadă nouă');
insert into app.mechanic_trials (user_id, source, started_at, ends_at) values ('7a000000-0000-4000-8000-0000000000c1', 'existing', now() - interval '31 days', now() - interval '1 day');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select throws_ok($t$insert into public.messages (conversation_id, sender_id, content) values ('7a222222-0000-4000-8000-000000000003', '7a000000-0000-4000-8000-0000000000c1', 'SB')$t$, '42501', 'subscription_required', '32. nu poate scrie după ce lucrarea e rezolvată');
select lives_ok($t$insert into public.messages (conversation_id, sender_id, content) values ('7a222222-0000-4000-8000-000000000002', '7a000000-0000-4000-8000-0000000000c1', 'SB lucrare')$t$, '33. scrie în conversația lucrării acceptate');
select lives_ok($t$insert into public.messages (conversation_id, sender_id, content) values ('7a222222-0000-4000-8000-00000000000a', '7a000000-0000-4000-8000-0000000000c1', 'SB suport')$t$, '34. scrie adminului (suport)');
select throws_ok($t$select public.start_direct_conversation('7a000000-0000-4000-8000-0000000000c2')$t$, '42501', 'subscription_required', '35. nu poate porni o conversație directă');
select throws_ok($t$insert into public.channel_messages (channel_id, sender_id, content) values ('7a444444-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-0000000000c1', 'SB')$t$, '42501', 'subscription_required', '36. nu poate scrie în canal');
select throws_ok($t$insert into public.market_listings (seller_id, title, description, price, currency, category) values ('7a000000-0000-4000-8000-0000000000c1', 'SB nou', 'SB', 1, 'RON', 'tires')$t$, '42501', 'subscription_required', '37. nu poate publica în Market');
select throws_ok($t$update public.market_listings set status = 'active' where id = '7a555555-0000-4000-8000-000000000002'$t$, '42501', 'subscription_required', '38. nu poate reactiva un anunț din Market');
select throws_ok($t$update public.market_listings set price = 11 where id = '7a555555-0000-4000-8000-000000000001'$t$, '42501', 'subscription_required', '39. nu poate modifica un anunț activ din Market');
select lives_ok($t$update public.market_listings set status = 'sold' where id = '7a555555-0000-4000-8000-000000000001'$t$, '40. poate marca vândut un anunț din Market');
select throws_ok($t$insert into public.announcements (driver_id, description, location, status, latitude, longitude) values ('7a000000-0000-4000-8000-0000000000c1', 'SB nou', 'SB', 'open', 0.2, -26.0)$t$, '42501', 'subscription_required', '41. nu poate publica un anunț de depanare');
select throws_ok($t$select public.repost_announcement('7a111111-0000-4000-8000-000000000005')$t$, '42501', 'subscription_required', '42. nu poate republica un anunț anulat');
select lives_ok($t$select public.accept_application('7a333333-0000-4000-8000-000000000006')$t$, '43. își poate încheia propriul anunț deschis: acceptă o ofertă primită');
select lives_ok($t$insert into public.reports (reporter_id, reported_user_id, reason) values ('7a000000-0000-4000-8000-0000000000c1', '7a000000-0000-4000-8000-0000000000d1', 'spam')$t$, '44. poate face o sesizare');
select pg_temp.as_postgres();
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000d1', 'authenticated');
select lives_ok($t$insert into public.messages (conversation_id, sender_id, content) values ('7a222222-0000-4000-8000-00000000000d', '7a000000-0000-4000-8000-0000000000d1', 'SB text secret')$t$, '45. șoferul îi scrie mecanicului blocat fără eroare');
select lives_ok($t$insert into public.messages (conversation_id, sender_id, content) values ('7a222222-0000-4000-8000-000000000002', '7a000000-0000-4000-8000-0000000000d1', 'SB text lucrare')$t$, '46. șoferul scrie în conversația lucrării');
select lives_ok($t$insert into public.announcements (id, driver_id, description, location, status, latitude, longitude) values ('7a111111-0000-4000-8000-000000000009', '7a000000-0000-4000-8000-0000000000d1', 'SB 09', 'SB loc', 'open', 0.2, -26.0)$t$, '47. șoferul publică un anunț fără eroare');
select is((select count(*)::int from public.my_subscription_status()), 0, '48. șoferul nu are stare de abonament');
select pg_temp.as_postgres();
select is((select title || '|' || body || '|' || coalesce(ios_title, '-') || '|' || coalesce(ios_body, '-') from app.push_queue where user_id = '7a000000-0000-4000-8000-0000000000c1' and data ->> 'id' = '7a222222-0000-4000-8000-00000000000d' order by id desc limit 1), 'Mesaj nou|Îl poți citi cu un abonament activ.|Mesaj nou|Îl poți citi cu un abonament activ.', '49. notificarea pentru mecanicul blocat nu arată textul și nici numele');
select is((select (body like '%SB text lucrare%')::text from app.push_queue where user_id = '7a000000-0000-4000-8000-0000000000c1' and data ->> 'id' = '7a222222-0000-4000-8000-000000000002' order by id desc limit 1), 'true', '50. notificarea din lucrarea acceptată arată textul');
select is((select string_agg(user_id::text, ',' order by user_id) from app.push_queue where data ->> 'id' = '7a111111-0000-4000-8000-000000000009' and user_id in ('7a000000-0000-4000-8000-0000000000c1', '7a000000-0000-4000-8000-0000000000c2', '7a000000-0000-4000-8000-0000000000c3')), '7a000000-0000-4000-8000-0000000000c2,7a000000-0000-4000-8000-0000000000c3', '51. anunțul nou ajunge la mecanicul în probă și la cel abonat, nu la cel blocat');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000d1', 'authenticated');
select lives_ok($t$select public.accept_application('7a333333-0000-4000-8000-000000000004')$t$, '52. șoferul poate accepta o ofertă trimisă înainte de blocare');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select lives_ok($t$insert into public.messages (conversation_id, sender_id, content) select id, '7a000000-0000-4000-8000-0000000000c1', 'SB raspuns' from public.conversations where announcement_id = '7a111111-0000-4000-8000-000000000004'$t$, '53. … iar conversația ei e deschisă pentru mecanicul blocat');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000d1', 'authenticated');
select lives_ok($t$update public.announcements set status = 'resolved' where id = '7a111111-0000-4000-8000-000000000002'$t$, '54. șoferul marchează lucrarea rezolvată');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select count(*)::int from public.messages where conversation_id = '7a222222-0000-4000-8000-000000000002'), 0, '55. după „rezolvat” conversația se închide');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c3', 'authenticated');
select lives_ok($t$select public.apply_to_announcement('7a111111-0000-4000-8000-000000000001', 'fixed', 100, 'RON', 'SB')$t$, '56. mecanicul abonat trimite o ofertă');
select is((select locked::text || '|' || store || '|' || will_renew::text from public.my_subscription_status()), 'false|play_store|true', '57. starea mecanicului abonat');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c2', 'authenticated');
select lives_ok($t$insert into public.channel_messages (channel_id, sender_id, content) values ('7a444444-0000-4000-8000-000000000001', '7a000000-0000-4000-8000-0000000000c2', 'SB')$t$, '58. mecanicul în probă scrie în canal');
select pg_temp.as_postgres();
insert into public.blocked_users (blocker_id, blocked_id) values ('7a000000-0000-4000-8000-0000000000d1', '7a000000-0000-4000-8000-0000000000c1');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select count(*)::int from public.visitor_announcements_near(0.2, -26.0, 50, 50)), 0, '59. lista de vizitator respectă blocarea dintre utilizatori');
select pg_temp.as_postgres();
delete from public.blocked_users where blocker_id = '7a000000-0000-4000-8000-0000000000d1' and blocked_id = '7a000000-0000-4000-8000-0000000000c1';
insert into app.announcements (id, driver_id, description, location, status, latitude, longitude) values ('7a111111-0000-4000-8000-00000000000c', '7a000000-0000-4000-8000-0000000000c4', 'SB demo', 'SB', 'open', 0.2, -26.0);
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select count(*)::int from public.visitor_announcements_near(0.2, -26.0, 50, 50) where id = '7a111111-0000-4000-8000-00000000000c'), 0, '60. lista de vizitator ascunde anunțurile conturilor demo');
select pg_temp.as_postgres();
update app.mechanic_subscriptions set environment = 'sandbox' where user_id = '7a000000-0000-4000-8000-0000000000c3';
select is(app.mechanic_is_locked('7a000000-0000-4000-8000-0000000000c3'), true, '61. un abonament de test nu deblochează');
update app.mechanic_subscriptions set environment = 'production', revoked_at = now() where user_id = '7a000000-0000-4000-8000-0000000000c3';
select is(app.mechanic_is_locked('7a000000-0000-4000-8000-0000000000c3'), true, '62. un abonament rambursat nu deblochează');
update app.mechanic_subscriptions set revoked_at = null, expires_at = now() - interval '1 minute' where user_id = '7a000000-0000-4000-8000-0000000000c3';
select is(app.mechanic_is_locked('7a000000-0000-4000-8000-0000000000c3'), true, '63. un abonament expirat nu deblochează');
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select public.purge_user_data();
select pg_temp.as_postgres();
select is((select (deleted_at is not null)::text || '|' || (select (content = '' and image_path is null and deleted_at is not null)::text from public.messages where id = '7a333333-0000-4000-8000-00000000000f') from app.profiles p where p.id = '7a000000-0000-4000-8000-0000000000c1'), 'true|true', '64. mecanicul blocat își poate șterge contul');
delete from app.mechanic_trials where user_id = '7a000000-0000-4000-8000-0000000000c5';
select is(app.mechanic_is_locked('7a000000-0000-4000-8000-0000000000c5'), false, '65. fără rând de probă, contul nou nu e blocat');
delete from app.mechanic_trials where user_id = '7a000000-0000-4000-8000-0000000000c1';
select is(app.mechanic_is_locked('7a000000-0000-4000-8000-0000000000c1'), false, '66. fără rând de probă, contul vechi are perioada socotită de la pornire');
insert into app.mechanic_trials (user_id, source, started_at, ends_at) values ('7a000000-0000-4000-8000-0000000000c1', 'existing', now() - interval '31 days', now() - interval '1 day');
update app.subscription_settings set enforcement_enabled = false;
select is(app.mechanic_is_locked('7a000000-0000-4000-8000-0000000000c1'), false, '67. oprirea blocajului deblochează pe toată lumea');
delete from app.subscription_settings;
select pg_temp.as_user('7a000000-0000-4000-8000-0000000000c1', 'authenticated');
select is((select count(*)::int from public.announcements where description = 'SB 01'), 1, '68. fără rândul de setări nimeni nu e blocat');
select pg_temp.as_postgres();
select is((select string_agg(has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE')::text, '|') from unnest(array['anon', 'authenticated']) r, unnest(array['app.subscription_settings', 'app.mechanic_trials', 'app.mechanic_subscriptions']) t), 'false|false|false|false|false|false', '69. clientul nu are acces direct la tabele');
select is((select has_function_privilege('anon', 'public.my_subscription_status()', 'EXECUTE')::text || '|' || has_function_privilege('authenticated', 'app.mechanic_is_locked(uuid)', 'EXECUTE')::text || '|' || has_function_privilege('service_role', 'app.start_subscription_enforcement()', 'EXECUTE')::text), 'false|false|false', '70. funcțiile interne sunt închise');

select * from finish();
rollback;

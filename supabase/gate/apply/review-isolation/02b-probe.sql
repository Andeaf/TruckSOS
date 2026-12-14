-- Proba 02b (după migrare, în aceeași tranzacție BEGIN … ROLLBACK): izolarea conturilor demo, ca rolul real al
-- clientului (`authenticated` cu request.jwt.claims, `anon`). Conturi SINTETICE (nu review.*: acelea sunt banate pe
-- producție, iar garda de ban rulează înaintea gărzilor noi): D = șofer demo, M = mecanic demo, X = mecanic real,
-- R = șofer real, A = admin. Toți stau în largul Atlanticului (0.1, -25.0), ca feed-ul pe rază să conțină doar
-- anunțurile probei. Push-urile se numără doar pe rândurile din app.push_queue legate de obiectele probei.
-- La final: timpii EXPLAIN (ANALYZE) înainte / după (02b-probe-before.sql) și numele conturilor review.* reale.
CREATE TEMP TABLE probe_result (ord int, k text, v text) ON COMMIT DROP;
SELECT pg_temp.review_bench('dupa');

CREATE FUNCTION pg_temp.rv_as(p_uid uuid, p_role text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  IF p_role = 'anon' THEN
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
  END IF;
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END $f$;
CREATE FUNCTION pg_temp.rv_reset() RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
END $f$;
GRANT EXECUTE ON FUNCTION pg_temp.rv_as(uuid, text), pg_temp.rv_reset() TO authenticated, anon;

DO $probe$
DECLARE
  c_d   CONSTANT uuid := 'e1500000-0000-4000-8000-0000000000d1';
  c_m   CONSTANT uuid := 'e1500000-0000-4000-8000-0000000000c1';
  c_x   CONSTANT uuid := 'e1500000-0000-4000-8000-0000000000c2';
  c_r   CONSTANT uuid := 'e1500000-0000-4000-8000-0000000000a2';
  c_a   CONSTANT uuid := 'e1500000-0000-4000-8000-0000000000e1';
  c_ann CONSTANT uuid := 'e1511111-0000-4000-8000-0000000000d1';   -- anunțul lui D (demo)
  c_anr CONSTANT uuid := 'e1511111-0000-4000-8000-0000000000a2';   -- anunțul lui R (real)
  c_lst CONSTANT uuid := 'e1555555-0000-4000-8000-0000000000d1';   -- listingul lui D (demo)
  c_ch  CONSTANT uuid := 'e1544444-0000-4000-8000-000000000001';
  v     text;
  v2    text;
  v3    text;
  v4    text;
  n1    bigint;
  n2    bigint;
  n3    bigint;
  v_conv_m uuid;
  v_conv_a uuid;
  v_conv_x uuid;
  v_app    uuid;
BEGIN
  -- ── fixturi (ca postgres) ──
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, phone_change,
                          phone_change_token, email_change_token_current, reauthentication_token, is_sso_user, is_anonymous)
  SELECT '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now() - interval '40 days',
         '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now() - interval '40 days', now() - interval '40 days',
         '', '', '', '', '', '', '', '', false, false
    FROM (VALUES (c_d, 'probe-review-d@example.invalid'), (c_m, 'probe-review-m@example.invalid'),
                 (c_x, 'probe-review-x@example.invalid'), (c_r, 'probe-review-r@example.invalid'),
                 (c_a, 'probe-review-a@example.invalid')) u(id, email);
  INSERT INTO app.profiles (id, full_name, role, phone, lang, push_enabled, market_push_enabled, latitude, longitude, notify_radius_km, created_at)
  VALUES (c_d, 'Probe Sofer Demo',   'driver',   '+40700990001', 'ro', true, true, 0.1, -25.0, NULL, now() - interval '30 days'),
         (c_m, 'Probe Mecanic Demo', 'mechanic', '+40700990002', 'ro', true, true, 0.1, -25.0, NULL, now() - interval '30 days'),
         (c_x, 'Probe Mecanic Real', 'mechanic', '+40700990003', 'ro', true, true, 0.1, -25.0, NULL, now() - interval '30 days'),
         (c_r, 'Probe Sofer Real',   'driver',   '+40700990004', 'ro', true, true, 0.1, -25.0, NULL, now() - interval '30 days'),
         (c_a, 'Probe Admin',        'admin',    '+40700990005', 'ro', true, true, 0.1, -25.0, NULL, now() - interval '30 days');
  INSERT INTO app.review_accounts (user_id, note) VALUES (c_d, 'proba 02b'), (c_m, 'proba 02b');
  INSERT INTO public.push_tokens (token, user_id, platform) VALUES
    ('ExponentPushToken[probe-review-m]', c_m, 'android'), ('ExponentPushToken[probe-review-x]', c_x, 'android'),
    ('ExponentPushToken[probe-review-a]', c_a, 'android'), ('ExponentPushToken[probe-review-d]', c_d, 'android');
  INSERT INTO public.channels (id, name, type) VALUES (c_ch, 'Probe canal', 'regional');
  INSERT INTO app.announcements (id, driver_id, description, location, status, latitude, longitude, created_at)
  VALUES (c_anr, c_r, 'Probe anunt real', 'Probe', 'open', 0.1, -25.0, now() - interval '1 hour');

  -- 1–5. D publică un anunț de depanare: niciun push spre conturi reale, invizibil pentru reali și oaspeți
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  INSERT INTO public.announcements (id, driver_id, description, location, status, latitude, longitude)
  VALUES (c_ann, c_d, 'Probe anunt demo', 'Probe', 'open', 0.1, -25.0);
  PERFORM pg_temp.rv_reset();
  SELECT count(*) FILTER (WHERE q.user_id NOT IN (c_d, c_m)), count(*) FILTER (WHERE q.user_id = c_m) INTO n1, n2
    FROM app.push_queue q WHERE q.data ->> 'id' = c_ann::text;
  INSERT INTO probe_result VALUES (1, 'D publica un anunt: randuri push_queue pentru conturi care nu sunt demo, pe TOATA baza (asteptat 0)', n1::text);
  INSERT INTO probe_result VALUES (2, 'D publica un anunt: randuri push_queue pentru mecanicul demo M (asteptat 1)', n2::text);

  PERFORM pg_temp.rv_as(c_x, 'authenticated');
  SELECT count(*) INTO n1 FROM public.announcements WHERE id = c_ann;
  SELECT count(*) INTO n2 FROM public.open_announcements_near(0.1, -25.0, 50, 50) WHERE id = c_ann;
  SELECT count(*) INTO n3 FROM public.open_announcements_near(0.1, -25.0, 50, 50) WHERE id = c_anr;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (3, 'mecanicul real X: anuntul demo in public.announcements | in open_announcements_near | anuntul real in feed (asteptat 0|0|1)',
    n1 || '|' || n2 || '|' || n3);

  PERFORM pg_temp.rv_as(NULL, 'anon');
  SELECT count(*) INTO n1 FROM public.guest_announcements WHERE id = c_ann;
  SELECT count(*) INTO n2 FROM public.guest_announcements_near(0.1, -25.0, 50, 50) WHERE id = c_ann;
  SELECT count(*) INTO n3 FROM public.guest_announcements WHERE id = c_anr;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (4, 'oaspete (anon): anuntul demo in guest_announcements | guest_announcements_near | anuntul real (asteptat 0|0|1)',
    n1 || '|' || n2 || '|' || n3);

  PERFORM pg_temp.rv_as(c_m, 'authenticated');
  SELECT count(*) INTO n1 FROM public.announcements WHERE id = c_ann;
  SELECT count(*) INTO n3 FROM public.announcements WHERE id = c_anr;
  PERFORM pg_temp.rv_reset();
  PERFORM pg_temp.rv_as(c_a, 'authenticated');
  SELECT count(*) INTO n2 FROM public.announcements WHERE id = c_ann;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (5, 'anuntul demo vazut de M (demo) | de admin; anuntul real vazut de M (asteptat 1|1|1)', n1 || '|' || n2 || '|' || n3);

  -- 6. canalul comunității
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  BEGIN
    INSERT INTO public.channel_messages (channel_id, sender_id, content) VALUES (c_ch, c_d, 'Probe');
    v := 'GRESIT: permis';
  EXCEPTION WHEN insufficient_privilege THEN v := 'OK: 42501';
            WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (6, 'D scrie in canalul comunitatii (asteptat OK: 42501)', v);

  -- 7–9. conversații pornite de D
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  BEGIN
    PERFORM public.start_direct_conversation(c_x);
    v := 'GRESIT: permis';
  EXCEPTION WHEN insufficient_privilege THEN v := 'OK: 42501';
            WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  BEGIN
    v_conv_m := public.start_direct_conversation(c_m);
    v_conv_a := public.start_direct_conversation(c_a);
    v2 := 'OK: permis|permis';
  EXCEPTION WHEN OTHERS THEN v2 := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (7, 'D porneste conversatie cu mecanicul real X (asteptat OK: 42501)', v);
  INSERT INTO probe_result VALUES (8, 'D porneste conversatie cu M (demo) si cu adminul (asteptat OK: permis|permis)', v2);

  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  BEGIN
    INSERT INTO public.messages (conversation_id, sender_id, content) VALUES (v_conv_m, c_d, 'Probe catre M');
    INSERT INTO public.messages (conversation_id, sender_id, content) VALUES (v_conv_a, c_d, 'Probe catre admin');
    v := 'ok';
  EXCEPTION WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  SELECT count(*) FILTER (WHERE q.user_id = c_m AND q.data ->> 'id' = v_conv_m::text),
         count(*) FILTER (WHERE q.user_id = c_a AND q.data ->> 'id' = v_conv_a::text)
    INTO n1, n2 FROM app.push_queue q WHERE q.data ->> 'id' IN (v_conv_m::text, v_conv_a::text);
  INSERT INTO probe_result VALUES (9, 'D trimite mesaj lui M si adminului: push spre M | spre admin (asteptat 1|1)',
    CASE WHEN v = 'ok' THEN n1 || '|' || n2 ELSE v END);

  -- 10–11. utilizatorul real X îi scrie lui D (permis: gărzile sunt doar pe apelantul demo); D nu-i poate răspunde
  PERFORM pg_temp.rv_as(c_x, 'authenticated');
  BEGIN
    v_conv_x := public.start_direct_conversation(c_d);
    INSERT INTO public.messages (conversation_id, sender_id, content) VALUES (v_conv_x, c_x, 'Probe de la X');
    v := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (10, 'mecanicul real X porneste conversatie cu D si ii scrie (asteptat OK: permis)', v);
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  BEGIN
    INSERT INTO public.messages (conversation_id, sender_id, content) VALUES (v_conv_x, c_d, 'Probe raspuns');
    v := 'GRESIT: permis';
  EXCEPTION WHEN insufficient_privilege THEN v := 'OK: 42501';
            WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (11, 'D raspunde in conversatia cu X (asteptat OK: 42501)', v);

  -- 12–13. candidaturi ale mecanicului demo
  PERFORM pg_temp.rv_as(c_m, 'authenticated');
  BEGIN
    PERFORM public.apply_to_announcement(c_anr, 'fixed', 100, 'RON', 'Probe');
    v := 'GRESIT: permis';
  EXCEPTION WHEN insufficient_privilege THEN v := 'OK: 42501';
            WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  BEGIN
    PERFORM public.apply_to_announcement(c_ann, 'fixed', 100, 'RON', 'Probe');
    v2 := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN v2 := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (12, 'M (demo) candideaza la anuntul real al lui R (asteptat OK: 42501)', v);
  INSERT INTO probe_result VALUES (13, 'M (demo) candideaza la anuntul lui D (asteptat OK: permis)', v2);

  -- 14–15. Market: anunțul lui D invizibil pentru reali / oaspeți, fără push spre reali
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  INSERT INTO public.market_listings (id, seller_id, title, description, price, currency, category)
  VALUES (c_lst, c_d, 'Probe zqxw izolare', 'Probe', 1, 'RON', 'tires');
  PERFORM pg_temp.rv_reset();
  PERFORM pg_temp.rv_as(c_x, 'authenticated');
  SELECT count(*) INTO n1 FROM public.market_listings WHERE id = c_lst;
  SELECT count(*) INTO n2 FROM public.search_market_listings('zqxw') WHERE id = c_lst;
  PERFORM pg_temp.rv_reset();
  PERFORM pg_temp.rv_as(NULL, 'anon');
  SELECT count(*) INTO n3 FROM public.guest_market_listings WHERE id = c_lst;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (14, 'Market demo vazut de X: market_listings | search_market_listings | anon guest_market_listings (asteptat 0|0|0)',
    n1 || '|' || n2 || '|' || n3);
  SELECT count(*) FILTER (WHERE q.user_id NOT IN (c_d, c_m)), count(*) FILTER (WHERE q.user_id = c_m) INTO n1, n2
    FROM app.push_queue q WHERE q.data ->> 'id' = c_lst::text;
  INSERT INTO probe_result VALUES (15, 'Market demo: push spre conturi care nu sunt demo, pe TOATA baza | spre M (asteptat 0|1)', n1 || '|' || n2);

  -- 16–17. descoperire
  PERFORM pg_temp.rv_as(c_x, 'authenticated');
  SELECT EXISTS (SELECT 1 FROM public.search_mechanics('Probe Mecanic') s WHERE s.id = c_m)::text,
         EXISTS (SELECT 1 FROM public.search_users('Probe') s WHERE s.id IN (c_d, c_m))::text,
         EXISTS (SELECT 1 FROM public.search_mechanics('Probe Mecanic') s WHERE s.id = c_x)::text INTO v, v2, v3;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (16, 'X (real): M in search_mechanics | D/M in search_users | X insusi in search_mechanics (asteptat false|false|true)',
    v || '|' || v2 || '|' || v3);
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  SELECT EXISTS (SELECT 1 FROM public.search_mechanics('Probe Mecanic') s WHERE s.id = c_m)::text INTO v;
  PERFORM pg_temp.rv_reset();
  PERFORM pg_temp.rv_as(c_a, 'authenticated');
  SELECT EXISTS (SELECT 1 FROM public.search_mechanics('Probe Mecanic') s WHERE s.id = c_m)::text,
         EXISTS (SELECT 1 FROM public.search_users('Probe') s WHERE s.id = c_d)::text INTO v2, v3;
  PERFORM pg_temp.rv_reset();
  PERFORM pg_temp.rv_as(NULL, 'anon');
  SELECT EXISTS (SELECT 1 FROM public.guest_search_mechanics('Probe Mecanic') s WHERE s.id = c_m)::text INTO v4;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (17, 'M in search_mechanics pentru D | admin; D in search_users pentru admin; M in guest_search_mechanics (anon) (asteptat true|true|true|false)',
    v || '|' || v2 || '|' || v3 || '|' || v4);

  -- 18. favorite pe conturi reale (refuzat); sesizări pe conținut real (permise: testul de raportare cerut de Apple)
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  BEGIN
    INSERT INTO public.favorite_mechanics (driver_id, mechanic_id) VALUES (c_d, c_x);
    v := 'GRESIT: permis';
  EXCEPTION WHEN insufficient_privilege THEN v := 'OK: 42501';
            WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  BEGIN
    INSERT INTO public.reports (reporter_id, reported_user_id, reason) VALUES (c_d, c_x, 'spam');
    INSERT INTO public.reports (reporter_id, announcement_id, reason) VALUES (c_d, c_anr, 'spam');
    v2 := 'OK: permis|permis';
  EXCEPTION WHEN OTHERS THEN v2 := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  BEGIN
    INSERT INTO public.favorite_mechanics (driver_id, mechanic_id) VALUES (c_d, c_m);
    v3 := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN v3 := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  SELECT count(*) INTO n1 FROM public.reports WHERE reporter_id = c_d;
  SELECT count(*) INTO n2 FROM app.push_queue q WHERE q.user_id NOT IN (c_d, c_m) AND q.data ->> 'type' = 'report'
     AND q.data ->> 'id' IN (SELECT r.id::text FROM public.reports r WHERE r.reporter_id = c_d);
  INSERT INTO probe_result VALUES (18, 'D: favorit pe X real | sesizare pe X real si pe anuntul real al lui R | favorit pe M demo | sesizari salvate | push de sesizare spre admini, pe TOATA baza (asteptat OK: 42501|OK: permis|permis|OK: permis|2|0)',
    v || '|' || v2 || '|' || v3 || '|' || n1 || '|' || n2);

  -- 19. vizualizarea lui D pe anunțul real nu se înregistrează
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  PERFORM public.record_announcement_view(c_anr);
  PERFORM pg_temp.rv_reset();
  SELECT count(*) INTO n1 FROM public.announcement_views WHERE viewer_id = c_d AND announcement_id = c_anr;
  INSERT INTO probe_result VALUES (19, 'D vede anuntul real: randuri in announcement_views (asteptat 0)', n1::text);

  -- 20. profilul unui cont demo citit după id rămâne accesibil (varianta 2: fără filtru în view-uri)
  PERFORM pg_temp.rv_as(c_x, 'authenticated');
  SELECT count(*) INTO n1 FROM public.profiles WHERE id IN (c_d, c_m);
  PERFORM pg_temp.rv_reset();
  PERFORM pg_temp.rv_as(NULL, 'anon');
  SELECT count(*) INTO n2 FROM public.guest_profiles WHERE id = c_m;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (20, 'profilul demo dupa id: X vede D si M in public.profiles | anon vede M in guest_profiles (asteptat 2|1)', n1 || '|' || n2);

  -- 21–22. blocarea funcționează peste tot (Apple); respingerea automată a candidaturilor nu e refuzată de gardă
  SELECT count(*) INTO n3 FROM app.push_queue q WHERE q.user_id IN (c_x, c_r);
  PERFORM pg_temp.rv_as(c_x, 'authenticated');
  BEGIN
    PERFORM public.apply_to_announcement(c_ann, 'fixed', 100, 'RON', 'Probe X');
    v := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN v := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  SELECT a.id INTO v_app FROM public.applications a WHERE a.announcement_id = c_ann AND a.mechanic_id = c_m;
  PERFORM pg_temp.rv_as(c_d, 'authenticated');
  BEGIN
    PERFORM public.block_user(c_x);
    v2 := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN v2 := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  BEGIN
    PERFORM public.accept_application(v_app);
    v3 := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN v3 := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  PERFORM pg_temp.rv_as(c_m, 'authenticated');
  BEGIN
    PERFORM public.block_user(c_r);
    v4 := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN v4 := 'GRESIT: ' || SQLSTATE || ' ' || SQLERRM;
  END;
  PERFORM pg_temp.rv_reset();
  INSERT INTO probe_result VALUES (21, 'X (real) candideaza dupa id la anuntul lui D | D blocheaza X | D accepta apoi candidatura lui M | M blocheaza R real (asteptat OK: permis|OK: permis|OK: permis|OK: permis)',
    v || '|' || v2 || '|' || v3 || '|' || v4);
  SELECT COALESCE(string_agg(a.status, ','), '-') INTO v FROM public.applications a WHERE a.announcement_id = c_ann AND a.mechanic_id = c_x;
  SELECT count(*) INTO n1 FROM public.blocked_users b WHERE (b.blocker_id, b.blocked_id) IN ((c_d, c_x), (c_m, c_r));
  SELECT count(*) - n3 INTO n2 FROM app.push_queue q WHERE q.user_id IN (c_x, c_r);
  INSERT INTO probe_result VALUES (22, 'dupa blocare: candidatura lui X | randuri blocked_users D->X si M->R | push nou spre X si R din pasii 21 (asteptat rejected|2|0)',
    v || '|' || n1 || '|' || n2);
EXCEPTION WHEN OTHERS THEN
  BEGIN EXECUTE 'RESET ROLE'; EXCEPTION WHEN OTHERS THEN NULL; END;
  INSERT INTO probe_result VALUES (99, 'EROARE in proba', SQLSTATE || ' ' || SQLERRM);
END
$probe$;

INSERT INTO probe_result
SELECT 30 + o.ord,
       'EXPLAIN (ANALYZE) ' || o.fn || ' ca mecanic real: mediana a 7 rulari, ms inainte | dupa',
       COALESCE(round(b1.ms, 3)::text, '-') || ' | ' || COALESCE(round(b2.ms, 3)::text, '-')
  FROM (VALUES (1, 'open_announcements_near'), (2, 'search_mechanics'), (3, 'search_market_listings')) o(ord, fn)
  LEFT JOIN review_bench b1 ON b1.phase = 'inainte' AND b1.fn = o.fn
  LEFT JOIN review_bench b2 ON b2.phase = 'dupa' AND b2.fn = o.fn;
INSERT INTO probe_result
SELECT 34, 'bench: randuri sarite sau in eroare (asteptat -)',
       COALESCE(string_agg(phase || ': ' || fn, '; '), '-') FROM review_bench WHERE runs = 0;
INSERT INTO probe_result
SELECT 40, 'conturile review.* reale: numele afisate dupa migrare (sofer | mecanic)',
       COALESCE(string_agg(p.full_name, ' | ' ORDER BY p.role), '-')
  FROM app.profiles p WHERE p.id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2');
SELECT k, v FROM probe_result ORDER BY ord;

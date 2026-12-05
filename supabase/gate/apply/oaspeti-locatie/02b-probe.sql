CREATE TEMP TABLE probe_result (ord int, k text, v text) ON COMMIT DROP;
DO $probe$
DECLARE
  v_open bigint;
  v_rows bigint;
  v_loc bigint;
  v_near bigint;
  v_r1 text;
  v_r2 text;
  v_ann uuid;
  v_driver uuid;
  v_text text;
  v_seen text;
BEGIN
  -- ca postgres: numărul anunțurilor deschise (RLS-ul anon: status = 'open') și un anunț cu locație scrisă
  SELECT count(*) INTO v_open FROM app.announcements WHERE status = 'open';
  SELECT a.id, a.driver_id, a.location INTO v_ann, v_driver, v_text
    FROM app.announcements a JOIN app.profiles p ON p.id = a.driver_id
   WHERE a.location IS NOT NULL AND a.location <> '' AND p.deleted_at IS NULL AND p.banned_at IS NULL
   ORDER BY a.created_at DESC LIMIT 1;

  -- ca anon (oaspetele)
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    EXECUTE 'SELECT location FROM public.announcements LIMIT 1';
    v_r1 := 'GRESIT: permis';
  EXCEPTION WHEN insufficient_privilege THEN
    v_r1 := 'OK: 42501';
  END;
  BEGIN
    EXECUTE 'SELECT id, lat_approx, lng_approx FROM public.announcements LIMIT 1';
    v_r2 := 'OK: permis';
  EXCEPTION WHEN OTHERS THEN
    v_r2 := 'GRESIT: ' || SQLSTATE;
  END;
  SELECT count(*), count(*) FILTER (WHERE location IS NOT NULL) INTO v_rows, v_loc FROM public.guest_announcements;
  SELECT count(*) FILTER (WHERE location IS NOT NULL) INTO v_near FROM public.guest_announcements_near(NULL, NULL, NULL, 100);
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);

  INSERT INTO probe_result VALUES (1, 'anon: select location din public.announcements (asteptat OK: 42501)', v_r1);
  INSERT INTO probe_result VALUES (2, 'anon: select id, lat_approx, lng_approx din public.announcements (asteptat OK: permis)', v_r2);
  INSERT INTO probe_result VALUES (3, 'anon: randuri in guest_announcements = anunturile deschise (asteptat OK: egal; altfel security_invoker lipsa)',
    CASE WHEN v_rows = v_open THEN 'OK: egal' ELSE 'GRESIT: anon ' || v_rows || ' / deschise ' || v_open END);
  INSERT INTO probe_result VALUES (4, 'anon: randuri din guest_announcements cu location (asteptat 0)', v_loc::text);
  INSERT INTO probe_result VALUES (5, 'anon: randuri din guest_announcements_near cu location (asteptat 0)', v_near::text);

  -- ca authenticated: șoferul își vede locația scrisă întreagă prin public.announcements
  IF v_ann IS NULL THEN
    INSERT INTO probe_result VALUES (6, 'authenticated (soferul): location intreaga in public.announcements (asteptat OK: intreaga)', 'SARIT: niciun anunt cu locatie');
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_driver, 'role', 'authenticated')::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT location INTO v_seen FROM public.announcements WHERE id = v_ann;
    EXECUTE 'RESET ROLE';
    PERFORM set_config('request.jwt.claims', '', true);
    INSERT INTO probe_result VALUES (6, 'authenticated (soferul): location intreaga in public.announcements (asteptat OK: intreaga)',
      CASE WHEN v_seen = v_text THEN 'OK: intreaga' ELSE 'GRESIT: ' || coalesce(v_seen, 'NULL') END);
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- orice eroare se raportează ca rezultat; tranzacția se termină oricum cu ROLLBACK
  BEGIN EXECUTE 'RESET ROLE'; EXCEPTION WHEN OTHERS THEN NULL; END;
  INSERT INTO probe_result VALUES (99, 'EROARE in proba', SQLSTATE || ' ' || SQLERRM);
END
$probe$;
SELECT k, v FROM probe_result ORDER BY ord;

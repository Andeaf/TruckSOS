-- Partea dinaintea migrării, în aceeași tranzacție (BEGIN … ROLLBACK) cu proba 02b: timpii „înainte”.
-- pg_temp.review_bench(faza) rulează, ca un mecanic real (rolul `authenticated` cu request.jwt.claims), EXPLAIN (ANALYZE)
-- pe open_announcements_near (pe raza mecanicului), search_mechanics și search_market_listings, de 7 ori fiecare, și
-- păstrează mediana „Execution Time” (ms) în tabelul temporar review_bench. Proba 02b o cheamă din nou DUPĂ migrare.
-- Mecanicul ales: primul mecanic real (nu cont demo, neșters, nebanat, cu coordonate) după created_at, id — același
-- în ambele faze. Fără niciunul, rândul spune SARIT.
CREATE TEMP TABLE review_bench (phase text, fn text, ms numeric, runs int) ON COMMIT DROP;
CREATE FUNCTION pg_temp.review_bench(p_phase text) RETURNS void LANGUAGE plpgsql AS $bench$
DECLARE
  v_uid   uuid;
  v_lat   double precision;
  v_lng   double precision;
  v_plan  json;
  v_times numeric[];
  v_q     record;
  i       int;
BEGIN
  SELECT p.id, p.latitude, p.longitude INTO v_uid, v_lat, v_lng
    FROM app.profiles p
   WHERE p.role = 'mechanic' AND p.deleted_at IS NULL AND p.banned_at IS NULL AND p.latitude IS NOT NULL
     AND p.id NOT IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')
     AND p.full_name NOT LIKE 'Probe %'
   ORDER BY p.created_at, p.id
   LIMIT 1;
  IF v_uid IS NULL THEN
    INSERT INTO review_bench VALUES (p_phase, 'SARIT: niciun mecanic real cu coordonate', NULL, 0);
    RETURN;
  END IF;
  FOR v_q IN
    SELECT * FROM (VALUES
      (1, 'open_announcements_near', format('SELECT * FROM public.open_announcements_near(%s, %s, 200, 50)', v_lat, v_lng)),
      (2, 'search_mechanics', 'SELECT * FROM public.search_mechanics(''an'')'),
      (3, 'search_market_listings', 'SELECT * FROM public.search_market_listings(''a'')')
    ) q(ord, fn, sql) ORDER BY ord
  LOOP
    v_times := '{}';
    FOR i IN 1..7 LOOP
      PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
      EXECUTE 'SET LOCAL ROLE authenticated';
      EXECUTE 'EXPLAIN (ANALYZE, FORMAT JSON) ' || v_q.sql INTO v_plan;
      EXECUTE 'RESET ROLE';
      PERFORM set_config('request.jwt.claims', '', true);
      v_times := v_times || ((v_plan -> 0 ->> 'Execution Time')::numeric);
    END LOOP;
    INSERT INTO review_bench
      SELECT p_phase, v_q.fn, (SELECT t FROM unnest(v_times) t ORDER BY t OFFSET 3 LIMIT 1), 7;
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  BEGIN EXECUTE 'RESET ROLE'; EXCEPTION WHEN OTHERS THEN NULL; END;
  INSERT INTO review_bench VALUES (p_phase, 'EROARE: ' || SQLSTATE || ' ' || SQLERRM, NULL, 0);
END
$bench$;
SELECT pg_temp.review_bench('inainte');

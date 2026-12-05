-- Locația scrisă de șofer (câmpul text liber `location` al anunțurilor de depanare) nu mai ajunge la oaspeți (rolul
-- anon). Decizia din 5 dec 2026: vizitatorii fără cont văd doar zona aproximativă (lat_approx / lng_approx, ~1 km);
-- utilizatorii autentificați (șoferi, mecanici, admini) văd tot, ca până acum. Textul legal 1.1 (politica de
-- confidențialitate, §3) descrie exact asta, deci migrarea se aplică pe producție ÎNAINTE de publicarea lui.
-- Plan: .claude/wip/faza8/PLAN-locatie-oaspeti.md, varianta (a).
--
-- Căile pe care `location` ajungea la anon și ce se întâmplă cu fiecare:
--   1. public.announcements (view security_invoker, grant pe coloane pentru anon, 20261101000100): REVOKE pe coloana
--      `location`. O cerere anon care o cere primește 42501 (PostgREST: 401); restul coloanelor publice rămân.
--   2. public.guest_announcements (view security_invoker, toate cele 11 coloane, citit de clientul 1.1 în modul
--      oaspete): recreat cu `NULL::text AS location` — același nume, tip și loc al coloanei, deci clientul 1.1 nu se
--      rupe; grant-urile rămân (CREATE OR REPLACE le păstrează; GRANT-ul de mai jos e doar explicit).
--      ATENȚIE: și utilizatorii autentificați primesc NULL din acest view. Azi nu-l folosesc (1.1 îl citește doar
--      în modul oaspete); un cod viitor pentru utilizatori cu cont citește public.announcements.
--   3. public.guest_announcements_near(...) (RPC pentru anon, 20261101000300): citește guest_announcements, deci
--      întoarce `location` NULL fără nicio schimbare.
-- Neatinse: tabelul app.announcements, view-ul public.announcements (definiția, triggerele INSTEAD OF), RLS-ul.
--
-- Clienții publicați 1.0.6–1.0.8: nu au mod oaspete (a apărut în 1.1). În jurnalul lor real (supabase/gate/
-- shapes-1.0.x.csv) nicio cerere anon nu cere `location`; cererile autentificate care o cer rămân neschimbate.
-- Poarta 4.1: pasul sintetic „GET announcements N1 full as anon” trece de la 200 la 401 (declarat în
-- supabase/gate/expected-diffs.json).
-- `security_invoker = true` e OBLIGATORIU la CREATE OR REPLACE VIEW: fără el opțiunile view-ului se resetează, view-ul
-- ar rula ca proprietarul lui, ar ocoli RLS-ul, iar anon ar vedea și anunțurile închise (verificat mai jos).
-- Ordinea pe producție: pachetul `oaspeti-locatie`, la capătul lui [pending] (după faza 5); nu depinde de nimic din
-- [pending]. Rollback: supabase/rollback/20261205000100_anon_hide_announcement_location.sql.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Precondiții: starea de azi, exact cea pe care o schimbăm.
DO $$
DECLARE
  v_cols text;
BEGIN
  IF to_regclass('public.guest_announcements') IS NULL OR to_regclass('app.announcements') IS NULL
     OR (SELECT relkind FROM pg_class WHERE oid = 'public.announcements'::regclass) <> 'v' THEN
    RAISE EXCEPTION 'anon_hide_location: cere faza 4 (app.announcements, view-urile public.announcements / guest_announcements)';
  END IF;
  SELECT string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' ORDER BY a.attnum) INTO v_cols
    FROM pg_attribute a WHERE a.attrelid = 'public.guest_announcements'::regclass AND a.attnum > 0 AND NOT a.attisdropped;
  IF v_cols IS DISTINCT FROM 'id:uuid,driver_id:uuid,description:text,location:text,status:text,created_at:timestamp with time zone,'
       'truck_make:text,truck_model:text,truck_year:smallint,lat_approx:numeric,lng_approx:numeric' THEN
    RAISE EXCEPTION 'anon_hide_location: coloanele lui guest_announcements nu sunt cele așteptate: %', v_cols;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_rewrite r JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = r.oid
                  WHERE r.ev_class = 'public.guest_announcements'::regclass AND d.refobjid = 'app.announcements'::regclass) THEN
    RAISE EXCEPTION 'anon_hide_location: guest_announcements nu citește app.announcements';
  END IF;
  IF NOT coalesce((SELECT reloptions FROM pg_class WHERE oid = 'public.guest_announcements'::regclass) @> ARRAY['security_invoker=true'], false) THEN
    RAISE EXCEPTION 'anon_hide_location: guest_announcements nu e security_invoker (stare neașteptată)';
  END IF;
  IF NOT has_column_privilege('anon', 'public.announcements', 'location', 'SELECT') THEN
    RAISE EXCEPTION 'anon_hide_location: anon nu are SELECT (location) pe public.announcements (migrarea e deja aplicată?)';
  END IF;
  -- Un SELECT la nivel de view (pentru anon sau PUBLIC) ar face REVOKE-ul pe coloană fără efect.
  IF EXISTS (SELECT 1 FROM aclexplode((SELECT relacl FROM pg_class WHERE oid = 'public.announcements'::regclass)) x
              WHERE x.privilege_type = 'SELECT' AND x.grantee IN (0::oid, 'anon'::regrole::oid)) THEN
    RAISE EXCEPTION 'anon_hide_location: anon / PUBLIC are SELECT pe tot view-ul public.announcements';
  END IF;
END $$;

-- 1. public.announcements: anon pierde doar coloana `location`.
REVOKE SELECT (location) ON TABLE public.announcements FROM anon;

-- 2. public.guest_announcements: `location` devine NULL (aceeași formă a view-ului).
CREATE OR REPLACE VIEW public.guest_announcements WITH (security_invoker = true) AS
 SELECT id,
    driver_id,
    description,
    NULL::text AS location,
    status,
    created_at,
    truck_make,
    truck_model,
    truck_year,
    lat_approx,
    lng_approx
   FROM app.announcements;
GRANT SELECT ON TABLE public.guest_announcements TO anon;
GRANT SELECT ON TABLE public.guest_announcements TO authenticated;
COMMENT ON VIEW public.guest_announcements IS 'Anunțurile de depanare pentru oaspeți (anon; RLS: doar deschise). location e NULL din 20261205000100: vizitatorii fără cont văd doar zona aproximativă (lat_approx / lng_approx, ~1 km). NULL și pentru utilizatorii autentificați: ei citesc public.announcements.';

-- Verificări (pică migrarea, deci nimic nu rămâne aplicat pe jumătate).
DO $$
BEGIN
  IF has_column_privilege('anon', 'public.announcements', 'location', 'SELECT') THEN
    RAISE EXCEPTION 'anon_hide_location: anon are încă SELECT (location) pe public.announcements';
  END IF;
  IF NOT (has_column_privilege('anon', 'public.announcements', 'id', 'SELECT')
          AND has_column_privilege('anon', 'public.announcements', 'description', 'SELECT')
          AND has_column_privilege('anon', 'public.announcements', 'lat_approx', 'SELECT')
          AND has_column_privilege('anon', 'public.announcements', 'lng_approx', 'SELECT')) THEN
    RAISE EXCEPTION 'anon_hide_location: anon a pierdut și alte coloane publice din public.announcements';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.announcements', 'location', 'SELECT') THEN
    RAISE EXCEPTION 'anon_hide_location: authenticated nu mai vede location';
  END IF;
  IF NOT coalesce((SELECT reloptions FROM pg_class WHERE oid = 'public.guest_announcements'::regclass) @> ARRAY['security_invoker=true'], false) THEN
    RAISE EXCEPTION 'anon_hide_location: guest_announcements a pierdut security_invoker (ar ocoli RLS-ul)';
  END IF;
  IF pg_get_viewdef('public.guest_announcements'::regclass, true) NOT LIKE '%NULL::text AS location%' THEN
    RAISE EXCEPTION 'anon_hide_location: guest_announcements nu are location NULL';
  END IF;
  IF NOT (has_table_privilege('anon', 'public.guest_announcements', 'SELECT')
          AND has_table_privilege('authenticated', 'public.guest_announcements', 'SELECT')) THEN
    RAISE EXCEPTION 'anon_hide_location: grant-urile pe guest_announcements s-au pierdut';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

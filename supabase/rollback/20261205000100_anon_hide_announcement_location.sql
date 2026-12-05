-- Rollback pentru 20261205000100_anon_hide_announcement_location: anon primește înapoi SELECT (location) pe
-- public.announcements, iar guest_announcements revine la textul de dinainte (location reală), fără comentariu.
-- View-ul se scrie exact ca în baseline (fără alias, coloane necalificate, acum peste app.announcements), ca
-- pg_get_viewdef să dea același text: amprenta (supabase/gate/fingerprint.sql) după rollback = cea de dinainte.
-- `security_invoker = true` e obligatoriu și aici (fără el anon ar vedea și anunțurile închise).
-- RULARE: într-o singură tranzacție (BEGIN; + fișier + COMMIT;). Nimic de date.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF has_column_privilege('anon', 'public.announcements', 'location', 'SELECT') THEN
    RAISE EXCEPTION 'rollback anon_hide_location: anon are deja SELECT (location) (migrarea nu e aplicată?)';
  END IF;
END $$;

GRANT SELECT (location) ON TABLE public.announcements TO anon;

CREATE OR REPLACE VIEW public.guest_announcements WITH (security_invoker = true) AS
 SELECT id,
    driver_id,
    description,
    location,
    status,
    created_at,
    truck_make,
    truck_model,
    truck_year,
    lat_approx,
    lng_approx
   FROM app.announcements;
COMMENT ON VIEW public.guest_announcements IS NULL;

DO $$
BEGIN
  IF NOT has_column_privilege('anon', 'public.announcements', 'location', 'SELECT') THEN
    RAISE EXCEPTION 'rollback anon_hide_location: anon nu are SELECT (location)';
  END IF;
  IF NOT coalesce((SELECT reloptions FROM pg_class WHERE oid = 'public.guest_announcements'::regclass) @> ARRAY['security_invoker=true'], false) THEN
    RAISE EXCEPTION 'rollback anon_hide_location: guest_announcements a pierdut security_invoker (ar ocoli RLS-ul)';
  END IF;
  IF pg_get_viewdef('public.guest_announcements'::regclass, true) LIKE '%NULL::text%' THEN
    RAISE EXCEPTION 'rollback anon_hide_location: guest_announcements are încă location NULL';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

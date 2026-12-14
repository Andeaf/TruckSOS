-- Rollback pentru 20261214000100_review_accounts_isolation: scoate izolarea conturilor demo.
-- Pune la loc numele afișate de dinainte ale celor două profiluri demo (doar dacă au încă numele dat de migrare), apoi
-- scoate triggerele, politicile, funcțiile noi și tabelul app.review_accounts, și rescrie cele trei funcții de căutare
-- exact ca înainte (același text ca în 20261101000100 / baseline, aceleași grant-uri în aceeași ordine), ca amprenta
-- (supabase/gate/fingerprint.sql) după rollback să fie cea de dinainte.
-- ATENȚIE: după rollback conturile demo pot din nou ajunge la utilizatori reali (canal, push, Market). Pe producție,
-- rollback-ul se dă doar cu conturile review.* banate.
-- RULARE: într-o singură tranzacție (BEGIN; + fișier + COMMIT;).
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('app.review_accounts') IS NULL THEN
    RAISE EXCEPTION 'rollback review_isolation: app.review_accounts nu există (migrarea nu e aplicată?)';
  END IF;
END $$;

-- Numele de dinainte (SEED_review_accounts.sql, 30 iul 2026), doar pe profilurile încă redenumite de migrare.
UPDATE app.profiles p
   SET full_name = CASE p.role WHEN 'mechanic' THEN 'Demo Mechanic (Play Review)' ELSE 'Demo Driver (Play Review)' END
 WHERE p.id IN (SELECT r.user_id FROM app.review_accounts r)
   AND p.full_name = 'Cont demo pentru recenzori (nu răspunde)';
UPDATE app.profiles p
   SET specialization = 'Service mobil: anvelope, frâne, sistem de răcire, electrică',
       activity_zone  = 'Suceava, Botoșani, Neamț'
 WHERE p.id IN (SELECT r.user_id FROM app.review_accounts r)
   AND p.role = 'mechanic' AND p.specialization IS NULL AND p.activity_zone IS NULL;

DROP TRIGGER zz_review_isolation ON public.conversations;
DROP TRIGGER zz_review_isolation ON public.messages;
DROP TRIGGER zz_review_isolation ON public.applications;
DROP TRIGGER zz_review_isolation ON app.announcements;
DROP TRIGGER zz_review_isolation ON public.ratings;
DROP TRIGGER zz_review_isolation ON public.favorite_mechanics;
DROP TRIGGER zz_review_isolation ON public.reports;
DROP TRIGGER zz_review_isolation ON public.channel_messages;
DROP TRIGGER zz_review_isolation ON app.push_queue;
DROP TRIGGER zz_review_isolation ON public.announcement_views;

DROP POLICY announcements_select_review_isolation ON app.announcements;
DROP POLICY announcements_select_review_isolation_anon ON app.announcements;
DROP POLICY market_select_review_isolation ON public.market_listings;
DROP POLICY market_select_review_isolation_anon ON public.market_listings;
DROP POLICY channel_messages_insert_review_isolation ON public.channel_messages;

-- Funcțiile de căutare, exact ca înainte.
CREATE OR REPLACE FUNCTION public.search_mechanics(p_query text)
 RETURNS TABLE(id uuid, full_name text, specialization text, activity_zone text, rating_avg numeric, rating_count integer, avatar_path text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT p.id, p.full_name, p.specialization, p.activity_zone,
         p.rating_avg, p.rating_count, p.avatar_path
  FROM app.profiles p
  WHERE p.role = 'mechanic'
    AND p.deleted_at IS NULL
    AND NOT is_block_between(p.id, auth.uid())
    AND app.search_norm(p.full_name) LIKE '%' || app.like_escape(app.search_norm(p_query)) || '%' ESCAPE '\'
  ORDER BY p.full_name
  LIMIT 30;
$function$
;
REVOKE EXECUTE ON FUNCTION public.search_mechanics(p_query text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_mechanics(p_query text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_mechanics(p_query text) TO service_role;

CREATE OR REPLACE FUNCTION public.search_users(p_query text)
 RETURNS TABLE(id uuid, full_name text, role text, specialization text, activity_zone text, rating_avg numeric, rating_count integer, avatar_path text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT p.id, p.full_name, p.role::text, p.specialization, p.activity_zone,
         p.rating_avg, p.rating_count, p.avatar_path
  FROM app.profiles p
  WHERE p.role IN ('driver', 'mechanic')
    AND p.deleted_at IS NULL
    AND p.id <> auth.uid()
    AND NOT is_block_between(p.id, auth.uid())
    AND app.search_norm(p.full_name) LIKE '%' || app.like_escape(app.search_norm(p_query)) || '%' ESCAPE '\'
  ORDER BY p.full_name
  LIMIT 30;
$function$
;
REVOKE EXECUTE ON FUNCTION public.search_users(p_query text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_users(p_query text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_users(p_query text) TO service_role;

CREATE OR REPLACE FUNCTION public.guest_search_mechanics(p_query text)
 RETURNS SETOF public.guest_profiles
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT g.*
    FROM guest_profiles g
   WHERE g.role = 'mechanic'
     AND app.search_norm(g.full_name) LIKE '%' || app.like_escape(app.search_norm(p_query)) || '%' ESCAPE '\'
   ORDER BY g.full_name
   LIMIT 30;
$function$;
REVOKE ALL ON FUNCTION public.guest_search_mechanics(p_query text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_search_mechanics(p_query text) TO service_role;
GRANT EXECUTE ON FUNCTION public.guest_search_mechanics(p_query text) TO anon;

DROP FUNCTION app.review_isolation_view_guard();
DROP FUNCTION app.review_isolation_push_guard();
DROP FUNCTION app.review_isolation_guard();
DROP FUNCTION app.viewer_sees_review_content();
DROP FUNCTION app.review_account_ids();
DROP FUNCTION app.is_review_account(uuid);
DROP TABLE app.review_accounts;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'zz_review_isolation')
     OR EXISTS (SELECT 1 FROM pg_policies WHERE policyname LIKE '%review_isolation%')
     OR (SELECT prosrc FROM pg_proc WHERE oid = 'public.search_mechanics(text)'::regprocedure) LIKE '%review_account%'
     OR (SELECT prosrc FROM pg_proc WHERE oid = 'public.guest_search_mechanics(text)'::regprocedure) LIKE '%review_account%' THEN
    RAISE EXCEPTION 'rollback review_isolation: au rămas obiecte ale migrării';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

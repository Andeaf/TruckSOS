-- Izolarea conturilor demo pentru recenzorii magazinelor (varianta A, aprobată de David pe 14 dec 2026).
-- Motivul: pe 14 dec 2026 robotul de pre-lansare Google Play a folosit contul review.driver pe producție: un mesaj în
-- canalul global (digest la 487 de oameni), un anunț pe Market (push la 628), o conversație cu un șofer real.
-- Scopul: recenzorii Google / Apple și robotul pot folosi TOATĂ aplicația cu conturile demo, dar nimic din ce fac nu
-- ajunge la utilizatori reali. Doar server: niciun client nu se schimbă; un refuz e eroarea obișnuită „nu ai voie”
-- (42501, mesajul `not_allowed`, tradus de clienți ca dbErrors.not_allowed / mesajul generic).
-- Plan: .claude/wip/review-isolation/PLAN.md.
--
-- Ce face:
--   1. app.review_accounts: lista conturilor demo, după id (nu după e-mail); app.is_review_account(uid),
--      app.review_account_ids(), app.viewer_sees_review_content() (cont demo sau admin).
--   2. Vizibilitate: politici RESTRICTIVE pe SELECT în app.announcements și public.market_listings: conținutul unui
--      cont demo e vizibil doar conturilor demo și adminilor. View-urile publice (announcements, guest_*) și funcțiile
--      de feed / Market / oaspeți sunt security_invoker, deci îl moștenesc; la fel pozele și Realtime.
--   3. Canalul comunității: politică RESTRICTIVE pe INSERT în channel_messages: un cont demo nu poate scrie; garda de
--      la punctul 4 îl oprește și să-și editeze mesajele vechi din canal (ștergerea rămâne permisă).
--   4. Gărzi la scriere (trigger `zz_review_isolation`, doar când APELANTUL e cont demo): conversații și mesaje doar
--      cu alt cont demo sau cu un admin; candidaturi, acceptări, evaluări, favorite doar pe conținutul / contul
--      altui cont demo. Prind și RPC-urile SECURITY DEFINER (start_*_conversation, accept_*, apply_to_*).
--      Sesizările (reports) și blocarea (blocked_users) NU au gardă: un cont demo raportează și blochează orice
--      conținut sau utilizator, real sau demo (testul de raportare și blocare cerut de Apple). Sesizarea ajunge doar
--      în panoul adminilor (push-ul către admini e oprit de punctul 5); respingerea unei candidaturi trece mereu
--      (block_user, accept_application, reject_application și resolve_open_announcement resping candidaturile
--      celorlalți, inclusiv ale unui mecanic real care a candidat după id la un anunț demo).
--   5. Push: trigger pe app.push_queue: dacă apelantul e cont demo, rândul pentru un destinatar care nu e cont demo
--      nu intră în coadă (fără eroare). Excepție: push de mesaj către un admin (suport). Cron-urile (digest, expirare)
--      rulează fără auth.uid() și nu sunt atinse.
--   6. announcement_views: vizualizarea unui cont demo pe un anunț real nu se înregistrează.
--   7. Descoperire: search_mechanics, search_users, guest_search_mechanics nu mai întorc conturile demo pentru
--      utilizatorii reali și oaspeți (demo și admini le văd). Profilul citit după id rămâne accesibil (decizia din
--      14 dec, varianta 2: fără filtru în view-uri, ca ecranele care citesc profilul celuilalt să nu primească NULL).
--   8. Numele afișate ale celor două profiluri demo devin „Cont demo pentru recenzori (nu răspunde)”; la mecanicul
--      demo specializarea și zona se golesc. E-mailul, parola, rolul și id-urile nu se ating.
-- Funcții existente modificate: DOAR public.search_mechanics, public.search_users, public.guest_search_mechanics
-- (corpul de azi + un singur predicat). Politicile, view-urile și celelalte funcții existente nu se ating.
-- Compatibilitate: pentru un utilizator real nu se schimbă nimic (nicio coloană, nicio semnătură, nicio politică
-- existentă). Clienții 1.0.x și 1.1.0 nu văd diferența; doar sesiunile conturilor demo primesc refuzuri.
-- Lock-uri: CREATE POLICY / CREATE TRIGGER iau lock-uri pe app.announcements, market_listings, channel_messages,
-- messages, conversations, push_queue: lock_timeout 3 s (tranzacția pică în loc să aștepte), aplicare la o oră liniștită.
-- Rollback: supabase/rollback/20261214000100_review_accounts_isolation.sql.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Precondiții: starea de azi, exact cea pe care o schimbăm.
DO $$
BEGIN
  IF to_regclass('app.review_accounts') IS NOT NULL THEN
    RAISE EXCEPTION 'review_isolation: app.review_accounts există deja (migrarea e aplicată?)';
  END IF;
  IF to_regclass('app.announcements') IS NULL OR to_regclass('app.push_queue') IS NULL OR to_regclass('public.announcement_views') IS NULL
     OR to_regprocedure('public.is_admin(uuid)') IS NULL OR to_regprocedure('public.notify_push(uuid,text,text,jsonb,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'review_isolation: lipsesc obiecte cerute (faza 3 / faza 4)';
  END IF;
  IF (SELECT prosrc FROM pg_proc WHERE oid = 'public.search_mechanics(text)'::regprocedure) NOT LIKE '%NOT is_block_between(p.id, auth.uid())%'
     OR (SELECT prosrc FROM pg_proc WHERE oid = 'public.search_users(text)'::regprocedure) NOT LIKE '%AND p.id <> auth.uid()%'
     OR (SELECT prosrc FROM pg_proc WHERE oid = 'public.guest_search_mechanics(text)'::regprocedure) NOT LIKE '%FROM guest_profiles g%' THEN
    RAISE EXCEPTION 'review_isolation: corpul funcțiilor de căutare nu e cel așteptat';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'zz_review_isolation')
     OR EXISTS (SELECT 1 FROM pg_policies WHERE policyname LIKE '%review_isolation%') THEN
    RAISE EXCEPTION 'review_isolation: triggere / politici cu numele migrării există deja';
  END IF;
END $$;

-- ── 1. Lista conturilor demo ─────────────────────────────────────────────────────────────────────────
CREATE TABLE app.review_accounts (
  user_id  uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  note     text
);
ALTER TABLE app.review_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app.review_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE app.review_accounts TO service_role;
COMMENT ON TABLE app.review_accounts IS 'Conturile demo pentru recenzorii magazinelor (și robotul de pre-lansare Google Play). Izolate prin 20261214000100: ce fac nu ajunge la utilizatori reali. Fără acces din client (RLS fără politici); citit doar de funcțiile app.is_review_account / review_account_ids / viewer_sees_review_content.';

-- Populare după id (conturile review.driver și review.mechanic de pe producție, create pe 30 iul 2026). În CI și
-- local conturile nu există, deci tabelul rămâne gol: testele își fac propriile conturi.
INSERT INTO app.review_accounts (user_id, note)
SELECT u.id, v.note
  FROM (VALUES ('9406f673-d96d-41cc-b398-a0d051f26d8b'::uuid, 'cont demo șofer (Play / App Review)'),
               ('36ce6369-0d85-45de-9dff-59951e3787e2'::uuid, 'cont demo mecanic (Play / App Review)')) v(id, note)
  JOIN auth.users u ON u.id = v.id
ON CONFLICT (user_id) DO NOTHING;

CREATE FUNCTION app.is_review_account(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT p_uid IS NOT NULL AND EXISTS (SELECT 1 FROM app.review_accounts r WHERE r.user_id = p_uid);
$function$;
REVOKE ALL ON FUNCTION app.is_review_account(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.is_review_account(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION app.is_review_account(uuid) TO service_role;

-- Pentru politici și funcțiile de căutare: chemată ca `x <> ALL ((SELECT app.review_account_ids())::uuid[])`,
-- Postgres o evaluează o singură dată pe interogare (InitPlan), nu pe fiecare rând. Cast-ul e obligatoriu: fără el
-- `ALL ((SELECT …))` e citit ca subinterogare și compară uuid cu uuid[] (CI 49292362282).
CREATE FUNCTION app.review_account_ids()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT COALESCE(array_agg(r.user_id ORDER BY r.user_id), '{}'::uuid[]) FROM app.review_accounts r;
$function$;
REVOKE ALL ON FUNCTION app.review_account_ids() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.review_account_ids() TO anon;
GRANT EXECUTE ON FUNCTION app.review_account_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION app.review_account_ids() TO service_role;

-- true pentru apelantul care are voie să vadă conținutul demo: un cont demo sau un admin.
CREATE FUNCTION app.viewer_sees_review_content()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL AND (app.is_review_account(auth.uid()) OR public.is_admin(auth.uid()));
$function$;
REVOKE ALL ON FUNCTION app.viewer_sees_review_content() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.viewer_sees_review_content() TO authenticated;
GRANT EXECUTE ON FUNCTION app.viewer_sees_review_content() TO service_role;

-- ── 2. Vizibilitate: anunțurile de depanare și cele din Market ale conturilor demo ──────────────────
CREATE POLICY announcements_select_review_isolation ON app.announcements
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT app.viewer_sees_review_content()) OR driver_id <> ALL ((SELECT app.review_account_ids())::uuid[]));
CREATE POLICY announcements_select_review_isolation_anon ON app.announcements
  AS RESTRICTIVE FOR SELECT TO anon
  USING (driver_id <> ALL ((SELECT app.review_account_ids())::uuid[]));
CREATE POLICY market_select_review_isolation ON public.market_listings
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT app.viewer_sees_review_content()) OR seller_id <> ALL ((SELECT app.review_account_ids())::uuid[]));
CREATE POLICY market_select_review_isolation_anon ON public.market_listings
  AS RESTRICTIVE FOR SELECT TO anon
  USING (seller_id <> ALL ((SELECT app.review_account_ids())::uuid[]));

-- ── 3. Canalul comunității: un cont demo nu scrie ───────────────────────────────────────────────────
CREATE POLICY channel_messages_insert_review_isolation ON public.channel_messages
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (SELECT app.is_review_account(auth.uid())));

-- ── 4. Gărzi la scriere (doar când apelantul e cont demo) ───────────────────────────────────────────
-- Numele `zz_…`: triggerele BEFORE rulează în ordinea alfabetică, deci garda vine după ban_guard_ins și aaa_rate_limit.
CREATE FUNCTION app.review_isolation_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor       uuid := auth.uid();
  v_parties     uuid[];
  v_allow_admin boolean := false;
  v_other       uuid;
BEGIN
  IF v_actor IS NULL OR NOT app.is_review_account(v_actor) THEN
    RETURN NEW;
  END IF;
  CASE TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME
    WHEN 'public.conversations' THEN
      v_parties := ARRAY[NEW.driver_id, NEW.mechanic_id];
      v_allow_admin := true;                                   -- suportul
    WHEN 'public.messages' THEN
      -- La UPDATE se refuză DOAR editarea conținutului unui mesaj propriu (edit_message). Trec: ștergerea (delete_message,
      -- tombstone-urile, _purge_user_data la ștergerea contului), SET NULL pe announcement_id / listing_id când contul
      -- demo își șterge un anunț, și orice UPDATE pe mesajele altora.
      IF TG_OP = 'UPDATE' AND (OLD.sender_id IS DISTINCT FROM v_actor OR NEW.deleted_at IS NOT NULL
                               OR NEW.content IS NOT DISTINCT FROM OLD.content) THEN
        RETURN NEW;
      END IF;
      SELECT ARRAY[c.driver_id, c.mechanic_id] INTO v_parties FROM public.conversations c WHERE c.id = NEW.conversation_id;
      v_allow_admin := true;
    WHEN 'public.applications' THEN
      -- Respingerea trece mereu (blocare, acceptarea altei candidaturi, respingere, rezolvarea anunțului).
      IF TG_OP = 'UPDATE' AND NEW.status = 'rejected' THEN
        RETURN NEW;
      END IF;
      SELECT ARRAY[a.driver_id, NEW.mechanic_id] INTO v_parties FROM app.announcements a WHERE a.id = NEW.announcement_id;
    WHEN 'app.announcements' THEN
      v_parties := ARRAY[NEW.driver_id, NEW.mechanic_id];
    WHEN 'public.ratings' THEN
      v_parties := ARRAY[NEW.driver_id, NEW.mechanic_id];
    WHEN 'public.favorite_mechanics' THEN
      v_parties := ARRAY[NEW.driver_id, NEW.mechanic_id];
    WHEN 'public.channel_messages' THEN
      -- Doar UPDATE (INSERT-ul e oprit de politica RESTRICTIVE): contul demo nu-și mai poate edita mesajele vechi din
      -- canal (edit_message e SECURITY DEFINER); ștergerea și tombstone-urile trec.
      IF OLD.sender_id IS DISTINCT FROM v_actor OR NEW.deleted_at IS NOT NULL OR NEW.content IS NOT DISTINCT FROM OLD.content THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501', DETAIL = 'review_account_isolated';
    ELSE
      RAISE EXCEPTION 'review_isolation_guard: tabel neașteptat %.%', TG_TABLE_SCHEMA, TG_TABLE_NAME;
  END CASE;
  FOREACH v_other IN ARRAY COALESCE(v_parties, '{}'::uuid[]) LOOP
    CONTINUE WHEN v_other IS NULL OR v_other = v_actor;
    CONTINUE WHEN app.is_review_account(v_other);
    CONTINUE WHEN v_allow_admin AND public.is_admin(v_other);
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501', DETAIL = 'review_account_isolated';
  END LOOP;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION app.review_isolation_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER zz_review_isolation BEFORE INSERT ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_guard();
CREATE TRIGGER zz_review_isolation BEFORE INSERT OR UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_guard();
CREATE TRIGGER zz_review_isolation BEFORE INSERT OR UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_guard();
CREATE TRIGGER zz_review_isolation BEFORE INSERT OR UPDATE ON app.announcements
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_guard();
CREATE TRIGGER zz_review_isolation BEFORE INSERT OR UPDATE ON public.ratings
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_guard();
CREATE TRIGGER zz_review_isolation BEFORE INSERT ON public.favorite_mechanics
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_guard();
CREATE TRIGGER zz_review_isolation BEFORE UPDATE ON public.channel_messages
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_guard();

-- ── 5. Push: un singur punct de control ─────────────────────────────────────────────────────────────
-- Toate push-urile intră prin app.push_queue (notify_push sau INSERT direct), în tranzacția cererii care le-a
-- declanșat, deci auth.uid() e cel care acționează: expeditorul mesajului, șoferul care publică anunțul, vânzătorul
-- din Market, mecanicul care candidează, șoferul care acceptă, reclamantul. Digest-ul de canal și expirările vin din
-- cron (auth.uid() NULL) și trec neatinse.
CREATE FUNCTION app.review_isolation_push_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NEW.user_id IS NULL OR NOT app.is_review_account(v_actor) THEN
    RETURN NEW;
  END IF;
  IF app.is_review_account(NEW.user_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.data ->> 'type' = 'conversation' AND public.is_admin(NEW.user_id) THEN
    RETURN NEW;                                                -- mesaj către un admin (suport)
  END IF;
  RETURN NULL;                                                 -- rândul nu intră în coadă
END;
$function$;
REVOKE ALL ON FUNCTION app.review_isolation_push_guard() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zz_review_isolation BEFORE INSERT ON app.push_queue
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_push_guard();

-- ── 6. Vizualizările conturilor demo pe anunțuri reale nu se înregistrează ──────────────────────────
CREATE FUNCTION app.review_isolation_view_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT app.is_review_account(v_actor) THEN
    RETURN NEW;
  END IF;
  IF app.is_review_account((SELECT a.driver_id FROM app.announcements a WHERE a.id = NEW.announcement_id)) THEN
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION app.review_isolation_view_guard() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zz_review_isolation BEFORE INSERT ON public.announcement_views
  FOR EACH ROW EXECUTE FUNCTION app.review_isolation_view_guard();

-- ── 7. Descoperire: conturile demo lipsesc din căutările utilizatorilor reali și ale oaspeților ──────
-- Corpul de azi (20261101000100 / baseline) + un singur predicat. Grant-urile se pun la loc în aceeași ordine.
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
    AND ((SELECT app.viewer_sees_review_content()) OR p.id <> ALL ((SELECT app.review_account_ids())::uuid[]))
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
    AND ((SELECT app.viewer_sees_review_content()) OR p.id <> ALL ((SELECT app.review_account_ids())::uuid[]))
    AND app.search_norm(p.full_name) LIKE '%' || app.like_escape(app.search_norm(p_query)) || '%' ESCAPE '\'
  ORDER BY p.full_name
  LIMIT 30;
$function$
;
REVOKE EXECUTE ON FUNCTION public.search_users(p_query text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_users(p_query text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_users(p_query text) TO service_role;

-- Oaspeții (anon) n-au niciodată voie să vadă conturile demo; doar review_account_ids() le e dată.
CREATE OR REPLACE FUNCTION public.guest_search_mechanics(p_query text)
 RETURNS SETOF public.guest_profiles
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT g.*
    FROM guest_profiles g
   WHERE g.role = 'mechanic'
     AND g.id <> ALL ((SELECT app.review_account_ids())::uuid[])
     AND app.search_norm(g.full_name) LIKE '%' || app.like_escape(app.search_norm(p_query)) || '%' ESCAPE '\'
   ORDER BY g.full_name
   LIMIT 30;
$function$;
REVOKE ALL ON FUNCTION public.guest_search_mechanics(p_query text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.guest_search_mechanics(p_query text) TO service_role;
GRANT EXECUTE ON FUNCTION public.guest_search_mechanics(p_query text) TO anon;

-- ── 8. Numele afișate ale profilurilor demo (decizia din 14 dec 2026) ──────────────────────────────
-- Ca un om real să nu le confunde cu un cont adevărat. Doar câmpurile afișate; e-mailul, parola, rolul, id-urile
-- rămân. Valorile de dinainte sunt în rollback și în SEED_review_accounts.sql (actualizat la fel).
UPDATE app.profiles p
   SET full_name = 'Cont demo pentru recenzori (nu răspunde)'
 WHERE p.id IN (SELECT r.user_id FROM app.review_accounts r);
UPDATE app.profiles p
   SET specialization = NULL, activity_zone = NULL
 WHERE p.id IN (SELECT r.user_id FROM app.review_accounts r) AND p.role = 'mechanic';

-- Verificări (pică migrarea, deci nimic nu rămâne aplicat pe jumătate).
DO $$
DECLARE
  v_n integer;
BEGIN
  IF (SELECT count(*) FROM app.review_accounts) > 2 THEN
    RAISE EXCEPTION 'review_isolation: mai mult de 2 conturi demo';
  END IF;
  SELECT count(*) INTO v_n FROM pg_policies
   WHERE policyname IN ('announcements_select_review_isolation', 'announcements_select_review_isolation_anon',
                        'market_select_review_isolation', 'market_select_review_isolation_anon',
                        'channel_messages_insert_review_isolation')
     AND permissive = 'RESTRICTIVE';
  IF v_n <> 5 THEN
    RAISE EXCEPTION 'review_isolation: aștept 5 politici RESTRICTIVE, am %', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM pg_trigger WHERE tgname = 'zz_review_isolation' AND NOT tgisinternal;
  IF v_n <> 9 THEN
    RAISE EXCEPTION 'review_isolation: aștept 9 triggere zz_review_isolation, am %', v_n;
  END IF;
  IF has_table_privilege('anon', 'app.review_accounts', 'SELECT') OR has_table_privilege('authenticated', 'app.review_accounts', 'SELECT') THEN
    RAISE EXCEPTION 'review_isolation: clientul nu trebuie să citească app.review_accounts';
  END IF;
  IF NOT (has_function_privilege('anon', 'app.review_account_ids()', 'EXECUTE')
          AND has_function_privilege('authenticated', 'app.viewer_sees_review_content()', 'EXECUTE')
          AND has_function_privilege('authenticated', 'app.is_review_account(uuid)', 'EXECUTE')
          AND has_function_privilege('authenticated', 'public.search_mechanics(text)', 'EXECUTE')
          AND has_function_privilege('authenticated', 'public.search_users(text)', 'EXECUTE')
          AND has_function_privilege('anon', 'public.guest_search_mechanics(text)', 'EXECUTE')) THEN
    RAISE EXCEPTION 'review_isolation: grant-urile funcțiilor lipsesc';
  END IF;
  IF has_function_privilege('anon', 'app.viewer_sees_review_content()', 'EXECUTE')
     OR has_function_privilege('anon', 'app.is_review_account(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.search_mechanics(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guest_search_mechanics(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'review_isolation: grant-uri în plus';
  END IF;
  IF EXISTS (SELECT 1 FROM app.profiles p JOIN app.review_accounts r ON r.user_id = p.id
              WHERE p.full_name <> 'Cont demo pentru recenzori (nu răspunde)'
                 OR (p.role = 'mechanic' AND (p.specialization IS NOT NULL OR p.activity_zone IS NOT NULL))) THEN
    RAISE EXCEPTION 'review_isolation: profilurile demo nu au numele noi';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('app.subscription_settings') IS NOT NULL THEN
    RAISE EXCEPTION 'mechanic_subscriptions: app.subscription_settings există deja (migrarea e aplicată?)';
  END IF;
  IF to_regclass('app.review_accounts') IS NULL OR to_regclass('app.push_queue') IS NULL
     OR to_regprocedure('app.review_account_ids()') IS NULL OR to_regprocedure('app.viewer_sees_review_content()') IS NULL THEN
    RAISE EXCEPTION 'mechanic_subscriptions: lipsesc obiecte cerute (20261214000100 / faza 3)';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname LIKE 'zz_subscription%')
     OR EXISTS (SELECT 1 FROM pg_policies WHERE policyname LIKE '%_subscription_lock') THEN
    RAISE EXCEPTION 'mechanic_subscriptions: triggere / politici cu numele migrării există deja';
  END IF;
END $$;

CREATE TABLE app.subscription_settings (
  id                     boolean PRIMARY KEY DEFAULT true CHECK (id),
  enforcement_enabled    boolean NOT NULL DEFAULT false,
  enforcement_started_at timestamptz,
  trial_days_existing    integer NOT NULL DEFAULT 30 CHECK (trial_days_existing BETWEEN 1 AND 365),
  trial_days_new         integer CHECK (trial_days_new BETWEEN 1 AND 365),
  CONSTRAINT subscription_settings_ready CHECK (NOT enforcement_enabled OR (trial_days_new IS NOT NULL AND enforcement_started_at IS NOT NULL))
);
INSERT INTO app.subscription_settings (id) VALUES (true);

CREATE TABLE app.mechanic_trials (
  user_id    uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  source     text NOT NULL CHECK (source IN ('existing', 'new', 'manual')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at    timestamptz NOT NULL,
  CONSTRAINT mechanic_trials_period CHECK (ends_at > started_at)
);

CREATE TABLE app.mechanic_subscriptions (
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  store       text NOT NULL CHECK (store IN ('app_store', 'play_store')),
  environment text NOT NULL CHECK (environment IN ('production', 'sandbox')),
  product_id  text NOT NULL,
  expires_at  timestamptz NOT NULL,
  will_renew  boolean NOT NULL DEFAULT true,
  revoked_at  timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, store, environment)
);

ALTER TABLE app.subscription_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.mechanic_trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.mechanic_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app.subscription_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE app.subscription_settings TO service_role;
REVOKE ALL ON TABLE app.mechanic_trials FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE app.mechanic_trials TO service_role;
REVOKE ALL ON TABLE app.mechanic_subscriptions FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE app.mechanic_subscriptions TO service_role;

CREATE FUNCTION app.mechanic_is_locked(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM app.subscription_settings s
      JOIN app.profiles p ON p.id = p_uid AND p.role = 'mechanic'
      LEFT JOIN app.mechanic_trials t ON t.user_id = p.id
     WHERE s.enforcement_enabled
       AND COALESCE(t.ends_at, GREATEST(p.created_at + make_interval(days => s.trial_days_new),
                                        s.enforcement_started_at + make_interval(days => s.trial_days_existing))) <= now()
       AND NOT EXISTS (SELECT 1 FROM app.mechanic_subscriptions m
                        WHERE m.user_id = p.id AND m.environment = 'production'
                          AND m.revoked_at IS NULL AND m.expires_at > now())
       AND NOT app.is_review_account(p.id)
  );
$function$;
REVOKE ALL ON FUNCTION app.mechanic_is_locked(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.mechanic_is_locked(uuid) TO service_role;

CREATE FUNCTION app.viewer_is_locked_mechanic()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT app.mechanic_is_locked(auth.uid());
$function$;
REVOKE ALL ON FUNCTION app.viewer_is_locked_mechanic() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.viewer_is_locked_mechanic() TO authenticated, service_role;

CREATE FUNCTION app.conversation_open_when_locked(p_uid uuid, p_conversation_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.conversations c
      LEFT JOIN app.announcements a ON a.id = c.announcement_id
     WHERE c.id = p_conversation_id
       AND p_uid IN (c.driver_id, c.mechanic_id)
       AND (a.status = 'accepted'
            OR public.is_admin(CASE WHEN c.driver_id = p_uid THEN c.mechanic_id ELSE c.driver_id END))
  );
$function$;
REVOKE ALL ON FUNCTION app.conversation_open_when_locked(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.conversation_open_when_locked(uuid, uuid) TO service_role;

CREATE FUNCTION app.viewer_conversation_open_when_locked(p_conversation_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT app.conversation_open_when_locked(auth.uid(), p_conversation_id);
$function$;
REVOKE ALL ON FUNCTION app.viewer_conversation_open_when_locked(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.viewer_conversation_open_when_locked(uuid) TO authenticated, service_role;

CREATE POLICY announcements_select_subscription_lock ON app.announcements
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT (SELECT app.viewer_is_locked_mechanic()) OR driver_id = auth.uid() OR mechanic_id = auth.uid());
CREATE POLICY messages_select_subscription_lock ON public.messages
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT (SELECT app.viewer_is_locked_mechanic()) OR app.viewer_conversation_open_when_locked(conversation_id));

CREATE POLICY photos_select_chat_subscription_lock ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (bucket_id <> 'photos' OR (storage.foldername(name))[1] IS DISTINCT FROM 'chat'
         OR NOT (SELECT app.viewer_is_locked_mechanic())
         OR app.viewer_conversation_open_when_locked(app.uuid_or_null((storage.foldername(name))[2])));
CREATE POLICY photos_insert_chat_subscription_lock ON storage.objects
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (bucket_id <> 'photos' OR (storage.foldername(name))[1] IS DISTINCT FROM 'chat'
              OR NOT (SELECT app.viewer_is_locked_mechanic())
              OR app.viewer_conversation_open_when_locked(app.uuid_or_null((storage.foldername(name))[2])));

CREATE FUNCTION app.subscription_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor   uuid := auth.uid();
  v_refused boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT app.mechanic_is_locked(v_actor) THEN
    RETURN NEW;
  END IF;
  CASE TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME
    WHEN 'public.applications' THEN
      v_refused := NEW.mechanic_id = v_actor AND NEW.status = 'pending';
    WHEN 'public.conversations' THEN
      v_refused := NEW.announcement_id IS NULL
        AND NOT public.is_admin(CASE WHEN NEW.driver_id = v_actor THEN NEW.mechanic_id ELSE NEW.driver_id END);
    WHEN 'public.messages' THEN
      v_refused := NEW.sender_id = v_actor
        AND (TG_OP = 'INSERT' OR (NEW.deleted_at IS NULL AND NEW.content IS DISTINCT FROM OLD.content))
        AND NOT app.conversation_open_when_locked(v_actor, NEW.conversation_id);
    WHEN 'public.channel_messages' THEN
      v_refused := NEW.sender_id = v_actor
        AND (TG_OP = 'INSERT' OR (NEW.deleted_at IS NULL AND NEW.content IS DISTINCT FROM OLD.content));
    WHEN 'public.market_listings' THEN
      v_refused := NEW.seller_id = v_actor
        AND (TG_OP = 'INSERT'
             OR (NEW.status = 'active'
                 AND (NEW.status, NEW.title, NEW.description, NEW.price, NEW.currency, NEW.category)
                     IS DISTINCT FROM (OLD.status, OLD.title, OLD.description, OLD.price, OLD.currency, OLD.category)));
    WHEN 'public.market_listing_photos' THEN
      v_refused := true;
    WHEN 'app.announcements' THEN
      IF TG_OP = 'INSERT' THEN
        v_refused := NEW.driver_id = v_actor;
      ELSE
        v_refused := (NEW.driver_id = v_actor AND NEW.status = 'open' AND OLD.status IS DISTINCT FROM 'open')
          OR (NEW.mechanic_id = v_actor AND OLD.mechanic_id IS DISTINCT FROM v_actor);
      END IF;
    ELSE
      RAISE EXCEPTION 'subscription_guard: tabel neașteptat %.%', TG_TABLE_SCHEMA, TG_TABLE_NAME;
  END CASE;
  IF v_refused THEN
    RAISE EXCEPTION 'subscription_required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION app.subscription_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER zz_subscription_guard BEFORE INSERT OR UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION app.subscription_guard();
CREATE TRIGGER zz_subscription_guard BEFORE INSERT ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION app.subscription_guard();
CREATE TRIGGER zz_subscription_guard BEFORE INSERT OR UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION app.subscription_guard();
CREATE TRIGGER zz_subscription_guard BEFORE INSERT OR UPDATE ON public.channel_messages
  FOR EACH ROW EXECUTE FUNCTION app.subscription_guard();
CREATE TRIGGER zz_subscription_guard BEFORE INSERT OR UPDATE ON public.market_listings
  FOR EACH ROW EXECUTE FUNCTION app.subscription_guard();
CREATE TRIGGER zz_subscription_guard BEFORE INSERT OR UPDATE ON public.market_listing_photos
  FOR EACH ROW EXECUTE FUNCTION app.subscription_guard();
CREATE TRIGGER zz_subscription_guard BEFORE INSERT OR UPDATE ON app.announcements
  FOR EACH ROW EXECUTE FUNCTION app.subscription_guard();

CREATE FUNCTION app.subscription_push_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_type text := NEW.data ->> 'type';
BEGIN
  IF v_type IS NULL OR v_type NOT IN ('feed', 'conversation')
     OR NOT COALESCE((SELECT s.enforcement_enabled FROM app.subscription_settings s), false)
     OR NOT app.mechanic_is_locked(NEW.user_id) THEN
    RETURN NEW;
  END IF;
  IF v_type = 'feed' THEN
    RETURN NULL;
  END IF;
  IF app.conversation_open_when_locked(NEW.user_id, (NEW.data ->> 'id')::uuid) THEN
    RETURN NEW;
  END IF;
  CASE public.user_lang(NEW.user_id)
    WHEN 'de' THEN
      NEW.title := 'Neue Nachricht';
      NEW.body  := 'Mit einem aktiven Abo kannst du sie lesen.';
    WHEN 'en' THEN
      NEW.title := 'New message';
      NEW.body  := 'You can read it with an active subscription.';
    ELSE
      NEW.title := 'Mesaj nou';
      NEW.body  := 'Îl poți citi cu un abonament activ.';
  END CASE;
  NEW.ios_title := NEW.title;
  NEW.ios_body  := NEW.body;
  NEW.data      := NEW.data - 'message_id' - 'kind';
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION app.subscription_push_guard() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zz_subscription_push_guard BEFORE INSERT ON app.push_queue
  FOR EACH ROW EXECUTE FUNCTION app.subscription_push_guard();

CREATE FUNCTION app.grant_mechanic_trial()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  BEGIN
    INSERT INTO app.mechanic_trials (user_id, source, started_at, ends_at)
    SELECT NEW.id, 'new', now(), now() + make_interval(days => s.trial_days_new)
      FROM app.subscription_settings s
     WHERE s.enforcement_enabled
    ON CONFLICT (user_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'grant_mechanic_trial: % %', SQLSTATE, SQLERRM;
  END;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION app.grant_mechanic_trial() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zz_subscription_grant_trial_ins AFTER INSERT ON app.profiles
  FOR EACH ROW WHEN (NEW.role = 'mechanic') EXECUTE FUNCTION app.grant_mechanic_trial();
CREATE TRIGGER zz_subscription_grant_trial_upd AFTER UPDATE OF role ON app.profiles
  FOR EACH ROW WHEN (NEW.role = 'mechanic' AND OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION app.grant_mechanic_trial();

CREATE FUNCTION app.start_subscription_enforcement()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_settings app.subscription_settings;
  v_granted  integer;
BEGIN
  SELECT * INTO STRICT v_settings FROM app.subscription_settings FOR UPDATE;
  IF v_settings.trial_days_new IS NULL THEN
    RAISE EXCEPTION 'trial_days_new_not_set';
  END IF;
  INSERT INTO app.mechanic_trials (user_id, source, started_at, ends_at)
  SELECT p.id, 'existing', now(), now() + make_interval(days => v_settings.trial_days_existing)
    FROM app.profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE p.role = 'mechanic' AND p.deleted_at IS NULL
  ON CONFLICT (user_id) DO NOTHING;
  GET DIAGNOSTICS v_granted = ROW_COUNT;
  UPDATE app.subscription_settings
     SET enforcement_enabled = true,
         enforcement_started_at = COALESCE(enforcement_started_at, now());
  RETURN v_granted;
END;
$function$;
REVOKE ALL ON FUNCTION app.start_subscription_enforcement() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.my_subscription_status()
 RETURNS TABLE(enforced boolean, locked boolean, trial_ends_at timestamp with time zone,
               subscription_expires_at timestamp with time zone, will_renew boolean, store text)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT s.enforcement_enabled,
         app.mechanic_is_locked(p.id),
         CASE WHEN s.enforcement_enabled
              THEN COALESCE(t.ends_at, GREATEST(p.created_at + make_interval(days => s.trial_days_new),
                                        s.enforcement_started_at + make_interval(days => s.trial_days_existing))) END,
         m.expires_at, m.will_renew, m.store
    FROM app.subscription_settings s
    JOIN app.profiles p ON p.id = auth.uid() AND p.role = 'mechanic'
    LEFT JOIN app.mechanic_trials t ON t.user_id = p.id
    LEFT JOIN LATERAL (
      SELECT x.expires_at, x.will_renew, x.store
        FROM app.mechanic_subscriptions x
       WHERE x.user_id = p.id AND x.environment = 'production' AND x.revoked_at IS NULL
       ORDER BY x.expires_at DESC
       LIMIT 1
    ) m ON true;
$function$;
REVOKE ALL ON FUNCTION public.my_subscription_status() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_subscription_status() TO authenticated, service_role;

CREATE FUNCTION public.visitor_announcements_near(
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL,
  p_radius_km double precision DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_before timestamp with time zone DEFAULT NULL)
 RETURNS TABLE(id uuid, driver_id uuid, description text, location text, status text,
               created_at timestamp with time zone, truck_make text, truck_model text, truck_year smallint,
               lat_approx numeric, lng_approx numeric, distance_km double precision)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH v AS (
    SELECT a.id, a.driver_id, a.description, a.status, a.created_at, a.truck_make, a.truck_model, a.truck_year,
           a.lat_approx, a.lng_approx,
           CASE WHEN p_radius_km IS NOT NULL AND p_lat IS NOT NULL AND p_lng IS NOT NULL THEN p_radius_km END AS radius,
           CASE WHEN a.lat_approx IS NULL OR p_lat IS NULL OR p_lng IS NULL THEN NULL
                ELSE public.distance_km(p_lat, p_lng, a.lat_approx::double precision, a.lng_approx::double precision) END AS d
      FROM app.announcements a
     WHERE auth.uid() IS NOT NULL
       AND a.status = 'open'
       AND a.driver_id <> auth.uid()
       AND NOT public.is_block_between(a.driver_id, auth.uid())
       AND ((SELECT app.viewer_sees_review_content()) OR a.driver_id <> ALL ((SELECT app.review_account_ids())::uuid[]))
       AND (p_before IS NULL OR (p_radius_km IS NOT NULL AND p_lat IS NOT NULL AND p_lng IS NOT NULL) OR a.created_at < p_before)
  )
  SELECT v.id, v.driver_id, v.description, NULL::text, v.status, v.created_at, v.truck_make, v.truck_model, v.truck_year,
         v.lat_approx, v.lng_approx, v.d
    FROM v
   WHERE v.radius IS NULL OR v.d IS NULL OR v.d <= v.radius
   ORDER BY CASE WHEN v.radius IS NOT NULL THEN v.d END ASC NULLS LAST, v.created_at DESC
   LIMIT least(greatest(coalesce(p_limit, 50), 1), 100);
$function$;
REVOKE ALL ON FUNCTION public.visitor_announcements_near(double precision, double precision, double precision, integer, timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.visitor_announcements_near(double precision, double precision, double precision, integer, timestamp with time zone) TO authenticated, service_role;

DO $$
BEGIN
  IF (SELECT enforcement_enabled FROM app.subscription_settings) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'mechanic_subscriptions: blocajul trebuie să fie oprit';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname LIKE '%_subscription_lock' AND permissive = 'RESTRICTIVE') <> 4 THEN
    RAISE EXCEPTION 'mechanic_subscriptions: aștept 4 politici RESTRICTIVE';
  END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'zz_subscription%' AND NOT tgisinternal) <> 10 THEN
    RAISE EXCEPTION 'mechanic_subscriptions: aștept 10 triggere';
  END IF;
  IF has_function_privilege('anon', 'public.my_subscription_status()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'app.mechanic_is_locked(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'app.start_subscription_enforcement()', 'EXECUTE')
     OR has_table_privilege('authenticated', 'app.subscription_settings', 'SELECT')
     OR has_table_privilege('authenticated', 'app.mechanic_trials', 'SELECT')
     OR has_table_privilege('authenticated', 'app.mechanic_subscriptions', 'SELECT') THEN
    RAISE EXCEPTION 'mechanic_subscriptions: drepturi în plus';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

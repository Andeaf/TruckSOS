SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('app.subscription_settings') IS NULL THEN
    RAISE EXCEPTION 'rollback mechanic_subscriptions: app.subscription_settings nu există (migrarea nu e aplicată?)';
  END IF;
  IF EXISTS (SELECT 1 FROM app.mechanic_subscriptions WHERE environment = 'production') THEN
    RAISE EXCEPTION 'rollback mechanic_subscriptions: există abonamente reale; oprește blocajul din app.subscription_settings sau salvează întâi tabelul';
  END IF;
END $$;

DROP TRIGGER zz_subscription_grant_trial_ins ON app.profiles;
DROP TRIGGER zz_subscription_grant_trial_upd ON app.profiles;
DROP TRIGGER zz_subscription_push_guard ON app.push_queue;
DROP TRIGGER zz_subscription_guard ON public.applications;
DROP TRIGGER zz_subscription_guard ON public.conversations;
DROP TRIGGER zz_subscription_guard ON public.messages;
DROP TRIGGER zz_subscription_guard ON public.channel_messages;
DROP TRIGGER zz_subscription_guard ON public.market_listings;
DROP TRIGGER zz_subscription_guard ON public.market_listing_photos;
DROP TRIGGER zz_subscription_guard ON app.announcements;

DROP POLICY announcements_select_subscription_lock ON app.announcements;
DROP POLICY messages_select_subscription_lock ON public.messages;
DROP POLICY photos_select_chat_subscription_lock ON storage.objects;
DROP POLICY photos_insert_chat_subscription_lock ON storage.objects;

DROP FUNCTION public.visitor_announcements_near(double precision, double precision, double precision, integer, timestamp with time zone);
DROP FUNCTION public.my_subscription_status();
DROP FUNCTION app.start_subscription_enforcement();
DROP FUNCTION app.grant_mechanic_trial();
DROP FUNCTION app.subscription_push_guard();
DROP FUNCTION app.subscription_guard();
DROP FUNCTION app.viewer_conversation_open_when_locked(uuid);
DROP FUNCTION app.conversation_open_when_locked(uuid, uuid);
DROP FUNCTION app.viewer_is_locked_mechanic();
DROP FUNCTION app.mechanic_is_locked(uuid);

DROP TABLE app.mechanic_subscriptions;
DROP TABLE app.mechanic_trials;
DROP TABLE app.subscription_settings;

NOTIFY pgrst, 'reload schema';

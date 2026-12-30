SELECT 'blocajul e pornit | zile pentru mecanicii existenti | zile pentru mecanicii noi (asteptat false|30|nehotarat)' AS k,
       (SELECT enforcement_enabled::text || '|' || trial_days_existing::text || '|' || COALESCE(trial_days_new::text, 'nehotarat') FROM app.subscription_settings) AS v
UNION ALL
SELECT 'randuri in app.mechanic_trials | app.mechanic_subscriptions (asteptat 0|0)',
       (SELECT count(*) FROM app.mechanic_trials)::text || '|' || (SELECT count(*) FROM app.mechanic_subscriptions)::text
UNION ALL
SELECT 'politici RESTRICTIVE | triggere (asteptat 4|10)',
       (SELECT count(*) FROM pg_policies WHERE policyname LIKE '%_subscription_lock' AND permissive = 'RESTRICTIVE')::text || '|'
       || (SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'zz_subscription%' AND NOT tgisinternal)::text
UNION ALL
SELECT 'mecanici blocati acum (asteptat 0)',
       (SELECT count(*) FROM app.profiles p WHERE p.role = 'mechanic' AND app.mechanic_is_locked(p.id))::text
UNION ALL
SELECT 'EXECUTE authenticated: my_subscription_status | visitor_announcements_near | mechanic_is_locked (asteptat true|true|false)',
       has_function_privilege('authenticated', 'public.my_subscription_status()', 'EXECUTE')::text || '|'
       || has_function_privilege('authenticated', 'public.visitor_announcements_near(double precision, double precision, double precision, integer, timestamp with time zone)', 'EXECUTE')::text || '|'
       || has_function_privilege('authenticated', 'app.mechanic_is_locked(uuid)', 'EXECUTE')::text
UNION ALL
SELECT 'EXECUTE anon: my_subscription_status | visitor_announcements_near (asteptat false|false)',
       has_function_privilege('anon', 'public.my_subscription_status()', 'EXECUTE')::text || '|'
       || has_function_privilege('anon', 'public.visitor_announcements_near(double precision, double precision, double precision, integer, timestamp with time zone)', 'EXECUTE')::text
UNION ALL
SELECT 'istoric migrari (ultimele 6 versiuni; 20261230000100 dupa repair)', string_agg(version, ',' ORDER BY version)
  FROM (SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 6) h;

SELECT 'app.subscription_settings exista (asteptat false; true = migrarea e deja aplicata -> STOP)' AS k,
       (to_regclass('app.subscription_settings') IS NOT NULL)::text AS v
UNION ALL
SELECT 'triggere zz_subscription* | politici *_subscription_lock (asteptat 0|0)',
       (SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'zz_subscription%')::text || '|'
       || (SELECT count(*) FROM pg_policies WHERE policyname LIKE '%_subscription_lock')::text
UNION ALL
SELECT 'app.review_accounts exista (asteptat true)', (to_regclass('app.review_accounts') IS NOT NULL)::text
UNION ALL
SELECT 'istoric migrari (ultimele 6 versiuni)', string_agg(version, ',' ORDER BY version)
  FROM (SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 6) h;

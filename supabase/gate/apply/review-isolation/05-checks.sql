SELECT 'app.review_accounts: conturile demo (pe productie 2)' AS k,
       (SELECT count(*) FROM app.review_accounts)::text AS v
UNION ALL
SELECT 'conturile demo = review.driver si review.mechanic, dupa id (pe productie true)',
       ((SELECT array_agg(user_id ORDER BY user_id) FROM app.review_accounts)
        = ARRAY['36ce6369-0d85-45de-9dff-59951e3787e2', '9406f673-d96d-41cc-b398-a0d051f26d8b']::uuid[])::text
UNION ALL
SELECT 'politici RESTRICTIVE review_isolation | triggere zz_review_isolation (asteptat 5|10)',
       (SELECT count(*) FROM pg_policies WHERE policyname LIKE '%review_isolation%' AND permissive = 'RESTRICTIVE')::text || '|'
       || (SELECT count(*) FROM pg_trigger WHERE tgname = 'zz_review_isolation' AND NOT tgisinternal)::text
UNION ALL
SELECT 'clientul nu citeste app.review_accounts: SELECT anon | authenticated (asteptat false|false)',
       has_table_privilege('anon', 'app.review_accounts', 'SELECT')::text || '|'
       || has_table_privilege('authenticated', 'app.review_accounts', 'SELECT')::text
UNION ALL
SELECT 'EXECUTE: review_account_ids anon | viewer_sees_review_content anon | viewer_sees_review_content authenticated (asteptat true|false|true)',
       has_function_privilege('anon', 'app.review_account_ids()', 'EXECUTE')::text || '|'
       || has_function_privilege('anon', 'app.viewer_sees_review_content()', 'EXECUTE')::text || '|'
       || has_function_privilege('authenticated', 'app.viewer_sees_review_content()', 'EXECUTE')::text
UNION ALL
SELECT 'cautarile: search_mechanics authenticated | search_users authenticated | guest_search_mechanics anon (asteptat true|true|true)',
       has_function_privilege('authenticated', 'public.search_mechanics(text)', 'EXECUTE')::text || '|'
       || has_function_privilege('authenticated', 'public.search_users(text)', 'EXECUTE')::text || '|'
       || has_function_privilege('anon', 'public.guest_search_mechanics(text)', 'EXECUTE')::text
UNION ALL
SELECT 'cautarile au filtrul conturilor demo (asteptat true|true|true)',
       ((SELECT prosrc FROM pg_proc WHERE oid = 'public.search_mechanics(text)'::regprocedure) LIKE '%review_account_ids%')::text || '|'
       || ((SELECT prosrc FROM pg_proc WHERE oid = 'public.search_users(text)'::regprocedure) LIKE '%review_account_ids%')::text || '|'
       || ((SELECT prosrc FROM pg_proc WHERE oid = 'public.guest_search_mechanics(text)'::regprocedure) LIKE '%review_account_ids%')::text
UNION ALL
SELECT 'conturile review.*: numele afisate (sofer | mecanic)',
       COALESCE((SELECT string_agg(p.full_name, ' | ' ORDER BY p.role) FROM app.profiles p
                  WHERE p.id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')), '-')
UNION ALL
SELECT 'mecanicul demo: specializare | zona (asteptat NULL|NULL)',
       COALESCE((SELECT coalesce(p.specialization, 'NULL') || '|' || coalesce(p.activity_zone, 'NULL') FROM app.profiles p
                  WHERE p.id = '36ce6369-0d85-45de-9dff-59951e3787e2'), '-')
UNION ALL
SELECT 'istoric migrari (ultimele 6 versiuni; 20261214000100 dupa repair)', string_agg(version, ',' ORDER BY version)
  FROM (SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 6) h;

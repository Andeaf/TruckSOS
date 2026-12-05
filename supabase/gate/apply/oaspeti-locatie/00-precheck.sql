SELECT 'anon: SELECT (location) pe public.announcements (asteptat true; false = migrarea e deja aplicata -> STOP)' AS k,
       has_column_privilege('anon', 'public.announcements', 'location', 'SELECT')::text AS v
UNION ALL
SELECT 'anon / PUBLIC: SELECT pe tot view-ul public.announcements (asteptat false; true = REVOKE-ul pe coloana n-ar avea efect)',
       (EXISTS (SELECT 1 FROM aclexplode((SELECT relacl FROM pg_class WHERE oid = 'public.announcements'::regclass)) x
                WHERE x.privilege_type = 'SELECT' AND x.grantee IN (0::oid, 'anon'::regrole::oid)))::text
UNION ALL
SELECT 'guest_announcements: coloanele, in ordine (asteptat cele 11 de azi)',
       (SELECT string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' ORDER BY a.attnum)
          FROM pg_attribute a WHERE a.attrelid = 'public.guest_announcements'::regclass AND a.attnum > 0 AND NOT a.attisdropped)
UNION ALL
SELECT 'guest_announcements: optiunile view-ului (asteptat security_invoker=true)',
       (SELECT coalesce(array_to_string(reloptions, ','), '-') FROM pg_class WHERE oid = 'public.guest_announcements'::regclass)
UNION ALL
SELECT 'guest_announcements: location reala in definitie (asteptat true)',
       (pg_get_viewdef('public.guest_announcements'::regclass, true) NOT LIKE '%NULL::text%')::text
UNION ALL
SELECT 'guest_announcements: comentariul (asteptat NULL; rollback-ul pune NULL la loc)',
       coalesce(obj_description('public.guest_announcements'::regclass, 'pg_class'), 'NULL')
UNION ALL
SELECT 'anunturi deschise (informativ; proba 02b le numara si ca anon)',
       (SELECT count(*)::text FROM app.announcements WHERE status = 'open')
UNION ALL
SELECT 'istoric migrari (ultimele 6 versiuni)', string_agg(version, ',' ORDER BY version)
  FROM (SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 6) h;

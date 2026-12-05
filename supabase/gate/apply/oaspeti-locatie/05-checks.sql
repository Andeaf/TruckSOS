SELECT 'anon: SELECT pe location / lat_approx / lng_approx din public.announcements (asteptat false|true|true)' AS k,
       has_column_privilege('anon', 'public.announcements', 'location', 'SELECT')::text || '|'
       || has_column_privilege('anon', 'public.announcements', 'lat_approx', 'SELECT')::text || '|'
       || has_column_privilege('anon', 'public.announcements', 'lng_approx', 'SELECT')::text AS v
UNION ALL
SELECT 'authenticated: SELECT pe location din public.announcements (asteptat true)',
       has_column_privilege('authenticated', 'public.announcements', 'location', 'SELECT')::text
UNION ALL
SELECT 'guest_announcements: optiunile view-ului (asteptat security_invoker=true)',
       (SELECT coalesce(array_to_string(reloptions, ','), '-') FROM pg_class WHERE oid = 'public.guest_announcements'::regclass)
UNION ALL
SELECT 'guest_announcements: location NULL in definitie (asteptat true)',
       (pg_get_viewdef('public.guest_announcements'::regclass, true) LIKE '%NULL::text AS location%')::text
UNION ALL
SELECT 'guest_announcements: coloanele, in ordine (asteptat aceleasi 11)',
       (SELECT string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' ORDER BY a.attnum)
          FROM pg_attribute a WHERE a.attrelid = 'public.guest_announcements'::regclass AND a.attnum > 0 AND NOT a.attisdropped)
UNION ALL
SELECT 'guest_announcements: SELECT pentru anon / authenticated (asteptat true|true)',
       has_table_privilege('anon', 'public.guest_announcements', 'SELECT')::text || '|'
       || has_table_privilege('authenticated', 'public.guest_announcements', 'SELECT')::text
UNION ALL
SELECT 'guest_announcements: comentariul migrarii (asteptat true)',
       (coalesce(obj_description('public.guest_announcements'::regclass, 'pg_class'), '') LIKE '%20261205000100%')::text
UNION ALL
SELECT 'guest_announcements_near: EXECUTE pentru anon (asteptat true)',
       has_function_privilege('anon', 'public.guest_announcements_near(double precision, double precision, double precision, integer, timestamp with time zone)', 'EXECUTE')::text
UNION ALL
SELECT 'istoric migrari (ultimele 6 versiuni; 20261205000100 dupa repair)', string_agg(version, ',' ORDER BY version)
  FROM (SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 6) h;

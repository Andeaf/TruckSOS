SELECT 'app.review_accounts exista (asteptat false; true = migrarea e deja aplicata -> STOP)' AS k,
       (to_regclass('app.review_accounts') IS NOT NULL)::text AS v
UNION ALL
SELECT 'triggere zz_review_isolation | politici *review_isolation* (asteptat 0|0)',
       (SELECT count(*) FROM pg_trigger WHERE tgname = 'zz_review_isolation')::text || '|'
       || (SELECT count(*) FROM pg_policies WHERE policyname LIKE '%review_isolation%')::text
UNION ALL
SELECT 'triggere pe app.push_queue (asteptat 0: garda noua e singura)',
       (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'app.push_queue'::regclass AND NOT tgisinternal)::text
UNION ALL
SELECT 'search_mechanics | search_users | guest_search_mechanics: corpul de azi (asteptat true|true|true)',
       ((SELECT prosrc FROM pg_proc WHERE oid = 'public.search_mechanics(text)'::regprocedure) LIKE '%NOT is_block_between(p.id, auth.uid())%'
        AND (SELECT prosrc FROM pg_proc WHERE oid = 'public.search_mechanics(text)'::regprocedure) NOT LIKE '%review_account%')::text || '|'
       || ((SELECT prosrc FROM pg_proc WHERE oid = 'public.search_users(text)'::regprocedure) LIKE '%AND p.id <> auth.uid()%'
        AND (SELECT prosrc FROM pg_proc WHERE oid = 'public.search_users(text)'::regprocedure) NOT LIKE '%review_account%')::text || '|'
       || ((SELECT prosrc FROM pg_proc WHERE oid = 'public.guest_search_mechanics(text)'::regprocedure) LIKE '%FROM guest_profiles g%'
        AND (SELECT prosrc FROM pg_proc WHERE oid = 'public.guest_search_mechanics(text)'::regprocedure) NOT LIKE '%review_account%')::text
UNION ALL
SELECT 'conturile review.* (dupa id) in auth.users (pe productie 2)',
       (SELECT count(*) FROM auth.users WHERE id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2'))::text
UNION ALL
SELECT 'conturile review.*: numele afisate de azi (sofer | mecanic)',
       COALESCE((SELECT string_agg(p.full_name, ' | ' ORDER BY p.role) FROM app.profiles p
                  WHERE p.id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')), '-')
UNION ALL
SELECT 'mecanicul review.*: specializare | zona de azi (rollback-ul pune la loc exact aceste valori)',
       COALESCE((SELECT coalesce(p.specialization, 'NULL') || '|' || coalesce(p.activity_zone, 'NULL') FROM app.profiles p
                  WHERE p.id = '36ce6369-0d85-45de-9dff-59951e3787e2'), '-')
UNION ALL
SELECT 'date mixte vechi: anunturi demo cu mecanic real | candidaturi reale la anunturi demo | candidaturi demo la anunturi reale (informativ)',
       (SELECT count(*) FROM app.announcements a
         WHERE a.driver_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')
           AND a.mechanic_id IS NOT NULL AND a.mechanic_id NOT IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2'))::text || '|'
       || (SELECT count(*) FROM public.applications x JOIN app.announcements a ON a.id = x.announcement_id
            WHERE a.driver_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')
              AND x.mechanic_id NOT IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2'))::text || '|'
       || (SELECT count(*) FROM public.applications x JOIN app.announcements a ON a.id = x.announcement_id
            WHERE x.mechanic_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')
              AND a.driver_id NOT IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2'))::text
UNION ALL
SELECT 'date mixte vechi: conversatii demo-real | mesaje demo in ele | mesaje demo in canal (informativ)',
       (SELECT count(*) FROM public.conversations c
         WHERE (c.driver_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2'))
            <> (c.mechanic_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')))::text || '|'
       || (SELECT count(*) FROM public.messages m JOIN public.conversations c ON c.id = m.conversation_id
            WHERE m.sender_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')
              AND (c.driver_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2'))
                  <> (c.mechanic_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')))::text || '|'
       || (SELECT count(*) FROM public.channel_messages m
            WHERE m.sender_id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2'))::text
UNION ALL
SELECT 'conturile review.*: banate pana la (informativ; banul se ridica DOAR dupa aplicare)',
       COALESCE((SELECT string_agg(coalesce(p.banned_until::text, 'nebanat'), ' | ' ORDER BY p.role) FROM app.profiles p
                  WHERE p.id IN ('9406f673-d96d-41cc-b398-a0d051f26d8b', '36ce6369-0d85-45de-9dff-59951e3787e2')), '-')
UNION ALL
SELECT 'istoric migrari (ultimele 6 versiuni)', string_agg(version, ',' ORDER BY version)
  FROM (SELECT version FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 6) h;

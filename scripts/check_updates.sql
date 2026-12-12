-- check_updates.sql: which of the latest database updates are on production.
-- Changes nothing. Any false means: run that file (see RELEASE_NEXT.md).
SELECT
  exists(SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')                    AS "pg_cron on",
  to_regclass('public.school_domains') IS NOT NULL                                 AS "32 who can join",
  exists(SELECT 1 FROM pg_proc WHERE proname = 'handle_new_user'
         AND prosrc ILIKE '%California artists%')                                  AS "32 new wording",
  to_regclass('public.project_slots') IS NOT NULL                                  AS "33 project teams",
  exists(SELECT 1 FROM information_schema.columns
         WHERE table_name = 'collab_posts' AND column_name = 'archived_at')        AS "34 archive",
  exists(SELECT 1 FROM information_schema.columns
         WHERE table_name = 'collab_posts' AND column_name = 'finished_story')     AS "35 story and school",
  exists(SELECT 1 FROM information_schema.columns
         WHERE table_name = 'personal_invites' AND column_name = 'max_uses')       AS "36 group invite links",
  exists(SELECT 1 FROM information_schema.columns
         WHERE table_name = 'personal_invites' AND column_name = 'share_link')     AS "38 open door";

-- cleanup_old_posts.sql: Part 4. Archive every current post except
-- Clarissa's and Jolea's poetry post. Run 34_archive_posts.sql first.
--
-- STEP 1 (look, changes nothing): every post, and whether it stays. Send
-- the list to Jolea and wait for her yes.
--
-- STEP 2 (only after the yes): archive the ones marked "archive". Nothing
-- is deleted; STEP 3 brings any post back.

-- ---------------------------------------------------------------- STEP 1
SELECT
  CASE
    WHEN pr.name ILIKE 'clarissa%' THEN 'KEEP (Clarissa)'
    WHEN pr.name ILIKE 'jolea%' AND (p.title ILIKE '%poe%' OR p.description ILIKE '%poe%') THEN 'KEEP (Jolea, poetry)'
    ELSE 'archive'
  END AS plan,
  pr.name AS owner,
  p.title,
  p.created_at::date AS posted,
  p.is_active AS on_discover,
  p.id
FROM public.collab_posts p
LEFT JOIN public.profiles pr ON pr.user_id = p.owner_id
WHERE p.archived_at IS NULL
ORDER BY plan, pr.name, p.created_at;

-- ---------------------------------------------------------------- STEP 2
-- BEGIN;
-- UPDATE public.collab_posts p
-- SET archived_at = now(), is_active = false
-- FROM public.profiles pr
-- WHERE pr.user_id = p.owner_id
--   AND p.archived_at IS NULL
--   AND NOT (pr.name ILIKE 'clarissa%')
--   AND NOT (pr.name ILIKE 'jolea%' AND (p.title ILIKE '%poe%' OR p.description ILIKE '%poe%'));
-- COMMIT;

-- ---------------------------------------------------------------- STEP 3
-- Bring one back (paste its id from STEP 1):
-- UPDATE public.collab_posts SET archived_at = NULL, is_active = true WHERE id = 'PASTE-ID-HERE';

-- 34_archive_posts.sql: archive a post instead of deleting it.
--
-- An archived post is off Discover, Explore and profiles, but nothing about
-- it is lost: unarchive it (archived_at = NULL, is_active = true) and it's
-- back. scripts/cleanup_old_posts.sql uses this for the Part 4 cleanup.
--
-- Safe to run more than once.

ALTER TABLE public.collab_posts ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_collab_posts_archived ON public.collab_posts(archived_at) WHERE archived_at IS NOT NULL;

-- An archived post can't be switched back on by accident from the app.
CREATE OR REPLACE FUNCTION public.keep_archived_off()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.archived_at IS NOT NULL THEN
    NEW.is_active := false;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_keep_archived_off ON public.collab_posts;
CREATE TRIGGER trg_keep_archived_off
  BEFORE INSERT OR UPDATE ON public.collab_posts
  FOR EACH ROW EXECUTE FUNCTION public.keep_archived_off();

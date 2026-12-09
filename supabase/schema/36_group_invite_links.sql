-- 36_group_invite_links.sql: one invite link many friends can use.
--
-- Made on the admin page (only Jolea and Raunak have its key): a link that
-- works for up to N sign-ups until it expires or is canceled. Everyone who
-- joins with it gets the link's badge ("Invited by Melange" by default).
--
-- How it fits the one-time invites from 32_who_can_join.sql without
-- touching sign-up: handle_new_user already stamps used_by/used_at on the
-- invite it used. For a group link that stamp just counts a use (trigger
-- below), and invite_open checks the count instead of used_at.
--
-- Safe to run again. The App Store app is unaffected: sign-up already
-- sends the link's code and asks join_check, which uses invite_open.

ALTER TABLE public.personal_invites
  ADD COLUMN IF NOT EXISTS max_uses INT CHECK (max_uses IS NULL OR max_uses BETWEEN 2 AND 1000),
  ADD COLUMN IF NOT EXISTS uses     INT NOT NULL DEFAULT 0;

-- Whether an invite can still be used. One-time: not used yet. Group link:
-- fewer sign-ups than its limit.
CREATE OR REPLACE FUNCTION public.invite_open(i public.personal_invites)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT i.canceled_at IS NULL
     AND i.expires_at > now()
     AND CASE WHEN i.max_uses IS NULL THEN i.used_at IS NULL ELSE i.uses < i.max_uses END;
$$;

-- A group link's "used" stamp counts one more sign-up.
CREATE OR REPLACE FUNCTION public.count_group_invite_use()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.max_uses IS NOT NULL AND NEW.used_by IS NOT NULL
     AND (NEW.used_at IS DISTINCT FROM OLD.used_at OR NEW.used_by IS DISTINCT FROM OLD.used_by) THEN
    NEW.uses := OLD.uses + 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS count_group_invite_use ON public.personal_invites;
CREATE TRIGGER count_group_invite_use
  BEFORE UPDATE OF used_at, used_by ON public.personal_invites
  FOR EACH ROW EXECUTE FUNCTION public.count_group_invite_use();

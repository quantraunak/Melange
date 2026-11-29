-- 33_project_teams.sql: projects with role spots, a team, a team chat and
-- reviews after.
--
-- 1. SPOTS. project_slots: "2 Art and illustration, 1 Photo" (the same 13
--    categories as profiles). A project can be kept to the poster's school.
--    Each person has at most 3 open projects; in progress and finished
--    ones don't count.
--
-- 2. THE TEAM. project_members gains a spot and a status:
--      requested  someone asked to join a spot
--      invited    the poster invited them to a spot
--      picked     the poster picked someone who asked
--      joined     they accepted
--    Being invited or picked sends a push (project_notices). Everything
--    after joining goes in the project chat. Leaving or being removed
--    reopens the spot and puts the project back on Discover; a removal
--    needs a reason, which only the admin page sees (project_removals).
--    When every spot is filled the project leaves Discover ("in progress").
--
-- 3. THE PLAN. Everyone on the team taps agree: who does what, the rough
--    timeline, credit for everyone, paid / unpaid / credit. "An agreement
--    between collaborators, not a legal contract."
--
-- 4. PROJECT CHAT. project_messages: one chat for the team. Updates come
--    in as messages from Melange (sender_id NULL).
--
-- 5. FINISHED. The poster marks it finished, with photos and a link; it can
--    show on Explore ("Made together") with credits for everyone who
--    wants their name on it. Teammates then review each other: 1 to 5
--    stars and an optional note, public on profiles. Only people who
--    finished a project together can review each other.
--
-- 6. FRESH. Open projects with no activity for 30 days ask the poster
--    "Still looking for people?"; a week later with no answer they leave
--    Discover until reopened (hide_stale_projects, daily with pg_cron when
--    it's there).
--
-- The App Store build keeps working: its "add to project" still adds a
-- joined member, and none of its queries change shape.
--
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.melange_categories()
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ARRAY['film','photo','writing','art','design','music','acting','dance','modeling','styling','marketing','entrepreneurship','other']::text[];
$$;

-- ------------------------------------------------------------
-- 1. Projects and spots
-- ------------------------------------------------------------
ALTER TABLE public.collab_posts
  ADD COLUMN IF NOT EXISTS school_only      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS filled_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS paused_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS finished_link    TEXT CHECK (finished_link IS NULL OR length(finished_link) <= 300),
  ADD COLUMN IF NOT EXISTS on_explore       BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS owner_agreed_at  TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.project_slots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id     UUID NOT NULL REFERENCES public.collab_posts(id) ON DELETE CASCADE,
  category    TEXT NOT NULL CHECK (category = ANY (public.melange_categories())),
  other_label TEXT CHECK (other_label IS NULL OR length(other_label) <= 40),
  count       INT NOT NULL DEFAULT 1 CHECK (count BETWEEN 1 AND 10),
  position    INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_project_slots_post ON public.project_slots(post_id);
ALTER TABLE public.project_slots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Spots are readable" ON public.project_slots;
CREATE POLICY "Spots are readable" ON public.project_slots FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Posters manage spots" ON public.project_slots;
CREATE POLICY "Posters manage spots" ON public.project_slots FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.collab_posts p WHERE p.id = post_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.collab_posts p WHERE p.id = post_id AND p.owner_id = auth.uid()));

-- At most 3 open projects each. Open = not finished and not full.
CREATE OR REPLACE FUNCTION public.limit_open_projects()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.finished_at IS NULL AND NEW.filled_at IS NULL AND NEW.is_active
     AND (TG_OP = 'INSERT' OR OLD.finished_at IS NOT NULL OR OLD.filled_at IS NOT NULL OR NOT OLD.is_active)
     AND (SELECT count(*) FROM public.collab_posts p
          WHERE p.owner_id = NEW.owner_id AND p.id <> NEW.id
            AND p.finished_at IS NULL AND p.filled_at IS NULL AND p.is_active) >= 3 THEN
    RAISE EXCEPTION 'You can have 3 open projects at a time. Finish one, or hide one from Discover, to post another.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_limit_open_projects ON public.collab_posts;
CREATE TRIGGER trg_limit_open_projects
  BEFORE INSERT OR UPDATE OF is_active, finished_at, filled_at ON public.collab_posts
  FOR EACH ROW EXECUTE FUNCTION public.limit_open_projects();

-- ------------------------------------------------------------
-- 2. The team
-- ------------------------------------------------------------
ALTER TABLE public.project_members
  ADD COLUMN IF NOT EXISTS slot_id        UUID REFERENCES public.project_slots(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status         TEXT NOT NULL DEFAULT 'joined',
  ADD COLUMN IF NOT EXISTS note           TEXT CHECK (note IS NULL OR length(note) <= 300),
  ADD COLUMN IF NOT EXISTS agreed_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS credit_visible BOOLEAN NOT NULL DEFAULT true;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_members_status_check') THEN
    ALTER TABLE public.project_members ADD CONSTRAINT project_members_status_check
      CHECK (status IN ('requested', 'invited', 'picked', 'joined'));
  END IF;
END $$;

-- The team is public; who asked or was asked is between them and the poster.
DROP POLICY IF EXISTS "Project members are readable" ON public.project_members;
CREATE POLICY "Project members are readable"
  ON public.project_members FOR SELECT TO authenticated
  USING (
    NOT public.is_blocked_pair(auth.uid(), user_id)
    AND (status = 'joined' OR user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.collab_posts p WHERE p.id = post_id AND p.owner_id = auth.uid()))
  );

-- Why someone was removed. Only the admin page reads this.
CREATE TABLE IF NOT EXISTS public.project_removals (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    UUID REFERENCES public.collab_posts(id) ON DELETE SET NULL,
  user_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  removed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reason     TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.project_removals ENABLE ROW LEVEL SECURITY;  -- no policies: admin only

-- "You're invited to …", "You got picked for …": a push each.
CREATE TABLE IF NOT EXISTS public.project_notices (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id    UUID NOT NULL REFERENCES public.collab_posts(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('invited', 'picked', 'request')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.project_notices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "See your notices" ON public.project_notices;
CREATE POLICY "See your notices" ON public.project_notices FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP TRIGGER IF EXISTS trg_push_on_project_notice ON public.project_notices;
CREATE TRIGGER trg_push_on_project_notice
  AFTER INSERT ON public.project_notices
  FOR EACH ROW EXECUTE FUNCTION public.notify_push('project_notice');

-- ------------------------------------------------------------
-- 4. Project chat
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    UUID NOT NULL REFERENCES public.collab_posts(id) ON DELETE CASCADE,
  -- NULL = an update from Melange.
  sender_id  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  body       TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_project_messages_post ON public.project_messages(post_id, created_at);
ALTER TABLE public.project_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_on_team(p_post UUID, p_user UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.collab_posts WHERE id = p_post AND owner_id = p_user)
      OR EXISTS (SELECT 1 FROM public.project_members WHERE post_id = p_post AND user_id = p_user AND status = 'joined');
$$;
GRANT EXECUTE ON FUNCTION public.is_on_team(UUID, UUID) TO authenticated;

DROP POLICY IF EXISTS "Team reads the project chat" ON public.project_messages;
CREATE POLICY "Team reads the project chat" ON public.project_messages FOR SELECT TO authenticated
  USING (public.is_on_team(post_id));
DROP POLICY IF EXISTS "Team writes in the project chat" ON public.project_messages;
CREATE POLICY "Team writes in the project chat" ON public.project_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND public.is_on_team(post_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
                     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'project_messages') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.project_messages;
  END IF;
END $$;

-- A chat message counts as activity.
CREATE OR REPLACE FUNCTION public.touch_project_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.collab_posts SET last_activity_at = now() WHERE id = NEW.post_id;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_touch_project_on_message ON public.project_messages;
CREATE TRIGGER trg_touch_project_on_message
  AFTER INSERT ON public.project_messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_project_activity();

-- An update from Melange in the project chat.
CREATE OR REPLACE FUNCTION public.project_say(p_post UUID, p_body TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.project_messages (post_id, sender_id, body) VALUES (p_post, NULL, p_body);
$$;
REVOKE ALL ON FUNCTION public.project_say(UUID, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.first_name(p_user UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(nullif(split_part(btrim(name), ' ', 1), ''), 'Someone') FROM public.profiles WHERE user_id = p_user;
$$;

CREATE OR REPLACE FUNCTION public.slot_label(p_slot UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE s.category
    WHEN 'other' THEN coalesce(nullif(btrim(s.other_label), ''), 'Other')
    WHEN 'film' THEN 'Film' WHEN 'photo' THEN 'Photo' WHEN 'writing' THEN 'Writing'
    WHEN 'art' THEN 'Art' WHEN 'design' THEN 'Design' WHEN 'music' THEN 'Music'
    WHEN 'acting' THEN 'Acting' WHEN 'dance' THEN 'Dance' WHEN 'modeling' THEN 'Modeling'
    WHEN 'styling' THEN 'Styling' WHEN 'marketing' THEN 'Marketing'
    WHEN 'entrepreneurship' THEN 'Entrepreneurship' END
  FROM public.project_slots s WHERE s.id = p_slot;
$$;

-- Spots left in one spot type (joined and picked hold a place).
CREATE OR REPLACE FUNCTION public.slot_left(p_slot UUID)
RETURNS INT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.count - (SELECT count(*) FROM public.project_members m
                    WHERE m.slot_id = s.id AND m.status IN ('joined', 'picked', 'invited'))::int
  FROM public.project_slots s WHERE s.id = p_slot;
$$;

-- Full (every spot joined) or not, and Discover follows.
CREATE OR REPLACE FUNCTION public.refresh_project_fill(p_post UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total  INT;
  v_joined INT;
  v_post   public.collab_posts;
BEGIN
  SELECT * INTO v_post FROM public.collab_posts WHERE id = p_post;
  IF NOT FOUND OR v_post.finished_at IS NOT NULL THEN RETURN; END IF;
  SELECT coalesce(sum(count), 0) INTO v_total FROM public.project_slots WHERE post_id = p_post;
  SELECT count(*) INTO v_joined FROM public.project_members m
  JOIN public.project_slots s ON s.id = m.slot_id
  WHERE m.post_id = p_post AND m.status = 'joined';
  IF v_total > 0 AND v_joined >= v_total AND v_post.filled_at IS NULL THEN
    UPDATE public.collab_posts SET filled_at = now(), is_active = false, last_activity_at = now() WHERE id = p_post;
    PERFORM public.project_say(p_post, 'Every spot is filled! The team is set. Everyone, tap Agree on the team plan.');
  ELSIF v_joined < v_total AND v_post.filled_at IS NOT NULL THEN
    UPDATE public.collab_posts SET filled_at = NULL, is_active = (paused_at IS NULL), last_activity_at = now() WHERE id = p_post;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.refresh_project_fill(UUID) FROM PUBLIC, anon, authenticated;

-- Ask to join a spot.
CREATE OR REPLACE FUNCTION public.request_to_join(p_slot UUID, p_note TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me   UUID := auth.uid();
  v_slot public.project_slots;
  v_post public.collab_posts;
BEGIN
  SELECT * INTO v_slot FROM public.project_slots WHERE id = p_slot;
  SELECT * INTO v_post FROM public.collab_posts WHERE id = v_slot.post_id;
  IF v_me IS NULL OR v_post.id IS NULL THEN RAISE EXCEPTION 'That spot isn''t there any more.'; END IF;
  IF v_post.owner_id = v_me THEN RAISE EXCEPTION 'That''s your project.'; END IF;
  IF public.is_blocked_pair(v_me, v_post.owner_id) THEN RAISE EXCEPTION 'You can''t join this project.'; END IF;
  IF v_post.finished_at IS NOT NULL OR v_post.filled_at IS NOT NULL OR NOT v_post.is_active THEN
    RAISE EXCEPTION 'This project isn''t looking for people right now.';
  END IF;
  IF v_post.school_only AND (SELECT school FROM public.profiles WHERE user_id = v_me) IS DISTINCT FROM
                            (SELECT school FROM public.profiles WHERE user_id = v_post.owner_id) THEN
    RAISE EXCEPTION 'This project is for one school only.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.project_members WHERE post_id = v_post.id AND user_id = v_me AND status IN ('joined', 'picked', 'invited')) THEN
    RAISE EXCEPTION 'You''re already on this project, or have been asked. Check your project invites.';
  END IF;
  IF public.slot_left(p_slot) <= 0 THEN RAISE EXCEPTION 'That spot is full.'; END IF;
  INSERT INTO public.project_members (post_id, user_id, slot_id, status, note)
  VALUES (v_post.id, v_me, p_slot, 'requested', nullif(btrim(coalesce(p_note, '')), ''))
  ON CONFLICT (post_id, user_id) DO UPDATE SET slot_id = EXCLUDED.slot_id, status = 'requested', note = EXCLUDED.note;
  UPDATE public.collab_posts SET last_activity_at = now() WHERE id = v_post.id;
  INSERT INTO public.project_notices (user_id, post_id, kind) VALUES (v_post.owner_id, v_post.id, 'request');
END;
$$;

-- The poster invites someone to a spot (from Discover, search or anywhere).
CREATE OR REPLACE FUNCTION public.invite_to_project(p_slot UUID, p_user UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slot public.project_slots;
  v_post public.collab_posts;
BEGIN
  SELECT * INTO v_slot FROM public.project_slots WHERE id = p_slot;
  SELECT * INTO v_post FROM public.collab_posts WHERE id = v_slot.post_id AND owner_id = auth.uid();
  IF v_post.id IS NULL THEN RAISE EXCEPTION 'That isn''t your project.'; END IF;
  IF p_user = auth.uid() THEN RAISE EXCEPTION 'You''re already on it.'; END IF;
  IF public.is_blocked_pair(auth.uid(), p_user) THEN RAISE EXCEPTION 'You can''t invite this person.'; END IF;
  IF NOT public.is_member(p_user) THEN RAISE EXCEPTION 'They''re not on Melange yet. Invite them to Melange instead.'; END IF;
  IF EXISTS (SELECT 1 FROM public.project_members WHERE post_id = v_post.id AND user_id = p_user AND status = 'joined') THEN
    RAISE EXCEPTION 'They''re already on the team.';
  END IF;
  IF public.slot_left(p_slot) <= 0 THEN RAISE EXCEPTION 'That spot is full.'; END IF;
  INSERT INTO public.project_members (post_id, user_id, slot_id, status)
  VALUES (v_post.id, p_user, p_slot, 'invited')
  ON CONFLICT (post_id, user_id) DO UPDATE SET slot_id = EXCLUDED.slot_id, status = 'invited';
  UPDATE public.collab_posts SET last_activity_at = now() WHERE id = v_post.id;
  INSERT INTO public.project_notices (user_id, post_id, kind) VALUES (p_user, v_post.id, 'invited');
END;
$$;

-- The poster picks someone who asked.
CREATE OR REPLACE FUNCTION public.pick_for_project(p_post UUID, p_user UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_m public.project_members;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.collab_posts WHERE id = p_post AND owner_id = auth.uid()) THEN
    RAISE EXCEPTION 'That isn''t your project.';
  END IF;
  SELECT * INTO v_m FROM public.project_members WHERE post_id = p_post AND user_id = p_user AND status = 'requested';
  IF v_m.user_id IS NULL THEN RAISE EXCEPTION 'They haven''t asked to join.'; END IF;
  IF v_m.slot_id IS NULL OR public.slot_left(v_m.slot_id) <= 0 THEN RAISE EXCEPTION 'That spot is full.'; END IF;
  UPDATE public.project_members SET status = 'picked' WHERE post_id = p_post AND user_id = p_user;
  UPDATE public.collab_posts SET last_activity_at = now() WHERE id = p_post;
  INSERT INTO public.project_notices (user_id, post_id, kind) VALUES (p_user, p_post, 'picked');
END;
$$;

-- Accept an invite or a pick: you're on the team.
CREATE OR REPLACE FUNCTION public.accept_project_spot(p_post UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_m public.project_members;
BEGIN
  SELECT * INTO v_m FROM public.project_members
  WHERE post_id = p_post AND user_id = auth.uid() AND status IN ('invited', 'picked');
  IF v_m.user_id IS NULL THEN RAISE EXCEPTION 'There''s no invite to accept.'; END IF;
  IF EXISTS (SELECT 1 FROM public.collab_posts WHERE id = p_post AND finished_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This project is already finished.';
  END IF;
  UPDATE public.project_members SET status = 'joined', added_at = now() WHERE post_id = p_post AND user_id = auth.uid();
  PERFORM public.project_say(p_post, public.first_name(auth.uid()) || ' joined as ' || coalesce(public.slot_label(v_m.slot_id), 'part of the team') || '.');
  PERFORM public.refresh_project_fill(p_post);
END;
$$;

-- Say no to an invite or a pick, or take back a request.
CREATE OR REPLACE FUNCTION public.decline_project_spot(p_post UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.project_members
  WHERE post_id = p_post AND user_id = auth.uid() AND status IN ('requested', 'invited', 'picked');
$$;

-- The poster says no to someone who asked, or takes back an invite.
CREATE OR REPLACE FUNCTION public.turn_down_project_request(p_post UUID, p_user UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.project_members m
  USING public.collab_posts p
  WHERE m.post_id = p_post AND m.user_id = p_user AND m.status IN ('requested', 'invited', 'picked')
    AND p.id = m.post_id AND p.owner_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.leave_project(p_post UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_m public.project_members;
BEGIN
  SELECT * INTO v_m FROM public.project_members WHERE post_id = p_post AND user_id = auth.uid() AND status = 'joined';
  IF v_m.user_id IS NULL THEN RETURN; END IF;
  DELETE FROM public.project_members WHERE post_id = p_post AND user_id = auth.uid();
  PERFORM public.project_say(p_post, public.first_name(auth.uid()) || ' left the project. The '
    || coalesce(public.slot_label(v_m.slot_id), 'team') || ' spot is open again.');
  PERFORM public.refresh_project_fill(p_post);
END;
$$;

-- The poster takes someone off. The reason is for the admin page only.
CREATE OR REPLACE FUNCTION public.remove_from_project(p_post UUID, p_user UUID, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_m public.project_members;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.collab_posts WHERE id = p_post AND owner_id = auth.uid()) THEN
    RAISE EXCEPTION 'That isn''t your project.';
  END IF;
  IF length(btrim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'Say why, in a few words. Only Melange sees it.'; END IF;
  SELECT * INTO v_m FROM public.project_members WHERE post_id = p_post AND user_id = p_user AND status = 'joined';
  IF v_m.user_id IS NULL THEN RETURN; END IF;
  INSERT INTO public.project_removals (post_id, user_id, removed_by, reason) VALUES (p_post, p_user, auth.uid(), btrim(p_reason));
  DELETE FROM public.project_members WHERE post_id = p_post AND user_id = p_user;
  PERFORM public.project_say(p_post, 'The ' || coalesce(public.slot_label(v_m.slot_id), 'team') || ' spot is open again.');
  PERFORM public.refresh_project_fill(p_post);
END;
$$;

-- ------------------------------------------------------------
-- 3. The team plan
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.agree_to_team_plan(p_post UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_on_team(p_post) THEN RAISE EXCEPTION 'You''re not on this team.'; END IF;
  UPDATE public.collab_posts SET owner_agreed_at = coalesce(owner_agreed_at, now()) WHERE id = p_post AND owner_id = auth.uid();
  UPDATE public.project_members SET agreed_at = coalesce(agreed_at, now())
  WHERE post_id = p_post AND user_id = auth.uid() AND status = 'joined';
  IF EXISTS (SELECT 1 FROM public.collab_posts WHERE id = p_post AND owner_agreed_at IS NOT NULL AND filled_at IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.project_members WHERE post_id = p_post AND status = 'joined' AND agreed_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM public.project_messages WHERE post_id = p_post AND sender_id IS NULL AND body = 'Everyone agreed to the team plan.') THEN
    PERFORM public.project_say(p_post, 'Everyone agreed to the team plan.');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_credit_visible(p_post UUID, p_visible BOOLEAN)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.project_members SET credit_visible = p_visible WHERE post_id = p_post AND user_id = auth.uid();
$$;

-- ------------------------------------------------------------
-- 5. Finished, and reviews
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finish_project(p_post UUID, p_link TEXT DEFAULT NULL, p_on_explore BOOLEAN DEFAULT true)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.collab_posts
  SET finished_at = coalesce(finished_at, now()), is_active = false,
      finished_link = nullif(btrim(coalesce(p_link, '')), ''), on_explore = coalesce(p_on_explore, true),
      last_activity_at = now()
  WHERE id = p_post AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'That isn''t your project.'; END IF;
  -- Asked, invited or picked but never joined: not on a finished project.
  DELETE FROM public.project_members WHERE post_id = p_post AND status <> 'joined';
  IF NOT EXISTS (SELECT 1 FROM public.project_messages WHERE post_id = p_post AND sender_id IS NULL AND body LIKE 'This project is finished!%') THEN
    PERFORM public.project_say(p_post, 'This project is finished! Leave each other a review from the project page.');
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.project_reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id     UUID NOT NULL REFERENCES public.collab_posts(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reviewee_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating      INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  note        TEXT CHECK (note IS NULL OR length(note) <= 500),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (post_id, reviewer_id, reviewee_id),
  CHECK (reviewer_id <> reviewee_id)
);
CREATE INDEX IF NOT EXISTS idx_project_reviews_reviewee ON public.project_reviews(reviewee_id);
ALTER TABLE public.project_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Project reviews are public" ON public.project_reviews;
CREATE POLICY "Project reviews are public" ON public.project_reviews FOR SELECT TO authenticated
  USING (NOT public.is_blocked_pair(auth.uid(), reviewer_id));
-- Writes go through review_teammate.

CREATE OR REPLACE FUNCTION public.review_teammate(p_post UUID, p_user UUID, p_rating INT, p_note TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.collab_posts WHERE id = p_post AND finished_at IS NOT NULL) THEN
    RAISE EXCEPTION 'You can review your team once the project is finished.';
  END IF;
  IF p_user = auth.uid() OR NOT public.is_on_team(p_post) OR NOT public.is_on_team(p_post, p_user) THEN
    RAISE EXCEPTION 'You can only review people you finished this project with.';
  END IF;
  IF p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Pick 1 to 5 stars.'; END IF;
  INSERT INTO public.project_reviews (post_id, reviewer_id, reviewee_id, rating, note)
  VALUES (p_post, auth.uid(), p_user, p_rating, nullif(btrim(coalesce(p_note, '')), ''))
  ON CONFLICT (post_id, reviewer_id, reviewee_id) DO UPDATE SET rating = EXCLUDED.rating, note = EXCLUDED.note;
END;
$$;

-- Teammates on finished projects I haven't reviewed yet.
CREATE OR REPLACE FUNCTION public.my_reviews_due()
RETURNS TABLE (post_id UUID, title TEXT, other_user_id UUID, other_name TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH team AS (
    SELECT p.id AS post_id, p.title, p.owner_id AS user_id FROM public.collab_posts p WHERE p.finished_at IS NOT NULL
    UNION
    SELECT p.id, p.title, m.user_id FROM public.collab_posts p
    JOIN public.project_members m ON m.post_id = p.id AND m.status = 'joined'
    WHERE p.finished_at IS NOT NULL
  ),
  mine AS (SELECT post_id FROM team WHERE user_id = auth.uid())
  SELECT t.post_id, t.title, t.user_id, pr.name
  FROM team t
  JOIN mine ON mine.post_id = t.post_id
  LEFT JOIN public.profiles pr ON pr.user_id = t.user_id
  WHERE t.user_id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.project_reviews r
                    WHERE r.post_id = t.post_id AND r.reviewer_id = auth.uid() AND r.reviewee_id = t.user_id)
    AND NOT public.is_blocked_pair(auth.uid(), t.user_id);
$$;
REVOKE ALL ON FUNCTION public.my_reviews_due() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_reviews_due() TO authenticated;

-- ------------------------------------------------------------
-- 6. Fresh projects
-- ------------------------------------------------------------
-- "Still looking for people?" Yes keeps it up; no takes it off Discover.
CREATE OR REPLACE FUNCTION public.still_looking(p_post UUID, p_yes BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.collab_posts
  SET last_activity_at = now(),
      paused_at = CASE WHEN p_yes THEN NULL ELSE now() END,
      is_active = CASE WHEN p_yes THEN (filled_at IS NULL AND finished_at IS NULL) ELSE false END
  WHERE id = p_post AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'That isn''t your project.'; END IF;
END;
$$;

-- Off Discover after 30 days quiet plus a week to answer.
CREATE OR REPLACE FUNCTION public.hide_stale_projects()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n INT;
BEGIN
  UPDATE public.collab_posts SET is_active = false, paused_at = now()
  WHERE is_active AND finished_at IS NULL AND filled_at IS NULL
    AND last_activity_at < now() - interval '37 days';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.hide_stale_projects() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'hide-stale-projects') THEN
    PERFORM cron.schedule('hide-stale-projects', '17 9 * * *', 'SELECT public.hide_stale_projects()');
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron is not available; turn it on in Supabase (Database → Extensions) and run this file again.';
END $$;

-- Editing the post counts as activity too.
CREATE OR REPLACE FUNCTION public.touch_post_on_edit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.title, NEW.description) IS DISTINCT FROM (OLD.title, OLD.description) THEN
    NEW.last_activity_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_touch_post_on_edit ON public.collab_posts;
CREATE TRIGGER trg_touch_post_on_edit
  BEFORE UPDATE OF title, description ON public.collab_posts
  FOR EACH ROW EXECUTE FUNCTION public.touch_post_on_edit();

-- ------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------
DO $$
DECLARE
  f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'request_to_join(uuid, text)', 'invite_to_project(uuid, uuid)', 'pick_for_project(uuid, uuid)',
    'accept_project_spot(uuid)', 'decline_project_spot(uuid)', 'turn_down_project_request(uuid, uuid)',
    'leave_project(uuid)', 'remove_from_project(uuid, uuid, text)', 'agree_to_team_plan(uuid)',
    'set_credit_visible(uuid, boolean)', 'finish_project(uuid, text, boolean)',
    'review_teammate(uuid, uuid, integer, text)', 'still_looking(uuid, boolean)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- The shared project page (/p/<id>), signed in or not
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_shared_project(p_post UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'description', p.description,
    'cover_url', p.media_urls[1],
    'status', CASE WHEN p.finished_at IS NOT NULL THEN 'finished' WHEN p.filled_at IS NOT NULL THEN 'in_progress' ELSE 'open' END,
    'owner', jsonb_build_object('name', split_part(o.name, ' ', 1), 'avatar_url', o.avatar_url),
    'slots', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'label', public.slot_label(s.id),
        'count', s.count,
        'filled', (SELECT count(*) FROM public.project_members m WHERE m.slot_id = s.id AND m.status = 'joined')
      ) ORDER BY s.position)
      FROM public.project_slots s WHERE s.post_id = p.id
    ), '[]'::jsonb),
    'team', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', split_part(pr.name, ' ', 1), 'avatar_url', pr.avatar_url))
      FROM public.project_members m JOIN public.profiles pr ON pr.user_id = m.user_id
      WHERE m.post_id = p.id AND m.status = 'joined' AND m.credit_visible
    ), '[]'::jsonb)
  )
  FROM public.collab_posts p
  LEFT JOIN public.profiles o ON o.user_id = p.owner_id
  WHERE p.id = p_post AND o.suspended_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.get_shared_project(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_project(UUID) TO anon, authenticated;

-- ------------------------------------------------------------
-- Invited to Melange from a project's "Add people": the project to open
-- once they've finished their profile.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_invited_project()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.post_id FROM public.personal_invites i
  JOIN public.collab_posts p ON p.id = i.post_id AND p.finished_at IS NULL
  WHERE i.used_by = auth.uid() AND i.post_id IS NOT NULL
  ORDER BY i.used_at DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.my_invited_project() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_invited_project() TO authenticated;

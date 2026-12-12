-- 38_open_door.sql: anyone who gets a link from someone on Melange can get in.
--
-- 1. SHARE LINKS CARRY AN INVITE. Every project, profile and event link a
--    member shares ends in ?i=CODE: their own share invite, a link that
--    works for up to 25 sign-ups for 30 days. my_share_invite() makes it the
--    first time it's needed and a new one once it's used up or expired.
--
-- 2. GROUP LINKS FOR MEMBERS. my_group_invite() gives a member one link for
--    up to 20 friends, for 14 days (the admin page's group link from
--    36_group_invite_links.sql, for everyone). A member's group links can be
--    canceled from My invites even after someone has joined with them.
--
-- 3. SAID YES TO AN EVENT ON THE WEB? YOU'RE IN. usable_invite() also lets
--    in an email that RSVP'd on an event's web page (event_web_rsvps), for
--    an event that hasn't been canceled and ended less than 30 days ago.
--    The event page already promised this ("sign up with the same email").
--    The person shows as invited by the host.
--
-- 4. ONE PHOTO. A profile is complete with a profile photo; the second
--    photo is optional. A cold message needs a photo (profile photo or
--    portfolio) and a role, instead of a portfolio photo. Includes
--    37_simpler_profile.sql's change (skills to build optional), so it
--    doesn't matter whether 37 ran first. Don't run 37 after this: it would
--    ask for the second photo again.
--
-- 5. TEAM POSTS STAY OFF DISCOVER. collab_posts.internal marks a post by
--    the Melange team for the team (like "Marketing Help"). The new app
--    leaves those out of Discover.
--
-- 6. A SPOT FROM THE SHARED PAGE. get_shared_project also gives each spot's
--    id, so the web page can send someone into the app (or through sign-up)
--    with the spot they tapped, and the app asks for it once they're in.
--
-- Same function names, arguments and return types as before, so the App
-- Store app keeps working: its sign-up still asks join_check and sends the
-- invite code, and both now accept more people.
--
-- Safe to run more than once.

-- ------------------------------------------------------------
-- 1 and 2. Share invites and group links
-- ------------------------------------------------------------
ALTER TABLE public.personal_invites
  ADD COLUMN IF NOT EXISTS share_link BOOLEAN NOT NULL DEFAULT false;

-- The share invite that goes on my links: an open one if I have it, else a
-- new one. NULL for someone who can't invite (not a member, suspended).
CREATE OR REPLACE FUNCTION public.my_share_invite()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me    UUID := auth.uid();
  v_token TEXT;
BEGIN
  IF v_me IS NULL OR NOT public.is_member(v_me) THEN
    RETURN NULL;
  END IF;
  SELECT i.token INTO v_token FROM public.personal_invites i
  WHERE i.inviter_id = v_me AND i.share_link AND public.invite_open(i)
  ORDER BY i.created_at DESC
  LIMIT 1;
  IF v_token IS NOT NULL THEN
    RETURN v_token;
  END IF;
  INSERT INTO public.personal_invites (token, inviter_id, email, max_uses, expires_at, share_link)
  VALUES (public.new_invite_token(), v_me, NULL, 25, now() + interval '30 days', true)
  RETURNING token INTO v_token;
  RETURN v_token;
END;
$$;
REVOKE ALL ON FUNCTION public.my_share_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_share_invite() TO authenticated;

-- My group link: the open one if I have it, else a new one (20 people,
-- 14 days). p_new makes a new one even if one is open.
CREATE OR REPLACE FUNCTION public.my_group_invite(p_new BOOLEAN DEFAULT false)
RETURNS public.personal_invites
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me  UUID := auth.uid();
  v_row public.personal_invites;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Sign in first.';
  END IF;
  IF NOT public.is_member(v_me) THEN
    RAISE EXCEPTION 'Your account can''t send invites right now.';
  END IF;
  IF NOT coalesce(p_new, false) THEN
    SELECT i.* INTO v_row FROM public.personal_invites i
    WHERE i.inviter_id = v_me AND i.max_uses IS NOT NULL AND NOT i.share_link AND public.invite_open(i)
    ORDER BY i.created_at DESC
    LIMIT 1;
    IF v_row.id IS NOT NULL THEN
      RETURN v_row;
    END IF;
  END IF;
  -- An abuse brake: 5 group links (100 people) a week is plenty.
  IF (SELECT count(*) FROM public.personal_invites
      WHERE inviter_id = v_me AND max_uses IS NOT NULL AND NOT share_link
        AND created_at > now() - interval '7 days') >= 5 THEN
    RAISE EXCEPTION 'That''s a lot of group links for one week. Try again in a few days.';
  END IF;
  INSERT INTO public.personal_invites (token, inviter_id, email, max_uses, expires_at)
  VALUES (public.new_invite_token(), v_me, NULL, 20, now() + interval '14 days')
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.my_group_invite(BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_group_invite(BOOLEAN) TO authenticated;

-- A group link has a used_at once anyone joins with it; it can still be
-- canceled. A one-time invite that was used can't.
CREATE OR REPLACE FUNCTION public.cancel_invite(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.personal_invites SET canceled_at = now()
  WHERE id = p_id AND inviter_id = auth.uid() AND canceled_at IS NULL
    AND (max_uses IS NOT NULL OR used_at IS NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_invite(UUID) TO authenticated;

-- What the invite page may say: also whether it's a link for many people
-- and when it runs out. Never the email it's for.
CREATE OR REPLACE FUNCTION public.invite_preview(p_token TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'valid', public.invite_open(i),
    'for_email', i.email IS NOT NULL,
    'from', CASE WHEN i.inviter_id IS NULL THEN 'Melange'
                 ELSE split_part(coalesce(p.name, 'A friend'), ' ', 1) END,
    'post_id', i.post_id,
    'group', i.max_uses IS NOT NULL,
    'expires_at', i.expires_at
  )
  FROM public.personal_invites i
  LEFT JOIN public.profiles p ON p.user_id = i.inviter_id
  WHERE i.token = upper(btrim(coalesce(p_token, '')));
$$;
REVOKE ALL ON FUNCTION public.invite_preview(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_preview(TEXT) TO anon, authenticated;

-- ------------------------------------------------------------
-- 3. Who can sign up: an invite, or a yes to a recent event
-- ------------------------------------------------------------
-- The invite that lets this email (or this link) in, if any. An email that
-- said yes to an event on the web comes back as an invite from the host
-- that isn't a row in personal_invites: handle_new_user's "mark it used"
-- update then matches nothing, which is what we want (the RSVP is claimed
-- by claim_web_rsvps).
CREATE OR REPLACE FUNCTION public.usable_invite(p_email TEXT, p_token TEXT)
RETURNS public.personal_invites
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := lower(btrim(coalesce(p_email, '')));
  v_token TEXT := upper(btrim(coalesce(p_token, '')));
  v_inv   public.personal_invites;
  v_rsvp  RECORD;
BEGIN
  SELECT i.* INTO v_inv FROM public.personal_invites i
  WHERE public.invite_open(i)
    AND (
      (i.email IS NOT NULL AND i.email = v_email)
      OR (i.email IS NULL AND i.token = v_token)
    )
  ORDER BY (i.email IS NOT NULL) DESC, i.created_at
  LIMIT 1;
  IF v_inv.id IS NOT NULL OR v_email = '' THEN
    RETURN v_inv;
  END IF;

  SELECT w.id, w.created_at, e.host_id INTO v_rsvp
  FROM public.event_web_rsvps w
  JOIN public.events e ON e.id = w.event_id
  WHERE lower(w.email) = v_email
    AND NOT e.is_canceled
    AND coalesce(e.end_at, e.start_at + interval '6 hours') > now() - interval '30 days'
  ORDER BY w.created_at DESC
  LIMIT 1;
  IF FOUND THEN
    v_inv.id         := v_rsvp.id;
    v_inv.token      := '';
    v_inv.inviter_id := v_rsvp.host_id;
    v_inv.email      := v_email;
    v_inv.badge      := 'invited';
    v_inv.created_at := v_rsvp.created_at;
    v_inv.expires_at := now() + interval '1 day';
    v_inv.uses       := 0;
    v_inv.share_link := false;
  END IF;
  RETURN v_inv;
END;
$$;
REVOKE ALL ON FUNCTION public.usable_invite(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- The same check as before, with a refusal that says what to do next.
CREATE OR REPLACE FUNCTION public.join_check(p_email TEXT, p_token TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school RECORD;
  v_inv    public.personal_invites;
BEGIN
  SELECT * INTO v_school FROM public.school_for_email(p_email);
  IF v_school.kind IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'how', v_school.kind, 'school', v_school.school);
  END IF;
  v_inv := public.usable_invite(p_email, p_token);
  IF v_inv.id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'how', 'invite');
  END IF;
  IF nullif(btrim(coalesce(p_token, '')), '') IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'message',
      'That invite has been used up, canceled or has expired, or it was sent to a different email. Ask your friend for a new one.');
  END IF;
  RETURN jsonb_build_object('ok', false, 'message',
    'Right now Melange is for California students with a school email, and for anyone invited by someone on Melange.');
END;
$$;
REVOKE ALL ON FUNCTION public.join_check(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_check(TEXT, TEXT) TO anon, authenticated;

-- ------------------------------------------------------------
-- 4. One photo
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.profile_missing(p public.profiles)
RETURNS TEXT[]
LANGUAGE sql
STABLE
AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN btrim(coalesce(p.name, '')) = '' THEN 'your first name' END,
    CASE WHEN p.badge IN ('student', 'alum') AND p.school IS NULL THEN 'your school' END,
    CASE WHEN p.badge = 'alum' AND p.grad_year IS NULL THEN 'the year you graduated' END,
    CASE WHEN coalesce(p.handle, '') !~ '^[a-z0-9._]{3,20}$' THEN 'a username (3 to 20 characters)' END,
    CASE WHEN p.avatar_url IS NULL THEN 'a profile photo' END,
    CASE WHEN btrim(coalesce(p.bio, '')) = '' THEN 'a short bio' END,
    CASE WHEN cardinality(p.makes) = 0 THEN 'what you make' END,
    CASE WHEN cardinality(p.seeks) = 0 THEN 'who you''re looking for' END,
    CASE WHEN coalesce(cardinality(p.grows), 0) > 2 THEN 'at most 2 skills you want to build' END,
    CASE WHEN ('other' = ANY (p.makes) AND btrim(coalesce(p.makes_other, '')) = '')
           OR ('other' = ANY (p.seeks) AND btrim(coalesce(p.seeks_other, '')) = '')
           OR ('other' = ANY (coalesce(p.grows, '{}')) AND btrim(coalesce(p.grows_other, '')) = '')
         THEN 'a few words for Other' END,
    CASE WHEN p.scene IS NULL OR p.scene NOT IN ('sd', 'la', 'sf', 'other_ca', 'remote') THEN 'where you are' END,
    CASE WHEN p.adult_at IS NULL THEN 'confirming you''re 18 or older' END,
    CASE WHEN p.conduct_at IS NULL THEN 'agreeing to the code of conduct' END
  ], NULL);
$$;

-- A cold message: a photo of any kind and a role (was: a portfolio photo).
CREATE OR REPLACE FUNCTION public.meets_message_floor(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (COALESCE(cardinality(portfolio_urls), 0) >= 1 OR avatar_url IS NOT NULL)
     AND COALESCE(btrim(role), '') <> ''
  FROM public.profiles
  WHERE user_id = p_user_id;
$$;
REVOKE ALL ON FUNCTION public.meets_message_floor(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meets_message_floor(UUID) TO authenticated;

-- ------------------------------------------------------------
-- 5. Team posts
-- ------------------------------------------------------------
ALTER TABLE public.collab_posts
  ADD COLUMN IF NOT EXISTS internal BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN public.collab_posts.internal IS
  'A post by the Melange team for the team. Kept off Discover. Set by hand: UPDATE collab_posts SET internal = true WHERE id = ...';

-- The one there is today. Only ever turns the flag on.
UPDATE public.collab_posts SET internal = true
WHERE NOT internal AND btrim(lower(title)) = 'marketing help';

-- ------------------------------------------------------------
-- 6. Spot ids on the shared project page (was 33_project_teams.sql)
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
        'id', s.id,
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

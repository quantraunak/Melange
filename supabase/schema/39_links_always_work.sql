-- 39_links_always_work.sql: a shared link keeps letting people in.
--
-- From docs/launch-2027-01/stranger-path-audit.md, blockers 2, 3, 4 and 7.
--
-- 1. A FULL OR EXPIRED SHARE CODE STILL WORKS (blocker 2). A share invite
--    (38_open_door.sql) stops after 25 sign-ups or 30 days, but the code
--    stays on every link that was posted with it. Now, when a share_link
--    code is full or expired, usable_invite (sign-up and join_check) and
--    invite_preview use the same person's current share invite instead,
--    and make one if they have none. Only while that person is still a
--    member (not suspended). Never for a canceled code, an invite sent to
--    an email, or a group link: those stay one person's or one group's.
--    The sign-up counts against the current share invite, so the 25 and 30
--    day limits still pace a single code.
--
-- 2. EVERY PROJECT LINK CAN LET PEOPLE IN (blocker 3). get_shared_project
--    also returns invite_code: the poster's current share code. The web
--    page offers it when the link has no ?i= or a dead one.
--
-- 3. A LINK PASTED AS A CODE (blocker 4). The app sometimes fills in a code
--    made from a whole URL ("HTTPSMELANGEPSIV"). join_check now treats a
--    code starting with HTTP as no code, so the person gets the plain
--    "who can join" answer instead of "that invite has been used up".
--
-- 4. PAUSED PROJECTS (blocker 7). get_shared_project says status 'paused'
--    when a project is off (is_active false, e.g. by hide-stale-projects)
--    and not filled or finished. The web page says "Not taking people
--    right now".
--
-- Making a share invite is a write. Functions marked STABLE run in a
-- read-only transaction through the API, so current_share_invite only
-- makes one when the transaction can write. When it can't (join_check,
-- invite_preview), the old code stands in: it still says yes, and the
-- sign-up itself (handle_new_user, which can write) uses or makes the
-- current one. get_shared_project becomes VOLATILE so it can always hand
-- out a code; only the website calls it, with POST.
--
-- Same names, arguments, return types and grants as before. The JSON from
-- invite_preview and get_shared_project only gains keys (code,
-- invite_code) and one new status value. The App Store app (2.7) and 2.8
-- keep working: sign-up still asks join_check and sends the code; neither
-- app calls get_shared_project or invite_preview.
--
-- Safe to run more than once.

-- ------------------------------------------------------------
-- The share invite on someone's links right now
-- ------------------------------------------------------------
-- Their open share invite, or a new one (25 sign-ups, 30 days, as in
-- my_share_invite) when the transaction can write. An empty row for
-- someone who isn't a member, or when nothing is open and it can't write.
CREATE OR REPLACE FUNCTION public.current_share_invite(p_inviter UUID)
RETURNS public.personal_invites
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.personal_invites;
BEGIN
  IF p_inviter IS NULL OR NOT public.is_member(p_inviter) THEN
    RETURN v_row;
  END IF;
  SELECT i.* INTO v_row FROM public.personal_invites i
  WHERE i.inviter_id = p_inviter AND i.share_link AND i.email IS NULL AND public.invite_open(i)
  ORDER BY i.created_at DESC
  LIMIT 1;
  IF v_row.id IS NOT NULL OR current_setting('transaction_read_only') = 'on' THEN
    RETURN v_row;
  END IF;
  INSERT INTO public.personal_invites (token, inviter_id, email, max_uses, expires_at, share_link)
  VALUES (public.new_invite_token(), p_inviter, NULL, 25, now() + interval '30 days', true)
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.current_share_invite(UUID) FROM PUBLIC, anon, authenticated;

-- A share code that is full or expired (not canceled) whose owner is
-- still a member: the code that should be used in its place.
CREATE OR REPLACE FUNCTION public.dead_share_invite(p_token TEXT)
RETURNS public.personal_invites
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.* FROM public.personal_invites i
  WHERE i.token = upper(btrim(coalesce(p_token, '')))
    AND i.share_link AND i.email IS NULL AND i.max_uses IS NOT NULL
    AND i.canceled_at IS NULL
    AND NOT public.invite_open(i)
    AND public.is_member(i.inviter_id);
$$;
REVOKE ALL ON FUNCTION public.dead_share_invite(TEXT) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 1. Who can sign up (was 38_open_door.sql)
-- ------------------------------------------------------------
-- As before, plus: a full or expired share code lets in through its
-- owner's current share invite. VOLATILE now, because it can make one.
CREATE OR REPLACE FUNCTION public.usable_invite(p_email TEXT, p_token TEXT)
RETURNS public.personal_invites
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := lower(btrim(coalesce(p_email, '')));
  v_token TEXT := upper(btrim(coalesce(p_token, '')));
  v_inv   public.personal_invites;
  v_dead  public.personal_invites;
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
  IF v_inv.id IS NOT NULL THEN
    RETURN v_inv;
  END IF;

  IF v_token <> '' THEN
    v_dead := public.dead_share_invite(v_token);
    IF v_dead.id IS NOT NULL THEN
      v_inv := public.current_share_invite(v_dead.inviter_id);
      -- Read-only (join_check): the old code stands in. Sign-up can write,
      -- so it always gets the current one.
      IF v_inv.id IS NULL THEN
        v_inv := v_dead;
      END IF;
      RETURN v_inv;
    END IF;
  END IF;

  IF v_email = '' THEN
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

-- ------------------------------------------------------------
-- 3. A URL is not a code (was 38_open_door.sql)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_check(p_email TEXT, p_token TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token  TEXT := CASE WHEN btrim(coalesce(p_token, '')) ~* '^http' THEN NULL ELSE p_token END;
  v_school RECORD;
  v_inv    public.personal_invites;
BEGIN
  SELECT * INTO v_school FROM public.school_for_email(p_email);
  IF v_school.kind IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'how', v_school.kind, 'school', v_school.school);
  END IF;
  v_inv := public.usable_invite(p_email, v_token);
  IF v_inv.id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'how', 'invite');
  END IF;
  IF nullif(btrim(coalesce(v_token, '')), '') IS NOT NULL THEN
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
-- 1 (cont). The invite page (was 38_open_door.sql)
-- ------------------------------------------------------------
-- As before, plus: a full or expired share code reads as valid while its
-- owner is a member, with the current code (code) and its end date. NULL
-- for a code that doesn't exist, as before.
CREATE OR REPLACE FUNCTION public.invite_preview(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_i    public.personal_invites;
  v_dead public.personal_invites;
  v_live public.personal_invites;
  v_name TEXT;
BEGIN
  SELECT i.* INTO v_i FROM public.personal_invites i
  WHERE i.token = upper(btrim(coalesce(p_token, '')));
  IF v_i.id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT p.name INTO v_name FROM public.profiles p WHERE p.user_id = v_i.inviter_id;

  v_dead := public.dead_share_invite(v_i.token);
  IF v_dead.id IS NOT NULL THEN
    v_live := public.current_share_invite(v_dead.inviter_id);
  END IF;

  RETURN jsonb_build_object(
    'valid', public.invite_open(v_i) OR v_dead.id IS NOT NULL,
    'for_email', v_i.email IS NOT NULL,
    'from', CASE WHEN v_i.inviter_id IS NULL THEN 'Melange'
                 ELSE split_part(coalesce(v_name, 'A friend'), ' ', 1) END,
    'post_id', v_i.post_id,
    'group', v_i.max_uses IS NOT NULL,
    'expires_at', CASE WHEN v_dead.id IS NULL THEN v_i.expires_at
                       ELSE coalesce(v_live.expires_at, now() + interval '30 days') END,
    'code', coalesce(v_live.token, v_i.token)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.invite_preview(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_preview(TEXT) TO anon, authenticated;

-- ------------------------------------------------------------
-- 2 and 4. The shared project page (was 38_open_door.sql)
-- ------------------------------------------------------------
-- As before, plus status 'paused' and invite_code (the poster's current
-- share code, NULL if they aren't a member). VOLATILE so it can make one.
CREATE OR REPLACE FUNCTION public.get_shared_project(p_post UUID)
RETURNS JSONB
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'description', p.description,
    'cover_url', p.media_urls[1],
    'status', CASE WHEN p.finished_at IS NOT NULL THEN 'finished'
                   WHEN p.filled_at IS NOT NULL THEN 'in_progress'
                   WHEN NOT p.is_active THEN 'paused'
                   ELSE 'open' END,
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
    ), '[]'::jsonb),
    'invite_code', (public.current_share_invite(p.owner_id)).token
  )
  FROM public.collab_posts p
  LEFT JOIN public.profiles o ON o.user_id = p.owner_id
  WHERE p.id = p_post AND o.suspended_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.get_shared_project(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_project(UUID) TO anon, authenticated;

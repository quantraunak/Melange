-- 39_anyone_can_join.sql: anyone can make an account.
--
-- Until now handle_new_user refused an email that was neither a school email
-- nor holding an open invite, and join_check told the app so. Now everyone
-- gets in:
--
--   - A school email still gets the student/alum badge and its school.
--   - An invite still counts (its badge, and it's marked used), but nobody
--     needs one.
--   - Anyone else gets in with no badge.
--
-- The App Store app keeps working with no new build: its sign-up asks
-- join_check first, and for someone with no school email or invite this
-- now answers {ok: true, how: 'invite'}, so that app says "You're invited.
-- Make your account." ('invite' rather than a new word, because the app out
-- now reads anything else as a school email.)
--
-- To go back to invite-only, run 32_who_can_join.sql's handle_new_user and
-- 38_open_door.sql's join_check again.
--
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_meta   JSONB := coalesce(NEW.raw_user_meta_data, '{}'::jsonb);
  v_name   TEXT := coalesce(nullif(btrim(v_meta ->> 'name'), ''), split_part(NEW.email, '@', 1));
  v_token  TEXT := nullif(btrim(v_meta ->> 'invite'), '');
  v_want   TEXT := lower(ltrim(btrim(coalesce(v_meta ->> 'handle', '')), '@'));
  v_school RECORD;
  v_inv    public.personal_invites;
  v_badge  TEXT;
  v_sname  TEXT;
  v_year   INT;
  v_handle TEXT;
BEGIN
  SELECT * INTO v_school FROM public.school_for_email(NEW.email);
  v_inv := public.usable_invite(NEW.email, v_token);

  IF v_school.kind IS NOT NULL THEN
    v_badge := CASE WHEN v_school.kind = 'alumni' THEN 'alum' ELSE 'student' END;
    v_sname := v_school.school;
  ELSIF v_inv.id IS NOT NULL THEN
    v_badge := v_inv.badge;
    v_sname := v_inv.school;
    v_year  := v_inv.grad_year;
  END IF;
  -- Anyone else: in, with no badge (39_anyone_can_join.sql).

  IF (v_meta ->> 'grad_year') ~ '^\d{4}$' THEN
    v_year := coalesce(v_year, (v_meta ->> 'grad_year')::int);
    IF v_year NOT BETWEEN 1990 AND 2100 THEN v_year := NULL; END IF;
  END IF;

  IF v_want ~ '^[a-z0-9._]{3,20}$'
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE lower(handle) = v_want) THEN
    v_handle := v_want;
  ELSE
    v_handle := public.make_handle(v_name);
  END IF;

  INSERT INTO public.profiles (user_id, name, role, member_since, handle, badge, school, grad_year,
                               invited_by, adult_at, conduct_at)
  VALUES (
    NEW.id,
    v_name,
    coalesce(nullif(btrim(v_meta ->> 'role'), ''), 'other'),
    now(),
    v_handle,
    v_badge,
    v_sname,
    v_year,
    v_inv.inviter_id,
    CASE WHEN v_meta ->> 'adult' = 'true' THEN now() END,
    CASE WHEN v_meta ->> 'conduct' = 'true' THEN now() END
  )
  ON CONFLICT (user_id) DO NOTHING;

  IF v_inv.id IS NOT NULL THEN
    UPDATE public.personal_invites SET used_by = NEW.id, used_at = now() WHERE id = v_inv.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_check(p_email TEXT, p_token TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school RECORD;
BEGIN
  IF coalesce(btrim(p_email), '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RETURN jsonb_build_object('ok', false, 'message', 'That email doesn''t look right.');
  END IF;
  SELECT * INTO v_school FROM public.school_for_email(p_email);
  IF v_school.kind IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'how', v_school.kind, 'school', v_school.school);
  END IF;
  -- Invite or not, they're in. See the note at the top for why 'invite'.
  RETURN jsonb_build_object('ok', true, 'how', 'invite');
END;
$$;
REVOKE ALL ON FUNCTION public.join_check(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_check(TEXT, TEXT) TO anon, authenticated;

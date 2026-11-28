-- 32_who_can_join.sql: California students, alumni and invited creatives.
--
-- 1. SCHOOLS. Any college email (.edu) is a verified student. school_domains
--    names the school for a domain (g.ucla.edu -> UCLA), lists alumni
--    domains, and adds the rare school whose email isn't .edu. Edited on the
--    admin page. Where Melange is (California or remote) is the person's
--    own answer, asked on the profile.
--
-- 2. PERSONAL INVITES. Anyone on Melange can invite anyone, with no limit.
--    An invite is for one email address, or (when it's texted) a one-time
--    link. Each works once, for 7 days, and can be canceled. The admin page
--    can invite with a badge: Melange consultant, Invited by Melange, or
--    "[school] alum, [year]".
--
-- 3. WHO CAN SIGN UP. handle_new_user refuses an email that is neither a
--    school email nor holding an open invite. The app asks join_check()
--    first so people get a clear sentence instead of a database error.
--    To add an account by hand in the dashboard, invite its email on the
--    admin page first.
--
-- 4. PROFILES. What you make, who you're looking for and the skills you
--    want to build (the same 13 categories), school, graduation year,
--    badge, 18+ and code-of-conduct agreement, and profile_completed_at,
--    which complete_profile() sets once everything required is there.
--
-- 5. USERNAMES. 3 to 20 letters, numbers, periods or underscores, never
--    case sensitive. Suggested as first name + last initial ("jolea.h").
--    Once the profile is complete, it can change once every 30 days.
--
-- 6. SUSPENDED ACCOUNTS. profiles.suspended_at, set from the admin page,
--    which also bans the login and takes the person's posts down.
--
-- Everyone already on Melange stays. Those who signed up with a school
-- email get the student badge. The App Store build keeps working: its
-- sign-ups follow the new rules, and it never asks to complete a profile.
--
-- Safe to run more than once.

-- ------------------------------------------------------------
-- 1. Schools
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.school_domains (
  domain     TEXT PRIMARY KEY CHECK (domain = lower(domain) AND domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  school     TEXT NOT NULL CHECK (length(btrim(school)) BETWEEN 2 AND 80),
  kind       TEXT NOT NULL DEFAULT 'student' CHECK (kind IN ('student', 'alumni')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.school_domains ENABLE ROW LEVEL SECURITY;
-- The list of schools isn't secret; the sign-up screen shows it.
DROP POLICY IF EXISTS "Anyone reads school domains" ON public.school_domains;
CREATE POLICY "Anyone reads school domains"
  ON public.school_domains FOR SELECT TO anon, authenticated USING (true);

-- A starting list. A subdomain counts too (g.ucla.edu matches ucla.edu).
INSERT INTO public.school_domains (domain, school) VALUES
  ('berkeley.edu', 'UC Berkeley'),
  ('ucla.edu', 'UCLA'),
  ('ucsd.edu', 'UC San Diego'),
  ('uci.edu', 'UC Irvine'),
  ('ucdavis.edu', 'UC Davis'),
  ('ucsb.edu', 'UC Santa Barbara'),
  ('ucsc.edu', 'UC Santa Cruz'),
  ('ucr.edu', 'UC Riverside'),
  ('ucmerced.edu', 'UC Merced'),
  ('ucsf.edu', 'UCSF'),
  ('sdsu.edu', 'San Diego State'),
  ('sjsu.edu', 'San Jose State'),
  ('sfsu.edu', 'San Francisco State'),
  ('calpoly.edu', 'Cal Poly SLO'),
  ('cpp.edu', 'Cal Poly Pomona'),
  ('csulb.edu', 'Cal State Long Beach'),
  ('csun.edu', 'CSUN'),
  ('fullerton.edu', 'Cal State Fullerton'),
  ('calstatela.edu', 'Cal State LA'),
  ('csudh.edu', 'Cal State Dominguez Hills'),
  ('csueastbay.edu', 'Cal State East Bay'),
  ('csus.edu', 'Sacramento State'),
  ('csuchico.edu', 'Chico State'),
  ('fresnostate.edu', 'Fresno State'),
  ('csub.edu', 'CSU Bakersfield'),
  ('csumb.edu', 'CSU Monterey Bay'),
  ('csusm.edu', 'Cal State San Marcos'),
  ('csusb.edu', 'Cal State San Bernardino'),
  ('csustan.edu', 'Stanislaus State'),
  ('sonoma.edu', 'Sonoma State'),
  ('humboldt.edu', 'Cal Poly Humboldt'),
  ('csuci.edu', 'CSU Channel Islands'),
  ('usc.edu', 'USC'),
  ('stanford.edu', 'Stanford'),
  ('caltech.edu', 'Caltech'),
  ('pepperdine.edu', 'Pepperdine'),
  ('lmu.edu', 'LMU'),
  ('scu.edu', 'Santa Clara'),
  ('sandiego.edu', 'University of San Diego'),
  ('usfca.edu', 'University of San Francisco'),
  ('chapman.edu', 'Chapman'),
  ('oxy.edu', 'Occidental'),
  ('pomona.edu', 'Pomona'),
  ('cmc.edu', 'Claremont McKenna'),
  ('hmc.edu', 'Harvey Mudd'),
  ('scrippscollege.edu', 'Scripps'),
  ('pitzer.edu', 'Pitzer'),
  ('calarts.edu', 'CalArts'),
  ('artcenter.edu', 'ArtCenter'),
  ('otis.edu', 'Otis'),
  ('cca.edu', 'California College of the Arts'),
  ('pointloma.edu', 'Point Loma Nazarene'),
  ('biola.edu', 'Biola'),
  ('apu.edu', 'Azusa Pacific'),
  ('stmarys-ca.edu', 'Saint Mary''s College'),
  ('mills.edu', 'Mills'),
  ('fidm.edu', 'FIDM'),
  ('sdmesa.edu', 'San Diego Mesa College'),
  ('smc.edu', 'Santa Monica College'),
  ('pasadena.edu', 'Pasadena City College')
ON CONFLICT (domain) DO NOTHING;

-- The school for an email, longest matching domain first, so an alumni
-- subdomain (alumni.usc.edu) wins over the school's own (usc.edu). Any
-- other .edu address is a student at a school we don't have a name for
-- (school NULL): they pick or type it on the profile.
CREATE OR REPLACE FUNCTION public.school_for_email(p_email TEXT)
RETURNS TABLE (school TEXT, kind TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH h AS (SELECT lower(split_part(btrim(coalesce(p_email, '')), '@', 2)) AS host)
  SELECT school, kind FROM (
    SELECT d.school, d.kind, length(d.domain) AS rank
    FROM public.school_domains d, h
    WHERE h.host <> '' AND (h.host = d.domain OR h.host LIKE '%.' || d.domain)
    UNION ALL
    SELECT NULL, 'student', 0 FROM h WHERE h.host ~ '^([a-z0-9-]+\.)+edu$'
  ) m
  ORDER BY rank DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.school_for_email(TEXT) FROM PUBLIC;

-- ------------------------------------------------------------
-- 2. Personal invites
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.personal_invites (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The code in the link: 10 letters and numbers, no 0/O/1/I.
  token       TEXT NOT NULL UNIQUE,
  -- NULL = sent from the admin page.
  inviter_id  UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  -- NULL = a link sent by text: whoever signs up with it first.
  email       TEXT CHECK (email IS NULL OR (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  badge       TEXT NOT NULL DEFAULT 'invited' CHECK (badge IN ('invited', 'consultant', 'melange', 'alum')),
  school      TEXT CHECK (school IS NULL OR length(school) <= 80),
  grad_year   INT CHECK (grad_year IS NULL OR grad_year BETWEEN 1990 AND 2100),
  -- Part 3: an invite straight into a project.
  post_id     UUID REFERENCES public.collab_posts(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days',
  canceled_at TIMESTAMPTZ,
  used_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  used_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_personal_invites_inviter ON public.personal_invites(inviter_id);
CREATE INDEX IF NOT EXISTS idx_personal_invites_email ON public.personal_invites(email) WHERE email IS NOT NULL;
ALTER TABLE public.personal_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "See invites you sent" ON public.personal_invites;
CREATE POLICY "See invites you sent"
  ON public.personal_invites FOR SELECT TO authenticated
  USING (inviter_id = auth.uid());
-- Writes go through the functions below (and the admin page).

CREATE OR REPLACE FUNCTION public.new_invite_token()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $$
DECLARE
  v_abc TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_t   TEXT;
BEGIN
  LOOP
    v_t := '';
    FOR i IN 1..10 LOOP
      v_t := v_t || substr(v_abc, 1 + floor(random() * length(v_abc))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.personal_invites WHERE token = v_t);
  END LOOP;
  RETURN v_t;
END;
$$;

-- Whether an invite can still be used.
CREATE OR REPLACE FUNCTION public.invite_open(i public.personal_invites)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT i.used_at IS NULL AND i.canceled_at IS NULL AND i.expires_at > now();
$$;

-- Invite someone. p_email NULL makes a one-time link to text.
CREATE OR REPLACE FUNCTION public.create_invite(p_email TEXT DEFAULT NULL, p_post UUID DEFAULT NULL)
RETURNS public.personal_invites
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me    UUID := auth.uid();
  v_email TEXT := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_row   public.personal_invites;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Sign in first.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = v_me AND member_since IS NOT NULL AND suspended_at IS NULL) THEN
    RAISE EXCEPTION 'Your account can''t send invites right now.';
  END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'That email doesn''t look right.';
  END IF;
  -- An abuse brake, not a limit anyone sending to friends will meet.
  IF (SELECT count(*) FROM public.personal_invites
      WHERE inviter_id = v_me AND created_at > now() - interval '1 day') >= 100 THEN
    RAISE EXCEPTION 'That''s a lot of invites for one day. Try again tomorrow.';
  END IF;
  IF p_post IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.collab_posts WHERE id = p_post AND owner_id = v_me) THEN
    p_post := NULL;
  END IF;
  INSERT INTO public.personal_invites (token, inviter_id, email, post_id)
  VALUES (public.new_invite_token(), v_me, v_email, p_post)
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.create_invite(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invite(TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_invite(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.personal_invites SET canceled_at = now()
  WHERE id = p_id AND inviter_id = auth.uid() AND used_at IS NULL AND canceled_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_invite(UUID) TO authenticated;

-- What the invite page and the sign-up screen may know about a code:
-- who sent it and whether it still works. Never the email it's for.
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
    'post_id', i.post_id
  )
  FROM public.personal_invites i
  LEFT JOIN public.profiles p ON p.user_id = i.inviter_id
  WHERE i.token = upper(btrim(coalesce(p_token, '')));
$$;
REVOKE ALL ON FUNCTION public.invite_preview(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_preview(TEXT) TO anon, authenticated;

-- ------------------------------------------------------------
-- 3. Who can sign up
-- ------------------------------------------------------------
-- The invite that lets this email (or this link) in, if any.
CREATE OR REPLACE FUNCTION public.usable_invite(p_email TEXT, p_token TEXT)
RETURNS public.personal_invites
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.* FROM public.personal_invites i
  WHERE public.invite_open(i)
    AND (
      (i.email IS NOT NULL AND i.email = lower(btrim(coalesce(p_email, ''))))
      OR (i.email IS NULL AND i.token = upper(btrim(coalesce(p_token, ''))))
      -- An email invite's link, used with that same email.
      OR (i.email = lower(btrim(coalesce(p_email, ''))) AND i.token = upper(btrim(coalesce(p_token, ''))))
    )
  ORDER BY (i.email IS NOT NULL) DESC, i.created_at
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.usable_invite(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Asked by the sign-up screen before it creates the account.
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
      'That invite has been used, canceled or has expired, or it was sent to a different email. Ask your friend for a new one.');
  END IF;
  RETURN jsonb_build_object('ok', false, 'message',
    'Melange is for California students and recent grads. Sign up with your school email, or ask someone on Melange to invite you.');
END;
$$;
REVOKE ALL ON FUNCTION public.join_check(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_check(TEXT, TEXT) TO anon, authenticated;

-- ------------------------------------------------------------
-- 4. Profile fields
-- ------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS makes                TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS makes_other          TEXT CHECK (makes_other IS NULL OR length(makes_other) <= 40),
  ADD COLUMN IF NOT EXISTS seeks                TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS seeks_other          TEXT CHECK (seeks_other IS NULL OR length(seeks_other) <= 40),
  ADD COLUMN IF NOT EXISTS grows                TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS grows_other          TEXT CHECK (grows_other IS NULL OR length(grows_other) <= 40),
  ADD COLUMN IF NOT EXISTS school               TEXT,
  ADD COLUMN IF NOT EXISTS grad_year            INT CHECK (grad_year IS NULL OR grad_year BETWEEN 1990 AND 2100),
  ADD COLUMN IF NOT EXISTS badge                TEXT CHECK (badge IS NULL OR badge IN ('student', 'alum', 'invited', 'consultant', 'melange')),
  ADD COLUMN IF NOT EXISTS adult_at             TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS conduct_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS profile_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS handle_changed_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_at         TIMESTAMPTZ;

DO $$
DECLARE
  v_cats TEXT := 'ARRAY[''film'',''photo'',''writing'',''art'',''design'',''music'',''acting'',''dance'',''modeling'',''styling'',''marketing'',''entrepreneurship'',''other'']::text[]';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_makes_check') THEN
    EXECUTE 'ALTER TABLE public.profiles ADD CONSTRAINT profiles_makes_check CHECK (makes <@ ' || v_cats || ')';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_seeks_check') THEN
    EXECUTE 'ALTER TABLE public.profiles ADD CONSTRAINT profiles_seeks_check CHECK (seeks <@ ' || v_cats || ')';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_grows_check') THEN
    EXECUTE 'ALTER TABLE public.profiles ADD CONSTRAINT profiles_grows_check CHECK (grows <@ ' || v_cats || ' AND cardinality(grows) <= 2)';
  END IF;
END $$;

-- badge, school, profile_completed_at, handle_changed_at and suspended_at
-- are the server's: the app can't set them on its own row. (grad_year,
-- makes, seeks, grows and the agreements are the person's to set.)
CREATE OR REPLACE FUNCTION public.guard_join_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.badge := NULL;
      NEW.school := NULL;
      NEW.profile_completed_at := NULL;
      NEW.handle_changed_at := NULL;
      NEW.suspended_at := NULL;
    ELSE
      NEW.badge := OLD.badge;
      NEW.school := OLD.school;
      NEW.profile_completed_at := OLD.profile_completed_at;
      NEW.handle_changed_at := OLD.handle_changed_at;
      NEW.suspended_at := OLD.suspended_at;
      -- Usernames change through set_handle, which keeps the 30-day rule.
      NEW.handle := OLD.handle;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_join_fields ON public.profiles;
CREATE TRIGGER trg_guard_join_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_join_fields();

-- Everyone here already who signed up with a school email is a student.
UPDATE public.profiles p SET badge = s.kind_badge, school = s.school
FROM (
  SELECT u.id, f.school, CASE WHEN f.kind = 'alumni' THEN 'alum' ELSE 'student' END AS kind_badge
  FROM auth.users u, LATERAL public.school_for_email(u.email) f
) s
WHERE p.user_id = s.id AND p.badge IS NULL;

-- Current student or graduate, and which school. Only for people who
-- joined with a college email (the badge is how we know): invited
-- creatives don't have a school line. A graduate needs the year, since the
-- alum line shows for two years after it.
CREATE OR REPLACE FUNCTION public.set_school(p_school TEXT, p_graduated BOOLEAN, p_grad_year INT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school TEXT := nullif(btrim(coalesce(p_school, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND badge IN ('student', 'alum')) THEN
    RAISE EXCEPTION 'School is for people who joined with a college email.';
  END IF;
  IF v_school IS NULL OR length(v_school) > 80 THEN
    RAISE EXCEPTION 'Pick your school.';
  END IF;
  IF p_graduated AND (p_grad_year IS NULL OR p_grad_year NOT BETWEEN 1990 AND 2100) THEN
    RAISE EXCEPTION 'Add the year you graduated.';
  END IF;
  IF p_grad_year IS NOT NULL AND p_grad_year NOT BETWEEN 1990 AND 2100 THEN
    RAISE EXCEPTION 'That year doesn''t look right.';
  END IF;
  UPDATE public.profiles
  SET school = v_school,
      badge = CASE WHEN p_graduated THEN 'alum' ELSE 'student' END,
      grad_year = p_grad_year
  WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_school(TEXT, BOOLEAN, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_school(TEXT, BOOLEAN, INT) TO authenticated;

-- ------------------------------------------------------------
-- 5. Usernames
-- ------------------------------------------------------------
-- "Jolea Hutt" -> jolea.h, then jolea.h2, jolea.h3 ... Never over 20.
CREATE OR REPLACE FUNCTION public.make_handle(p_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_words TEXT[] := regexp_split_to_array(lower(btrim(coalesce(p_name, ''))), '\s+');
  v_first TEXT := left(regexp_replace(coalesce(v_words[1], ''), '[^a-z0-9]', '', 'g'), 15);
  v_last  TEXT := CASE WHEN cardinality(v_words) > 1
                       THEN left(regexp_replace(v_words[cardinality(v_words)], '[^a-z0-9]', '', 'g'), 1)
                       ELSE '' END;
  v_base  TEXT;
  v_try   TEXT;
BEGIN
  IF length(v_first) < 2 THEN v_first := 'melange'; END IF;
  v_base := v_first || CASE WHEN v_last <> '' THEN '.' || v_last ELSE '' END;
  IF length(v_base) < 3 THEN v_base := v_base || '_'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE lower(handle) = v_base) THEN
    RETURN v_base;
  END IF;
  FOR i IN 2..999 LOOP
    v_try := left(v_base, 20 - length(i::text)) || i::text;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE lower(handle) = v_try) THEN
      RETURN v_try;
    END IF;
  END LOOP;
  RETURN left(v_first, 12) || substr(md5(random()::text), 1, 6);
END;
$$;
REVOKE ALL ON FUNCTION public.make_handle(TEXT) FROM PUBLIC, anon;
-- The sign-up screen suggests one.
CREATE OR REPLACE FUNCTION public.suggest_handle(p_name TEXT)
RETURNS TEXT
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT public.make_handle(p_name); $$;
REVOKE ALL ON FUNCTION public.suggest_handle(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.suggest_handle(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_available(p_handle TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(ltrim(btrim(coalesce(p_handle, '')), '@')) ~ '^[a-z0-9._]{3,20}$'
     AND NOT EXISTS (SELECT 1 FROM public.profiles
                     WHERE lower(handle) = lower(ltrim(btrim(p_handle), '@'))
                       AND user_id IS DISTINCT FROM auth.uid());
$$;
REVOKE ALL ON FUNCTION public.handle_available(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.handle_available(TEXT) TO anon, authenticated;

-- Case-insensitive uniqueness (handles are stored lowercase already).
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_handle_lower ON public.profiles (lower(handle)) WHERE handle IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_handle(p_handle TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_h    TEXT := lower(ltrim(btrim(coalesce(p_handle, '')), '@'));
  v_prof public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT * INTO v_prof FROM public.profiles WHERE user_id = auth.uid();
  IF v_h = coalesce(v_prof.handle, '') THEN
    RETURN v_h;
  END IF;
  IF v_h !~ '^[a-z0-9._]{3,20}$' THEN
    RAISE EXCEPTION 'Usernames are 3 to 20 letters, numbers, periods or underscores.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(handle) = v_h AND user_id <> auth.uid()) THEN
    RAISE EXCEPTION 'That username is taken.';
  END IF;
  -- Free to change while setting up; after that, once every 30 days.
  IF v_prof.profile_completed_at IS NOT NULL AND v_prof.handle_changed_at > now() - interval '30 days' THEN
    RAISE EXCEPTION 'You can change your username again on %.',
      to_char(v_prof.handle_changed_at + interval '30 days', 'FMMonth FMDD');
  END IF;
  UPDATE public.profiles
  SET handle = v_h,
      handle_changed_at = CASE WHEN profile_completed_at IS NOT NULL THEN now() ELSE handle_changed_at END
  WHERE user_id = auth.uid();
  RETURN v_h;
END;
$$;
REVOKE ALL ON FUNCTION public.set_handle(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_handle(TEXT) TO authenticated;

-- ------------------------------------------------------------
-- 3 (cont). The sign-up trigger
-- ------------------------------------------------------------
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
  ELSE
    RAISE EXCEPTION 'Melange is for California students and recent grads. Sign up with your school email, or ask someone on Melange to invite you.';
  END IF;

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

-- ------------------------------------------------------------
-- 4 (cont). Finishing the profile
-- ------------------------------------------------------------
-- What's still missing, in plain words. Empty when the profile is done.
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
    CASE WHEN coalesce(cardinality(p.portfolio_urls), 0) < 1 THEN 'one more photo' END,
    CASE WHEN btrim(coalesce(p.bio, '')) = '' THEN 'a short bio' END,
    CASE WHEN cardinality(p.makes) = 0 THEN 'what you make' END,
    CASE WHEN cardinality(p.seeks) = 0 THEN 'who you''re looking for' END,
    CASE WHEN cardinality(p.grows) NOT BETWEEN 1 AND 2 THEN '1 or 2 skills you want to build' END,
    CASE WHEN ('other' = ANY (p.makes) AND btrim(coalesce(p.makes_other, '')) = '')
           OR ('other' = ANY (p.seeks) AND btrim(coalesce(p.seeks_other, '')) = '')
           OR ('other' = ANY (p.grows) AND btrim(coalesce(p.grows_other, '')) = '')
         THEN 'a few words for Other' END,
    CASE WHEN p.scene IS NULL OR p.scene NOT IN ('sd', 'la', 'sf', 'other_ca', 'remote') THEN 'where you are' END,
    CASE WHEN p.adult_at IS NULL THEN 'confirming you''re 18 or older' END,
    CASE WHEN p.conduct_at IS NULL THEN 'agreeing to the code of conduct' END
  ], NULL);
$$;

-- Called when the last step is done. Marks the profile complete, or says
-- what's missing.
CREATE OR REPLACE FUNCTION public.complete_profile()
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p    public.profiles;
  v_miss TEXT[];
BEGIN
  SELECT * INTO v_p FROM public.profiles WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  v_miss := public.profile_missing(v_p);
  IF cardinality(v_miss) = 0 AND v_p.profile_completed_at IS NULL THEN
    UPDATE public.profiles SET profile_completed_at = now() WHERE user_id = auth.uid();
  END IF;
  RETURN v_miss;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_profile() TO authenticated;

-- An account already here records its 18+ and code-of-conduct agreement
-- the first time it opens the new app.
CREATE OR REPLACE FUNCTION public.agree_to_rules()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.profiles
  SET adult_at = coalesce(adult_at, now()), conduct_at = coalesce(conduct_at, now())
  WHERE user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.agree_to_rules() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agree_to_rules() TO authenticated;

-- ------------------------------------------------------------
-- 6. Suspended accounts are not members
-- ------------------------------------------------------------
-- The admin page sets suspended_at and clears member_since, which already
-- keeps someone off Discover, out of search and unable to message.
CREATE OR REPLACE FUNCTION public.is_member(p_user UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
                 WHERE user_id = p_user AND member_since IS NOT NULL AND suspended_at IS NULL);
$$;

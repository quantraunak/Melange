-- 35_story_and_school.sql
--
-- 1. THE STORY OF A FINISHED PROJECT. collab_posts.finished_story: what the
--    team made and how, written when the project is marked finished. It
--    shows on Explore ("Made together") and on the project page.
--
-- 2. SCHOOL FOR EVERYONE. Anyone can say where they go to school (or went),
--    not only people who joined with a school email. The "Verified ...
--    student" badge still only comes from a school email; for everyone else
--    the school is just a line on their profile.
--
-- Safe to run more than once.

ALTER TABLE public.collab_posts
  ADD COLUMN IF NOT EXISTS finished_story TEXT CHECK (finished_story IS NULL OR length(finished_story) <= 2000);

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
  DELETE FROM public.project_members WHERE post_id = p_post AND status <> 'joined';
  IF NOT EXISTS (SELECT 1 FROM public.project_messages WHERE post_id = p_post AND sender_id IS NULL AND body LIKE 'This project is finished!%') THEN
    PERFORM public.project_say(p_post, 'This project is finished! Leave each other a review from the project page.');
  END IF;
END;
$$;

-- The story, set or changed by the poster after finishing.
CREATE OR REPLACE FUNCTION public.set_project_story(p_post UUID, p_story TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.collab_posts SET finished_story = nullif(btrim(coalesce(p_story, '')), '')
  WHERE id = p_post AND owner_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'That isn''t your project.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_project_story(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_project_story(UUID, TEXT) TO authenticated;

-- School: anyone may set it. Only someone verified by a school email
-- (badge student or alum) switches between current student and graduate.
CREATE OR REPLACE FUNCTION public.set_school(p_school TEXT, p_graduated BOOLEAN, p_grad_year INT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school TEXT := nullif(btrim(coalesce(p_school, '')), '');
  v_badge  TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  SELECT badge INTO v_badge FROM public.profiles WHERE user_id = auth.uid();
  IF v_school IS NOT NULL AND length(v_school) > 80 THEN
    RAISE EXCEPTION 'That school name is too long.';
  END IF;
  IF v_badge IN ('student', 'alum') AND v_school IS NULL THEN
    RAISE EXCEPTION 'Pick your school.';
  END IF;
  IF v_school IS NOT NULL AND p_graduated AND (p_grad_year IS NULL OR p_grad_year NOT BETWEEN 1990 AND 2100) THEN
    RAISE EXCEPTION 'Add the year you graduated.';
  END IF;
  IF p_grad_year IS NOT NULL AND p_grad_year NOT BETWEEN 1990 AND 2100 THEN
    RAISE EXCEPTION 'That year doesn''t look right.';
  END IF;
  UPDATE public.profiles
  SET school = v_school,
      badge = CASE WHEN badge IN ('student', 'alum') THEN (CASE WHEN p_graduated THEN 'alum' ELSE 'student' END) ELSE badge END,
      grad_year = p_grad_year
  WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_school(TEXT, BOOLEAN, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_school(TEXT, BOOLEAN, INT) TO authenticated;

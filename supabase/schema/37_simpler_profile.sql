-- 37_simpler_profile.sql: "Skills I want to build" is optional.
--
-- Profile setup is shorter: what you make and who you're looking for are on
-- one screen, and the skills-to-build and links screens are gone (both can
-- still be filled in on Edit profile). So a profile is complete without
-- skills to build. Everything else profile_missing asks for is unchanged.
--
-- The App Store app still asks for 1 or 2 skills during setup, which keeps
-- working. The new app works before this is run too: if the database still
-- asks for skills, it shows that one screen at the end.
--
-- Safe to run more than once.
--
-- Superseded by 38_open_door.sql, which makes the same change and also
-- drops the second photo. Don't run this after 38.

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

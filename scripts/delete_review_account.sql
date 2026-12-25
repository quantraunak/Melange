-- delete_review_account.sql: delete the App Store review login
-- (review@melange.app) and everything of its: profile, posts, Explore posts,
-- swipes, chats and hearts (every table cascades from the auth user).
--
-- One-off, not a migration. Paste into the Supabase SQL editor in two steps:
--
--   STEP 1 (look): run only the SELECT. It should show one row,
--   review@melange.app. If it shows nothing, the account is already gone.
--
--   STEP 2 (delete): run the BEGIN ... COMMIT block.
--
-- Before the next App Store submission: Apple asks for a login it can sign
-- in with. Make a new one then (sign up in the app with an email you
-- control) and put it in App Store Connect under App Review Information.
--
-- Running it twice is safe: the second time it finds nobody.

-- ---------------------------------------------------------------- STEP 1
SELECT u.id, u.email, p.name, u.created_at,
       (SELECT count(*) FROM public.collab_posts c WHERE c.owner_id = u.id) AS posts
FROM auth.users u
LEFT JOIN public.profiles p ON p.user_id = u.id
WHERE lower(u.email) = 'review@melange.app';

-- ---------------------------------------------------------------- STEP 2
BEGIN;
DELETE FROM auth.users WHERE lower(email) = 'review@melange.app';
COMMIT;

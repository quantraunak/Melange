# Release next: what's left for the big update

Every code change is in `main` and the website is live. Phones and the
database don't change on merge, so the steps below are still needed. Do them
in this order: the new app needs the database first.

## 1. Check the database (changes nothing)

```bash
bash scripts/apply-schema.sh scripts/check_updates.sql
```

Each `false` is a step still to do. Skip anything already `true`, except
32, which needs one more run for the new wording ("Melange is for California
artists").

## 2. Database updates, in this order

If `pg_cron on` is false, turn on pg_cron first (Dashboard > Database >
Extensions). 33 schedules the daily job that hides stale projects.

```bash
bash scripts/apply-schema.sh supabase/schema/32_who_can_join.sql
bash scripts/apply-schema.sh supabase/schema/33_project_teams.sql
bash scripts/apply-schema.sh supabase/schema/34_archive_posts.sql
bash scripts/apply-schema.sh supabase/schema/35_story_and_school.sql
bash scripts/apply-schema.sh supabase/schema/36_group_invite_links.sql
bash scripts/apply-schema.sh supabase/schema/38_open_door.sql
```

36 is new: group invite links (one link, up to N sign-ups) made on the admin
page's Invites tab. The admin page's "Make group link" fails until it's run.

37 (skills to build optional) is folded into 38: run 38 instead, and don't
run 37 after 38, or the second profile photo is required again.

38 is new (open the door): shared links carry the sharer's invite, members
can make group links, an email that said yes to an event on the web can sign
up, one profile photo is enough, and team posts can be kept off Discover
(collab_posts.internal). Run it before the new build ships: the new app's
group link card stays hidden and share links go out without an invite until
it's run. The App Store app keeps working either way.

Before the new build, check that `/.well-known/apple-app-site-association` on the live
site returns JSON (it ships with the website on merge). The new build needs
it for links to open the app.

Every file can be run again safely. They keep the App Store app that's out
now working.

## 3. Push notifications

```bash
set -a; . ./.env.local; set +a
npx supabase functions deploy send-push --project-ref thkwuhxsattnmsdfozzq --no-verify-jwt
```

`--no-verify-jwt` is required. Without it Supabase rejects the calls from the
database triggers and every push stops (see docs/PUSH_SETUP.md). Only needed
when `supabase/functions/send-push` changed since the last deploy.

## 4. Password reset email (fixes "link has expired")

School email systems open every link in an email to scan it, which uses up
the one-time reset link before the person taps it. The new email has a
6-digit code too, and its link opens a page that waits for a tap.

1. Dashboard > Authentication > Email Templates > **Reset Password**:
   subject `Your Melange password code`, body = everything in
   `supabase/templates/recovery.html`. Save.
2. Dashboard > Authentication > Providers > Email (or Sign In / Providers):
   **Email OTP expiration** = `86400` (24 hours; the email says so).

The website already handles both (live on merge). The code box in the app
arrives with the next build.

## 5. Old posts (only if not done already)

Run STEP 1 of `scripts/cleanup_old_posts.sql` and send Jolea the list.
Run STEP 2 only after her yes. It archives the posts; nothing is deleted.

## 6. New App Store build

```bash
cd mobile && npm install && cd ..
node scripts/asc.mjs versions          # the live version
# set "version" in mobile/app.json one higher than the live one (2.3 -> 2.4)
node scripts/asc.mjs ensure-version 2.4
bash scripts/build-ios.sh
```

Apple won't take a new build under a version that's already on the App
Store, so the version goes up every release. Once the build shows up in App
Store Connect: `node scripts/asc.mjs attach-build 2.4 <build>`, then
`whatsnew`, then `submit 2.4`.

## Later

Apple wants apps built with the iOS 27 SDK (Xcode 27) from April 2027. That
means upgrading Expo before then.

Delete this file once everything is done.

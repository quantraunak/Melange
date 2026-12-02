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
```

Every file can be run again safely. They keep the App Store app that's out
now working.

## 3. Push notifications

```bash
npx supabase functions deploy send-push
```

Adds the `project_notice` push (team invites, picks, project chat).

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
bash scripts/build-ios.sh
```

New packages since the last build: `react-native-qrcode-svg` and
`expo-clipboard`. Then submit the build for review in App Store Connect.

## Later

Apple wants apps built with the iOS 27 SDK (Xcode 27) from April 2027. That
means upgrading Expo before then.

Delete this file once everything is done.

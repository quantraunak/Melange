import type { Metadata } from "next";
import Link from "next/link";

import CopyCode from "../../components/CopyCode";
import GetAppWithCode from "../../components/GetAppWithCode";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { getInvitePreview } from "../../lib/publicData";
import { IOS_LIVE, WEB_APP_PATH } from "../../lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "You're invited to Melange",
  description: "A friend invited you to Melange, where California creatives find people to make things with.",
  // Invites are personal; keep them out of search.
  robots: { index: false, follow: false },
};

function clean(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

/**
 * Where an invite link lands. It says who sent it and how to use it. The
 * code goes into sign-up (the app's "Invite link or code" box, or the
 * website's), and the database checks it there; opening this page never
 * signs anyone up.
 */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const token = clean((await params).token);
  const invite = token ? await getInvitePreview(token) : null;
  // Until 38_open_door.sql, invite_preview doesn't say; one-time is the old default.
  const group = !!invite?.group;
  const until = invite?.expires_at
    ? new Date(invite.expires_at).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/Los_Angeles" })
    : null;

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper text-ink">
      <SiteHeader />
      <section className="mx-auto max-w-2xl px-4 py-14 sm:px-6 sm:py-20">
        {invite?.valid ? (
          <>
            <p className="melange-label">You&apos;re invited</p>
            <h1 className="mt-3 font-display text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              {invite.from && invite.from !== "Melange" ? `${invite.from} invited you to Melange` : "You're invited to Melange"}
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-muted-ink">
              Melange is where California creatives find people to make things with: shoots, films, music,
              zines and more.
            </p>
            <ol className="mt-8 list-decimal space-y-3 pl-6 text-lg leading-relaxed">
              <li>{IOS_LIVE ? "Get the app, or sign up on the website." : "Sign up on the website."}</li>
              <li>
                {invite.for_email
                  ? "Sign up with the email address this invite was sent to."
                  : group
                    ? "Sign up with any email, and paste this code in the “Invite link or code” box."
                    : "Paste this code in the “Invite link or code” box when you sign up. It works once."}
              </li>
              <li>Students: you can use your school email instead, no code needed.</li>
            </ol>
            <div className="mt-6">
              <CopyCode code={token} />
            </div>
            <div className="mt-8">
              <GetAppWithCode code={token} />
            </div>
            <p className="mt-6 text-sm text-muted-ink">
              {group
                ? `This link is for a group of friends${until ? ` and works until ${until}` : ""}.`
                : until
                  ? `This invite works until ${until}.`
                  : "This invite lasts 7 days."}
            </p>
          </>
        ) : (
          <>
            <h1 className="font-display text-5xl font-semibold leading-[1.05] tracking-tight">
              This invite doesn&apos;t work any more
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-muted-ink">
              It was used up, canceled, or it expired. Ask your friend to send you a new one. Students can always
              sign up with their school email.
            </p>
            <div className="mt-8">
              <Link
                href={WEB_APP_PATH}
                className="inline-flex items-center justify-center rounded-lg border border-rule px-6 py-3 text-base font-semibold"
              >
                Sign up with your school email
              </Link>
            </div>
          </>
        )}
      </section>
      <SiteFooter />
    </main>
  );
}

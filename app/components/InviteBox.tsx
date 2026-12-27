import { getInvitePreview, inviteParam } from "../lib/publicData";
import GetAppWithCode from "./GetAppWithCode";

/**
 * On a shared project, profile, event or story page opened from a link with
 * ?i=CODE: the person who shared it invited you, and here's how to get in.
 * Nothing when the code doesn't work (canceled, or used up or expired before
 * 39_links_always_work.sql): the page then reads as it does for anyone. The
 * project page passes the poster's own code when the link's doesn't work.
 */
export default async function InviteBox({
  token,
  className = "",
  copy,
  appLink,
}: {
  token: string | null;
  className?: string;
  /** What "Get the app" copies, when it's more than the code (a spot link). */
  copy?: string;
  appLink?: string;
}) {
  const invite = token ? await getInvitePreview(token) : null;
  if (!token || !invite?.valid || invite.for_email) return null;
  // A full or expired share code still works and points to the sharer's
  // current one (39_links_always_work.sql); show that one.
  const code = inviteParam(invite.code) ?? token;
  return (
    <section className={`border-l-2 border-ink py-1 pl-5 ${className}`}>
      <p className="melange-label">You&apos;re invited</p>
      <h2 className="mt-2 font-display text-2xl font-semibold leading-tight">
        {invite.from && invite.from !== "Melange" ? `${invite.from} invited you to Melange` : "You're invited to Melange"}
      </h2>
      <p className="mt-2 leading-relaxed text-muted-ink">
        Sign up with any email and this code. Melange is where California creatives find people to make things
        with.
      </p>
      <p className="mt-4 melange-label">Your invite code</p>
      <p className="mt-1 select-all font-mono text-3xl font-semibold tracking-[0.12em]">{code}</p>
      <p className="mt-1 text-sm text-muted-ink">
        You&apos;ll enter this when you sign up in the app. Or sign up on the website first, then sign in on your phone.
      </p>
      <div className="mt-5">
        <GetAppWithCode code={code} copy={copy} appLink={appLink} />
      </div>
    </section>
  );
}

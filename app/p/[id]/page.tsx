import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { RemoteImg, SiteFooter, SiteHeader } from "../../components/SiteChrome";
import InviteBox from "../../components/InviteBox";
import { getInvitePreview, getSharedProject, inviteParam } from "../../lib/publicData";
import GetAppWithCode from "../../components/GetAppWithCode";
import { APP_STORE_URL, IOS_LIVE, SITE, WEB_APP_PATH } from "../../lib/site";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getSharedProject((await params).id);
  if (!p) return { title: "Not found" };
  return {
    title: p.title,
    description: p.description ?? "A project on Melange.",
    robots: { index: false, follow: true },
    openGraph: { title: p.title, description: p.description ?? undefined, ...(p.cover_url ? { images: [{ url: p.cover_url }] } : {}) },
  };
}

/**
 * The first code that works for anyone (not one sent to an email), as the
 * invite page says to use it now. null when none does.
 */
async function workingCode(codes: (string | null)[]): Promise<string | null> {
  for (const c of codes) {
    if (!c) continue;
    const invite = await getInvitePreview(c);
    if (invite?.valid && !invite.for_email) return inviteParam(invite.code) ?? c;
  }
  return null;
}

/**
 * A shared project link. It shows the project, the team and the open spots.
 * Tapping a spot is the next step: the app asks for it once they're in
 * (?spot= rides along on the link it copies or opens). Opening it never adds
 * anyone: the poster still picks who joins.
 */
export default async function SharedProjectPage({ params, searchParams }: Props) {
  const p = await getSharedProject((await params).id);
  if (!p) notFound();
  // The link's ?i=: the invite of whoever shared it (38_open_door.sql). With
  // none, or one that doesn't work, the poster's own share code
  // (invite_code, 39_links_always_work.sql), so the link still lets people in.
  const token = await workingCode([inviteParam((await searchParams)?.i), inviteParam(p.invite_code ?? undefined)]);
  const invited = !!token;
  const total = p.slots.reduce((n, s) => n + s.count, 0);
  const filled = p.slots.reduce((n, s) => n + Math.min(s.count, s.filled), 0);
  const open = p.slots.filter((s) => s.filled < s.count);
  // The spot they tapped (?spot=). Copied with the invite for the app to
  // pick up at sign-up, or opened straight in the app if they have it.
  const spotId = (await searchParams)?.spot;
  const spot = open.find((s) => s.id && s.id === spotId) ?? null;
  const spotLink = spot
    ? `${SITE.url}/p/${p.id}?${new URLSearchParams({ ...(token ? { i: token } : {}), spot: spot.id as string })}`
    : undefined;
  const appLink = spot ? `melange://post/${p.id}?spot=${spot.id}` : undefined;

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper text-ink">
      <SiteHeader />
      <article className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        {p.cover_url ? (
          <div className="aspect-[4/3] w-full overflow-hidden rounded-sm bg-stone-200">
            <RemoteImg src={p.cover_url} alt={p.title} eager className="h-full w-full object-cover" />
          </div>
        ) : null}
        <p className="melange-label mt-6">
          {p.status === "finished"
            ? "Finished project"
            : p.status === "in_progress"
              ? "In progress"
              : p.status === "paused"
                ? "Not taking people right now"
                : "Open project"}
        </p>
        <h1 className="mt-2 break-words font-display text-4xl font-semibold leading-tight sm:text-5xl">{p.title}</h1>
        {p.description ? <p className="mt-4 whitespace-pre-line text-lg leading-relaxed">{p.description}</p> : null}

        <section className="mt-8 space-y-2">
          <h2 className="font-display text-2xl font-semibold">The team</h2>
          {total ? (
            <p className="text-muted-ink">
              {open.length
                ? `${filled} of ${total} spots filled: still need ${open.map((s) => `${s.count - s.filled} ${s.label}`).join(", ")}`
                : `All ${total} spots filled`}
            </p>
          ) : null}
          <ul className="space-y-1">
            <li>{p.owner.name ?? "Someone"} · posted it</li>
            {p.team.map((m, i) => (
              <li key={i}>{m.name ?? "Someone"}</li>
            ))}
          </ul>
        </section>

        {p.status === "open" ? (
          <section id="spot" className="mt-10 scroll-mt-6 border-t border-rule pt-8">
            <h2 className="font-display text-2xl font-semibold">Want a spot?</h2>
            <p className="mt-2 leading-relaxed text-muted-ink">
              {open.some((s) => s.id) ? "Tap the one you want. " : "Open this project on Melange and ask to join. "}
              {p.owner.name ?? "The poster"} picks who joins.
              {invited
                ? ""
                : " Students sign up with their school email; anyone else needs an invite from someone on Melange."}
            </p>
            {open.some((s) => s.id) ? (
              <ul className="mt-5 flex flex-col gap-2">
                {open.map((s) =>
                  s.id ? (
                    <li key={s.id}>
                      <Link
                        href={`/p/${p.id}?${new URLSearchParams({ ...(token ? { i: token } : {}), spot: s.id })}#spot`}
                        scroll={false}
                        aria-current={spot?.id === s.id ? "true" : undefined}
                        className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 font-semibold ${
                          spot?.id === s.id ? "border-ink bg-ink text-paper" : "border-rule hover:border-ink"
                        }`}
                      >
                        <span className="min-w-0 truncate">{s.label}</span>
                        <span className="shrink-0 text-sm font-medium">
                          {spot?.id === s.id ? "Your pick" : `${s.count - s.filled} open`}
                        </span>
                      </Link>
                    </li>
                  ) : null
                )}
              </ul>
            ) : null}
            {spot ? (
              <p className="mt-5 leading-relaxed">
                Get Melange and sign up: we&apos;ll ask {p.owner.name ?? "the poster"} for the {spot.label} spot for you.
              </p>
            ) : null}
            {invited ? (
              <InviteBox token={token} className="mt-6" copy={spotLink} appLink={appLink} />
            ) : spot ? (
              <div className="mt-6">
                <GetAppWithCode code={null} copy={spotLink} appLink={appLink} />
              </div>
            ) : (
              <div className="mt-6 flex flex-wrap gap-3">
                {IOS_LIVE ? (
                  <a href={APP_STORE_URL} className="melange-btn-primary inline-flex items-center rounded-lg px-6 py-3 font-semibold text-white">
                    Get the app
                  </a>
                ) : null}
                <Link href={WEB_APP_PATH} className="inline-flex items-center rounded-lg border border-rule px-6 py-3 font-semibold">
                  Open Melange on the web
                </Link>
              </div>
            )}
          </section>
        ) : invited ? (
          <InviteBox token={token} className="mt-10" />
        ) : null}
      </article>
      <SiteFooter />
    </main>
  );
}

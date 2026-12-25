import type { Metadata } from "next";
import Link from "next/link";

import WaitlistForm from "./components/WaitlistForm";
import { RemoteImg, SiteFooter, SiteHeader } from "./components/SiteChrome";
import { getSharedProject, type SharedProject } from "./lib/publicData";
import { APP_STORE_URL, IOS_LIVE, SITE, SUPPORT_PATH } from "./lib/site";
import { FEATURED_PROJECT_IDS } from "./lib/featured";

export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: "Melange: post a shoot, fill the open spots" },
  description: SITE.description,
  openGraph: {
    title: "Melange",
    description: SITE.tagline,
    url: SITE.url,
    siteName: "Melange",
    type: "website",
  },
};

/** The one filled button on the page. */
function GetAppCta() {
  const cls =
    "melange-btn-primary inline-flex w-full items-center justify-center rounded-lg px-6 py-3 text-base font-semibold text-white sm:w-auto";
  return IOS_LIVE ? (
    <a href={APP_STORE_URL} className={cls}>
      Get the app
    </a>
  ) : (
    <span className={`${cls} opacity-70`}>iPhone app coming soon</span>
  );
}

/** A hairline-topped section with a small-caps label in the margin on wide screens. */
function Section({ id, label, children }: { id?: string; label: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-rule">
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 px-4 py-14 sm:px-6 sm:py-20 md:grid-cols-[10rem_1fr] md:gap-10">
        <p className="melange-label pt-1">{label}</p>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

/** Projects we picked by hand that still have a spot open. Real posts only. */
async function openProjects(): Promise<SharedProject[]> {
  const all = await Promise.all(FEATURED_PROJECT_IDS.map((id) => getSharedProject(id)));
  return all.filter(
    (p): p is SharedProject => !!p && p.status === "open" && p.slots.some((s) => s.filled < s.count),
  );
}

function OpenSpot({ p }: { p: SharedProject }) {
  const open = p.slots.filter((s) => s.filled < s.count);
  return (
    <li>
      <Link href={`/p/${p.id}`} className="group grid grid-cols-[5rem_1fr] gap-4 py-5 sm:grid-cols-[7rem_1fr]">
        <div className="aspect-square overflow-hidden rounded-sm bg-stone-200">
          {p.cover_url ? <RemoteImg src={p.cover_url} alt={p.title} className="h-full w-full object-cover" /> : null}
        </div>
        <div className="min-w-0">
          <p className="font-display text-xl font-semibold leading-tight group-hover:underline sm:text-2xl">{p.title}</p>
          <p className="mt-1 text-sm text-muted-ink">Posted by {p.owner.name ?? "a member"}</p>
          <p className="mt-2 text-sm">
            Needs {open.map((s) => `${s.count - s.filled} ${s.label}`).join(", ")}
          </p>
        </div>
      </Link>
    </li>
  );
}

export default async function MarketingHome() {
  const projects = await openProjects();

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper text-ink">
      <SiteHeader landing />

      <section>
        <div className="mx-auto max-w-5xl px-4 pb-16 pt-12 sm:px-6 sm:pt-20">
          <p className="melange-label">Los Angeles · San Diego · Bay Area</p>

          <h1 className="mt-5 max-w-3xl font-display text-[2.6rem] font-semibold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
            Post a shoot. List who you need. Send one link.
          </h1>

          <p className="mt-7 max-w-xl text-lg leading-relaxed text-muted-ink">
            Melange is a free iPhone app for photographers, models, stylists, makeup artists and
            filmmakers in California. Put up what you&apos;re making and the spots that are open.
            People ask for a spot, you choose who&apos;s in, and everyone on it gets credit on their
            profile when it&apos;s done.
          </p>

          <div className="mt-9 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
            <GetAppCta />
            <Link
              href={SUPPORT_PATH}
              className="text-sm font-medium text-ink underline decoration-rule underline-offset-4 hover:decoration-ink"
            >
              Have a shoot coming up? We&apos;ll help you post it
            </Link>
          </div>

          <p className="mt-6 text-sm text-muted-ink">
            Sign up with your school email, or open a link someone on Melange sent you.
          </p>
        </div>
      </section>

      {projects.length ? (
        <Section id="spots" label="Open spots">
          <ul className="divide-y divide-rule border-y border-rule">
            {projects.map((p) => (
              <OpenSpot key={p.id} p={p} />
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted-ink">Tap one to see the shoot and ask for the spot.</p>
        </Section>
      ) : null}

      <Section id="how" label="How it works">
        <div className="max-w-2xl space-y-4 text-lg leading-relaxed">
          <p>
            A photographer posts a shoot for Saturday in Echo Park and adds two spots: a model and a
            stylist. They send the link to a group chat, or put it in their story.
          </p>
          <p className="text-muted-ink">
            Anyone who opens it sees the shoot and what&apos;s still open, and taps the spot they
            want. The app sends the ask once they&apos;ve signed up. The photographer picks who joins. After the shoot they post the photos
            and tag the team, and it shows up on everyone&apos;s profile.
          </p>
          <p className="text-muted-ink">
            No shoot of your own yet? Make a profile with your work, and look through what people
            near you are putting together.
          </p>
        </div>
      </Section>

      <Section id="safety" label="Safety">
        <ul className="max-w-2xl space-y-3 leading-relaxed text-muted-ink">
          <li>The person who posts a shoot decides who joins it. Nobody is added on their own.</li>
          <li>You can block or report any person, post or message. A person reads every report.</li>
          <li>Every account is 18+, and you can delete yours and everything in it from the app.</li>
        </ul>
        <p className="mt-6 leading-relaxed text-muted-ink">
          Questions or worries:{" "}
          <Link className="font-medium text-action underline underline-offset-4" href={SUPPORT_PATH}>
            write to us
          </Link>
          .
        </p>
      </Section>

      <Section id="updates" label="Updates">
        <h2 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">
          Not in California?
        </h2>
        <p className="mt-4 max-w-xl leading-relaxed text-muted-ink">
          Leave your email and where you are, and we&apos;ll write when Melange opens near you.
        </p>
        <div className="mt-8 max-w-2xl">
          <WaitlistForm />
        </div>
      </Section>

      <SiteFooter />
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Anton, IBM_Plex_Mono } from "next/font/google";

import WaitlistForm from "./components/WaitlistForm";
import { RemoteImg } from "./components/SiteChrome";
import { getSharedProject, type SharedProject } from "./lib/publicData";
import { APP_STORE_URL, IOS_LIVE, SITE, SUPPORT_PATH, WEB_APP_PATH } from "./lib/site";
import { FEATURED_PROJECT_IDS } from "./lib/featured";

// The home page has its own look: a film call sheet. Poster type for the
// wordmark, mono for everything else, Melange paper, indigo for the action and for what's open.
const poster = Anton({ subsets: ["latin"], weight: "400", variable: "--font-poster" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-callsheet" });

export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: "Melange: post a shoot, fill the open spots" },
  description: SITE.description,
  openGraph: { title: "Melange", description: SITE.tagline, url: SITE.url, siteName: "Melange", type: "website" },
};

const PAPER = "bg-[#fafaf7]";
const INK = "text-[#1b1813]";
const RULE = "border-[#1b1813]";
const OPEN = "text-[#4338ca]";
const pill =
  "inline-flex items-center justify-center rounded-full border border-[#1b1813] px-5 py-2.5 text-[0.8rem] uppercase tracking-[0.08em] transition";

function AppPill({ filled = false }: { filled?: boolean }) {
  const cls = `${pill} ${filled ? "bg-[#4338ca] border-[#4338ca] text-white hover:bg-[#3730a3] hover:border-[#3730a3]" : "hover:bg-[#1b1813] hover:text-[#fafaf7]"}`;
  return IOS_LIVE ? (
    <a href={APP_STORE_URL} className={cls}>
      Get the app
    </a>
  ) : (
    <span className={`${cls} opacity-60`}>iPhone app soon</span>
  );
}

/** Projects picked by hand that still have a spot open. Real posts only. */
async function openProjects(): Promise<SharedProject[]> {
  const all = await Promise.all(FEATURED_PROJECT_IDS.map((id) => getSharedProject(id)));
  return all.filter(
    (p): p is SharedProject => !!p && p.status === "open" && p.slots.some((s) => s.filled < s.count),
  );
}

type Row = { role: string; status: "open" | "filled" | "posted" };

/** One shoot, set like the call sheet a crew gets the night before. */
function CallSheet({
  title,
  lines,
  rows,
  href,
  photo,
  stamp,
}: {
  title: string;
  lines: [string, string][];
  rows: Row[];
  href?: string;
  photo?: string | null;
  stamp: string;
}) {
  const body = (
    <div className={`border ${RULE} bg-[#ffffff]`}>
      <div className={`flex items-center justify-between border-b ${RULE} px-4 py-2 text-[0.7rem] uppercase tracking-[0.14em]`}>
        <span>Call sheet</span>
        <span>{stamp}</span>
      </div>
      <div className={`grid grid-cols-1 ${photo ? "sm:grid-cols-[1fr_12rem]" : ""}`}>
        <div className="p-4 sm:p-6">
          <p className="font-[family-name:var(--font-poster)] text-3xl uppercase leading-none sm:text-4xl">{title}</p>
          <dl className="mt-5 grid grid-cols-[6.5rem_1fr] gap-y-1 text-sm">
            {lines.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="uppercase tracking-[0.1em] text-[#1b1813]/55">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <table className="mt-6 w-full border-collapse text-sm">
            <thead>
              <tr className={`border-y ${RULE} text-left text-[0.7rem] uppercase tracking-[0.14em]`}>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 text-right font-medium">Spot</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-dashed border-[#1b1813]/30">
                  <td className="py-2">{r.role}</td>
                  <td className={`py-2 text-right uppercase tracking-[0.08em] ${r.status === "open" ? `${OPEN} font-semibold` : "text-[#1b1813]/50"}`}>
                    {r.status === "open" ? "Open" : r.status === "filled" ? "Filled" : "Posted it"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {photo ? (
          <div className={`border-t ${RULE} sm:border-l sm:border-t-0`}>
            <RemoteImg src={photo} alt={title} className="h-full w-full object-cover" />
          </div>
        ) : null}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block transition hover:-translate-y-0.5">
      {body}
    </Link>
  ) : (
    body
  );
}

function projectSheet(p: SharedProject) {
  const rows: Row[] = [{ role: `${p.owner.name ?? "Poster"}`, status: "posted" }];
  for (const s of p.slots) {
    for (let i = 0; i < s.count; i++) rows.push({ role: s.label, status: i < s.filled ? "filled" : "open" });
  }
  return (
    <CallSheet
      key={p.id}
      title={p.title}
      lines={p.description ? [["Notes", p.description.slice(0, 140)]] : []}
      rows={rows}
      href={`/p/${p.id}`}
      photo={p.cover_url}
      stamp="Open now"
    />
  );
}

export default async function MarketingHome() {
  const projects = await openProjects();

  return (
    <main
      className={`${poster.variable} ${mono.variable} min-h-screen overflow-x-hidden ${PAPER} ${INK} font-[family-name:var(--font-callsheet)]`}
    >
      {/* Top bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-8">
        <div className="hidden gap-2 sm:flex">
          <a href="#how" className={`${pill} hover:bg-[#1b1813] hover:text-[#fafaf7]`}>How it works</a>
          <a href="#safety" className={`${pill} hover:bg-[#1b1813] hover:text-[#fafaf7]`}>Safety</a>
        </div>
        <span className="font-[family-name:var(--font-poster)] text-2xl uppercase sm:hidden">Melange</span>
        <div className="flex gap-2">
          <Link href="/join" className={`${pill} hidden hover:bg-[#1b1813] hover:text-[#fafaf7] min-[420px]:inline-flex`}>
            Have a code?
          </Link>
          <Link href={WEB_APP_PATH} className={`${pill} hover:bg-[#1b1813] hover:text-[#fafaf7]`}>
            Sign in
          </Link>
        </div>
      </header>

      {/* Wordmark */}
      <section className="mx-auto max-w-6xl px-4 sm:px-8">
        {/* Sized in container units so the word always spans exactly the column width. */}
        <div className="@container">
          <h1 className="select-none whitespace-nowrap font-[family-name:var(--font-poster)] text-[29cqw] uppercase leading-[0.8] tracking-[-0.01em]">
            Melange
          </h1>
        </div>
        <div className={`mt-6 grid grid-cols-1 gap-6 border-t ${RULE} pt-6 md:grid-cols-[1fr_auto] md:items-end`}>
          <div>
            <p className="text-lg font-medium uppercase tracking-[0.04em] sm:text-2xl">
              Post a shoot. List who you need. Send one link.
            </p>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#1b1813]/75">
              A free iPhone app for photographers, models, stylists, makeup artists and filmmakers in
              California. People tap the spot they want, you pick who&apos;s in, and everyone on it gets
              credit when the photos are out.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <AppPill filled />
            <Link href={SUPPORT_PATH} className={`${pill} hover:bg-[#1b1813] hover:text-[#fafaf7]`}>
              Have a shoot? We&apos;ll help post it
            </Link>
          </div>
        </div>
        <p className="mt-6 text-[0.7rem] uppercase tracking-[0.14em] text-[#1b1813]/55">
          Los Angeles / San Diego / Bay Area · Sign up with a school email or a friend&apos;s link
        </p>
      </section>

      {/* Open spots, or what a link looks like */}
      <section id="spots" className="mx-auto mt-16 max-w-6xl px-4 sm:mt-24 sm:px-8">
        <p className="text-[0.7rem] uppercase tracking-[0.14em]">
          {projects.length ? "Open spots this week" : "What you send"}
        </p>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {projects.length ? (
            projects.map(projectSheet)
          ) : (
            <>
              <CallSheet
                title="Editorial, natural light"
                stamp="Example"
                lines={[
                  ["Day", "Saturday, call 4:30pm"],
                  ["Where", "Echo Park, sent once you're in"],
                  ["Pay", "TFP, everyone gets the photos"],
                ]}
                rows={[
                  { role: "Photographer", status: "posted" },
                  { role: "Model", status: "open" },
                  { role: "Stylist", status: "open" },
                  { role: "Makeup", status: "filled" },
                ]}
              />
              <div className="flex flex-col justify-end text-sm leading-relaxed">
                <p className="max-w-md">
                  Every shoot on Melange has a link like this. Put it in a group chat or your story.
                  Whoever opens it sees what&apos;s still open and taps a spot. The app sends the ask
                  once they&apos;re signed up, and nobody joins unless you say yes.
                </p>
                <p className={`mt-4 max-w-md ${OPEN}`}>
                  Open spots from real shoots go here as people post them.
                </p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className={`mx-auto mt-20 max-w-6xl scroll-mt-6 px-4 sm:mt-28 sm:px-8`}>
        <div className={`grid grid-cols-1 border-t ${RULE} md:grid-cols-3`}>
          {[
            ["01 / Post it", "Say what you're shooting, when, and which spots are open. Model, stylist, MUA, second shooter, crew."],
            ["02 / Send it", "One link. People who open it see the shoot and ask for a spot. You choose who's in."],
            ["03 / Credit it", "After the shoot, post the photos and tag the team. It shows on everyone's profile."],
          ].map(([h, b], i) => (
            <div key={h} className={`py-6 md:px-6 ${i ? `border-t md:border-l md:border-t-0 ${RULE}` : "md:pl-0"}`}>
              <p className="font-[family-name:var(--font-poster)] text-3xl uppercase">{h}</p>
              <p className="mt-3 text-sm leading-relaxed text-[#1b1813]/75">{b}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Safety */}
      <section id="safety" className="mx-auto mt-16 max-w-6xl scroll-mt-6 px-4 sm:px-8">
        <div className={`grid grid-cols-1 gap-4 border-t ${RULE} pt-6 md:grid-cols-[12rem_1fr]`}>
          <p className="text-[0.7rem] uppercase tracking-[0.14em]">Safety</p>
          <ul className="max-w-2xl space-y-2 text-sm leading-relaxed text-[#1b1813]/75">
            <li>Whoever posts a shoot decides who joins it.</li>
            <li>Block or report any person, post or message. A person reads every report.</li>
            <li>Every account is 18+. Delete yours and everything in it from the app.</li>
            <li>
              Questions:{" "}
              <Link href={SUPPORT_PATH} className="underline underline-offset-4">
                write to us
              </Link>
              .
            </li>
          </ul>
        </div>
      </section>

      {/* Waitlist */}
      <section id="updates" className="mx-auto mt-16 max-w-6xl px-4 sm:px-8">
        <div className={`grid grid-cols-1 gap-4 border-t ${RULE} pt-6 md:grid-cols-[12rem_1fr]`}>
          <p className="text-[0.7rem] uppercase tracking-[0.14em]">Not in California</p>
          <div className="max-w-2xl">
            <p className="text-sm leading-relaxed text-[#1b1813]/75">
              Leave your email and where you are. We&apos;ll write when Melange opens near you.
            </p>
            <div className="mt-5">
              <WaitlistForm />
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mx-auto mt-24 max-w-6xl px-4 pb-8 sm:px-8">
        <div className={`flex flex-wrap gap-x-6 gap-y-2 border-t ${RULE} pt-5 text-[0.7rem] uppercase tracking-[0.14em]`}>
          <Link href="/support">Support</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="https://www.linkedin.com/company/melange-app/">LinkedIn</a>
          <span className="ml-auto text-[#1b1813]/55">© {new Date().getFullYear()} Melange</span>
        </div>
      </footer>
    </main>
  );
}

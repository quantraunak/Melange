import Link from "next/link";

import { APP_STORE_URL, IOS_LIVE } from "./lib/site";

/** A dead or mistyped link: say so and give a way forward. */
export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-6 py-24">
      <p className="melange-label">Link not found</p>
      <h1 className="mt-3 font-display text-3xl font-semibold leading-tight">
        This shoot or page isn&apos;t here any more.
      </h1>
      <p className="mt-3 leading-relaxed text-muted-ink">
        It may have been taken down, or the link was cut off. Ask whoever sent it for a fresh one. On Melange,
        California creatives post a shoot, list who they need and send one link.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        {IOS_LIVE ? (
          <a
            href={APP_STORE_URL}
            className="melange-btn-primary inline-flex items-center justify-center rounded-lg px-6 py-3 text-base font-semibold text-white"
          >
            Get the app
          </a>
        ) : null}
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-lg border border-rule px-6 py-3 text-base font-semibold"
        >
          About Melange
        </Link>
      </div>
    </main>
  );
}

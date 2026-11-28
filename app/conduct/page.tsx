import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../components/SiteChrome";
import { CODE_OF_CONDUCT } from "../lib/conduct";

export const metadata: Metadata = {
  title: "Code of conduct · Melange",
  description: "What everyone on Melange agrees to.",
};

export default function ConductPage() {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="mb-6 font-display text-5xl font-semibold leading-[1.05] tracking-tight">Code of conduct</h1>
        <p className="mb-6 leading-relaxed text-muted-ink">Everyone on Melange agrees to this when they sign up.</p>
        <ul className="list-disc space-y-3 pl-6 text-lg leading-relaxed">
          {CODE_OF_CONDUCT.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-10 leading-relaxed text-muted-ink">
          Someone breaking these? Report them from their profile or your chat, and we&apos;ll look at it
          right away. We can remove accounts.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}

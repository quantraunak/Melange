import fs from "node:fs";
import path from "node:path";

import type { Metadata } from "next";
import Link from "next/link";

import { siteFonts } from "../components/site/fonts";
import "../components/site/site.css";

export const metadata: Metadata = {
  title: "Photo credits",
  description: "Where the photos and videos on this site come from.",
};

type Row = { file: string; site: string; by: string; link: string; license: string };

/** The table in PHOTO_CREDITS.md at the repo root: one list, shown here as-is. */
function credits(): Row[] {
  try {
    const md = fs.readFileSync(path.join(process.cwd(), "PHOTO_CREDITS.md"), "utf8");
    return md
      .split("\n")
      .filter((l) => l.startsWith("|") && !l.startsWith("|---") && !l.startsWith("| File"))
      .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()))
      .filter((c) => c.length >= 5)
      .map(([file, site, by, link, license]) => ({ file, site, by, link, license }));
  } catch {
    return [];
  }
}

export default function CreditsPage() {
  const rows = credits();
  return (
    <main className={`${siteFonts} site min-h-screen`}>
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
        <Link href="/" className="serif text-3xl italic">
          melange
        </Link>
        <p className="stamp mt-12">Photo credits</p>
        <h1 className="serif mt-2 text-5xl italic">Who shot what.</h1>
        <p className="soft mt-4 leading-relaxed">
          Mood photos and videos from Unsplash, Pexels and Pixabay, used under their free licenses. The people in them
          aren&apos;t Melange members.
        </p>
        {rows.length ? (
          <ul className="mt-10 border-t" style={{ borderColor: "var(--rule)" }}>
            {rows.map((r) => (
              <li key={r.file} className="border-b py-4" style={{ borderColor: "var(--rule)" }}>
                <p className="font-medium">
                  {r.by} · {r.site}
                </p>
                <p className="soft text-sm">
                  <a href={r.link} className="underline underline-offset-4">
                    Original
                  </a>{" "}
                  · {r.license} · {r.file}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="soft mt-10">No photos yet.</p>
        )}
      </div>
    </main>
  );
}

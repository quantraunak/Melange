import fs from "node:fs";
import path from "node:path";

import type { Metadata } from "next";

import { siteFonts } from "../components/site/fonts";
import "../components/site/site.css";
import OptionsBoard from "./OptionsBoard";

// A private preview: not linked anywhere, and search engines are told to
// skip it. Deleted once the homepage look is picked.
export const metadata: Metadata = {
  title: "Options",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

/** Which photo and video files are in public/brand/, so empty slots say what goes there. */
function brandFiles(): string[] {
  try {
    return fs.readdirSync(path.join(process.cwd(), "public", "brand"));
  } catch {
    return [];
  }
}

export default function OptionsPage() {
  return (
    <div className={siteFonts}>
      <OptionsBoard files={brandFiles()} />
    </div>
  );
}

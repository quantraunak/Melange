"use client";

import { useState } from "react";

import { APP_STORE_URL, IOS_LIVE, WEB_APP_PATH } from "../lib/site";

/**
 * "Get the app" for someone with an invite code (and maybe a spot they
 * picked). The App Store can't hand anything to the app, so the tap copies
 * it first (a tap is what lets a browser write to the clipboard), and the
 * app's sign-up offers to paste it. `copy` is what goes on the clipboard:
 * the code, or the whole link when it carries a spot too.
 */
export default function GetAppWithCode({
  code,
  copy,
  appLink,
}: {
  code: string | null;
  copy?: string;
  /** melange://... for people who already have the app. */
  appLink?: string;
}) {
  const [copied, setCopied] = useState(false);
  const text = copy ?? code ?? "";

  async function go(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Blocked clipboard: the code is printed on the page to copy by hand.
    }
    // Long enough to read the line below before the App Store opens.
    setTimeout(() => {
      window.location.href = APP_STORE_URL;
    }, 700);
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap gap-3">
        {IOS_LIVE ? (
          <a
            href={APP_STORE_URL}
            onClick={go}
            className="melange-btn-primary inline-flex items-center justify-center rounded-lg px-6 py-3 text-base font-semibold text-white"
          >
            Get the app
          </a>
        ) : null}
        {appLink ? (
          <a
            href={appLink}
            className="inline-flex items-center justify-center rounded-lg border border-rule px-6 py-3 text-base font-semibold"
          >
            Have it? Open the app
          </a>
        ) : code ? (
          <a
            href={`${WEB_APP_PATH}?invite=${code}`}
            className="inline-flex items-center justify-center rounded-lg border border-rule px-6 py-3 text-base font-semibold"
          >
            Sign up on the website
          </a>
        ) : null}
      </div>
      <p className="text-sm text-muted-ink" role="status">
        {copied
          ? "Copied — paste it in the app when you sign up."
          : code
            ? `Your invite code: ${code}`
            : null}
      </p>
    </div>
  );
}

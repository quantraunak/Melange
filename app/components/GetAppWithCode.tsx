"use client";

import { useState } from "react";

import { APP_STORE_URL, IOS_LIVE, WEB_APP_PATH } from "../lib/site";

/**
 * "Get the app" for someone with an invite code. The App Store can't hand
 * the code to the app, so the tap copies it first (a tap is what lets a
 * browser write to the clipboard) and the app's sign-up offers to paste it.
 */
export default function GetAppWithCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function go(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(code);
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
        <a
          href={`${WEB_APP_PATH}?invite=${code}`}
          className="inline-flex items-center justify-center rounded-lg border border-rule px-6 py-3 text-base font-semibold"
        >
          Sign up on the website
        </a>
      </div>
      <p className="text-sm text-muted-ink" role="status">
        {copied ? "Code copied — paste it in the app when you sign up." : `Your invite code: ${code}`}
      </p>
    </div>
  );
}

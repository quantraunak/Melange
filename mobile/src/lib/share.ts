import { Share } from "react-native";

import { supabase } from "./supabase";

/** The public website; /u/<handle> is a profile anyone can open. */
export const SITE_URL = "https://melange-psi.vercel.app";

let shareInvite: { token: string; at: number } | null = null;

/**
 * My share invite (38_open_door.sql): a code for up to 25 sign-ups that goes
 * on every link I share, so whoever opens it can get in. null when there
 * isn't one (no database update yet, offline): the link goes out without it.
 */
export async function myShareInvite(): Promise<string | null> {
  if (shareInvite && Date.now() - shareInvite.at < 5 * 60 * 1000) return shareInvite.token;
  try {
    const { data, error } = await supabase.rpc("my_share_invite");
    if (error || typeof data !== "string" || !data) return null;
    shareInvite = { token: data, at: Date.now() };
    return data;
  } catch {
    return null;
  }
}

/** A site link with my invite on it: .../p/123?i=CODE. */
export async function withMyInvite(url: string): Promise<string> {
  const token = await myShareInvite();
  return token ? `${url}${url.includes("?") ? "&" : "?"}i=${token}` : url;
}

/**
 * When the link carries my invite, a line saying it's a way in (Melange is
 * members-only); without one the link only opens the page, so no promise.
 * Same words as MEMBERS_LINE in join.ts.
 */
function wayIn(url: string): string {
  return /[?&]i=/.test(url) ? "\n\nMelange is members-only for now, and this link is your way in." : "";
}

/** The system share sheet with one message. Returns an error line or null. */
export async function shareText(message: string): Promise<string | null> {
  try {
    await Share.share({ message });
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Couldn't open sharing.";
  }
}

/**
 * Share a profile by text, the way events are shared: the system sheet, with
 * a link that opens on the web for people without the app.
 */
export async function shareProfile(
  p: { name: string; handle?: string | null },
  isMine: boolean
): Promise<string | null> {
  const url = await withMyInvite(p.handle ? `${SITE_URL}/u/${p.handle}` : SITE_URL);
  const first = p.name.split(" ")[0] || "them";
  const message = isMine
    ? `My Melange profile ✨ ${url}${wayIn(url)}`
    : `Check out ${first} on Melange ✨ ${url}${wayIn(url)}`;
  return shareText(message);
}

/** Share a project: its web page, with my invite on it. */
export async function shareProject(post: { id: string; title: string }): Promise<string | null> {
  const url = await withMyInvite(`${SITE_URL}/p/${post.id}`);
  return shareText(`${post.title} on Melange: ${url}${wayIn(url)}`);
}

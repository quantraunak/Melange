import { supabase } from "./supabase";
import { SITE_URL } from "./share";

/**
 * Who can join, usernames, invites and finishing a profile
 * (32_who_can_join.sql).
 */

export const JOIN_NEEDS_UPDATE =
  "This needs the latest database update (32_who_can_join.sql).";

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong. Try again.";
}

function isMissing(message: string): boolean {
  return /(join_check|suggest_handle|handle_available|create_invite|cancel_invite|invite_preview|complete_profile|agree_to_rules|personal_invites|school_domains|profile_completed_at)/i.test(message) &&
    /(does not exist|schema cache|could not find)/i.test(message);
}

function clean(message: string): string {
  return isMissing(message) ? JOIN_NEEDS_UPDATE : message;
}

export type JoinCheck =
  | { ok: true; how: "student" | "alumni" | "invite"; school?: string }
  | { ok: false; message: string };

/** Asked before creating an account, so a refusal is a sentence, not an error code. */
export async function joinCheck(email: string, invite?: string | null): Promise<JoinCheck> {
  try {
    const { data, error } = await supabase.rpc("join_check", { p_email: email, p_token: invite || null });
    // Before 32_who_can_join.sql there's no rule to check: the old open sign-up.
    if (error && isMissing(error.message)) return { ok: true, how: "invite" };
    if (error) return { ok: false, message: clean(error.message) };
    return data as JoinCheck;
  } catch (err) {
    return { ok: false, message: errMsg(err) };
  }
}

export const HANDLE_RE = /^[a-z0-9._]{3,20}$/;

/** Lowercase, no @, only allowed characters. What the field shows as you type. */
export function tidyHandle(raw: string): string {
  return raw.toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9._]/g, "").slice(0, 20);
}

/** First name + last initial, the way the server suggests it. Offline fallback. */
export function localHandle(name: string): string {
  const words = name.toLowerCase().trim().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, ""));
  const first = (words[0] || "").slice(0, 15);
  const last = words.length > 1 ? (words[words.length - 1] || "").slice(0, 1) : "";
  const h = last ? `${first}.${last}` : first;
  return h.length >= 3 ? h : `${h}_`.padEnd(3, "_");
}

export async function suggestHandle(name: string): Promise<string> {
  try {
    const { data, error } = await supabase.rpc("suggest_handle", { p_name: name });
    if (!error && typeof data === "string") return data;
  } catch {
    // fall through
  }
  return localHandle(name);
}

/** null when we couldn't find out. */
export async function handleAvailable(handle: string): Promise<boolean | null> {
  try {
    const { data, error } = await supabase.rpc("handle_available", { p_handle: handle });
    if (error) return null;
    return data === true;
  } catch {
    return null;
  }
}

/** What's still missing; empty means the profile is now complete. */
export async function completeProfile(): Promise<{ missing: string[]; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc("complete_profile");
    if (error) return { missing: [], error: clean(error.message) };
    return { missing: (data as string[]) ?? [], error: null };
  } catch (err) {
    return { missing: [], error: errMsg(err) };
  }
}

export async function agreeToRules(): Promise<string | null> {
  try {
    const { error } = await supabase.rpc("agree_to_rules");
    return error ? clean(error.message) : null;
  } catch (err) {
    return errMsg(err);
  }
}

// ------------------------------------------------------------
// Invites
// ------------------------------------------------------------
export type Invite = {
  id: string;
  token: string;
  email: string | null;
  badge: string;
  post_id: string | null;
  created_at: string;
  expires_at: string;
  canceled_at: string | null;
  used_by: string | null;
  used_at: string | null;
  /** 36_group_invite_links.sql: a link for up to max_uses sign-ups. */
  max_uses?: number | null;
  uses?: number;
  /** 38_open_door.sql: the code that goes on my shared links. */
  share_link?: boolean;
};

export type InviteStatus = "open" | "used" | "full" | "canceled" | "expired";

export function inviteStatus(i: Invite): InviteStatus {
  if (i.canceled_at) return "canceled";
  if (i.max_uses) {
    if ((i.uses ?? 0) >= i.max_uses) return "full";
  } else if (i.used_at) return "used";
  if (Date.parse(i.expires_at) <= Date.now()) return "expired";
  return "open";
}

export function inviteUrl(token: string): string {
  return `${SITE_URL}/i/${token}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * "You have until Fri, Jan 8 to get on." from an invite's expiry, or the
 * same with a number of days when the date is missing or unreadable.
 */
export function deadlineLine(expiresAt: string | null | undefined, fallbackDays: number): string {
  const t = expiresAt ? Date.parse(expiresAt) : NaN;
  if (Number.isNaN(t)) return `You have ${fallbackDays} days to get on.`;
  const d = new Date(t);
  return `You have until ${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()} to get on.`;
}

/**
 * The "it's not open to everyone" line. It says Melange is members-only
 * without saying how hard it is to get in: anyone with a school email can.
 */
export const MEMBERS_LINE = "Melange is members-only for now, and this is your way in.";

/** The message that goes with an invite. */
export function inviteMessage(invite: Pick<Invite, "token" | "expires_at">, forEmail: boolean): string {
  return [
    "I'm inviting you to Melange, where California creatives find people to make things with ✨",
    MEMBERS_LINE,
    forEmail
      ? `Sign up with this email address (or your school email if you're a student). ${deadlineLine(invite.expires_at, 7)}`
      : `This link works once. ${deadlineLine(invite.expires_at, 7)}`,
    inviteUrl(invite.token),
  ].join("\n\n");
}

/** The message that goes with a group link. */
export function groupInviteMessage(invite: Pick<Invite, "token" | "expires_at">): string {
  return [
    "Come join me on Melange, where California creatives find people to make things with ✨",
    `${MEMBERS_LINE} The link is for a small group of friends. ${deadlineLine(invite.expires_at, 14)}`,
    inviteUrl(invite.token),
  ].join("\n\n");
}

/**
 * My group link (38_open_door.sql): the open one, or a new one for 20
 * people and 14 days. fresh makes a new one even if one is open.
 */
export async function myGroupInvite(fresh = false): Promise<{ data: Invite | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc("my_group_invite", { p_new: fresh });
    if (error) {
      return {
        data: null,
        error: /my_group_invite/.test(error.message) && /(does not exist|schema cache|could not find)/i.test(error.message)
          ? "Group links need the latest database update (38_open_door.sql)."
          : clean(error.message),
      };
    }
    return { data: data as Invite, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

/** email null makes a one-time link to text. */
export async function createInvite(
  email: string | null,
  postId?: string | null
): Promise<{ data: Invite | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc("create_invite", { p_email: email, p_post: postId ?? null });
    if (error) return { data: null, error: clean(error.message) };
    return { data: data as Invite, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export async function getMyInvites(userId: string): Promise<{ data: Invite[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("personal_invites")
      .select("*")
      .eq("inviter_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return { data: [], error: clean(error.message) };
    return { data: (data || []) as Invite[], error: null };
  } catch (err) {
    return { data: [], error: errMsg(err) };
  }
}

export async function cancelInvite(id: string): Promise<string | null> {
  try {
    const { error } = await supabase.rpc("cancel_invite", { p_id: id });
    return error ? clean(error.message) : null;
  } catch (err) {
    return errMsg(err);
  }
}

/**
 * An invite code that came in on a link (/i/CODE, or ?i=CODE on a shared
 * project, profile or event) before there was an account. Sign-up fills it in.
 */
let pendingInvite: string | null = null;
export function setPendingInvite(code: string | null) {
  pendingInvite = code ? inviteCodeFrom(code) || null : null;
}
export function getPendingInvite(): string | null {
  return pendingInvite;
}

/**
 * The spot someone tapped on a shared project page (?spot=), kept until they
 * have an account: the project page asks for it then, so they don't have to
 * find it again.
 */
let pendingSpot: { postId: string; slotId: string } | null = null;
export function setPendingSpot(spot: { postId: string; slotId: string } | null) {
  pendingSpot = spot;
}
export function getPendingSpot(): { postId: string; slotId: string } | null {
  return pendingSpot;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A project link with a spot on it (.../p/<id>?spot=<id>, or melange://post/<id>?spot=<id>). */
export function spotFromLink(raw: string): { postId: string; slotId: string } | null {
  const post = /\/(?:p|post)\/([0-9a-f-]{36})/i.exec(raw)?.[1];
  const slot = /[?&]spot=([0-9a-f-]{36})/i.exec(raw)?.[1];
  return post && slot && UUID_RE.test(post) && UUID_RE.test(slot) ? { postId: post, slotId: slot } : null;
}

/** A pasted link or code, reduced to the code. */
export function inviteCodeFrom(raw: string): string {
  const s = raw.trim();
  const m = /\/i\/([A-Za-z0-9]+)/.exec(s) || /[?&]i=([A-Za-z0-9]+)/.exec(s);
  return (m ? m[1] : s).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

// ------------------------------------------------------------
// Badges
// ------------------------------------------------------------
export type BadgeFields = {
  badge?: string | null;
  school?: string | null;
  grad_year?: number | null;
};

/**
 * "Verified UCLA student", "UCLA alum, 2026", "Melange consultant". A student
 * stays an alum for two years after their graduation year; after that, no
 * school line. Who invited someone is never shown on their profile.
 */
export function badgeLine(p: BadgeFields, now = new Date()): string | null {
  const year = now.getFullYear();
  switch (p.badge) {
    case "student":
    case "alum": {
      if (!p.school) return null;
      const grad = p.grad_year ?? null;
      if (p.badge === "student" && (!grad || grad >= year)) return `Verified ${p.school} student`;
      if (grad && year > grad + 2) return null;
      return grad ? `${p.school} alum, ${grad}` : `${p.school} alum`;
    }
    case "consultant":
      return "Melange consultant";
    default:
      return null;
  }
}

// ------------------------------------------------------------
// School
// ------------------------------------------------------------
/** Every school name on the list, A to Z, for the picker. */
export async function getSchoolNames(): Promise<string[]> {
  try {
    const { data, error } = await supabase.from("school_domains").select("school");
    if (error || !data) return [];
    return [...new Set(data.map((r) => r.school as string))].sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export async function setSchool(school: string, graduated: boolean, gradYear: number | null): Promise<string | null> {
  try {
    const { error } = await supabase.rpc("set_school", {
      p_school: school,
      p_graduated: graduated,
      p_grad_year: gradYear,
    });
    return error ? clean(error.message) : null;
  } catch (err) {
    return errMsg(err);
  }
}

// ------------------------------------------------------------
// Waitlist
// ------------------------------------------------------------
/**
 * Someone who can't get in yet leaves their email (public.waitlist,
 * 23_scenes_invites_nights.sql: insert-only, signed out is fine). "already"
 * when the email is on the list.
 */
export async function joinWaitlist(email: string): Promise<{ status: "added" | "already" | "failed"; error: string | null }> {
  try {
    // No .select(): nobody can read the waitlist back.
    const { error } = await supabase.from("waitlist").insert({ email: email.trim().toLowerCase() });
    if (!error) return { status: "added", error: null };
    if (error.code === "23505") return { status: "already", error: null };
    return { status: "failed", error: error.message || "That didn't go through. Try again." };
  } catch (err) {
    return { status: "failed", error: errMsg(err) };
  }
}

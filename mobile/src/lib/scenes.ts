import { supabase } from "./supabase";

/**
 * Scenes, founding codes and handles (23_scenes_invites_nights.sql, 24_open_doors_and_posting.sql).
 *
 * Melange starts in scenes. Anyone can sign up; a founding code is an
 * optional extra that grants the founding mark. Every call here awaits the
 * request and returns its error: an RPC builder that is never awaited never
 * sends, and a screen that reports success off one is the defect this app
 * keeps shipping.
 */

/** Regions (29_projects_and_regions.sql). California and remote for now. */
export type Scene = "sd" | "la" | "sf" | "other_ca" | "remote";

export const SCENES: { id: Scene; label: string }[] = [
  { id: "sd", label: "San Diego" },
  { id: "la", label: "LA" },
  { id: "sf", label: "Bay Area" },
  { id: "other_ca", label: "Other California" },
  { id: "remote", label: "Remote" },
];

export function sceneLabel(scene: string | null | undefined): string | null {
  if (!scene) return null;
  return SCENES.find((s) => s.id === scene)?.label ?? null;
}

export function isScene(v: unknown): v is Scene {
  return typeof v === "string" && SCENES.some((s) => s.id === v);
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong.";
}

export type RedeemResult = {
  ok: boolean;
  scene: Scene | null;
  founding: boolean;
  alreadyMember: boolean;
};

export async function redeemInvite(
  code: string
): Promise<{ data: RedeemResult | null; error: string | null }> {
  const c = code.trim();
  if (!c) return { data: null, error: "Enter the code." };
  try {
    const { data, error } = await supabase.rpc("redeem_invite", { p_code: c });
    if (error) return { data: null, error: error.message };
    const r = (data ?? {}) as Record<string, unknown>;
    // A reply without ok:true is not a success, however it got here.
    if (r.ok !== true) return { data: null, error: "That code didn't go through. Try again." };
    return {
      data: {
        ok: true,
        scene: isScene(r.scene) ? r.scene : null,
        founding: r.founding === true,
        alreadyMember: r.already_member === true,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export async function setScene(scene: Scene | null): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc("set_scene", { p_scene: scene });
    return { error: error?.message ?? null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

/** Claim, change or (with "") clear the handle. Resolves to what the server stored. */
export async function setHandle(
  handle: string
): Promise<{ handle: string | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc("set_handle", { p_handle: handle });
    if (error) return { handle: null, error: error.message };
    return { handle: (data as string | null) ?? null, error: null };
  } catch (err) {
    return { handle: null, error: errMsg(err) };
  }
}

/** Editors see Feature on a shoot. Any failure means "not an editor". */
export async function isAdmin(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("is_admin");
    return !error && data === true;
  } catch {
    return false;
  }
}

export type ScenePerson = {
  user_id: string;
  name: string;
  role: string | null;
  bio: string | null;
  avatar_url: string | null;
  portfolio_urls: string[];
  founding: boolean;
  scene: string | null;
  handle: string | null;
  /** 32_who_can_join.sql; empty on a database without it. */
  makes: string[];
  makes_other: string | null;
  seeks: string[];
  seeks_other: string | null;
  school: string | null;
  badge: string | null;
};

/**
 * People for Discover once the projects run out: everyone with at least one
 * photo whom I haven't hearted and who isn't blocked either way, people in my
 * area first. Area used to be a hard filter, which with this few people on
 * Melange meant picking one emptied the deck.
 *
 * I can only read blocks I made, so the other direction is asked of
 * is_blocked_pair() per candidate. The list is capped so that stays cheap.
 */
export async function getDiscoverPeople(
  userId: string,
  scene: string | null,
  limit = 30
): Promise<{ data: ScenePerson[]; error: string | null }> {
  try {
    const [hearted, blocked] = await Promise.all([
      supabase.from("hearts").select("target_id").eq("from_user", userId).eq("kind", "profile"),
      supabase.from("blocks").select("blocked_id").eq("blocker_id", userId),
    ]);
    // Without the block list we can't promise not to show someone you
    // blocked, so stop. Without the heart list we'd re-show people you
    // hearted, and a tap on them would take the heart back; stop too.
    const firstErr = blocked.error || hearted.error;
    if (firstErr) return { data: [], error: firstErr.message };
    const skip = new Set<string>([
      userId,
      ...(hearted.data ?? []).map((h) => h.target_id as string),
      ...(blocked.data ?? []).map((b) => b.blocked_id as string),
    ]);

    const base = "user_id,name,role,bio,avatar_url,portfolio_urls,founding,scene,handle";
    const query = (cols: string) =>
      supabase
        .from("profiles")
        .select(cols)
        .not("member_since", "is", null)
        .not("portfolio_urls", "is", null)
        .neq("portfolio_urls", "{}")
        .neq("user_id", userId)
        .order("member_since", { ascending: false })
        .limit(limit + skip.size);
    let { data, error } = await query(`${base},makes,makes_other,seeks,seeks_other,school,badge`);
    // A database without 32_who_can_join.sql: the old columns.
    if (error && /(makes|seeks|school|badge)/i.test(error.message)) ({ data, error } = await query(base));
    if (error) return { data: [], error: error.message };

    const candidates = ((data ?? []) as unknown as Record<string, unknown>[])
      .map((p) => ({
        user_id: p.user_id as string,
        name: (p.name as string) || "Someone",
        role: (p.role as string | null) ?? null,
        bio: (p.bio as string | null) ?? null,
        avatar_url: (p.avatar_url as string | null) ?? null,
        portfolio_urls: Array.isArray(p.portfolio_urls) ? (p.portfolio_urls as string[]) : [],
        founding: p.founding === true,
        scene: (p.scene as string | null) ?? null,
        handle: (p.handle as string | null) ?? null,
        makes: Array.isArray(p.makes) ? (p.makes as string[]) : [],
        makes_other: (p.makes_other as string | null) ?? null,
        seeks: Array.isArray(p.seeks) ? (p.seeks as string[]) : [],
        seeks_other: (p.seeks_other as string | null) ?? null,
        school: (p.school as string | null) ?? null,
        badge: (p.badge as string | null) ?? null,
      }))
      .filter((p) => !skip.has(p.user_id) && p.portfolio_urls.length > 0)
      // Stable: within each group the newest members stay first.
      .sort((a, b) => Number(!!scene && b.scene === scene) - Number(!!scene && a.scene === scene))
      .slice(0, limit);

    const checks = await Promise.all(
      candidates.map(async (p) => {
        const { data: b, error: e } = await supabase.rpc("is_blocked_pair", { a: userId, b: p.user_id });
        // Unknown counts as blocked: showing someone who blocked you is the
        // failure that matters here, and missing one card is not.
        return !e && b === false;
      })
    );
    return { data: candidates.filter((_, i) => checks[i]), error: null };
  } catch (err) {
    return { data: [], error: errMsg(err) };
  }
}

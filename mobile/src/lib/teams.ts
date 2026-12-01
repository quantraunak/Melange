import { supabase } from "./supabase";
import { categoryLabel } from "./categories";
import { SITE_URL } from "./share";

/**
 * Project teams (33_project_teams.sql): role spots, who's on the team, asking
 * and inviting, the team plan, the project chat, and reviews after.
 */

export const TEAMS_NEED_UPDATE = "Project teams need the latest database update (33_project_teams.sql).";

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong. Try again.";
}
function isMissing(m: string): boolean {
  return /(project_slots|project_messages|project_reviews|request_to_join|invite_to_project|pick_for_project|accept_project_spot|decline_project_spot|turn_down_project_request|leave_project|remove_from_project|agree_to_team_plan|set_credit_visible|finish_project|review_teammate|still_looking|my_reviews_due|filled_at|school_only|last_activity_at)/i.test(m) &&
    /(does not exist|schema cache|could not find)/i.test(m);
}
function clean(m: string): string {
  return isMissing(m) ? TEAMS_NEED_UPDATE : m;
}
async function rpc(name: string, args: Record<string, unknown>): Promise<string | null> {
  try {
    const { error } = await supabase.rpc(name, args);
    return error ? clean(error.message) : null;
  } catch (err) {
    return errMsg(err);
  }
}

export type Slot = { id: string; post_id: string; category: string; other_label: string | null; count: number; position: number };
export type MemberStatus = "requested" | "invited" | "picked" | "joined";
export type TeamMember = {
  user_id: string;
  slot_id: string | null;
  status: MemberStatus;
  note: string | null;
  agreed_at: string | null;
  credit_visible: boolean;
  name: string;
  handle: string | null;
  avatar_url: string | null;
};
export type Team = { slots: Slot[]; members: TeamMember[] };

export function slotLabel(s: Pick<Slot, "category" | "other_label">): string {
  return categoryLabel(s.category, s.other_label);
}

/** Spots and everyone the caller may see on the team (joined, plus their own or, for the poster, every request). */
export async function getTeam(postId: string): Promise<Team> {
  try {
    const [{ data: slots }, { data: rows }] = await Promise.all([
      supabase.from("project_slots").select("*").eq("post_id", postId).order("position"),
      supabase
        .from("project_members")
        .select("user_id, slot_id, status, note, agreed_at, credit_visible")
        .eq("post_id", postId),
    ]);
    const ms = (rows || []) as Omit<TeamMember, "name" | "handle" | "avatar_url">[];
    const ids = ms.map((m) => m.user_id);
    const { data: profiles } = ids.length
      ? await supabase.from("profiles").select("user_id, name, handle, avatar_url").in("user_id", ids)
      : { data: [] as { user_id: string; name: string; handle: string | null; avatar_url: string | null }[] };
    const byId = new Map((profiles || []).map((p) => [p.user_id as string, p]));
    return {
      slots: (slots || []) as Slot[],
      members: ms.map((m) => {
        const p = byId.get(m.user_id);
        return {
          ...m,
          status: (m.status ?? "joined") as MemberStatus,
          credit_visible: m.credit_visible !== false,
          name: (p?.name as string) ?? "Someone",
          handle: (p?.handle as string | null) ?? null,
          avatar_url: (p?.avatar_url as string | null) ?? null,
        };
      }),
    };
  } catch {
    return { slots: [], members: [] };
  }
}

/** "2 of 3 spots filled: still need 1 Photo". Empty when there are no spots. */
export function spotsLine(team: Team): string {
  const total = team.slots.reduce((n, s) => n + s.count, 0);
  if (!total) return "";
  const joined = team.members.filter((m) => m.status === "joined");
  const per = team.slots.map((s) => ({ s, have: Math.min(s.count, joined.filter((m) => m.slot_id === s.id).length) }));
  const filled = per.reduce((n, x) => n + x.have, 0);
  const need = per.filter((x) => x.have < x.s.count).map((x) => `${x.s.count - x.have} ${slotLabel(x.s)}`);
  if (!need.length) return `All ${total} spots filled`;
  return `${filled} of ${total} spots filled: still need ${need.join(", ")}`;
}

/** Spots still open in this spot type (joined, picked and invited hold a place). */
export function slotLeft(team: Team, slotId: string): number {
  const s = team.slots.find((x) => x.id === slotId);
  if (!s) return 0;
  return s.count - team.members.filter((m) => m.slot_id === slotId && m.status !== "requested").length;
}

/** Replace a project's spots (only spots nobody holds can go). */
export async function saveSlots(
  postId: string,
  slots: { category: string; other_label: string | null; count: number }[]
): Promise<string | null> {
  try {
    const { data: existing, error } = await supabase.from("project_slots").select("id, category, other_label").eq("post_id", postId);
    if (error) return clean(error.message);
    const { data: held } = await supabase.from("project_members").select("slot_id").eq("post_id", postId);
    const heldIds = new Set((held || []).map((h) => h.slot_id as string).filter(Boolean));
    const key = (c: string, o: string | null) => `${c}|${(o ?? "").trim().toLowerCase()}`;
    const want = new Map(slots.map((s, i) => [key(s.category, s.other_label), { ...s, position: i }]));
    // Update kept spots, delete dropped ones nobody holds, add new ones.
    for (const e of (existing || []) as { id: string; category: string; other_label: string | null }[]) {
      const w = want.get(key(e.category, e.other_label));
      if (w) {
        await supabase.from("project_slots").update({ count: w.count, position: w.position }).eq("id", e.id);
        want.delete(key(e.category, e.other_label));
      } else if (!heldIds.has(e.id)) {
        await supabase.from("project_slots").delete().eq("id", e.id);
      }
    }
    const rows = [...want.values()].map((w) => ({ post_id: postId, category: w.category, other_label: w.other_label, count: w.count, position: w.position }));
    if (rows.length) {
      const { error: insErr } = await supabase.from("project_slots").insert(rows);
      if (insErr) return clean(insErr.message);
    }
    return null;
  } catch (err) {
    return errMsg(err);
  }
}

export const requestToJoin = (slotId: string, note?: string) => rpc("request_to_join", { p_slot: slotId, p_note: note ?? null });
export const inviteToProject = (slotId: string, userId: string) => rpc("invite_to_project", { p_slot: slotId, p_user: userId });
export const pickForProject = (postId: string, userId: string) => rpc("pick_for_project", { p_post: postId, p_user: userId });
export const acceptSpot = (postId: string) => rpc("accept_project_spot", { p_post: postId });
export const declineSpot = (postId: string) => rpc("decline_project_spot", { p_post: postId });
export const turnDown = (postId: string, userId: string) => rpc("turn_down_project_request", { p_post: postId, p_user: userId });
export const leaveProject = (postId: string) => rpc("leave_project", { p_post: postId });
export const removeFromProject = (postId: string, userId: string, reason: string) =>
  rpc("remove_from_project", { p_post: postId, p_user: userId, p_reason: reason });
export const agreeToPlan = (postId: string) => rpc("agree_to_team_plan", { p_post: postId });
export const setCreditVisible = (postId: string, visible: boolean) => rpc("set_credit_visible", { p_post: postId, p_visible: visible });
export const finishProject = (postId: string, link: string | null, onExplore: boolean) =>
  rpc("finish_project", { p_post: postId, p_link: link, p_on_explore: onExplore });
export const setProjectStory = (postId: string, story: string) => rpc("set_project_story", { p_post: postId, p_story: story });
export const stillLooking = (postId: string, yes: boolean) => rpc("still_looking", { p_post: postId, p_yes: yes });
export const reviewTeammate = (postId: string, userId: string, rating: number, note: string | null) =>
  rpc("review_teammate", { p_post: postId, p_user: userId, p_rating: rating, p_note: note });

export type ReviewDue = { post_id: string; title: string; other_user_id: string; other_name: string };
export async function getReviewsDue(): Promise<ReviewDue[]> {
  try {
    const { data, error } = await supabase.rpc("my_reviews_due");
    return error ? [] : ((data || []) as ReviewDue[]);
  } catch {
    return [];
  }
}

/** Projects where I've been invited or picked: they wait for my yes. */
export type MyInvite = { post_id: string; title: string; status: "invited" | "picked"; slot: string };
export async function getMyProjectInvites(userId: string): Promise<MyInvite[]> {
  try {
    const { data, error } = await supabase
      .from("project_members")
      .select("post_id, status, slot_id")
      .eq("user_id", userId)
      .in("status", ["invited", "picked"]);
    if (error || !data?.length) return [];
    const [{ data: posts }, { data: slots }] = await Promise.all([
      supabase.from("collab_posts").select("id, title").in("id", data.map((d) => d.post_id as string)),
      supabase.from("project_slots").select("id, category, other_label").in("id", data.map((d) => d.slot_id as string).filter(Boolean)),
    ]);
    const title = new Map((posts || []).map((p) => [p.id as string, p.title as string]));
    const slot = new Map((slots || []).map((s) => [s.id as string, slotLabel(s as Slot)]));
    return data.map((d) => ({
      post_id: d.post_id as string,
      title: title.get(d.post_id as string) ?? "A project",
      status: d.status as "invited" | "picked",
      slot: slot.get(d.slot_id as string) ?? "the team",
    }));
  } catch {
    return [];
  }
}

/** Projects I'm on (posted or joined) that aren't finished: their chats. */
export async function getMyTeamProjects(userId: string): Promise<{ id: string; title: string; finished: boolean }[]> {
  try {
    const [{ data: own }, { data: joined }] = await Promise.all([
      supabase.from("collab_posts").select("id, title, finished_at").eq("owner_id", userId),
      supabase.from("project_members").select("post_id").eq("user_id", userId).eq("status", "joined"),
    ]);
    const joinedIds = (joined || []).map((j) => j.post_id as string);
    const { data: other } = joinedIds.length
      ? await supabase.from("collab_posts").select("id, title, finished_at").in("id", joinedIds)
      : { data: [] as { id: string; title: string; finished_at: string | null }[] };
    // Your own projects only count once someone has joined.
    const { data: withTeam } = (own || []).length
      ? await supabase.from("project_members").select("post_id").eq("status", "joined").in("post_id", (own || []).map((o) => o.id as string))
      : { data: [] as { post_id: string }[] };
    const teamed = new Set((withTeam || []).map((w) => w.post_id as string));
    return [...(own || []).filter((o) => teamed.has(o.id as string)), ...(other || [])].map((p) => ({
      id: p.id as string,
      title: p.title as string,
      finished: !!p.finished_at,
    }));
  } catch {
    return [];
  }
}

export type ProjectMessage = { id: string; post_id: string; sender_id: string | null; body: string; created_at: string };

export async function getProjectMessages(postId: string): Promise<{ data: ProjectMessage[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("project_messages")
      .select("*")
      .eq("post_id", postId)
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) return { data: [], error: clean(error.message) };
    return { data: (data || []) as ProjectMessage[], error: null };
  } catch (err) {
    return { data: [], error: errMsg(err) };
  }
}

export async function sendProjectMessage(postId: string, userId: string, body: string): Promise<{ data: ProjectMessage | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("project_messages")
      .insert({ post_id: postId, sender_id: userId, body: body.trim() })
      .select()
      .single();
    if (error) return { data: null, error: clean(error.message) };
    return { data: data as ProjectMessage, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export type ProjectReview = {
  post_id: string;
  reviewer_id: string;
  reviewee_id: string;
  rating: number;
  note: string | null;
  created_at: string;
  reviewer_name: string;
  post_title: string | null;
};

/** Public reviews of someone, newest first, with who wrote them. */
export async function getReviewsOf(userId: string): Promise<ProjectReview[]> {
  try {
    const { data, error } = await supabase
      .from("project_reviews")
      .select("post_id, reviewer_id, reviewee_id, rating, note, created_at")
      .eq("reviewee_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error || !data?.length) return [];
    const [{ data: people }, { data: posts }] = await Promise.all([
      supabase.from("profiles").select("user_id, name").in("user_id", data.map((r) => r.reviewer_id as string)),
      supabase.from("collab_posts").select("id, title").in("id", data.map((r) => r.post_id as string)),
    ]);
    const name = new Map((people || []).map((p) => [p.user_id as string, p.name as string]));
    const title = new Map((posts || []).map((p) => [p.id as string, p.title as string]));
    return data.map((r) => ({
      ...(r as Omit<ProjectReview, "reviewer_name" | "post_title">),
      reviewer_name: name.get(r.reviewer_id as string) ?? "Someone",
      post_title: title.get(r.post_id as string) ?? null,
    }));
  } catch {
    return [];
  }
}

export function projectUrl(postId: string): string {
  return `${SITE_URL}/p/${postId}`;
}

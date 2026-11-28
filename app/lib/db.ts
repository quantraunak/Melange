import { supabase } from "./supabaseClient";
import { getReputationForUsers } from "./reviews";

// ============================================================
// Types
// ============================================================

export type CollabPost = {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  looking_for: string[] | null;
  location: string | null;
  compensation: string | null;
  media_urls: string[] | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
  vibes?: string[] | null;
  // 08_projects.sql: structured project fields; absent on older databases.
  project_start?: string | null;
  project_end?: string | null;
  roles?: string[] | null;
  pay_type?: "paid" | "tfp" | "credit" | null;
};

/**
 * A story: work that already happened, as opposed to a project, which is work
 * looking for people. 09_stories.sql. The iPhone app reads and writes these
 * today; the web has no Stories UI yet, so these types exist so the two
 * clients cannot drift apart before it does.
 */
export type StoryCredit = {
  name: string;
  role: string | null;
  /** Null when the collaborator is not on Melange. */
  user_id: string | null;
};

export type CollabStory = {
  id: string;
  author_id: string;
  title: string;
  story: string | null;
  media_urls: string[];
  credits: StoryCredit[];
  /** A public profile or portfolio URL. Never an email address or a phone number. */
  contact_link: string | null;
  happened_on: string | null;
  match_id: string | null;
  is_public: boolean;
  created_at: string;
  updated_at: string;
};

export type CreatorInfo = {
  user_id?: string;
  name: string;
  role: string | null;
  avatar_url: string | null;
  portfolio_urls?: string[];
  instagram_url?: string | null;
  linkedin_url?: string | null;
  avg_rating?: number;
  review_count?: number;
  verification_status?: "none" | "pending" | "verified";
};

export type PostWithCreator = CollabPost & {
  creator: CreatorInfo;
};

export type Swipe = {
  id: string;
  swiper_id: string;
  post_id: string;
  direction: "left" | "right";
  created_at: string;
};

export type Match = {
  id: string;
  user1_id: string;
  user2_id: string;
  /** Null on a conversation someone started by reaching out (13_reach_out.sql). */
  post1_id: string | null;
  post2_id: string | null;
  created_at: string;
  /**
   * 13_reach_out.sql. getMatches() selects `*`, so these already arrive on
   * every row; they were simply untyped here, which is how the web drifted
   * behind mobile on reach-out threads in the first place. Declared so the
   * next reader can see that a match is not necessarily a swipe and that
   * neither post slot is guaranteed.
   *
   * origin: "swipe" is the mutual-like path (both slots set); the rest are
   * reach-outs from start_conversation, where at least one slot is NULL.
   * Production currently holds 3 swipe rows and 1 project row whose post2_id
   * is NULL. NOT NULL in the database, and matches_origin_check pins the set
   * to exactly these five.
   */
  origin: "swipe" | "project" | "profile" | "event" | "story";
  /** The profile or project the reach-out came from. NULL for a swipe. */
  origin_id: string | null;
  /** Who opened a reach-out thread. NULL for a swipe (neither side "started" it). */
  started_by: string | null;
};

export type MatchWithPost = Match & {
  other_user_id: string;
  other_post: CollabPost;
  other_creator: CreatorInfo;
  last_message: Message | null;
  last_read_at: string | null;
};

export type Message = {
  id: string;
  match_id: string;
  sender_id: string;
  content: string;
  created_at: string;
};

export type Profile = {
  id: string;
  user_id: string;
  name: string;
  role: string | null;
  bio: string | null;
  current_project: string | null;
  skills: string[] | null;
  avatar_url: string | null;
  portfolio_urls: string[] | null;
  vibes: string[] | null;
  instagram_url: string | null;
  linkedin_url: string | null;
  verification_status: "none" | "pending" | "verified";
  verified_at: string | null;
  created_at: string;
  reel_url?: string | null;
  /** 32_who_can_join.sql */
  handle?: string | null;
  scene?: string | null;
  makes?: string[] | null;
  makes_other?: string | null;
  seeks?: string[] | null;
  seeks_other?: string | null;
  grows?: string[] | null;
  grows_other?: string | null;
  school?: string | null;
  grad_year?: number | null;
  badge?: string | null;
  invited_by?: string | null;
  adult_at?: string | null;
  conduct_at?: string | null;
  profile_completed_at?: string | null;
};

export const VIBE_PRESETS = [
  "Editorial",
  "Street",
  "Portrait",
  "Fashion",
  "Film",
  "Beauty",
  "Events",
  "Travel",
] as const;

export const PORTFOLIO_MAX_IMAGES = 9;

/**
 * The quality floor: three portfolio images and a role before you may post a
 * project or like someone. Mirrors PROFILE_MIN_IMAGES in mobile/src/lib/db.ts
 * and profile_meets_floor() in 11_profile_gate.sql — change all three together.
 */
export const PROFILE_MIN_IMAGES = 3;

export const PAY_TYPES: { key: NonNullable<CollabPost["pay_type"]>; label: string }[] = [
  { key: "paid", label: "Paid" },
  { key: "tfp", label: "Trade (TFP)" },
  { key: "credit", label: "Credit" },
];

/**
 * Roles on a project, structured column first.
 *
 * 08_projects.sql added `roles`, `project_start`, `project_end` and `pay_type`,
 * and the iPhone app writes and reads them. The web read only the older
 * free-text `looking_for` and `compensation`, so a project posted from the
 * phone with pay_type 'credit' and no compensation string showed no pay at all
 * on the web, and project dates never appeared. These three helpers mirror
 * projectRoles/projectDates/payLabel in mobile/src/lib/db.ts.
 */
export function projectRoles(post: Pick<CollabPost, "roles" | "looking_for">): string[] {
  if (post.roles?.length) return post.roles;
  return post.looking_for ?? [];
}

/** "Oct 12" or "Oct 12 to 14", or null when no dates were set. */
export function projectDates(
  post: Pick<CollabPost, "project_start" | "project_end">
): string | null {
  if (!post.project_start) return null;
  const fmt = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" });
  const start = fmt(post.project_start);
  if (!post.project_end || post.project_end === post.project_start) return start;
  return `${start} to ${fmt(post.project_end)}`;
}

export function payLabel(post: Pick<CollabPost, "pay_type" | "compensation">): string | null {
  const t = PAY_TYPES.find((x) => x.key === post.pay_type);
  if (t) return post.compensation ? `${t.label} · ${post.compensation}` : t.label;
  return post.compensation || null;
}

export type ReportReason =
  | "spam"
  | "harassment"
  | "inappropriate"
  | "fake"
  | "underage"
  | "other";

// ============================================================
// Helpers
// ============================================================

const UNKNOWN_CREATOR: CreatorInfo = { name: "Unknown", role: null, avatar_url: null };

async function fetchCreators(userIds: string[]): Promise<Map<string, CreatorInfo>> {
  const map = new Map<string, CreatorInfo>();
  if (userIds.length === 0) return map;

  const { data } = await supabase
    .from("profiles")
    .select("user_id, name, role, avatar_url, portfolio_urls, instagram_url, linkedin_url, verification_status")
    .in("user_id", userIds);

  const rep = await getReputationForUsers(userIds);

  for (const p of data || []) {
    const uid = p.user_id as string;
    const r = rep.get(uid);
    map.set(uid, {
      user_id: uid,
      name: p.name,
      role: p.role,
      avatar_url: p.avatar_url,
      portfolio_urls: (p.portfolio_urls as string[] | null) ?? [],
      instagram_url: (p.instagram_url as string | null) ?? null,
      linkedin_url: (p.linkedin_url as string | null) ?? null,
      avg_rating: r?.avg_rating,
      review_count: r?.review_count,
      verification_status: (p.verification_status as CreatorInfo["verification_status"]) ?? "none",
    });
  }
  return map;
}

/** Interleave posts so the same creator rarely appears back-to-back. */
function diversifyFeed(posts: PostWithCreator[]): PostWithCreator[] {
  const buckets = new Map<string, PostWithCreator[]>();
  for (const p of posts) {
    const arr = buckets.get(p.owner_id) || [];
    arr.push(p);
    buckets.set(p.owner_id, arr);
  }
  const out: PostWithCreator[] = [];
  let round = 0;
  while (out.length < posts.length) {
    for (const arr of buckets.values()) {
      if (arr[round]) out.push(arr[round]);
    }
    round += 1;
  }
  return out;
}

async function enrichPosts(list: CollabPost[]): Promise<PostWithCreator[]> {
  const ownerIds = [...new Set(list.map((p) => p.owner_id))];
  const creators = await fetchCreators(ownerIds);
  return list.map((post) => ({
    ...post,
    creator: creators.get(post.owner_id) || UNKNOWN_CREATOR,
  }));
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Unknown error";
}

// ============================================================
// Storage
// ============================================================

export async function uploadFile(
  userId: string,
  folder: "avatars" | "posts",
  file: File
): Promise<{ url: string | null; error: string | null }> {
  try {
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${folder}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error } = await supabase.storage
      .from("media")
      .upload(path, file, { upsert: true });

    if (error) return { url: null, error: error.message };

    const { data: urlData } = supabase.storage.from("media").getPublicUrl(path);
    return { url: urlData.publicUrl, error: null };
  } catch (err) {
    return { url: null, error: errMsg(err) };
  }
}

// ============================================================
// Posts
// ============================================================

export async function createPost(
  userId: string,
  title: string,
  description: string,
  opts?: {
    looking_for?: string[];
    location?: string;
    compensation?: string;
    media_urls?: string[];
  }
): Promise<{ data: CollabPost | null; error: string | null }> {
  try {
    const row: Record<string, unknown> = { owner_id: userId, title, description };
    if (opts?.looking_for?.length) row.looking_for = opts.looking_for;
    if (opts?.location) row.location = opts.location;
    if (opts?.compensation) row.compensation = opts.compensation;
    if (opts?.media_urls?.length) row.media_urls = opts.media_urls;

    const { data, error } = await supabase
      .from("collab_posts")
      .insert(row)
      .select()
      .single();

    if (error) return { data: null, error: error.message };
    return { data: data as CollabPost, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export async function updatePost(
  postId: string,
  patch: Partial<Omit<CollabPost, "id" | "owner_id" | "created_at">>
): Promise<{ data: CollabPost | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("collab_posts")
      .update(patch)
      .eq("id", postId)
      .select()
      .single();
    if (error) return { data: null, error: error.message };
    return { data: data as CollabPost, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export async function deletePost(postId: string): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.from("collab_posts").delete().eq("id", postId);
    return { error: error?.message ?? null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

export async function getMyPosts(
  userId: string
): Promise<{ data: CollabPost[] | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("collab_posts")
      .select("*")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false });
    if (error) return { data: null, error: error.message };
    return { data: (data as CollabPost[]) ?? [], error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

/**
 * Feed of posts to swipe on.
 * Uses the `feed_posts` RPC which already filters out:
 *   - your own posts
 *   - inactive posts
 *   - posts by blocked users (either direction)
 *   - posts you've already swiped on
 */
export async function getUnswipedPosts(userId: string): Promise<{
  data: PostWithCreator[] | null;
  error: string | null;
}> {
  try {
    let postsRes = await supabase.rpc("ranked_feed_posts", { p_user_id: userId });
    if (postsRes.error) {
      console.warn("[getUnswipedPosts] ranked_feed_posts failed, falling back to feed_posts:", postsRes.error.message);
      postsRes = await supabase.rpc("feed_posts", { p_user_id: userId });
    }
    if (postsRes.error) return { data: null, error: postsRes.error.message };

    const list = (postsRes.data as CollabPost[]) || [];
    const enriched = diversifyFeed(await enrichPosts(list));
    return { data: enriched, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

/**
 * Browse feed for Explore → Collaboration Ideas (includes posts you've already swiped).
 */
export async function getExplorePosts(userId: string, limit = 40): Promise<{
  data: PostWithCreator[] | null;
  error: string | null;
}> {
  try {
    const rpc = await supabase.rpc("explore_posts", { p_user_id: userId, p_limit: limit });
    if (!rpc.error && rpc.data) {
      return { data: await enrichPosts(rpc.data as CollabPost[]), error: null };
    }

    const { data: posts, error } = await supabase
      .from("collab_posts")
      .select("*")
      .eq("is_active", true)
      .neq("owner_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) return { data: null, error: error.message };
    return { data: await enrichPosts((posts as CollabPost[]) || []), error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

// ============================================================
// Swipes & Matches
// ============================================================

export async function recordSwipe(
  swiperId: string,
  postId: string,
  direction: "left" | "right"
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.from("swipes").insert({
      swiper_id: swiperId,
      post_id: postId,
      direction,
    });
    return { error: error?.message ?? null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

/**
 * Create the match for a post the caller has just right-swiped, if and only
 * if the post's owner has already right-swiped one of the caller's posts.
 *
 * The check lives in the database (create_match in 07_matching.sql, a
 * SECURITY DEFINER function). The client cannot insert into matches directly,
 * so a match row exists only when both people swiped right, regardless of
 * what any client sends. `swiperId` is kept for the call site; the function
 * uses auth.uid() and ignores anything the client claims about identity.
 */
export async function checkAndCreateMatch(
  _swiperId: string,
  postId: string
): Promise<{ match: Match | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc("create_match", { p_post_id: postId });
    if (error) return { match: null, error: error.message };
    const rows = (Array.isArray(data) ? data : data ? [data] : []) as Match[];
    return { match: rows[0] ?? null, error: null };
  } catch (err) {
    return { match: null, error: errMsg(err) };
  }
}

export async function getMatches(
  userId: string
): Promise<{ data: MatchWithPost[] | null; error: string | null }> {
  try {
    const { data: matches, error: matchesError } = await supabase
      .from("matches")
      .select("*")
      .or(`user1_id.eq.${userId},user2_id.eq.${userId}`)
      .order("created_at", { ascending: false });

    if (matchesError) return { data: null, error: matchesError.message };
    if (!matches?.length) return { data: [], error: null };

    // Both of a thread's projects are fetched, and which belongs to whom is
    // decided by owner_id rather than by slot.
    //
    // The slots are not aligned with the user columns. create_match
    // (07_matching.sql) writes post1_id = the post the CALLER swiped, which the
    // OTHER person owns, so post1_id belongs to user2 and vice versa, while
    // start_conversation (13_reach_out.sql) writes them aligned. Reading by
    // position was therefore wrong for every swipe thread, and the website
    // headed each conversation with the reader's OWN project. Mobile was fixed
    // and this file was missed, so the bug stayed live on the web.
    //
    // Resolving by owner is correct under both conventions, and for rows
    // written by the pre-07 client whatever order it used.
    const partials: { match: typeof matches[0]; otherUserId: string }[] = matches.map((m) => ({
      match: m,
      otherUserId: m.user1_id === userId ? m.user2_id : m.user1_id,
    }));

    const postIds = [
      ...new Set(
        matches.flatMap((m) => [m.post1_id, m.post2_id]).filter((id): id is string => !!id)
      ),
    ];
    // A failed lookup must not read as "every listing was removed", and must
    // not silently empty the list. Surface it instead.
    const { data: postsData, error: postsError } = postIds.length
      ? await supabase.from("collab_posts").select("*").in("id", postIds)
      : { data: [], error: null };
    if (postsError) return { data: null, error: postsError.message };
    const postsMap = new Map<string, CollabPost>(
      (postsData || []).map((p) => [p.id, p as CollabPost])
    );

    const creatorIds = [...new Set(partials.map((p) => p.otherUserId))];
    const creators = await fetchCreators(creatorIds);

    const matchIds = matches.map((m) => m.id);

    const [{ data: recentMsgs }, { data: reads }] = await Promise.all([
      supabase
        .from("messages")
        .select("*")
        .in("match_id", matchIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("match_reads")
        .select("match_id,last_read_at")
        .eq("user_id", userId)
        .in("match_id", matchIds),
    ]);

    const latestByMatch = new Map<string, Message>();
    for (const msg of (recentMsgs || []) as Message[]) {
      if (!latestByMatch.has(msg.match_id)) latestByMatch.set(msg.match_id, msg);
    }
    const readsByMatch = new Map<string, string>();
    for (const r of (reads || []) as { match_id: string; last_read_at: string }[]) {
      readsByMatch.set(r.match_id, r.last_read_at);
    }

    const enriched: MatchWithPost[] = [];
    for (const { match, otherUserId } of partials) {
      const slots = [match.post1_id, match.post2_id].filter((id): id is string => !!id);
      const posts = slots.map((id) => postsMap.get(id)).filter((p): p is CollabPost => !!p);
      // Theirs when it resolves, otherwise the project this thread is about,
      // which for a project reach-out is the recipient's own. Never drop the
      // thread: a deleted project used to make an open conversation vanish
      // from the list entirely, messages and all.
      const otherPost =
        posts.find((p) => p.owner_id === otherUserId) ??
        posts.find((p) => p.owner_id === userId) ??
        directMessagePost(otherUserId, match.created_at);
      enriched.push({
        ...match,
        other_user_id: otherUserId,
        other_post: otherPost,
        other_creator: creators.get(otherUserId) || UNKNOWN_CREATOR,
        last_message: latestByMatch.get(match.id) || null,
        last_read_at: readsByMatch.get(match.id) || null,
      });
    }

    return { data: enriched, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

/** Stand-in post for a conversation that isn't about a project, so the chat UI has a title. */
function directMessagePost(ownerId: string, createdAt: string): CollabPost {
  return {
    id: `direct-${ownerId}`,
    owner_id: ownerId,
    title: "Direct message",
    description: null,
    looking_for: null,
    location: null,
    compensation: null,
    media_urls: null,
    is_active: false,
    created_at: createdAt,
  };
}

export function isMatchUnread(match: MatchWithPost, userId: string): boolean {
  if (!match.last_message) return false;
  if (match.last_message.sender_id === userId) return false;
  if (!match.last_read_at) return true;
  return match.last_message.created_at > match.last_read_at;
}

// ============================================================
// Messages
// ============================================================

export async function getMessages(
  matchId: string
): Promise<{ data: Message[] | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("match_id", matchId)
      .order("created_at", { ascending: true });

    if (error) return { data: null, error: error.message };
    return { data: (data as Message[]) ?? [], error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export async function sendMessage(
  matchId: string,
  senderId: string,
  content: string
): Promise<{ data: Message | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("messages")
      .insert({ match_id: matchId, sender_id: senderId, content })
      .select()
      .single();

    if (error) return { data: null, error: error.message };
    return { data: data as Message, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export async function markMatchRead(matchId: string, userId: string): Promise<void> {
  try {
    await supabase.from("match_reads").upsert(
      { match_id: matchId, user_id: userId, last_read_at: new Date().toISOString() },
      { onConflict: "match_id,user_id" }
    );
  } catch {
    // best-effort; not surfaced to the user
  }
}

// ============================================================
// Profile
// ============================================================

export async function getProfile(
  userId: string
): Promise<{ data: Profile | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .single();

    if (error) return { data: null, error: error.message };
    return { data: data as Profile, error: null };
  } catch (err) {
    return { data: null, error: errMsg(err) };
  }
}

export async function updateProfile(
  userId: string,
  updates: {
    name?: string;
    role?: string;
    bio?: string;
    current_project?: string;
    skills?: string[];
    avatar_url?: string;
    portfolio_urls?: string[];
    vibes?: string[];
    instagram_url?: string | null;
    linkedin_url?: string | null;
  }
): Promise<{ error: string | null }> {
  try {
    // `.select("user_id")` is what makes a zero-row UPDATE detectable.
    //
    // PostgREST reports no error when an UPDATE matches nothing, so the plain
    // `.update(...).eq("user_id", userId)` returned error:null for an account
    // with no profiles row. handleSaveProfile then took the full success path:
    // "Profile saved!", a profile_saved analytics event and a
    // refresh_profile_verification call, with nothing written anywhere. The
    // same no-op also reached updatePortfolio, so added images reported
    // success and disappeared on reload.
    //
    // trg_create_profile_on_signup -> handle_new_user() now creates the row at
    // signup (verified: 0 orphaned accounts in production), so this should not
    // trigger any more. It stays because a save that writes nothing must never
    // read as a save — if the row goes missing again for any other reason, the
    // user sees a failure instead of a lie.
    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("user_id", userId)
      .select("user_id");
    if (error) return { error: error.message };
    if (!data?.length) {
      return {
        error: "We couldn't find your profile to save to. Try signing out and back in.",
      };
    }
    return { error: null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

/**
 * Replace the user's portfolio image list in one shot.
 * Pass the new ordered array of public URLs.
 */
export async function updatePortfolio(
  userId: string,
  portfolioUrls: string[]
): Promise<{ error: string | null }> {
  return updateProfile(userId, { portfolio_urls: portfolioUrls });
}

/**
 * Fetch just one creator's portfolio (for chat / detail views).
 */
export async function getCreatorPortfolio(
  userId: string
): Promise<{ urls: string[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("portfolio_urls")
      .eq("user_id", userId)
      .single();
    if (error) return { urls: [], error: error.message };
    return { urls: (data?.portfolio_urls as string[] | null) ?? [], error: null };
  } catch (err) {
    return { urls: [], error: errMsg(err) };
  }
}

// ============================================================
// Blocks & Reports
// ============================================================

export async function blockUser(
  blockerId: string,
  blockedId: string
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase
      .from("blocks")
      .insert({ blocker_id: blockerId, blocked_id: blockedId });
    if (error && error.code !== "23505") return { error: error.message };
    return { error: null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

export async function unblockUser(
  blockerId: string,
  blockedId: string
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase
      .from("blocks")
      .delete()
      .eq("blocker_id", blockerId)
      .eq("blocked_id", blockedId);
    return { error: error?.message ?? null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

export async function getBlockedUsers(
  blockerId: string
): Promise<{ data: CreatorInfo[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from("blocks")
      .select("blocked_id")
      .eq("blocker_id", blockerId);
    if (error) return { data: [], error: error.message };

    const ids = (data || []).map((r) => r.blocked_id as string);
    if (ids.length === 0) return { data: [], error: null };

    const creators = await fetchCreators(ids);
    return { data: Array.from(creators.values()), error: null };
  } catch (err) {
    return { data: [], error: errMsg(err) };
  }
}

export async function submitReport(
  reporterId: string,
  targetKind: "user" | "post" | "message",
  targetId: string,
  reason: ReportReason,
  details?: string
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.from("reports").insert({
      reporter_id: reporterId,
      target_kind: targetKind,
      target_id: targetId,
      reason,
      details: details || null,
    });
    return { error: error?.message ?? null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

// ============================================================
// Account deletion (App Store requirement 5.1.1(v))
// ============================================================

export async function deleteAccount(): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc("delete_account");
    if (error) return { error: error.message };
    await supabase.auth.signOut();
    return { error: null };
  } catch (err) {
    return { error: errMsg(err) };
  }
}

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Admin (internal)",
  robots: { index: false, follow: false },
};

/**
 * The Melange admin page (still at /internal/reports so the login cookie and
 * the bookmark keep working). Tabs:
 *
 *  - Reports: every report, who the reported person is and who invited
 *    them, and Remove account (suspends it: the login is banned, their
 *    posts come down, and they vanish from Discover). Undo is on Accounts.
 *  - Invites: invite anyone with a badge (Invited by Melange, Melange
 *    consultant, or "[school] alum, [year]"), and every invite anyone sent,
 *    open or used, with Cancel.
 *  - Schools: the college email domains (any .edu already counts as a
 *    student; this list names the school and adds alumni domains).
 *  - Accounts: find anyone by name or @username; suspend or restore.
 *
 * Server-only: it uses the service role key, behind ADMIN_REPORTS_KEY.
 */

const COOKIE_NAME = "admin_reports_session";
const PATH = "/internal/reports";
const SITE = "https://melange-psi.vercel.app";

type Tab = "reports" | "invites" | "schools" | "accounts" | "removals";

async function isAuthed(): Promise<boolean> {
  const adminKey = process.env.ADMIN_REPORTS_KEY;
  const store = await cookies();
  return !!adminKey && store.get(COOKIE_NAME)?.value === adminKey;
}

function adminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function authenticate(formData: FormData) {
  "use server";
  const key = formData.get("key");
  const adminKey = process.env.ADMIN_REPORTS_KEY;
  if (adminKey && key === adminKey) {
    const store = await cookies();
    store.set(COOKIE_NAME, adminKey, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: PATH,
      maxAge: 60 * 60 * 8, // 8h
    });
  }
}

/** Remove (suspend) or restore an account. */
async function setSuspended(formData: FormData) {
  "use server";
  if (!(await isAuthed())) return;
  const admin = adminClient();
  const userId = String(formData.get("user_id") || "");
  const suspend = formData.get("suspend") === "1";
  if (!admin || !userId) return;
  await admin.auth.admin.updateUserById(userId, { ban_duration: suspend ? "876000h" : "none" });
  await admin
    .from("profiles")
    .update(suspend ? { suspended_at: new Date().toISOString(), member_since: null } : { suspended_at: null, member_since: new Date().toISOString() })
    .eq("user_id", userId);
  // Their projects come off Discover. Restoring doesn't put them back: the
  // person can reopen what they still want up.
  if (suspend) await admin.from("collab_posts").update({ is_active: false }).eq("owner_id", userId);
  revalidatePath(PATH);
}

async function setReportStatus(formData: FormData) {
  "use server";
  if (!(await isAuthed())) return;
  const admin = adminClient();
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "");
  if (!admin || !id || !["pending", "reviewed", "dismissed"].includes(status)) return;
  await admin.from("reports").update({ status }).eq("id", id);
  revalidatePath(PATH);
}

async function adminInvite(formData: FormData) {
  "use server";
  if (!(await isAuthed())) return;
  const admin = adminClient();
  if (!admin) return;
  const email = String(formData.get("email") || "").trim().toLowerCase() || null;
  const badge = String(formData.get("badge") || "melange");
  const school = String(formData.get("school") || "").trim() || null;
  const year = Number(formData.get("grad_year") || 0) || null;
  if (!["melange", "consultant", "alum"].includes(badge)) return;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  const { data: token } = await admin.rpc("new_invite_token");
  if (typeof token !== "string") return;
  await admin.from("personal_invites").insert({
    token,
    inviter_id: null,
    email,
    badge,
    school: badge === "alum" ? school : null,
    grad_year: badge === "alum" ? year : null,
  });
  revalidatePath(PATH);
}

/** One link many friends can use (36_group_invite_links.sql). */
async function adminGroupInvite(formData: FormData) {
  "use server";
  if (!(await isAuthed())) return;
  const admin = adminClient();
  if (!admin) return;
  const uses = Math.min(1000, Math.max(2, Number(formData.get("max_uses") || 0) || 50));
  const days = Math.min(90, Math.max(1, Number(formData.get("days") || 0) || 30));
  const { data: token } = await admin.rpc("new_invite_token");
  if (typeof token !== "string") return;
  await admin.from("personal_invites").insert({
    token,
    inviter_id: null,
    email: null,
    badge: "melange",
    max_uses: uses,
    expires_at: new Date(Date.now() + days * 86400000).toISOString(),
  });
  revalidatePath(PATH);
}

async function adminCancelInvite(formData: FormData) {
  "use server";
  if (!(await isAuthed())) return;
  const admin = adminClient();
  const id = String(formData.get("id") || "");
  if (!admin || !id) return;
  // A group link has a used_at once anyone joins, so it's canceled by id alone.
  await admin.from("personal_invites").update({ canceled_at: new Date().toISOString() }).eq("id", id).is("canceled_at", null);
  revalidatePath(PATH);
}

async function addSchool(formData: FormData) {
  "use server";
  if (!(await isAuthed())) return;
  const admin = adminClient();
  const domain = String(formData.get("domain") || "").trim().toLowerCase().replace(/^@/, "");
  const school = String(formData.get("school") || "").trim();
  const kind = formData.get("kind") === "alumni" ? "alumni" : "student";
  if (!admin || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) || school.length < 2) return;
  await admin.from("school_domains").upsert({ domain, school, kind });
  revalidatePath(PATH);
}

async function removeSchool(formData: FormData) {
  "use server";
  if (!(await isAuthed())) return;
  const admin = adminClient();
  const domain = String(formData.get("domain") || "");
  if (!admin || !domain) return;
  await admin.from("school_domains").delete().eq("domain", domain);
  revalidatePath(PATH);
}

/** A server page renders once per request, so "now" is that request's time. */
function isPast(iso: string): boolean {
  return Date.parse(iso) <= Date.now();
}

type Person = {
  user_id: string;
  name: string | null;
  handle: string | null;
  badge: string | null;
  school: string | null;
  invited_by: string | null;
  suspended_at: string | null;
};

const btn = "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold";
const danger = "rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white";
const field = "rounded-lg border border-gray-300 px-3 py-2 text-sm";

function PersonLine({ p, people }: { p: Person | undefined; people: Map<string, Person> }) {
  if (!p) return <span className="text-gray-400">unknown account</span>;
  const inviter = p.invited_by ? people.get(p.invited_by) : undefined;
  return (
    <span>
      <strong>{p.name ?? "No name"}</strong> {p.handle ? <span className="text-gray-500">@{p.handle}</span> : null}
      {p.badge ? <span className="ml-2 text-xs text-gray-500">{p.badge}{p.school ? ` · ${p.school}` : ""}</span> : null}
      {p.invited_by ? (
        <span className="ml-2 text-xs text-gray-500">
          invited by {inviter ? `${inviter.name ?? ""} @${inviter.handle ?? ""}` : p.invited_by}
        </span>
      ) : null}
      {p.suspended_at ? <span className="ml-2 text-xs font-semibold text-red-700">removed</span> : null}
    </span>
  );
}

function SuspendButton({ p }: { p: Person | undefined }) {
  if (!p) return null;
  return (
    <form action={setSuspended} className="inline">
      <input type="hidden" name="user_id" value={p.user_id} />
      <input type="hidden" name="suspend" value={p.suspended_at ? "0" : "1"} />
      <button className={p.suspended_at ? btn : danger}>{p.suspended_at ? "Restore account" : "Remove account"}</button>
    </form>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  if (!(await isAuthed())) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <form action={authenticate} className="w-full max-w-xs space-y-3">
          <h1 className="text-lg font-semibold text-gray-900">Admin login</h1>
          <input type="password" name="key" placeholder="Admin key" autoComplete="off" className={`w-full ${field}`} />
          <button type="submit" className="w-full rounded-lg bg-gray-900 text-white text-sm font-medium py-2">
            Enter
          </button>
        </form>
      </div>
    );
  }

  const admin = adminClient();
  if (!admin) {
    return (
      <div className="min-h-screen p-8 max-w-lg mx-auto">
        <h1 className="text-xl font-bold text-red-700">Missing env</h1>
        <p className="text-sm text-gray-600 mt-2">
          Add SUPABASE_SERVICE_ROLE_KEY to Vercel / .env.local (server only, never expose to client).
        </p>
      </div>
    );
  }

  const sp = await searchParams;
  const tab: Tab = (["reports", "invites", "schools", "accounts", "removals"] as const).includes(sp.tab as Tab) ? (sp.tab as Tab) : "reports";
  const people = new Map<string, Person>();
  const loadPeople = async (ids: (string | null | undefined)[]) => {
    const want = [...new Set(ids.filter((i): i is string => !!i && !people.has(i)))];
    if (!want.length) return;
    const { data } = await admin
      .from("profiles")
      .select("user_id,name,handle,badge,school,invited_by,suspended_at")
      .in("user_id", want);
    for (const p of (data || []) as Person[]) people.set(p.user_id, p);
    // Inviters too, for the "invited by" line.
    const inviters = ((data || []) as Person[]).map((p) => p.invited_by).filter((i): i is string => !!i && !people.has(i));
    if (inviters.length) {
      const { data: inv } = await admin.from("profiles").select("user_id,name,handle,badge,school,invited_by,suspended_at").in("user_id", inviters);
      for (const p of (inv || []) as Person[]) people.set(p.user_id, p);
    }
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: "reports", label: "Reports" },
    { key: "invites", label: "Invites" },
    { key: "schools", label: "Schools" },
    { key: "accounts", label: "Accounts" },
    { key: "removals", label: "Removals" },
  ];

  let body: React.ReactNode = null;

  if (tab === "reports") {
    const { data: reports, error } = await admin.from("reports").select("*").order("created_at", { ascending: false }).limit(100);
    const rows = (reports || []) as {
      id: string;
      reporter_id: string;
      target_kind: string;
      target_id: string;
      reason: string;
      details: string | null;
      status: string;
      created_at: string;
    }[];
    // Who each report is about: the person, a post's owner, a message's sender.
    const postIds = rows.filter((r) => r.target_kind === "post").map((r) => r.target_id);
    const msgIds = rows.filter((r) => r.target_kind === "message").map((r) => r.target_id);
    const [{ data: posts }, { data: msgs }] = await Promise.all([
      postIds.length ? admin.from("collab_posts").select("id,owner_id,title").in("id", postIds) : Promise.resolve({ data: [] }),
      msgIds.length ? admin.from("messages").select("id,sender_id,content").in("id", msgIds) : Promise.resolve({ data: [] }),
    ]);
    const postMap = new Map(((posts || []) as { id: string; owner_id: string; title: string }[]).map((p) => [p.id, p]));
    const msgMap = new Map(((msgs || []) as { id: string; sender_id: string; content: string }[]).map((m) => [m.id, m]));
    const about = (r: (typeof rows)[number]) =>
      r.target_kind === "user" ? r.target_id : r.target_kind === "post" ? postMap.get(r.target_id)?.owner_id : msgMap.get(r.target_id)?.sender_id;
    await loadPeople([...rows.map(about), ...rows.map((r) => r.reporter_id)]);

    body = error ? (
      <p className="text-red-600 text-sm">{error.message}</p>
    ) : !rows.length ? (
      <p className="text-gray-500 text-sm">No reports yet.</p>
    ) : (
      <div className="space-y-3">
        {rows.map((r) => {
          const target = about(r);
          return (
            <div key={r.id} className="bg-white border border-gray-200 rounded-xl p-4 text-sm space-y-2">
              <div className="flex justify-between gap-2">
                <span className="font-semibold text-gray-900 capitalize">{r.status}</span>
                <span className="text-gray-400 text-xs">{new Date(r.created_at).toLocaleString()}</span>
              </div>
              <p>
                <span className="text-gray-500">About:</span> <PersonLine p={target ? people.get(target) : undefined} people={people} />
              </p>
              <p>
                <span className="text-gray-500">{r.target_kind === "user" ? "Profile" : r.target_kind === "post" ? "Post" : "Message"}:</span>{" "}
                {r.target_kind === "post" ? postMap.get(r.target_id)?.title : r.target_kind === "message" ? msgMap.get(r.target_id)?.content : null}
              </p>
              <p>
                <span className="text-gray-500">Reason:</span> {r.reason}
              </p>
              {r.details ? <p className="text-gray-700 whitespace-pre-wrap">{r.details}</p> : null}
              <p className="text-xs text-gray-500">
                Reported by <PersonLine p={people.get(r.reporter_id)} people={people} />
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <SuspendButton p={target ? people.get(target) : undefined} />
                {["reviewed", "dismissed"].map((s) => (
                  <form key={s} action={setReportStatus}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="status" value={s} />
                    <button className={btn}>Mark {s}</button>
                  </form>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (tab === "invites") {
    const { data: invites } = await admin.from("personal_invites").select("*").order("created_at", { ascending: false }).limit(300);
    const rows = (invites || []) as {
      id: string;
      token: string;
      inviter_id: string | null;
      email: string | null;
      badge: string;
      school: string | null;
      grad_year: number | null;
      created_at: string;
      expires_at: string;
      canceled_at: string | null;
      used_by: string | null;
      used_at: string | null;
      max_uses?: number | null;
      uses?: number;
    }[];
    await loadPeople([...rows.map((r) => r.inviter_id), ...rows.map((r) => r.used_by)]);
    const status = (r: (typeof rows)[number]) =>
      r.canceled_at
        ? "canceled"
        : r.max_uses
          ? (r.uses ?? 0) >= r.max_uses
            ? "full"
            : isPast(r.expires_at)
              ? "expired"
              : "open"
          : r.used_at
            ? "used"
            : isPast(r.expires_at)
              ? "expired"
              : "open";

    body = (
      <div className="space-y-6">
        <form action={adminInvite} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-gray-900">Invite someone</h2>
          <p className="text-gray-500">
            With an email, it only works for that email. Leave it empty for a one-time link you text yourself.
            Either way you copy the link below and send it.
          </p>
          <input name="email" type="email" placeholder="Their email (optional)" className={`w-full ${field}`} />
          <select name="badge" className={`w-full ${field}`} defaultValue="melange">
            <option value="melange">Invited by Melange</option>
            <option value="consultant">Melange consultant</option>
            <option value="alum">Recent grad: [school] alum, [year]</option>
          </select>
          <div className="flex gap-2">
            <input name="school" placeholder="School (recent grads)" className={`flex-1 ${field}`} />
            <input name="grad_year" inputMode="numeric" placeholder="Year" className={`w-24 ${field}`} />
          </div>
          <button className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Make invite</button>
        </form>

        <form action={adminGroupInvite} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-gray-900">Group link</h2>
          <p className="text-gray-500">
            One link for lots of friends: anyone can join with it until it&apos;s used up or expires. They show as
            &quot;Invited by Melange&quot;. Only send it to people you know; cancel it here any time.
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            <label className="flex items-center gap-2">
              Up to <input name="max_uses" inputMode="numeric" defaultValue="50" className={`w-20 ${field}`} /> people
            </label>
            <label className="flex items-center gap-2">
              for <input name="days" inputMode="numeric" defaultValue="30" className={`w-16 ${field}`} /> days
            </label>
          </div>
          <button className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Make group link</button>
        </form>

        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="bg-white border border-gray-200 rounded-xl p-3 text-sm flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold capitalize w-16">{status(r)}</span>
              <span>{r.max_uses ? `Group link · ${r.uses ?? 0} of ${r.max_uses} joined` : r.email ?? "Text link"}</span>
              <span className="text-gray-500">
                {r.badge === "melange" ? "Invited by Melange" : r.badge === "consultant" ? "Melange consultant" : r.badge === "alum" ? `${r.school ?? "?"} alum, ${r.grad_year ?? "?"}` : "Invited by a member"}
              </span>
              <span className="text-gray-500">
                from {r.inviter_id ? <PersonLine p={people.get(r.inviter_id)} people={people} /> : "Melange (admin)"}
              </span>
              {r.used_by && !r.max_uses ? (
                <span className="text-gray-500">
                  joined as <PersonLine p={people.get(r.used_by)} people={people} />
                </span>
              ) : null}
              <span className="font-mono text-xs text-gray-500">{`${SITE}/i/${r.token}`}</span>
              {status(r) === "open" ? (
                <form action={adminCancelInvite}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className={btn}>Cancel</button>
                </form>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tab === "schools") {
    const { data: schools } = await admin.from("school_domains").select("*").order("school");
    const rows = (schools || []) as { domain: string; school: string; kind: string }[];
    body = (
      <div className="space-y-6">
        <form action={addSchool} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 text-sm">
          <h2 className="font-semibold text-gray-900">Add a school email domain</h2>
          <p className="text-gray-500">
            Any .edu email already counts as a student. Add a domain here to show the school&apos;s name, to add
            an alumni domain (like alumni.usc.edu), or a school whose email isn&apos;t .edu.
          </p>
          <div className="flex flex-wrap gap-2">
            <input name="domain" placeholder="ucla.edu" className={`flex-1 ${field}`} />
            <input name="school" placeholder="UCLA" className={`flex-1 ${field}`} />
            <select name="kind" className={field} defaultValue="student">
              <option value="student">Students</option>
              <option value="alumni">Alumni</option>
            </select>
          </div>
          <button className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Add</button>
        </form>
        <div className="bg-white border border-gray-200 rounded-xl divide-y text-sm">
          {rows.map((r) => (
            <div key={r.domain} className="flex items-center justify-between gap-2 p-3">
              <span>
                <strong>{r.school}</strong> <span className="text-gray-500">{r.domain}</span>
                {r.kind === "alumni" ? <span className="ml-2 text-xs text-gray-500">alumni</span> : null}
              </span>
              <form action={removeSchool}>
                <input type="hidden" name="domain" value={r.domain} />
                <button className={btn}>Remove</button>
              </form>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tab === "accounts") {
    const q = (sp.q ?? "").trim().replace(/^@/, "");
    let list: Person[] = [];
    if (q) {
      const { data } = await admin
        .from("profiles")
        .select("user_id,name,handle,badge,school,invited_by,suspended_at")
        .or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,handle.ilike.%${q.replace(/[%,()]/g, "")}%`)
        .limit(50);
      list = (data || []) as Person[];
    } else {
      const { data } = await admin
        .from("profiles")
        .select("user_id,name,handle,badge,school,invited_by,suspended_at")
        .not("suspended_at", "is", null)
        .limit(100);
      list = (data || []) as Person[];
    }
    for (const p of list) people.set(p.user_id, p);
    await loadPeople(list.map((p) => p.invited_by));
    body = (
      <div className="space-y-4">
        <form className="flex gap-2">
          <input type="hidden" name="tab" value="accounts" />
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Name or @username" className={`flex-1 ${field}`} />
          <button className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Find</button>
        </form>
        {!q ? <p className="text-sm text-gray-500">Removed accounts:</p> : null}
        <div className="bg-white border border-gray-200 rounded-xl divide-y text-sm">
          {list.length ? (
            list.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between gap-2 p-3">
                <PersonLine p={p} people={people} />
                <SuspendButton p={p} />
              </div>
            ))
          ) : (
            <p className="p-3 text-gray-500">Nobody.</p>
          )}
        </div>
      </div>
    );
  }

  if (tab === "removals") {
    // Why a poster took someone off a project (33_project_teams.sql). Only here.
    const { data } = await admin.from("project_removals").select("*").order("created_at", { ascending: false }).limit(200);
    const rows = (data || []) as { id: string; post_id: string | null; user_id: string | null; removed_by: string | null; reason: string; created_at: string }[];
    await loadPeople([...rows.map((r) => r.user_id), ...rows.map((r) => r.removed_by)]);
    const postIds = rows.map((r) => r.post_id).filter((x): x is string => !!x);
    const { data: posts } = postIds.length ? await admin.from("collab_posts").select("id,title").in("id", postIds) : { data: [] };
    const title = new Map(((posts || []) as { id: string; title: string }[]).map((p) => [p.id, p.title]));
    body = rows.length ? (
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="bg-white border border-gray-200 rounded-xl p-3 text-sm space-y-1">
            <p>
              <PersonLine p={r.user_id ? people.get(r.user_id) : undefined} people={people} /> removed from{" "}
              <strong>{r.post_id ? title.get(r.post_id) ?? "a project" : "a deleted project"}</strong> by{" "}
              <PersonLine p={r.removed_by ? people.get(r.removed_by) : undefined} people={people} />
            </p>
            <p className="text-gray-700 whitespace-pre-wrap">&ldquo;{r.reason}&rdquo;</p>
            <p className="text-xs text-gray-400">{new Date(r.created_at).toLocaleString()}</p>
            <SuspendButton p={r.user_id ? people.get(r.user_id) : undefined} />
          </div>
        ))}
      </div>
    ) : (
      <p className="text-gray-500 text-sm">Nobody has been removed from a project.</p>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Melange admin</h1>
        <nav className="mb-6 flex gap-2">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={`${PATH}?tab=${t.key}`}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === t.key ? "bg-gray-900 text-white" : "bg-white border border-gray-300"}`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {body}
      </div>
    </div>
  );
}

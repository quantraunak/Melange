import { useCallback, useEffect, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check, MessagesSquare, Search, Share as ShareIcon, Star, UserPlus, X } from "lucide-react-native";

import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Input } from "@/components/ui/Input";
import { TextArea } from "@/components/ui/TextArea";
import { payLabel, projectDates, type CollabPost } from "@/lib/db";
import { searchPeople, type TaggablePerson } from "@/lib/stories";
import {
  acceptSpot,
  agreeToPlan,
  declineSpot,
  finishProject,
  getTeam,
  inviteToProject,
  leaveProject,
  pickForProject,
  requestToJoin,
  removeFromProject,
  setProjectStory,
  reviewTeammate,
  setCreditVisible,
  slotLabel,
  slotLeft,
  stillLooking,
  turnDown,
  type Team,
  type TeamMember,
} from "@/lib/teams";
import { getPendingSpot, setPendingSpot } from "@/lib/join";
import { shareProject } from "@/lib/share";
import { supabase } from "@/lib/supabase";
import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";

const DAY = 86400000;

/**
 * Everything about a project's team, on its page: who's on it, the open
 * spots, asking to join, the poster's requests and invites, Add people,
 * Share, the team plan, the project chat, finishing, credits and reviews.
 */
export function ProjectTeam({
  post,
  userId,
  ownerName,
  onChanged,
  startFinishing = false,
}: {
  post: CollabPost;
  /** Opened from "Finished it?" in a chat: open the finish sheet once the team loads. */
  startFinishing?: boolean;
  userId: string | null;
  ownerName: string;
  /** The post itself changed (filled, finished, hidden): reload it. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const [team, setTeam] = useState<Team>({ slots: [], members: [] });
  const [teamLoaded, setTeamLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [myReviews, setMyReviews] = useState<Record<string, number>>({});
  /** When the page opened; enough for "a month without activity". */
  const [openedAt] = useState(() => Date.now());

  const load = useCallback(() => {
    getTeam(post.id).then((t) => {
      setTeam(t);
      setTeamLoaded(true);
    });
  }, [post.id]);
  useEffect(load, [load]);

  const isOwner = !!userId && post.owner_id === userId;
  const me = team.members.find((m) => m.user_id === userId);
  const joined = team.members.filter((m) => m.status === "joined");
  const onTeam = isOwner || me?.status === "joined";
  const finished = !!post.finished_at;
  const filled = !!post.filled_at;

  // Once, when the team has loaded and there's someone to finish it with.
  const [autoOpened, setAutoOpened] = useState(false);
  useEffect(() => {
    if (!startFinishing || autoOpened || !isOwner || finished || !joined.length) return;
    setAutoOpened(true);
    setFinishing(true);
  }, [startFinishing, autoOpened, isOwner, finished, joined.length]);

  // My reviews of this team, so stars show what I already gave.
  useEffect(() => {
    if (!finished || !userId) return;
    supabase
      .from("project_reviews")
      .select("reviewee_id, rating")
      .eq("post_id", post.id)
      .eq("reviewer_id", userId)
      .then(({ data }) => setMyReviews(Object.fromEntries((data || []).map((r) => [r.reviewee_id as string, r.rating as number]))));
  }, [finished, userId, post.id]);

  /** Run a team action, then reload the team and the post. */
  const act = async (fn: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const err = await fn();
    setBusy(false);
    if (err) setError(err);
    load();
    onChanged();
  };

  // Someone else's open project: they can ask for a spot right here.
  const canAsk = !!userId && !isOwner && !me && !finished && !filled && post.is_active;
  const askable = canAsk ? team.slots.filter((s) => slotLeft(team, s.id) > 0) : [];

  // A spot picked on the shared web page before they had an account
  // (+native-intent, sign-up's paste): ask for it now, once.
  useEffect(() => {
    const pending = getPendingSpot();
    if (!teamLoaded || !userId || !pending || pending.postId !== post.id) return;
    setPendingSpot(null);
    if (canAsk && team.slots.some((s) => s.id === pending.slotId)) act(() => requestToJoin(pending.slotId));
    // act is recreated every render; running this once per load is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamLoaded, userId, post.id, canAsk]);

  const stale =
    isOwner && !finished && !filled && post.is_active &&
    openedAt - Date.parse(post.last_activity_at ?? post.created_at) > 30 * DAY;

  // Someone else's project: the page already shows the poster, who they're
  // looking for and a Message button. Show the team only once there is one,
  // plus my own request or invite.
  if (!isOwner && !joined.length && !me && !askable.length) return null;

  const share = () =>
    shareProject(post);


  return (
    <View style={styles.wrap}>
      <ErrorBanner message={error} />

      {stale ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Still looking for people?</Text>
          <Text style={styles.muted}>Nothing has happened on this project for a month. If you don&apos;t answer within a week, it comes off Discover.</Text>
          <View style={styles.row}>
            <Button title="Yes, keep it up" variant="primary" onPress={() => act(() => stillLooking(post.id, true))} style={{ flex: 1 }} />
            <Button title="No, hide it" variant="outline" onPress={() => act(() => stillLooking(post.id, false))} />
          </View>
        </View>
      ) : null}

      {/* The team and its spots */}
      <Text style={styles.eyebrow}>
        {finished ? "Made by" : filled ? (isOwner ? "Your team · in progress" : "The team · in progress") : isOwner ? "Your team and open spots" : "The team"}
      </Text>
      {isOwner && !finished && !team.slots.length ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No spots yet</Text>
          <Text style={styles.muted}>Add who you need (like 1 Photo, 2 Art) so people can see what&apos;s open and you can invite them.</Text>
          <Button title="Add spots" variant="outline" onPress={() => router.push({ pathname: "/post/edit/[id]", params: { id: post.id } })} />
        </View>
      ) : null}
      {isOwner ? (
        <PersonRow name="You" sub="Posted it" onPress={() => router.push({ pathname: "/profile/[userId]", params: { userId: post.owner_id, preview: "1" } })} />
      ) : null}
      {joined.map((m) => {
        const slot = team.slots.find((s) => s.id === m.slot_id);
        return (
          <PersonRow
            key={m.user_id}
            name={m.user_id === userId ? "You" : m.name}
            avatar={m.avatar_url}
            sub={slot ? slotLabel(slot) : "On the team"}
            onPress={() => router.push({ pathname: "/profile/[userId]", params: { userId: m.user_id } })}
            action={
              isOwner && !finished ? (
                <Pressable onPress={() => setRemoving(m)} hitSlop={10} accessibilityLabel={`Remove ${m.name}`}>
                  <X size={16} color={colors.iconFaint} />
                </Pressable>
              ) : null
            }
          />
        );
      })}

      {/* Open spots, for the poster. Others get them below, to ask for. */}
      {isOwner && !finished && !filled
        ? team.slots
            .filter((s) => slotLeft(team, s.id) > 0)
            .map((s) => (
              <View key={s.id} style={styles.openSpot}>
                <Text style={styles.openText}>
                  {slotLeft(team, s.id)} open · {slotLabel(s)}
                </Text>
              </View>
            ))
        : null}

      {/* Someone else's project: tap a spot to ask for it. */}
      {askable.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => act(() => requestToJoin(s.id))}
          disabled={busy}
          style={({ pressed }) => [styles.openSpot, styles.askSpot, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`Ask for the ${slotLabel(s)} spot`}
        >
          <Text style={styles.openText}>
            {slotLeft(team, s.id)} open · {slotLabel(s)}
          </Text>
          <Text style={styles.link}>Ask for this spot</Text>
        </Pressable>
      ))}

      {/* My own request, invite or pick */}
      {me && me.status !== "joined" ? (
        <View style={styles.card}>
          {me.status === "requested" ? (
            <>
              <PersonRow
                name="You"
                avatar={me.avatar_url}
                sub={`Asked for ${slotLabel(team.slots.find((s) => s.id === me.slot_id) ?? { category: "other", other_label: "a spot" })}`}
                onPress={() => {}}
              />
              <Text style={styles.muted}>Sent to {ownerName.split(" ")[0]}, who picks who joins. You&apos;ll get a notification.</Text>
              <Pressable onPress={() => act(() => declineSpot(post.id))} hitSlop={8}>
                <Text style={styles.link}>Take back my request</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.cardTitle}>
                {me.status === "picked" ? "You got picked! ✨" : `${ownerName.split(" ")[0]} invited you`} to join as{" "}
                {slotLabel(team.slots.find((s) => s.id === me.slot_id) ?? { category: "other", other_label: "part of the team" })}
              </Text>
              <View style={styles.row}>
                <Button title="Join the team" variant="primary" loading={busy} onPress={() => act(() => acceptSpot(post.id))} style={{ flex: 1 }} />
                <Button title="No thanks" variant="outline" onPress={() => act(() => declineSpot(post.id))} />
              </View>
            </>
          )}
        </View>
      ) : null}

      {/* The poster's requests and invites */}
      {isOwner && !finished
        ? team.members
            .filter((m) => m.status !== "joined")
            .map((m) => {
              const slot = team.slots.find((s) => s.id === m.slot_id);
              const label = slot ? slotLabel(slot) : "the team";
              return (
                <PersonRow
                  key={m.user_id}
                  name={m.name}
                  avatar={m.avatar_url}
                  sub={
                    m.status === "requested"
                      ? `Asked to join as ${label}${m.note ? `: "${m.note}"` : ""}`
                      : m.status === "invited"
                        ? `Invited as ${label} · waiting`
                        : `Picked as ${label} · waiting for them`
                  }
                  onPress={() => router.push({ pathname: "/profile/[userId]", params: { userId: m.user_id } })}
                  action={
                    m.status === "requested" ? (
                      <View style={styles.row}>
                        <Pressable onPress={() => act(() => pickForProject(post.id, m.user_id))} style={styles.smallBtn}>
                          <Text style={styles.smallBtnText}>Pick</Text>
                        </Pressable>
                        <Pressable onPress={() => act(() => turnDown(post.id, m.user_id))} hitSlop={8}>
                          <Text style={styles.link}>No</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable onPress={() => act(() => turnDown(post.id, m.user_id))} hitSlop={8}>
                        <Text style={styles.link}>Cancel</Text>
                      </Pressable>
                    )
                  }
                />
              );
            })
        : null}

      {/* Add people, share */}
      {isOwner && !finished ? (
        <View style={styles.row}>
          {!filled ? (
            <Pressable onPress={() => setAdding(true)} style={styles.outline} accessibilityRole="button">
              <UserPlus size={16} color={colors.text} />
              <Text style={styles.outlineText}>Add people</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={share} style={styles.outline} accessibilityRole="button">
            <ShareIcon size={16} color={colors.text} />
            <Text style={styles.outlineText}>Share project</Text>
          </Pressable>
        </View>
      ) : null}

      {/* The project chat */}
      {onTeam && (joined.length || isOwner) ? (
        <Pressable
          onPress={() => router.push({ pathname: "/project/[id]", params: { id: post.id } })}
          style={styles.outline}
          accessibilityRole="button"
        >
          <MessagesSquare size={16} color={colors.text} />
          <Text style={styles.outlineText}>Project chat</Text>
        </Pressable>
      ) : null}

      {/* The team plan */}
      {onTeam && joined.length && !finished ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Team plan</Text>
          <Text style={styles.micro}>An agreement between collaborators, not a legal contract.</Text>
          {joined.map((m) => {
            const slot = team.slots.find((s) => s.id === m.slot_id);
            return (
              <Text key={m.user_id} style={styles.body}>
                • {m.name.split(" ")[0]}: {slot ? slotLabel(slot) : "on the team"}
              </Text>
            );
          })}
          <Text style={styles.body}>• {ownerName.split(" ")[0]}: runs the project</Text>
          {projectDates(post) ? <Text style={styles.body}>• Timeline: {projectDates(post)}</Text> : null}
          <Text style={styles.body}>• Everyone gets credit</Text>
          {payLabel(post) ? <Text style={styles.body}>• {payLabel(post)}</Text> : null}
          <Text style={styles.muted}>
            Agreed: {[post.owner_agreed_at ? ownerName.split(" ")[0] : null, ...joined.filter((m) => m.agreed_at).map((m) => m.name.split(" ")[0])]
              .filter(Boolean)
              .join(", ") || "nobody yet"}
          </Text>
          {(isOwner && !post.owner_agreed_at) || (me?.status === "joined" && !me.agreed_at) ? (
            <Button title="Agree" variant="outline" leadingIcon={<Check size={16} color={colors.text} />} onPress={() => act(() => agreeToPlan(post.id))} />
          ) : null}
        </View>
      ) : null}

      {/* Leaving */}
      {me?.status === "joined" && !finished ? (
        <Pressable
          onPress={() =>
            Alert.alert("Leave this project?", "Your spot opens again for someone else.", [
              { text: "Stay", style: "cancel" },
              { text: "Leave", style: "destructive", onPress: () => act(() => leaveProject(post.id)) },
            ])
          }
          hitSlop={8}
        >
          <Text style={styles.danger}>Leave project</Text>
        </Pressable>
      ) : null}

      {/* Finishing */}
      {isOwner && !finished && joined.length ? (
        <Button title="Mark project finished" variant="outline" onPress={() => setFinishing(true)} />
      ) : null}

      {/* Finished: credit and reviews */}
      {finished && me?.status === "joined" ? (
        <View style={styles.switchRow}>
          <Text style={[styles.body, { flex: 1 }]}>Show my name in the credits</Text>
          <Switch value={me.credit_visible} onValueChange={(v) => act(() => setCreditVisible(post.id, v))} />
        </View>
      ) : null}
      {finished && onTeam ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Review your team</Text>
          <Text style={styles.muted}>Stars show on their profile.</Text>
          {[...(isOwner ? [] : [{ user_id: post.owner_id, name: ownerName }]), ...joined.filter((m) => m.user_id !== userId)].map((m) => (
            <ReviewRow
              key={m.user_id}
              name={m.name}
              given={myReviews[m.user_id]}
              onSave={async (rating, note) => {
                const err = await reviewTeammate(post.id, m.user_id, rating, note);
                if (err) setError(err);
                else setMyReviews((r) => ({ ...r, [m.user_id]: rating }));
              }}
            />
          ))}
        </View>
      ) : null}

      <AddPeopleSheet
        visible={adding}
        team={team}
        postId={post.id}
        onClose={() => setAdding(false)}
        onInvite={async (slotId, userIdToAdd) => {
          const err = await inviteToProject(slotId, userIdToAdd);
          load();
          return err;
        }}
      />
      <RemoveSheet
        member={removing}
        onClose={() => setRemoving(null)}
        onRemove={async (reason) => {
          if (!removing) return null;
          const err = await removeFromProject(post.id, removing.user_id, reason);
          if (!err) {
            setRemoving(null);
            load();
            onChanged();
          }
          return err;
        }}
      />
      <FinishSheet
        visible={finishing}
        onClose={() => setFinishing(false)}
        onFinish={async (link, onExplore, story) => {
          let err = await finishProject(post.id, link, onExplore);
          if (!err && story.trim()) err = await setProjectStory(post.id, story);
          if (!err) {
            setFinishing(false);
            load();
            onChanged();
          }
          return err;
        }}
      />
    </View>
  );
}

function PersonRow({
  name,
  avatar,
  sub,
  onPress,
  action,
}: {
  name: string;
  avatar?: string | null;
  sub: string;
  onPress: () => void;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.person}>
      <Pressable onPress={onPress} style={styles.personMain} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
        <Avatar creator={{ name, avatar_url: avatar ?? null }} size="sm" />
        <View style={{ flex: 1 }}>
          <Text style={styles.personName}>{name}</Text>
          <Text style={styles.muted}>{sub}</Text>
        </View>
      </Pressable>
      {action}
    </View>
  );
}

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange(n)} hitSlop={4} accessibilityLabel={`${n} stars`}>
          <Star size={24} color={colors.brandText} fill={n <= value ? colors.brandText : "transparent"} />
        </Pressable>
      ))}
    </View>
  );
}

function ReviewRow({ name, given, onSave }: { name: string; given?: number; onSave: (rating: number, note: string | null) => Promise<void> }) {
  const [rating, setRating] = useState(given ?? 0);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(!!given);
  return (
    <View style={styles.review}>
      <Text style={styles.personName}>{name.split(" ")[0]}</Text>
      <Stars value={rating} onChange={(n) => { setRating(n); setSaved(false); }} />
      {!saved && rating ? (
        <>
          <TextArea value={note} onChangeText={setNote} placeholder="A short note (optional)" numberOfLines={2} maxLength={500} />
          <Button
            title="Save review"
            variant="outline"
            onPress={async () => {
              await onSave(rating, note.trim() || null);
              setSaved(true);
            }}
          />
        </>
      ) : saved ? (
        <Text style={styles.muted}>Saved</Text>
      ) : null}
    </View>
  );
}

function SheetShell({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <X size={22} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.sheetBody}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

/**
 * Find someone on Melange by name or @username and invite them to a spot.
 * Also opened from the project chat's header.
 */
export function AddPeopleSheet({
  visible,
  team,
  postId,
  onClose,
  onInvite,
}: {
  visible: boolean;
  team: Team;
  postId: string;
  onClose: () => void;
  onInvite: (slotId: string, userId: string) => Promise<string | null>;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<TaggablePerson[]>([]);
  const [who, setWho] = useState<TaggablePerson | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const open = team.slots.filter((s) => slotLeft(team, s.id) > 0);

  useEffect(() => {
    const t = q.trim();
    if (!t) {
      setFound([]);
      return;
    }
    let live = true;
    const h = setTimeout(() => searchPeople(t).then(({ data }) => live && setFound(data)), 250);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [q]);

  return (
    <SheetShell visible={visible} title="Add people" onClose={onClose}>
      {msg ? <Text style={styles.body}>{msg}</Text> : null}
      {!who ? (
        <>
          <Input
            value={q}
            onChangeText={setQ}
            placeholder="Name or @username"
            autoCapitalize="none"
            autoCorrect={false}
            leading={<Search size={16} color={colors.iconFaint} />}
          />
          {found.map((p) => (
            <Pressable key={p.user_id} onPress={() => { setWho(p); setMsg(null); }} style={styles.personMain}>
              <Avatar creator={p} size="sm" />
              <Text style={styles.personName}>
                {p.name}
                {p.handle ? <Text style={styles.muted}>{`  @${p.handle}`}</Text> : null}
              </Text>
            </Pressable>
          ))}
          <Text style={styles.muted}>Can&apos;t find them? They might not be on Melange yet.</Text>
          <Button
            title="Invite a friend to Melange"
            variant="outline"
            leadingIcon={<UserPlus size={16} color={colors.text} />}
            onPress={() => {
              onClose();
              router.push({ pathname: "/invite", params: { post: postId } });
            }}
          />
        </>
      ) : (
        <>
          <Text style={styles.cardTitle}>Invite {who.name.split(" ")[0]} as…</Text>
          {open.length ? (
            open.map((s) => (
              <Button
                key={s.id}
                title={slotLabel(s)}
                variant="outline"
                onPress={async () => {
                  const err = await onInvite(s.id, who.user_id);
                  setMsg(err ?? `Invited ${who.name.split(" ")[0]}.`);
                  setWho(null);
                  setQ("");
                }}
              />
            ))
          ) : (
            <Text style={styles.muted}>
              {team.slots.length ? "Every spot is taken." : "This project has no spots yet."} Add one by tapping Edit project.
            </Text>
          )}
          <Pressable onPress={() => setWho(null)} hitSlop={8}>
            <Text style={styles.link}>Back</Text>
          </Pressable>
        </>
      )}
    </SheetShell>
  );
}

function RemoveSheet({
  member,
  onClose,
  onRemove,
}: {
  member: TeamMember | null;
  onClose: () => void;
  onRemove: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <SheetShell visible={!!member} title={`Remove ${member?.name.split(" ")[0] ?? ""}?`} onClose={onClose}>
      <Text style={styles.body}>Their spot opens again. Tell us why: only Melange sees this, not them.</Text>
      <TextArea value={reason} onChangeText={setReason} placeholder="e.g. Didn't show up to the shoot" numberOfLines={3} maxLength={500} />
      <ErrorBanner message={err} />
      <Button
        title="Remove from project"
        variant="primary"
        onPress={async () => {
          const e = await onRemove(reason);
          setErr(e);
          if (!e) setReason("");
        }}
      />
    </SheetShell>
  );
}

function FinishSheet({
  visible,
  onClose,
  onFinish,
}: {
  visible: boolean;
  onClose: () => void;
  onFinish: (link: string | null, onExplore: boolean, story: string) => Promise<string | null>;
}) {
  const [story, setStory] = useState("");
  const [link, setLink] = useState("");
  const [onExplore, setOnExplore] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  return (
    <SheetShell visible={visible} title="Mark it finished ✨" onClose={onClose}>
      <Text style={styles.body}>
        It comes off Discover, and everyone on the team can review each other. Add photos of the finished work by
        editing the project.
      </Text>
      <TextArea
        value={story}
        onChangeText={setStory}
        placeholder="Tell the story: what you made, who did what, how it went"
        numberOfLines={5}
        maxLength={2000}
      />
      <Input value={link} onChangeText={setLink} placeholder="Link to the finished work (optional)" autoCapitalize="none" keyboardType="url" />
      <View style={styles.switchRow}>
        <Text style={[styles.body, { flex: 1 }]}>Show it on Explore, in Made together</Text>
        <Switch value={onExplore} onValueChange={setOnExplore} />
      </View>
      <ErrorBanner message={err} />
      <Button title="Finished" variant="primary" onPress={async () => setErr(await onFinish(link.trim() || null, onExplore, story))} />
    </SheetShell>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  eyebrow: typography.eyebrow,
  spots: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  personMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 4 },
  personName: { ...typography.bodyStrong, color: colors.text },
  muted: { ...typography.caption, color: colors.textSecondary },
  micro: { ...typography.micro, color: colors.textSecondary },
  body: { ...typography.body, color: colors.text },
  link: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
  danger: { ...typography.caption, fontFamily: fonts.semibold, color: colors.dangerText },
  openSpot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.lineStrong,
  },
  openText: { ...typography.bodyStrong, color: colors.text },
  askSpot: { borderStyle: "solid", borderColor: colors.text },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.sm, backgroundColor: colors.text },
  smallBtnText: { ...typography.caption, fontFamily: fonts.semibold, color: colors.white },
  outline: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 46,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  outlineText: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
  },
  cardTitle: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  review: { gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: GUTTER, paddingVertical: spacing.lg },
  sheetTitle: { ...typography.headline, color: colors.text },
  sheetBody: { paddingHorizontal: GUTTER, paddingBottom: spacing.xl, gap: spacing.md },
});

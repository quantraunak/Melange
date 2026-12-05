import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ArrowLeft,
  Ban,
  Flag,
  MapPin,
  MessageCircle,
  Pencil,
  Settings as SettingsIcon,
  Share as ShareIcon,
  UserPlus,
} from "lucide-react-native";
import { supabase } from "@/lib/supabase";
import { badgeLine } from "@/lib/join";
import { categoryLabel } from "@/lib/categories";
import { getReviewsOf, getTeam, inviteToProject, slotLabel, slotLeft, type ProjectReview } from "@/lib/teams";
import { ProfileCode } from "@/components/ProfileCode";
import { PhotoViewer } from "@/components/PhotoViewer";
import { shareProfile } from "@/lib/share";
import { getProjectsWorkedOn, type WorkedOn } from "@/lib/projects";

import { Avatar } from "@/components/Avatar";
import { HeartButton } from "@/components/HeartButton";
import { IdentityLine } from "@/components/IdentityLine";
import {
  ProfileAbout,
  ProfileTrustSections,
  RatingLine,
} from "@/components/ProfileSections";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { useAuth } from "@/lib/auth";
import {
  blockUser,
  getMyPosts,
  getProfile,
  getProfileTrust,
  projectDates,
  type Profile,
  type ProfileTrust,
} from "@/lib/db";
import { sized } from "@/lib/imageUrl";
import {
  getOpenProjectsBy,
  getStoriesForUser,
  storyDate,
  type StoryWithAuthor,
} from "@/lib/stories";
import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";



type ProjectRow = {
  id: string;
  title: string;
  media_urls: string[] | null;
  project_start: string | null;
  project_end: string | null;
  location: string | null;
  is_active: boolean;
  finished_at: string | null;
  filled_at?: string | null;
};

/**
 * A profile, exactly as everyone sees it. Your own (the You tab) is the same
 * page with Edit, Settings and Invite friends instead of Message and Heart:
 * there is no separate "preview".
 *
 * It answers one question — is this person worth working with — with the
 * evidence: the photographs they stand behind, their links, what they have
 * made and with whom, what they have open now, and what people they actually
 * worked with said about them. The rating only counts reviews both people
 * wrote, so nobody can be rated by someone they never answered.
 *
 * Message opens a conversation without a match. Deliberately not here:
 * anything you can act on about your own account.
 */
export function ProfileScreen({
  viewedId,
  ownTab = false,
  bottomPad = 0,
}: {
  viewedId: string | null | undefined;
  /** The You tab: no back button. */
  ownTab?: boolean;
  bottomPad?: number;
}) {
  const router = useRouter();
  const { userId: me } = useAuth();
  const isMe = !!me && viewedId === me;
  const [inviter, setInviter] = useState<string | null>(null);
  const [allProjects, setAllProjects] = useState<ProjectRow[]>([]);
  const [reviews, setReviews] = useState<ProjectReview[]>([]);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [work, setWork] = useState<StoryWithAuthor[]>([]);
  const [city, setCity] = useState<string | null>(null);
  const [trust, setTrust] = useState<ProfileTrust | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [avatarOpen, setAvatarOpen] = useState(false);
  /** Projects someone else put them on. */
  const [workedOn, setWorkedOn] = useState<WorkedOn[]>([]);

  const load = useCallback(async () => {
    if (!viewedId) return;
    setLoading(true);
    const [p, stories, projects, t, on] = await Promise.all([
      getProfile(viewedId),
      getStoriesForUser(viewedId),
      getOpenProjectsBy(viewedId),
      getProfileTrust(viewedId),
      getProjectsWorkedOn(viewedId),
    ]);
    setWorkedOn(on);
    setProfile(p.data);
    if (p.data?.invited_by) {
      supabase
        .from("profiles")
        .select("name")
        .eq("user_id", p.data.invited_by)
        .maybeSingle()
        .then(({ data }) => setInviter((data?.name as string | undefined)?.split(" ")[0] ?? null));
    } else {
      setInviter(null);
    }
    // Every project they posted: open, and finished. (Hidden ones only on
    // your own profile.)
    supabase
      .from("collab_posts")
      .select("*")
      .eq("owner_id", viewedId)
      .order("created_at", { ascending: false })
      .then(({ data }) => setAllProjects((data || []) as ProjectRow[]));
    // Public reviews from teammates on finished projects.
    getReviewsOf(viewedId).then(setReviews);
    setError(p.error);
    setWork(stories.data);
    setTrust(t.data);
    // Profiles carry no city of their own, so the one on their most recent
    // open project stands in. It is the city they are actually working in,
    // which is the thing a reader wants to know anyway.
    setCity(projects.data?.find((pr) => pr.location)?.location ?? null);
    setLoading(false);
  }, [viewedId]);

  // Your own page reloads when you come back from Edit.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // One Share menu instead of four separate buttons. The share sheet has its
  // own "Copy", so there's no separate copy-link button.
  const [showCode, setShowCode] = useState(false);
  const openShare = () => {
    if (!profile) return;
    const shareIt = () => shareProfile(profile, isMe).then((e) => e && setError(e));
    if (!isMe) return void shareIt();
    Alert.alert("Share", undefined, [
      { text: "Share my profile", onPress: shareIt },
      ...(profile.handle ? [{ text: "Show my QR code", onPress: () => setShowCode(true) }] : []),
      { text: "Invite friends to Melange", onPress: () => router.push("/invite") },
      { text: "Cancel", style: "cancel" as const },
    ]);
  };

  // "Invite to my project": pick one of your open projects, then the spot.
  const inviteToMine = async () => {
    if (!me || !viewedId || !profile) return;
    const { data: mine } = await getMyPosts(me);
    const open = (mine || []).filter((p) => !p.finished_at && !p.filled_at);
    if (!open.length) {
      Alert.alert("No open projects", "Post a project first, then invite people to its spots.");
      return;
    }
    const first = profile.name.split(" ")[0];
    const pickSpot = async (postId: string, title: string) => {
      const team = await getTeam(postId);
      const spots = team.slots.filter((s) => slotLeft(team, s.id) > 0);
      if (!spots.length) {
        Alert.alert("Every spot is taken", `Add a spot to "${title}" by editing it.`);
        return;
      }
      Alert.alert(`Invite ${first} as…`, `On "${title}". They'll get a notification and can join or say no.`, [
        ...spots.slice(0, 4).map((sp) => ({
          text: slotLabel(sp),
          onPress: async () => {
            const err = await inviteToProject(sp.id, viewedId);
            Alert.alert(err ? "Couldn't invite" : "Invited ✨", err ?? `${first} can accept from Messages.`);
          },
        })),
        { text: "Cancel", style: "cancel" as const },
      ]);
    };
    if (open.length === 1) return pickSpot(open[0].id, open[0].title);
    Alert.alert(`Invite ${first} to which project?`, undefined, [
      ...open.slice(0, 3).map((p) => ({ text: p.title, onPress: () => pickSpot(p.id, p.title) })),
      { text: "Cancel", style: "cancel" as const },
    ]);
  };

  const block = () => {
    if (!me || !viewedId || !profile) return;
    Alert.alert(`Block ${profile.name.split(" ")[0]}?`, "You won't see each other on Melange, and they can't message you.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
        style: "destructive",
        onPress: async () => {
          const { error: err } = await blockUser(me, viewedId);
          if (err) setError(err);
          else router.back();
        },
      },
    ]);
  };

  const header = (
    <View style={styles.header}>
      {ownTab ? (
        <Text style={styles.headerTitle}>You</Text>
      ) : (
        <Pressable hitSlop={12} onPress={() => router.back()} accessibilityLabel="Back">
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
      )}
      {isMe ? (
        <Pressable hitSlop={12} accessibilityLabel="Settings" onPress={() => router.push("/account/settings")}>
          <SettingsIcon size={20} color={colors.text} />
        </Pressable>
      ) : viewedId ? (
        <View style={styles.headerActions}>
          <Pressable
            hitSlop={10}
            accessibilityLabel="Report this person"
            onPress={() => router.push({ pathname: "/report/[kind]/[id]", params: { kind: "user", id: viewedId } })}
          >
            <Flag size={18} color={colors.iconFaint} />
          </Pressable>
          <Pressable hitSlop={10} accessibilityLabel="Block this person" onPress={block}>
            <Ban size={18} color={colors.iconFaint} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  const openPerson = (id?: string) => {
    if (!id || id === viewedId) return;
    router.push({ pathname: "/profile/[userId]", params: { userId: id } });
  };

  // Archived posts (34_archive_posts.sql) are gone from profiles too.
  const shownProjects = allProjects.filter(
    (p) => !(p as { archived_at?: string | null }).archived_at && (isMe || p.is_active || p.finished_at)
  );

  if (loading && !profile) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        {header}
        <View style={styles.loading}>
          <ActivityIndicator color={colors.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        {header}
        <View style={styles.loading}>
          <ErrorBanner message={error || "We couldn't load this profile."} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {header}
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: spacing.xxxl + bottomPad }]}>
        {/* The photo, big: a profile is a person first. */}
        {profile.avatar_url ? (
          <Pressable
            onPress={() => setAvatarOpen(true)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${profile.name}'s photo, full screen`}
          >
            <Image source={{ uri: sized(profile.avatar_url, 800, 800) }} style={styles.hero} contentFit="cover" transition={160} />
          </Pressable>
        ) : null}
        <View style={styles.identity}>
          {profile.avatar_url ? null : <Avatar creator={{ name: profile.name, avatar_url: null }} size="xl" />}
          <PhotoViewer
            photos={profile.avatar_url ? [profile.avatar_url] : []}
            index={avatarOpen ? 0 : null}
            onClose={() => setAvatarOpen(false)}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>
              {profile.name}
            </Text>
            {city ? (
              <View style={styles.cityRow}>
                <MapPin size={13} color={colors.iconFaint} strokeWidth={1.8} />
                <Text style={styles.city}>
                  {city}
                </Text>
              </View>
            ) : null}
            <IdentityLine founding={profile.founding} scene={profile.scene} handle={profile.handle} />
            {reviews.length ? (
              <Text style={styles.stars}>
                ★ {(reviews.reduce((n, r) => n + r.rating, 0) / reviews.length).toFixed(1)} · {reviews.length}{" "}
                {reviews.length === 1 ? "review" : "reviews"}
              </Text>
            ) : null}
            {badgeLine(profile, inviter) ? <Text style={styles.badge}>{badgeLine(profile, inviter)}</Text> : null}
            {/* A school someone typed in without a school email: shown, not "verified". */}
            {profile.school && profile.badge !== "student" && profile.badge !== "alum" ? (
              <Text style={styles.city}>{profile.school}</Text>
            ) : null}
            <RatingLine trust={trust} />
          </View>
        </View>

        {/* What they make, on top: chips read as what someone IS. Who they
            want sits under it with its own label, so the two never blur. */}
        {profile.makes?.length ? (
          <View style={styles.makes}>
            {profile.makes.map((m) => (
              <View key={m} style={styles.makeChip}>
                <Text style={styles.makeText}>{categoryLabel(m, profile.makes_other)}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {profile.seeks?.length ? (
          <Text style={styles.line}>
            <Text style={styles.lineLabel}>Looking for: </Text>
            {profile.seeks.map((m) => categoryLabel(m, profile.seeks_other)).join(", ")}
          </Text>
        ) : null}
        {profile.grows?.length ? (
          <Text style={styles.line}>
            <Text style={styles.lineLabel}>Skills I want to build: </Text>
            {profile.grows.map((m) => categoryLabel(m, profile.grows_other)).join(", ")}
          </Text>
        ) : null}

        {isMe ? (
          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.85 }]}
              onPress={() => router.push("/account/edit-profile")}
              accessibilityRole="button"
            >
              <Pencil size={16} color={colors.onBrand} />
              <Text style={styles.messageText}>Edit</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.outlineBtn, pressed && { opacity: 0.85 }]}
              onPress={openShare}
              accessibilityRole="button"
            >
              <ShareIcon size={16} color={colors.text} />
              <Text style={styles.outlineText}>Share</Text>
            </Pressable>
          </View>
        ) : null}

        {profile.user_id !== me ? (
          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.85 }]}
              onPress={() =>
                router.push({
                  pathname: "/message/[userId]",
                  params: { userId: profile.user_id, origin: "profile" },
                })
              }
              accessibilityRole="button"
            >
              <MessageCircle size={18} color={colors.onBrand} />
              <Text style={styles.messageText}>Message {profile.name.split(" ")[0]}</Text>
            </Pressable>
            <HeartButton kind="profile" targetId={profile.user_id} ownerId={profile.user_id} label />
          </View>
        ) : null}
        {/* Someone else's profile: one line under Message and Heart. */}
        {!isMe ? (
          <View style={styles.linkRow}>
            <Pressable onPress={inviteToMine} style={({ pressed }) => [styles.shareRow, pressed && { opacity: 0.6 }]} hitSlop={8} accessibilityRole="button">
              <UserPlus size={15} color={colors.brandText} />
              <Text style={styles.shareText}>Invite to my project</Text>
            </Pressable>
            <Pressable onPress={openShare} style={({ pressed }) => [styles.shareRow, pressed && { opacity: 0.6 }]} hitSlop={8} accessibilityRole="button">
              <ShareIcon size={15} color={colors.brandText} />
              <Text style={styles.shareText}>Share</Text>
            </Pressable>
          </View>
        ) : null}
        {profile.handle ? <ProfileCode handle={profile.handle} visible={showCode} onClose={() => setShowCode(false)} /> : null}

        <ProfileAbout profile={profile} />

        <View style={styles.block}>
          <Text style={styles.eyebrow}>Showcase</Text>
          <Text style={styles.hint}>Things {profile.name.split(" ")[0]} has made, and who with.</Text>
          {work.length === 0 ? (
            <Text style={styles.muted}>Nothing posted yet.</Text>
          ) : (
            work.map((w) => {
              /* Everyone on it except the person whose page this is. Without
                 the exclusion a piece someone else credited you on reads
                 "with <you>", which is the one name the reader already has. */
              const names = [
                ...(w.author_id === viewedId ? [] : [w.author.name]),
                ...w.credits
                  .filter((c) => (c.user_id ? c.user_id !== viewedId : c.name !== profile.name))
                  .map((c) => c.name),
              ].filter(Boolean);
              return (
                <Pressable
                  key={w.id}
                  onPress={() => router.push({ pathname: "/story/[id]", params: { id: w.id } })}
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
                >
                  {w.media_urls[0] ? (
                    <Image
                      source={{ uri: sized(w.media_urls[0], 44, 44) }}
                      style={styles.thumb}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Text style={styles.thumbLetter}>{w.title.trim().slice(0, 1).toUpperCase()}</Text>
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>
                      {w.title}
                    </Text>
                    {names.length ? (
                      <Text style={styles.rowMeta}>
                        with {names.slice(0, 3).join(", ")}
                      </Text>
                    ) : null}
                  </View>
                  {storyDate(w) ? (
                    <Text style={[styles.rowWhen, styles.rowWhenWrap]}>{storyDate(w)}</Text>
                  ) : null}
                </Pressable>
              );
            })
          )}
        </View>

        {shownProjects.length ? (
          <View style={styles.block}>
            <Text style={styles.eyebrow}>Projects</Text>
            {shownProjects.map((pr) => (
              <Pressable
                key={pr.id}
                onPress={() => router.push({ pathname: "/post/[id]", params: { id: pr.id } })}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
              >
                {pr.media_urls?.[0] || profile.avatar_url ? (
                  <Image
                    // No photos: the poster's (this person's) profile photo.
                    source={{ uri: sized(pr.media_urls?.[0] || profile.avatar_url || undefined, 44, 44) }}
                    style={styles.thumb}
                    contentFit="cover"
                  />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]}>
                    <Text style={styles.thumbLetter}>{pr.title.trim().slice(0, 1).toUpperCase()}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    {pr.title}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {pr.finished_at
                      ? "Finished"
                      : pr.filled_at
                        ? "In progress"
                        : !pr.is_active
                        ? "Hidden from Discover"
                        : `Open${projectDates(pr) ? ` · ${projectDates(pr)}` : ""}`}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {workedOn.length ? (
          <View style={styles.block}>
            <Text style={styles.eyebrow}>Worked on</Text>
            {workedOn.map((w) => (
              <Pressable
                key={w.post_id}
                onPress={() => router.push({ pathname: "/post/[id]", params: { id: w.post_id } })}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
              >
                <View style={[styles.thumb, styles.thumbEmpty]}>
                  <Text style={styles.thumbLetter}>{w.title.trim().slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{w.title}</Text>
                  <Text style={styles.rowMeta}>{w.finished_at ? "Finished" : "In progress"}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {reviews.length ? (
          <View style={styles.block}>
            <Text style={styles.eyebrow}>Reviews</Text>
            {reviews.map((r) => (
              <Pressable
                key={`${r.post_id}-${r.reviewer_id}`}
                onPress={() => openPerson(r.reviewer_id)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    {"★".repeat(r.rating)}
                    {"☆".repeat(5 - r.rating)} · {r.reviewer_name.split(" ")[0]}
                  </Text>
                  {r.note ? <Text style={styles.rowMeta}>{r.note}</Text> : null}
                  {r.post_title ? <Text style={styles.rowWhen}>{r.post_title}</Text> : null}
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        <ProfileTrustSections trust={trust} onOpenPerson={openPerson} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerTitle: { ...typography.headline, color: colors.text },
  stars: { ...typography.caption, fontFamily: fonts.semibold, color: colors.text, marginTop: spacing.xs },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  badge: { ...typography.caption, fontFamily: fonts.semibold, color: colors.text, marginTop: spacing.xs },
  makes: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  makeChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.sm, backgroundColor: colors.text },
  makeText: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.white },
  line: { ...typography.body, color: colors.text, marginTop: spacing.sm },
  lineLabel: { ...typography.caption, fontFamily: fonts.semibold, color: colors.textSecondary },
  outlineBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 48,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  outlineText: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: GUTTER,
    paddingVertical: spacing.md,
  },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: GUTTER },
  scroll: { paddingHorizontal: GUTTER, paddingBottom: spacing.xxxl },

  identity: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  hero: { width: "100%", aspectRatio: 1, borderRadius: radii.lg, backgroundColor: colors.surfaceSunken, marginBottom: spacing.lg },
  name: { ...typography.display2, color: colors.text },
  cityRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.xs },
  city: { ...typography.caption, color: colors.textSecondary },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.lg },
  linkRow: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.lg },
  shareRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.md, alignSelf: "flex-start" },
  shareText: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
  messageBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.brand,
  },
  messageText: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.onBrand },


  block: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: spacing.lg,
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  eyebrow: { ...typography.eyebrow, color: colors.textSecondary },
  hint: { ...typography.caption, color: colors.textTertiary, marginTop: -4 },
  muted: { ...typography.caption, color: colors.textSecondary },


  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowTitle: { ...typography.bodyStrong, color: colors.text },
  rowWhenWrap: { alignSelf: "flex-start", paddingTop: 2 },
  rowMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 1 },
  rowWhen: { ...typography.micro, color: colors.textTertiary },
  thumb: { width: 44, height: 44, borderRadius: radii.photo, backgroundColor: colors.bg },
  // No photo: the title's first letter in the serif, on paper.
  thumbEmpty: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  thumbLetter: { ...typography.display2 },
});

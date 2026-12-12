import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WholeImage } from "@/components/WholeImage";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "@/lib/nav";
import {
  CalendarDays,
  ChevronRight,
  Eye,
  MessageCircle,
  Flag,
  MapPin,
  Pencil,
  Share as ShareIcon,
  Users,
  Wallet,
  X,
} from "lucide-react-native";

import { PhotoViewer } from "@/components/PhotoViewer";
import { Avatar } from "@/components/Avatar";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { colors, fonts, radii, shadows, typography } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { sceneLabel } from "@/lib/scenes";
import {
  payLabel,
  projectDates,
  projectPlace,
  projectRoles,
  updatePost,
  type CollabPost,
  type CreatorInfo,
} from "@/lib/db";
import { ProjectTeam } from "@/components/ProjectTeam";
import { shareProject } from "@/lib/share";
import { GroupInviteCard } from "@/components/GroupInviteCard";

const { width } = Dimensions.get("window");
const HERO_H = 400;

type Loaded = {
  post: CollabPost;
  creator: CreatorInfo | null;
};

export default function ProjectDetailScreen() {
  const { id, posted, finish } = useLocalSearchParams<{ id: string; posted?: string; finish?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();

  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const { data: post, error: pErr } = await supabase
      .from("collab_posts")
      .select("*")
      .eq("id", id)
      .single();
    if (pErr || !post) {
      setError(pErr?.message || "Project not found");
      setLoading(false);
      return;
    }
    const { data: prof } = await supabase
      .from("profiles")
      .select("user_id,name,role,avatar_url,verification_status")
      .eq("user_id", (post as CollabPost).owner_id)
      .maybeSingle();
    setData({
      post: post as CollabPost,
      creator: prof
        ? {
            user_id: prof.user_id,
            name: prof.name,
            role: prof.role,
            avatar_url: prof.avatar_url,
            verification_status: prof.verification_status ?? "none",
          }
        : null,
    });
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const [ownerBusy, setOwnerBusy] = useState(false);

  /** Hide from Discover (or show again) without finishing. */
  const setOpen = async (open: boolean) => {
    if (!data) return;
    setOwnerBusy(true);
    const { error: err } = await updatePost(data.post.id, { is_active: open });
    setOwnerBusy(false);
    if (err) setError(err);
    else load();
  };


  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.loading}>
          <ActivityIndicator color={colors.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.loading}>
          <ErrorBanner message={error || "Not found"} />
          <Pressable onPress={() => goBack(router)} style={styles.closeInline}>
            <Text style={styles.closeInlineText}>Close</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const { post, creator } = data;
  // A project with no photos shows its poster's profile photo instead.
  const photos = post.media_urls?.length ? post.media_urls : creator?.avatar_url ? [creator.avatar_url] : [];
  const isMine = !!userId && post.owner_id === userId;
  const roles = projectRoles(post);
  const dates = projectDates(post);
  const pay = payLabel(post);
  const place = projectPlace(post, sceneLabel);
  const detail = post.pay_type && post.compensation ? post.compensation : null;

  return (
    <View style={styles.safe}>
      <PhotoViewer photos={photos} index={viewing} onClose={() => setViewing(null)} />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.hero}>
          {photos.length ? (
            <FlatList
              data={photos}
              keyExtractor={(u, i) => `${i}-${u}`}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              renderItem={({ item, index: i }) => (
                <Pressable onPress={() => setViewing(i)} accessibilityLabel="Open photo full screen">
                  <WholeImage uri={item} style={styles.heroImg} />
                </Pressable>
              )}
            />
          ) : (
            // No photos: the title, set large on paper, is the poster.
            <View style={[styles.heroImg, styles.placeholder]}>
              <Text style={styles.placeholderTitle}>
                {post.title}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.body}>
          {/* Who posted it, first: tap for their profile. */}
          {creator ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/profile/[userId]",
                  params: isMine ? { userId: post.owner_id, preview: "1" } : { userId: post.owner_id },
                })
              }
              accessibilityRole="button"
              accessibilityLabel={isMine ? "Your profile" : `${creator.name}'s profile`}
              style={({ pressed }) => [styles.by, pressed && { opacity: 0.7 }]}
            >
              <Avatar creator={creator} size="md" />
              <View style={{ flex: 1 }}>
                <Text style={styles.byName} numberOfLines={1}>
                  {isMine ? "You" : creator.name}
                  {creator.verification_status === "verified" ? " ✓" : ""}
                </Text>
                {creator.role && creator.role !== "other" ? <Text style={styles.byRole}>{creator.role}</Text> : null}
              </View>
              <ChevronRight size={18} color={colors.iconFaint} />
            </Pressable>
          ) : null}
          {photos.length ? <Text style={styles.title}>{post.title}</Text> : null}
          {post.description ? <Text style={styles.logline}>{post.description}</Text> : null}
          {/* Finished: the story the team wrote, and the link to the work. */}
          {post.finished_at && (post.finished_story || post.finished_link) ? (
            <View style={styles.story}>
              <Text style={styles.eyebrow}>The story</Text>
              {post.finished_story ? <Text style={styles.storyText}>{post.finished_story}</Text> : null}
              {post.finished_link ? (
                <Pressable onPress={() => Linking.openURL(/^https?:\/\//.test(post.finished_link ?? "") ? post.finished_link! : `https://${post.finished_link}`).catch(() => {})}>
                  <Text style={styles.storyLink}>See the finished work</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={styles.facts}>
            {roles.length ? (
              <Fact icon={<Users size={16} color={colors.iconFaint} />} label="Looking for" value={roles.join(", ")} />
            ) : null}
            {dates ? <Fact icon={<CalendarDays size={16} color={colors.iconFaint} />} label="When" value={dates} /> : null}
            {place ? <Fact icon={<MapPin size={16} color={colors.iconFaint} />} label="Where" value={place} /> : null}
            {pay ? (
              <Fact
                icon={<Wallet size={16} color={colors.iconFaint} />}
                label="Pay"
                value={detail ? `${pay} · ${detail}` : pay}
              />
            ) : null}
            {!dates && !place && !pay && !roles.length ? (
              <Text style={styles.factsEmpty}>No dates or pay listed yet. Ask in chat.</Text>
            ) : null}
          </View>

          {isMine ? (
            <View style={styles.previewNote}>
              <Eye size={16} color={colors.brandText} />
              <Text style={styles.previewNoteText}>
                {posted === "1"
                  ? "Posted. It's on Discover now, and you can find it any time under Projects on your You tab."
                  : "Preview: this is how your project looks to everyone else."}
                {post.is_active ? "" : " It's inactive, so nobody else sees it right now."}
              </Text>
            </View>
          ) : null}

          {isMine && posted === "1" && userId ? (
            <GroupInviteCard
              userId={userId}
              intro="Need people who aren't on Melange yet? Send one link to a group chat: up to 20 friends can join with it, for 2 weeks, and find your project on Discover."
            />
          ) : null}

          <ProjectTeam
            post={post}
            userId={userId}
            ownerName={creator?.name ?? "The poster"}
            onChanged={load}
            startFinishing={finish === "1"}
          />


          <Text style={styles.posted}>Posted {new Date(post.created_at).toLocaleDateString()}</Text>
          <ErrorBanner message={error} />
        </View>

        {/* Action bar: flows after the content, and sits at the bottom when the
            content is short, so there is never a dead gap above it. */}
        {!isMine ? (
          <View style={[styles.applyBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/message/[userId]",
                  params: { userId: post.owner_id, origin: "project", originId: post.id, about: post.title },
                })
              }
              style={({ pressed }) => [styles.applyBtn, pressed && { transform: [{ scale: 0.97 }] }]}
              accessibilityRole="button"
            >
              <MessageCircle size={20} color={colors.white} />
              <Text style={styles.applyText}>Message {creator?.name.split(" ")[0] ?? "them"}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.applyBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <Pressable
              onPress={() => router.push({ pathname: "/post/edit/[id]", params: { id: post.id } })}
              style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
            >
              <Pencil size={16} color={colors.accentInk} />
              <Text style={styles.messageText}>Edit project</Text>
            </Pressable>
            {!post.finished_at && !post.filled_at ? (
              <Pressable
                onPress={() => setOpen(!post.is_active)}
                disabled={ownerBusy}
                style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
              >
                <Text style={styles.messageText}>
                  {post.is_active ? "Hide from Discover" : "Show on Discover again"}
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Top bar over the poster */}
      <View style={[styles.topBar, { top: insets.top + 8 }]}>
        <Pressable onPress={() => goBack(router)} style={styles.glassBtn} accessibilityLabel="Close">
          <X size={20} color={colors.text} />
        </Pressable>
        <View style={styles.topRight}>
          <Pressable
            onPress={() => shareProject(post)}
            style={styles.glassBtn}
            accessibilityLabel="Share project"
          >
            <ShareIcon size={18} color={colors.text} />
          </Pressable>
          {isMine ? (
            <Pressable
              onPress={() => router.push({ pathname: "/post/edit/[id]", params: { id: post.id } })}
              style={styles.glassBtn}
              accessibilityLabel="Edit project"
            >
              <Pencil size={18} color={colors.text} />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => router.push({ pathname: "/report/[kind]/[id]", params: { kind: "post", id: post.id } })}
              style={styles.glassBtn}
              accessibilityLabel="Report this project"
            >
              <Flag size={18} color={colors.text} />
            </Pressable>
          )}
        </View>
      </View>

    </View>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={styles.fact}>
      {icon}
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  closeInline: { paddingVertical: 8 },
  closeInlineText: { color: colors.textSecondary, fontFamily: fonts.semibold },
  hero: { height: HERO_H, width, backgroundColor: colors.surfaceSunken },
  heroImg: { width, height: HERO_H },
  placeholder: { justifyContent: "flex-end", paddingHorizontal: 20, paddingBottom: 8, backgroundColor: colors.bg },
  placeholderTitle: { ...typography.display1 },
  topBar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  glassBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    ...shadows.float,
  },
  body: { paddingHorizontal: 20, gap: 14, marginTop: 16 },
  title: { ...typography.display2, marginTop: 2 },
  logline: { ...typography.body, color: colors.textSecondary },
  facts: {
    paddingVertical: 14,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  fact: { flexDirection: "row", alignItems: "center", gap: 10 },
  factLabel: { ...typography.caption, width: 84 },
  factValue: { ...typography.body, flex: 1, fontFamily: fonts.semibold },
  factsEmpty: typography.caption,
  by: { flexDirection: "row", alignItems: "center", gap: 10 },
  topRight: { flexDirection: "row", gap: 8 },
  eyebrow: typography.eyebrow,
  byName: { ...typography.bodyStrong, color: colors.text },
  byRole: typography.caption,
  posted: { ...typography.micro, marginTop: 4 },
  scrollContent: { flexGrow: 1 },
  applyBar: {
    marginTop: "auto",
    paddingHorizontal: 16,
    paddingTop: 20,
    gap: 10,
  },
  messageBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 50,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  messageText: { ...typography.bodyStrong, color: colors.text },
  gate: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.sm,
    backgroundColor: colors.accentSoft,
  },
  gateLine: { ...typography.caption, flex: 1, fontFamily: fonts.semibold, color: colors.accentInk },
  gateAction: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
  members: { gap: 8 },
  story: { gap: 6 },
  storyText: { ...typography.body, color: colors.text },
  storyLink: { ...typography.body, fontFamily: fonts.semibold, color: colors.brandText },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  memberWho: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  memberName: { ...typography.bodyStrong, color: colors.text, flexShrink: 1 },
  memberRole: { ...typography.caption, fontFamily: fonts.regular, color: colors.textSecondary },
  memberHint: { ...typography.caption, color: colors.textSecondary },
  ownerLink: { alignSelf: "center", paddingVertical: 6 },
  ownerLinkText: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
  previewNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  previewNoteText: { ...typography.caption, flex: 1, color: colors.brandText },
  applyBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 56,
    borderRadius: radii.md,
    backgroundColor: colors.brand,
  },
  applyText: { ...typography.headline, color: colors.white },
  applied: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 56 },
  appliedText: { ...typography.caption, color: colors.text, fontFamily: fonts.semibold },
});

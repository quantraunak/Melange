import { type ReactNode, useCallback, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

/**
 * Whether this person has put anything up yet: a project, an Explore post, an
 * event, or a spot on someone else's project team. Any of those counts, so
 * someone who posted on Explore isn't asked "what project are you working
 * on?". Re-checked every time the screen comes into focus, so the reminder
 * goes away the moment they post. `null` until known, and stays `null` if a
 * check fails: nobody gets reminded on a guess.
 */
export function useHasPosted(userId: string | null): boolean | null {
  const [posted, setPosted] = useState<boolean | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let alive = true;
      const one = (table: string, col: string) =>
        supabase.from(table).select(col, { head: true, count: "exact" }).eq(col, userId).limit(1);
      Promise.all([
        one("collab_posts", "owner_id"),
        one("collab_stories", "author_id"),
        one("events", "host_id"),
        one("project_members", "user_id"),
      ])
        .then((results) => {
          if (!alive) return;
          if (results.some((r) => (r.count ?? 0) > 0)) return setPosted(true);
          // Only "no" when every check answered.
          if (results.every((r) => !r.error)) setPosted(false);
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [userId])
  );
  return posted;
}

// Counted once per launch (module scope survives remounts).
let launchCounted: Promise<number> | null = null;
function countLaunch(): Promise<number> {
  if (!launchCounted) {
    launchCounted = AsyncStorage.getItem("app-opens")
      .then((raw) => {
        const n = (Number(raw) || 0) + 1;
        AsyncStorage.setItem("app-opens", String(n)).catch(() => {});
        return n;
      })
      .catch(() => 1);
  }
  return launchCounted;
}
let shownThisLaunch = false;

const offKey = (userId: string) => `post-reminder-off:${userId}`;

/** "I'm only looking for projects": the post reminder never shows again. */
export function turnOffPostReminder(userId: string): void {
  AsyncStorage.setItem(offKey(userId), "1").catch(() => {});
}

/**
 * The one reminder to post a project (there used to be a popup and a card).
 * It shows until you post, or until you tap "I'm only looking for projects",
 * and then never again; otherwise at most once every 10 times you open the
 * app. `after` is what the slot shows otherwise (the notifications ask).
 */
export function FirstPostNudge({
  posted,
  userId,
  after,
}: {
  posted: boolean | null;
  userId: string | null;
  top?: number;
  after?: ReactNode;
}) {
  const router = useRouter();
  const [popup, setPopup] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!userId || posted !== false || shownThisLaunch) return;
      let live = true;
      // A beat after focus: right after posting, Discover still thinks you
      // haven't until its re-check lands.
      const t = setTimeout(async () => {
        const [off, opens] = await Promise.all([
          AsyncStorage.getItem(offKey(userId)).catch(() => null),
          countLaunch(),
        ]);
        if (!live || off === "1" || shownThisLaunch) return;
        // Opens 1, 11, 21...: at most once every ten.
        if ((opens - 1) % 10 !== 0) return;
        shownThisLaunch = true;
        setPopup(true);
      }, 900);
      return () => {
        live = false;
        clearTimeout(t);
      };
    }, [userId, posted])
  );

  const close = () => setPopup(false);
  const post = () => {
    setPopup(false);
    router.push("/post/new");
  };
  const never = () => {
    setPopup(false);
    if (userId) AsyncStorage.setItem(offKey(userId), "1").catch(() => {});
  };

  return (
    <>
      {after ?? null}
      <Modal visible={popup && posted === false} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.scrim}>
          <View style={styles.modal} accessibilityViewIsModal>
            <Text style={styles.modalTitle}>What project are you working on? ☆</Text>
            <Text style={styles.modalBody}>
              A model building a portfolio who needs a stylist and a photographer? A short film that
              needs an editor? Post it and say who you want to work with.
            </Text>
            <Pressable
              onPress={post}
              style={({ pressed }) => [styles.modalBtn, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
            >
              <Plus size={18} color={colors.onBrand} />
              <Text style={styles.modalBtnText}>Post a project</Text>
            </Pressable>
            <Pressable onPress={() => { setPopup(false); router.push("/ideas"); }} hitSlop={8} accessibilityRole="button">
              <Text style={styles.later}>Need an idea?</Text>
            </Pressable>
            <Pressable onPress={never} hitSlop={8} accessibilityRole="button">
              <Text style={styles.later}>I&apos;m only looking for projects, I don&apos;t want to post</Text>
            </Pressable>
            <Pressable onPress={close} hitSlop={8} accessibilityRole="button">
              <Text style={styles.later}>Later</Text>
            </Pressable>
            <Text style={styles.sign}>Jolea &amp; Raunak xx ☆</Text>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  slot: { position: "absolute", left: GUTTER, right: GUTTER },
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.brand,
    shadowColor: colors.brand,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  close: { position: "absolute", top: spacing.md, right: spacing.md, zIndex: 1 },
  title: { ...typography.title, color: colors.onBrand, paddingRight: spacing.xl },
  body: { ...typography.body, color: colors.onBrandMuted },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 48,
    marginTop: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
  },
  btnText: { ...typography.bodyStrong, fontFamily: fonts.bold, color: colors.brand },
  scrim: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: "center",
    justifyContent: "center",
    padding: GUTTER * 2,
  },
  modal: {
    width: "100%",
    maxWidth: 380,
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  modalTitle: { ...typography.title, color: colors.text, textAlign: "center" },
  modalBody: { ...typography.body, color: colors.textSecondary, textAlign: "center" },
  modalBtn: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.brand,
  },
  modalBtnText: { ...typography.bodyStrong, fontFamily: fonts.bold, color: colors.onBrand },
  later: { ...typography.caption, color: colors.textSecondary, paddingVertical: spacing.xs },
  sign: { ...typography.caption, color: colors.textTertiary },
});

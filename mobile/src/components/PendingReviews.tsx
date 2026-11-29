import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { MessagesSquare, Star, Users } from "lucide-react-native";

import { useAuth } from "@/lib/auth";
import {
  acceptSpot,
  declineSpot,
  getMyProjectInvites,
  getMyTeamProjects,
  getReviewsDue,
  type MyInvite,
  type ReviewDue,
} from "@/lib/teams";
import { colors, fonts, radii, spacing, typography } from "@/lib/theme";

/**
 * Projects, at the top of Messages: invites waiting for your yes, your
 * project chats, and teammates to review once a project is finished.
 * (The name is from when it only held reviews.)
 */
export function PendingReviews() {
  const router = useRouter();
  const { userId } = useAuth();
  const [invites, setInvites] = useState<MyInvite[]>([]);
  const [chats, setChats] = useState<{ id: string; title: string; finished: boolean }[]>([]);
  const [reviews, setReviews] = useState<ReviewDue[]>([]);

  const load = useCallback(() => {
    if (!userId) return;
    let alive = true;
    Promise.all([getMyProjectInvites(userId), getMyTeamProjects(userId), getReviewsDue()]).then(([i, c, r]) => {
      if (!alive) return;
      setInvites(i);
      setChats(c.filter((x) => !x.finished));
      setReviews(r);
    });
    return () => {
      alive = false;
    };
  }, [userId]);
  useFocusEffect(load);

  if (!invites.length && !chats.length && !reviews.length) return null;

  return (
    <View style={styles.wrap}>
      {invites.map((i) => (
        <View key={i.post_id} style={styles.card}>
          <Users size={18} color={colors.brandText} />
          <View style={{ flex: 1, gap: 6 }}>
            <Pressable onPress={() => router.push({ pathname: "/post/[id]", params: { id: i.post_id } })}>
              <Text style={styles.title}>
                {i.status === "picked" ? "You got picked! ✨ " : "You're invited: "}
                {i.slot} on &quot;{i.title}&quot;
              </Text>
            </Pressable>
            <View style={styles.row}>
              <Pressable
                onPress={async () => {
                  await acceptSpot(i.post_id);
                  load();
                  router.push({ pathname: "/project/[id]", params: { id: i.post_id } });
                }}
                style={styles.btn}
              >
                <Text style={styles.btnText}>Join the team</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await declineSpot(i.post_id);
                  load();
                }}
                hitSlop={8}
              >
                <Text style={styles.link}>No thanks</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ))}

      {chats.map((c) => (
        <Pressable
          key={c.id}
          onPress={() => router.push({ pathname: "/project/[id]", params: { id: c.id } })}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
        >
          <MessagesSquare size={18} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{c.title}</Text>
            <Text style={styles.body}>Project chat</Text>
          </View>
        </Pressable>
      ))}

      {reviews.map((r) => {
        const first = (r.other_name ?? "them").split(" ")[0];
        return (
          <Pressable
            key={`${r.post_id}-${r.other_user_id}`}
            onPress={() => router.push({ pathname: "/post/[id]", params: { id: r.post_id } })}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
          >
            <Star size={18} color={colors.brandText} />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                How was working with {first} on &quot;{r.title}&quot;?
              </Text>
              <Text style={styles.body}>Leave a review. It shows on their profile.</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  title: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  body: { ...typography.caption, color: colors.textSecondary },
  btn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.sm, backgroundColor: colors.text },
  btnText: { ...typography.caption, fontFamily: fonts.semibold, color: colors.white },
  link: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
});

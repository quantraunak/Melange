import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";

import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { useAuth } from "@/lib/auth";
import { cancelInvite, getMyInvites, inviteStatus, type Invite } from "@/lib/join";
import { colors, fonts, GUTTER, spacing, typography } from "@/lib/theme";

const STATUS: Record<ReturnType<typeof inviteStatus>, string> = {
  open: "Open",
  used: "Joined",
  full: "Full",
  canceled: "Canceled",
  expired: "Expired",
};

/** Invites you sent: open ones can be canceled. */
export default function MyInvitesScreen() {
  const router = useRouter();
  const { userId } = useAuth();
  const [rows, setRows] = useState<Invite[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!userId) return;
    getMyInvites(userId).then(({ data, error: err }) => {
      setRows(data);
      setError(err);
    });
  }, [userId]);
  useFocusEffect(load);

  const cancel = (i: Invite) =>
    Alert.alert("Cancel this invite?", i.email ? `It won't work for ${i.email} any more.` : "The link won't work any more.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Cancel invite",
        style: "destructive",
        onPress: async () => {
          const err = await cancelInvite(i.id);
          if (err) setError(err);
          load();
        },
      },
    ]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>My invites</Text>
        <Pressable onPress={() => router.push("/invite")} hitSlop={12}>
          <Text style={styles.link}>Invite</Text>
        </Pressable>
      </View>
      <ErrorBanner message={error} />
      {rows === null ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.textSecondary} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(i) => i.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.muted}>No invites yet.</Text>}
          renderItem={({ item }) => {
            const st = inviteStatus(item);
            return (
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.who}>
                    {item.share_link
                      ? `On your shared links · ${item.uses ?? 0} of ${item.max_uses} joined`
                      : item.max_uses
                        ? `Group link · ${item.uses ?? 0} of ${item.max_uses} joined`
                        : item.email ?? "Text link"}
                  </Text>
                  <Text style={styles.meta}>
                    {STATUS[st]}
                    {st === "open" ? ` · until ${new Date(item.expires_at).toLocaleDateString([], { month: "short", day: "numeric" })}` : ""}
                  </Text>
                </View>
                {st === "open" ? (
                  <Pressable onPress={() => cancel(item)} hitSlop={8}>
                    <Text style={styles.cancel}>Cancel</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: GUTTER,
    paddingVertical: spacing.md,
  },
  title: { ...typography.headline, color: colors.text },
  link: { ...typography.body, fontFamily: fonts.semibold, color: colors.brandText },
  list: { paddingHorizontal: GUTTER, paddingBottom: spacing.xl },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  who: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.caption, color: colors.textSecondary },
  cancel: { ...typography.caption, fontFamily: fonts.semibold, color: colors.dangerText },
  muted: { ...typography.body, color: colors.textSecondary, marginTop: spacing.lg },
});

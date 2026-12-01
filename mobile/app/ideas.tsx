import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { X } from "lucide-react-native";

import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth";
import { CATEGORIES, type CategoryId } from "@/lib/categories";
import { getProfile } from "@/lib/db";
import { IDEAS } from "@/lib/ideas";
import { turnOffPostReminder } from "@/components/FirstPostNudge";
import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";

/**
 * Ideas: project ideas by category. The 1 or 2 "Skills I want to build"
 * come first; everything else is behind "See all ideas".
 */
export default function IdeasScreen() {
  const router = useRouter();
  const { userId } = useAuth();
  const [mine, setMine] = useState<CategoryId[]>([]);
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (!userId) return;
    getProfile(userId).then(({ data }) => setMine(((data?.grows ?? []) as CategoryId[]).filter((g) => g in IDEAS)));
  }, [userId]);

  const rest = CATEGORIES.map((c) => c.id).filter((id) => !mine.includes(id));
  const shown: CategoryId[] = all || mine.length === 0 ? [...mine, ...rest] : mine;
  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/connect"));

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.top}>
        <Pressable onPress={close} hitSlop={12} accessibilityLabel="Close">
          <X size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Don&apos;t have a project idea yet? Grow your portfolios with each other&apos;s skills!</Text>

        {shown.map((id, i) => {
          const cat = CATEGORIES.find((c) => c.id === id);
          return (
            <View key={id} style={styles.section}>
              {i === 0 && mine.length ? <Text style={styles.eyebrow}>For the skills you want to build</Text> : null}
              {i === mine.length && mine.length && all ? <Text style={styles.eyebrow}>More ideas</Text> : null}
              <Text style={styles.cat}>{cat?.label}</Text>
              {IDEAS[id].map((idea) => (
                <Text key={idea} style={styles.idea}>
                  • {idea}
                </Text>
              ))}
            </View>
          );
        })}

        {!all && mine.length ? (
          <Pressable onPress={() => setAll(true)} hitSlop={8} style={styles.more}>
            <Text style={styles.moreText}>See all ideas</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        {/* Posting is a choice: now, never, or later (the reminder asks again). */}
        <Button title="Post a project" variant="primary" size="lg" fullWidth onPress={() => router.replace("/post/new")} />
        <Pressable
          onPress={() => {
            if (userId) turnOffPostReminder(userId);
            router.replace("/(tabs)/connect");
          }}
          hitSlop={8}
          style={styles.more}
        >
          <Text style={styles.moreText}>I&apos;m just looking for projects</Text>
        </Pressable>
        <Pressable onPress={() => router.replace("/(tabs)/connect")} hitSlop={8} style={styles.more}>
          <Text style={styles.later}>Maybe later</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  top: { paddingHorizontal: GUTTER, paddingVertical: spacing.md, alignItems: "flex-end" },
  scroll: { paddingHorizontal: GUTTER, paddingBottom: spacing.xl, gap: spacing.lg },
  title: { ...typography.display2, color: colors.text },
  section: {
    gap: 6,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
  },
  eyebrow: { ...typography.eyebrow, marginBottom: 4 },
  cat: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  idea: { ...typography.body, color: colors.text },
  more: { alignSelf: "center", paddingVertical: spacing.sm },
  later: { ...typography.body, color: colors.textSecondary },
  moreText: { ...typography.body, fontFamily: fonts.semibold, color: colors.brandText },
  footer: { paddingHorizontal: GUTTER, paddingBottom: spacing.md, gap: spacing.xs },
});

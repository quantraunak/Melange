import { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Mail, MessageSquare, X } from "lucide-react-native";

import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { GroupInviteCard } from "@/components/GroupInviteCard";
import { useAuth } from "@/lib/auth";
import { createInvite, inviteMessage } from "@/lib/join";
import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";

/**
 * Invite friends to Melange. Two free ways:
 *
 *  - By email: the invite only works for that address. Students can still
 *    sign up with their school email instead.
 *  - By text: a one-time link, sent from your own Messages app. Free
 *    texting means we can't check the number, so the first person to sign
 *    up with the link gets it. It works once, for 7 days.
 *
 * Opened from your profile, Settings, and a project's "Add people" (with
 * ?post=, so the friend lands on that project once they're in).
 */
export default function InviteScreen() {
  const router = useRouter();
  const { post } = useLocalSearchParams<{ post?: string }>();
  const { userId } = useAuth();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"email" | "text" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const byEmail = async () => {
    const e = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) {
      setError("Add their email.");
      return;
    }
    setBusy("email");
    setError(null);
    const { data, error: err } = await createInvite(e, post ?? null);
    setBusy(null);
    if (err || !data) {
      setError(err || "Couldn't make the invite. Try again.");
      return;
    }
    const body = inviteMessage(data.token, true);
    const url = `mailto:${encodeURIComponent(e)}?subject=${encodeURIComponent("Join me on Melange")}&body=${encodeURIComponent(body)}`;
    // No mail app set up: the share sheet, so it can still go by any app.
    const opened = await Linking.openURL(url).then(
      () => true,
      () => false
    );
    if (!opened) await Share.share({ message: body }).catch(() => {});
    setEmail("");
    setDone(`Invite made for ${e}. It works for 7 days. See it in Settings → My invites.`);
  };

  const byText = async () => {
    setBusy("text");
    setError(null);
    const { data, error: err } = await createInvite(null, post ?? null);
    setBusy(null);
    if (err || !data) {
      setError(err || "Couldn't make the invite. Try again.");
      return;
    }
    const body = inviteMessage(data.token, false);
    const url = Platform.OS === "ios" ? `sms:&body=${encodeURIComponent(body)}` : `sms:?body=${encodeURIComponent(body)}`;
    const opened = await Linking.openURL(url).then(
      () => true,
      () => false
    );
    if (!opened) await Share.share({ message: body }).catch(() => {});
    setDone("Invite link made. It works once, for 7 days. See it in Settings → My invites.");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Close">
          <X size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Invite friends to Melange</Text>
        <Text style={styles.body}>
          {post
            ? "Can't find them on Melange? Invite them, and they'll land on your project once they sign up."
            : "Each invite is for one person, works once, and lasts 7 days. Students can also sign up with their school email."}
        </Text>

        {userId && !post ? <GroupInviteCard userId={userId} /> : null}

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Mail size={18} color={colors.text} />
            <Text style={styles.cardTitle}>By email</Text>
          </View>
          <Field label="Their email">
            <Input
              value={email}
              onChangeText={setEmail}
              placeholder="friend@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
          <Button title="Send invite" variant="primary" loading={busy === "email"} onPress={byEmail} />
          <Text style={styles.hint}>It only works for that email.</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHead}>
            <MessageSquare size={18} color={colors.text} />
            <Text style={styles.cardTitle}>By text</Text>
          </View>
          <Button title="Text an invite link" variant="outline" loading={busy === "text"} onPress={byText} />
          <Text style={styles.hint}>Opens your Messages app. The link works once, so send each friend their own.</Text>
        </View>

        <ErrorBanner message={error} />
        {done ? <Text style={styles.done}>{done}</Text> : null}

        <Pressable onPress={() => router.push("/account/invites")} hitSlop={8} style={styles.link}>
          <Text style={styles.linkText}>My invites</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  top: { paddingHorizontal: GUTTER, paddingVertical: spacing.md, alignItems: "flex-end" },
  scroll: { paddingHorizontal: GUTTER, paddingBottom: spacing.xl, gap: spacing.lg },
  title: { ...typography.display1, color: colors.text },
  body: { ...typography.body, color: colors.textSecondary },
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  hint: { ...typography.caption, color: colors.textSecondary },
  done: { ...typography.body, color: colors.text },
  link: { alignSelf: "flex-start" },
  linkText: { ...typography.body, fontFamily: fonts.semibold, color: colors.brandText },
});

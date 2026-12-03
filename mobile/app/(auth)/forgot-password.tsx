import { useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Logo } from "@/components/Logo";
import { colors, fonts, typography } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

/**
 * Password reset: ask for the email, then take the code from it here (or
 * the person opens the email's link instead).
 *
 * The reset link lands on the web app (/reset-password) rather than a
 * melange:// deep link. A recovery email gets opened wherever the person reads
 * mail -- often a laptop, not the phone the app is on -- and a deep link is a
 * dead end there. The web page sets the new password against the same Supabase
 * project, so they come back here and sign in normally.
 */
const RESET_REDIRECT = "https://melange-psi.vercel.app/reset-password";

const RESEND_SECONDS = 30;

export default function ForgotPassword() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const startCooldown = () => {
    setCooldown(RESEND_SECONDS);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setCooldown((s) => {
        if (s <= 1) {
          if (timer.current) clearInterval(timer.current);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  };

  const submit = async () => {
    const address = email.trim();
    if (!address) return setError("Enter the email you signed up with.");

    setLoading(true);
    setError(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(address, {
      redirectTo: RESET_REDIRECT,
    });
    setLoading(false);

    // Deliberately don't surface "user not found" -- that would let anyone
    // check which emails have Melange accounts. Supabase already returns
    // success for unknown addresses; we only show real transport errors.
    if (err) return setError(err.message);

    setSent(true);
    startCooldown();
  };

  /**
   * The 6-digit code from the email (supabase/templates/recovery.html). School
   * mail scanners open links and use them up; a typed code can't be.
   * verifyOtp signs them in, and the root gate then opens the app, so check
   * the password first and set it straight after.
   */
  const saveWithCode = async () => {
    if (saving) return;
    const token = code.replace(/\D/g, "");
    if (token.length < 6) return setError("Enter the code from the email.");
    if (password.length < 6) return setError("Your new password needs at least 6 characters.");
    if (password !== confirm) return setError("The passwords don't match.");
    setSaving(true);
    setError(null);
    try {
      const { error: verifyErr } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token,
        type: "recovery",
      });
      if (verifyErr) {
        setError("That code didn't work. Check it, or use the code in the newest email.");
        return;
      }
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) {
        // They're signed in by the code either way; the old password still works.
        Alert.alert("You're signed in", `Your password didn't change: ${updateErr.message}`);
        return;
      }
      Alert.alert("Password updated", "You're signed in.");
    } catch {
      setError("Couldn't reach Melange. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <Pressable hitSlop={16} onPress={() => router.back()} accessibilityLabel="Back">
              <ArrowLeft size={22} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.header}>
            <Logo size={40} />
            <Text style={styles.title}>Reset your password</Text>
            <Text style={styles.subtitle}>
              {sent
                ? "Check your inbox for the code."
                : "We'll email you a code to set a new one."}
            </Text>
          </View>

          <View style={styles.card}>
            {sent ? (
              <View style={styles.sentBox}>
                <Text style={styles.sentTitle}>Email sent</Text>
                <Text style={styles.sentBody}>
                  If an account exists for{" "}
                  <Text style={{ fontFamily: fonts.semibold, color: colors.text }}>{email.trim()}</Text>, a
                  code is on its way. Type it here with your new password. Asked more than once? Use
                  the newest email.
                </Text>

                <Field label="Code">
                  <Input
                    value={code}
                    onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 8))}
                    placeholder="123456"
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="one-time-code"
                  />
                </Field>
                <Field label="New password">
                  <Input value={password} onChangeText={setPassword} placeholder="6+ characters" secureTextEntry textContentType="newPassword" />
                </Field>
                <Field label="Confirm">
                  <Input value={confirm} onChangeText={setConfirm} placeholder="Again" secureTextEntry textContentType="newPassword" />
                </Field>

                <ErrorBanner message={error} />

                <Button
                  title="Set new password"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={saving}
                  onPress={saveWithCode}
                />

                <Text style={styles.sentHint}>
                  Nothing after a few minutes? Check spam, and make sure the address is the one you
                  signed up with.
                </Text>

                <Button
                  title={cooldown > 0 ? `Resend in ${cooldown}s` : "Resend email"}
                  variant="outline"
                  size="md"
                  fullWidth
                  disabled={cooldown > 0}
                  onPress={submit}
                />
                <Button
                  title="Back to sign in"
                  variant="ghost"
                  size="lg"
                  fullWidth
                  onPress={() => router.replace("/(auth)/login")}
                />
              </View>
            ) : (
              <>
                <Field label="Email">
                  <Input
                    value={email}
                    onChangeText={setEmail}
                    placeholder="you@school.edu"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    textContentType="emailAddress"
                    autoFocus
                    onSubmitEditing={submit}
                    returnKeyType="send"
                  />
                </Field>

                <ErrorBanner message={error} />

                <Button
                  title="Send reset code"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                  onPress={submit}
                />

                <Pressable onPress={() => router.back()} style={styles.footer}>
                  <Text style={styles.footerText}>Remembered it? </Text>
                  <Text style={styles.footerLink}>Sign in</Text>
                </Pressable>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 32 },
  topBar: { paddingTop: 8, paddingBottom: 16 },
  header: { alignItems: "flex-start", marginVertical: 24, gap: 8 },
  title: { ...typography.display1, marginTop: 16 },
  subtitle: { ...typography.body, color: colors.textSecondary },
  // The form sits on the page; nothing here is a card.
  card: {
    gap: 14,
    marginTop: 8,
  },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: 4 },
  footerText: { ...typography.caption, color: colors.textSecondary },
  footerLink: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },

  sentBox: { gap: 10 },
  sentTitle: { ...typography.headline, color: colors.text },
  sentBody: { ...typography.body, color: colors.textSecondary },
  sentHint: { ...typography.caption, color: colors.textSecondary, marginBottom: 6 },
});

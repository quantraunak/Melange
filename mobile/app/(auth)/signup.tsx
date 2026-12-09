import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Check } from "lucide-react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Field } from "@/components/ui/Field";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Logo } from "@/components/Logo";
import { colors, fonts, radii, typography } from "@/lib/theme";
import { trackEvent } from "@/lib/analytics";
import { clearFreshSignup, markFreshSignup } from "@/lib/onboarding";
import { supabase } from "@/lib/supabase";
import { CODE_OF_CONDUCT } from "@/lib/conduct";
import {
  handleAvailable,
  HANDLE_RE,
  inviteCodeFrom,
  joinCheck,
  suggestHandle,
  tidyHandle,
} from "@/lib/join";
import { SITE_URL } from "@/lib/share";

/**
 * Sign-up: the account only. Who can join is decided by the email (a
 * California school email) or an invite (32_who_can_join.sql). The profile
 * comes right after, on onboarding/profile, and the app stays closed until
 * it's done.
 */
export default function Signup() {
  const router = useRouter();
  const params = useLocalSearchParams<{ invite?: string }>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [handle, setHandle] = useState("");
  /** True once they've typed in the username box: stop replacing it. */
  const [handleTouched, setHandleTouched] = useState(false);
  const [gradYear, setGradYear] = useState("");
  const [invite, setInvite] = useState(params.invite ? inviteCodeFrom(String(params.invite)) : "");
  const [adult, setAdult] = useState(false);
  const [conduct, setConduct] = useState(false);
  const [showConduct, setShowConduct] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // An invite link opened the app after the screen was already up.
  useEffect(() => {
    if (params.invite) setInvite(inviteCodeFrom(String(params.invite)));
  }, [params.invite]);

  const fillHandle = async () => {
    if (handleTouched || !name.trim()) return;
    setHandle(await suggestHandle(name.trim()));
  };

  const submit = async () => {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    const h = tidyHandle(handle);
    if (!name.trim()) return setError("Add your name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) return setError("Add your email.");
    if (password.length < 6) return setError("Your password needs at least 6 characters.");
    if (password !== confirm) return setError("The passwords don't match.");
    if (!HANDLE_RE.test(h)) return setError("Pick a username: 3 to 20 letters, numbers, periods or underscores.");
    if (gradYear && !/^\d{4}$/.test(gradYear)) return setError("Graduation year looks like 2027.");
    if (!adult) return setError("Check the box to confirm you're 18 or older.");
    if (!conduct) return setError("Check the box to agree to the code of conduct.");

    setLoading(true);
    try {
      const check = await joinCheck(cleanEmail, invite || null);
      if (!check.ok) {
        setError(check.message);
        return;
      }
      const free = await handleAvailable(h);
      if (free === false) {
        setError(`@${h} is taken. Try another username.`);
        return;
      }

      // Set before the call: the session can land mid-await and the root gate
      // routes on it straight away.
      markFreshSignup();
      const { data, error: err } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        // The database makes the profile from these (32_who_can_join.sql).
        options: {
          data: {
            name: name.trim(),
            handle: h,
            invite: invite || null,
            grad_year: gradYear || null,
            adult: "true",
            conduct: "true",
          },
        },
      });
      if (err || !data.session) clearFreshSignup();
      // Already have an account with this email? Supabase says so as an
      // error, or (with email confirmation on) as a user with no identities.
      const alreadyThere =
        (err && /already (registered|been registered|exists)/i.test(err.message)) ||
        (!err && data.user && (data.user.identities?.length ?? 1) === 0);
      if (alreadyThere) {
        Alert.alert(
          "You already have an account",
          `${cleanEmail} is already on Melange. Sign in, or reset your password if you forgot it.`,
          [
            { text: "Forgot password", onPress: () => router.replace("/(auth)/forgot-password") },
            { text: "Sign in", style: "default", onPress: () => router.replace("/(auth)/login") },
          ]
        );
        return;
      }
      if (err) {
        // The database's refusal arrives as a generic error; join_check above
        // normally catches it first.
        setError(
          /database error/i.test(err.message)
            ? "Melange is for California artists. Sign up with your school email, or ask someone on Melange to invite you."
            : err.message
        );
        return;
      }
      trackEvent("signup_completed", { how: check.how });
      // Email confirmation: no session until they tap the link.
      if (!data.session) {
        Alert.alert(
          "Check your email",
          `We sent a link to ${cleanEmail}. Tap it to confirm your email, then sign in to set up your profile.`,
          [{ text: "OK", onPress: () => router.replace("/(auth)/login") }]
        );
      }
      // With a session, the root gate opens the profile setup.
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topBar}>
          <Pressable hitSlop={16} onPress={() => router.back()} accessibilityLabel="Back">
            <ArrowLeft size={22} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.header}>
          <Logo size={40} />
          <Text style={styles.title}>Join Melange ✨</Text>
          <Text style={styles.subtitle}>
            {params.invite
              ? "You're invited. Sign up with any email."
              : "For California artists. Students, use your school email. Invited by a friend? Use the email they invited, or paste their link below."}
          </Text>
        </View>

        <View style={styles.card}>
          <Field label="Your name">
            <Input value={name} onChangeText={setName} onBlur={fillHandle} placeholder="First and last name" autoComplete="name" />
          </Field>

          <Field label="Email">
            <Input
              value={email}
              onChangeText={setEmail}
              placeholder={params.invite ? "you@email.com" : "you@school.edu"}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
            />
          </Field>

          <View style={styles.row}>
            <Field label="Password" style={{ flex: 1 }}>
              <Input value={password} onChangeText={setPassword} placeholder="6+ characters" secureTextEntry />
            </Field>
            <Field label="Confirm" style={{ flex: 1 }}>
              <Input value={confirm} onChangeText={setConfirm} placeholder="Again" secureTextEntry />
            </Field>
          </View>

          <Field label="Username" hint="You can change it later, once a month.">
            <Input
              value={handle ? `@${handle}` : ""}
              onChangeText={(t) => {
                setHandleTouched(true);
                setHandle(tidyHandle(t));
              }}
              placeholder="@jolea.h"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>

          <Field label="Graduation year (optional)">
            <Input
              value={gradYear}
              onChangeText={(t) => setGradYear(t.replace(/\D/g, "").slice(0, 4))}
              placeholder="2027"
              keyboardType="number-pad"
            />
          </Field>

          <Field label="Invite link or code (optional)">
            <Input
              value={invite}
              onChangeText={(t) => setInvite(inviteCodeFrom(t))}
              placeholder="Paste it here"
              autoCapitalize="characters"
              autoCorrect={false}
            />
          </Field>

          <Pressable style={styles.termsRow} onPress={() => setAdult((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: adult }}>
            <View style={[styles.checkbox, adult && styles.checkboxOn]}>
              {adult ? <Check size={12} color={colors.white} /> : null}
            </View>
            <Text style={styles.termsText}>I&apos;m 18 or older</Text>
          </Pressable>

          <Pressable style={styles.termsRow} onPress={() => setConduct((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: conduct }}>
            <View style={[styles.checkbox, conduct && styles.checkboxOn]}>
              {conduct ? <Check size={12} color={colors.white} /> : null}
            </View>
            <Text style={styles.termsText}>
              I agree to the{" "}
              <Text style={styles.termsLink} onPress={() => setShowConduct((v) => !v)}>
                code of conduct
              </Text>
              , the{" "}
              <Text style={styles.termsLink} onPress={() => Linking.openURL(`${SITE_URL}/terms`)}>
                Terms
              </Text>{" "}
              and the{" "}
              <Text style={styles.termsLink} onPress={() => Linking.openURL(`${SITE_URL}/privacy`)}>
                Privacy Policy
              </Text>
              .
            </Text>
          </Pressable>

          {showConduct ? (
            <View style={styles.conduct}>
              {CODE_OF_CONDUCT.map((line) => (
                <Text key={line} style={styles.conductLine}>
                  • {line}
                </Text>
              ))}
            </View>
          ) : null}

          <ErrorBanner message={error} />

          <Button title="Create account" variant="primary" size="lg" loading={loading} onPress={submit} />

          <View style={styles.footer}>
            <Text style={styles.footerText}>Have an account? </Text>
            <Link href="/(auth)/login" style={styles.footerLink}>
              Sign in
            </Link>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 32 },
  topBar: { paddingTop: 8, paddingBottom: 12 },
  header: { alignItems: "flex-start", marginBottom: 24, gap: 6 },
  title: { ...typography.display1, marginTop: 16 },
  subtitle: { ...typography.body, color: colors.textSecondary },
  // The form sits on the page; nothing here is a card.
  card: { gap: 12 },
  row: { flexDirection: "row", gap: 12 },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: 4 },
  footerText: { ...typography.caption, color: colors.textSecondary },
  footerLink: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
  termsRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 4 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: radii.sm,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxOn: { backgroundColor: colors.text, borderColor: colors.text },
  termsText: { ...typography.body, flex: 1, color: colors.text },
  termsLink: { color: colors.brandText, fontFamily: fonts.semibold },
  conduct: { gap: 6, padding: 12, borderRadius: radii.md, backgroundColor: colors.surfaceSunken },
  conductLine: { ...typography.caption, color: colors.text },
});

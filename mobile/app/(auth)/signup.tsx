import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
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
import { getPendingInvite, inviteCodeFrom, joinCheck, joinWaitlist, type JoinCheck } from "@/lib/join";
import { SITE_URL } from "@/lib/share";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type Step = "email" | "refused" | "details";

/**
 * Sign-up: the account only. Email first: who can join is decided by the
 * email (a California school email, or one that said yes to an event) or an
 * invite (32_who_can_join.sql, 38_open_door.sql), and it's asked before
 * anything else, so nobody fills in a form to be told no. Someone who can't
 * get in yet can paste a code or join the waitlist. The profile comes right
 * after, on onboarding/profile, and the app stays closed until it's done.
 */
export default function Signup() {
  const router = useRouter();
  const params = useLocalSearchParams<{ invite?: string }>();
  const [step, setStep] = useState<Step>("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [invite, setInvite] = useState(
    params.invite ? inviteCodeFrom(String(params.invite)) : getPendingInvite() ?? ""
  );
  const [how, setHow] = useState<Extract<JoinCheck, { ok: true }> | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [waitlist, setWaitlist] = useState<"idle" | "sending" | "added" | "already">("idle");
  const [adult, setAdult] = useState(false);
  const [conduct, setConduct] = useState(false);
  const [showConduct, setShowConduct] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // An invite link opened the app after the screen was already up.
  useEffect(() => {
    if (params.invite) setInvite(inviteCodeFrom(String(params.invite)));
  }, [params.invite]);

  const cleanEmail = email.trim().toLowerCase();

  /** Only on a tap: reading the clipboard makes iOS ask. */
  const pasteCode = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      const code = text ? inviteCodeFrom(text) : "";
      if (code.length >= 6) {
        setInvite(code);
        setError(null);
      } else setError("There's no invite code on your clipboard. Copy it from the invite page first.");
    } catch {
      setError("Couldn't read your clipboard. Type the code instead.");
    }
  };

  /** Step 1: can this email (or code) get in? Asked before the rest of the form. */
  const checkEmail = async () => {
    if (loading) return;
    setError(null);
    if (!EMAIL_RE.test(cleanEmail)) return setError("Add your email.");
    setLoading(true);
    try {
      const check = await joinCheck(cleanEmail, invite || null);
      if (check.ok) {
        setHow(check);
        setRefusal(null);
        setStep("details");
      } else {
        setRefusal(check.message);
        setWaitlist("idle");
        setStep("refused");
      }
    } finally {
      setLoading(false);
    }
  };

  const addToWaitlist = async () => {
    if (waitlist === "sending") return;
    setError(null);
    setWaitlist("sending");
    const res = await joinWaitlist(cleanEmail);
    if (res.status === "failed") {
      setWaitlist("idle");
      setError(res.error);
      return;
    }
    setWaitlist(res.status);
  };

  const submit = async () => {
    if (loading) return;
    setError(null);
    if (!name.trim()) return setError("Add your name.");
    if (password.length < 6) return setError("Your password needs at least 6 characters.");
    if (password !== confirm) return setError("The passwords don't match.");
    if (!adult) return setError("Check the box to confirm you're 18 or older.");
    if (!conduct) return setError("Check the box to agree to the code of conduct.");

    setLoading(true);
    try {
      // Again, in case the invite filled up since step 1.
      const check = await joinCheck(cleanEmail, invite || null);
      if (!check.ok) {
        setRefusal(check.message);
        setWaitlist("idle");
        setStep("refused");
        return;
      }

      // Set before the call: the session can land mid-await and the root gate
      // routes on it straight away.
      markFreshSignup();
      const { data, error: err } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        // The database makes the profile from these (32_who_can_join.sql),
        // and suggests a username from the name; it's set on the next screen.
        options: {
          data: {
            name: name.trim(),
            invite: invite || null,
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
            ? "That email can't sign up right now. Go back and check your invite code."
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

  const back = () => {
    setError(null);
    if (step === "email") router.back();
    else setStep("email");
  };

  const inviteField = (
    <Field label="Invite link or code (optional)">
      <Input
        value={invite}
        onChangeText={(t) => setInvite(inviteCodeFrom(t))}
        placeholder="Paste it here"
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <Pressable onPress={pasteCode} hitSlop={8} style={styles.pasteBtn} accessibilityRole="button">
        <Text style={styles.termsLink}>Paste code from clipboard</Text>
      </Pressable>
    </Field>
  );

  const youreIn =
    how?.how === "invite"
      ? "You're invited. Make your account."
      : how?.school
        ? `You're in with your ${how.school} email. Make your account.`
        : "You're in with your school email. Make your account.";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topBar}>
          <Pressable hitSlop={16} onPress={back} accessibilityLabel="Back">
            <ArrowLeft size={22} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.header}>
          <Logo size={40} />
          <Text style={styles.title}>
            {step === "refused" ? "Not yet" : step === "details" ? "Almost there" : "Join Melange ✨"}
          </Text>
          <Text style={styles.subtitle}>
            {step === "refused"
              ? refusal
              : step === "details"
                ? youreIn
                : invite
                  ? "You're invited. Sign up with any email."
                  : "Students: use your school email. Got an invite from someone on Melange? Add the code below."}
          </Text>
        </View>

        {step === "email" ? (
          <View style={styles.card}>
            <Field label="Email">
              <Input
                value={email}
                onChangeText={setEmail}
                placeholder={invite ? "you@email.com" : "you@school.edu"}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
              />
            </Field>
            {inviteField}
            <ErrorBanner message={error} />
            <Button title="Continue" variant="primary" size="lg" loading={loading} onPress={checkEmail} />
            <View style={styles.footer}>
              <Text style={styles.footerText}>Have an account? </Text>
              <Link href="/(auth)/login" style={styles.footerLink}>
                Sign in
              </Link>
            </View>
          </View>
        ) : null}

        {step === "refused" ? (
          <View style={styles.card}>
            <Text style={styles.section}>Have an invite code?</Text>
            <Text style={styles.termsText}>
              Anyone on Melange can send you one. It&apos;s on the end of their link, like melange-psi.vercel.app/i/CODE.
            </Text>
            {inviteField}
            <Button title="Try with this code" variant="primary" size="lg" loading={loading} onPress={checkEmail} />

            <Text style={[styles.section, { marginTop: 16 }]}>No code?</Text>
            {waitlist === "added" || waitlist === "already" ? (
              <Text style={styles.termsText}>
                {waitlist === "added" ? "You're on the waitlist." : "You're already on the waitlist."} We&apos;ll
                email {cleanEmail} when you can get in.
              </Text>
            ) : (
              <>
                <Text style={styles.termsText}>
                  Join the waitlist and we&apos;ll email {cleanEmail} when you can get in.
                </Text>
                <Button
                  title="Join the waitlist"
                  variant="secondary"
                  size="lg"
                  loading={waitlist === "sending"}
                  onPress={addToWaitlist}
                />
              </>
            )}
            <ErrorBanner message={error} />
            <Pressable onPress={back} hitSlop={8} style={styles.footer} accessibilityRole="button">
              <Text style={styles.footerLink}>Use a different email</Text>
            </Pressable>
          </View>
        ) : null}

        {step === "details" ? (
          <View style={styles.card}>
            <Text style={styles.termsText}>{cleanEmail}</Text>
            <Field label="Your name">
              <Input value={name} onChangeText={setName} placeholder="First and last name" autoComplete="name" />
            </Field>

            <View style={styles.row}>
              <Field label="Password" style={{ flex: 1 }}>
                <Input value={password} onChangeText={setPassword} placeholder="6+ characters" secureTextEntry />
              </Field>
              <Field label="Confirm" style={{ flex: 1 }}>
                <Input value={confirm} onChangeText={setConfirm} placeholder="Again" secureTextEntry />
              </Field>
            </View>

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
          </View>
        ) : null}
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
  section: { ...typography.bodyStrong, color: colors.text },
  pasteBtn: { alignSelf: "flex-start", marginTop: 6 },
});

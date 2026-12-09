import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Camera, Check } from "lucide-react-native";

import { Avatar } from "@/components/Avatar";
import { CategoryPicker } from "@/components/CategoryPicker";
import { PortfolioPhotos } from "@/components/PortfolioPhotos";
import { SceneChips } from "@/components/SceneChips";
import { Button } from "@/components/ui/Button";
import { Chip, ChipRow } from "@/components/ui/Chip";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { TextArea } from "@/components/ui/TextArea";
import { useAuth } from "@/lib/auth";
import { CODE_OF_CONDUCT } from "@/lib/conduct";
import { roleFromMakes, suggestSeeks } from "@/lib/categories";
import { getProfile, updateProfile, uploadFile, type Profile } from "@/lib/db";
import {
  agreeToRules,
  completeProfile,
  getSchoolNames,
  HANDLE_RE,
  setSchool,
  suggestHandle,
  tidyHandle,
} from "@/lib/join";
import { clearFreshSignup } from "@/lib/onboarding";
import { normalizeSocialUrl } from "@/lib/reviews";
import { isScene, setScene, type Scene } from "@/lib/scenes";
import { useSetup } from "@/lib/setup";
import { supabase } from "@/lib/supabase";
import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";

type Step = "rules" | "photos" | "about" | "school" | "makes" | "seeks" | "grows" | "links";

/**
 * Finish your profile. Everyone lands here after sign-up, and anyone whose
 * profile isn't complete lands here when they open the app; nothing else
 * opens until complete_profile() says it's done (32_who_can_join.sql).
 */
export default function ProfileSetupScreen() {
  const { userId } = useAuth();
  const { markComplete } = useSetup();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("photos");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state, filled from the profile once it loads.
  const [adult, setAdult] = useState(false);
  const [conduct, setConduct] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [scene, setSceneChoice] = useState<Scene | "outside" | null>(null);
  const [graduated, setGraduated] = useState<boolean | null>(null);
  const [school, setSchoolName] = useState("");
  const [gradYear, setGradYear] = useState("");
  const [schools, setSchools] = useState<string[]>([]);
  const [makes, setMakes] = useState<string[]>([]);
  const [makesOther, setMakesOther] = useState("");
  const [seeks, setSeeks] = useState<string[]>([]);
  const [seeksOther, setSeeksOther] = useState("");
  /** Until they touch "looking for", it follows what they make. */
  const [seeksTouched, setSeeksTouched] = useState(false);
  const [grows, setGrows] = useState<string[]>([]);
  const [growsOther, setGrowsOther] = useState("");
  const [instagram, setInstagram] = useState("");
  const [reel, setReel] = useState("");

  useEffect(() => {
    clearFreshSignup();
  }, []);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    (async () => {
      const { data, error: err } = await getProfile(userId);
      if (!live) return;
      if (!data) {
        setLoadError(err || "Couldn't load your profile. Check your connection.");
        return;
      }
      setProfile(data);
      setAdult(!!data.adult_at);
      setConduct(!!data.conduct_at);
      setAvatar(data.avatar_url);
      setPhotos(data.portfolio_urls ?? []);
      setName(data.name ?? "");
      const h = data.handle ?? "";
      setHandle(HANDLE_RE.test(h) ? h : await suggestHandle(data.name ?? ""));
      setBio(data.bio ?? "");
      setSceneChoice(isScene(data.scene) ? (data.scene as Scene) : null);
      setGraduated(data.badge === "alum" ? true : data.badge === "student" ? false : null);
      setSchoolName(data.school ?? "");
      setGradYear(data.grad_year ? String(data.grad_year) : "");
      setMakes(data.makes ?? []);
      setMakesOther(data.makes_other ?? "");
      setSeeks(data.seeks ?? []);
      setSeeksOther(data.seeks_other ?? "");
      setSeeksTouched((data.seeks ?? []).length > 0);
      setGrows(data.grows ?? []);
      setGrowsOther(data.grows_other ?? "");
      setInstagram(data.instagram_url ?? "");
      setReel(data.reel_url ?? "");
      const verified = data.badge === "student" || data.badge === "alum";
      setStep(data.adult_at && data.conduct_at ? (verified ? "school" : "photos") : "rules");
      getSchoolNames().then((s) => live && setSchools(s));
    })();
    return () => {
      live = false;
    };
  }, [userId]);

  // Verified by a school email: they can't skip the school.
  const hasSchool = profile?.badge === "student" || profile?.badge === "alum";
  const steps: Step[] = useMemo(
    () => [
      ...(profile && !(profile.adult_at && profile.conduct_at) ? (["rules"] as Step[]) : []),
      // School email: school first, it's how people find classmates.
      // Invited: school is optional, near the end.
      ...(hasSchool ? (["school"] as Step[]) : []),
      "photos",
      "about",
      "makes",
      "seeks",
      "grows",
      ...(hasSchool ? [] : (["school"] as Step[])),
      "links",
    ],
    [profile, hasSchool]
  );
  const at = Math.max(0, steps.indexOf(step));

  const pickAvatar = async () => {
    if (!userId || busy) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Allow photo access in Settings to add your photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    setBusy(true);
    setError(null);
    const asset = result.assets[0];
    const { url, error: upErr } = await uploadFile(userId, "avatars", asset.uri, asset.mimeType || "image/jpeg");
    if (upErr || !url) {
      setBusy(false);
      setError(upErr || "That photo didn't upload. Try again.");
      return;
    }
    const { error: saveErr } = await updateProfile(userId, { avatar_url: url });
    setBusy(false);
    if (saveErr) setError(saveErr);
    else setAvatar(url);
  };

  /** Save this step, then move on. Returns an error line or null. */
  const saveStep = async (): Promise<string | null> => {
    if (!userId) return "Sign in again.";
    switch (step) {
      case "rules":
        if (!adult) return "Check the box to confirm you're 18 or older.";
        if (!conduct) return "Check the box to agree to the code of conduct.";
        return agreeToRules();
      case "photos":
        if (!avatar) return "Add a profile photo.";
        if (photos.length < 1) return "Add one more photo: you, or something you made.";
        return null; // both save as they're picked
      case "about": {
        if (!name.trim()) return "Add your name.";
        const h = tidyHandle(handle);
        if (!HANDLE_RE.test(h)) return "Usernames are 3 to 20 letters, numbers, periods or underscores.";
        if (!bio.trim()) return "Add a short bio.";
        if (!scene) return "Pick where you are.";
        if (scene === "outside") return "Melange is in California for now. If you're in California or work remotely, change your answer.";
        const { error: e1 } = await updateProfile(userId, { name: name.trim(), bio: bio.trim() });
        if (e1) return e1;
        if (h !== profile?.handle) {
          const { error: e2 } = await supabase.rpc("set_handle", { p_handle: h });
          if (e2) return e2.message;
        }
        const { error: e3 } = await setScene(scene);
        return e3;
      }
      case "school": {
        if (!hasSchool) {
          // Optional: an empty box just moves on.
          if (school.trim() && gradYear && !/^\d{4}$/.test(gradYear)) return "Graduation year looks like 2027.";
          return setSchool(school.trim(), false, school.trim() && gradYear ? Number(gradYear) : null);
        }
        if (graduated === null) return "Pick current student or alum.";
        if (!school.trim()) return "Pick or type your school.";
        if (gradYear && !/^\d{4}$/.test(gradYear)) return "Graduation year looks like 2027.";
        if (graduated && !gradYear) return "Add the year you graduated.";
        return setSchool(school.trim(), graduated, gradYear ? Number(gradYear) : null);
      }
      case "makes": {
        if (!makes.length) return "Pick at least one thing you make.";
        if (makes.includes("other") && !makesOther.trim()) return "Type a few words for Other.";
        const { error: e } = await updateProfile(userId, {
          makes,
          makes_other: makes.includes("other") ? makesOther.trim() : null,
          role: roleFromMakes(makes, makesOther),
        });
        return e;
      }
      case "seeks": {
        if (!seeks.length) return "Pick at least one kind of person you're looking for.";
        if (seeks.includes("other") && !seeksOther.trim()) return "Type a few words for Other.";
        const { error: e } = await updateProfile(userId, {
          seeks,
          seeks_other: seeks.includes("other") ? seeksOther.trim() : null,
        });
        return e;
      }
      case "grows": {
        if (grows.length < 1 || grows.length > 2) return "Pick 1 or 2.";
        if (grows.includes("other") && !growsOther.trim()) return "Type a few words for Other.";
        const { error: e } = await updateProfile(userId, {
          grows,
          grows_other: grows.includes("other") ? growsOther.trim() : null,
        });
        return e;
      }
      case "links": {
        const { error: e } = await updateProfile(userId, {
          instagram_url: normalizeSocialUrl("instagram", instagram),
          reel_url: reel.trim() || null,
        });
        return e;
      }
    }
  };

  const next = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const err = await saveStep();
      if (err) {
        setError(err);
        return;
      }
      if (at < steps.length - 1) {
        setStep(steps[at + 1]);
        return;
      }
      const { missing, error: cErr } = await completeProfile();
      if (cErr) {
        setError(cErr);
        return;
      }
      if (missing.length) {
        setError(`Still missing: ${missing.join(", ")}.`);
        return;
      }
      // The root layout sees this and opens the Ideas page.
      markComplete();
    } finally {
      setBusy(false);
    }
  };

  // What you make suggests who you're looking for, until you change it.
  useEffect(() => {
    if (!seeksTouched) setSeeks(suggestSeeks(makes));
  }, [makes, seeksTouched]);

  if (!userId) return null;
  if (!profile) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        {loadError ? <ErrorBanner message={loadError} /> : <ActivityIndicator color={colors.textSecondary} />}
      </SafeAreaView>
    );
  }

  const schoolMatches = school.trim()
    ? schools.filter((s) => s.toLowerCase().includes(school.trim().toLowerCase()) && s !== school).slice(0, 6)
    : [];

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.top}>
        {at > 0 ? (
          <Pressable onPress={() => setStep(steps[at - 1])} hitSlop={12} accessibilityRole="button">
            <Text style={styles.back}>Back</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Text style={styles.count}>
          {at + 1} of {steps.length}
        </Text>
      </View>

      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        {step === "rules" ? (
          <>
            <Text style={styles.title}>Before you start</Text>
            <View style={styles.conduct}>
              {CODE_OF_CONDUCT.map((l) => (
                <Text key={l} style={styles.conductLine}>
                  • {l}
                </Text>
              ))}
            </View>
            <CheckRow on={adult} onPress={() => setAdult((v) => !v)} label="I'm 18 or older" />
            <CheckRow on={conduct} onPress={() => setConduct((v) => !v)} label="I agree to the code of conduct" />
          </>
        ) : null}

        {step === "photos" ? (
          <>
            <Text style={styles.title}>Add your profile photos ✨</Text>
            <Text style={styles.body}>A photo of you, and one more: you again, or something you made.</Text>
            <Pressable onPress={pickAvatar} style={styles.avatarWrap} accessibilityRole="button" accessibilityLabel="Add your profile photo">
              <Avatar creator={{ name: name || "You", avatar_url: avatar }} size="xl" />
              <View style={styles.cameraBadge}>
                {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Camera size={14} color={colors.white} />}
              </View>
            </Pressable>
            <Text style={styles.label}>One more photo</Text>
            <PortfolioPhotos userId={userId} photos={photos} onChange={setPhotos} onError={setError} emptySlots={1} />
          </>
        ) : null}

        {step === "about" ? (
          <>
            <Text style={styles.title}>About you</Text>
            <Field label="Your name">
              <Input value={name} onChangeText={setName} placeholder="First and last name" />
            </Field>
            <Field label="Username" hint="Anyone can find you by it.">
              <Input
                value={handle ? `@${handle}` : ""}
                onChangeText={(t) => setHandle(tidyHandle(t))}
                placeholder="@jolea.h"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Field>
            <Field label="Short bio">
              <TextArea value={bio} onChangeText={setBio} placeholder="What you make, and what you want to make next." numberOfLines={3} maxLength={300} />
            </Field>
            <Field label="Where are you?">
              <SceneChips<Scene | "other" | null>
                value={scene === "outside" ? "other" : scene}
                onChange={(s) => setSceneChoice(s === "other" ? "outside" : s)}
                otherLabel="Outside California"
              />
            </Field>
            {scene === "outside" ? (
              <Text style={styles.warn}>
                Melange is in California for now. If you live here or can work remotely, pick that instead.
              </Text>
            ) : null}
          </>
        ) : null}

        {step === "school" ? (
          <>
            <Text style={styles.title}>{hasSchool ? "Your school" : "School (optional)"}</Text>
            {hasSchool ? (
              <ChipRow>
                <Chip label="Current student" selected={graduated === false} onPress={() => setGraduated(false)} />
                <Chip label="Alum" selected={graduated === true} onPress={() => setGraduated(true)} />
              </ChipRow>
            ) : null}
            <Field label="School">
              <Input value={school} onChangeText={setSchoolName} placeholder="Start typing, like UCLA" />
            </Field>
            {schoolMatches.length ? (
              <ChipRow>
                {schoolMatches.map((s) => (
                  <Chip key={s} label={s} onPress={() => setSchoolName(s)} />
                ))}
              </ChipRow>
            ) : null}
            {hasSchool || school.trim() ? (
            <Field label={graduated ? "Year you graduated" : "Graduation year (optional)"}>
              <Input
                value={gradYear}
                onChangeText={(t) => setGradYear(t.replace(/\D/g, "").slice(0, 4))}
                placeholder={graduated ? "2025" : "2027"}
                keyboardType="number-pad"
              />
            </Field>
            ) : null}
          </>
        ) : null}

        {step === "makes" ? (
          <>
            <Text style={styles.title}>I make</Text>
            <Text style={styles.body}>Pick everything you do.</Text>
            <CategoryPicker value={makes} onChange={setMakes} other={makesOther} onOtherChange={setMakesOther} />
          </>
        ) : null}

        {step === "seeks" ? (
          <>
            <Text style={styles.title}>I&apos;m looking for</Text>
            <Text style={styles.body}>Who you want to make things with. We picked a few from what you make; change them.</Text>
            <CategoryPicker
              value={seeks}
              onChange={(v) => {
                setSeeksTouched(true);
                setSeeks(v);
              }}
              other={seeksOther}
              onOtherChange={setSeeksOther}
            />
          </>
        ) : null}

        {step === "grows" ? (
          <>
            <Text style={styles.title}>Skills I want to build</Text>
            <Text style={styles.body}>What skills do you want to build for your portfolio? Pick 1 or 2.</Text>
            <CategoryPicker value={grows} onChange={setGrows} other={growsOther} onOtherChange={setGrowsOther} max={2} />
          </>
        ) : null}

        {step === "links" ? (
          <>
            <Text style={styles.title}>Links to your work (optional)</Text>
            <Field label="Instagram">
              <Input value={instagram} onChangeText={setInstagram} placeholder="@yourname" autoCapitalize="none" autoCorrect={false} />
            </Field>
            <Field label="Portfolio, reel or website">
              <Input value={reel} onChangeText={setReel} placeholder="vimeo.com/you" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            </Field>
          </>
        ) : null}

        <ErrorBanner message={error} />
      </ScrollView>

      <View style={styles.footer}>
        <Button
          title={at === steps.length - 1 ? "Finish" : step === "school" && !hasSchool && !school.trim() ? "Skip" : "Next"}
          variant="primary"
          size="lg"
          fullWidth
          loading={busy}
          onPress={next}
        />
      </View>
    </SafeAreaView>
  );
}

function CheckRow({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable style={styles.checkRow} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <View style={[styles.box, on && styles.boxOn]}>{on ? <Check size={12} color={colors.white} /> : null}</View>
      <Text style={styles.checkLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center", padding: GUTTER },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: GUTTER,
    paddingVertical: spacing.md,
  },
  back: { ...typography.body, fontFamily: fonts.semibold, color: colors.brandText },
  count: { ...typography.caption, color: colors.textSecondary },
  scroll: { paddingHorizontal: GUTTER, paddingBottom: spacing.xl, gap: spacing.lg },
  title: { ...typography.display1, color: colors.text },
  body: { ...typography.body, color: colors.textSecondary },
  label: { ...typography.caption, fontFamily: fonts.semibold, color: colors.textSecondary },
  warn: { ...typography.body, color: colors.dangerText },
  footer: { paddingHorizontal: GUTTER, paddingBottom: spacing.md },
  avatarWrap: { alignSelf: "flex-start" },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.text,
    alignItems: "center",
    justifyContent: "center",
  },
  conduct: { gap: 8, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surfaceSunken },
  conductLine: { ...typography.body, color: colors.text },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  box: {
    width: 22,
    height: 22,
    borderRadius: radii.sm,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.text, borderColor: colors.text },
  checkLabel: { ...typography.body, color: colors.text, flex: 1 },
});

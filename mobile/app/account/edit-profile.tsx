import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { X } from "lucide-react-native";

import { PortfolioPhotos } from "@/components/PortfolioPhotos";
import { Button } from "@/components/ui/Button";
import { Chip, ChipRow } from "@/components/ui/Chip";
import { Input } from "@/components/ui/Input";
import { TextArea } from "@/components/ui/TextArea";
import { Field } from "@/components/ui/Field";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { colors, fonts, radii, typography } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { getProfile, updateProfile, uploadFile, VIBE_PRESETS } from "@/lib/db";
import * as ImagePicker from "expo-image-picker";
import { Avatar } from "@/components/Avatar";
import { CategoryPicker } from "@/components/CategoryPicker";
import { roleFromMakes } from "@/lib/categories";
import { setSchool } from "@/lib/join";
import { trackEvent } from "@/lib/analytics";
import { normalizeSocialUrl } from "@/lib/reviews";
import { supabase } from "@/lib/supabase";
import { isScene, setHandle, setScene, type Scene } from "@/lib/scenes";
import { SceneChips } from "@/components/SceneChips";

function normalizeReel(raw: string): string {
  const v = raw.trim();
  if (!v) return v;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/**
 * Editing a profile is a task, so it gets its own screen.
 *
 * It used to live inline underneath the profile, which meant the tab was a
 * public page and a settings form at the same time: nine text fields and two
 * chip grids scrolling past the credits they were supposed to be describing.
 * Showing and editing are different jobs and now have different screens.
 */
export default function EditProfileScreen() {
  const router = useRouter();
  const { userId } = useAuth();

  const [form, setForm] = useState({
    name: "",
    role: "",
    bio: "",
    skills: "",
    instagram: "",
    linkedin: "",
    reel: "",
    handle: "",
  });
  /** What the server had when we opened, so Save only calls what changed. */
  const [saved, setSaved] = useState<{ handle: string; scene: Scene | null }>({ handle: "", scene: null });
  const [scene, setSceneChoice] = useState<Scene | null>(null);
  const [vibes, setVibes] = useState<string[]>([]);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [makes, setMakes] = useState<string[]>([]);
  const [makesOther, setMakesOther] = useState("");
  const [seeks, setSeeks] = useState<string[]>([]);
  const [seeksOther, setSeeksOther] = useState("");
  const [grows, setGrows] = useState<string[]>([]);
  const [growsOther, setGrowsOther] = useState("");
  const [hasSchool, setHasSchool] = useState(false);
  const [graduated, setGraduated] = useState(false);
  const [school, setSchoolName] = useState("");
  const [gradYear, setGradYear] = useState("");
  const [savedSchool, setSavedSchool] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error: err } = await getProfile(userId);
    if (data) {
      setForm({
        name: data.name || "",
        // "other" is the sign-up default for "didn't say": show it as empty.
        role: data.role && data.role !== "other" ? data.role : "",
        bio: data.bio || "",
        skills: data.skills?.join(", ") || "",
        instagram: data.instagram_url || "",
        linkedin: data.linkedin_url || "",
        reel: data.reel_url || "",
        handle: data.handle || "",
      });
      setAvatar(data.avatar_url);
      setMakes(data.makes ?? []);
      setMakesOther(data.makes_other ?? "");
      setSeeks(data.seeks ?? []);
      setSeeksOther(data.seeks_other ?? "");
      setGrows(data.grows ?? []);
      setGrowsOther(data.grows_other ?? "");
      setHasSchool(data.badge === "student" || data.badge === "alum");
      setGraduated(data.badge === "alum");
      setSchoolName(data.school ?? "");
      setGradYear(data.grad_year ? String(data.grad_year) : "");
      setSavedSchool(`${data.school ?? ""}|${data.badge}|${data.grad_year ?? ""}`);
      const sc = isScene(data.scene) ? data.scene : null;
      setSceneChoice(sc);
      setSaved({ handle: data.handle || "", scene: sc });
      setVibes(data.vibes ?? []);
      setPhotos(data.portfolio_urls ?? []);
    } else if (err) {
      setError(err);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const pickAvatar = async () => {
    if (!userId || avatarBusy) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Allow photo access in Settings to change your photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    setAvatarBusy(true);
    const asset = result.assets[0];
    const { url, error: upErr } = await uploadFile(userId, "avatars", asset.uri, asset.mimeType || "image/jpeg");
    if (upErr || !url) {
      setAvatarBusy(false);
      setError(upErr || "That photo didn't upload. Try again.");
      return;
    }
    const { error: saveErr } = await updateProfile(userId, { avatar_url: url });
    setAvatarBusy(false);
    if (saveErr) setError(saveErr);
    else setAvatar(url);
  };

  const onSave = async () => {
    if (!userId) return;
    // The profile has to stay complete: the same things sign-up asked for.
    const missing =
      !form.name.trim() ? "Add your name." :
      !form.bio.trim() ? "Add a short bio." :
      !scene ? "Pick where you are." :
      photos.length < 1 ? "Keep at least one photo besides your profile photo." :
      !makes.length ? "Pick at least one thing you make." :
      !seeks.length ? "Pick who you're looking for." :
      grows.length > 2 ? "Pick up to 2 skills you want to build." :
      (makes.includes("other") && !makesOther.trim()) ||
      (seeks.includes("other") && !seeksOther.trim()) ||
      (grows.includes("other") && !growsOther.trim()) ? "Type a few words for Other." :
      hasSchool && !school.trim() ? "Add your school." :
      hasSchool && graduated && !/^\d{4}$/.test(gradYear) ? "Add the year you graduated." :
      null;
    if (missing) {
      setError(missing);
      return;
    }
    setSaving(true);
    setError(null);

    if (`${school.trim()}|${graduated ? "alum" : "student"}|${gradYear}` !== savedSchool) {
      const sErr = await setSchool(school.trim(), graduated, school.trim() && gradYear ? Number(gradYear) : null);
      if (sErr) {
        setSaving(false);
        setError(sErr);
        return;
      }
    }

    // Handle first: it's the field most likely to be refused ("That handle is
    // taken."), and stopping here leaves nothing half-saved.
    const handle = form.handle.trim().replace(/^@/, "").toLowerCase();
    if (handle !== saved.handle) {
      const { error: hErr, handle: stored } = await setHandle(handle);
      if (hErr) {
        setSaving(false);
        setError(hErr);
        return;
      }
      setSaved((s) => ({ ...s, handle: stored ?? "" }));
    }
    if (scene !== saved.scene) {
      const { error: sErr } = await setScene(scene);
      if (sErr) {
        setSaving(false);
        setError(sErr);
        return;
      }
      setSaved((s) => ({ ...s, scene }));
    }

    const skillsArr = form.skills.split(",").map((s) => s.trim()).filter(Boolean);
    const { error: err } = await updateProfile(userId, {
      name: form.name.trim(),
      role: roleFromMakes(makes, makesOther),
      makes,
      makes_other: makes.includes("other") ? makesOther.trim() : null,
      seeks,
      seeks_other: seeks.includes("other") ? seeksOther.trim() : null,
      grows,
      grows_other: grows.includes("other") ? growsOther.trim() : null,
      bio: form.bio.trim() || undefined,
      skills: skillsArr.length ? skillsArr : undefined,
      vibes: vibes.length ? vibes : [],
      instagram_url: normalizeSocialUrl("instagram", form.instagram),
      linkedin_url: normalizeSocialUrl("linkedin", form.linkedin),
      reel_url: form.reel.trim() ? normalizeReel(form.reel) : null,
    });
    setSaving(false);
    // `err` starting with "Saved." means the row saved and only the reel
    // column is missing on this database — worth saying, not worth blocking.
    if (err && !err.startsWith("Saved.")) {
      setError(err);
      return;
    }
    trackEvent("profile_saved");
    // The profile is saved; a stale verification badge isn't worth blocking
    // the screen over, but it is worth a line in the log rather than silence.
    const { error: verErr } = await supabase.rpc("refresh_profile_verification", { p_user_id: userId });
    if (verErr) console.warn("refresh_profile_verification failed", verErr.message);
    router.back();
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable hitSlop={12} onPress={() => router.back()} accessibilityLabel="Close">
          <X size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Edit profile</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.text} />
        </View>
      ) : (
        <View
          style={{ flex: 1 }}
        >
          <ScrollView scrollEnabled={!dragging} automaticallyAdjustKeyboardInsets contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <ErrorBanner message={error} />

            <Pressable onPress={pickAvatar} style={styles.avatarRow} accessibilityRole="button">
              <Avatar creator={{ name: form.name || "You", avatar_url: avatar }} size="lg" />
              <Text style={styles.avatarText}>{avatarBusy ? "Uploading…" : "Change profile photo"}</Text>
            </Pressable>

            <Field label="Name">
              <Input value={form.name} onChangeText={(t) => setForm({ ...form, name: t })} />
            </Field>

            <Field label="Handle" hint="3 to 20 letters, numbers, periods or underscores. You can change it once every 30 days.">
              <Input
                value={form.handle}
                onChangeText={(t) => setForm({ ...form, handle: t })}
                placeholder="yourname"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={31}
                leading={<Text style={styles.at}>@</Text>}
              />
            </Field>

            <Field label="Area" hint="People near you come first.">
              <SceneChips<Scene | null>
                value={scene}
                onChange={(s) => setSceneChoice(s === scene ? null : s)}
              />
            </Field>

            {/* Everyone can add a school. Student or alum is only for a
                school email: it's what the verified badge says. */}
            <Field label={hasSchool ? "School" : "School (optional)"}>
              {hasSchool ? (
                <ChipRow>
                  <Chip label="Current student" size="sm" selected={graduated === false} onPress={() => setGraduated(false)} />
                  <Chip label="Alum" size="sm" selected={graduated === true} onPress={() => setGraduated(true)} />
                </ChipRow>
              ) : null}
              <Input value={school} onChangeText={setSchoolName} placeholder="Your school" />
              {hasSchool || school.trim() ? (
                <Input
                  value={gradYear}
                  onChangeText={(t) => setGradYear(t.replace(/\D/g, "").slice(0, 4))}
                  placeholder={graduated ? "Year you graduated" : "Graduation year (optional)"}
                  keyboardType="number-pad"
                />
              ) : null}
            </Field>

            <Field label="I make">
              <CategoryPicker value={makes} onChange={setMakes} other={makesOther} onOtherChange={setMakesOther} />
            </Field>
            <Field label="I'm looking for">
              <CategoryPicker value={seeks} onChange={setSeeks} other={seeksOther} onOtherChange={setSeeksOther} />
            </Field>
            <Field label="Skills I want to build (optional)" hint="Pick up to 2.">
              <CategoryPicker value={grows} onChange={setGrows} other={growsOther} onOtherChange={setGrowsOther} max={2} />
            </Field>

            <Field label="Reel or portfolio link" hint="Instagram, Vimeo, your site. People look here first.">
              <Input
                value={form.reel}
                onChangeText={(t) => setForm({ ...form, reel: t })}
                placeholder="vimeo.com/you"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
            </Field>

            {/* Photos save as they're picked, not on Save: they're files. */}
            {userId ? (
              <Field label="Photos" hint="Hold a photo and drag it to move it. The first one shows first.">
                <PortfolioPhotos userId={userId} photos={photos} onChange={setPhotos} onError={setError} onDragging={setDragging} />
              </Field>
            ) : null}

            <Field label="Skills and gear" hint="Comma-separated">
              <Input
                value={form.skills}
                onChangeText={(t) => setForm({ ...form, skills: t })}
                placeholder="e.g. Steadicam, Resolve, own a C70"
              />
            </Field>

            <Field label="Bio">
              <TextArea
                value={form.bio}
                onChangeText={(t) => setForm({ ...form, bio: t })}
                numberOfLines={4}
                placeholder="A short bio about your work."
              />
            </Field>

            <Field label="Instagram">
              <Input
                value={form.instagram}
                onChangeText={(t) => setForm({ ...form, instagram: t })}
                placeholder="@handle or URL"
                autoCapitalize="none"
              />
            </Field>

            <Field label="LinkedIn">
              <Input
                value={form.linkedin}
                onChangeText={(t) => setForm({ ...form, linkedin: t })}
                placeholder="linkedin.com/in/you"
                autoCapitalize="none"
              />
            </Field>

            <Field label="Taste" hint="Helps rank projects for you (up to 5)">
              <View style={styles.vibeRow}>
                {VIBE_PRESETS.map((v) => {
                  const on = vibes.includes(v);
                  return (
                    <Pressable
                      key={v}
                      onPress={() =>
                        setVibes((prev) =>
                          on ? prev.filter((x) => x !== v) : prev.length < 5 ? [...prev, v] : prev
                        )
                      }
                      style={[styles.vibeChip, on && styles.vibeChipOn]}
                    >
                      <Text style={[styles.vibeChipText, on && styles.vibeChipTextOn]}>{v}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </Field>
          </ScrollView>

          <SafeAreaView edges={["bottom"]} style={styles.footer}>
            <Button title="Save profile" variant="primary" loading={saving} onPress={onSave} />
          </SafeAreaView>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatarText: { ...typography.body, fontFamily: fonts.semibold, color: colors.brandText },
  safe: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { ...typography.headline, color: colors.text },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, gap: 20, paddingBottom: 32 },
  subLabel: {
    ...typography.caption,
    fontFamily: fonts.semibold,
    color: colors.textSecondary,
    marginTop: 10,
  },
  at: { ...typography.body, color: colors.textSecondary },
  vibeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  vibeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  vibeChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  vibeChipText: { ...typography.caption, color: colors.textSecondary },
  vibeChipTextOn: { color: colors.white, fontFamily: fonts.semibold },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

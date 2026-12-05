import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "@/lib/nav";
import { Trash2, X } from "lucide-react-native";

import { ProjectForm, type SpotDraft } from "@/components/ProjectForm";
import { getTeam, saveSlots } from "@/lib/teams";
import { Button } from "@/components/ui/Button";
import { colors, typography } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { deletePost, projectRoles, updatePost, type CollabPost } from "@/lib/db";
import { supabase } from "@/lib/supabase";

export default function EditProjectsScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { userId } = useAuth();

  const [post, setPost] = useState<CollabPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [externalErr, setExternalErr] = useState<string | null>(null);
  const [spots, setSpots] = useState<SpotDraft[] | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("collab_posts")
      .select("*")
      .eq("id", id)
      .single();
    if (error) setExternalErr(error.message);
    setPost(data as CollabPost);
    // The spots, so the form shows what's there (none on older posts).
    const team = await getTeam(id);
    setSpots(team.slots.length ? team.slots.map((s) => ({ category: s.category, other_label: s.other_label, count: s.count })) : null);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const onDelete = () => {
    Alert.alert(
      "Delete this project?",
      "Matches already made from it keep their chats, but nobody new can apply.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!id) return;
            setBusy(true);
            const { error } = await deletePost(id);
            setBusy(false);
            if (error) {
              setExternalErr(error);
              return;
            }
            goBack(router);
          },
        },
      ]
    );
  };

  if (loading || !userId) {
    return (
      <SafeAreaView style={styles.safe} edges={["bottom"]}>
        <View style={styles.loading}>
          <ActivityIndicator color={colors.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!post) {
    return (
      <SafeAreaView style={styles.safe} edges={["bottom"]}>
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <View style={{ width: 24 }} />
          <Text style={styles.headerTitle}>Project not found</Text>
          <Pressable hitSlop={12} onPress={() => goBack(router)}>
            <X size={22} color={colors.text} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <View style={{ width: 24 }} />
        <Text style={styles.headerTitle}>Edit project</Text>
        <Pressable hitSlop={12} onPress={() => goBack(router)} accessibilityLabel="Close">
          <X size={22} color={colors.text} />
        </Pressable>
      </View>

      <ProjectForm
        userId={userId}
        submitLabel="Save changes"
        busy={busy}
        externalError={externalErr}
        initial={{
          title: post.title,
          description: post.description ?? "",
          roles: projectRoles(post),
          projectStart: post.project_start ?? null,
          projectEnd: post.project_end ?? null,
          location: post.location ?? "",
          region: post.region ?? null,
          isRemote: post.is_remote ?? false,
          payTypes: post.pay_types?.length ? post.pay_types : post.pay_type ? [post.pay_type] : [],
          compensation: post.compensation ?? "",
          mediaUrls: post.media_urls ?? [],
          ...(spots ? { spots } : {}),
          schoolOnly: post.school_only ?? false,
        }}
        onSubmit={async (v) => {
          setBusy(true);
          const { error } = await updatePost(post.id, {
            title: v.title,
            description: v.description,
            roles: v.roles,
            looking_for: v.roles,
            project_start: v.projectStart,
            project_end: v.projectEnd,
            location: v.location || null,
            pay_type: v.payTypes[0] ?? null,
            pay_types: v.payTypes,
            region: v.region,
            is_remote: v.isRemote,
            compensation: v.compensation || null,
            media_urls: v.mediaUrls.length ? v.mediaUrls : null,
            school_only: v.schoolOnly,
          });
          const spotErr = error ? null : await saveSlots(post.id, v.spots);
          setBusy(false);
          if (!error && !spotErr) goBack(router);
          return { error: error ?? spotErr };
        }}
      />

      <View style={styles.deleteBar}>
        <Button
          title="Delete project"
          variant="danger"
          leadingIcon={<Trash2 size={16} color={colors.white} />}
          onPress={onDelete}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: { ...typography.headline, flex: 1, textAlign: "center" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  deleteBar: { paddingHorizontal: 16, paddingBottom: 8 },
});

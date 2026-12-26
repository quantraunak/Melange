import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { WholeImage } from "@/components/WholeImage";
import { useFocusEffect, useRouter } from "expo-router";

import { sized } from "@/lib/imageUrl";
import { supabase } from "@/lib/supabase";
import { colors, fonts, radii, spacing, typography } from "@/lib/theme";

type Made = {
  id: string;
  title: string;
  description: string | null;
  photo: string | null;
  credits: string;
};

/**
 * Made together: finished projects their teams chose to show
 * (collab_posts.on_explore, 33_project_teams.sql), newest first, with
 * credits for everyone who wants their name on it. No stand-in examples:
 * until a team shows a finished project, the section says so.
 */
export function MadeTogether() {
  const router = useRouter();
  const [rows, setRows] = useState<Made[]>([]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      (async () => {
        const { data: posts, error } = await supabase
          .from("collab_posts")
          .select("*")
          .not("finished_at", "is", null)
          .eq("on_explore", true)
          .order("finished_at", { ascending: false })
          .limit(30);
        if (error || !posts?.length || !live) return;
        const ids = posts.map((p) => p.id as string);
        const { data: members } = await supabase
          .from("project_members")
          .select("post_id, user_id, credit_visible")
          .in("post_id", ids)
          .eq("status", "joined");
        const people = [...new Set([...posts.map((p) => p.owner_id as string), ...(members || []).map((m) => m.user_id as string)])];
        const { data: profiles } = await supabase.from("profiles").select("user_id, name, avatar_url").in("user_id", people);
        if (!live) return;
        const avatar = new Map((profiles || []).map((p) => [p.user_id as string, (p.avatar_url as string | null) ?? null]));
        const name = new Map((profiles || []).map((p) => [p.user_id as string, (p.name as string).split(" ")[0]]));
        setRows(
          posts.map((p) => ({
            id: p.id as string,
            title: p.title as string,
            // The story the team wrote when they finished, else the project's description.
            description: ((p.finished_story as string | null) ?? null) || ((p.description as string | null) ?? null),
            // No photos: the poster's profile photo.
            photo: ((p.media_urls as string[] | null) ?? [])[0] ?? avatar.get(p.owner_id as string) ?? null,
            credits: [
              name.get(p.owner_id as string),
              ...(members || [])
                .filter((m) => m.post_id === p.id && m.credit_visible !== false)
                .map((m) => name.get(m.user_id as string)),
            ]
              .filter(Boolean)
              .join(", "),
          }))
        );
      })();
      return () => {
        live = false;
      };
    }, [])
  );

  return (
    <View style={styles.wrap}>
      <Text style={styles.intro}>Finished projects made by people who met on Melange.</Text>
      {rows.length === 0 ? (
        <Text style={styles.empty}>
          Nothing here yet. When you finish a project, you can show it here with credit for everyone on it.
        </Text>
      ) : null}
      {rows.map((m) => (
        <Pressable
          key={m.id}
          onPress={() => router.push({ pathname: "/post/[id]", params: { id: m.id } })}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
        >
          {m.photo ? <WholeImage uri={sized(m.photo, 900, 900) ?? m.photo} style={styles.photo} /> : null}
          <View style={styles.body}>
            <Text style={styles.title}>{m.title}</Text>
            {m.description ? (
              <Text style={styles.desc} numberOfLines={3}>
                {m.description}
              </Text>
            ) : null}
            <Text style={styles.more}>Read the story</Text>
            {m.credits ? <Text style={styles.credits}>{`Made by ${m.credits}`}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  intro: { ...typography.body, color: colors.textSecondary },
  card: {
    borderRadius: radii.lg,
    overflow: "hidden",
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  photo: { width: "100%", aspectRatio: 4 / 3, backgroundColor: colors.surfaceSunken },
  body: { padding: spacing.md, gap: 4 },
  empty: { ...typography.body, color: colors.textTertiary },
  title: { ...typography.title, color: colors.text },
  desc: { ...typography.body, color: colors.textSecondary },
  credits: { ...typography.caption, fontFamily: fonts.semibold, color: colors.text },
  more: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText, marginTop: 2 },
});

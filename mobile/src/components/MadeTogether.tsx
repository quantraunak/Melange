import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";

import { PhotoViewer } from "@/components/PhotoViewer";
import { sized } from "@/lib/imageUrl";
import { supabase } from "@/lib/supabase";
import { colors, fonts, radii, spacing, typography } from "@/lib/theme";

type Made = {
  id: string;
  title: string;
  description: string | null;
  photo: string | null;
  credits: string;
  example?: boolean;
};

/**
 * Examples, so the section shows what's possible before many projects are
 * finished. Clearly marked; they use photos that were already in the app.
 */
const EXAMPLES: Made[] = [
  {
    id: "example-1",
    title: "Golden-hour rooftop editorial",
    description: "A photographer, a model and a stylist shot a portfolio editorial in one evening.",
    photo: "https://images.unsplash.com/photo-1767390649099-90a5e594e35d?w=1200&q=80&auto=format&fit=crop",
    credits: "Photo · Modeling · Styling",
    example: true,
  },
  {
    id: "example-2",
    title: "Two-day short film",
    description: "A director, an actor, a sound person and a writer made a five-minute short.",
    photo: "https://images.unsplash.com/photo-1632187981988-40f3cbaeef5e?w=1200&q=80&auto=format&fit=crop",
    credits: "Film · Acting · Music · Writing",
    example: true,
  },
  {
    id: "example-3",
    title: "Street style photo walk",
    description: "Three photographers and two stylists turned a Saturday walk into a lookbook.",
    photo: "https://images.unsplash.com/photo-1761069234906-a7c77124f641?w=1200&q=80&auto=format&fit=crop",
    credits: "Photo · Styling",
    example: true,
  },
  {
    id: "example-4",
    title: "Editorial beauty shoot",
    description: "A makeup artist built her portfolio with a photographer and a model.",
    photo: "https://images.unsplash.com/photo-1636023730877-233b9237d4ec?w=1200&q=80&auto=format&fit=crop",
    credits: "Styling · Photo · Modeling",
    example: true,
  },
];

/**
 * Made together: finished projects their teams chose to show
 * (collab_posts.on_explore, 33_project_teams.sql), newest first, with
 * credits for everyone who wants their name on it. Then the examples.
 */
export function MadeTogether() {
  const router = useRouter();
  const [rows, setRows] = useState<Made[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      (async () => {
        const { data: posts, error } = await supabase
          .from("collab_posts")
          .select("id, title, description, media_urls, owner_id, finished_at")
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
        const { data: profiles } = await supabase.from("profiles").select("user_id, name").in("user_id", people);
        if (!live) return;
        const name = new Map((profiles || []).map((p) => [p.user_id as string, (p.name as string).split(" ")[0]]));
        setRows(
          posts.map((p) => ({
            id: p.id as string,
            title: p.title as string,
            description: (p.description as string | null) ?? null,
            photo: ((p.media_urls as string[] | null) ?? [])[0] ?? null,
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

  const all = [...rows, ...EXAMPLES];
  return (
    <View style={styles.wrap}>
      <Text style={styles.intro}>Finished projects made by people who met on Melange.</Text>
      {all.map((m) => (
        <Pressable
          key={m.id}
          onPress={() => (m.example ? (m.photo ? setViewing(m.photo) : undefined) : router.push({ pathname: "/post/[id]", params: { id: m.id } }))}
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
        >
          {m.photo ? <Image source={{ uri: sized(m.photo, 600, 450) }} style={styles.photo} contentFit="cover" /> : null}
          <View style={styles.body}>
            {m.example ? <Text style={styles.example}>Example</Text> : null}
            <Text style={styles.title}>{m.title}</Text>
            {m.description ? <Text style={styles.desc}>{m.description}</Text> : null}
            {m.credits ? <Text style={styles.credits}>{m.example ? m.credits : `Made by ${m.credits}`}</Text> : null}
          </View>
        </Pressable>
      ))}
      <PhotoViewer photos={viewing ? [viewing] : []} index={viewing ? 0 : null} onClose={() => setViewing(null)} />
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
  example: { ...typography.micro, fontFamily: fonts.semibold, color: colors.textTertiary, textTransform: "uppercase", letterSpacing: 0.8 },
  title: { ...typography.title, color: colors.text },
  desc: { ...typography.body, color: colors.textSecondary },
  credits: { ...typography.caption, fontFamily: fonts.semibold, color: colors.text },
});

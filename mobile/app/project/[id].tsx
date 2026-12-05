import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Flag, UserPlus } from "lucide-react-native";

import { ChatBubble } from "@/components/chat/ChatBubble";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { useAuth } from "@/lib/auth";
import { MODELING_TIP, SAFETY_TIP } from "@/lib/conduct";
import { supabase } from "@/lib/supabase";
import { AddPeopleSheet } from "@/components/ProjectTeam";
import { getProjectMessages, getTeam, inviteToProject, sendProjectMessage, type ProjectMessage, type Team } from "@/lib/teams";
import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";

/**
 * The project chat: one group chat for the team (33_project_teams.sql).
 * Updates ("Maya joined as Photo", "This project is finished!") come in as
 * messages from Melange, so there's nothing to miss elsewhere.
 */
export default function ProjectChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { userId } = useAuth();
  const [title, setTitle] = useState("");
  /** The poster can add people from here: name or @username, then a spot. */
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [team, setTeam] = useState<Team>({ slots: [], members: [] });
  const [adding, setAdding] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [modeling, setModeling] = useState(false);
  const [messages, setMessages] = useState<ProjectMessage[] | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<FlatList<ProjectMessage>>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    (async () => {
      const [{ data: post }, team, msgs] = await Promise.all([
        supabase.from("collab_posts").select("title, owner_id").eq("id", id).maybeSingle(),
        getTeam(id),
        getProjectMessages(id),
      ]);
      if (!live) return;
      setTitle((post?.title as string) ?? "Project");
      setOwnerId((post?.owner_id as string) ?? null);
      setTeam(team);
      const ids = [post?.owner_id as string, ...team.members.filter((m) => m.status === "joined").map((m) => m.user_id)].filter(Boolean);
      const { data: people } = await supabase.from("profiles").select("user_id, name, makes, seeks").in("user_id", ids);
      if (!live) return;
      setNames(Object.fromEntries((people || []).map((p) => [p.user_id as string, (p.name as string).split(" ")[0]])));
      setModeling(
        team.slots.some((s) => s.category === "modeling") ||
          (people || []).some((p) => [...((p.makes as string[]) ?? []), ...((p.seeks as string[]) ?? [])].includes("modeling"))
      );
      setMessages(msgs.data);
      setError(msgs.error);
    })();
    const channel = supabase
      .channel(`project-chat:${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "project_messages", filter: `post_id=eq.${id}` }, (payload) => {
        const m = payload.new as ProjectMessage;
        setMessages((prev) => (prev ? (prev.some((x) => x.id === m.id) ? prev : [...prev, m]) : [m]));
      })
      .subscribe();
    return () => {
      live = false;
      supabase.removeChannel(channel);
    };
  }, [id]);

  useEffect(() => {
    if (messages?.length) requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
  }, [messages?.length]);

  const send = async () => {
    if (!id || !userId || !text.trim() || sending) return;
    setSending(true);
    const body = text.trim();
    setText("");
    const { data, error: err } = await sendProjectMessage(id, userId, body);
    setSending(false);
    if (err || !data) {
      setError(err);
      setText(body);
      return;
    }
    setMessages((prev) => (prev ? (prev.some((x) => x.id === data.id) ? prev : [...prev, data]) : [data]));
  };

  const header = useMemo(
    () => (
      <View style={styles.tip}>
        <Text style={styles.tipText}>{SAFETY_TIP}</Text>
        {modeling ? <Text style={styles.tipText}>{MODELING_TIP}</Text> : null}
      </View>
    ),
    [modeling]
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.headerBar}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => id && router.push({ pathname: "/post/[id]", params: { id } })}
          accessibilityRole="button"
        >
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.sub}>Project chat · tap for the project</Text>
        </Pressable>
        {userId && userId === ownerId ? (
          <Pressable onPress={() => setAdding(true)} hitSlop={12} accessibilityLabel="Add people">
            <UserPlus size={20} color={colors.text} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => id && router.push({ pathname: "/report/[kind]/[id]", params: { kind: "post", id } })}
          hitSlop={12}
          accessibilityLabel="Report"
        >
          <Flag size={18} color={colors.iconFaint} />
        </Pressable>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {error ? (
          <View style={{ paddingHorizontal: GUTTER, paddingTop: 8 }}>
            <ErrorBanner message={error} />
          </View>
        ) : null}
        {messages === null ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.textSecondary} />
        ) : (
          <FlatList
            ref={list}
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.list}
            ListHeaderComponent={header}
            renderItem={({ item, index }) =>
              item.sender_id === null ? (
                <Text style={styles.system}>{item.body}</Text>
              ) : (
                <ChatBubble
                  item={{ ...item, sender_id: item.sender_id, content: item.body }}
                  prev={(() => {
                    const p = messages[index - 1];
                    return p && p.sender_id ? { ...p, sender_id: p.sender_id, content: p.body } : undefined;
                  })()}
                  isMe={item.sender_id === userId}
                  senderName={names[item.sender_id] ?? "Someone"}
                />
              )
            }
          />
        )}
        <ChatComposer value={text} onChangeText={setText} onSend={send} sending={sending} placeholder="Message the team…" />
      </KeyboardAvoidingView>
      {id ? (
        <AddPeopleSheet
          visible={adding}
          team={team}
          postId={id}
          onClose={() => setAdding(false)}
          onInvite={async (slotId, who) => {
            const err = await inviteToProject(slotId, who);
            getTeam(id).then(setTeam);
            return err;
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { ...typography.bodyStrong, color: colors.text },
  sub: { ...typography.micro, color: colors.textSecondary },
  list: { paddingHorizontal: 14, paddingVertical: 12, flexGrow: 1 },
  tip: { gap: 4, padding: 10, marginBottom: 8, borderRadius: radii.md, backgroundColor: colors.surfaceSunken },
  tipText: { ...typography.caption, color: colors.textSecondary, textAlign: "center" },
  system: {
    ...typography.caption,
    fontFamily: fonts.semibold,
    color: colors.textSecondary,
    textAlign: "center",
    marginVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
});

import { useCallback, useEffect, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Users } from "lucide-react-native";

import { Button } from "@/components/ui/Button";
import { supabase } from "@/lib/supabase";
import { groupInviteMessage, inviteStatus, inviteUrl, myGroupInvite, type Invite } from "@/lib/join";
import { colors, fonts, radii, spacing, typography } from "@/lib/theme";

/**
 * A group invite link (38_open_door.sql): one link for up to 20 friends, for
 * 14 days, the way the admin page makes them. Shows how many joined, with
 * Copy and Share. On the You tab, the invite screen, and right after posting
 * a project. Hidden on a database without the update.
 */
export function GroupInviteCard({ userId, intro }: { userId: string; intro?: string }) {
  const [link, setLink] = useState<Invite | null>(null);
  /** false until we know whether the database has group links for members. */
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from("personal_invites")
      .select("*")
      .eq("inviter_id", userId)
      .eq("share_link", false)
      .not("max_uses", "is", null)
      .is("canceled_at", null)
      .order("created_at", { ascending: false })
      .limit(1);
    // No share_link column: 38_open_door.sql isn't on this database yet.
    if (err) return;
    setLink(((data ?? [])[0] as Invite | undefined) ?? null);
    setReady(true);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const make = async (fresh: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await myGroupInvite(fresh);
    setBusy(false);
    if (err || !data) {
      setError(err || "Couldn't make the link. Try again.");
      return null;
    }
    setLink(data);
    return data;
  };

  const share = async () => {
    const l = link && inviteStatus(link) === "open" ? link : await make(false);
    if (!l) return;
    await Share.share({ message: groupInviteMessage(l.token) }).catch(() => {});
    load();
  };

  const copy = async () => {
    if (!link) return;
    try {
      await Clipboard.setStringAsync(inviteUrl(link.token));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Use Share instead.");
    }
  };

  if (!ready) return null;
  const status = link ? inviteStatus(link) : null;
  const until = link ? new Date(link.expires_at).toLocaleDateString([], { month: "short", day: "numeric" }) : "";

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Users size={18} color={colors.text} />
        <Text style={styles.title}>Group invite link</Text>
      </View>
      <Text style={styles.body}>
        {intro ?? "One link for a group chat or your story: up to 20 friends can join with it, for 2 weeks."}
      </Text>
      {link ? (
        <Text style={styles.meta}>
          {link.uses ?? 0} of {link.max_uses} joined
          {status === "open" ? ` · until ${until}` : status === "full" ? " · full" : status === "expired" ? " · expired" : ""}
        </Text>
      ) : null}
      {link && status === "open" ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Button title="Share link" variant="primary" loading={busy} onPress={share} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title={copied ? "Copied" : "Copy link"} variant="outline" onPress={copy} />
          </View>
        </View>
      ) : (
        <Button
          title={link ? "Make a new link" : "Make a group link"}
          variant="primary"
          loading={busy}
          onPress={() => make(!!link).then((l) => l && share())}
        />
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  body: { ...typography.caption, color: colors.textSecondary },
  meta: { ...typography.bodyStrong, color: colors.text },
  row: { flexDirection: "row", gap: spacing.sm },
  error: { ...typography.caption, color: colors.dangerText },
});

import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Copy } from "lucide-react-native";
import { Chip } from "@/components/ui/Chip";
import { sceneLabel } from "@/lib/scenes";
import { colors, fonts, spacing, typography } from "@/lib/theme";

/** "✦ Founding", for after a name. The ✦ is the app's only ornament. */
export const FOUNDING_MARK = "✦";

/**
 * ✦ Founding · scene · @handle, under a name. Renders nothing when there's
 * nothing to say, so callers don't have to check.
 */
export function IdentityLine({
  founding,
  scene,
  handle,
}: {
  founding?: boolean | null;
  scene?: string | null;
  handle?: string | null;
}) {
  const label = sceneLabel(scene);
  if (!founding && !label && !handle) return null;
  return (
    <View style={styles.row}>
      {founding ? <Text style={styles.founding}>{FOUNDING_MARK} Founding</Text> : null}
      {label ? <Chip label={label} size="sm" tone="outline" /> : null}
      {handle ? <CopyHandle handle={handle} /> : null}
    </View>
  );
}

/** @handle: tap to copy it, so people can paste it into Add people or a text. */
function CopyHandle({ handle }: { handle: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(`@${handle}`);
      Haptics.selectionAsync().catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Nothing to show: the clipboard is unavailable.
    }
  };
  return (
    <Pressable
      onPress={copy}
      hitSlop={8}
      style={({ pressed }) => [styles.handleRow, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={`Copy @${handle}`}
    >
      <Text style={styles.handle} numberOfLines={1}>
        {copied ? "Copied!" : `@${handle}`}
      </Text>
      <Copy size={12} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  handleRow: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.xs },
  founding: { ...typography.caption, fontFamily: fonts.semibold, color: colors.accentInk },
  handle: { ...typography.caption, color: colors.textSecondary, flexShrink: 1 },
});

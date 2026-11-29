import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import QRCode from "react-native-qrcode-svg";
import { Copy, QrCode, X } from "lucide-react-native";

import { SITE_URL } from "@/lib/share";
import { colors, fonts, radii, spacing, typography } from "@/lib/theme";

/** melange-psi.vercel.app/u/<handle>: opens the profile, in the app or on the web. */
export function profileUrl(handle: string): string {
  return `${SITE_URL}/u/${handle}`;
}

/**
 * Your @handle with "Copy my profile link" and "Show my code" (a QR code of
 * the link). Meet someone at an event, they scan it, they're on your profile.
 */
export function ProfileCode({ handle, isMe }: { handle: string; isMe: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = profileUrl(handle);

  const copy = async () => {
    await Clipboard.setStringAsync(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <View style={styles.row}>
        <Pressable onPress={copy} style={styles.btn} accessibilityRole="button">
          <Copy size={14} color={colors.brandText} />
          <Text style={styles.btnText}>{copied ? "Copied!" : isMe ? "Copy my profile link" : "Copy profile link"}</Text>
        </Pressable>
        {isMe ? (
          <Pressable onPress={() => setOpen(true)} style={styles.btn} accessibilityRole="button">
            <QrCode size={14} color={colors.brandText} />
            <Text style={styles.btnText}>Show my code</Text>
          </Pressable>
        ) : null}
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)}>
          <View style={styles.card}>
            <Pressable onPress={() => setOpen(false)} hitSlop={12} style={styles.close} accessibilityLabel="Close">
              <X size={20} color={colors.text} />
            </Pressable>
            <Text style={styles.handle}>@{handle}</Text>
            <View style={styles.qr}>
              <QRCode value={url} size={220} color={colors.text} backgroundColor={colors.white} />
            </View>
            <Text style={styles.hint}>Scan to open my Melange profile</Text>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, marginTop: spacing.sm },
  btn: { flexDirection: "row", alignItems: "center", gap: 6 },
  btnText: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  card: { alignItems: "center", gap: spacing.md, padding: spacing.xl, borderRadius: radii.lg, backgroundColor: colors.white },
  close: { position: "absolute", top: spacing.md, right: spacing.md },
  handle: { ...typography.title, color: colors.text },
  qr: { padding: spacing.md, backgroundColor: colors.white },
  hint: { ...typography.caption, color: colors.textSecondary },
});

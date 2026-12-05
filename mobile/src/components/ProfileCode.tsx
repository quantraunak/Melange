import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { X } from "lucide-react-native";

import { SITE_URL } from "@/lib/share";
import { colors, radii, spacing, typography } from "@/lib/theme";

/** melange-psi.vercel.app/u/<handle>: opens the profile, in the app or on the web. */
export function profileUrl(handle: string): string {
  return `${SITE_URL}/u/${handle}`;
}

/**
 * A QR code of your profile link. Meet someone at an event, they scan it,
 * they're on your profile. Opened from the Share menu on your profile.
 */
export function ProfileCode({ handle, visible, onClose }: { handle: string; visible: boolean; onClose: () => void }) {
  const url = profileUrl(handle);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose}>
        <View style={styles.card}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityLabel="Close">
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
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  card: { alignItems: "center", gap: spacing.md, padding: spacing.xl, borderRadius: radii.lg, backgroundColor: colors.white },
  close: { position: "absolute", top: spacing.md, right: spacing.md },
  handle: { ...typography.title, color: colors.text },
  qr: { padding: spacing.md, backgroundColor: colors.white },
  hint: { ...typography.caption, color: colors.textSecondary },
});

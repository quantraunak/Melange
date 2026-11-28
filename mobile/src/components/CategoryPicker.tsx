import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Check } from "lucide-react-native";

import { Input } from "@/components/ui/Input";
import { CATEGORIES } from "@/lib/categories";
import { colors, fonts, radii, spacing, typography } from "@/lib/theme";

/**
 * The 13 categories as a checklist, each with what it covers in small grey
 * text. "Other" opens a box to type a few words. With `max`, picking one
 * more than allowed drops the oldest pick.
 */
export function CategoryPicker({
  value,
  onChange,
  other,
  onOtherChange,
  max,
  exclude = [],
}: {
  value: string[];
  onChange: (next: string[]) => void;
  other: string;
  onOtherChange: (t: string) => void;
  max?: number;
  /** Ids not offered here (none by default). */
  exclude?: string[];
}) {
  const toggle = (id: string) => {
    Haptics.selectionAsync().catch(() => {});
    if (value.includes(id)) {
      onChange(value.filter((v) => v !== id));
      return;
    }
    const next = [...value, id];
    onChange(max && next.length > max ? next.slice(next.length - max) : next);
  };

  return (
    <View style={styles.list}>
      {CATEGORIES.filter((c) => !exclude.includes(c.id)).map((c) => {
        const on = value.includes(c.id);
        return (
          <View key={c.id}>
            <Pressable
              onPress={() => toggle(c.id)}
              style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && { opacity: 0.8 }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
            >
              <View style={[styles.box, on && styles.boxOn]}>{on ? <Check size={13} color={colors.white} /> : null}</View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{c.label}</Text>
                {c.hint ? <Text style={styles.hint}>{c.hint}</Text> : null}
              </View>
            </Pressable>
            {c.id === "other" && on ? (
              <Input
                value={other}
                onChangeText={onOtherChange}
                placeholder="A few words, like Tattoo art"
                maxLength={40}
                autoFocus
                containerStyle={{ marginTop: spacing.sm }}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    backgroundColor: colors.white,
  },
  rowOn: { borderColor: colors.text, backgroundColor: colors.surface },
  box: {
    width: 20,
    height: 20,
    borderRadius: radii.sm,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.text, borderColor: colors.text },
  label: { ...typography.bodyStrong, fontFamily: fonts.semibold, color: colors.text },
  hint: { ...typography.micro, color: colors.textSecondary },
});

import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";

/**
 * A photo shown whole, never cropped to fit its frame: a blurred copy fills
 * the frame and the real photo sits on top at its own shape. Use it where a
 * crop cut off the part that mattered (project and event photos).
 */
export function WholeImage({
  uri,
  style,
  accessibilityLabel,
}: {
  uri: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  return (
    <View style={[styles.frame, style]} accessible={!!accessibilityLabel} accessibilityLabel={accessibilityLabel}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} cachePolicy="memory-disk" />
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" transition={160} cachePolicy="memory-disk" />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden", backgroundColor: "#111" },
});

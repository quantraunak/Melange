import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Dimensions, Image, Pressable, StyleSheet, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { Plus, X } from "lucide-react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";

import { colors, GUTTER, radii, spacing } from "@/lib/theme";
import { PORTFOLIO_MAX_IMAGES, updatePortfolio, uploadFile } from "@/lib/db";

const COLS = 3;
const GAP = spacing.sm;
/** Three columns inside the screen gutter. */
const TILE = (Dimensions.get("window").width - GUTTER * 2 - GAP * 2) / 3;
const STEP = TILE + GAP;
const SPRING = { damping: 20, stiffness: 220 };

const left = (i: number) => {
  "worklet";
  return (i % COLS) * STEP;
};
const top = (i: number) => {
  "worklet";
  return Math.floor(i / COLS) * STEP;
};

/** A key per photo that stays the same while it moves (a URL could repeat). */
function keysFor(photos: string[]): string[] {
  const seen: Record<string, number> = {};
  return photos.map((u) => {
    seen[u] = (seen[u] ?? 0) + 1;
    return `${u}#${seen[u]}`;
  });
}

/**
 * The profile photo grid: add from the library, hold a photo and drag it to
 * change the order (the first one is the one people see first), tap a photo
 * to remove it.
 *
 * Photos are files, so they save as they're picked or moved rather than on a
 * Save button. Shared by Edit profile and the after-signup photos step, so the
 * two can't drift into different upload rules.
 *
 * `photos` is the list as the server has it; `onChange` is called only after
 * profiles.portfolio_urls has been written, so the grid never keeps an order
 * the profile doesn't actually have.
 */
export function PortfolioPhotos({
  userId,
  photos,
  onChange,
  onError,
  emptySlots = 1,
  onDragging,
}: {
  userId: string;
  photos: string[];
  onChange: (next: string[]) => void;
  onError: (message: string | null) => void;
  /** How many empty add tiles to show: 3 on the signup step reads as "three". */
  emptySlots?: number;
  /** True while a photo is held, so the screen can stop scrolling under it. */
  onDragging?: (dragging: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const keys = useMemo(() => keysFor(photos), [photos]);

  // Where each photo sits right now (key -> slot). Changes while dragging.
  const positions = useSharedValue<Record<string, number>>({});
  const resetPositions = () => {
    positions.value = Object.fromEntries(keys.map((k, i) => [k, i]));
  };
  useEffect(resetPositions, [keys]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (next: string[]) => {
    setBusy(true);
    onError(null);
    const { error } = await updatePortfolio(userId, next);
    setBusy(false);
    if (error) {
      onError(error);
      resetPositions(); // back to the order the profile still has
    } else onChange(next);
  };

  const add = async () => {
    if (busy) return;
    if (photos.length >= PORTFOLIO_MAX_IMAGES) {
      Alert.alert("Photos full", `Up to ${PORTFOLIO_MAX_IMAGES} photos.`);
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Photo permission denied", "Enable photo access in Settings.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: PORTFOLIO_MAX_IMAGES - photos.length,
      quality: 0.85,
    });
    if (result.canceled || !result.assets.length) return;

    setBusy(true);
    onError(null);
    const uploaded: string[] = [];
    for (const asset of result.assets) {
      const { url, error } = await uploadFile(userId, "posts", asset.uri, asset.mimeType || "image/jpeg", {
        width: asset.width,
        height: asset.height,
      });
      if (error || !url) {
        onError(error || "Upload failed.");
        break;
      }
      uploaded.push(url);
    }
    // Whatever did upload is kept, even if a later one failed.
    if (uploaded.length) {
      const next = [...photos, ...uploaded].slice(0, PORTFOLIO_MAX_IMAGES);
      const { error } = await updatePortfolio(userId, next);
      if (error) onError(error);
      else onChange(next);
    }
    setBusy(false);
  };

  const remove = (idx: number) => {
    if (busy) return;
    Alert.alert("Remove photo?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => save(photos.filter((_, i) => i !== idx)) },
    ]);
  };

  /** A drag ended: save the new order if it changed. */
  const dropped = (map: Record<string, number>) => {
    onDragging?.(false);
    const next = [...keys.keys()]
      .sort((a, b) => (map[keys[a]] ?? a) - (map[keys[b]] ?? b))
      .map((i) => photos[i]);
    if (next.every((u, i) => u === photos[i])) return;
    save(next);
  };

  const room = PORTFOLIO_MAX_IMAGES - photos.length;
  const addTiles = room > 0 ? Math.min(room, Math.max(1, emptySlots - photos.length)) : 0;
  const total = photos.length + addTiles;
  const rows = Math.max(1, Math.ceil(total / COLS));

  return (
    <View style={{ height: rows * STEP - GAP }}>
      {photos.map((url, idx) => (
        <DraggableTile
          key={keys[idx]}
          id={keys[idx]}
          start={idx}
          count={photos.length}
          positions={positions}
          disabled={busy}
          onDrop={dropped}
          onLift={() => onDragging?.(true)}
          onTap={() => remove(idx)}
          label={`Photo ${idx + 1} of ${photos.length}. Tap to remove, hold and drag to move.`}
        >
          <Image source={{ uri: url }} style={styles.tileImg} />
          <View style={styles.tileRemove}>
            <X size={12} color={colors.white} />
          </View>
        </DraggableTile>
      ))}
      {Array.from({ length: addTiles }, (_, i) => (
        <Pressable
          key={`add-${i}`}
          style={[styles.tile, styles.tileAdd, { position: "absolute", left: left(photos.length + i), top: top(photos.length + i) }]}
          onPress={add}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Add photos"
        >
          {busy && i === 0 ? (
            <ActivityIndicator color={colors.textTertiary} />
          ) : (
            <Plus size={22} color={colors.textTertiary} />
          )}
        </Pressable>
      ))}
    </View>
  );
}

/**
 * One photo. Hold it (a quarter second) and it lifts; drag it over another
 * slot and the others slide out of the way; let go and it settles there. A
 * plain tap is the remove. Holding first means a normal scroll never grabs a
 * photo by accident.
 */
function DraggableTile({
  id,
  start,
  count,
  positions,
  disabled,
  onDrop,
  onLift,
  onTap,
  label,
  children,
}: {
  id: string;
  start: number;
  count: number;
  positions: SharedValue<Record<string, number>>;
  disabled: boolean;
  onDrop: (map: Record<string, number>) => void;
  onLift: () => void;
  onTap: () => void;
  label: string;
  children: ReactNode;
}) {
  const x = useSharedValue(left(start));
  const y = useSharedValue(top(start));
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);
  const lifted = useSharedValue(false);

  // Slide to my slot whenever it changes (someone else is being dragged
  // past me, or the list was reset), unless I'm the one in the hand.
  useAnimatedReaction(
    () => positions.value[id],
    (slot, prev) => {
      if (slot === undefined || slot === prev || lifted.value) return;
      x.value = withSpring(left(slot), SPRING);
      y.value = withSpring(top(slot), SPRING);
    }
  );

  const lift = () => {
    onLift();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  };

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activateAfterLongPress(250)
    .onStart(() => {
      lifted.value = true;
      fromX.value = x.value;
      fromY.value = y.value;
      runOnJS(lift)();
    })
    .onUpdate((e) => {
      x.value = fromX.value + e.translationX;
      y.value = fromY.value + e.translationY;
      const col = Math.min(COLS - 1, Math.max(0, Math.round(x.value / STEP)));
      const row = Math.max(0, Math.round(y.value / STEP));
      const to = Math.min(count - 1, row * COLS + col);
      const map = positions.value;
      const from = map[id];
      if (from === undefined || to === from) return;
      // Everything between the old and new slot shifts one over.
      const next: Record<string, number> = {};
      for (const k in map) {
        const p = map[k];
        if (k === id) next[k] = to;
        else if (from < to && p > from && p <= to) next[k] = p - 1;
        else if (from > to && p < from && p >= to) next[k] = p + 1;
        else next[k] = p;
      }
      positions.value = next;
    })
    .onFinalize(() => {
      if (!lifted.value) return;
      const slot = positions.value[id] ?? start;
      x.value = withSpring(left(slot), SPRING);
      y.value = withSpring(top(slot), SPRING);
      lifted.value = false;
      runOnJS(onDrop)(positions.value);
    });

  const tap = Gesture.Tap()
    .enabled(!disabled)
    .onEnd((_e, ok) => {
      if (ok) runOnJS(onTap)();
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: withSpring(lifted.value ? 1.06 : 1, SPRING) }],
    zIndex: lifted.value ? 10 : 1,
    shadowOpacity: withSpring(lifted.value ? 0.25 : 0, SPRING),
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View
        style={[styles.tile, styles.abs, style]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: TILE,
    aspectRatio: 1,
    borderRadius: radii.sm,
    overflow: "hidden",
    backgroundColor: colors.surfaceSunken,
  },
  abs: {
    position: "absolute",
    left: 0,
    top: 0,
    overflow: "visible",
    shadowColor: colors.text,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  tileImg: { width: "100%", height: "100%", borderRadius: radii.sm },
  tileAdd: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
  },
  tileRemove: {
    position: "absolute",
    top: spacing.xs,
    right: spacing.xs,
    width: 22,
    height: 22,
    borderRadius: radii.pill,
    backgroundColor: colors.scrim,
    alignItems: "center",
    justifyContent: "center",
  },
});

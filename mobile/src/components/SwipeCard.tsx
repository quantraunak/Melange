import { useEffect, useState } from "react";
import { Dimensions, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { CalendarDays, Heart, MapPin, X } from "lucide-react-native";

import { colors, fonts, GUTTER, motion, radii, shadows, typography } from "@/lib/theme";
import { payLabel, projectDates, projectPlace, projectRoles, type PostWithCreator } from "@/lib/db";
import { sized } from "@/lib/imageUrl";
import { usePressScale } from "@/lib/usePressScale";
import { sceneLabel, type ScenePerson } from "@/lib/scenes";
import { categoryLabel, roleFromMakes } from "@/lib/categories";
import { Avatar } from "./Avatar";
import { FOUNDING_MARK } from "./IdentityLine";
import { Chip, ChipRow } from "./ui/Chip";
import { Scrim } from "./ui/Scrim";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");
const SWIPE_THRESHOLD = SCREEN_W * 0.28;
const ROTATION_MAX = 5; // degrees
/** Pivot below the screen, so the card hinges like held paper instead of spinning like a dial. */
const PIVOT = SCREEN_H * 1.15;

export type SwipeDir = "left" | "right";

/**
 * A card in the deck. Projects come first; when they run out the deck goes
 * on with people from your scene, drawn on the same plate so Discover never
 * stops at "all caught up" while there's someone left to meet.
 */
export type DeckCard = PostWithCreator & {
  isPerson?: boolean;
  /** A person card: who they're looking for, as words. */
  personSeeks?: string[];
  /** A person card: what they make (category ids), school and badge, for the filters. */
  personMakes?: string[];
  ownerSchool?: string | null;
  ownerBadge?: string | null;
  /** A project card: "2 of 3 spots filled: still need 1 Photo", and who's on it. */
  spotsLine?: string;
  team?: { user_id: string; name: string; avatar_url: string | null; role?: string }[];
  /** Roles still open, one entry per open spot type: "Photo", "2 Art". */
  openRoles?: string[];
};

/** A person, shaped as a card: their photos above, name and what they do on the plate. */
export function personCard(p: ScenePerson): DeckCard {
  return {
    id: `person:${p.user_id}`,
    owner_id: p.user_id,
    title: p.name,
    description: p.bio,
    looking_for: null,
    location: sceneLabel(p.scene),
    compensation: null,
    // Someone with only a profile photo (one photo is enough since 38) shows that.
    media_urls: p.portfolio_urls.length ? p.portfolio_urls : p.avatar_url ? [p.avatar_url] : [],
    is_active: true,
    created_at: "",
    creator: {
      user_id: p.user_id,
      name: p.name,
      // What they make goes on top; who they want goes on its own line.
      role: p.makes.length ? roleFromMakes(p.makes, p.makes_other) : p.role,
      avatar_url: p.avatar_url,
      founding: p.founding,
    },
    personSeeks: p.seeks.map((s) => categoryLabel(s, p.seeks_other)),
    personMakes: p.makes,
    ownerSchool: p.school,
    ownerBadge: p.badge,
    isPerson: true,
  };
}

/**
 * The project card: one photograph, full bleed, with the plate below it.
 *
 * The plate is the app's one structural idea. It is an opaque white surface
 * running edge to edge, square at the bottom and rounded at the top, carrying
 * the caption *and* the two verbs. It states a rule the rest of the app
 * follows: content is opaque and goes edge to edge; chrome floats inset and
 * is the only thing made of glass. Nothing washes over the photograph, so it
 * keeps its full density and chroma right down to the plate's top edge.
 */

function Poster({
  post,
  imageIndex,
  height,
}: {
  post: DeckCard;
  imageIndex: number;
  /** Frame height in points, so we can request the pixels we will actually draw. */
  height: number;
}) {
  // A project with no photos shows its poster's profile photo instead.
  const urls = post.media_urls?.length
    ? post.media_urls
    : !post.isPerson && post.creator?.avatar_url
      ? [post.creator.avatar_url]
      : [];
  const raw = urls[Math.min(imageIndex, Math.max(0, urls.length - 1))];
  // Overscan is part of the drawn area, so it is part of what we ask for.
  const uri = sized(raw, SCREEN_W + 48, height + 48);
  return (
    // Slight overscan so rotation cannot expose the ground at the corners.
    // 24pt, not 88: at 5 degrees about a pivot below the screen the worst-case
    // corner lift is about 19pt, and every extra point upscales the source
    // past its native width, which visibly softens the photograph.
    <View style={styles.poster}>
      {uri ? (
        <>
          {/* The whole photo, never cropped: a blurred copy fills the space
              around it instead of cutting the picture to fit the screen. */}
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} cachePolicy="memory-disk" />
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            transition={160}
            cachePolicy="memory-disk"
          />
        </>
      ) : (
        // No photo: the title, set large on paper. Never a stand-in graphic.
        <View style={styles.placeholder}>
          <Text style={styles.placeholderTitle} numberOfLines={4}>
            {post.title}
          </Text>
          <Text style={styles.placeholderText}>No photos yet</Text>
        </View>
      )}
    </View>
  );
}

/** One segment per image. Given its own band so the floating controls cannot cover it. */
function Segments({ count, index, topInset }: { count: number; index: number; topInset: number }) {
  if (count < 2) return null;
  return (
    <View style={[styles.segments, { top: topInset + 8 }]} pointerEvents="none">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.segment, i === index && styles.segmentOn]} />
      ))}
    </View>
  );
}

/**
 * The plate. Opaque white, edge to edge, carrying the caption and the verbs.
 */
function Plate({
  post,
  onPress,
  onPressCreator,
  bottom,
  onPass,
  onLike,
  onUndo,
  canUndo,
  busy,
}: {
  post: DeckCard;
  onPress: () => void;
  onPressCreator?: () => void;
  bottom: number;
  onPass?: () => void;
  onLike?: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
  busy?: boolean;
}) {
  const roles = projectRoles(post);
  const dates = projectDates(post);
  const pay = payLabel(post);
  const place = post.isPerson ? post.location : projectPlace(post, sceneLabel);
  // On a project, the chip on top is what the poster IS; who they need is a
  // line under the title. As chips on top, people read the roles they were
  // looking for as the poster's own job.
  const lookingFor = post.isPerson ? post.personSeeks ?? [] : roles;
  const press = usePressScale("card", { haptic: false });
  const interactive = !!onLike;

  return (
    <View style={[styles.plateWrap, { bottom }]} pointerEvents="box-none">
      <View style={styles.plateShadow}>
        <View style={styles.plateClip}>
          <Animated.View style={interactive ? press.style : undefined}>
            <Pressable
              onPress={onPress}
              onPressIn={interactive ? press.onPressIn : undefined}
              onPressOut={interactive ? press.onPressOut : undefined}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={
                post.isPerson ? `${post.title}. Open their profile.` : `${post.title}. Open project details.`
              }
              style={styles.caption}
            >
              {post.isPerson ? (
                roles.length ? (
                  <ChipRow style={styles.chips}>
                    {roles.slice(0, 3).map((r) => (
                      <Chip key={r} label={r} size="sm" tone="accent" />
                    ))}
                  </ChipRow>
                ) : null
              ) : post.openRoles?.length ? (
                // A project card is about the project: which roles are open.
                <ChipRow style={styles.chips}>
                  {post.openRoles.slice(0, 4).map((r) => (
                    <Chip key={r} label={`Open: ${r}`} size="sm" tone="accent" />
                  ))}
                </ChipRow>
              ) : null}

              <Text style={styles.title} numberOfLines={2}>
                {post.title}
                {post.isPerson && post.creator.founding ? ` ${FOUNDING_MARK}` : ""}
              </Text>

              {post.description ? (
                <Text style={styles.logline} numberOfLines={2}>
                  {post.description}
                </Text>
              ) : null}

              {post.spotsLine ? (
                <Text style={styles.lookingFor} numberOfLines={1}>
                  {post.spotsLine}
                </Text>
              ) : lookingFor.length ? (
                <Text style={styles.lookingFor} numberOfLines={1}>
                  Looking for: {lookingFor.join(", ")}
                </Text>
              ) : null}
              {post.team?.length ? (
                <View style={styles.teamRow}>
                  {post.team.slice(0, 5).map((m) => (
                    <Avatar key={m.user_id} creator={m} size="xs" />
                  ))}
                  <Text style={styles.teamText} numberOfLines={1}>
                    {post.team.map((m) => `${m.name.split(" ")[0]}${m.role ? ` (${m.role})` : ""}`).join(", ")} on the team
                  </Text>
                </View>
              ) : null}

              <View style={styles.metaRow}>
                {dates ? (
                  <View style={styles.meta}>
                    <CalendarDays size={14} color={colors.iconFaint} strokeWidth={1.75} />
                    <Text style={styles.metaText} numberOfLines={1}>
                      {dates}
                    </Text>
                  </View>
                ) : null}
                {place ? (
                  <View style={styles.meta}>
                    <MapPin size={14} color={colors.iconFaint} strokeWidth={1.75} />
                    <Text style={styles.metaText} numberOfLines={1}>
                      {place}
                    </Text>
                  </View>
                ) : null}
                {pay ? <Chip label={pay} size="sm" /> : null}
              </View>

              {/* Nested inside the plate's own press target on purpose: the
                  caption opens the project, the byline opens the person. A
                  person's card is the person, so it has no byline. */}
              {post.isPerson ? null : (
                <Pressable
                  onPress={onPressCreator}
                  disabled={!onPressCreator}
                  hitSlop={8}
                  accessibilityRole={onPressCreator ? "button" : undefined}
                  accessibilityLabel={onPressCreator ? `${post.creator.name}'s profile` : undefined}
                  style={({ pressed }) => [styles.byRow, pressed && onPressCreator && { opacity: 0.6 }]}
                >
                  <Avatar creator={post.creator} size="sm" />
                  <Text style={styles.byText} numberOfLines={1}>
                    <Text style={styles.byName}>{post.creator.name}</Text>
                    {post.creator.founding ? ` ${FOUNDING_MARK}` : ""}
                    {post.creator.verification_status === "verified" ? " ✓" : ""}
                    {post.creator.role ? `  ·  ${post.creator.role}` : ""}
                  </Text>
                </Pressable>
              )}
            </Pressable>
          </Animated.View>

          {interactive ? (
            <View style={styles.verbs}>
              {canUndo ? (
                <Pressable
                  onPress={onUndo}
                  disabled={busy}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel="Undo last swipe"
                  style={styles.undo}
                >
                  <UndoGlyph />
                </Pressable>
              ) : null}

              <VerbButton
                label="Pass"
                onPress={onPass}
                disabled={busy}
                tone="plain"
                glyph={<X size={28} color={colors.text} strokeWidth={2} />}
              />
              <VerbButton
                label="Like"
                onPress={onLike}
                disabled={busy}
                tone="accent"
                glyph={<Heart size={28} color={colors.onAccent} fill={colors.onAccent} />}
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function UndoGlyph() {
  return (
    <View style={styles.undoInner}>
      <Text style={styles.undoText}>Undo</Text>
    </View>
  );
}

function VerbButton({
  label,
  glyph,
  onPress,
  disabled,
  tone,
}: {
  label: string;
  glyph: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  tone: "plain" | "accent";
}) {
  const press = usePressScale("circle");
  return (
    <Animated.View style={press.style}>
      <Pressable
        onPress={onPress}
        onPressIn={disabled ? undefined : press.onPressIn}
        onPressOut={disabled ? undefined : press.onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={8}
        style={[styles.verb, tone === "accent" ? styles.verbAccent : styles.verbPlain]}
      >
        {glyph}
      </Pressable>
    </Animated.View>
  );
}

/**
 * The next card, visible behind the top one.
 *
 * Driven by the front card's drag rather than a mount effect: it used to
 * spring 0.97 → 0.97 forever because the component was never remounted, so
 * the deck had no depth cue at all.
 */
export function SwipeCardBehind({
  post,
  tx,
  barTop,
}: {
  post: DeckCard;
  tx: SharedValue<number>;
  /** Distance from the bottom of the screen to the top of the tab bar. */
  barTop: number;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.abs(tx.value) / SWIPE_THRESHOLD);
    return {
      opacity: 0.82 + p * 0.18,
      transform: [{ scale: 0.94 + p * 0.06 }],
    };
  });

  return (
    <Animated.View style={[styles.card, { bottom: barTop }, animatedStyle]} pointerEvents="none">
      <Poster post={post} imageIndex={0} height={SCREEN_H - barTop} />
      <Plate post={post} onPress={() => {}} bottom={0} />
    </Animated.View>
  );
}

type Props = {
  post: DeckCard;
  onSwipe: (dir: SwipeDir) => void;
  onOpenDetails: () => void;
  /** The byline opens the person behind the project. */
  onOpenCreator?: () => void;
  disabled?: boolean;
  topInset: number;
  /** Distance from the bottom of the screen to the top of the tab bar. */
  barTop: number;
  tx: SharedValue<number>;
  onPass: () => void;
  onLike: () => void;
  onUndo: () => void;
  canUndo: boolean;
  /** Set by the parent to drive a swipe from the Like/Pass buttons. */
  pendingButtonSwipe: SwipeDir | null;
  onButtonSwipeComplete: () => void;
};

export function SwipeCard({
  post,
  onSwipe,
  onOpenDetails,
  onOpenCreator,
  disabled,
  topInset,
  barTop,
  tx,
  onPass,
  onLike,
  onUndo,
  canUndo,
  pendingButtonSwipe,
  onButtonSwipeComplete,
}: Props) {
  const ty = useSharedValue(0);
  const entrance = useSharedValue(0);
  const crossed = useSharedValue(0);
  const [imageIndex, setImageIndex] = useState(0);

  const images = post.media_urls?.length ?? 0;

  /**
   * The single place a swipe is committed. It runs the moment the gesture
   * ends, not from an animation completion callback — a haptic that arrives
   * 240ms late reads as lag, and a callback guarded by `if (done)` silently
   * dropped the swipe whenever the user touched the screen mid-flight.
   */
  const triggerSwipe = (dir: SwipeDir) => {
    Haptics.impactAsync(
      dir === "right" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Rigid
    ).catch(() => {});
    onSwipe(dir);
  };

  useEffect(() => {
    // tx is the deck's (shared across cards) and is NOT reset here: Undo sets
    // it to the screen edge and springs it back to 0 as the old card remounts,
    // and a reset on mount would cancel that fly-back. ty is this card's own.
    ty.value = 0;
    entrance.value = 0;
    entrance.value = withSpring(1, motion.springs.promote);
    crossed.value = 0;
    setImageIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  useEffect(() => {
    if (!pendingButtonSwipe) return;
    const dir = pendingButtonSwipe;
    // Clear immediately: holding this until an animation callback is what let
    // a mid-flight touch leave it set forever, killing both buttons.
    onButtonSwipeComplete();
    // Start the fly-off BEFORE committing the swipe: the deck's handler sets
    // tx = 0 for the next card, and it has to run last. In the other order the
    // fly-off overwrote that reset, the next card mounted off-screen
    // (invisible), and every tap after the first heart or X did nothing.
    const target = dir === "right" ? SCREEN_W * 1.25 : -SCREEN_W * 1.25;
    tx.value = withTiming(target, { duration: 240, easing: motion.easings.exit });
    triggerSwipe(dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingButtonSwipe]);

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-12, 12])
    .onUpdate((e) => {
      tx.value = e.translationX;
      ty.value = e.translationY * 0.35;
      // One-shot cue the moment the drag passes the commit point.
      if (Math.abs(e.translationX) >= SWIPE_THRESHOLD && crossed.value === 0) {
        crossed.value = 1;
        runOnJS(Haptics.selectionAsync)();
      } else if (Math.abs(e.translationX) < SWIPE_THRESHOLD) {
        crossed.value = 0;
      }
    })
    .onEnd((e) => {
      const dx = e.translationX;
      const wentRight = dx > SWIPE_THRESHOLD || e.velocityX > 800;
      const wentLeft = dx < -SWIPE_THRESHOLD || e.velocityX < -800;

      if (wentRight || wentLeft) {
        const dir: SwipeDir = wentRight ? "right" : "left";
        runOnJS(triggerSwipe)(dir);

        // Duration tracks the throw: a hard flick leaves fast, a nudge drifts.
        const vx = Math.max(Math.abs(e.velocityX), 900);
        const remaining = SCREEN_W * 1.25 - Math.abs(dx);
        const dur = Math.max(130, Math.min(300, (remaining / vx) * 1000));
        const target = wentRight ? SCREEN_W * 1.25 : -SCREEN_W * 1.25;

        tx.value = withTiming(target, { duration: dur, easing: motion.easings.exit });
        ty.value = withTiming(ty.value + e.velocityY * 0.1, {
          duration: dur,
          easing: motion.easings.exit,
        });
      } else {
        tx.value = withSpring(0, motion.springs.snap);
        ty.value = withSpring(0, motion.springs.snap);
      }
    })
    // Without this an interrupted gesture parks the card off-centre forever.
    .onFinalize(() => {
      if (Math.abs(tx.value) < SWIPE_THRESHOLD) {
        tx.value = withSpring(0, motion.springs.snap);
        ty.value = withSpring(0, motion.springs.snap);
      }
    });

  const animatedStyle = useAnimatedStyle(() => {
    const rotate = (tx.value / SCREEN_W) * ROTATION_MAX;
    return {
      transform: [
        { translateX: tx.value },
        { translateY: ty.value },
        { translateY: PIVOT },
        { rotate: `${rotate}deg` },
        { translateY: -PIVOT },
        { scale: 0.96 + entrance.value * 0.04 },
      ],
    };
  });

  /** A tint plus one glyph, quiet through the first third of the drag. */
  const likeOverlay = useAnimatedStyle(() => {
    const raw = Math.max(0, Math.min(1, tx.value / SWIPE_THRESHOLD));
    const p = raw * raw * (3 - 2 * raw);
    return { opacity: p };
  });
  const passOverlay = useAnimatedStyle(() => {
    const raw = Math.max(0, Math.min(1, -tx.value / SWIPE_THRESHOLD));
    const p = raw * raw * (3 - 2 * raw);
    return { opacity: p };
  });
  const likeGlyph = useAnimatedStyle(() => {
    const raw = Math.max(0, Math.min(1, tx.value / SWIPE_THRESHOLD));
    const p = raw * raw * (3 - 2 * raw);
    return { opacity: p, transform: [{ scale: 0.82 + p * 0.18 }] };
  });
  const passGlyph = useAnimatedStyle(() => {
    const raw = Math.max(0, Math.min(1, -tx.value / SWIPE_THRESHOLD));
    const p = raw * raw * (3 - 2 * raw);
    return { opacity: p, transform: [{ scale: 0.82 + p * 0.18 }] };
  });

  const page = (dir: -1 | 1) => {
    if (images < 2 || disabled) return;
    setImageIndex((i) => {
      const next = i + dir;
      if (next < 0 || next >= images) return i;
      Haptics.selectionAsync().catch(() => {});
      return next;
    });
  };

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, { bottom: barTop }, animatedStyle]}>
        <Poster post={post} imageIndex={imageIndex} height={SCREEN_H - barTop} />

        {/* A flat paper band under the status bar, so its dark glyphs read on any photo. */}
        <Scrim height={topInset} />

        {/* The photo is most of the card, and people tap it to see more.
            The edges page through photos; the middle (or the whole photo,
            when there is only one) opens the person or the project. It used
            to do nothing, so a person's card read as impossible to open. */}
        <View style={styles.pagingRow} pointerEvents="box-none">
          {images > 1 ? (
            <Pressable
              style={styles.pageZone}
              onPress={() => page(-1)}
              disabled={disabled}
              accessibilityLabel="Previous photo"
            />
          ) : null}
          <Pressable
            style={styles.pageZoneSpacer}
            onPress={onOpenDetails}
            disabled={disabled}
            accessibilityLabel={post.isPerson ? `Open ${post.title}'s profile` : "Open project details"}
          />
          {images > 1 ? (
            <Pressable
              style={styles.pageZone}
              onPress={() => page(1)}
              disabled={disabled}
              accessibilityLabel="Next photo"
            />
          ) : null}
        </View>

        <Segments count={images} index={imageIndex} topInset={topInset} />

        <Animated.View style={[styles.tint, styles.tintLike, likeOverlay]} pointerEvents="none" />
        <Animated.View style={[styles.tint, styles.tintPass, passOverlay]} pointerEvents="none" />
        <Animated.View style={[styles.verdict, likeGlyph]} pointerEvents="none">
          <View style={styles.verdictRing}>
            <Heart size={88} color={colors.white} strokeWidth={2.25} />
          </View>
        </Animated.View>
        <Animated.View style={[styles.verdict, passGlyph]} pointerEvents="none">
          <View style={styles.verdictRing}>
            <X size={88} color={colors.white} strokeWidth={2.25} />
          </View>
        </Animated.View>

        <Plate
          post={post}
          onPress={onOpenDetails}
          onPressCreator={onOpenCreator}
          bottom={0}
          onPass={onPass}
          onLike={onLike}
          onUndo={onUndo}
          canUndo={canUndo}
          busy={disabled}
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  card: {
    ...StyleSheet.absoluteFillObject,
    overflow: "hidden",
    backgroundColor: colors.bg,
  },
  poster: { ...StyleSheet.absoluteFillObject, margin: -24 },
  placeholder: {
    ...StyleSheet.absoluteFillObject,
    // Inside the 24pt overscan, and clear of the status bar and the plate.
    paddingHorizontal: GUTTER + 24,
    paddingTop: 140,
    gap: 12,
    backgroundColor: colors.bg,
  },
  placeholderTitle: { ...typography.display1 },
  placeholderText: { ...typography.caption },

  pagingRow: { ...StyleSheet.absoluteFillObject, flexDirection: "row" },
  pageZone: { width: "32%", height: "100%" },
  pageZoneSpacer: { flex: 1 },

  segments: {
    position: "absolute",
    left: GUTTER,
    right: GUTTER,
    flexDirection: "row",
    gap: 3,
  },
  segment: {
    flex: 1,
    height: 2.5,
    borderRadius: 1.25,
    backgroundColor: "rgba(255,255,255,0.50)",
    // Deliberately off-scale, like the 1.25 radius above. The three elevation
    // tokens are sized for surfaces; on a 2.5pt track any of them is a smear.
    // This exists only so the dots survive a white sky behind them.
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentOn: { backgroundColor: colors.white },

  tint: { ...StyleSheet.absoluteFillObject },
  tintLike: { backgroundColor: "rgba(55,48,163,0.18)" },
  tintPass: { backgroundColor: "rgba(20,20,20,0.22)" },
  verdict: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  verdictRing: {
    width: 120,
    height: 120,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.90)",
  },

  // The plate: opaque, edge to edge, square at the bottom.
  plateWrap: { position: "absolute", left: 0, right: 0 },
  plateShadow: { ...shadows.plate },
  plateClip: {
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    overflow: "hidden",
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  caption: { paddingHorizontal: GUTTER, paddingTop: 18, paddingBottom: GUTTER },
  chips: { marginBottom: 12 },
  title: { ...typography.display2, marginBottom: 6 },
  lookingFor: { ...typography.caption, fontFamily: fonts.semibold, color: colors.text },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  teamText: { ...typography.micro, color: colors.textSecondary, marginLeft: 4, flex: 1 },
  logline: { ...typography.body, color: colors.textSecondary, marginBottom: 14 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 14,
  },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "60%" },
  metaText: { ...typography.caption },
  byRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  byText: { ...typography.caption, flex: 1 },
  byName: { ...typography.bodyStrong },

  verbs: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
  },
  verb: {
    width: 64,
    height: 64,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  verbPlain: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
  },
  // Like is this screen's one primary action, so it is the one indigo fill.
  verbAccent: { backgroundColor: colors.brand },
  // Absolute, so Pass and Like centre on the screen's spine rather than on
  // the bounding box of all three controls.
  undo: { position: "absolute", left: GUTTER, height: 44, justifyContent: "center" },
  undoInner: { paddingHorizontal: 4 },
  undoText: { ...typography.caption, fontFamily: "Inter_600SemiBold", color: colors.text },
});

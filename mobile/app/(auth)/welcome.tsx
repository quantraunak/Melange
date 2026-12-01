import { useRef, useState } from "react";
import {
  Dimensions,
  FlatList,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/Logo";
import { colors, fonts, radii, typography } from "@/lib/theme";

const { width } = Dimensions.get("window");

type Slide = {
  key: string;
  /** Small-caps step label, set like a flyer. */
  step: string;
  title: string;
  body: string;
};

const SLIDES: Slide[] = [
  {
    key: "intro",
    step: "Melange",
    title: "Make it together.",
    body:
      "Melange is where California artists team up on projects: short films, music videos, book illustrations, modeling for small brands and more. Collaboration means nobody has to pay. Put your skills together and build something great.",
  },
  {
    key: "swipe",
    step: "01 · Projects",
    title: "Grow your portfolio.",
    body:
      "Swipe through projects and join the ones you're into, or post your own idea and list who you need.",
  },
  {
    key: "match",
    step: "02 · Your team",
    title: "Team up and make it.",
    body:
      "Talk it through in your project chat, agree on who does what, and make it happen.",
  },
  {
    key: "ready",
    step: "03 · Credit",
    title: "Get credit.",
    body:
      "Finish it, show it off on Explore, and everyone on the team gets credit.",
  },
];

export default function Welcome() {
  const router = useRouter();
  const [page, setPage] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    setPage(Math.round(x / width));
  };

  const next = () => {
    if (page < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: page + 1, animated: true });
    } else {
      router.push("/(auth)/signup");
    }
  };

  const renderItem: ListRenderItem<Slide> = ({ item }) => (
    <View style={[styles.slide, { width }]}>
      <Text style={styles.step}>{item.step}</Text>
      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.body}>{item.body}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.topBar}>
        <Logo size={32} />
        <View style={{ flex: 1 }} />
        <Text style={styles.skip} onPress={() => router.push("/(auth)/login")}>
          Sign in
        </Text>
      </View>

      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(s) => s.key}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      />

      <View style={styles.dots}>
        {SLIDES.map((_, i) => (
          <View key={i} style={[styles.dot, i === page && styles.dotActive]} />
        ))}
      </View>

      <View style={styles.actions}>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          onPress={next}
        >
          <Text style={{ ...typography.headline, color: colors.onBrand }}>
            {page === SLIDES.length - 1 ? "Get started" : "Next"}
          </Text>
        </Button>
        <Text style={styles.foot} onPress={() => router.push("/(auth)/login")}>
          Already have an account? <Text style={{ fontFamily: fonts.semibold }}>Sign in</Text>
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  skip: { ...typography.bodyStrong, color: colors.brandText },
  slide: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
  },
  step: { ...typography.eyebrow, marginBottom: 16 },
  title: { ...typography.display1, marginBottom: 14 },
  body: { ...typography.body, color: colors.textSecondary, maxWidth: 340 },
  dots: {
    flexDirection: "row",
    paddingHorizontal: 24,
    gap: 6,
    marginBottom: 24,
  },
  dot: {
    width: 16,
    height: 2,
    borderRadius: radii.sm,
    backgroundColor: colors.lineStrong,
  },
  dotActive: {
    backgroundColor: colors.text,
  },
  actions: {
    paddingHorizontal: 24,
    paddingBottom: 24,
    gap: 14,
  },
  foot: { ...typography.caption, color: colors.textSecondary, textAlign: "center" },
});

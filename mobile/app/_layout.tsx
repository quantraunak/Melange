import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";

import { AuthProvider, useAuth } from "@/lib/auth";
import { MatchesProvider } from "@/lib/matches";
import { SetupProvider, useSetup } from "@/lib/setup";
import { getPendingSpot } from "@/lib/join";
import { supabase } from "@/lib/supabase";
import { HeartBanner } from "@/components/HeartBanner";
import * as Notifications from "expo-notifications";
import { colors } from "@/lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate({ fontsReady }: { fontsReady: boolean }) {
  const { session, loading } = useAuth();
  const { state: setup } = useSetup();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading || !fontsReady) return;

    // Held until the typeface is resident: the splash is a better first frame
    // than a flash of the system font reflowing into Fraunces.
    SplashScreen.hideAsync().catch(() => {});

    const inAuth = segments[0] === "(auth)";
    const inSetup = segments[0] === "onboarding";
    if (!session) {
      if (!inAuth) router.replace("/(auth)/welcome");
      return;
    }
    // Nothing opens until the profile is finished (32_who_can_join.sql).
    if (setup === "unknown") return;
    if (setup === "needed") {
      if (!inSetup) router.replace("/onboarding/profile");
      return;
    }
    // Just finished setting up: the project you were invited into, if
    // there is one (33_project_teams.sql), else Discover. (Ideas used to
    // come first; it's one tap away on Discover.) Signed in: Discover.
    if (inSetup) {
      // A spot picked on a shared project page: that project, where it's
      // asked for (ProjectTeam).
      const spot = getPendingSpot();
      if (spot) {
        router.replace({ pathname: "/post/[id]", params: { id: spot.postId } });
        return;
      }
      supabase
        .rpc("my_invited_project")
        .then(({ data }) =>
          typeof data === "string"
            ? router.replace({ pathname: "/post/[id]", params: { id: data } })
            : router.replace("/(tabs)/connect")
        );
    }
    else if (inAuth) router.replace("/(tabs)/connect");
  }, [loading, fontsReady, session, segments, router, setup]);

  // Tapping a push opens what it is about. Before this every push just
  // opened the app wherever it was.
  const lastResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!session || loading || !fontsReady || !lastResponse || setup !== "done") return;
    const d = (lastResponse.notification.request.content.data ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : null);
    const matchId = str("matchId");
    const userId = str("userId");
    const postId = str("postId");
    const eventId = str("eventId");
    const storyId = str("storyId");
    if ((d.kind === "message" || d.kind === "match") && matchId) {
      router.push({ pathname: "/chat/[matchId]", params: { matchId } });
    } else if ((d.kind === "heart" || d.kind === "like") && userId) {
      router.push({ pathname: "/profile/[userId]", params: { userId } });
    } else if (postId) {
      router.push({ pathname: "/post/[id]", params: { id: postId } });
    } else if (eventId) {
      router.push({ pathname: "/event/[id]", params: { id: eventId } });
    } else if (storyId) {
      router.push({ pathname: "/story/[id]", params: { id: storyId } });
    }
    // Once per response: clear it so a re-render doesn't open it again.
    Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
  }, [lastResponse, session, loading, fontsReady, router, setup]);

  return (
    <MatchesProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding/profile" options={{ gestureEnabled: false, animation: "fade" }} />
        <Stack.Screen name="ideas" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="invite/index" options={{ presentation: "modal" }} />
        <Stack.Screen name="account/invites" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="chat/[matchId]" options={{ presentation: "card", animation: "slide_from_right" }} />
        {/* Pages that open other pages (a profile, the project chat, Ideas) are
            cards: a card pushed from a full-screen modal lands underneath it,
            which is why tapping a poster's profile seemed to do nothing. */}
        <Stack.Screen name="post/new" options={{ presentation: "card", animation: "slide_from_bottom" }} />
        <Stack.Screen name="post/edit/[id]" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="post/[id]" options={{ presentation: "card", animation: "slide_from_bottom" }} />
        <Stack.Screen name="story/new" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="story/quick" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="story/[id]" options={{ presentation: "card", animation: "slide_from_bottom" }} />
        <Stack.Screen name="profile/[userId]" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="events/index" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="event/[id]" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="event/chat/[id]" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="project/[id]" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="message/[userId]" options={{ presentation: "modal" }} />
        <Stack.Screen name="report/[kind]/[id]" options={{ presentation: "modal" }} />
        <Stack.Screen name="account/blocked" options={{ presentation: "card", animation: "slide_from_right" }} />
        <Stack.Screen name="account/edit-profile" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
        <Stack.Screen name="account/delete" options={{ presentation: "modal" }} />
      </Stack>
      {session ? <HeartBanner /> : null}
    </MatchesProvider>
  );
}

export default function RootLayout() {
  // Fraunces for display, Inter for everything else. Three weights of Inter
  // plus one of Fraunces is the whole typographic palette — see theme.ts.
  const [fontsReady] = useFonts({
    Fraunces_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Dark glyphs suit five of seven screens; the two full-bleed photo
            screens put a white scrim under the status bar instead. */}
        <StatusBar style="dark" />
        <AuthProvider>
          <SetupProvider>
            <Gate fontsReady={fontsReady} />
          </SetupProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

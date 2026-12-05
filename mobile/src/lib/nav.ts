import type { useRouter } from "expo-router";

type Router = ReturnType<typeof useRouter>;

/**
 * Close or go back, and never get stuck. A screen opened with replace (the
 * project you just posted after setup, a push notification) has nothing
 * behind it, and router.back() then does nothing: go to Discover instead.
 */
export function goBack(router: Router) {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)/connect");
}

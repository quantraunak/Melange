import { useLocalSearchParams } from "expo-router";

import { ProfileScreen } from "@/components/ProfileScreen";

/** Anyone's profile, yours included: the same page everyone sees. */
export default function PublicProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  return <ProfileScreen viewedId={userId} />;
}

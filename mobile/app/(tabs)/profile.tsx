import { useAuth } from "@/lib/auth";
import { ProfileScreen } from "@/components/ProfileScreen";
import { useBarTop } from "./_layout";

/**
 * You: your profile exactly as everyone else sees it, with Edit, Settings
 * and Invite friends. There's no separate preview any more.
 */
export default function ProfileTab() {
  const { userId } = useAuth();
  const barTop = useBarTop();
  return <ProfileScreen viewedId={userId} ownTab bottomPad={barTop} />;
}

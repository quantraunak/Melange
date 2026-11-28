import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Alert } from "react-native";

import { useAuth } from "./auth";
import { supabase } from "./supabase";

/**
 * Whether the signed-in person has finished their profile
 * (profiles.profile_completed_at, 32_who_can_join.sql). The root layout
 * keeps everything but the setup screen closed until they have.
 *
 * "unknown" while it loads. A database without the update has no such
 * column, and then everyone counts as done, so nobody is locked out by a
 * migration that hasn't run yet.
 */
export type SetupState = "unknown" | "needed" | "done";

const Ctx = createContext<{ state: SetupState; markComplete: () => void; recheck: () => void }>({
  state: "unknown",
  markComplete: () => {},
  recheck: () => {},
});

export function SetupProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [state, setState] = useState<SetupState>("unknown");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!userId) {
      setState("unknown");
      return;
    }
    let live = true;
    (async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("profile_completed_at, suspended_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (!live) return;
      if (error) {
        // No column yet (migration not run), or offline: don't lock anyone out.
        setState("done");
        return;
      }
      if (data?.suspended_at) {
        Alert.alert("Account suspended", "This account was suspended. If you think that's a mistake, contact Melange from the website.");
        supabase.auth.signOut().catch(() => {});
        return;
      }
      setState(data?.profile_completed_at ? "done" : "needed");
    })();
    return () => {
      live = false;
    };
  }, [userId, tick]);

  const markComplete = useCallback(() => setState("done"), []);
  const recheck = useCallback(() => setTick((t) => t + 1), []);

  return <Ctx.Provider value={{ state, markComplete, recheck }}>{children}</Ctx.Provider>;
}

export function useSetup() {
  return useContext(Ctx);
}

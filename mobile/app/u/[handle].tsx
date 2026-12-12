import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { supabase } from "@/lib/supabase";
import { colors, GUTTER, typography } from "@/lib/theme";

/**
 * A profile link (melange-psi.vercel.app/u/<handle>) opened in the app:
 * find whose handle it is and show their profile.
 */
export default function ProfileByHandle() {
  const router = useRouter();
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const h = String(handle ?? "").replace(/^@+/, "").toLowerCase();
    if (!h) {
      setMissing(true);
      return;
    }
    supabase
      .from("profiles")
      .select("user_id")
      .eq("handle", h)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.user_id) router.replace({ pathname: "/profile/[userId]", params: { userId: data.user_id as string } });
        else setMissing(true);
      });
  }, [handle, router]);

  return (
    <View style={styles.wrap}>
      {missing ? <Text style={styles.text}>Couldn&apos;t find @{handle} on Melange.</Text> : <ActivityIndicator color={colors.textSecondary} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: GUTTER, backgroundColor: colors.bg },
  text: { ...typography.body, color: colors.textSecondary },
});

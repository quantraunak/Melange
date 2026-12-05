import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ChevronDown, Search, X } from "lucide-react-native";

import { Avatar } from "@/components/Avatar";
import { CategoryPicker } from "@/components/CategoryPicker";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Chip, ChipRow } from "@/components/ui/Chip";
import { shortList } from "@/lib/categories";
import { getSchoolNames } from "@/lib/join";
import { searchPeople, type TaggablePerson } from "@/lib/stories";
import { colors, fonts, GUTTER, radii, spacing, typography } from "@/lib/theme";

/** What Discover shows. Saved on the phone, per account. */
export type DiscoverPrefs = {
  /** Category ids; empty shows everyone. */
  cats: string[];
  /** Schools besides your own; empty with mySchoolOnly off shows every school. */
  schools: string[];
  mySchoolOnly: boolean;
  verifiedOnly: boolean;
};

export const NO_FILTERS: DiscoverPrefs = { cats: [], schools: [], mySchoolOnly: false, verifiedOnly: false };

const key = (userId: string) => `discover-prefs:${userId}`;

export function useDiscoverPrefs(userId: string | null): [DiscoverPrefs, (p: DiscoverPrefs) => void] {
  const [prefs, setPrefs] = useState<DiscoverPrefs>(NO_FILTERS);
  useEffect(() => {
    if (!userId) return;
    AsyncStorage.getItem(key(userId))
      .then((raw) => {
        if (raw) setPrefs({ ...NO_FILTERS, ...(JSON.parse(raw) as Partial<DiscoverPrefs>) });
      })
      .catch(() => {});
  }, [userId]);
  const save = (p: DiscoverPrefs) => {
    setPrefs(p);
    if (userId) AsyncStorage.setItem(key(userId), JSON.stringify(p)).catch(() => {});
  };
  return [prefs, save];
}

/** Who a card belongs to, for the school filters. */
export type OwnerInfo = { school: string | null; badge: string | null };

/** Whether a card passes the filters. `cats` are the card's categories. */
export function passes(
  prefs: DiscoverPrefs,
  cats: string[],
  owner: OwnerInfo | undefined,
  mySchool: string | null
): boolean {
  if (prefs.cats.length && !cats.some((c) => prefs.cats.includes(c))) return false;
  if (prefs.verifiedOnly && !(owner?.badge === "student" || owner?.badge === "alum")) return false;
  const allowed = [...(prefs.mySchoolOnly && mySchool ? [mySchool] : []), ...prefs.schools];
  if ((prefs.mySchoolOnly || prefs.schools.length) && allowed.length) {
    if (!owner?.school || !allowed.includes(owner.school)) return false;
  }
  return true;
}

/**
 * The two bars at the top of Discover: "What are you looking for?" and
 * "Schools". Each opens a sheet; choices are remembered.
 */
export function DiscoverFilters({
  prefs,
  onChange,
  mySchool,
}: {
  prefs: DiscoverPrefs;
  onChange: (p: DiscoverPrefs) => void;
  mySchool: string | null;
}) {
  const [open, setOpen] = useState<"what" | "schools" | null>(null);
  const whatLabel = prefs.cats.length ? shortList(prefs.cats, null, ", ") : "Looking for";
  const schoolLabel =
    prefs.mySchoolOnly && !prefs.schools.length
      ? mySchool ?? "My school"
      : prefs.schools.length || prefs.mySchoolOnly
        ? [...(prefs.mySchoolOnly && mySchool ? [mySchool] : []), ...prefs.schools].join(", ")
        : "Schools";

  return (
    <>
      <View style={styles.bars}>
        <Bar label={whatLabel} on={prefs.cats.length > 0} onPress={() => setOpen("what")} />
        <Bar label={schoolLabel} on={prefs.mySchoolOnly || prefs.schools.length > 0 || prefs.verifiedOnly} onPress={() => setOpen("schools")} />
      </View>
      <WhatSheet visible={open === "what"} prefs={prefs} onChange={onChange} onClose={() => setOpen(null)} />
      <SchoolSheet visible={open === "schools"} prefs={prefs} onChange={onChange} mySchool={mySchool} onClose={() => setOpen(null)} />
    </>
  );
}

function Bar({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }} accessibilityRole="button">
      <View style={[styles.bar, on && styles.barOn]}>
        <Text style={[styles.barText, on && styles.barTextOn]} numberOfLines={1}>
          {label}
        </Text>
        <ChevronDown size={14} color={on ? colors.text : colors.textSecondary} />
      </View>
    </Pressable>
  );
}

function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <X size={22} color={colors.text} />
          </Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

function WhatSheet({
  visible,
  prefs,
  onChange,
  onClose,
}: {
  visible: boolean;
  prefs: DiscoverPrefs;
  onChange: (p: DiscoverPrefs) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [cats, setCats] = useState(prefs.cats);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<TaggablePerson[]>([]);
  // Reset to the saved choices each time it opens.
  useEffect(() => { if (visible) setCats(prefs.cats); }, [visible, prefs.cats]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setFound([]);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      searchPeople(q).then(({ data }) => live && setFound(data));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  return (
    <Sheet visible={visible} title="What are you looking for?" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.sheetBody}>
        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="Find someone by @username or name"
          autoCapitalize="none"
          autoCorrect={false}
          leading={<Search size={16} color={colors.iconFaint} />}
        />
        {found.map((p) => (
          <Pressable
            key={p.user_id}
            style={styles.person}
            onPress={() => {
              onClose();
              router.push({ pathname: "/profile/[userId]", params: { userId: p.user_id } });
            }}
          >
            <Avatar creator={p} size="sm" />
            <Text style={styles.personName}>
              {p.name}
              {p.handle ? <Text style={styles.personHandle}>{`  @${p.handle}`}</Text> : null}
            </Text>
          </Pressable>
        ))}
        {query.trim() && !found.length ? <Text style={styles.muted}>Nobody by that name yet.</Text> : null}

        <Text style={styles.label}>Show people and projects for</Text>
        {/* Other here means: people who picked Other. Their own words show on their card. */}
        <CategoryPicker value={cats} onChange={setCats} other="" onOtherChange={() => {}} exclude={[]} />
      </ScrollView>
      <View style={styles.sheetFoot}>
        <Pressable onPress={() => setCats([])} hitSlop={8}>
          <Text style={styles.clear}>Clear</Text>
        </Pressable>
        <Button
          title="Show"
          variant="primary"
          onPress={() => {
            onChange({ ...prefs, cats });
            onClose();
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Sheet>
  );
}

function SchoolSheet({
  visible,
  prefs,
  onChange,
  mySchool,
  onClose,
}: {
  visible: boolean;
  prefs: DiscoverPrefs;
  onChange: (p: DiscoverPrefs) => void;
  mySchool: string | null;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(prefs);
  const [names, setNames] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  // Reset to the saved choices each time it opens.
  useEffect(() => { if (visible) setDraft(prefs); }, [visible, prefs]);
  useEffect(() => {
    if (visible && !names.length) getSchoolNames().then(setNames);
  }, [visible, names.length]);

  const matches = typed.trim()
    ? names.filter((n) => n.toLowerCase().includes(typed.trim().toLowerCase()) && !draft.schools.includes(n) && n !== mySchool).slice(0, 8)
    : [];

  return (
    <Sheet visible={visible} title="Schools" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.sheetBody}>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>My school only</Text>
            <Text style={styles.muted}>{mySchool ?? "Add your school in Edit profile first."}</Text>
          </View>
          <Switch
            value={draft.mySchoolOnly}
            disabled={!mySchool}
            onValueChange={(v) => setDraft({ ...draft, mySchoolOnly: v })}
          />
        </View>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Verified students only</Text>
            <Text style={styles.muted}>People who joined with a school email, and recent grads.</Text>
          </View>
          <Switch value={draft.verifiedOnly} onValueChange={(v) => setDraft({ ...draft, verifiedOnly: v })} />
        </View>

        <Text style={styles.label}>Add nearby schools</Text>
        {draft.schools.length ? (
          <ChipRow>
            {draft.schools.map((s) => (
              <Chip key={s} label={`${s} ✕`} selected onPress={() => setDraft({ ...draft, schools: draft.schools.filter((x) => x !== s) })} />
            ))}
          </ChipRow>
        ) : null}
        <Input value={typed} onChangeText={setTyped} placeholder="Start typing a school" />
        {matches.length ? (
          <ChipRow>
            {matches.map((s) => (
              <Chip
                key={s}
                label={s}
                onPress={() => {
                  setDraft({ ...draft, schools: [...draft.schools, s].slice(0, 5) });
                  setTyped("");
                }}
              />
            ))}
          </ChipRow>
        ) : null}
      </ScrollView>
      <View style={styles.sheetFoot}>
        <Pressable onPress={() => setDraft({ ...draft, schools: [], mySchoolOnly: false, verifiedOnly: false })} hitSlop={8}>
          <Text style={styles.clear}>Clear</Text>
        </Pressable>
        <Button
          title="Show"
          variant="primary"
          onPress={() => {
            onChange({ ...prefs, schools: draft.schools, mySchoolOnly: draft.mySchoolOnly, verifiedOnly: draft.verifiedOnly });
            onClose();
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: "row", gap: spacing.sm, flex: 1 },
  // Plain and solid: the glass version drew a see-through strip on the band.
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
  },
  // A filter that's on: an outline, not a heavy black pill.
  barOn: { borderColor: colors.text, borderWidth: 1.5 },
  barText: { ...typography.caption, fontFamily: fonts.semibold, color: colors.text, flex: 1 },
  barTextOn: { color: colors.text },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: GUTTER,
    paddingVertical: spacing.lg,
  },
  sheetTitle: { ...typography.headline, color: colors.text },
  sheetBody: { paddingHorizontal: GUTTER, paddingBottom: spacing.xl, gap: spacing.md },
  sheetFoot: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingHorizontal: GUTTER },
  clear: { ...typography.body, fontFamily: fonts.semibold, color: colors.brandText },
  label: { ...typography.caption, fontFamily: fonts.semibold, color: colors.textSecondary, marginTop: spacing.sm },
  muted: { ...typography.caption, color: colors.textSecondary },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 6 },
  personName: { ...typography.bodyStrong, color: colors.text },
  personHandle: { ...typography.caption, color: colors.textSecondary },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  switchTitle: { ...typography.bodyStrong, color: colors.text },
});

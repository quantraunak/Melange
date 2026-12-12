import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { Alert, Dimensions, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSharedValue, withSpring } from "react-native-reanimated";
import { useFocusEffect, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Lightbulb, Plus } from "lucide-react-native";
import { DiscoverFilters, NO_FILTERS, passes, useDiscoverPrefs, type OwnerInfo } from "@/components/DiscoverFilters";
import { toCategory } from "@/lib/categories";
import { slotLabel, spotsLine, type Slot } from "@/lib/teams";
import { supabase } from "@/lib/supabase";

import { MatchCelebration } from "@/components/MatchCelebration";
import {
  personCard,
  SwipeCard,
  SwipeCardBehind,
  type DeckCard,
  type SwipeDir,
} from "@/components/SwipeCard";
import { Glass } from "@/components/ui/Glass";

import { FirstPostNudge, useHasPosted } from "@/components/FirstPostNudge";
import { PushPrimer } from "@/components/PushPrimer";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { colors, fonts, GUTTER, motion, radii, typography } from "@/lib/theme";
import { useAuth } from "@/lib/auth";
import { useMatches } from "@/lib/matches";
import { trackEvent } from "@/lib/analytics";
import { useBarTop } from "./_layout";
import {
  checkAndCreateMatch,
  getExplorePosts,
  getMySwipes,
  getFeedPosts,
  getProfile,
  profileGate,
  recordSwipe,
  projectRoles,
  undoSwipe,
  type CreatorInfo,
  type PostWithCreator,
  type Profile,
} from "@/lib/db";
import { likeProject } from "@/lib/likeProject";
import { toggleHeart } from "@/lib/hearts";
import { getDiscoverPeople, type ScenePerson } from "@/lib/scenes";
import { orderByTaste } from "@/lib/taste";


const { width: SCREEN_W } = Dimensions.get("window");

/**
 * Put a heart on a person, or take it back, and say so if that isn't what
 * happened. toggle_heart flips whatever is there, so a heart that turns out
 * to have been there already (hearted from their profile since the deck
 * loaded) comes back as removed; flip once more to land where the swipe meant.
 */
async function heartPerson(userId: string, want: boolean): Promise<string | null> {
  const first = await toggleHeart("profile", userId);
  if (first.error) return first.error;
  if (first.hearted === want) return null;
  const second = await toggleHeart("profile", userId);
  if (second.error) return second.error;
  return second.hearted === want ? null : "That heart didn't save. Try again.";
}

export default function DiscoverScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const barTop = useBarTop();
  const { userId } = useAuth();
  const { refresh: refreshMatches } = useMatches();
  /** Owned here so the card behind can follow the front card's drag. */
  const tx = useSharedValue(0);

  const [posts, setPosts] = useState<PostWithCreator[]>([]);
  /** People from my scene, dealt after the last project. */
  const [people, setPeople] = useState<ScenePerson[]>([]);
  /**
   * Whether the people request has answered at least once. Until it has, an
   * empty deck is still loading: saying "all caught up" and then dealing
   * three more cards is the thing this deck must never do.
   */
  const [peopleReady, setPeopleReady] = useState(false);
  /**
   * How many active projects exist that this person did not write, regardless
   * of whether they have swiped them.
   *
   * Without this the deck cannot tell "nobody has posted anything" from "you
   * have seen all of them", and it showed the first message in both cases.
   * With ten projects in the whole app, everyone who actually used Discover
   * swiped through all of them and was then told, falsely, that there were no
   * open collabs and that they should post a project they had already posted.
   */
  const [catalogueSize, setCatalogueSize] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = useDiscoverPrefs(userId);
  /** Project owners' school and badge, for the school filters. */
  const [owners, setOwners] = useState<Record<string, OwnerInfo>>({});
  const [swiping, setSwiping] = useState(false);
  const [pendingButtonSwipe, setPendingButtonSwipe] = useState<SwipeDir | null>(null);
  const [celebration, setCelebration] = useState<
    { creator: CreatorInfo; matchId: string; projectTitle: string } | null
  >(null);
  const [me, setMe] = useState<Pick<CreatorInfo, "name" | "avatar_url">>({
    name: "You",
    avatar_url: null,
  });
  /** Kept whole because the gate reads role and portfolio, not just a name. */
  const [myProfile, setMyProfile] = useState<Profile | null>(null);
  const [gateLine, setGateLine] = useState<string | null>(null);
  // "Sent to Kara": a like on a project used to leave the screen in silence,
  // and silence after your first like reads as "this app is dead".
  const [sentLine, setSentLine] = useState<string | null>(null);
  useEffect(() => {
    if (!sentLine) return;
    const t = setTimeout(() => setSentLine(null), 3500);
    return () => clearTimeout(t);
  }, [sentLine]);
  const posted = useHasPosted(userId);

  const [lastSwipe, setLastSwipe] = useState<{ post: DeckCard; dir: SwipeDir } | null>(null);
  const [rewinding, setRewinding] = useState(false);
  const [swipedOnce, setSwipedOnce] = useState(false);

  // True while going back through earlier posts, so the reload on focus
  // doesn't send them back to the first card.
  const replayingRef = useRef(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setError(null);
    // Counted separately from the deck, which excludes anything already swiped.
    getExplorePosts(userId)
      .then(({ data: all }) => setCatalogueSize(all ? all.length : null))
      .catch(() => {});

    const [{ data, error: err }, prof] = await Promise.all([getFeedPosts(userId), getProfile(userId)]);
    if (err) setError(err);
    else if (data) {
      // Taste nudges the server's ranking; it doesn't replace it.
      setPosts(await orderByTaste(data, (p) => p.owner_id, 0.4));
      if (!replayingRef.current) setIndex(0);
    }
    setLoading(false);

    // After the projects are on screen: people only matter once those run out.
    const crowd = await getDiscoverPeople(userId, prof.data?.scene ?? null);
    if (crowd.error) console.warn("discover people failed", crowd.error);
    // People arrive in join order, so taste leads here.
    setPeople(await orderByTaste(crowd.data, (p) => p.user_id, 0.8));
    setPeopleReady(true);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    getProfile(userId).then(({ data }) => {
      if (!data) return;
      setMe({ name: data.name, avatar_url: data.avatar_url ?? null });
      setMyProfile(data);
    });
  }, [userId]);

  // Read through a ref: this callback is memoized on [load], so a plain
  // `loading` here is the value from the first render (true) forever, and the
  // reload on focus never ran.
  const loadingRef = useRef(loading);
  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);
  useFocusEffect(
    useCallback(() => {
      if (!loadingRef.current) load();
    }, [load])
  );

  useEffect(() => {
    setIndex(0);
  }, [prefs]);

  /**
   * "See earlier posts again": once the deck is empty, the same projects from
   * the start, including ones you already passed or liked. Nothing new is
   * written for a card you swipe the same way again; a like on something you
   * passed flips that pass (likeProject with passed:true). Undo is off while
   * replaying, because undoing would delete your original swipe.
   */
  const [replay, setReplay] = useState<{ cards: DeckCard[]; swipes: Map<string, "left" | "right"> } | null>(null);
  const [checkBackLater, setCheckBackLater] = useState(false);

  const seeEarlierPosts = useCallback(async () => {
    if (!userId) return;
    const [{ data: all, error: err }, { data: swipes }] = await Promise.all([
      getExplorePosts(userId, 200),
      getMySwipes(userId),
    ]);
    if (err) return setError(err);
    // Only the ones you passed on: something you already hearted doesn't
    // come back for a second heart.
    const cards = (all ?? []).filter((p) => swipes.get(p.id) !== "right");
    if (!cards.length) {
      Alert.alert("You've hearted everyone you saw ✨", "New people join every week. Check back soon.");
      setCheckBackLater(true);
      return;
    }
    replayingRef.current = true;
    setReplay({ cards, swipes });
    setCheckBackLater(false);
    setLastSwipe(null);
    setIndex(0);
  }, [userId]);

  // Each project's spots and team, for its card (33_project_teams.sql).
  const [teams, setTeams] = useState<Record<string, Pick<DeckCard, "spotsLine" | "team" | "openRoles">>>({});
  useEffect(() => {
    const ids = posts.map((p) => p.id).filter((id) => !(id in teams));
    if (!ids.length) return;
    let live = true;
    (async () => {
      const [{ data: slots }, { data: members }] = await Promise.all([
        supabase.from("project_slots").select("*").in("post_id", ids),
        supabase.from("project_members").select("post_id, user_id, slot_id, status").in("post_id", ids).eq("status", "joined"),
      ]);
      const userIds = [...new Set((members || []).map((m) => m.user_id as string))];
      const { data: people } = userIds.length
        ? await supabase.from("profiles").select("user_id, name, avatar_url").in("user_id", userIds)
        : { data: [] as { user_id: string; name: string; avatar_url: string | null }[] };
      if (!live) return;
      const person = new Map((people || []).map((p) => [p.user_id as string, p]));
      setTeams((t) => {
        const next = { ...t };
        for (const id of ids) {
          const team = {
            slots: ((slots || []) as Slot[]).filter((s) => s.post_id === id),
            members: (members || [])
              .filter((m) => m.post_id === id)
              .map((m) => ({ ...(m as { user_id: string; slot_id: string | null }), status: "joined" as const, note: null, agreed_at: null, credit_visible: true, name: (person.get(m.user_id as string)?.name as string) ?? "Someone", handle: null, avatar_url: (person.get(m.user_id as string)?.avatar_url as string | null) ?? null })),
          };
          const label = (slotId: string | null) => {
            const sl = team.slots.find((x) => x.id === slotId);
            return sl ? slotLabel(sl) : undefined;
          };
          next[id] = {
            spotsLine: spotsLine(team) || undefined,
            team: team.members.map((m) => ({ user_id: m.user_id, name: m.name, avatar_url: m.avatar_url, role: label(m.slot_id) })),
            openRoles: team.slots
              .map((sl) => ({ sl, left: sl.count - team.members.filter((m) => m.slot_id === sl.id).length }))
              .filter((x) => x.left > 0)
              .map((x) => (x.left > 1 ? `${x.left} ${slotLabel(x.sl)}` : slotLabel(x.sl))),
          };
        }
        return next;
      });
    })();
    return () => {
      live = false;
    };
  }, [posts, teams]);

  const deck = useMemo<DeckCard[]>(
    // Projects first. When they run out, people from my area: with only a
    // handful of projects on Melange the deck used to end after four cards.
    () =>
      replay
        ? replay.cards
        : [...posts.map((p) => ({ ...p, ...(teams[p.id] ?? {}) })), ...people.map(personCard)],
    [replay, posts, teams, people]
  );

  // Owners' school and badge, read once per batch of projects.
  useEffect(() => {
    const ids = [...new Set(posts.map((p) => p.owner_id))].filter((id) => !(id in owners));
    if (!ids.length) return;
    supabase
      .from("profiles")
      .select("user_id, school, badge")
      .in("user_id", ids)
      .then(({ data }) => {
        if (!data) return;
        setOwners((o) => {
          const next = { ...o };
          // Everyone asked about gets an entry, found or not, so this never re-asks.
          for (const id of ids) next[id] = next[id] ?? { school: null, badge: null };
          for (const r of data) next[r.user_id as string] = { school: (r.school as string | null) ?? null, badge: (r.badge as string | null) ?? null };
          return next;
        });
      });
  }, [posts, owners]);

  const filtering = prefs.cats.length > 0 || prefs.schools.length > 0 || prefs.mySchoolOnly || prefs.verifiedOnly;
  const filtered = useMemo(() => {
    const mySchool = myProfile?.school ?? null;
    // "Keep it to my school": only people from that school see it.
    const visible = deck.filter((p) => p.isPerson || !p.school_only || (!!mySchool && owners[p.owner_id]?.school === mySchool));
    if (!filtering) return visible;
    return visible.filter((p) =>
      p.isPerson
        ? passes(prefs, p.personMakes ?? [], { school: p.ownerSchool ?? null, badge: p.ownerBadge ?? null }, mySchool)
        : passes(prefs, projectRoles(p).map(toCategory), owners[p.owner_id], mySchool)
    );
  }, [deck, prefs, filtering, owners, myProfile]);

  const current = filtered[index];

  /**
   * Advance first, then talk to the server.
   *
   * The card used to sit off-screen while two round-trips completed, leaving
   * the user staring at a dimmed back card with no spinner. On failure we
   * roll the index back and say so.
   */
  const handleSwipe = useCallback(
    async (dir: SwipeDir) => {
      // The top card (post or notifications ask) gets out of the way once
      // you start swiping, so it never hangs over the cards.
      setSwipedOnce(true);
      // The card has already started flying off by the time this runs (both
      // the finger and the buttons start the fly-off first). Any return that
      // does not advance the deck must bring it back, or the card stays
      // off-screen: the card behind it looks like the next card but takes no
      // touches, and the whole deck is dead after one swipe. That is what
      // every 0-photo account (sign-up lets you skip photos) hit on its
      // first heart.
      const bringBack = () => {
        tx.value = withSpring(0, motion.springs.snap);
      };
      if (!userId || !current || swiping) return bringBack();
      const post = current;

      /* A left swipe costs the other person nothing, so it is never gated.
         A right swipe asks for their attention, and that is what has a price.
         A profile that hasn't loaded yet isn't judged here; likeProject
         checks again once it has one. */
      if (dir === "right" && (myProfile || post.isPerson)) {
        const gate = profileGate(myProfile, "like");
        if (!gate.ok) {
          bringBack();
          setGateLine(gate.line);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          return;
        }
      }
      setGateLine(null);

      setSwiping(true);
      setError(null);
      setIndex((i) => i + 1);
      setLastSwipe(replay ? null : { post, dir });
      tx.value = 0;

      // Going back through earlier posts: only a new like is worth writing.
      if (replay && !post.isPerson) {
        // Past the last earlier post: back to the normal deck, so anything
        // new posted meanwhile comes first.
        const endReplay = () => {
          if (index + 1 < replay.cards.length) return;
          replayingRef.current = false;
          setReplay(null);
          setIndex(0);
          load();
        };
        const before = replay.swipes.get(post.id);
        if (dir === "left" || before === "right") {
          endReplay();
          setSwiping(false);
          return;
        }
        const outcome = await likeProject({ userId, postId: post.id, profile: myProfile, passed: before === "left" });
        if (outcome.status === "failed" || outcome.status === "blocked") {
          setIndex((i) => Math.max(0, i - 1));
          setError(outcome.status === "failed" ? outcome.message : outcome.line);
          setSwiping(false);
          return;
        }
        replay.swipes.set(post.id, "right");
        trackEvent("swipe_right", { post_id: post.id, owner_id: post.owner_id, from: "replay" });
        const { match } = await checkAndCreateMatch(userId, post.id);
        if (match) {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          await refreshMatches();
          setCelebration({ creator: post.creator, matchId: match.id, projectTitle: post.title });
        }
        endReplay();
        setSwiping(false);
        return;
      }

      // A person: passing is just moving on (nothing is recorded), and a
      // like is the existing profile heart.
      if (post.isPerson) {
        if (dir === "right") {
          const err = await heartPerson(post.owner_id, true);
          if (err) {
            setIndex((i) => Math.max(0, i - 1));
            setLastSwipe(null);
            setError(err);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            setSwiping(false);
            return;
          }
          trackEvent("heart_profile", { target: post.owner_id, from: "discover" });
        }
        setSwiping(false);
        return;
      }

      /**
       * Right swipes go through likeProject, which is also what the Browse
       * heart and post detail call — the deck's gate and their missing one
       * were the divergence, and one shared write is what stops it coming
       * back. The synchronous check above stays because it has to answer
       * before the card leaves the screen.
       */
      let swErr: string | null = null;
      if (dir === "right") {
        const outcome = await likeProject({
          userId,
          postId: post.id,
          profile: myProfile,
          // The deck never serves a project this person has swiped, so any
          // existing row was written on another surface since it loaded;
          // likeProject reads the row itself in that case.
          passed: false,
        });
        if (outcome.status === "blocked") {
          setIndex((i) => Math.max(0, i - 1));
          setLastSwipe(null);
          setGateLine(outcome.line);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          setSwiping(false);
          return;
        }
        if (outcome.status === "failed") swErr = outcome.message;
      } else {
        swErr = (await recordSwipe(userId, post.id, "left")).error;
      }
      if (swErr) {
        setIndex((i) => Math.max(0, i - 1));
        setLastSwipe(null);
        setError(swErr);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setSwiping(false);
        return;
      }

      trackEvent(dir === "right" ? "swipe_right" : "swipe_left", {
        post_id: post.id,
        owner_id: post.owner_id,
      });

      if (dir === "right") {
        const { match, error: matchErr } = await checkAndCreateMatch(userId, post.id);
        if (matchErr) setError(matchErr);
        if (match) {
          trackEvent("match_created", { match_id: match.id, post_id: post.id });
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          await refreshMatches();
          setCelebration({ creator: post.creator, matchId: match.id, projectTitle: post.title });
        } else {
          const first = (post.creator?.name || "them").split(" ")[0];
          setSentLine(`Sent to ${first}. If it's a yes, they'll message you here.`);
        }
      }

      setSwiping(false);
    },
    [userId, current, swiping, refreshMatches, tx, myProfile, replay, index, load]
  );

  const rewind = useCallback(async () => {
    if (!lastSwipe || rewinding || swiping) return;
    // Before the await: an undo buzz that lands after the round-trip is lag.
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setRewinding(true);
    setError(null);

    const { error: undoErr } = lastSwipe.post.isPerson
      ? { error: lastSwipe.dir === "right" ? await heartPerson(lastSwipe.post.owner_id, false) : null }
      : await undoSwipe(lastSwipe.post.id);
    if (undoErr) {
      setError(undoErr);
      setLastSwipe(null);
      setRewinding(false);
      return;
    }

    trackEvent("swipe_undo", { post_id: lastSwipe.post.id });
    // Fly the card back in from the edge it left by, rather than fading it in.
    tx.value = lastSwipe.dir === "right" ? SCREEN_W * 1.25 : -SCREEN_W * 1.25;
    setIndex((i) => Math.max(0, i - 1));
    tx.value = withSpring(0, motion.springs.promote);
    setLastSwipe(null);
    setRewinding(false);
  }, [lastSwipe, rewinding, swiping, tx]);

  // A solid band at the top holds the bars and buttons; the card's photo
  // starts below it, so the bars never sit half on white, half on a photo.
  const BAND = 64;
  const topInset = insets.top + BAND;

  return (
    <View style={styles.root}>
      <MatchCelebration
        visible={!!celebration}
        me={me}
        them={celebration?.creator ?? null}
        projectTitle={celebration?.projectTitle}
        onMessage={() => {
          const matchId = celebration?.matchId;
          setCelebration(null);
          if (matchId) router.push({ pathname: "/chat/[matchId]", params: { matchId } });
        }}
        onKeepSwiping={() => setCelebration(null)}
      />

      {/* The deck fills the screen; everything else floats on top of it. */}
      <View style={styles.deck}>
        {loading || (!current && !peopleReady && !filtering) ? (
          <View style={styles.centered}>
            <Text style={styles.emptyTitle}>Loading…</Text>
          </View>
        ) : !current ? (
          <View style={[styles.centered, { paddingBottom: barTop + GUTTER }]}>
            <View style={styles.empty}>
              {filtering ? (
                <>
                  <Text style={styles.emptyTitle}>Nobody matches those filters yet.</Text>
                  <Pressable onPress={() => setPrefs(NO_FILTERS)}>
                    <Text style={styles.emptyLink}>Clear filters</Text>
                  </Pressable>
                </>
              ) : catalogueSize && catalogueSize > 0 ? (
                <>
                  <Text style={styles.emptyTitle}>You&apos;ve seen everyone for now ✨</Text>
                  <Text style={styles.emptyBody}>New people join every week.</Text>
                  {checkBackLater ? null : (
                    <>
                      <Pressable onPress={seeEarlierPosts} style={styles.emptyCta} accessibilityRole="button">
                        <Text style={styles.emptyCtaText}>See everyone again</Text>
                      </Pressable>
                      <Pressable onPress={() => setCheckBackLater(true)} accessibilityRole="button">
                        <Text style={styles.emptyLink}>Check back later</Text>
                      </Pressable>
                    </>
                  )}
                </>
              ) : (
                <>
                  <Text style={styles.emptyTitle}>No open projects right now.</Text>
                  <Text style={styles.emptyBody}>
                    Post the first one. Say what you&apos;re making and who you need, like
                    &ldquo;portrait series, need a model, Saturday morning.&rdquo;
                  </Text>
                  <Pressable onPress={() => router.push("/post/new")} style={styles.emptyCta}>
                    <Plus size={14} color={colors.onBrand} />
                    <Text style={styles.emptyCtaText}>Post a project</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        ) : (
          <>
            {filtered[index + 1] ? (
              <SwipeCardBehind post={filtered[index + 1]} tx={tx} barTop={barTop} />
            ) : null}
            <SwipeCard
              key={current.id}
              post={current}
              disabled={swiping}
              topInset={topInset}
              barTop={barTop}
              tx={tx}
              canUndo={!!lastSwipe && !rewinding}
              onPass={() => setPendingButtonSwipe("left")}
              onLike={() => setPendingButtonSwipe("right")}
              onUndo={rewind}
              pendingButtonSwipe={pendingButtonSwipe}
              onButtonSwipeComplete={() => setPendingButtonSwipe(null)}
              onSwipe={handleSwipe}
              onOpenCreator={
                current.creator.user_id && !current.isPerson
                  ? () =>
                      router.push({
                        pathname: "/profile/[userId]",
                        params: { userId: current.creator.user_id as string },
                      })
                  : undefined
              }
              onOpenDetails={() =>
                current.isPerson
                  ? router.push({ pathname: "/profile/[userId]", params: { userId: current.owner_id } })
                  : router.push({ pathname: "/post/[id]", params: { id: current.id } })
              }
            />
          </>
        )}
      </View>

      <View style={[styles.band, { height: topInset }]} pointerEvents="none" />
      <View style={[styles.topControls, { top: insets.top + 10 }]} pointerEvents="box-none">
        <DiscoverFilters prefs={prefs} onChange={setPrefs} mySchool={myProfile?.school ?? null} />
        <Pressable accessibilityLabel="Project ideas" onPress={() => router.push("/ideas")} hitSlop={6} style={styles.topBtn}>
          <Lightbulb size={18} color={colors.text} strokeWidth={1.75} />
        </Pressable>
        <Pressable accessibilityLabel="Post a project" onPress={() => router.push("/post/new")} hitSlop={6} style={[styles.topBtn, styles.topBtnPost]}>
          <Plus size={20} color={colors.white} strokeWidth={2} />
        </Pressable>
      </View>

      <View style={[styles.errorSlot, { top: topInset + 8 }]} pointerEvents="box-none">
        <ErrorBanner message={error} />
      </View>

      {/* One line at the point of the action, not a meter somewhere else. */}
      {/* At the top, where the push card sits: down by the tab bar it
          covered the X and heart, so after one refused like the deck had no
          buttons left. */}
      {gateLine ? (
        <View style={[styles.gateSlot, { top: topInset + 10 }]} pointerEvents="box-none">
          <Glass style={styles.gate} elevated>
            <Text style={styles.gateLine}>{gateLine}</Text>
            <Pressable onPress={() => router.push("/account/edit-profile")} hitSlop={10}>
              <Text style={styles.gateAction}>Edit profile</Text>
            </Pressable>
          </Glass>
        </View>
      ) : sentLine ? (
        <View style={[styles.gateSlot, { top: topInset + 10 }]} pointerEvents="none">
          <Glass style={styles.gate} elevated>
            <Text style={styles.gateLine}>{sentLine}</Text>
          </Glass>
        </View>
      ) : userId && !swipedOnce ? (
        /**
         * Offered from the first visit, not after the first like. Waiting for
         * a like meant most people never saw it: on 2026-10-20 only 3 of 13
         * accounts could be notified, the owner's not among them, and an app
         * with a handful of users has no other way to bring anyone back.
         *
         * Notifications are offered here, not only on Messages.
         *
         * The only ask used to live in the Messages list header, with the
         * reasoning that by then you have matches. But you have no reason to
         * open Messages until you already have one, and the notification worth
         * having is the one telling you that you just got your first. So the
         * ask was unreachable exactly when it mattered: of twelve accounts,
         * ten had never registered a device and could not be notified of
         * anything, including the owner.
         */
        // At the top, under search and post: down by the tab bar it sat on
        // top of the pass and heart buttons.
        posted === false ? (
          // Until you have posted a project, asking you to comes first in
          // this slot. Putting it off hands the slot to notifications, so
          // people who never post still get asked.
          <FirstPostNudge
            posted={posted}
            userId={userId}
            top={topInset + 10}
            after={
              <View style={[styles.gateSlot, { top: topInset + 10 }]} pointerEvents="box-none">
                <PushPrimer userId={userId} card />
              </View>
            }
          />
        ) : (
          <View style={[styles.gateSlot, { top: topInset + 10 }]} pointerEvents="box-none">
            <PushPrimer userId={userId} card />
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  gateSlot: { position: "absolute", left: GUTTER, right: GUTTER },
  gate: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  gateLine: { ...typography.bodyStrong, flex: 1, color: colors.text },
  gateAction: { ...typography.caption, fontFamily: fonts.semibold, color: colors.brandText },
  deck: { ...StyleSheet.absoluteFillObject },
  centered: { flex: 1, justifyContent: "center", paddingHorizontal: 24 },

  topControls: {
    position: "absolute",
    right: GUTTER,
    left: GUTTER,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  searchWrap: { flex: 1, paddingHorizontal: 4 },
  searchInput: { borderWidth: 0, backgroundColor: "transparent" },

  topBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
  },
  topBtnPost: { backgroundColor: colors.text, borderColor: colors.text },
  errorSlot: { position: "absolute", left: GUTTER, right: GUTTER },
  band: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },

  empty: { paddingVertical: 40, alignItems: "flex-start", gap: 10 },
  emptyTitle: { ...typography.display2 },
  emptyBody: { ...typography.body, color: colors.textSecondary },
  emptyLink: { ...typography.caption, fontFamily: "Inter_600SemiBold", color: colors.brandText, marginTop: 4 },
  emptyCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.brand,
    paddingHorizontal: GUTTER,
    paddingVertical: 12,
    borderRadius: radii.md,
    marginTop: 8,
  },
  emptyCtaText: { ...typography.bodyStrong, color: colors.onBrand },
});

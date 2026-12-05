import React, { useCallback } from 'react';
import { View, Text, Pressable, ScrollView, RefreshControl, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { colors, spacing, relief } from '../tokens';
import { hasSeenTour, markTourSeen } from '../lib/tour';
import {
  ScreenBackground,
  NavHeader,
  BentoTile,
  Rise,
  Swap,
  SectionHeader,
  SoundBoard,
  Spotlight,
  type SpotStep,
  BetCard,
  Icon,
  type BetCardData,
} from '../components';
import { getFeed } from '../api/bets';
import { getMyProfile } from '../api/profile';
import { getLedgerSummary } from '../api/ledger';
import { getMyGroups } from '../api/groups';
import { getUnreadCount } from '../api/notifications';
import { isBackendConfigured } from '../lib/supabase';
import { Button, ListRow } from '../components';
import { getJarSummary } from '../api/jar';
import { useQuery } from '../hooks/useQuery';
import { useRealtime } from '../hooks/useRealtime';
import { uidOrNull } from '../lib/supabase';
import { toBetCard } from '../lib/mappers';
import { plural } from '../lib/plural';
import { humanError } from '../lib/errors';
import { useCurrency } from '../hooks/useCurrency';
import { formatMoney, formatTotals, DEFAULT_JAR_CAP_CENTS } from '../lib/money';

// v2 bento hub (design-v2.md §2) — no bottom nav; tiles are the navigation.
export function HomeScreen({ navigation }: any) {
  const currency = useCurrency();

  // The bento has a back. Nothing else in the app depends on this, and nothing
  // is recorded by it — it exists because an app about calling your friends out
  // should be able to play a sad trombone at them.
  const [board, setBoard] = React.useState(false);

  /**
   * The tour, once. Checked rather than assumed: the flag lives in
   * AsyncStorage and a failed read reports "seen", so a storage problem
   * keeps the tour out of the way instead of showing it every launch.
   */
  const [tour, setTour] = React.useState(false);
  const [spots, setSpots] = React.useState<SpotStep[]>([]);
  const scrollRef = React.useRef<ScrollView>(null);
  const jarRef = React.useRef<View>(null);
  const groupsRef = React.useRef<View>(null);
  const betRef = React.useRef<View>(null);
  const ledgerRef = React.useRef<View>(null);
  const settleRef = React.useRef<View>(null);
  const formRef = React.useRef<View>(null);
  React.useEffect(() => {
    let alive = true;
    hasSeenTour().then((seen) => {
      if (alive && !seen) setTour(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const closeTour = React.useCallback(() => {
    setTour(false);
    markTourSeen();
  }, []);

  /**
   * Measure the tiles, then show the tour.
   *
   * Scrolled to the top first, because the holes are window coordinates taken
   * once: a tile measured half off-screen gets framed half off-screen. The
   * scroll is then locked for the duration, which is what makes measuring once
   * safe at all.
   *
   * A tile that fails to measure is dropped rather than framed at a guess — a
   * ring around nothing is worse than one step fewer.
   */
  React.useEffect(() => {
    if (!tour) return;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    const t = setTimeout(() => {
      // In the order the loop actually runs, not the order the tiles sit in.
      // The first cut named each tile and stopped there — true, and useless:
      // "the ledger remembers who owes what" tells you nothing you couldn't
      // read off the tile. Each of these teaches one rule you would otherwise
      // get wrong, and every claim is one the database actually enforces.
      const wanted: { ref: React.RefObject<View>; title: string; body: string }[] = [
        {
          ref: betRef,
          title: 'A call needs a deadline',
          body: "Write the claim and when it settles. It isn't live until someone takes the other side.",
        },
        {
          ref: groupsRef,
          title: 'Everything hangs off a group',
          body: "Bets, the jar and the ledger are all per-group. You can't be added to one — you join with a code.",
        },
        {
          ref: settleRef,
          title: 'It takes both of you',
          body: 'One proposes the outcome, the other agrees — or the group votes. Five minutes to undo a mistake.',
        },
        {
          ref: ledgerRef,
          title: 'No money moves. Ever.',
          body: 'Settling records who owes what, and they have to accept it. Squaring up happens between you.',
        },
        {
          ref: formRef,
          title: 'Form is the only thing you win',
          body: '40% win rate, 25% streak. The last 15% is just agreeing to results instead of stalling.',
        },
        {
          ref: jarRef,
          title: 'The jar is for rules, not bets',
          body: "Your group writes its own rules. Break one and it's logged against you — or own up first.",
        },
      ];
      Promise.all(
        wanted.map(
          (w) =>
            new Promise<SpotStep | null>((resolve) => {
              const node = w.ref.current;
              if (!node) return resolve(null);
              node.measureInWindow((x, y, width, height) => {
                if (!width || !height) return resolve(null);
                resolve({ rect: { x, y, width, height }, title: w.title, body: w.body });
              });
            }),
        ),
      ).then((all) => setSpots(all.filter(Boolean) as SpotStep[]));
    }, 400);
    return () => clearTimeout(t);
  }, [tour]);

  // Was a hardcoded 23.5 with a hardcoded "4 violations this week" — it showed
  // $23.50 to an account whose only jar was empty.
  const { data: jarSummary, refetch: refetchJar } = useQuery(getJarSummary, {
    byCurrency: [],
    totalCents: 0,
    violationCount: 0,
    weekCount: 0,
  });
  // Groups each carry their own currency, so the jars cannot be added into one
  // figure. The hero shows the biggest currency's subtotal and owns up to the
  // rest in its caption; AllJars has the full breakdown.
  const jarTotals = jarSummary.byCurrency ?? [];
  const jarMixed = jarTotals.length > 1;
  const jarCurrency = jarTotals[0]?.currency ?? currency;
  const jarTotal = (jarTotals[0]?.cents ?? 0) / 100;

  const { data: profile } = useQuery(getMyProfile, {
    handle: '',
    display_name: '',
    // Not 847 with a five-bet streak, which is what stood here until the real
    // profile landed — a stranger's record on your own home screen. 500 is the
    // Form baseline every account actually starts at.
    form_score: 500,
    current_streak: 0,
    best_streak: 0,
  } as any);

  const { data: summary } = useQuery(getLedgerSummary, {
    lifetimeCents: 0,
    thisMonthCents: 0,
    pendingCents: 0,
    lifetimeByCurrency: [],
    thisMonthByCurrency: [],
    pendingByCurrency: [],
  });

  // Same rule as the jar hero: the tile shows the dominant currency's net rather
  // than a sum across units that means nothing.
  const ledgerTotals = summary.lifetimeByCurrency ?? [];
  const ledgerCents = ledgerTotals[0]?.cents ?? 0;
  const ledgerCurrency = ledgerTotals[0]?.currency ?? currency;

  const {
    data: bets,
    error: feedError,
    loading: feedLoading,
    refetch: refetchFeed,
  } = useQuery<BetCardData[]>(
    async () => {
      const uid = await uidOrNull();
      return (await getFeed()).map((b) => toBetCard(b, uid, currency));
    },
    [],
  );

  // No group means no feed, no jar and no ledger — everything is group-scoped,
  // so that's the first thing to fix rather than showing empty tiles.
  const { data: groups, refetch: refetchGroups } = useQuery(getMyGroups, [] as any[]);
  const noGroups = isBackendConfigured && groups.length === 0;

  // groups.jar_cap_cents has held the real cap since the first migration; this
  // was a hardcoded 50 that ignored it.
  const jarCap =
    ((groups ?? []).reduce(
      (sum: number, g: any) => sum + (g?.jar_cap_cents ?? DEFAULT_JAR_CAP_CENTS),
      0,
    ) || DEFAULT_JAR_CAP_CENTS) / 100;


  // Someone else calling a bet or joining a side should show up without a
  // navigate-away-and-back.
  const { data: unread, refetch: refetchUnread } = useQuery(getUnreadCount, 0);
  useRealtime('notifications', refetchUnread);

  useRealtime('bets', refetchFeed);
  useRealtime('bet_participants', refetchFeed);
  useRealtime('group_members', refetchGroups);

  // Coming back to Home after creating a group/bet should reflect it.
  useFocusEffect(
    useCallback(() => {
      refetchFeed();
      refetchGroups();
      refetchJar();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <ScreenBackground tone="base">
      <NavHeader
        variant="home"
        showAvatar
        avatarInitials={(profile.display_name ?? 'You').slice(0, 2).toUpperCase()}
        avatarUri={profile.avatar_url ?? undefined}
        avatarSeed={profile.handle || undefined}
        onAvatarPress={() => navigation.navigate('Profile')}
        // The soundboard is an easter egg and now lives like one: held down on
        // the wordmark. It had a tile, then a row in an overflow menu, and
        // neither is what a joke button is worth.
        onBrandLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setBoard(true);
        }}
        rightActions={[
          {
            // Search belongs in the header. It was one of eleven tiles, which
            // made finding a person something you could only start from this
            // screen — and only after picking it out of a grid.
            icon: <Icon name="search" size={21} color={colors.text.secondary} strokeWidth={1.9} />,
            onPress: () => navigation.navigate('Search'),
            accessibilityLabel: 'Search',
          },
          {
            icon: (
              <View>
                <Icon name="bell" size={21} color={colors.text.secondary} strokeWidth={1.9} />
                {unread > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
                  </View>
                )}
              </View>
            ),
            onPress: () => navigation.navigate('Alerts'),
            accessibilityLabel:
              unread > 0 ? `Alerts, ${unread} unread` : 'Alerts',
          },
        ]}
      />

      <ScrollView
        ref={scrollRef}
        // Locked while the tour runs: the holes are measured once, in window
        // coordinates, so a scroll underneath them would leave every ring
        // framing the wrong thing.
        scrollEnabled={!tour}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={feedLoading}
            onRefresh={() => {
              refetchFeed();
              refetchGroups();
              refetchUnread();
            }}
            tintColor={colors.semantic.awaiting}
            colors={[colors.semantic.awaiting]}
          />
        }
      >
        <Swap
          showing={board}
          b={<SoundBoard active={board} onClose={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setBoard(false);
          }} />}
          a={
        <View style={styles.bento}>
        {/* Row 1 — Cookie Jar hero + form/streak column */}
        <Rise index={0}>
        <View style={styles.row}>
          <View ref={jarRef} collapsable={false}>
          <BentoTile
            size="hero"
            tone="amber"
            icon="jar"
            countUp={jarTotal}
            formatValue={(n) => formatMoney(Math.round(n * 100), jarCurrency)}
            label={
              jarSummary.weekCount > 0
                ? `${jarSummary.weekCount} this week`
                : jarSummary.violationCount > 0
                  ? `${jarSummary.violationCount} all time`
                  : 'Nobody has slipped yet'
            }
            caption={
              jarMixed
                ? `+ ${formatTotals(jarTotals.slice(1))} more`
                : 'Open the jar'
            }
            // The tile sums every group's jar, so it opens the breakdown —
            // sending it to CookieJar with no group silently showed only
            // whichever group came first.
            onPress={() => navigation.navigate('AllJars')}
          >
            {!jarMixed && (
              <View style={styles.capTrack}>
                <View
                  style={[
                    styles.capFill,
                    { width: `${Math.min(jarTotal / jarCap, 1) * 100}%` },
                  ]}
                />
              </View>
            )}
          </BentoTile>
          </View>
          <View style={styles.col}>
            <View ref={formRef} collapsable={false}>
            <BentoTile
              size="stat" tone="violet-tint" countUp={profile.form_score} label="Form" caption="Details"
              onPress={() => navigation.navigate('Form')}
            />
            </View>
            <BentoTile
              size="stat" tone="flame"
              value={`${profile.current_streak}×`} label="Streak"
              caption={`Best: ${profile.best_streak}`}
            />
          </View>
        </View>

        </Rise>

        {/* Row 2 — Groups takes the large tile: everything in the app lives
            inside one, so it earns more than a third of a strip. Search left
            the grid for the header, where people look for it. */}
        <Rise index={1}>
        <View style={styles.row}>
          <View ref={groupsRef} collapsable={false}>
          <BentoTile
            size="feature" tone="navy" icon="users"
            value={`${groups.length}`}
            // The screen behind it has always been "Groups & people"; the tile
            // only advertised half of what it opens.
            label="Groups & people"
            caption="Open them"
            onPress={() => navigation.navigate('Groups')}
          />
          </View>
          <View style={styles.col}>
            <View ref={ledgerRef} collapsable={false}>
            <BentoTile
              size="nav"
              // Was always mint-tint with a rising arrow, so being £5 down was
              // drawn as being up. The tile follows the number.
              tone={ledgerCents >= 0 ? 'mint-tint' : 'coral-tint'}
              value={money(ledgerCents, ledgerCurrency)}
              label="Ledger"
              icon="ledger"
              onPress={() => navigation.navigate('Ledger')}
            />
            </View>
            <View ref={settleRef} collapsable={false}>
            <BentoTile
              size="nav" tone="teal-tint" label="Settle it" icon="dice"
              onPress={() => navigation.navigate('Settle')}
            />
            </View>
          </View>
        </View>

        </Rise>

        {/* Row 3 — the primary action, on its own.
            This strip used to carry five more tiles: Pools, Join code, Sounds
            and Search alongside these. A grid where an easter egg sits at the
            same weight as the ledger is a launcher, not a dashboard, and the
            eye had eleven things to rank. The rest moved to the header's
            overflow menu, which is where a familiar app keeps the things you
            reach for occasionally. */}
        <Rise index={2}>
        <View style={styles.row}>
          {/* The primary action takes two thirds and Pools the last third, so
              the row is whole. New bet was briefly full-width, which left the
              label and icon huddled against the left of a very wide tile —
              expanded, but not filled. */}
          <View ref={betRef} collapsable={false}>
          <BentoTile
            size="band" tone="amber" label="New bet" icon="plus"
            caption="Call it now"
            onPress={() => navigation.navigate('CreateBet')}
          />
          </View>
          <BentoTile
            size="stat" tone="violet-tint" label="Pools" icon="party"
            onPress={() => navigation.navigate('Pools')}
          />
        </View>
        </Rise>
        </View>
          }
        />

        {/* Row 3 — bets, or the first-run path into the social loop */}
        {feedError ? (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Couldn’t load your feed</Text>
            <Text style={styles.noticeBody}>{humanError(feedError)}</Text>
          </View>
        ) : noGroups ? (
          <View style={styles.firstRun}>
            <Text style={styles.section}>START HERE</Text>
            <Text style={styles.firstRunTitle}>Bets need people.</Text>
            <Text style={styles.firstRunBody}>
              Make a group with your friends, or join theirs with a code. Everything —
              bets, the Cookie Jar, the ledger — lives inside a group.
            </Text>
            <Button label="Create a group" onPress={() => navigation.navigate('CreateGroup')} fullWidth />
            <Button
              label="I have an invite code"
              onPress={() => navigation.navigate('JoinGroup')}
              variant="secondary"
              fullWidth
            />
          </View>
        ) : (
          <>
            <View />
          </>
        )}

        {!noGroups && !feedError && (bets.length === 0 ? (
          <View style={styles.firstRun}>
            <Text style={styles.section}>NEEDS YOU</Text>
            <Text style={styles.firstRunBody}>
              Nothing open right now. Start one and drag the group in.
            </Text>
            <Button label="Start a bet" onPress={() => navigation.navigate('CreateBet')} fullWidth />
          </View>
        ) : (
          <>
            <SectionHeader
              title="NEEDS YOU"
              actionLabel="See all"
              onActionPress={() => navigation.navigate('AllBets')}
            />
            {bets.map((bet, i) => (
              <Rise key={bet.id} index={i}>
                <BetCard
                  bet={bet}
                  onPress={(b) => navigation.navigate('BetDetail', { id: b.id })}
                />
              </Rise>
            ))}
          </>
        ))}
      </ScrollView>
      <Spotlight visible={tour && spots.length > 0} steps={spots} onDone={closeTour} />


    </ScreenBackground>
  );
}

// The "$" was hardcoded here, so the Ledger tile printed "+$0" beside a hero
// showing ₹. Signed, and in whatever currency the user actually picked.
const money = (cents: number, currency?: string | null) =>
  `${cents >= 0 ? '+' : '−'}${formatMoney(Math.abs(cents), currency)}`;

const styles = StyleSheet.create({
  content: {
    padding: spacing.screenGutter,
    gap: spacing[3],
    paddingBottom: spacing[8],
  },
  row: {
    flexDirection: 'row',
    gap: spacing[3],
  },
  strip: { gap: spacing[3] },
  // The rows used to be siblings of the feed and inherited the scroll view's
  // gap. They're one object now — it has to carry its own.
  bento: { gap: spacing[3] },
  col: {
    gap: spacing[3],
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: colors.semantic.disputed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: 'Barlow-Bold',
    fontSize: 9,
    color: colors.text.primary,
  },
  capTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(10,10,11,0.15)',
    marginTop: spacing[3],
    overflow: 'hidden',
  },
  capFill: {
    ...relief,
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.text.inverse,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing[1],
  },
  section: {
    fontFamily: 'Barlow-SemiBold',
    fontSize: 11,
    letterSpacing: 2,
    color: colors.semantic.awaiting,
    marginTop: spacing[2],
  },
  // The row owns the top spacing; the overline must not add its own or it
  // sits lower than the action beside it. flex:1 (rather than the row using
  // space-between) makes the overline absorb the slack, so a longer action like
  // "See all" is right-aligned inside the gutter instead of being pushed past
  // the screen edge and clipped.
  sectionInRow: { marginTop: 0, flex: 1 },
  sectionAction: {
    fontFamily: 'Barlow-SemiBold',
    fontSize: 12,
    color: colors.text.secondary,
    // No padding: it inflated the header row by ~24pt. The Pressable's hitSlop
    // carries the 44pt target instead, which costs no layout.
  },
  firstRun: { gap: spacing[3], marginTop: spacing[2] },
  firstRunTitle: {
    fontFamily: 'Barlow-Black',
    fontSize: 22,
    color: colors.text.primary,
    letterSpacing: -0.3,
  },
  firstRunBody: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.secondary,
  },
  notice: {
    backgroundColor: colors.semantic.disputedDim,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.semantic.disputed,
    padding: spacing[4],
    gap: 4,
    marginTop: spacing[3],
  },
  noticeTitle: {
    fontFamily: 'Barlow-Bold',
    fontSize: 15,
    color: colors.semantic.disputed,
  },
  noticeBody: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: colors.text.secondary,
  },
  seeAll: {
    fontFamily: 'Barlow-SemiBold',
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
    paddingVertical: spacing[3],
  },
});

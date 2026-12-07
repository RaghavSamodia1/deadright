import React, { useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { TOUR_KEYS } from '../lib/tour';
import { colors, spacing } from '../tokens';
import {
  ActionSheet,
  BetCard,
  BottomSheet,
  Button,
  ChoiceChipGroup,
  Spotlight,
  useSpotlightTour,
  NavHeader,
  ScreenBackground,
  SectionHeader,
  StatsRow,
  TextInput,
  TimelineEvent,
  type BetCardData,
  type Stat,
  type TimelineTone,
} from '../components';
import { getBet, cancelBet, deleteBet } from '../api/bets';
import { agreeOutcome, raiseDispute } from '../api/resolution';
import type { DisputeReason } from '../types/database';
import { useQuery, useAction } from '../hooks/useQuery';
import { useRealtime } from '../hooks/useRealtime';
import { uidOrNull } from '../lib/supabase';
import { toBetCard, betCurrency } from '../lib/mappers';
import { formatMoney } from '../lib/money';
import { useCurrency } from '../hooks/useCurrency';
import { Icon } from '../components';
import { humanError } from '../lib/errors';

// V2-04 Bet Detail (design-v2.md §5) — BetCard + stat strip + timeline + action.
export function BetDetailScreen({ navigation, route }: any) {
  const currency = useCurrency();
  const betId: string | undefined = route?.params?.id;

  const MOCK: BetCardData = {
    id: 'mock',
    title: 'Arsenal win the league this season',
    status: 'awaiting',
    author: { handle: 'Marcus', initials: 'MC' },
    group: 'Sunday League',
    sideAPercent: 62,
    sideACount: 5,
    sideBCount: 3,
    participantCount: 8,
    stake: formatMoney(1000, currency),
    deadline: new Date(Date.now() + 1000 * 60 * 60 * 26),
  };

  // Bundle the viewer's id with the bet so win/loss and "your side" resolve.
  const { data: raw, loading, error, refetch } = useQuery<any>(
    async () => {
      if (!betId) return null;
      const [bet, uid] = await Promise.all([getBet(betId), uidOrNull()]);
      return { ...bet, uid };
    },
    null,
    [betId],
  );

  // Sides and timeline move while you're looking at the screen.
  useRealtime('bet_participants', refetch, { filter: betId ? `bet_id=eq.${betId}` : undefined });
  useRealtime('bet_events', refetch, { filter: betId ? `bet_id=eq.${betId}` : undefined });
  useFocusEffect(
    useCallback(() => {
      refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [betId]),
  );

  const bet: BetCardData = raw ? toBetCard(raw, raw.uid, currency) : MOCK;
  // The bet's own unit — its group's, or its own if it has no group. The viewer's
  // setting is only a fallback, otherwise the stake and pot here disagreed with
  // the ledger entry the bet produced.
  const betUnit = betCurrency(raw, currency);
  const events: any[] = raw?.events ?? [];
  const myEntry = (raw?.participants ?? []).find((p: any) => p.user_id === raw?.uid);
  const canJoin = raw ? raw.status === 'active' || raw.status === 'live' : true;
  const canResolve = raw ? raw.status === 'awaiting' : false;
  // propose_outcome accepts active, live and awaiting — the outcome of a call
  // is often known long before its deadline ("India win the third test" when the
  // test finishes in four days). Gating settlement on the deadline left
  // participants staring at a disabled "You're on Side A" with no way to close
  // it out until a cron job flipped the status.
  const canSettleEarly =
    !!raw && !!myEntry && (raw.status === 'active' || raw.status === 'live');
  const isOrdinal = raw?.type === 'ordinal';
  // pending_agreement: someone proposed an outcome and the other side must
  // agree or dispute. Only participants who haven't agreed get the choice.
  // Bets now settle on one person's word and the other side objects afterwards,
  // so the decision point is a *resolved* bet inside its dispute window — not a
  // bet parked in pending_agreement, which no longer occurs.
  const disputeWindowOpen =
    !!raw?.dispute_deadline && new Date(raw.dispute_deadline).getTime() > Date.now();
  const awaitingMyCall =
    !!raw &&
    !!myEntry &&
    !myEntry.agreed &&
    ((raw.status === 'resolved' && disputeWindowOpen && raw.resolved_by !== raw.uid) ||
      raw.status === 'pending_agreement');

  /**
   * The bet screen teaches whichever moment you have actually landed on.
   *
   * Which targets exist depends on the bet: a bet you can only watch has no
   * buttons at all. Absent refs are dropped by the hook, so each branch below
   * only ever describes something that is on the screen.
   */
  const timelineRef = React.useRef<View>(null);
  const decisionRef = React.useRef<View>(null);
  const resolveRef = React.useRef<View>(null);
  const joinRef = React.useRef<View>(null);

  const tourKey = awaitingMyCall
    ? TOUR_KEYS.betDetailDecide
    : canResolve
      ? TOUR_KEYS.betDetailResolve
      : TOUR_KEYS.betDetailJoin;

  const tour = useSpotlightTour(
    tourKey,
    [
      {
        ref: decisionRef,
        title: 'Agree, or send it to the group',
        body: 'Agreeing settles it and writes the ledger entry. Disputing puts it to a group vote instead.',
      },
      {
        ref: resolveRef,
        title: 'Resolving is a proposal',
        body: "You say what happened; it isn't final until the other side agrees. Five minutes to undo if you misfire.",
      },
      {
        ref: joinRef,
        title: 'A bet needs someone against you',
        body: 'Taking a side is what makes it live. Until somebody does, this is just a claim with a deadline.',
      },
      {
        ref: timelineRef,
        title: 'Everything is on the record',
        body: 'Who joined, who proposed what, who agreed and when. Nobody gets to rewrite how it went.',
      },
    ],
    // Not until the bet has actually loaded — MOCK stands in while it does,
    // and measuring placeholder buttons would frame the wrong thing.
    !loading && !!raw,
  );

  const { run: agree, loading: agreeing } = useAction(agreeOutcome);
  const { run: dispute, loading: disputing, error: disputeError } = useAction(raiseDispute);
  const [disputeOpen, setDisputeOpen] = React.useState(false);
  const [reason, setReason] = React.useState<DisputeReason>('didnt_happen');
  const [detail, setDetail] = React.useState('');

  const hoursLeft = Math.round((bet.deadline.getTime() - Date.now()) / 3600_000);
  const stakeCents = raw?.stake_amount_cents ?? 0;
  const stats: Stat[] = [
    { value: hoursLeft > 0 ? `${hoursLeft}h` : 'Passed', label: 'Deadline' },
    { value: bet.stake ?? '—', label: 'Stake' },
    {
      // toFixed(0) turned a £12.50 stake into a "£13" pot. Same rounding bug
      // as formatStake had; same fix.
      value: stakeCents
        ? formatMoney(stakeCents * Math.max(bet.participantCount, 1), betUnit)
        : '—',
      label: 'Pot',
    },
  ];

  const timeline = events.length
    ? events
        .slice()
        .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
        .map((e) => ({
          text: describeEvent(e, raw?.uid, isOrdinal, !!raw?.call_kind),
          timestamp: relativeTime(e.created_at),
          tone: eventTone(e.kind),
        }))
    : [{ text: 'Bet opened — the clock is running', timestamp: relativeTime(raw?.created_at ?? new Date().toISOString()), tone: 'side-a' as const }];

  const [menuOpen, setMenuOpen] = React.useState(false);
  const { run: doCancel, error: cancelError } = useAction(cancelBet);
  const { run: doDelete, error: deleteError } = useAction(deleteBet);

  // Creator-only, and only while it is still open. After the deadline the
  // routes are resolving or disputing — pulling a bet once the result is known
  // is the move the app exists to prevent.
  const canCancel = !!raw?.uid && raw?.creator_id === raw?.uid && raw?.status === 'active';

  // Deleting stays available on a cancelled bet — calling something off and then
  // clearing it away is the normal path for one opened by mistake. The server
  // refuses if anything settled on it; this only hides the obvious cases.
  const isMine = !!raw?.uid && raw?.creator_id === raw?.uid;
  const settledStatuses = ['win', 'loss', 'settled', 'disputed'];
  const canDelete = isMine && !settledStatuses.includes(raw?.status ?? '');

  const confirmCancel = () =>
    Alert.alert(
      'Call this bet off?',
      'It stays in the record as cancelled, and anyone who took a side is told.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Call it off',
          style: 'destructive',
          onPress: async () => {
            if (!betId) return;
            const ok = await doCancel(betId);
            // A failed cancel used to do nothing at all — the sheet closed, the
            // bet stayed, and there was no way to tell whether it had worked.
            if (ok === null) {
              Alert.alert('Couldn’t call it off', humanError(cancelError));
              return;
            }
            navigation.goBack();
          },
        },
      ],
    );

  const confirmDelete = () =>
    Alert.alert(
      'Delete this bet?',
      'It disappears for everyone, along with its timeline and anyone’s side. ' +
        'Whoever had taken a side is told. This cannot be undone — to keep the ' +
        'record and mark it off, call it off instead.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!betId) return;
            const ok = await doDelete(betId);
            if (ok === null) {
              Alert.alert('Couldn’t delete it', humanError(deleteError));
              return;
            }
            navigation.goBack();
          },
        },
      ],
    );

  return (
    <ScreenBackground tone="base">
      <NavHeader
        variant="back"
        title="Bet"
        onBack={() => navigation.goBack()}
        rightActions={[
          // Cancelling lives behind the overflow, not on the bar. A one-tap
          // destructive control next to Share is too easy to hit by accident,
          // and calling a bet off is not a routine action.
          ...(canCancel || canDelete
            ? [
                {
                  icon: (
                    <Icon name="more" size={18} color={colors.text.secondary} strokeWidth={1.9} />
                  ),
                  onPress: () => setMenuOpen(true),
                  accessibilityLabel: 'More options',
                },
              ]
            : []),
          {
            icon: <Icon name="external" size={19} color={colors.text.secondary} strokeWidth={1.9} />,
            onPress: () => navigation.navigate('ShareInvite', { id: bet.id }),
            accessibilityLabel: 'Share bet',
          },
        ]}
      />

      <ScrollView
        ref={tour.scrollRef}
        contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <BetCard bet={bet} onPress={() => {}} />

        <StatsRow stats={stats} />

        <SectionHeader title="TIMELINE" />
        <View ref={timelineRef} collapsable={false} style={styles.timeline}>
          {timeline.map((e, i) => (
            <TimelineEvent
              key={i}
              text={e.text}
              timestamp={e.timestamp}
              tone={e.tone}
              isLast={i === timeline.length - 1}
            />
          ))}
        </View>

        {error && <Text style={styles.error}>Couldn’t load this bet: {humanError(error)}</Text>}

        {/* An outcome has been proposed — the other side either agrees or
            contests it. Without this the state machine dead-ends. */}
        {awaitingMyCall ? (
          <View ref={decisionRef} collapsable={false} style={styles.decision}>
            <Text style={styles.decisionTitle}>
              {raw?.status === 'resolved'
                ? 'This was settled without you. Agree, or dispute it.'
                : 'An outcome was proposed. Do you agree?'}
            </Text>
            <Button
              label="Agree"
              onPress={async () => {
                await agree(bet.id);
                refetch();
              }}
              loading={agreeing}
              fullWidth
            />
            <Button
              label="Dispute it"
              onPress={() => setDisputeOpen(true)}
              variant="destructive"
              fullWidth
            />
          </View>
        ) : canResolve ? (
          <View ref={resolveRef} collapsable={false}>
          <Button
            label="Resolve it"
            onPress={() => navigation.navigate('Resolution', { id: bet.id, title: bet.title, callKind: bet.callKind, callUnit: bet.callUnit })}
            fullWidth
            style={styles.cta}
          />
          </View>
        ) : canJoin && isOrdinal ? (
          // Ordinal bets are a predicted order, not a side — Kendall tau scores
          // how close you land, so they need the ranker, not the A/B picker.
          <Button
            label={myEntry ? 'Change my ranking' : 'Rank them'}
            onPress={() => navigation.navigate('RankPicker', { id: bet.id, title: bet.title, callKind: bet.callKind, callUnit: bet.callUnit })}
            fullWidth
            style={styles.cta}
          />
        ) : canJoin ? (
          <>
            <View ref={joinRef} collapsable={false}>
            <Button
              label={
                bet.callKind
                  ? myEntry
                    ? 'Change my call'
                    : 'Make your call'
                  : myEntry
                    ? `You're on Side ${String(myEntry.side).toUpperCase()}`
                    : 'Pick your side'
              }
              onPress={() =>
                navigation.navigate('SideSelection', { id: bet.id, title: bet.title, callKind: bet.callKind, callUnit: bet.callUnit })
              }
              disabled={!bet.callKind && !!myEntry}
              fullWidth
              style={styles.cta}
            />
            </View>
            {canSettleEarly && (
              <Button
                label="Settle it now"
                onPress={() =>
                  navigation.navigate('Resolution', { id: bet.id, title: bet.title, callKind: bet.callKind, callUnit: bet.callUnit })
                }
                variant="secondary"
                fullWidth
              />
            )}
          </>
        ) : null}
      </ScrollView>

      <BottomSheet visible={disputeOpen} onDismiss={() => setDisputeOpen(false)}>
        <SectionHeader title="RAISE A DISPUTE" />
        <Text style={styles.disputeBlurb}>
          This goes to a group vote. Say what you think actually happened.
        </Text>
        <ChoiceChipGroup
          options={[
            { value: 'didnt_happen' as DisputeReason, label: "Didn't happen" },
            { value: 'deadline_issue' as DisputeReason, label: 'Deadline' },
            { value: 'stake_unclear' as DisputeReason, label: 'Stake unclear' },
            { value: 'other' as DisputeReason, label: 'Other' },
          ]}
          value={reason}
          onChange={setReason}
        />
        <TextInput
          label="What happened?"
          placeholder="That was sleet, not snow…"
          value={detail}
          onChangeText={setDetail}
          multiline
          maxChars={140}
          error={disputeError ? humanError(disputeError) : undefined}
        />
        <Button
          label="Send to the group"
          onPress={async () => {
            const raised = await dispute(bet.id, reason, detail || undefined);
            if (raised) {
              setDisputeOpen(false);
              refetch();
              navigation.navigate('DisputeDetail', { betId: bet.id, title: bet.title });
            }
          }}
          loading={disputing}
          variant="destructive"
          fullWidth
          style={styles.cta}
        />
      </BottomSheet>
      <ActionSheet
        visible={menuOpen}
        title="Bet options"
        options={[
          ...(canCancel
            ? [{ label: 'Call this bet off', destructive: true, onPress: confirmCancel }]
            : []),
          ...(canDelete
            ? [{ label: 'Delete this bet', destructive: true, onPress: confirmDelete }]
            : []),
        ]}
        onDismiss={() => setMenuOpen(false)}
      />

      <Spotlight
        visible={tour.visible}
        steps={tour.steps}
        onStep={tour.onStep}
        onDone={tour.close}
      />
    </ScreenBackground>
  );
}

// bet_events row → a human line in the timeline.
function describeEvent(
  e: any,
  myUserId?: string | null,
  isOrdinal = false,
  isCall = false,
): string {
  // The trigger never wrote payload.handle, so every line read "Someone" —
  // including your own. actor_id is populated, so resolve through the joined
  // profile and name yourself as "You".
  const who =
    e.actor_id && e.actor_id === myUserId
      ? 'You'
      : e.actor?.handle
        ? e.actor.handle
        : e.actor?.display_name ?? (e.payload?.handle ? e.payload.handle : 'Someone');
  switch (e.kind) {
    case 'created': return `${who} opened this`;
    // Ordinal and call bets both store side 'a' purely to mark participation,
    // so naming a side here would be meaningless — and on a call bet it was
    // actively wrong, since the bet has no sides to join.
    case 'joined':
      return isOrdinal
        ? `${who} locked in a ranking`
        : isCall
          ? `${who} made a call`
          : `${who} joined Side ${String(e.payload?.side ?? '').toUpperCase()}`;
    case 'side_switched': return `${who} switched sides`;
    case 'went_live': return 'It kicked off — live now';
    case 'deadline_passed': return 'Deadline passed — needs resolving';
    case 'outcome_proposed': return `${who} proposed the outcome`;
    case 'agreed': return `${who} agreed`;
    case 'dispute_raised': return `${who} disputed it`;
    case 'escalated': return 'Escalated to a group vote';
    case 'evidence_added': return `${who} added evidence`;
    case 'resolved': return 'Settled';
    case 'undone': return 'Resolution undone';
    case 'cancelled': return 'Cancelled';
    default: return e.kind;
  }
}

function eventTone(kind: string): TimelineTone {
  if (kind === 'dispute_raised' || kind === 'escalated') return 'dispute';
  if (kind === 'resolved') return 'win';
  if (kind === 'deadline_passed' || kind === 'outcome_proposed') return 'awaiting';
  if (kind === 'joined' || kind === 'created') return 'side-a';
  return 'default';
}

function relativeTime(iso: string): string {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.round(hrs / 24)}d ago`;
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.screenGutter,
    gap: spacing[4],
    paddingBottom: spacing[8],
  },
  icon: { fontSize: 20, color: colors.text.secondary },
  timeline: { gap: 0 },
  error: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: colors.interactive.destructive,
  },
  cta: { marginTop: spacing[2] },
  decision: {
    gap: spacing[2],
    backgroundColor: colors.semantic.awaitingDim,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.semantic.awaiting,
    padding: spacing[4],
    marginTop: spacing[2],
  },
  decisionTitle: {
    fontFamily: 'Barlow-Bold',
    fontSize: 15,
    color: colors.text.primary,
    marginBottom: spacing[1],
  },
  disputeBlurb: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    lineHeight: 19,
    color: colors.text.secondary,
    marginBottom: spacing[3],
  },
});

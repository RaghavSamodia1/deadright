import React from 'react';
import { View, Text, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { colors, radius, spacing, elevation } from '../../tokens';
import { Icon, type IconName } from '../Icon/Icon';
import { Button } from '../Button/Button';
import { ProgressDots } from '../ProgressDots/ProgressDots';

export interface TourStep {
  icon: IconName;
  /** The colour the thing being described actually wears on the home screen. */
  tint: string;
  title: string;
  body: string;
}

interface TourProps {
  visible: boolean;
  steps: TourStep[];
  /** Called when the last step is acknowledged or the tour is skipped. */
  onDone: () => void;
}

/**
 * The first-run tour.
 *
 * Onboarding before signup explains the idea — call it now, settle it fair,
 * build your Form. It says nothing about the screen you land on afterwards,
 * which is a grid of nine coloured squares with no captions. People were
 * being sold the concept and then handed the controls without a word.
 *
 * Each step wears the colour of the thing it describes, so the amber card
 * talking about the jar matches the amber tile behind it. That is the only
 * pointing this does: there is no spotlight cut-out, because the home screen
 * scrolls and a hole measured at mount drifts away from its target the moment
 * anyone moves. A card that is honestly beside the grid beats a ring that is
 * confidently over the wrong tile.
 */
export function Tour({ visible, steps, onDone }: TourProps) {
  const [i, setI] = React.useState(0);
  const { width } = useWindowDimensions();
  const step = steps[i];
  const last = i === steps.length - 1;

  // A reopened tour starts at the beginning rather than wherever it was left.
  React.useEffect(() => {
    if (visible) setI(0);
  }, [visible]);

  if (!step) return null;

  const finish = () => {
    setI(0);
    onDone();
  };

  // Modal's own fade, not Reanimated's. A Reanimated layout animation mounted
  // inside a Modal is a long-standing source of hard crashes on iOS: the modal
  // hosts its own UIWindow, and the animation driver and that window disagree
  // about who owns the view on mount. Android never showed it; the phone did,
  // and the transition is worth nothing next to launching.
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={finish}>
      <View style={styles.scrim}>
        {/* Tapping the scrim does not dismiss. One stray tap on a screen you
            have never seen should not cost you the only explanation of it. */}
        {/* No entering animation on the card. SlideInDown measured it before
            the scrim had centred it, so it animated in from a left edge that
            was never where the card belonged, and stayed there. The scrim's
            fade carries the transition on its own. */}
        <View style={[styles.card, { width: Math.min(width - spacing.screenGutter * 2, 420) }]}>
          <View style={[styles.badge, { backgroundColor: step.tint }]}>
            <Icon name={step.icon} size={26} color={colors.text.inverse} strokeWidth={2} />
          </View>

          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>

          <ProgressDots total={steps.length} current={i} />

          {/* Stacked, not a space-between row. The row let the button size
              itself from its own content and it ran off the card's right
              edge; full width inside the padding cannot. */}
          <Button
            label={last ? 'Got it' : 'Next'}
            onPress={() => (last ? finish() : setI(i + 1))}
            fullWidth
            style={styles.next}
          />
          {!last && (
            <Pressable onPress={finish} hitSlop={10} accessibilityRole="button">
              <Text style={styles.skip}>Skip</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: colors.bg.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.screenGutter,
  },
  card: {
    backgroundColor: colors.bg.surface1,
    borderRadius: radius.lg,
    padding: spacing[5],
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing[3],
    ...elevation.card,
  },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation.bright,
  },
  title: {
    fontFamily: 'Barlow-Bold',
    fontSize: 21,
    color: colors.text.primary,
    textAlign: 'center',
  },
  body: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  skip: {
    fontFamily: 'Barlow-SemiBold',
    fontSize: 14,
    color: colors.text.tertiary,
    paddingVertical: spacing[2],
  },
  next: { marginTop: spacing[2] },
});

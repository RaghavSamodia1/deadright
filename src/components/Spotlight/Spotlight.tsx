import React from 'react';
import { View, Text, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { colors, radius, spacing, elevation } from '../../tokens';
import { Button } from '../Button/Button';
import { ProgressDots } from '../ProgressDots/ProgressDots';

/** Where a target sits on screen, in window coordinates. */
export interface SpotRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpotStep {
  rect: SpotRect;
  title: string;
  body: string;
}

interface SpotlightProps {
  visible: boolean;
  steps: SpotStep[];
  onDone: () => void;
  /**
   * Put the screen back where this step's hole was measured.
   *
   * Called before the index moves, not in an effect afterwards: a frame drawn
   * with the new ring over the old scroll offset is a frame with the hole in
   * the wrong place, and on a long screen that is very visible.
   */
  onStep?: (index: number) => void;
}

/** How far the dimmed cut-out stands off the tile it frames. */
const PAD = 6;
/** How far the caption sits from the hole. */
const GAP = 14;
/** Keep the caption clear of the status bar and the home indicator. */
const EDGE = 24;

/**
 * A tour that points at the thing it is describing.
 *
 * The first version was four modal cards of prose stacked over the bento: a
 * lecture you had to dismiss before touching anything, describing a grid it
 * never actually indicated. Text that could have been about any app.
 *
 * This cuts a hole instead. The dim is four rectangles around the target rather
 * than a real mask — no SVG, no extra dependency, and the gap between them *is*
 * the hole, so it cannot be a pixel out of step with the ring drawn on top.
 *
 * Positions come from measureInWindow at the moment the tour opens, and the
 * screen behind is locked while it runs. That was the objection to doing this
 * at all — a measured hole drifts the moment anyone scrolls — and locking the
 * scroll answers it rather than avoiding the problem.
 */
export function Spotlight({ visible, steps, onDone, onStep }: SpotlightProps) {
  const [i, setI] = React.useState(0);
  const [capH, setCapH] = React.useState(0);
  const { width, height } = useWindowDimensions();

  React.useEffect(() => {
    if (visible) setI(0);
  }, [visible]);

  const step = steps[i];
  if (!step) return null;

  const last = i === steps.length - 1;
  const r = step.rect;
  const hole = {
    x: Math.max(0, r.x - PAD),
    y: Math.max(0, r.y - PAD),
    w: r.width + PAD * 2,
    h: r.height + PAD * 2,
  };

  // Caption goes below the hole when it fits there, otherwise above. Its height
  // is measured, not guessed: a guess that runs short puts the Next button off
  // the bottom of the screen, which is exactly what the first cut did.
  const belowTop = hole.y + hole.h + GAP;
  const aboveTop = hole.y - GAP - capH;
  let captionTop: number;
  if (belowTop + capH + EDGE <= height) {
    captionTop = belowTop;
  } else if (aboveTop >= EDGE) {
    captionTop = aboveTop;
  } else {
    // Neither side fits — a tile taller than the gaps around it. Centre the
    // caption in whichever side has more room and let it overlap the dim.
    captionTop = hole.y > height - (hole.y + hole.h) ? EDGE : height - capH - EDGE;
  }
  // Until the first measure lands, keep it off-screen rather than flashing it
  // in the wrong place.
  const placed = capH > 0;

  const finish = () => {
    setI(0);
    onDone();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={finish}>
      <View style={StyleSheet.absoluteFill}>
        {/* The dim, as a frame. The hole is the space they leave. */}
        <View style={[styles.dim, { top: 0, left: 0, right: 0, height: hole.y }]} />
        <View style={[styles.dim, { top: hole.y + hole.h, left: 0, right: 0, bottom: 0 }]} />
        <View style={[styles.dim, { top: hole.y, left: 0, width: hole.x, height: hole.h }]} />
        <View
          style={[
            styles.dim,
            { top: hole.y, left: hole.x + hole.w, right: 0, height: hole.h },
          ]}
        />

        {/* The ring sits on the hole's edge, so it reads as lit rather than
            outlined. pointerEvents none: the hole is for looking at, not
            tapping — a half-taught tap is how people get lost. */}
        <View
          pointerEvents="none"
          style={[
            styles.ring,
            { top: hole.y, left: hole.x, width: hole.w, height: hole.h },
          ]}
        />

        <View
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (Math.abs(h - capH) > 1) setCapH(h);
          }}
          style={[
            styles.caption,
            { width: Math.min(width - spacing.screenGutter * 2, 380) },
            { top: captionTop, opacity: placed ? 1 : 0 },
          ]}
        >
          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>
          <ProgressDots total={steps.length} current={i} />
          <Button
            label={last ? 'Got it' : 'Next'}
            onPress={() => {
              if (last) return finish();
              onStep?.(i + 1);
              setI(i + 1);
            }}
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
  dim: { position: 'absolute', backgroundColor: 'rgba(10,10,11,0.86)' },
  ring: {
    position: 'absolute',
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.semantic.awaiting,
  },
  caption: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: colors.bg.surface1,
    borderRadius: radius.lg,
    padding: spacing[4],
    gap: spacing[2],
    alignItems: 'center',
    ...elevation.card,
  },
  title: {
    fontFamily: 'Barlow-Bold',
    fontSize: 18,
    color: colors.text.primary,
    textAlign: 'center',
  },
  body: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    lineHeight: 19,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  next: { marginTop: spacing[1] },
  skip: {
    fontFamily: 'Barlow-SemiBold',
    fontSize: 13,
    color: colors.text.tertiary,
    paddingVertical: spacing[2],
  },
});

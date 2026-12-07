import React from 'react';
import { View, ScrollView, Dimensions, Keyboard } from 'react-native';
import { hasSeenTour, markTourSeen, type TourKey } from '../../lib/tour';
import type { SpotStep } from './Spotlight';

export interface SpotTarget {
  /** The thing to put a hole around. Wrap it in <View ref collapsable={false}>. */
  ref: React.RefObject<View | null>;
  title: string;
  body: string;
}

/** Where a target is parked for its step, so the ring and the screen agree. */
interface Placed extends SpotStep {
  scrollY: number;
}

/** Where a target is scrolled to: clear of headers, with room for the caption. */
const PARK_Y = 150;
/** Below this, a sticky footer or the caption itself would cover the target. */
const SAFE_BOTTOM = 300;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Everything a screen needs to run a spotlight tour the first time it opens.
 *
 * Written once inside HomeScreen and then wanted by four more screens. The
 * measure dance is the fiddly part and it is identical every time.
 *
 * The first version scrolled to the top, measured everything once, and froze
 * the screen for the duration. That is fine for Home, which fits, and wrong
 * for every screen that does not: on Create bet the stake chips sit below the
 * fold, so the ring was drawn around them where they happened to be — behind
 * the sticky footer, under the caption, pointing at nothing you could see.
 *
 * So each target is scrolled into view and measured *there*, and the offset it
 * was measured at is remembered. Stepping the tour puts the screen back to
 * that offset, which is what keeps a hole measured once from drifting.
 *
 * Nothing sets scrollEnabled={false} any more. The Spotlight draws inside a
 * Modal, which is its own window, so no touch was reaching the ScrollView to
 * begin with — the flag bought no safety and quietly broke scrollTo, leaving
 * step two's ring over step three's content.
 *
 * Targets are allowed to be absent. A bet you cannot resolve has no Resolve
 * button, and a ref pointing at nothing is dropped rather than framed at a
 * guess — a ring around empty space teaches worse than one step fewer.
 */
export function useSpotlightTour(key: TourKey, targets: SpotTarget[], ready = true) {
  const [steps, setSteps] = React.useState<Placed[]>([]);
  const [open, setOpen] = React.useState(false);
  const scrollRef = React.useRef<ScrollView>(null);

  // The targets array is rebuilt every render; depending on it directly would
  // re-measure forever. The screen decides when it is ready instead.
  const latest = React.useRef(targets);
  latest.current = targets;

  // Checked once per visit, and deliberately not cancelled when `ready` goes
  // back to false.
  //
  // This screen is not still: BetDetail subscribes to two realtime channels
  // that refetch, which flips the query's `loading` back and forth. The first
  // version tied the seen-check's lifetime to the effect, so every flap
  // cancelled the pending AsyncStorage read before it could resolve and the
  // tour simply never opened — silently, on exactly the screens that update
  // themselves. Only unmounting should call it off.
  const checked = React.useRef(false);
  const mounted = React.useRef(true);
  React.useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  React.useEffect(() => {
    if (!ready || checked.current) return;
    checked.current = true;
    hasSeenTour(key).then((seen) => {
      if (mounted.current && !seen) setOpen(true);
    });
  }, [key, ready]);

  React.useEffect(() => {
    if (!open) return;
    let alive = true;

    /**
     * Measure one node, or null.
     *
     * The race matters. measureInWindow takes a callback and is under no
     * obligation to call it — a node that has not been through layout simply
     * never answers. One silent target was enough to leave Promise.all pending
     * forever, and a tour that never resolves looks exactly like a tour that
     * was never written: the ledger screen showed nothing and logged nothing.
     */
    const measure = (node: View) =>
      new Promise<{ x: number; y: number; width: number; height: number } | null>((resolve) => {
        const bail = setTimeout(() => resolve(null), 500);
        node.measureInWindow((x, y, width, height) => {
          clearTimeout(bail);
          resolve(width && height ? { x, y, width, height } : null);
        });
      });

    /**
     * Wait until a node stops moving.
     *
     * Create bet arrives at Details straight out of a focused text field, so
     * the keyboard is still collapsing and automaticallyAdjustKeyboardInsets is
     * still changing the content offset underneath. Measuring through that
     * records positions for a layout that no longer exists: the rings came out
     * one section adrift, deadline's caption framing the stake chips.
     *
     * Two identical measurements in a row mean the screen has stopped.
     */
    const settle = async (node: View) => {
      let prev: { y: number; height: number } | null = null;
      for (let i = 0; i < 12; i++) {
        const box = await measure(node);
        if (box && prev && Math.abs(box.y - prev.y) < 1 && Math.abs(box.height - prev.height) < 1) {
          return;
        }
        prev = box;
        await wait(120);
      }
    };

    const place = async (): Promise<Placed[]> => {
      const screen = Dimensions.get('window').height;
      const out: Placed[] = [];
      let scrollY = 0;

      // A tour cannot explain a screen half of which is behind a keyboard.
      Keyboard.dismiss();
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      await wait(120);

      const reference = latest.current.find((t) => t.ref.current)?.ref.current;
      if (reference) await settle(reference);

      for (const target of latest.current) {
        const node = target.ref.current;
        if (!node) continue;

        let box = await measure(node);
        if (!box) continue;

        // Out of the comfortable band: scroll it in and measure again. Scroll
        // moves window y by exactly the delta, so one correction is enough —
        // and the clamp at zero means a target already near the top of a short
        // screen simply stays where it is.
        if (box.y < PARK_Y || box.y + box.height > screen - SAFE_BOTTOM) {
          const next = Math.max(0, scrollY + (box.y - PARK_Y));
          if (next !== scrollY) {
            scrollRef.current?.scrollTo({ y: next, animated: false });
            scrollY = next;

            // Poll until the node has actually moved, rather than sleeping a
            // guessed interval and hoping. scrollTo is applied on the UI thread
            // and measureInWindow will happily hand back the pre-scroll
            // position in the meantime — which is how every caption ended up
            // paired with the offset of the section below it: a stale rect
            // recorded against the new scroll.
            //
            // Stops early when the content cannot scroll that far, keeping
            // whatever the last honest measurement was.
            for (let i = 0; i < 10; i++) {
              await wait(80);
              const again = await measure(node);
              if (!again) break;
              const settledHere = Math.abs(again.y - box.y) < 1;
              box = again;
              if (Math.abs(again.y - PARK_Y) < 24) break;
              if (i > 1 && settledHere) break;
            }
            if (!box) continue;
          }
        }

        // Still off the screen entirely — the content cannot scroll far enough
        // to show it. Better one step fewer than a ring nobody can see.
        if (box.y >= screen || box.y + box.height <= 0) continue;

        out.push({
          rect: box,
          title: target.title,
          body: target.body,
          scrollY,
        });
      }
      return out;
    };

    // Screens settle at their own pace — queries land, tiles count up, the
    // push animation finishes. Rather than guess one delay that suits all of
    // them, measure, and try again a few times if nothing was ready yet.
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      place().then((found) => {
        if (!alive) return;
        if (found.length === 0) {
          if (++attempt < 5) {
            timer = setTimeout(run, 400);
            return;
          }
          // Nothing on this screen can be framed. Say nothing, and leave the
          // one-shot flag unburned so the tour is still owed to the user.
          setOpen(false);
          return;
        }
        // Park on the first step's offset before anything is drawn.
        scrollRef.current?.scrollTo({ y: found[0].scrollY, animated: false });
        setSteps(found);
      });
    };
    timer = setTimeout(run, 350);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open]);

  /** Put the screen back where this step's hole was measured. */
  const onStep = React.useCallback(
    (i: number) => {
      const s = steps[i];
      if (!s) return;
      scrollRef.current?.scrollTo({ y: s.scrollY, animated: false });
    },
    [steps],
  );

  const close = React.useCallback(() => {
    setOpen(false);
    setSteps([]);
    markTourSeen(key);
  }, [key]);

  return {
    /** Pass to the screen's ScrollView: the tour drives it between steps. */
    scrollRef,
    visible: open && steps.length > 0,
    steps: steps as SpotStep[],
    onStep,
    close,
  };
}

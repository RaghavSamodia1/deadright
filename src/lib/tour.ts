import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Whether the home tour has been shown.
 *
 * Versioned in the key: when the tour changes enough to be worth showing
 * again, bump it rather than trying to migrate a boolean. Someone who has
 * seen v1 and is shown v2 has lost nothing.
 *
 * Nothing here throws. Storage can be unavailable — a wiped install, a
 * simulator reset — and the worst a failed read can do is show the tour one
 * extra time, which is a far better failure than a crash on first launch.
 */
// v2: the modal lecture became a spotlight that points at the tiles.
// v3: the captions stopped naming tiles and started teaching the rules — how a
// bet goes live, who can settle it, what Form actually counts. A different tour
// again, so everyone sees it once more; that is the whole reason the key
// carries a version.
const KEY = 'tour.home.v3';

export async function hasSeenTour(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === 'done';
  } catch {
    return true; // Cannot tell? Stay out of the way.
  }
}

export async function markTourSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, 'done');
  } catch {
    // Shown again next launch. Survivable.
  }
}

/** Settings offers this, so the tour is not a one-shot you can never get back. */
export async function resetTour(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}

import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * One-shot flags for the in-place tours.
 *
 * There is a tour per screen rather than one tour over the whole app, because
 * a walkthrough that drives you through five screens on first launch is a
 * thing you escape, not a thing you read. Each screen teaches itself the first
 * time you open it, when you are there for your own reasons and the words are
 * about what is in front of you.
 *
 * Versioned in the key: when a tour changes enough to be worth showing again,
 * bump it rather than trying to migrate a boolean. Someone who has seen v1 and
 * is shown v2 has lost nothing.
 *
 * Nothing here throws. Storage can be unavailable — a wiped install, a
 * simulator reset — and the worst a failed read can do is show a tour one
 * extra time, which is a far better failure than a crash on first launch.
 */
export const TOUR_KEYS = {
  // v2: the modal lecture became a spotlight that points at the tiles.
  // v3: the captions stopped naming tiles and started teaching the rules.
  // v4: the Settle it caption described bet resolution, which is not what that
  //     tile opens — it is the tiebreakers. Wrong is worth a replay.
  home: 'tour.home.v4',
  createBet: 'tour.createBet.v1',
  ledger: 'tour.ledger.v1',

  // A bet screen is three different screens depending on where the bet is, and
  // they teach different things. One flag would burn on whichever bet you
  // happened to open first and you would never be told how resolving works.
  betDetailJoin: 'tour.betDetail.join.v1',
  betDetailResolve: 'tour.betDetail.resolve.v1',
  betDetailDecide: 'tour.betDetail.decide.v1',
} as const;

export type TourKey = (typeof TOUR_KEYS)[keyof typeof TOUR_KEYS];

export async function hasSeenTour(key: TourKey): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(key)) === 'done';
  } catch {
    return true; // Cannot tell? Stay out of the way.
  }
}

export async function markTourSeen(key: TourKey): Promise<void> {
  try {
    await AsyncStorage.setItem(key, 'done');
  } catch {
    // Shown again next launch. Survivable.
  }
}

/**
 * Settings offers this, so the tours are not a one-shot you can never get back.
 *
 * Clears every tour, not just the home one: "Show the tutorial again" that
 * replayed one screen out of four would be a lie told by a settings row.
 */
export async function resetTour(): Promise<void> {
  try {
    await AsyncStorage.multiRemove(Object.values(TOUR_KEYS));
  } catch {
    // Nothing to do.
  }
}

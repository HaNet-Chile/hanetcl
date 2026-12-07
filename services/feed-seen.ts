import AsyncStorage from '@react-native-async-storage/async-storage';

// What this phone already saw of the Feed: the time of the newest post at the
// last visit. Posts after it are "new" (the pink ring of their Espacio and the
// dot beside their time). Only on this device; nothing goes to the backend.

const KEY = 'hanet.feedSeenAt';

/** The newest post seen on the last visit, or null on the first one. */
export async function getFeedSeenAt(): Promise<number | null> {
  try {
    const value = Number(await AsyncStorage.getItem(KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function setFeedSeenAt(at: number) {
  AsyncStorage.setItem(KEY, String(at)).catch(() => undefined);
}

/** Clears it on signing out, with the rest of the account's traces. */
export function clearFeedSeen() {
  AsyncStorage.removeItem(KEY).catch(() => undefined);
}

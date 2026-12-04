import * as Updates from 'expo-updates';

/**
 * A build on the phone (not Expo Go) downloads HaNet's updates on its own
 * when it opens and uses them the next time it starts. This says when one
 * is already downloaded, so HaNet can offer to restart with it now.
 * The web version is `app-update.web.ts` (the service worker).
 */
export function useAppUpdateReady(): boolean {
  const { isUpdatePending } = Updates.useUpdates();
  return Updates.isEnabled && isUpdatePending;
}

/** Restarts HaNet with the downloaded update. */
export async function applyAppUpdate() {
  await Updates.reloadAsync();
}

/** Nothing to start on the phone: expo-updates checks by itself. */
export function startUpdateChecks() {}

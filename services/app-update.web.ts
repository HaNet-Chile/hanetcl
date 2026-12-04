import { applyUpdate, registerServiceWorker, useUpdateReady } from '@/services/service-worker';
import { listenForInstallPrompt } from '@/services/web-install';

/** A new build of the web app is installed and waiting (see service-worker.ts). */
export function useAppUpdateReady(): boolean {
  return useUpdateReady();
}

/** The new build takes over and the page reloads with it. */
export async function applyAppUpdate() {
  await applyUpdate();
}

/**
 * Registers the service worker, and starts listening for the browser's
 * install prompt (it arrives once, early: kept for the "Agregar a inicio" guide).
 */
export function startUpdateChecks() {
  void registerServiceWorker();
  listenForInstallPrompt();
}

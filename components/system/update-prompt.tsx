import { usePathname } from 'expo-router';
import React, { useEffect, useState, useSyncExternalStore } from 'react';

import { TopNotice } from '@/components/system/top-notice';
import { HanetPrompt } from '@/components/ui/hanet-prompt';
import { applyAppUpdate, startUpdateChecks, useAppUpdateReady } from '@/services/app-update';
import { t } from '@/i18n';

// "Ahora no" lasts until HaNet closes: the update stays offered in the small notice.
let dismissed = false;
const listeners = new Set<() => void>();
function dismiss() {
  dismissed = true;
  listeners.forEach(listener => listener());
}
function useDismissed() {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    () => dismissed,
    () => dismissed,
  );
}

let updating = false;
function update(setBusy: (busy: boolean) => void) {
  if (updating) return;
  updating = true;
  setBusy(true);
  void applyAppUpdate().catch(() => {
    updating = false;
    setBusy(false);
  });
}

/**
 * True while the Home owes the person the "Actualiza HaNet" question: an
 * update is downloaded and they haven't said "Ahora no". The Home holds its
 * other questions back meanwhile, so only one shows at a time.
 */
export function useUpdatePromptPending() {
  const ready = useAppUpdateReady();
  const wasDismissed = useDismissed();
  return ready && !wasDismissed;
}

/**
 * Everywhere: starts the update checks (on the web, the service worker) and,
 * when an update is downloaded, offers it in the small notice at the top.
 * On the Home the big question (`UpdateDialog`) asks first; after
 * "Ahora no", and on every other screen, the notice stays.
 */
export function UpdatePrompt() {
  const ready = useAppUpdateReady();
  const wasDismissed = useDismissed();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    startUpdateChecks();
  }, []);

  if (!ready || (pathname === '/' && !wasDismissed)) return null;
  return (
    <TopNotice
      icon="sparkles-outline"
      text={t('components.system.updatePrompt.hayUnaVersionNuevaDe')}
      action={{
        label: busy ? t('components.system.updatePrompt.actualizando') : t('components.system.updatePrompt.actualizar'),
        disabled: busy,
        onPress: () => update(setBusy),
      }}
    />
  );
}

// A beat after the Home settles, like the other questions.
const SHOW_DELAY_MS = 900;

/** On the Home: "Actualiza HaNet", once per time HaNet is open. */
export function UpdateDialog({ ready }: { ready: boolean }) {
  const pending = useUpdatePromptPending();
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !pending) return;
    const timer = setTimeout(() => setShown(true), SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, pending]);

  return (
    <UpdateAppPrompt
      visible={shown && pending}
      busy={busy}
      onUpdate={() => update(setBusy)}
      onNotNow={() => {
        setShown(false);
        dismiss();
      }}
    />
  );
}

/** The question itself, without deciding when it shows (Sistema HaNet UI opens it with a button). */
export function UpdateAppPrompt({ visible, busy = false, onUpdate, onNotNow }: { visible: boolean; busy?: boolean; onUpdate: () => void; onNotNow: () => void }) {
  return (
    <HanetPrompt
      visible={visible}
      onRequestClose={onNotNow}
      icon="download-window"
      title={t('components.system.updatePrompt.actualizaHanet')}
      body={t('components.system.updatePrompt.hayUnaNuevaVersionDe')}
      secondary={{ label: t('classhall.ahoraNo'), onPress: onNotNow, disabled: busy }}
      primary={{ label: busy ? t('components.system.updatePrompt.actualizando') : t('components.system.updatePrompt.actualizar'), onPress: onUpdate, disabled: busy }}
    />
  );
}

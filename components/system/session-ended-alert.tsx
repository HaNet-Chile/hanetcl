import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import React, { useEffect, useState } from 'react';

import { HanetPrompt } from '@/components/ui/hanet-prompt';
import { useSession } from '@/services/auth-service';
import { auth } from '@/services/firebase';
import { takeExpectedSignOut } from '@/services/session-end';
import { t } from '@/i18n';

/**
 * The pink alert for a session that ended without the person asking: the
 * password changed, "Cerrar sesión en todas partes" ran on another device or
 * the account was blocked. The root already took them to the onboarding; this
 * says why, and its only way out is signing in again.
 */
export function SessionEndedAlert() {
  const { user } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Its own listener: only a change from an account to none counts.
  useEffect(() => {
    let lastUid: string | null = null;
    return onAuthStateChanged(auth, next => {
      if (next) {
        lastUid = next.uid;
        return;
      }
      if (!lastUid) return;
      lastUid = null;
      if (!takeExpectedSignOut()) setOpen(true);
    });
  }, []);

  const signIn = () => {
    setOpen(false);
    router.replace('/auth');
  };

  return (
    <HanetPrompt
      visible={open && !user}
      tone="alert"
      onRequestClose={signIn}
      icon="lock"
      title={t('components.system.sessionEndedAlert.tuSesionSeCerro')}
      body={t('components.system.sessionEndedAlert.tuContrasenaCambioOSe')}
      primary={{ label: t('common.iniciarSesion'), onPress: signIn }}
    />
  );
}

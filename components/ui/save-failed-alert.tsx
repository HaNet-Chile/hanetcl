import React from 'react';

import { HanetPrompt } from '@/components/ui/hanet-prompt';
import { t } from '@/i18n';

type Props = {
  visible: boolean;
  /** What did not happen ("No se publicaron las notas"). */
  title: string;
  /** Why, as the server or the connection said it. */
  message: string;
  /** While the retry runs the alert stays, with its buttons off. */
  retrying: boolean;
  onRetry: () => void;
  /** The arrow: back to the screen as it was, with nothing lost. */
  onBack: () => void;
};

/**
 * The pink alert for something important that could not be saved (publishing
 * grades, sending a notification, handing in a task). It does not go away on
 * its own: "Volver a intentar", or the arrow to go back and keep what was written.
 */
export function SaveFailedAlert({ visible, title, message, retrying, onRetry, onBack }: Props) {
  return (
    <HanetPrompt
      visible={visible}
      tone="alert"
      onRequestClose={() => { if (!retrying) onBack(); }}
      icon="server"
      title={title}
      body={message}
      secondary={{ label: t('common.volver'), onPress: onBack, disabled: retrying }}
      primary={{ label: retrying ? t('components.ui.saveFailedAlert.intentando') : t('components.ui.saveFailedAlert.volverAIntentar'), onPress: onRetry, disabled: retrying }}
    />
  );
}

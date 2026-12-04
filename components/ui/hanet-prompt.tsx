import { ThemedText } from '@/components/themed-text';
import { AlertModal, useAlertModalSettled } from '@/components/ui/alert-modal';
import { CustomIcon } from '@/components/ui/custom-icon';
import { AppColors, AppPressed } from '@/constants/design-tokens';
import * as Haptics from 'expo-haptics';
import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/i18n';

type IconName = React.ComponentProps<typeof CustomIcon>['name'];

type Action = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
};

type Props = {
  visible: boolean;
  /** Back on Android, Esc on the web: usually the same as the secondary button. */
  onRequestClose: () => void;
  icon: IconName;
  title: string;
  /** One paragraph, or several. */
  body?: string | string[];
  /** Extra content under the text (the steps to add HaNet to the home screen). */
  children?: React.ReactNode;
  /** The quiet button on the left ("Ahora no"). Without it the main one takes the whole row. */
  secondary?: Action;
  primary: Action;
  /**
   * "alert" is the pink card (Figma, Wallet alerts) for something that cannot
   * be skipped: the session ended, this version stopped working, something
   * important was not saved. It never closes by swiping or tapping outside,
   * only with its buttons, and its secondary button is a back arrow.
   */
  tone?: 'prompt' | 'alert';
};

// Figma: the card sits 13 px from the sides and the bottom of the phone.
const EDGE = 13;
// About when the rising spring reaches its place (AlertModal's RISE_OPEN).
const LAND_MS = 280;
// From this width (web on a computer, a tablet) the card floats in the middle.
const WIDE = 720;

/**
 * HaNet's prompt with personality (Figma "Activar notificaciones",
 * "Actualiza HaNet", "Agrega HaNet a tu pantalla de inicio"): a light card
 * that rises from the bottom over the dimmed screen, with an icon, a big
 * title, the text and two buttons that make one split pill. For questions
 * HaNet asks on its own (permissions, an update, installing); a plain
 * confirmation stays a HanetDialog. Same drawing on iPhone, Android and the
 * web; on a wide window it floats in the middle.
 */
export function HanetPrompt({ visible, onRequestClose, icon, title, body, children, secondary, primary, tone = 'prompt' }: Props) {
  const alert = tone === 'alert';
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const paragraphs = body == null ? [] : Array.isArray(body) ? body : [body];
  // While an action runs (asking for the permission, updating) it stays put.
  const busy = !!primary.disabled || !!secondary?.disabled;

  // A soft tap as it lands (not when it starts rising), like the system's own sheets.
  // An alert lands with the system's warning pattern instead.
  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    const timer = setTimeout(() => {
      const tap = alert
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
      void tap.catch(() => undefined);
    }, LAND_MS);
    return () => clearTimeout(timer);
  }, [alert, visible]);

  // The card hugs the phone's bottom corners; it only lifts when the home bar would cover the buttons.
  const bottom = wide ? EDGE : Math.max(EDGE, insets.bottom - 18);

  return (
    <AlertModal visible={visible} onRequestClose={onRequestClose} motion="rise" scrimColor={AppColors.promptScrim} swipeToDismiss={!busy && !alert}>
      <View style={[styles.overlay, wide ? styles.overlayWide : { paddingBottom: bottom }]}>
        <Backdrop enabled={!busy && !alert} onPress={onRequestClose} />
        <View accessibilityViewIsModal style={[styles.card, alert && styles.cardAlert]}>
          <CustomIcon name={icon} size={29} color={AppColors.controlOnActive} />
          <ThemedText accessibilityRole="header" style={[styles.title, alert && styles.titleAlert]}>{title}</ThemedText>
          {paragraphs.map(text => (
            <ThemedText key={text} style={[styles.body, alert && styles.bodyAlert]}>{text}</ThemedText>
          ))}
          {children}
          <View style={styles.actions}>
            {secondary && (alert ? <BackButton action={secondary} /> : <PromptButton action={secondary} side="left" />)}
            <PromptButton action={primary} side={secondary ? 'right' : 'whole'} alert={alert} />
          </View>
        </View>
      </View>
    </AlertModal>
  );
}

/** Tapping outside the card dismisses it, once it has landed. */
function Backdrop({ enabled, onPress }: { enabled: boolean; onPress: () => void }) {
  const settled = useAlertModalSettled();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('common.cerrar')}
      disabled={!enabled || !settled}
      onPress={onPress}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** The alert's way out: a white arrow on the left of the split pill (the label is for screen readers). */
function BackButton({ action }: { action: Action }) {
  const disabled = !!action.disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={action.onPress}
      style={({ pressed }) => [styles.button, styles.back, pressed && !disabled && AppPressed, disabled && styles.disabled]}
    >
      <CustomIcon name="arrow-left" size={24} color={AppColors.controlOnActive} />
    </Pressable>
  );
}

function PromptButton({ action, side, alert }: { action: Action; side: 'left' | 'right' | 'whole'; alert?: boolean }) {
  const disabled = !!action.disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={action.onPress}
      style={({ pressed }) => [
        styles.button,
        styles[side],
        alert && styles.buttonAlert,
        pressed && !disabled && AppPressed,
        disabled && styles.disabled,
      ]}
    >
      <ThemedText numberOfLines={1} style={[styles.label, alert && styles.labelAlert]}>{action.label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: EDGE,
  },
  overlayWide: {
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: 15,
    paddingTop: 40,
    paddingBottom: 25,
    paddingHorizontal: 32,
    borderRadius: 40,
    borderCurve: 'continuous',
    backgroundColor: AppColors.controlActive,
  },
  cardAlert: {
    backgroundColor: AppColors.accent,
  },
  title: {
    // iOS clips whatever sits above the line box: a line shorter than the
    // font cut the accents (Á, É, ó). A taller line, with the extra taken
    // back from the margin, keeps the Figma spacing.
    marginVertical: -1,
    paddingTop: 2,
    fontFamily: 'DMSans_700Bold',
    fontSize: 32,
    lineHeight: 39,
    letterSpacing: -1.28,
    textAlign: 'center',
    color: AppColors.controlOnActive,
    opacity: 0.75,
  },
  titleAlert: {
    opacity: 1,
  },
  body: {
    alignSelf: 'stretch',
    fontFamily: 'DMSans_500Medium',
    fontSize: 14,
    lineHeight: 21,
    letterSpacing: -0.35,
    textAlign: 'center',
    color: AppColors.controlOnActive,
  },
  // Figma (Wallet alerts): the text is bigger and bolder on the pink.
  bodyAlert: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: -0.4,
  },
  actions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 5,
    marginTop: 4,
  },
  button: {
    height: 62,
    // The web focuses the first button when the prompt opens: no browser ring on the card.
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : null),
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  // The two buttons make one pill: round outside, nearly square where they meet.
  left: {
    paddingLeft: 30,
    paddingRight: 24,
    borderTopLeftRadius: 50,
    borderBottomLeftRadius: 50,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    backgroundColor: AppColors.surface,
  },
  right: {
    flex: 1,
    paddingLeft: 24,
    paddingRight: 30,
    borderTopLeftRadius: 10,
    borderBottomLeftRadius: 10,
    borderTopRightRadius: 70,
    borderBottomRightRadius: 70,
    backgroundColor: AppColors.surfaceRaised,
  },
  whole: {
    flex: 1,
    paddingHorizontal: 30,
    borderRadius: 70,
    backgroundColor: AppColors.surfaceRaised,
  },
  back: {
    width: 93,
    borderTopLeftRadius: 31,
    borderBottomLeftRadius: 31,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    backgroundColor: AppColors.textPrimary,
  },
  buttonAlert: {
    backgroundColor: AppColors.textPrimary,
  },
  labelAlert: {
    color: AppColors.controlOnActive,
  },
  label: {
    fontFamily: 'DMSans_600SemiBold',
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: -0.4,
    color: AppColors.textSecondary,
  },
  disabled: {
    opacity: 0.5,
  },
});

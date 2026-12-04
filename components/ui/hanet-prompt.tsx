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
export function HanetPrompt({ visible, onRequestClose, icon, title, body, children, secondary, primary }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const paragraphs = body == null ? [] : Array.isArray(body) ? body : [body];
  // While an action runs (asking for the permission, updating) it stays put.
  const busy = !!primary.disabled || !!secondary?.disabled;

  // A soft tap as it lands (not when it starts rising), like the system's own sheets.
  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    const timer = setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => undefined), LAND_MS);
    return () => clearTimeout(timer);
  }, [visible]);

  // The card hugs the phone's bottom corners; it only lifts when the home bar would cover the buttons.
  const bottom = wide ? EDGE : Math.max(EDGE, insets.bottom - 18);

  return (
    <AlertModal visible={visible} onRequestClose={onRequestClose} motion="rise" scrimColor={AppColors.promptScrim} swipeToDismiss={!busy}>
      <View style={[styles.overlay, wide ? styles.overlayWide : { paddingBottom: bottom }]}>
        <Backdrop enabled={!busy} onPress={onRequestClose} />
        <View accessibilityViewIsModal style={styles.card}>
          <CustomIcon name={icon} size={29} color={AppColors.controlOnActive} />
          <ThemedText accessibilityRole="header" style={styles.title}>{title}</ThemedText>
          {paragraphs.map(text => (
            <ThemedText key={text} style={styles.body}>{text}</ThemedText>
          ))}
          {children}
          <View style={styles.actions}>
            {secondary && <PromptButton action={secondary} side="left" />}
            <PromptButton action={primary} side={secondary ? 'right' : 'whole'} />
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

function PromptButton({ action, side }: { action: Action; side: 'left' | 'right' | 'whole' }) {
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
        pressed && !disabled && AppPressed,
        disabled && styles.disabled,
      ]}
    >
      <ThemedText numberOfLines={1} style={styles.label}>{action.label}</ThemedText>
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
  title: {
    marginVertical: 4,
    fontFamily: 'DMSans_700Bold',
    fontSize: 32,
    lineHeight: 31,
    letterSpacing: -1.28,
    textAlign: 'center',
    color: AppColors.controlOnActive,
    opacity: 0.75,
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

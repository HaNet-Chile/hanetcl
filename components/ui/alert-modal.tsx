import { KeyboardDismissButton, useKeyboardOverlap } from '@/components/ui/keyboard';
import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { AppColors } from '@/constants/design-tokens';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const OPEN_MS = 120;
const CLOSE_MS = 100;
// A card that rises from the bottom travels farther, so it takes a little longer.
const RISE_OPEN_MS = 220;
const RISE_CLOSE_MS = 160;
const RISE_FROM = 56;
const SCRIM = AppColors.scrim;

type Props = {
  visible: boolean;
  onRequestClose: () => void;
  children: React.ReactNode;
  /** `pop` (alerts) settles from 96 % scale; `rise` (HanetPrompt) comes up from below. */
  motion?: 'pop' | 'rise';
  /** The dimming behind the dialog (the scrim token by default). */
  scrimColor?: string;
};

/**
 * Alert-style dialog layer. The native Modal fade is too slow (about 300 ms),
 * so this draws the dimmed backdrop itself, opens in 120 ms and leaves the way
 * it came: the dialog fades and settles from 96 % scale, and shrinks back out.
 * Children lay out the dialog over a transparent, full-screen area.
 */
export function AlertModal({ visible, onRequestClose, children, motion = 'pop', scrimColor = SCRIM }: Props) {
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  // While closing, the dialog keeps showing what it showed when it was open,
  // even if the screen already cleared the state that drew it.
  const [shown, setShown] = useState(children);
  if (visible && !mounted) setMounted(true);
  if (visible && shown !== children) setShown(children);
  const progress = useSharedValue(0);
  // A dialog with a field stays above the keyboard, with "Bajar teclado" under it.
  const keyboard = useKeyboardOverlap();

  useEffect(() => {
    const rise = motion === 'rise';
    if (visible) {
      // A quick ease-out with a soft landing; the card never overshoots.
      progress.value = withTiming(1, { duration: rise ? RISE_OPEN_MS : OPEN_MS, easing: rise ? Easing.bezier(0.2, 0.9, 0.25, 1) : Easing.out(Easing.cubic) });
    } else {
      progress.value = withTiming(0, { duration: rise ? RISE_CLOSE_MS : CLOSE_MS, easing: rise ? Easing.in(Easing.cubic) : Easing.out(Easing.cubic) }, finished => {
        if (finished) scheduleOnRN(setMounted, false);
      });
    }
  }, [motion, progress, visible]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const dialogStyle = useAnimatedStyle(() => {
    if (reduceMotion) return { opacity: progress.value };
    if (motion === 'rise') return { opacity: Math.min(1, progress.value * 2), transform: [{ translateY: RISE_FROM * (1 - progress.value) }] };
    return { opacity: progress.value, transform: [{ scale: 0.96 + 0.04 * progress.value }] };
  });

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onRequestClose}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }, scrimStyle]} />
      <Animated.View style={[styles.layer, dialogStyle, { paddingBottom: keyboard.overlap }]}>
        <View pointerEvents={visible ? 'box-none' : 'none'} style={styles.layer}>
          {visible ? children : shown}
        </View>
      </Animated.View>
      {visible && keyboard.shown && <KeyboardDismissButton bottom={keyboard.overlap} />}
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: {
    flex: 1,
  },
});

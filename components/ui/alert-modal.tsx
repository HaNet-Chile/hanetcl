import { KeyboardDismissButton, useKeyboardOverlap } from '@/components/ui/keyboard';
import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppColors } from '@/constants/design-tokens';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const OPEN_MS = 120;
const CLOSE_MS = 100;
// A card that rises like an iOS sheet: from below the screen, on a spring
// (Apple's sheet: a touch under critical damping, so it lands with a hint of
// settle but never bounces back), and it leaves down the same path.
const RISE_OPEN = { duration: 560, dampingRatio: 0.86 } as const;
const RISE_CLOSE = { duration: 380, dampingRatio: 1 } as const;
// While it travels it is a little narrower and shorter, and grows into its
// shape as it lands: the morph that makes it read as one object arriving.
const RISE_SCALE_X = 0.9;
const RISE_SCALE_Y = 0.94;
const REDUCED_MS = 160;
const SCRIM = AppColors.scrim;

type Props = {
  visible: boolean;
  onRequestClose: () => void;
  children: React.ReactNode;
  /** `pop` (alerts) settles from 96 % scale; `rise` (HanetPrompt) springs up from below the screen like an iOS sheet. */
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

  const { height } = useWindowDimensions();

  useEffect(() => {
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(setMounted, false);
    };
    if (motion === 'rise' && !reduceMotion) {
      // Springs start from wherever the card is, so reopening mid-exit just turns it around.
      progress.value = visible ? withSpring(1, RISE_OPEN) : withSpring(0, RISE_CLOSE, done);
      return;
    }
    const ms = motion === 'rise' ? REDUCED_MS : visible ? OPEN_MS : CLOSE_MS;
    progress.value = withTiming(visible ? 1 : 0, { duration: ms, easing: Easing.out(Easing.cubic) }, visible ? undefined : done);
  }, [motion, progress, reduceMotion, visible]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, progress.value)) }));
  const dialogStyle = useAnimatedStyle(() => {
    // Reduced motion: a plain cross-fade, nothing travels.
    if (reduceMotion) return { opacity: progress.value };
    if (motion === 'rise') {
      const p = progress.value;
      return {
        transform: [
          { translateY: height * (1 - p) },
          { scaleX: interpolate(p, [0, 1], [RISE_SCALE_X, 1]) },
          { scaleY: interpolate(p, [0, 1], [RISE_SCALE_Y, 1]) },
        ],
      };
    }
    return { opacity: progress.value, transform: [{ scale: 0.96 + 0.04 * progress.value }] };
  });

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onRequestClose}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }, scrimStyle]} />
      <Animated.View style={[styles.layer, motion === 'rise' && styles.fromBottom, dialogStyle, { paddingBottom: keyboard.overlap }]}>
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
  // The rising card grows from its bottom edge, where it comes from.
  fromBottom: {
    transformOrigin: 'bottom',
  },
});

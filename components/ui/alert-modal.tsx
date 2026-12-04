import { KeyboardDismissButton, useKeyboardOverlap } from '@/components/ui/keyboard';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppColors } from '@/constants/design-tokens';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { project, rubberband, SPRING_MOMENTUM } from '@/constants/motion';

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
// Thrown or pulled this far down (a fifth of the screen), it goes away.
const DISMISS_SHARE = 0.2;

/**
 * Whether the dialog has landed and can be dismissed by the person
 * (dragging it down or tapping outside). False while it is still coming in.
 */
const SettledContext = createContext(false);
export function useAlertModalSettled() {
  return useContext(SettledContext);
}
const SCRIM = AppColors.scrim;

type Props = {
  visible: boolean;
  onRequestClose: () => void;
  children: React.ReactNode;
  /** `pop` (alerts) settles from 96 % scale; `rise` (HanetPrompt) springs up from below the screen like an iOS sheet. */
  motion?: 'pop' | 'rise';
  /** The dimming behind the dialog (the scrim token by default). */
  scrimColor?: string;
  /**
   * `rise` only: the card can be dragged down to dismiss it, once it has
   * landed (never during the entrance). Leave off while an action is running.
   */
  swipeToDismiss?: boolean;
};

/**
 * Alert-style dialog layer. The native Modal fade is too slow (about 300 ms),
 * so this draws the dimmed backdrop itself, opens in 120 ms and leaves the way
 * it came: the dialog fades and settles from 96 % scale, and shrinks back out.
 * Children lay out the dialog over a transparent, full-screen area.
 */
export function AlertModal({ visible, onRequestClose, children, motion = 'pop', scrimColor = SCRIM, swipeToDismiss = false }: Props) {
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

  // The finger's pull, on top of where the entrance put the card.
  const drag = useSharedValue(0);
  // Set when a throw already started the exit, so closing doesn't restart it.
  const thrown = useSharedValue(false);
  const [settled, setSettled] = useState(false);
  if (!visible && settled) setSettled(false);

  useEffect(() => {
    const done = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(setMounted, false);
    };
    const landed = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(setSettled, true);
    };
    if (visible) {
      drag.set(0);
      thrown.set(false);
    } else if (thrown.get()) {
      // A throw is already carrying the card out at the finger's speed.
      return;
    }
    if (motion === 'rise' && !reduceMotion) {
      // Springs start from wherever the card is, so reopening mid-exit just turns it around.
      progress.set(visible ? withSpring(1, RISE_OPEN, landed) : withSpring(0, RISE_CLOSE, done));
      return;
    }
    const ms = motion === 'rise' ? REDUCED_MS : visible ? OPEN_MS : CLOSE_MS;
    progress.set(withTiming(visible ? 1 : 0, { duration: ms, easing: Easing.out(Easing.cubic) }, visible ? landed : done));
  }, [drag, motion, progress, reduceMotion, thrown, visible]);

  const dismiss = Gesture.Pan()
    .enabled(motion === 'rise' && swipeToDismiss && settled && visible)
    .activeOffsetY([-8, 8])
    .failOffsetX([-24, 24])
    .onUpdate(event => {
      if (thrown.get()) return;
      const y = event.translationY;
      // Down follows the finger 1:1; up resists, there is nothing above.
      drag.set(y >= 0 ? y : rubberband(y, height));
    })
    .onEnd(event => {
      if (thrown.get()) return;
      const resting = drag.get() + project(event.velocityY);
      if (resting > height * DISMISS_SHARE && event.velocityY > -200) {
        // Hand the pull over to the exit spring, so it carries on at the finger's speed.
        thrown.set(true);
        progress.set(Math.max(0, 1 - drag.get() / height));
        drag.set(0);
        progress.set(withSpring(0, { ...RISE_CLOSE, velocity: -Math.max(event.velocityY, 0) / height }, finished => {
          if (finished) scheduleOnRN(setMounted, false);
        }));
        scheduleOnRN(onRequestClose);
        return;
      }
      drag.set(withSpring(0, { ...SPRING_MOMENTUM, velocity: event.velocityY }));
    });

  // The dimming lightens as the card is pulled down.
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, progress.get())) * interpolate(drag.get(), [0, height * 0.6], [1, 0], 'clamp'),
  }));
  const dialogStyle = useAnimatedStyle(() => {
    // Reduced motion: a plain cross-fade, nothing travels (dragging still moves it).
    if (reduceMotion) return { opacity: progress.get(), transform: [{ translateY: drag.get() }] };
    if (motion === 'rise') {
      const p = progress.get();
      return {
        transform: [
          { translateY: height * (1 - p) + drag.get() },
          { scaleX: interpolate(p, [0, 1], [RISE_SCALE_X, 1]) },
          { scaleY: interpolate(p, [0, 1], [RISE_SCALE_Y, 1]) },
        ],
      };
    }
    return { opacity: progress.get(), transform: [{ scale: 0.96 + 0.04 * progress.get() }] };
  });

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onRequestClose}>
      {/* A Modal is its own window on Android: gestures need their own root inside it. */}
      <GestureHandlerRootView style={styles.layer}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }, scrimStyle]} />
        <GestureDetector gesture={dismiss}>
          <Animated.View style={[styles.layer, motion === 'rise' && styles.fromBottom, dialogStyle, { paddingBottom: keyboard.overlap }]}>
            <View pointerEvents={visible ? 'box-none' : 'none'} style={styles.layer}>
              <SettledContext.Provider value={settled && visible}>
                {visible ? children : shown}
              </SettledContext.Provider>
            </View>
          </Animated.View>
        </GestureDetector>
        {visible && keyboard.shown && <KeyboardDismissButton bottom={keyboard.overlap} />}
      </GestureHandlerRootView>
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

import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, StyleSheet, View, type ColorValue } from 'react-native';
import Animated, { withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { EASE_OUT_CUBIC, SPRING_SMOOTH } from '@/constants/motion';

/**
 * Liquid Glass (iOS 26 and later). Everywhere else (Android, the web, older
 * iPhones) each piece keeps its solid surface, so nothing here changes them.
 *
 * Glass is for the controls that float over the content (arrows, a search
 * pill, a close button, a selection), never for the content itself, and it
 * never sits on more glass.
 */
export const LIQUID_GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** A glass view that Reanimated can move (the selection drop of a strip or a segmented control). */
export const AnimatedGlassView = Animated.createAnimatedComponent(GlassView);

/**
 * Press feedback for a glass control: it only presses in. Glass that changes
 * opacity can come back blank, so there is no dip.
 */
export const GlassPressed = { transform: [{ scale: 0.95 }] } as const;

/** A control drawn by `GlassFill` leaves its own fill off. */
export const glassClear = { backgroundColor: 'transparent' } as const;

type FillProps = {
  /** The control's corner radius. A pill passes half its height (UIKit does not clamp it). */
  radius: number;
  tintColor?: ColorValue;
};

/**
 * The glass of a control, under its icon or text. The control keeps its own
 * shape and adds `glassClear` on iOS 26; elsewhere this draws nothing and the
 * control keeps its fill.
 */
export function GlassFill({ radius, tintColor }: FillProps) {
  if (!LIQUID_GLASS) return null;
  return (
    <GlassView
      pointerEvents="none"
      glassEffectStyle="regular"
      colorScheme="dark"
      tintColor={tintColor}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}

/**
 * The selection drop swells a little as it leaves and settles when it lands,
 * the way iOS lifts a glass selection while it moves.
 */
export function liftGlass(lift: SharedValue<number>, to = 1.12) {
  lift.set(withSequence(withTiming(to, { duration: 120, easing: EASE_OUT_CUBIC }), withSpring(1, SPRING_SMOOTH)));
}

/* ------------------------------------------------------------------ */
/* Glass on the pieces (2026-12-05)                                     */
/* ------------------------------------------------------------------ */

// Besides the floating controls, the real glass of iOS 26 also dresses some
// pieces that keep their color (Home tiles, big buttons, Espacios, ...).
// muxp, 2026-12-05: "con el liquid real se ve mejor"; it is an iOS thing
// (Android may get Material Expressive later). It is on by default on an
// iPhone that has it and can be turned off in Configuraciones → Apariencia,
// only on that phone. Everywhere else the pieces stay solid.
const PIECE_GLASS_KEY = 'hanet.softGlass';
let pieceGlass = true;
let pieceGlassLoaded = false;
const listeners = new Set<() => void>();

function loadPieceGlass() {
  if (pieceGlassLoaded) return;
  pieceGlassLoaded = true;
  AsyncStorage.getItem(PIECE_GLASS_KEY)
    .then(value => {
      if (value === 'off') {
        pieceGlass = false;
        listeners.forEach(listener => listener());
      }
    })
    .catch(() => {});
}

/** Turns the glass of the pieces on or off on this phone. */
export function setPieceGlass(on: boolean) {
  pieceGlass = on;
  listeners.forEach(listener => listener());
  AsyncStorage.setItem(PIECE_GLASS_KEY, on ? 'native' : 'off').catch(() => {});
}

/** Whether this phone draws the pieces in glass (always false without iOS 26). */
export function usePieceGlass() {
  loadPieceGlass();
  const on = React.useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => pieceGlass,
    () => pieceGlass,
  );
  return LIQUID_GLASS && on;
}

/**
 * For a piece that can turn to glass: with it on, the piece leaves its own
 * fill off (the glass carries its color) and only presses in, because glass
 * that changes opacity comes back blank.
 */
export function useNativeGlassPiece() {
  const native = usePieceGlass();
  return {
    native,
    clear: native ? glassClear : null,
    pressed: native ? GlassPressed : null,
  };
}

type BackdropProps = {
  /** The piece's corner radius (a pill passes half its height). */
  radius: number;
  /** The piece's own fill, which the glass takes as its tint. */
  color: string;
};

/**
 * The glass under a piece, tinted with its color. It goes first inside the
 * piece (under the content), which adds `clear` from `useNativeGlassPiece`.
 * Never under an opacity animation.
 */
export function GlassBackdrop({ radius, color }: BackdropProps) {
  const on = usePieceGlass();
  if (!on) return null;
  return (
    <GlassView
      pointerEvents="none"
      glassEffectStyle="regular"
      colorScheme="dark"
      tintColor={color}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}

type GlassBoxProps = React.ComponentProps<typeof View> & BackdropProps;

/** A small block (an icon square, a status pill) that turns to glass with its own color. */
export function GlassBox({ radius, color, style, children, ...rest }: GlassBoxProps) {
  const { clear } = useNativeGlassPiece();
  return (
    <View {...rest} style={[style, clear]}>
      <GlassBackdrop radius={radius} color={color} />
      {children}
    </View>
  );
}

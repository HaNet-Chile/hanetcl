import { Platform, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { makeMutable, withSpring } from 'react-native-reanimated';

// The floating bar shrinks while a page scrolls down and comes back when it
// scrolls up (muxp 2026-11-29, the idea of expo-glass-tabs). 0 = full,
// 1 = small: the bar scales down a little and the lit tab drops its label.
// Every page with the bar opts in: a plain ScrollView or FlatList spreads
// `tabBarScrollProps`; a list that already has a Reanimated scroll handler
// calls `tabBarScrollStep` from it (Inicio, components/notifications/pull-down.ts).
// The bar comes back on its own on every new screen, near the top and at
// the end of a page (the rubber band there flips the direction).

/** Read by components/AppTabBar.tsx. */
export const tabBarMinimized = makeMutable(0);
// Shared with the UI thread, so both kinds of handler move the same bar.
const target = makeMutable(0);
const anchor = makeMutable(0);

// Critically damped: the direction flips mid-way constantly, and a spring
// keeps its speed when it is retargeted.
const SPRING = { duration: 380, dampingRatio: 1 };
// Points of travel in one direction before the bar reacts.
const THRESHOLD = 10;
// Near the top the bar is always full.
const TOP = 48;

export function setTabBarMinimized(next: number) {
  'worklet';
  if (target.value === next) return;
  target.value = next;
  tabBarMinimized.value = withSpring(next, SPRING);
}

/** A new screen starts with the bar full. */
export function resetTabBarMinimized() {
  anchor.value = 0;
  setTabBarMinimized(0);
}

/** One scroll event: the offset and how far the page can scroll. Runs on either thread. */
export function tabBarScrollStep(y: number, end: number) {
  'worklet';
  if (Platform.OS === 'web') return;
  if (y <= TOP) {
    anchor.value = y;
    setTabBarMinimized(0);
    return;
  }
  // The rubber band past the end scrolls back up by itself: ignore it.
  if (y >= end) {
    anchor.value = Math.min(anchor.value, end);
    return;
  }
  const travel = y - anchor.value;
  if (Math.abs(travel) < THRESHOLD) return;
  setTabBarMinimized(travel > 0 ? 1 : 0);
  anchor.value = y;
}

function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
  const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
  tabBarScrollStep(contentOffset.y, contentSize.height - layoutMeasurement.height);
}

/**
 * On a page's ScrollView or FlatList. The web scrolls the document, not the
 * view, so there the bar stays as it is.
 */
export const tabBarScrollProps = Platform.OS === 'web' ? {} : { onScroll, scrollEventThrottle: 16 };

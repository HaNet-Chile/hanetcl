import { Platform, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { makeMutable, withSpring } from 'react-native-reanimated';

// The floating bar shrinks while a page scrolls down and comes back when it
// scrolls up (muxp 2026-11-29, the idea of expo-glass-tabs). 0 = full,
// 1 = small: the bar scales down a little and the lit tab drops its label.
// A screen opts in by spreading `tabBarScrollProps` on its ScrollView; the
// bar comes back on its own on every new screen, near the top and at the
// end of a page (the rubber band there flips the direction).

/** Read by components/AppTabBar.tsx. */
export const tabBarMinimized = makeMutable(0);

// Critically damped: the direction flips mid-way constantly, and a spring
// keeps its speed when it is retargeted.
const SPRING = { duration: 380, dampingRatio: 1 };
// Points of travel in one direction before the bar reacts.
const THRESHOLD = 10;
// Near the top the bar is always full.
const TOP = 48;

let target = 0;
let anchor = 0;

export function setTabBarMinimized(next: 0 | 1) {
  if (target === next) return;
  target = next;
  tabBarMinimized.value = withSpring(next, SPRING);
}

/** A new screen starts with the bar full. */
export function resetTabBarMinimized() {
  anchor = 0;
  setTabBarMinimized(0);
}

function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
  const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
  const y = contentOffset.y;
  const end = contentSize.height - layoutMeasurement.height;
  if (y <= TOP) {
    anchor = y;
    setTabBarMinimized(0);
    return;
  }
  // The rubber band past the end scrolls back up by itself: ignore it.
  if (y >= end) {
    anchor = Math.min(anchor, end);
    return;
  }
  const travel = y - anchor;
  if (Math.abs(travel) < THRESHOLD) return;
  setTabBarMinimized(travel > 0 ? 1 : 0);
  anchor = y;
}

/**
 * On a page's ScrollView. The web scrolls the document, not the view, so
 * there the bar stays as it is.
 */
export const tabBarScrollProps = Platform.OS === 'web' ? {} : { onScroll, scrollEventThrottle: 16 };

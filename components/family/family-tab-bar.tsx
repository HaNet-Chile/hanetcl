import { ThemedText } from '@/components/themed-text';
import { GlassPressed, LIQUID_GLASS, liftGlass } from '@/components/ui/liquid-glass';
import { AppColors, AppTheme } from '@/constants/design-tokens';
import { SPRING_SMOOTH } from '@/constants/motion';
import { t } from '@/i18n';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

const BAR_HEIGHT = 62;
const DROP_INSET = 4;

// HaNet Familias' own bottom bar (muxp 2026-11-29): the floating tab bar of
// iOS 26. A Liquid Glass capsule with every section in sight, the selection a
// lighter drop that slides between tabs, and the student switcher apart in its
// own glass circle at the right (where iOS puts search). One tap on it opens
// the list, two taps in a row jump to the next student. No HaNet logo in the
// middle, unlike the student's GlobalTabBar. Without Liquid Glass (Android,
// the web, older iPhones) the same shapes use a blur or the surface.
// Like the native bar, the drop can be dragged: it swells under the finger,
// follows it across the tabs (a tick on each) and opens the one it is let go on.

export type FamilyTab = 'home' | 'calendar' | 'grades' | 'notices';

type IconName = keyof typeof Ionicons.glyphMap;

const TABS: { tab: FamilyTab; icon: IconName; iconOn: IconName }[] = [
  { tab: 'home', icon: 'home-outline', iconOn: 'home' },
  { tab: 'calendar', icon: 'calendar-outline', iconOn: 'calendar' },
  { tab: 'grades', icon: 'school-outline', iconOn: 'school' },
  { tab: 'notices', icon: 'megaphone-outline', iconOn: 'megaphone' },
];

// Two taps closer than this are a double tap; one tap waits this long to open the list.
const DOUBLE_TAP_MS = 260;

function tabLabel(tab: FamilyTab) {
  switch (tab) {
    case 'home': return t('components.familyTabBar.inicio');
    case 'calendar': return t('components.familyTabBar.calendar');
    case 'grades': return t('components.familyTabBar.notas');
    case 'notices': return t('components.familyTabBar.avisos');
  }
}

function tap() {
  if (Platform.OS !== 'web') void Haptics.selectionAsync();
}

type Props = {
  tab: FamilyTab;
  onTab: (tab: FamilyTab) => void;
  /** Initial of the student in sight, drawn on the switcher. */
  studentInitial: string;
  studentName: string;
  /** More than one student: a double tap moves to the next. */
  canCycle: boolean;
  onOpenStudents: () => void;
  onNextStudent: () => void;
};

export function FamilyTabBar({ tab, onTab, studentInitial, studentName, canCycle, onOpenStudents, onNextStudent }: Props) {
  const insets = useSafeAreaInsets();
  const lastTap = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);

  const pressSwitcher = () => {
    const now = Date.now();
    if (canCycle && now - lastTap.current < DOUBLE_TAP_MS) {
      if (pending.current) clearTimeout(pending.current);
      pending.current = null;
      lastTap.current = 0;
      if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onNextStudent();
      return;
    }
    lastTap.current = now;
    if (!canCycle) {
      tap();
      onOpenStudents();
      return;
    }
    pending.current = setTimeout(() => {
      pending.current = null;
      tap();
      onOpenStudents();
    }, DOUBLE_TAP_MS);
  };

  const reduceMotion = useReducedMotion();
  const index = Math.max(0, TABS.findIndex(item => item.tab === tab));
  const [rowWidth, setRowWidth] = useState(0);
  const tabWidth = Math.max(0, rowWidth - DROP_INSET * 2) / TABS.length;
  const dropX = useSharedValue(0);
  const lift = useSharedValue(1);
  const placed = useRef(false);
  const width = useSharedValue(0);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? index;

  useEffect(() => {
    if (!tabWidth) return;
    const to = index * tabWidth;
    if (!placed.current || reduceMotion) {
      dropX.set(reduceMotion && placed.current ? withTiming(to, { duration: 120 }) : to);
      placed.current = true;
      return;
    }
    dropX.set(withSpring(to, SPRING_SMOOTH));
    liftGlass(lift, 1.08);
  }, [dropX, index, lift, reduceMotion, tabWidth]);

  const dropStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dropX.get() }, { scale: lift.get() }],
  }));

  const onRow = (event: LayoutChangeEvent) => {
    setRowWidth(event.nativeEvent.layout.width);
    width.set(Math.max(0, event.nativeEvent.layout.width - DROP_INSET * 2) / TABS.length);
  };

  // The tab under the finger while dragging (-1: none), so each new one ticks once.
  const hovered = useSharedValue(-1);
  const hoverTab = (next: number, moved: boolean) => {
    if (moved) tap();
    setHover(next);
  };
  const commit = (next: number) => {
    setHover(null);
    const item = TABS[next];
    if (item && item.tab !== tab) { tap(); onTab(item.tab); }
  };

  const drag = useMemo(() => Gesture.Pan()
    .minDistance(6)
    .onStart((event) => {
      const w = width.get();
      if (!w) return;
      lift.set(withSpring(1.15, SPRING_SMOOTH));
      const x = Math.min(Math.max(event.x - DROP_INSET - w / 2, 0), (TABS.length - 1) * w);
      dropX.set(x);
      hovered.set(Math.round(x / w));
      scheduleOnRN(hoverTab, Math.round(x / w), false);
    })
    .onUpdate((event) => {
      const w = width.get();
      if (!w) return;
      const x = Math.min(Math.max(event.x - DROP_INSET - w / 2, 0), (TABS.length - 1) * w);
      dropX.set(x);
      const next = Math.round(x / w);
      if (next !== hovered.get()) {
        hovered.set(next);
        scheduleOnRN(hoverTab, next, true);
      }
    })
    .onEnd(() => {
      const w = width.get();
      if (!w) return;
      const next = Math.round(dropX.get() / w);
      dropX.set(withSpring(next * w, SPRING_SMOOTH));
      lift.set(withSpring(1, SPRING_SMOOTH));
      scheduleOnRN(commit, next);
    })
    .onFinalize((_event, success) => {
      hovered.set(-1);
      if (!success) scheduleOnRN(setHover, null);
      lift.set(withSpring(1, SPRING_SMOOTH));
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [tab, onTab]);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 4 }]}>
      <View style={styles.inner}>
        <View style={[styles.capsule, styles.bar]}>
          <Surface radius={BAR_HEIGHT / 2} />
          <GestureDetector gesture={drag}>
          <View accessibilityRole="tablist" style={styles.row} onLayout={onRow}>
            {tabWidth > 0 && (
              <Animated.View pointerEvents="none" style={[styles.drop, { width: tabWidth }, dropStyle]} />
            )}
            {TABS.map((item, position) => {
              const selected = item.tab === tab;
              const lit = position === shown;
              return (
                <Pressable
                  key={item.tab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={tabLabel(item.tab)}
                  onPress={() => { if (!selected) { tap(); onTab(item.tab); } }}
                  style={({ pressed }) => [styles.item, pressed && GlassPressed]}
                >
                  <Ionicons name={lit ? item.iconOn : item.icon} size={22} color={lit ? AppColors.textPrimary : AppColors.textSecondary} />
                  <ThemedText numberOfLines={1} style={[styles.label, lit && styles.labelOn]}>{tabLabel(item.tab)}</ThemedText>
                </Pressable>
              );
            })}
          </View>
          </GestureDetector>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('components.familyTabBar.cambiarDeEstudianteAhoraName', { name: studentName })}
          accessibilityHint={canCycle ? t('components.familyTabBar.tocaDosVecesParaPasar') : undefined}
          onPress={pressSwitcher}
          style={({ pressed }) => [styles.capsule, styles.switcherButton, pressed && GlassPressed]}
        >
          <Surface radius={BAR_HEIGHT / 2} />
          <View style={styles.switcher}>
            <ThemedText style={styles.initial}>{studentInitial}</ThemedText>
            <View style={styles.swap}>
              <Ionicons name="swap-horizontal" size={10} color={AppColors.controlOnActive} />
            </View>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

// The material of a floating piece: Liquid Glass on iOS 26, a blur on older
// iPhones, the surface elsewhere.
function Surface({ radius }: { radius: number }) {
  if (LIQUID_GLASS) {
    return <GlassView pointerEvents="none" glassEffectStyle="regular" colorScheme={AppTheme.scheme} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />;
  }
  if (Platform.OS === 'ios') {
    return <BlurView pointerEvents="none" tint={AppTheme.chromeTint} intensity={90} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]} />;
  }
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.solid, { borderRadius: radius }]} />;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', maxWidth: 460, paddingHorizontal: 16 },
  capsule: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    borderCurve: 'continuous',
    borderWidth: LIQUID_GLASS ? 0 : StyleSheet.hairlineWidth,
    borderColor: AppColors.glassBorder,
    boxShadow: AppTheme.floatShadow,
  },
  bar: { flex: 1 },
  solid: { backgroundColor: AppColors.surface },
  row: { flex: 1, flexDirection: 'row', alignItems: 'stretch', padding: DROP_INSET },
  // The selection: a lighter drop under the tab, not more glass on the glass.
  drop: {
    position: 'absolute',
    top: DROP_INSET,
    bottom: DROP_INSET,
    left: DROP_INSET,
    borderRadius: (BAR_HEIGHT - DROP_INSET * 2) / 2,
    borderCurve: 'continuous',
    backgroundColor: AppColors.glassBorder,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 },
  label: { fontFamily: 'DMSans_500Medium', fontSize: 10, lineHeight: 13, color: AppColors.textSecondary },
  labelOn: { color: AppColors.textPrimary, fontFamily: 'DMSans_700Bold' },
  switcherButton: { width: BAR_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  switcher: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.controlActive },
  initial: { fontFamily: 'DMSans_700Bold', fontSize: 13, lineHeight: 16, color: AppColors.controlOnActive },
  swap: {
    position: 'absolute',
    right: -5,
    bottom: -3,
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AppColors.controlActive,
    borderWidth: 1.5,
    borderColor: AppColors.canvas,
  },
});

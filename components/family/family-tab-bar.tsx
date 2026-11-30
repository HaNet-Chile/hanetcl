import { ThemedText } from '@/components/themed-text';
import { AppColors } from '@/constants/design-tokens';
import { t } from '@/i18n';
import { Ionicons } from '@expo/vector-icons';
import { GlassTabBar, GlassTabButton, type GlassTabItem } from 'expo-glass-tabs';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

// HaNet Familias' own bottom bar (muxp 2026-11-29): expo-glass-tabs
// (github.com/davidmokos/expo-glass-tabs, chosen by muxp), the floating Liquid
// Glass pill of iOS 26. Every section in sight, a highlight that slides
// between tabs, finger scrubbing with a tick on each tab (it opens the one it
// is let go on), and the bar drops its labels while the page scrolls down
// (`useMinimizeOnScroll` in app/family.tsx, inside `TabBarMinimizeProvider`).
// The last item is the student: one tap opens the list, two taps in a row
// jump to the next one; the highlight goes back to the section in sight.
// No HaNet logo in the middle, unlike the student's GlobalTabBar. Without
// Liquid Glass (Android, the web, older iPhones) the pill is solid.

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

// Read only from the press handlers.
function clockMs() {
  return Date.now();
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
  const lastTap = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped after the switcher is chosen: remounting the section's button sends
  // the bar's highlight back to it.
  const [bounce, setBounce] = useState(0);

  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);

  const pressSwitcher = () => {
    setBounce(value => value + 1);
    const now = clockMs();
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
      onOpenStudents();
      return;
    }
    pending.current = setTimeout(() => {
      pending.current = null;
      onOpenStudents();
    }, DOUBLE_TAP_MS);
  };

  const select = (index: number) => {
    const item = TABS[index];
    if (!item) { pressSwitcher(); return; }
    if (item.tab !== tab) { tap(); onTab(item.tab); }
  };

  const items: GlassTabItem[] = TABS.map(item => ({
    name: item.tab,
    label: tabLabel(item.tab),
    renderIcon: ({ tint, size }) => (
      <Ionicons name={tint === AppColors.textPrimary ? item.iconOn : item.icon} size={size + 1} color={tint} />
    ),
  }));
  const student: GlassTabItem = {
    name: 'student',
    label: t('components.familyTabBar.estudiante'),
    renderIcon: () => (
      <View style={styles.switcher}>
        <ThemedText style={styles.initial}>{studentInitial}</ThemedText>
        <View style={styles.swap}>
          <Ionicons name="swap-horizontal" size={9} color={AppColors.controlOnActive} />
        </View>
      </View>
    ),
  };

  return (
    <GlassTabBar
      onIndexSelected={select}
      theme={{
        activeTint: AppColors.textPrimary,
        inactiveTint: AppColors.textSecondary,
        highlight: AppColors.glassBorder,
        glassTint: AppColors.glassFill,
        solidFallback: AppColors.surface,
      }}
    >
      {items.map((item, index) => (
        <GlassTabButton
          key={item.name === tab ? `${item.name}-${bounce}` : item.name}
          item={item}
          index={index}
          isFocused={item.name === tab}
          accessibilityRole="tab"
          accessibilityState={{ selected: item.name === tab }}
          accessibilityLabel={item.label}
          onPress={() => select(index)}
        />
      ))}
      <GlassTabButton
        item={student}
        index={TABS.length}
        isFocused={false}
        accessibilityRole="button"
        accessibilityLabel={t('components.familyTabBar.cambiarDeEstudianteAhoraName', { name: studentName })}
        accessibilityHint={canCycle ? t('components.familyTabBar.tocaDosVecesParaPasar') : undefined}
        onPress={pressSwitcher}
      />
    </GlassTabBar>
  );
}

const styles = StyleSheet.create({
  switcher: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.controlActive },
  initial: { fontFamily: 'DMSans_700Bold', fontSize: 11, lineHeight: 14, color: AppColors.controlOnActive },
  swap: {
    position: 'absolute',
    right: -5,
    bottom: -3,
    width: 13,
    height: 13,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AppColors.controlActive,
    borderWidth: 1.5,
    borderColor: AppColors.canvas,
  },
});

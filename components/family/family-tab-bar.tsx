import { ThemedText } from '@/components/themed-text';
import { AppColors, AppSpacing, AppTheme, AppTouch } from '@/constants/design-tokens';
import { t } from '@/i18n';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// HaNet Familias' own bottom bar (muxp 2026-11-29): a plain iOS-style tab
// bar, every section in sight and no HaNet logo in the middle, like the
// student's GlobalTabBar has. The last button switches the student: one tap
// opens the list, two taps in a row jump to the next one.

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

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, AppSpacing.sm) }]}>
      {Platform.OS === 'ios'
        ? <BlurView tint={AppTheme.chromeTint} intensity={90} style={StyleSheet.absoluteFill} />
        : <View style={[StyleSheet.absoluteFill, styles.solid]} />}
      <View style={styles.hairline} />
      <View accessibilityRole="tablist" style={styles.row}>
        {TABS.map(item => {
          const selected = item.tab === tab;
          return (
            <Pressable
              key={item.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={tabLabel(item.tab)}
              onPress={() => { if (!selected) { tap(); onTab(item.tab); } }}
              style={styles.item}
            >
              <Ionicons name={selected ? item.iconOn : item.icon} size={24} color={selected ? AppColors.textPrimary : AppColors.textSecondary} />
              <ThemedText style={[styles.label, selected && styles.labelOn]}>{tabLabel(item.tab)}</ThemedText>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('components.familyTabBar.cambiarDeEstudianteAhoraName', { name: studentName })}
          accessibilityHint={canCycle ? t('components.familyTabBar.tocaDosVecesParaPasar') : undefined}
          onPress={pressSwitcher}
          style={styles.item}
        >
          <View style={styles.switcher}>
            <ThemedText style={styles.initial}>{studentInitial}</ThemedText>
            <View style={styles.swap}>
              <Ionicons name="swap-horizontal" size={10} color={AppColors.controlOnActive} />
            </View>
          </View>
          <ThemedText numberOfLines={1} style={styles.label}>{t('components.familyTabBar.estudiante')}</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  solid: { backgroundColor: AppColors.surface },
  hairline: { height: StyleSheet.hairlineWidth, backgroundColor: AppColors.separator },
  row: { flexDirection: 'row', width: '100%', maxWidth: 560, alignSelf: 'center', paddingTop: 6 },
  item: { flex: 1, minHeight: AppTouch.minimum + 4, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontFamily: 'DMSans_500Medium', fontSize: 10, lineHeight: 13, color: AppColors.textSecondary },
  labelOn: { color: AppColors.textPrimary, fontFamily: 'DMSans_700Bold' },
  switcher: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.controlActive },
  initial: { fontFamily: 'DMSans_700Bold', fontSize: 12, lineHeight: 15, color: AppColors.controlOnActive },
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

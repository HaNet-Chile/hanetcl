import { AchievementBadge } from '@/components/achievements/achievement-badge';
import { ThemedText } from '@/components/themed-text';
import { FrostedScreen, withTopInset } from '@/components/ui/frosted-screen';
import { PageHeader } from '@/components/ui/page-header';
import { useWide, widePageStyle } from '@/components/ui/wide-page';
import { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES } from '@/constants/achievements';
import { AppColors, AppDisplay, AppPressed, AppRadii, AppSpacing, AppType } from '@/constants/design-tokens';
import { t } from '@/i18n';
import { currentStreak, earnedDate, progressLabel, progressOf, unseenAchievements, useAchievements } from '@/services/achievements';
import { tabBarScrollProps } from '@/services/tab-bar-minimize';
import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Logros: every badge of the catalog by category, earned ones in color and
// the rest as outlines with how far along they are. Tapping one opens it big
// (app/achievements/detail.tsx). Up top, the streak that is running.

export default function AchievementsScreen() {
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const router = useRouter();
  const state = useAchievements();

  const streak = state ? currentStreak(state) : 0;
  const earnedCount = state ? Object.keys(state.earned).length : 0;
  const fresh = new Set(state ? unseenAchievements(state) : []);

  return (
    <FrostedScreen style={styles.screen}>
      <ScrollView {...tabBarScrollProps} contentContainerStyle={withTopInset([styles.page, widePageStyle(wide, 'reading')], insets.top)} showsVerticalScrollIndicator={false}>
        <PageHeader
          eyebrow="HaNet ID"
          title={t('achievements.logros')}
          intro={t('achievements.loQueVasLogrando', { earned: earnedCount, total: ACHIEVEMENTS.length })}
        />

        {!state ? (
          <ActivityIndicator color={AppColors.textSecondary} style={styles.loading} />
        ) : (
          <>
            <View style={styles.streakCard} accessible accessibilityLabel={t('achievements.rachaDeCountDias', { count: streak })}>
              <View style={styles.streakCopy}>
                <ThemedText style={styles.streakEyebrow}>{t('achievements.tuRacha')}</ThemedText>
                <ThemedText style={styles.streakNumber}>{streak}</ThemedText>
                <ThemedText style={styles.streakUnit}>{t('achievements.diasSeguidos', { count: streak })}</ThemedText>
              </View>
              <View style={styles.streakSide}>
                <ThemedText style={styles.streakBest}>{t('achievements.mejorRachaCount', { count: Math.max(state.bestStreak, streak) })}</ThemedText>
                <ThemedText style={styles.streakNote}>{t('achievements.losSabadosYDomingosNo')}</ThemedText>
              </View>
            </View>

            {ACHIEVEMENT_CATEGORIES.map(category => {
              const items = ACHIEVEMENTS.filter(achievement => achievement.category === category.id);
              const earned = items.filter(achievement => state.earned[achievement.id]).length;
              return (
                <View key={category.id} style={styles.section}>
                  <View style={styles.sectionHead}>
                    <ThemedText accessibilityRole="header" style={styles.sectionTitle}>{category.title}</ThemedText>
                    <ThemedText style={styles.sectionCount}>{earned}/{items.length}</ThemedText>
                  </View>
                  <ThemedText style={styles.sectionIntro}>{category.intro}</ThemedText>
                  <View style={styles.grid}>
                    {items.map(achievement => {
                      const earnedAt = state.earned[achievement.id];
                      const progress = progressOf(state, achievement);
                      return (
                        <Pressable
                          key={achievement.id}
                          accessibilityRole="button"
                          accessibilityLabel={earnedAt
                            ? t('achievements.titleGanadoElDate', { title: achievement.title, date: earnedDate(earnedAt) })
                            : t('achievements.titleBloqueadoProgress', { title: achievement.title, progress: progressLabel(state, achievement) })}
                          onPress={() => router.push({ pathname: '/achievements/detail', params: { id: achievement.id } })}
                          style={({ pressed }) => [styles.cell, pressed && AppPressed]}
                        >
                          <View>
                            <AchievementBadge achievement={achievement} earned={!!earnedAt} size={92} />
                            {fresh.has(achievement.id) && <View style={styles.newDot} />}
                          </View>
                          <ThemedText numberOfLines={2} style={[styles.cellTitle, !earnedAt && styles.cellTitleLocked]}>{achievement.title}</ThemedText>
                          {earnedAt ? (
                            <ThemedText numberOfLines={1} style={styles.cellCaption}>
                              {fresh.has(achievement.id) ? t('achievements.nuevo') : new Date(earnedAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}
                            </ThemedText>
                          ) : achievement.goal > 1 ? (
                            <>
                              <ThemedText numberOfLines={1} style={styles.cellCaption}>{progressLabel(state, achievement)}</ThemedText>
                              <View style={styles.track}>
                                <View style={[styles.fill, { width: `${Math.max(progress.ratio * 100, progress.value ? 6 : 0)}%` }]} />
                              </View>
                            </>
                          ) : (
                            <ThemedText numberOfLines={1} style={styles.cellCaption}>{t('achievements.porGanar')}</ThemedText>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}

            <ThemedText style={styles.footnote}>
              {t('achievements.porAhoraTusLogrosSe')}
            </ThemedText>
          </>
        )}
      </ScrollView>
    </FrostedScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AppColors.canvas },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: AppSpacing.lg, paddingBottom: 150, gap: AppSpacing.xl },
  loading: { marginTop: AppSpacing.xxl },

  streakCard: { flexDirection: 'row', alignItems: 'flex-end', gap: AppSpacing.lg, padding: AppSpacing.xl, borderRadius: 30, borderCurve: 'continuous', backgroundColor: AppColors.surface },
  streakCopy: { flex: 1 },
  streakEyebrow: { ...AppType.caption, color: AppColors.textSecondary },
  streakNumber: { ...AppDisplay.number, fontSize: 72, lineHeight: 76, color: AppColors.accent },
  streakUnit: { ...AppType.headline, color: AppColors.textPrimary },
  streakSide: { flex: 1, gap: AppSpacing.xs, paddingBottom: 2 },
  streakBest: { ...AppType.callout, color: AppColors.textPrimary },
  streakNote: { ...AppType.footnote, color: AppColors.textSecondary },

  section: { gap: AppSpacing.xs },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  sectionTitle: { ...AppDisplay.section, color: AppColors.textPrimary },
  sectionCount: { ...AppType.callout, color: AppColors.textSecondary },
  sectionIntro: { ...AppType.footnote, color: AppColors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: AppSpacing.md, rowGap: AppSpacing.xl },
  cell: { width: '33.33%', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  cellTitle: { ...AppType.caption, color: AppColors.textPrimary, textAlign: 'center' },
  cellTitleLocked: { color: AppColors.textSecondary },
  cellCaption: { ...AppType.caption, fontFamily: 'DMSans_400Regular', color: AppColors.textSecondary, opacity: 0.8, textAlign: 'center', marginTop: -4 },
  track: { width: 64, height: 4, borderRadius: AppRadii.pill, backgroundColor: AppColors.surface, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: AppRadii.pill, backgroundColor: AppColors.accent },
  newDot: { position: 'absolute', top: 4, right: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: AppColors.accent, borderWidth: 2, borderColor: AppColors.canvas },

  footnote: { ...AppType.footnote, color: AppColors.textSecondary, textAlign: 'center', opacity: 0.7 },
});

import { AchievementBadge } from '@/components/achievements/achievement-badge';
import { ThemedText } from '@/components/themed-text';
import { GlassFill, LIQUID_GLASS, glassClear } from '@/components/ui/liquid-glass';
import { achievementById } from '@/constants/achievements';
import { AppColors, AppPressed, AppRadii, AppSpacing, AppType } from '@/constants/design-tokens';
import { t } from '@/i18n';
import { markAchievementsAnnounced, unannouncedAchievements, useAchievements } from '@/services/achievements';
import * as Haptics from 'expo-haptics';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// "Nuevo logro": a small card that drops in at the top when a logro is
// earned, inside the app only (no push). Tapping it opens the logro; it
// leaves by itself after a few seconds. Several at once go in one card.
// Not on the way in, nor on the Logros pages, which already show them.

const SHOW_MS = 4500;
const QUIET_ROUTES = ['/achievements', '/onboarding', '/auth', '/verify-email', '/join-beta', '/link-institution', '/grades/reveal'];

export function AchievementNotice({ ready }: { ready: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const state = useAchievements();
  const [shown, setShown] = useState<string[] | null>(null);

  const quiet = !ready || QUIET_ROUTES.some(route => pathname.startsWith(route));
  const pending = state ? unannouncedAchievements(state) : [];
  const pendingKey = pending.join(',');

  useEffect(() => {
    if (quiet || shown || !pendingKey) return;
    const ids = pendingKey.split(',');
    // A beat after the screen settles (and the launch splash has left), so it
    // doesn't land on top of a transition.
    const timer = setTimeout(() => {
      setShown(ids);
      void markAchievementsAnnounced(ids);
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }, 1600);
    return () => clearTimeout(timer);
  }, [pendingKey, quiet, shown]);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  const first = shown ? achievementById(shown[shown.length - 1]) : null;
  if (!shown || !first) return null;
  const more = shown.length - 1;

  const open = () => {
    setShown(null);
    if (more) router.push('/achievements');
    else router.push({ pathname: '/achievements/detail', params: { id: first.id } });
  };

  return (
    <View pointerEvents="box-none" style={[styles.layer, { top: insets.top + AppSpacing.sm }]}>
      <Animated.View entering={reducedMotion ? undefined : FadeInUp.springify().damping(18)} exiting={reducedMotion ? undefined : FadeOutUp.duration(160)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${t('achievements.nuevoLogroTitle', { title: first.title })}${more ? `, ${t('achievements.yCountMas', { count: more })}` : ''}`}
          onPress={open}
          style={({ pressed }) => [styles.card, LIQUID_GLASS && glassClear, pressed && AppPressed]}
        >
          <GlassFill radius={AppRadii.xl} />
          <AchievementBadge achievement={first} earned size={44} />
          <View style={styles.copy}>
            <ThemedText numberOfLines={1} style={styles.title}>{t('achievements.nuevoLogroTitle', { title: first.title })}</ThemedText>
            <ThemedText numberOfLines={1} style={styles.subtitle}>
              {more ? t('achievements.yCountMas', { count: more }) : t('achievements.tocaParaVerlo')}
            </ThemedText>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: AppSpacing.lg, zIndex: 50 },
  card: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.md,
    paddingVertical: AppSpacing.sm,
    paddingLeft: AppSpacing.sm,
    paddingRight: AppSpacing.lg,
    borderRadius: AppRadii.xl,
    borderCurve: 'continuous',
    backgroundColor: AppColors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: AppColors.glassBorder,
  },
  copy: { flex: 1 },
  title: { ...AppType.headline, color: AppColors.textPrimary },
  subtitle: { ...AppType.footnote, color: AppColors.textSecondary },
});

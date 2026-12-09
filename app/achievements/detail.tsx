import { SpinningBadge } from '@/components/achievements/spinning-badge';
import { StoryShareSheet, storyShareAvailable, type StoryItem } from '@/components/share/story-share';
import { ThemedText } from '@/components/themed-text';
import { GlassFill, GlassPressed, LIQUID_GLASS, glassClear } from '@/components/ui/liquid-glass';
import { achievementById } from '@/constants/achievements';
import { AppColors, AppDisplay, AppRadii, AppSpacing, AppType } from '@/constants/design-tokens';
import { t } from '@/i18n';
import { earnedDate, markAchievementsSeen, progressLabel, progressOf, useAchievements } from '@/services/achievements';
import type { MyProfile } from '@/services/auth-service';
import { useCached } from '@/services/cache';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeInDown, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// One logro, big: the badge to turn around with the finger (its back says
// who earned it and when), its name and how it was earned, or, still locked,
// what it takes and how far along it is. Opening a new one marks it as seen,
// and the first look gets a little more show and a success tap. It closes by
// pulling it down (or with the X), and an earned one can be shared as a
// 9:16 story or a 3:4 post.

/** How far down (or how fast) the pull has to go to close it. */
const DISMISS_DISTANCE = 140;
const DISMISS_VELOCITY = 900;

export default function AchievementDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const achievement = id ? achievementById(id) : null;
  const state = useAchievements();
  const profile = useCached<MyProfile>('profile');

  const earnedAt = achievement && state ? state.earned[achievement.id] : undefined;
  // Whether this is the first look at it, fixed when the page opens.
  const [fresh, setFresh] = useState<boolean | null>(null);
  const marked = useRef(false);

  if (fresh === null && achievement && state) {
    setFresh(!!state.earned[achievement.id] && !state.seen.includes(achievement.id));
  }

  useEffect(() => {
    if (!achievement || !fresh) return;
    if (!marked.current) {
      marked.current = true;
      void markAchievementsSeen([achievement.id]);
      if (Platform.OS !== 'web') setTimeout(() => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), reducedMotion ? 0 : 1300);
    }
  }, [achievement, fresh, reducedMotion]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/achievements'));
  const [sharing, setSharing] = useState<StoryItem | null>(null);

  // Pulling the page down follows the finger and, far or fast enough, closes it.
  const pull = useSharedValue(0);
  const dismiss = Gesture.Pan()
    .activeOffsetY(12)
    .failOffsetX([-16, 16])
    .onUpdate(event => {
      pull.set(Math.max(0, event.translationY));
    })
    .onEnd(event => {
      if (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) {
        pull.set(withTiming(height, { duration: 180 }, () => scheduleOnRN(close)));
      } else {
        pull.set(withSpring(0, { damping: 20, stiffness: 220 }));
      }
    });
  const pulled = useAnimatedStyle(() => ({
    transform: [{ translateY: pull.value }, { scale: interpolate(pull.value, [0, height], [1, 0.9], 'clamp') }],
    borderRadius: interpolate(pull.value, [0, 60], [0, 32], 'clamp'),
  }));
  const size = Math.min(width - AppSpacing.xxl * 2, 300);

  const who = profile?.username ?? profile?.fullName?.split(/\s+/)[0] ?? '';
  const backLines = earnedAt
    ? [who ? t('achievements.obtenidoPorWho', { who }) : t('achievements.obtenido'), t('achievements.elDate', { date: earnedDate(earnedAt) })]
    : [t('achievements.todaviaPorGanar')];
  const progress = achievement && state ? progressOf(state, achievement) : null;

  return (
    <GestureDetector gesture={dismiss}>
    <Animated.View style={[styles.screen, { paddingTop: insets.top + AppSpacing.sm, paddingBottom: insets.bottom + AppSpacing.lg }, pulled]}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.cerrar')} onPress={close} hitSlop={8} style={({ pressed }) => [styles.close, LIQUID_GLASS && glassClear, pressed && (LIQUID_GLASS ? GlassPressed : styles.pressed)]}>
          <GlassFill radius={22} />
          <Ionicons name="close" size={22} color={AppColors.textPrimary} />
        </Pressable>
        {storyShareAvailable && achievement && earnedAt && (
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.compartir')} onPress={() => setSharing({ kind: 'achievement', achievement, earnedAt })} hitSlop={8} style={({ pressed }) => [styles.close, LIQUID_GLASS && glassClear, pressed && (LIQUID_GLASS ? GlassPressed : styles.pressed)]}>
            <GlassFill radius={22} />
            <Ionicons name="share-outline" size={21} color={AppColors.textPrimary} />
          </Pressable>
        )}
      </View>

      {achievement && state && fresh !== null ? (
        <View style={styles.center}>
          {fresh && (
            <Animated.View entering={reducedMotion ? undefined : FadeIn.delay(900).duration(200)} style={styles.newPill}>
              <ThemedText style={styles.newPillText}>{t('achievements.nuevoLogro')}</ThemedText>
            </Animated.View>
          )}
          <SpinningBadge achievement={achievement} earned={!!earnedAt} backLines={backLines} size={size} celebrate={fresh} />
          <Animated.View entering={reducedMotion ? undefined : FadeInDown.delay(fresh ? 700 : 250).duration(220)} style={styles.copy}>
            <ThemedText accessibilityRole="header" style={styles.title}>{achievement.title}</ThemedText>
            {earnedAt ? (
              <ThemedText style={styles.body}>
                {achievement.earned} {t('achievements.elDateFin', { date: earnedDate(earnedAt) })}
              </ThemedText>
            ) : (
              <>
                <ThemedText style={styles.body}>{achievement.howTo}</ThemedText>
                {progress && achievement.goal > 1 && (
                  <View style={styles.progress}>
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${Math.max(progress.ratio * 100, progress.value ? 4 : 0)}%` }]} />
                    </View>
                    <ThemedText style={styles.progressText}>{progressLabel(state, achievement)}</ThemedText>
                  </View>
                )}
              </>
            )}
          </Animated.View>
        </View>
      ) : !achievement ? (
        <View style={styles.center}>
          <ThemedText style={styles.body}>{t('achievements.esteLogroYaNoExiste')}</ThemedText>
        </View>
      ) : null}
      <StoryShareSheet item={sharing} onClose={() => setSharing(null)} />
    </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AppColors.canvas, paddingHorizontal: AppSpacing.lg, overflow: 'hidden', borderCurve: 'continuous' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: AppColors.surface, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.84 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: AppSpacing.xl, width: '100%', maxWidth: 520, alignSelf: 'center', paddingBottom: AppSpacing.xxl },
  newPill: { paddingHorizontal: AppSpacing.md, paddingVertical: 6, borderRadius: AppRadii.pill, backgroundColor: AppColors.accentTint },
  newPillText: { ...AppType.caption, color: AppColors.errorText },
  copy: { alignItems: 'center', gap: AppSpacing.sm, paddingHorizontal: AppSpacing.md },
  title: { ...AppDisplay.title, fontSize: 30, lineHeight: 34, color: AppColors.textPrimary, textAlign: 'center' },
  body: { ...AppType.body, color: AppColors.textSecondary, textAlign: 'center' },
  progress: { alignItems: 'center', gap: AppSpacing.xs, marginTop: AppSpacing.sm },
  track: { width: 180, height: 6, borderRadius: AppRadii.pill, backgroundColor: AppColors.surface, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: AppRadii.pill, backgroundColor: AppColors.accent },
  progressText: { ...AppType.callout, color: AppColors.textPrimary },
});

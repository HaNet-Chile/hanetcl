import { AchievementBadge, AchievementBadgeBack } from '@/components/achievements/achievement-badge';
import type { Achievement } from '@/constants/achievements';
import { t } from '@/i18n';
import * as Haptics from 'expo-haptics';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

// The big badge of a logro's detail: it spins in when the page opens, the
// finger turns it around (it follows 1:1 and keeps the throw's speed) and it
// settles on its face or its back. A tap flips it. The light falls off as it
// turns edge-on, and the phone ticks each time a side comes round.

const DEGREES_PER_PX = 0.55;

function tick() {
  if (Platform.OS !== 'web') void Haptics.selectionAsync();
}

function showsBack(rotation: number) {
  'worklet';
  const angle = ((rotation % 360) + 360) % 360;
  return angle > 90 && angle < 270;
}

type Props = {
  achievement: Achievement;
  earned: boolean;
  /** The lines engraved on the back. */
  backLines: string[];
  size?: number;
  /** A logro just earned spins in with a little more show. */
  celebrate?: boolean;
};

export function SpinningBadge({ achievement, earned, backLines, size = 260, celebrate = false }: Props) {
  const reducedMotion = useReducedMotion();
  const rotation = useSharedValue(reducedMotion ? 0 : celebrate ? -720 : -360);
  const scale = useSharedValue(reducedMotion ? 1 : 0.72);
  const start = useSharedValue(0);
  const entered = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) return;
    rotation.set(withTiming(0, { duration: celebrate ? 1500 : 1000, easing: Easing.out(Easing.cubic) }, () => {
      entered.set(1);
    }));
    scale.set(withSpring(1, { damping: 14, stiffness: 140 }));
  }, [celebrate, entered, reducedMotion, rotation, scale]);

  const settle = (velocity: number) => {
    'worklet';
    const projected = rotation.value + velocity * 0.18;
    rotation.set(withSpring(Math.round(projected / 180) * 180, { velocity, damping: 20, stiffness: 110 }));
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-14, 14])
    .onBegin(() => {
      entered.set(1);
      start.set(rotation.value);
    })
    .onUpdate(event => {
      rotation.set(start.value + event.translationX * DEGREES_PER_PX);
    })
    .onEnd(event => {
      settle(event.velocityX * DEGREES_PER_PX);
    });

  const tap = Gesture.Tap().onEnd(() => {
    rotation.set(withSpring(Math.round(rotation.value / 180) * 180 + 180, { damping: 18, stiffness: 120 }));
  });

  // A tick each time the other side comes round (not while it spins in).
  useAnimatedReaction(() => showsBack(rotation.value), (now, before) => {
    if (before !== null && now !== before && entered.value === 1) scheduleOnRN(tick);
  });

  const front = useAnimatedStyle(() => {
    const back = showsBack(rotation.value);
    const light = 1 - 0.45 * Math.abs(Math.sin((rotation.value * Math.PI) / 180));
    return {
      opacity: back ? 0 : light,
      transform: [{ perspective: 900 }, { scale: scale.value }, { rotateY: `${rotation.value}deg` }],
    };
  });

  const back = useAnimatedStyle(() => {
    const light = 1 - 0.45 * Math.abs(Math.sin((rotation.value * Math.PI) / 180));
    return {
      opacity: showsBack(rotation.value) ? light : 0,
      transform: [{ perspective: 900 }, { scale: scale.value }, { rotateY: `${rotation.value + 180}deg` }],
    };
  });

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        style={{ width: size, height: size }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={achievement.title}
        accessibilityHint={t('achievements.deslizaParaDarleVuelta')}
      >
        <Animated.View style={[StyleSheet.absoluteFill, back]}>
          <AchievementBadgeBack size={size} lines={backLines} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, front]}>
          <AchievementBadge achievement={achievement} earned={earned} size={size} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

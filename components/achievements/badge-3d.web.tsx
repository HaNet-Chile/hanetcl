import { AchievementBadge, AchievementBadgeBack } from '@/components/achievements/achievement-badge';
import type { Badge3DProps } from '@/components/achievements/badge-3d-skia';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

export type BadgeStageProps = Omit<Badge3DProps, 'tiltX' | 'tiltY'>;

function showsBack(rotation: number) {
  'worklet';
  const angle = ((rotation % 360) + 360) % 360;
  return angle > 90 && angle < 270;
}

/**
 * On the web the medal turns flat (front and back, the light falling off as
 * it goes edge-on): the 3D one needs Skia's CanvasKit, which the web app
 * doesn't load. If a page did load it, the 3D one is used.
 */
export function Badge3D(props: BadgeStageProps) {
  if (typeof (globalThis as { CanvasKit?: unknown }).CanvasKit !== 'undefined') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SkiaBadge3D } = require('@/components/achievements/badge-3d-skia') as typeof import('@/components/achievements/badge-3d-skia');
    return <SkiaWithoutTilt {...props} Component={SkiaBadge3D} />;
  }
  return <FlatBadge {...props} />;
}

function SkiaWithoutTilt({ Component, ...props }: BadgeStageProps & { Component: React.ComponentType<Badge3DProps> }) {
  const still = useSharedValue(0);
  return <Component {...props} tiltX={still} tiltY={still} />;
}

function FlatBadge({ achievement, earned, backLines, size, rotation, scale }: BadgeStageProps) {
  const front = useAnimatedStyle(() => {
    const light = 1 - 0.45 * Math.abs(Math.sin((rotation.value * Math.PI) / 180));
    return {
      opacity: showsBack(rotation.value) ? 0 : light,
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
    <View style={{ width: size, height: size }}>
      <Animated.View style={[StyleSheet.absoluteFill, back]}>
        <AchievementBadgeBack size={size} lines={backLines} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, front]}>
        <AchievementBadge achievement={achievement} earned={earned} size={size} />
      </Animated.View>
    </View>
  );
}

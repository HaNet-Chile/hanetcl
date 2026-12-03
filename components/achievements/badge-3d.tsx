import { SkiaBadge3D } from '@/components/achievements/badge-3d-skia';
import type { Badge3DProps } from '@/components/achievements/badge-3d-skia';
import React from 'react';
import { SensorType, useAnimatedSensor, useDerivedValue, useReducedMotion } from 'react-native-reanimated';

export type BadgeStageProps = Omit<Badge3DProps, 'tiltX' | 'tiltY'>;

/**
 * The medal in 3D on the phone (Skia). Leaning the phone turns it a little,
 * so it catches the light like a real one; with "Reducir movimiento", still.
 */
export function Badge3D(props: BadgeStageProps) {
  const reducedMotion = useReducedMotion();
  const { sensor } = useAnimatedSensor(SensorType.ROTATION, { interval: 32 });
  const tiltX = useDerivedValue(() => {
    const { pitch } = sensor.get();
    return reducedMotion || !Number.isFinite(pitch) ? 0 : Math.max(-0.5, Math.min(0.5, pitch - 0.6)) * -0.35;
  });
  const tiltY = useDerivedValue(() => {
    const { roll } = sensor.get();
    return reducedMotion || !Number.isFinite(roll) ? 0 : Math.max(-0.5, Math.min(0.5, roll)) * 0.45;
  });
  return <SkiaBadge3D {...props} tiltX={tiltX} tiltY={tiltY} />;
}

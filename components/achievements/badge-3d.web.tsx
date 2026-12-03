import type { Badge3DProps } from '@/components/achievements/badge-3d-skia';
import { FlatBadge, type BadgeStageProps } from '@/components/achievements/flat-badge';
import React from 'react';
import { useSharedValue } from 'react-native-reanimated';

export type { BadgeStageProps };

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

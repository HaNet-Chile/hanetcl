import { FlatBadge, type BadgeStageProps } from '@/components/achievements/flat-badge';
import React from 'react';

export type { BadgeStageProps };

/**
 * The medal on the phone. For now it turns flat: the 3D one in Skia
 * (`badge-3d-skia.tsx`) closed Expo Go when opening a logro, so it stays off
 * here until it runs on the phone without crashing.
 */
export function Badge3D(props: BadgeStageProps) {
  return <FlatBadge {...props} />;
}

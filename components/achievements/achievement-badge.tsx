import { ThemedText } from '@/components/themed-text';
import type { Achievement, AchievementCategory } from '@/constants/achievements';
import { AppColors, AppFlexFonts } from '@/constants/design-tokens';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

// A logro's badge: a metal hexagon with a colored enamel face, a darker band
// of fine engraved lines across its lower part (not HaNet's diagonal stripes,
// which only mean "a grade waits under here") and the logro's number or icon
// raised on it.
// Locked, only its outline. The back (AchievementBadgeBack) is plain metal
// with who earned it and when, engraved. Drawn with SVG, so it stays sharp at
// any size, from the grid to the detail.

const ICONS = { mark: require('@/assets/icons/auth/hanet-icon.svg') };

/** The enamel of each category, from HaNet's palette. */
export const ENAMEL: Record<AchievementCategory, string> = {
  streak: AppColors.accent,
  participation: AppColors.accentMint,
  first: AppColors.sunset,
  special: AppColors.surfaceRaised,
};

/** The silver of the rim, and the darker steel of the back. */
export const SILVER = ['#FBFBFD', '#A8A7AD', '#F0EFF3', '#77767C', '#DCDBE0'];
export const STEEL = ['#C9C8CE', '#7E7D83', '#B3B2B8', '#5F5E64', '#A3A2A8'];
const RAISED = '#F7F7F9';
export const LOCKED_LINE = AppColors.neutral8;

export function mix(hex: string, to: string, amount: number) {
  const parse = (value: string) => [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16));
  const [a, b] = [parse(hex), parse(to)];
  return `#${a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount).toString(16).padStart(2, '0')).join('')}`;
}

/** A hexagon standing on a point, a little wider than a regular one, with rounded corners. */
export function hexagon(radius: number, round = 0.16, center = 50) {
  const points = [-90, -30, 30, 90, 150, 210].map(degrees => {
    const angle = (degrees * Math.PI) / 180;
    return [center + Math.cos(angle) * radius * 1.1, center + Math.sin(angle) * radius];
  });
  const at = (from: number[], to: number[], t: number) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  let path = '';
  points.forEach((point, index) => {
    const before = points[(index + 5) % 6];
    const after = points[(index + 1) % 6];
    const start = at(point, before, round);
    const end = at(point, after, round);
    path += `${index === 0 ? 'M' : 'L'}${start[0].toFixed(2)},${start[1].toFixed(2)} Q${point[0].toFixed(2)},${point[1].toFixed(2)} ${end[0].toFixed(2)},${end[1].toFixed(2)} `;
  });
  return `${path}Z`;
}

const RIM = hexagon(47);
const GROOVE = hexagon(41.6);
const FACE = hexagon(40.2);

function metalStops(colors: string[]) {
  return colors.map((color, index) => <Stop key={index} offset={index / (colors.length - 1)} stopColor={color} />);
}

type Props = {
  achievement: Achievement;
  earned: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

export function AchievementBadge({ achievement, earned, size = 96, style }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const enamel = ENAMEL[achievement.category];
  const number = 'number' in achievement.mark ? achievement.mark.number : null;
  const fontSize = size * (number && number.length > 2 ? 0.3 : 0.4);

  return (
    <View style={[{ width: size, height: size }, style]} importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {earned ? (
          <>
            <Defs>
              <LinearGradient id={`rim${id}`} x1="0.15" y1="0" x2="0.85" y2="1">
                {metalStops(SILVER)}
              </LinearGradient>
              <LinearGradient id={`face${id}`} x1="0.1" y1="0.05" x2="0.9" y2="0.95">
                <Stop offset="0" stopColor={mix(enamel, '#FFFFFF', 0.38)} />
                <Stop offset="0.5" stopColor={enamel} />
                <Stop offset="1" stopColor={mix(enamel, '#000000', 0.32)} />
              </LinearGradient>
              <LinearGradient id={`bevel${id}`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.75" />
                <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0" />
                <Stop offset="1" stopColor="#000000" stopOpacity="0.35" />
              </LinearGradient>
              <ClipPath id={`clip${id}`}>
                <Path d={FACE} />
              </ClipPath>
            </Defs>
            <Path d={RIM} fill={`url(#rim${id})`} />
            <Path d={GROOVE} fill={mix(enamel, '#000000', 0.7)} />
            <Path d={FACE} fill={`url(#face${id})`} />
            {/* The lower band, with fine engraved lines. */}
            <G clipPath={`url(#clip${id})`}>
              <Rect x="0" y="64" width="100" height="40" fill={mix(enamel, '#000000', 0.18)} />
              <Line x1="0" y1="64" x2="100" y2="64" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.8} />
              {Array.from({ length: 9 }, (_, index) => (
                <Line key={index} x1="0" y1={67.5 + index * 3.2} x2="100" y2={67.5 + index * 3.2} stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={0.9} />
              ))}
            </G>
            <Path d={FACE} fill="none" stroke={`url(#bevel${id})`} strokeWidth={1.4} />
          </>
        ) : (
          <>
            <Path d={RIM} fill="none" stroke={LOCKED_LINE} strokeWidth={1.6} />
            <Path d={FACE} fill="#FFFFFF" fillOpacity={0.025} stroke={LOCKED_LINE} strokeWidth={1} />
            <Line x1="12" y1="64" x2="88" y2="64" stroke={LOCKED_LINE} strokeWidth={0.8} />
          </>
        )}
      </Svg>
      <View style={styles.markWrap} pointerEvents="none">
        {number ? (
          <ThemedText
            style={[
              styles.number,
              { fontSize, lineHeight: fontSize * 1.08, marginTop: -size * 0.08 },
              earned ? styles.raised : styles.lockedMark,
            ]}
          >
            {number}
          </ThemedText>
        ) : 'icon' in achievement.mark ? (
          <Ionicons
            name={achievement.mark.icon}
            size={size * 0.34}
            color={earned ? RAISED : LOCKED_LINE}
            style={[{ marginTop: -size * 0.08 }, earned && styles.raised]}
          />
        ) : null}
      </View>
    </View>
  );
}

/** The back of an earned badge: steel, with who earned it and when engraved. */
export function AchievementBadgeBack({ size = 240, lines }: { size?: number; lines: string[] }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={`steel${id}`} x1="0.85" y1="0" x2="0.15" y2="1">
            {metalStops(STEEL)}
          </LinearGradient>
          <LinearGradient id={`edge${id}`} x1="0" y1="0" x2="1" y2="1">
            {metalStops(SILVER)}
          </LinearGradient>
        </Defs>
        <Path d={RIM} fill={`url(#edge${id})`} />
        <Path d={hexagon(45)} fill={`url(#steel${id})`} />
      </Svg>
      <View style={[styles.markWrap, { paddingHorizontal: size * 0.2, gap: size * 0.04 }]} pointerEvents="none">
        {lines.map((line, index) => (
          <ThemedText key={index} style={[styles.engraved, { fontSize: size * 0.05, lineHeight: size * 0.064 }]}>{line}</ThemedText>
        ))}
        <Image source={ICONS.mark} style={{ width: size * 0.09, height: size * 0.13, marginTop: size * 0.04, opacity: 0.6 }} tintColor="#3C3B3E" contentFit="contain" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  markWrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: AppFlexFonts.numbers, textAlign: 'center', letterSpacing: -1, includeFontPadding: false },
  raised: { color: RAISED, textShadowColor: 'rgba(0,0,0,0.35)', textShadowOffset: { width: 0, height: 1.5 }, textShadowRadius: 2 },
  lockedMark: { color: LOCKED_LINE },
  engraved: {
    color: '#3C3B3E',
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 1.2,
    textAlign: 'center',
    textTransform: 'uppercase',
    textShadowColor: 'rgba(255,255,255,0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 0,
  },
});

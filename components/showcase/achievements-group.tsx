import { AchievementBadge } from '@/components/achievements/achievement-badge';
import { SpinningBadge } from '@/components/achievements/spinning-badge';
import { GroupTitle, Section, Stage } from '@/components/showcase/showcase-ui';
import { ThemedText } from '@/components/themed-text';
import { achievementById } from '@/constants/achievements';
import type { Achievement } from '@/constants/achievements';
import { AppColors, AppType } from '@/constants/design-tokens';
import React from 'react';
import { StyleSheet, View } from 'react-native';

// Logros (prototype): one badge of each category, earned and locked, and the
// big one that spins. Nothing here reads anyone's record.

const SAMPLES = ['streak-7', 'reactions-1', 'first-calendar', 'streak-180'].map(achievementById).filter(Boolean) as Achievement[];

export function AchievementsGroup() {
  return (
    <>
      <GroupTitle>Logros</GroupTitle>
      <Section
        title="Insignias"
        description="Cada categoría con su esmalte: Racha rosa, Participación menta, Primera vez atardecer. Bloqueada, solo el contorno."
        source="components/achievements/achievement-badge.tsx · AchievementBadge, AchievementBadgeBack"
      >
        <Stage>
          <View style={styles.row}>
            {SAMPLES.map(item => (
              <View key={item.id} style={styles.cell}>
                <AchievementBadge achievement={item} earned size={72} />
                <ThemedText style={styles.caption}>{item.title}</ThemedText>
              </View>
            ))}
          </View>
          <View style={styles.row}>
            {SAMPLES.map(item => (
              <View key={item.id} style={styles.cell}>
                <AchievementBadge achievement={item} earned={false} size={72} />
                <ThemedText style={styles.caption}>Bloqueada</ThemedText>
              </View>
            ))}
          </View>
        </Stage>
      </Section>
      <Section
        title="Insignia que gira"
        description="La del detalle de un logro. Desliza para darle la vuelta o tócala; atrás dice quién la ganó y cuándo."
        source="components/achievements/spinning-badge.tsx · SpinningBadge"
      >
        <Stage>
          <View style={styles.center}>
            {SAMPLES[0] && <SpinningBadge achievement={SAMPLES[0]} earned backLines={['Obtenido por josefa', 'el 3 de diciembre de 2026']} size={200} />}
          </View>
        </Stage>
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  cell: { flex: 1, alignItems: 'center', gap: 6 },
  caption: { ...AppType.caption, color: AppColors.textSecondary, textAlign: 'center' },
  center: { alignItems: 'center', paddingVertical: 12 },
});

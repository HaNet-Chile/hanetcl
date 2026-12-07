import { AppColors, AppFlexFonts, AppTileLift, AppType } from '@/constants/design-tokens';
import React from 'react';
import { Platform, Pressable, View, StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { useRouter } from 'expo-router';
import { MarqueeLine } from '@/components/events/event-ui';
import { eventDay } from '@/services/events-service';
import type { HnEvent } from '@/services/events-service';
import type { NextCalendarItem } from '@/hooks/use-home-highlights';
import type { HomeCalendarType } from '@/services/home-calendar';

// Premium Native Animated Icons
import { SparklesIcon } from '@/assets/animated-icons/sparks';
import { GraduationCapIcon } from '@/assets/animated-icons/graduation-cap';
import { MessageCircleIcon } from '@/assets/animated-icons/message-circle';
import { CalendarDaysIcon } from '@/assets/animated-icons/calendar';
import { HammerIcon, TrophyIcon } from '@/assets/animated-icons/trophy';
import { allianceColor } from '@/components/anniversary/anniversary-ui';
import { CelebrationTile } from '@/components/anniversary/celebration-tile';
import { anniversaryDay, daysTo, formatPoints, phaseOf, ranking, todaysActivities } from '@/services/anniversary-service';
import { useWelcomeSeen } from '@/services/anniversary-welcome';
import type { AnniversaryState } from '@/services/anniversary-service';
import { t, weekdaysShort } from '@/i18n';
import { Stripes } from '@/components/ui/stripes';
import { useGradesBadge } from '@/components/grades/grades-tile';
import { GlassBackdrop, useNativeGlassPiece } from '@/components/ui/liquid-glass';

type SideBadge = { main: string; sub: string; label: string; onPress: () => void };

type GridItemProps = {
  title: string;
  IconComponent: React.ComponentType<any>;
  height: number;
  badgeText?: string;
  /** The badge points to covered grades: the scratch card's stripes. */
  badgeStripes?: boolean;
  layout?: 'default' | 'side-badge';
  sideBadge?: SideBadge | null;
  topStrip?: React.ReactNode;
  href?: any;
  iconSize?: number;
  /** With nothing in the side badge, today's date fills that side. */
  sideDate?: boolean;
};

/** Today's date, so it turns over at midnight while the Home stays open. */
function useToday() {
  const [today, setToday] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => {
      const now = new Date();
      setToday((prev) => (prev.toDateString() === now.toDateString() ? prev : now));
    }, 60_000);
    return () => clearInterval(id);
  }, []);
  return today;
}

// The Calendar tile with nothing coming up: the day's number, big, with the
// weekday over it, like a calendar icon (muxp 2026-12-04).
function TodayDate() {
  const today = useToday();
  // On narrow phones (under 380 pt) the tile is too tight for "Calendario"
  // next to the big number, so the number steps down a size.
  const narrow = useWindowDimensions().width < 380;
  return (
    <View style={[styles.todayDate, narrow && styles.todayDateNarrow]} accessible={false} importantForAccessibility="no-hide-descendants">
      <ThemedText numberOfLines={1} style={styles.todayWeekday}>{weekdaysShort()[today.getDay()]}</ThemedText>
      <ThemedText numberOfLines={1} style={[
          styles.todayNumber,
          narrow && styles.todayNumberNarrow,
          today.getDate() < 10 && (narrow ? styles.todayNumberSingleNarrow : styles.todayNumberSingle),
        ]}>{today.getDate()}</ThemedText>
    </View>
  );
}

function GridItem({ title, IconComponent, height, badgeText, badgeStripes, layout = 'default', sideBadge, sideDate, topStrip, href, iconSize }: GridItemProps) {
  const isSideBadge = layout === 'side-badge';
  const router = useRouter();
  const nativeGlass = useNativeGlassPiece();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={href ? t('components.gridMenu.abrirTitle', { title }) : t('common.proximamente')}
      accessibilityState={{ disabled: !href }}
      disabled={!href}
      style={({ pressed }) => [styles.gridItem, { minHeight: height }, nativeGlass.clear, pressed && (nativeGlass.pressed ?? styles.gridItemPressed), !href && styles.gridItemUnavailable]}
      onPress={() => {
        if (href) router.push(href);
      }}
    >
      <GlassBackdrop radius={24} color={AppColors.tile} />
      {isSideBadge ? (
        <View style={styles.gridItemInnerSide}>
          <View style={styles.sideContent}>
            <View style={styles.iconContainerSide}>
              <IconComponent size={iconSize || 28} color={AppColors.textOnLight} />
            </View>
            <ThemedText style={styles.itemTitleSide}>{title}</ThemedText>
          </View>
          {sideBadge ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={sideBadge.label}
              onPress={sideBadge.onPress}
              style={({ pressed }) => [styles.sideBadge, pressed && styles.sideBadgePressed]}
            >
              <ThemedText numberOfLines={1} style={styles.sideBadgeTextMain}>{sideBadge.main}</ThemedText>
              <ThemedText numberOfLines={1} style={styles.sideBadgeTextSub}>{sideBadge.sub}</ThemedText>
            </Pressable>
          ) : sideDate ? <TodayDate /> : null}
        </View>
      ) : (
        <View style={[styles.gridItemInnerDefault, badgeText ? { paddingTop: 36 } : topStrip ? { paddingTop: 41 } : {}]}>
          {topStrip}
          {badgeText && (
            <View style={styles.topBadge}>
              {badgeStripes && <Stripes />}
              <ThemedText style={[styles.topBadgeText, badgeStripes && styles.topBadgeTextOnStripes]}>{badgeText}</ThemedText>
            </View>
          )}
          <View style={styles.iconContainerDefault}>
            <IconComponent size={iconSize || 32} color={AppColors.textOnLight} />
          </View>
          <ThemedText style={styles.itemTitleDefault}>{title}</ThemedText>
        </View>
      )}
    </Pressable>
  );
}

// Figma "Promo - evento promocionado": the city's featured event slides
// across the top of the Eventos tile, tilted like the strip on Eventos.
function PromoStrip({ event }: { event: HnEvent }) {
  const router = useRouter();
  const [now] = React.useState(() => Date.now());
  const day = eventDay(event.startsAt, now);
  const when = day.charAt(0).toUpperCase() + day.slice(1);
  const main = `¡${when}! - ¡${event.title}! -`;
  const place = `${event.venueName || event.city} -`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('components.gridMenu.valueTitleWhenVenuenameAbrir', { value: event.sponsored ? t('components.gridMenu.eventoPromocionado') : t('components.gridMenu.proximoEvento'), title: event.title, when, venueName: event.venueName || event.city })}
      onPress={() => router.push({ pathname: '/event-detail', params: { id: event.id } })}
      style={({ pressed }) => [styles.promoStrip, pressed && styles.sideBadgePressed]}
    >
      <View style={styles.promoTilt}>
        <MarqueeLine text={place} top={-6} color={AppColors.textSecondary} opacity={0.5} duration={20000} reverse />
        <MarqueeLine text={main} top={10} color={AppColors.textPrimary} opacity={1} duration={14000} />
        <MarqueeLine text={place} top={26} color={AppColors.textSecondary} opacity={0.5} duration={20000} reverse />
      </View>
    </Pressable>
  );
}

// The Aniversario tile's band: the countdown before it starts, who leads (or
// what happens today) during it, and the winner once it ends. Its color is
// the leader's, or one's own alianza's.
function anniversaryBand(state: AnniversaryState | null | undefined, now: number) {
  const anniversary = state?.anniversary;
  if (!anniversary) return null;
  const mine = anniversary.alliances.find(alliance => alliance.id === anniversary.myAllianceId) ?? null;
  const [leader] = ranking(anniversary);
  const scored = !!leader && leader.total !== null && leader.total > 0;
  const phase = phaseOf(anniversary, now);
  if (phase === 'before') {
    const days = daysTo(anniversary.startsAt, now);
    const when = days <= 0 ? t('components.gridMenu.empiezaHoy') : t('components.gridMenu.faltanCountDias', { count: days });
    return { text: mine ? `${mine.name} - ${when}` : when, alliance: mine };
  }
  if (phase === 'after') {
    return scored ? { text: t('components.gridMenu.ganoName', { name: leader.name }), alliance: leader } : { text: t('anniversary.terminoElAniversario'), alliance: mine };
  }
  // The Home's carousel already shows the score: one's alianza and the time left.
  if (mine) {
    const left = daysTo(anniversary.endsAt, now);
    return { text: `${mine.name} - ${left <= 0 ? t('components.gridMenu.ultimoDia') : t('components.gridMenu.quedanCountDias', { count: left })}`, alliance: mine };
  }
  if (scored) return { text: t('components.gridMenu.nameLideraPoints', { name: leader.name, points: formatPoints(leader.total ?? 0) }), alliance: leader };
  const [next] = todaysActivities(anniversary, now).filter(activity => (activity.startsAt ?? 0) >= now - 60 * 60 * 1000);
  if (next?.startsAt) {
    const date = new Date(next.startsAt);
    return { text: t('components.gridMenu.hoyHoursMinutesName', { hours: String(date.getHours()).padStart(2, '0'), minutes: String(date.getMinutes()).padStart(2, '0'), name: next.name }), alliance: mine };
  }
  return { text: t('components.gridMenu.estamosDeAniversario'), alliance: mine };
}

// Tilted and sliding like the Eventos strip, in Google Sans Flex.
function AnniversaryStrip({ text, alliance }: NonNullable<ReturnType<typeof anniversaryBand>>) {
  const color = alliance ? allianceColor(alliance) : null;
  const ink = color?.ink ?? AppColors.textPrimary;
  const main = `${text.toLocaleUpperCase('es')} -`;
  return (
    <View style={[styles.promoStrip, color && { backgroundColor: color.fill }]}>
      <View style={styles.promoTilt}>
        <MarqueeLine text={main} top={-6} color={ink} opacity={0.35} duration={20000} reverse fontFamily={AppFlexFonts.bold} />
        <MarqueeLine text={main} top={10} color={ink} opacity={1} duration={14000} fontFamily={AppFlexFonts.bold} />
        <MarqueeLine text={main} top={26} color={ink} opacity={0.35} duration={20000} reverse fontFamily={AppFlexFonts.bold} />
      </View>
    </View>
  );
}

// What the notice says under the days, by the kind of event. (The kinds are
// the types as they are saved: data, not labels.)
function badgeKind(type: HomeCalendarType) {
  switch (type) {
    case 'Evaluación sumativa': return t('components.gridMenu.proxEval');
    case 'Evaluación formativa': return t('components.gridMenu.formativa');
    case 'Taller': return t('components.gridMenu.proxTaller');
    case 'Tarea': return t('components.gridMenu.proxTarea');
    case 'Entrega': return t('components.gridMenu.proxEntrega');
    case 'Remedial': return t('components.gridMenu.remedial');
    case 'Actividad': return t('anniversary.detail.actividad');
    default: return t('components.gridMenu.prox');
  }
}

// Figma "Alerta (próximo evento evaluación)": how many days to the soonest
// event of the course among the kinds chosen in Configuraciones.
function calendarBadge(item: NextCalendarItem, open: () => void): SideBadge {
  const main = item.days === 0 ? t('common.hoy2') : t('components.gridMenu.countDias', { count: item.days });
  const when = item.days > 1 ? `en ${main}` : main.toLocaleLowerCase('es');
  return {
    main,
    sub: badgeKind(item.type),
    label: t('components.gridMenu.proximoEnTuCalendarType', { type: item.type, title: item.event.title, when }),
    onPress: open,
  };
}

type GridMenuProps = {
  nextCalendarItem?: NextCalendarItem | null;
  promotedEvent?: HnEvent | null;
  anniversary?: AnniversaryState | null;
};

export default function GridMenu({ nextCalendarItem, promotedEvent, anniversary }: GridMenuProps) {
  const router = useRouter();
  const [now] = React.useState(() => Date.now());
  const band = anniversaryBand(anniversary, now);
  // Once it has started, until this device opens it, the tile celebrates.
  const running = anniversary?.anniversary && phaseOf(anniversary.anniversary, now) === 'during' ? anniversary.anniversary : null;
  const welcomeSeen = useWelcomeSeen(running?.id);
  const celebrate = running && welcomeSeen === false ? running : null;
  // Notas lives inside ClassHall ("ClassHall y calificaciones", 2026-11-11);
  // the tile says how many grades wait to be uncovered, never the grades.
  const grades = useGradesBadge();
  const newGrades = grades?.newGrades ?? 0;
  const openCalendarItem = (item: NextCalendarItem) => router.push({ pathname: '/event-info', params: { id: item.event.id, canEdit: '0' } });
  return (
    <View style={styles.container}>
      {/* Left Column */}
      <View style={styles.column}>
        <GridItem
          title={t('layout.eventos')}
          IconComponent={SparklesIcon}
          height={118}
          href="/events"
          topStrip={promotedEvent ? <PromoStrip event={promotedEvent} /> : null}
        />
        <GridItem
          title={grades ? t('components.gridMenu.classhallYCalificaciones') : 'ClassHall'}
          IconComponent={GraduationCapIcon}
          height={132}
          href="/classhall"
          badgeText={newGrades > 0 ? (t('components.gridMenu.countNotasNuevas', { count: newGrades })) : undefined}
          badgeStripes
        />
        <GridItem
          title={t('common.herramientas')}
          IconComponent={HammerIcon}
          height={82}
          iconSize={26}
          href="/tools"
        />
      </View>

      {/* Right Column */}
      <View style={styles.column}>
        <GridItem
          title={t('components.gridMenu.feedYComunidad')}
          IconComponent={MessageCircleIcon}
          height={125}
          href="/feed"
          iconSize={25}
        />
        <GridItem
          title={t('components.gridMenu.calendario')}
          IconComponent={CalendarDaysIcon}
          height={74}
          layout="side-badge"
          sideBadge={nextCalendarItem ? calendarBadge(nextCalendarItem, () => openCalendarItem(nextCalendarItem)) : null}
          href="/calendar"
          iconSize={26}
          sideDate
        />
        {celebrate ? (
          <CelebrationTile
            anniversary={celebrate}
            day={(({ day, total }) => t('components.gridMenu.diaDayDeTotal', { day, total }))(anniversaryDay(celebrate, now))}
            height={133}
          />
        ) : (
          <GridItem
            title={t('common.aniversario')}
            IconComponent={TrophyIcon}
            height={133}
            href="/anniversary"
            topStrip={band ? <AnniversaryStrip {...band} /> : null}
            iconSize={28}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  column: {
    flex: 1,
    gap: 12,
    marginHorizontal: 4,
  },
  gridItem: {
    ...AppTileLift,
    backgroundColor: AppColors.tile,
    borderRadius: 24,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  gridItemPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  gridItemUnavailable: {
    opacity: 0.82,
  },
  /* Default Layout Styles */
  gridItemInnerDefault: {
    flex: 1,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBadge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 32,
    overflow: 'hidden',
    backgroundColor: AppColors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBadgeTextOnStripes: {
    color: AppColors.textPrimary,
  },
  topBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.2,
    fontFamily: 'DMSans_700Bold',
    color: AppColors.textSecondary,
  },
  iconContainerDefault: {
    marginBottom: 8,
  },
  itemTitleDefault: {
    color: AppColors.textOnLight,
    ...AppType.headline,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  /* Side Layout Styles */
  gridItemInnerSide: {
    flex: 1,
    flexDirection: 'row',
  },
  sideContent: {
    flex: 1,
    paddingLeft: 16,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  iconContainerSide: {
    marginBottom: 4,
  },
  itemTitleSide: {
    color: AppColors.textOnLight,
    ...AppType.headline,
    textAlign: 'left',
  },
  sideBadge: {
    width: 62,
    backgroundColor: AppColors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayDate: {
    paddingRight: 18,
    alignItems: 'center',
    justifyContent: 'center',
    // Digits have no descenders, so the number's line box leaves empty room
    // under the ink and the date sat high. Measured on the ink (iPhone
    // capture and web, 2026-12-05) so it stays centered in the card.
    transform: [{ translateY: Platform.select({ ios: 6, default: 2.5 }) }],
  },
  todayDateNarrow: {
    paddingRight: 12,
    transform: [{ translateY: Platform.select({ ios: 4.7, default: 1.5 }) }],
  },
  todayNumberNarrow: {
    fontSize: 36,
    lineHeight: 38,
    letterSpacing: -1.2,
  },
  todayWeekday: {
    fontSize: 13,
    lineHeight: 15,
    letterSpacing: 0,
    fontFamily: 'DMSans_700Bold',
    color: AppColors.accent,
  },
  todayNumber: {
    fontFamily: AppFlexFonts.numbers,
    fontSize: 46,
    lineHeight: 48,
    letterSpacing: -1.5,
    color: AppColors.textOnLight,
    includeFontPadding: false,
  },
  // On the web a lone digit's ink lands right of the weekday (3 pt for "5";
  // under 1 pt on the iPhone, and two digits already line up).
  todayNumberSingle: {
    transform: [{ translateX: Platform.OS === 'web' ? -3 : 0 }],
  },
  todayNumberSingleNarrow: {
    transform: [{ translateX: Platform.OS === 'web' ? -1.25 : 0 }],
  },
  sideBadgePressed: {
    opacity: 0.8,
  },
  sideBadgeTextMain: {
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: -0.325,
    fontFamily: 'DMSans_500Medium',
    color: AppColors.textPrimary,
  },
  sideBadgeTextSub: {
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: -0.25,
    fontFamily: 'DMSans_500Medium',
    color: AppColors.textPrimary,
    opacity: 0.7,
  },
  /* Aniversario band */
  /* Promo strip (Eventos) */
  promoStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 37,
    overflow: 'hidden',
    backgroundColor: AppColors.surfaceMuted,
  },
  promoTilt: {
    flex: 1,
    transform: [{ rotate: '-4.19deg' }, { scale: 1.1 }],
  },
});

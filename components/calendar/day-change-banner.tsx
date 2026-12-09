import { ThemedText } from '@/components/themed-text';
import { CustomIcon } from '@/components/ui/custom-icon';
import { AppColors, AppPressed, AppRadii, AppSpacing, AppType } from '@/constants/design-tokens';
import type { DayChange } from '@/services/schedule-service';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { capitalize, months, t, weekdays } from '@/i18n';

// How a suspension of classes or an early dismissal shows in the Calendar:
// a solid pink card on top of the day, and a pink line where classes end.
// A national holiday is known ahead and asks nothing of anyone, so its card
// is grey: the pink stays for what the school changed. So is the time outside
// the school year (kind "vacation"), when there are no classes at all.

const WEEKDAYS = weekdays();
const MONTHS = months();

function parts(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "lunes 16 de noviembre". */
export function changeDayLabel(key: string) {
  const date = parts(key);
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} de ${MONTHS[date.getMonth()]}`;
}

/** "Lunes 16" or "Del lunes 16 al miércoles 18". */
export function changeDates(change: Pick<DayChange, 'from' | 'to'>) {
  const short = (key: string) => {
    const date = parts(key);
    return `${WEEKDAYS[date.getDay()]} ${date.getDate()}`;
  };
  return change.from === change.to
    ? capitalize(short(change.from))
    : t('components.calendar.dayChangeBanner.delShortAlShort2', { short: short(change.from), short2: short(change.to) });
}

/** "Terminó el año escolar" or "Todavía no empieza el año escolar". */
function vacationTitle(change: Pick<DayChange, 'edge'>) {
  return change.edge === 'start'
    ? t('components.calendar.dayChangeBanner.todaviaNoEmpiezaElAno')
    : t('components.calendar.dayChangeBanner.terminoElAnoEscolar');
}

/** "Las clases terminaron el viernes 4 de diciembre." or "Las clases empiezan el lunes 1 de marzo." */
function vacationNote(change: Pick<DayChange, 'edge' | 'edgeDate'>) {
  if (!change.edgeDate) return t('components.calendar.dayChangeBanner.noHayClases');
  const day = changeDayLabel(change.edgeDate);
  return change.edge === 'start'
    ? t('components.calendar.dayChangeBanner.lasClasesEmpiezanElDay', { day })
    : t('components.calendar.dayChangeBanner.lasClasesTerminaronElDay', { day });
}

/** "Clases suspendidas", "Salida anticipada · 12:30" or "Feriado". */
export function changeTitle(change: Pick<DayChange, 'kind' | 'endsAt' | 'edge'>) {
  if (change.kind === 'vacation') return vacationTitle(change);
  if (change.kind === 'holiday') return t('components.calendar.dayChangeBanner.feriado');
  return change.kind === 'suspended'
    ? t('components.calendar.dayChangeBanner.clasesSuspendidas')
    : t('components.calendar.dayChangeBanner.salidaALasEndsat', { endsAt: change.endsAt ?? '' });
}

/** "Todo el liceo" or the courses. */
export function changeScope(change: Pick<DayChange, 'scope' | 'courses'>) {
  return change.scope === 'school' ? t('services.feedService.todoElLiceo') : change.courses.join(', ');
}

/** The card on top of a day that changed. Admin and HNT can manage it from there. */
export function DayChangeBanner({ change, canManage }: { change: DayChange; canManage: boolean }) {
  const router = useRouter();
  if (change.kind === 'holiday') return <HolidayBanner change={change} />;
  if (change.kind === 'vacation') return <VacationBanner change={change} />;
  const meta = `${changeDates(change)} · ${changeScope(change)}`;
  return (
    <View accessibilityRole="summary" style={styles.banner}>
      <ThemedText style={styles.meta} numberOfLines={2}>{meta}</ThemedText>
      <ThemedText style={styles.title}>{changeTitle(change)}</ThemedText>
      {!!change.reason && <ThemedText style={styles.reason}>{change.reason}</ThemedText>}
      <ThemedText style={styles.note}>
        {change.kind === 'suspended'
          ? t('components.calendar.dayChangeBanner.lasPruebasDeEstosDias')
          : t('components.calendar.dayChangeBanner.lasPruebasDespuesDeLa')}
      </ThemedText>
      {canManage && (
        <Pressable
          accessibilityRole="button"
          accessibilityHint={t('components.calendar.dayChangeBanner.abreLosCambiosDeDias')}
          hitSlop={8}
          onPress={() => router.push({ pathname: '/day-change', params: { date: change.from } })}
          style={({ pressed }) => [styles.manage, pressed && AppPressed]}
        >
          <ThemedText style={styles.manageText}>{t('components.calendar.dayChangeBanner.administrar')}</ThemedText>
          <CustomIcon name="chevron-right" size={14} color={AppColors.textPrimary} />
        </Pressable>
      )}
    </View>
  );
}

/** A national holiday: grey, with its name, and nothing to manage. */
function HolidayBanner({ change }: { change: DayChange }) {
  const meta = [changeDates(change), t('components.calendar.dayChangeBanner.feriadoNacional'), change.irrenunciable ? t('components.calendar.dayChangeBanner.irrenunciable') : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <View accessibilityRole="summary" style={[styles.banner, styles.holiday]}>
      <ThemedText style={styles.meta} numberOfLines={2}>{meta}</ThemedText>
      <ThemedText style={styles.title}>{change.reason || changeTitle(change)}</ThemedText>
      <ThemedText style={styles.note}>{t('components.calendar.dayChangeBanner.noHayClases')}</ThemedText>
    </View>
  );
}

/** Outside the school year: grey, and nothing to manage until the next year is set. */
function VacationBanner({ change }: { change: DayChange }) {
  return (
    <View accessibilityRole="summary" style={[styles.banner, styles.holiday]}>
      <ThemedText style={styles.meta} numberOfLines={1}>{t('components.calendar.dayChangeBanner.vacaciones')}</ThemedText>
      <ThemedText style={styles.title}>{vacationTitle(change)}</ThemedText>
      <ThemedText style={styles.note}>{vacationNote(change)}</ThemedText>
    </View>
  );
}

// The Horario names the holidays of the next two weeks, not the whole year.
const HOLIDAY_AHEAD_DAYS = 14;

/** The coming suspensions, early dismissals and holidays, for the Horario: the week stays as it is. */
export function DayChangeList({ changes }: { changes: DayChange[] }) {
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const ahead = new Date(today.getFullYear(), today.getMonth(), today.getDate() + HOLIDAY_AHEAD_DAYS);
  const aheadKey = `${ahead.getFullYear()}-${String(ahead.getMonth() + 1).padStart(2, '0')}-${String(ahead.getDate()).padStart(2, '0')}`;
  const coming = changes
    .filter(change => change.to >= key && (change.kind !== 'holiday' || change.from <= aheadKey))
    .sort((a, b) => a.from.localeCompare(b.from));
  if (!coming.length) return null;
  const quiet = (change: DayChange) => change.kind === 'holiday' || change.kind === 'vacation';
  const onlyHolidays = coming.every(quiet);
  return (
    <View style={[styles.list, onlyHolidays && styles.listQuiet]}>
      {coming.map(change => (
        <View key={change.id} style={styles.row}>
          <View style={[styles.rowDot, quiet(change) && styles.rowDotQuiet]} />
          <View style={styles.rowText}>
            <ThemedText style={styles.rowTitle}>
              {change.kind === 'vacation'
                ? vacationTitle(change)
                : change.kind === 'holiday'
                ? `${changeDates(change)}: ${t('components.calendar.dayChangeBanner.feriado').toLocaleLowerCase('es')}`
                : `${changeDates(change)}: ${changeTitle(change).toLocaleLowerCase('es')}`}
            </ThemedText>
            {change.kind === 'vacation'
              ? <ThemedText style={styles.rowReason}>{vacationNote(change)}</ThemedText>
              : !!change.reason && <ThemedText style={styles.rowReason}>{change.reason}</ThemedText>}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Where an early dismissal cuts the day. */
export function DismissalLine({ endsAt }: { endsAt: string }) {
  return (
    <View style={styles.cut} accessibilityLabel={t('components.calendar.dayChangeBanner.salidaALasEndsat', { endsAt })}>
      <View style={styles.cutLine} />
      <View style={styles.cutPill}>
        <ThemedText style={styles.cutText}>{t('components.calendar.dayChangeBanner.salidaALasEndsat', { endsAt })}</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: 4,
    padding: AppSpacing.lg,
    marginBottom: AppSpacing.md,
    borderRadius: AppRadii.lg,
    borderCurve: 'continuous',
    backgroundColor: AppColors.accent,
  },
  holiday: {
    backgroundColor: AppColors.surfaceRaised,
  },
  meta: {
    ...AppType.caption,
    fontFamily: 'DMSans_700Bold',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: AppColors.textPrimary,
    opacity: 0.85,
  },
  title: {
    ...AppType.title3,
    color: AppColors.textPrimary,
  },
  reason: {
    ...AppType.callout,
    color: AppColors.textPrimary,
  },
  note: {
    ...AppType.footnote,
    color: AppColors.textPrimary,
    opacity: 0.85,
  },
  manage: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: AppSpacing.sm,
    // With the hitSlop, a 44 pt target.
    minHeight: 32,
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 6,
    borderRadius: AppRadii.pill,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  manageText: {
    ...AppType.caption,
    fontFamily: 'DMSans_700Bold',
    color: AppColors.textPrimary,
  },
  list: {
    gap: AppSpacing.sm,
    padding: AppSpacing.lg,
    borderRadius: AppRadii.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: AppColors.accent,
  },
  listQuiet: {
    borderColor: AppColors.surfaceRaised,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: AppSpacing.sm,
  },
  rowDot: {
    width: 8,
    height: 8,
    marginTop: 6,
    borderRadius: 4,
    backgroundColor: AppColors.accent,
  },
  rowDotQuiet: {
    backgroundColor: AppColors.textSecondary,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    ...AppType.callout,
    fontFamily: 'DMSans_700Bold',
    color: AppColors.textPrimary,
  },
  rowReason: {
    ...AppType.footnote,
    color: AppColors.textSecondary,
  },
  cut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: AppSpacing.sm,
    marginVertical: AppSpacing.sm,
  },
  cutLine: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    backgroundColor: AppColors.accent,
  },
  cutPill: {
    paddingHorizontal: AppSpacing.md,
    paddingVertical: 4,
    borderRadius: AppRadii.pill,
    backgroundColor: AppColors.accent,
  },
  cutText: {
    ...AppType.caption,
    fontFamily: 'DMSans_700Bold',
    color: AppColors.textPrimary,
  },
});

import { FamilyTabBar, type FamilyTab } from '@/components/family/family-tab-bar';
import { ThemedText } from '@/components/themed-text';
import { SettingsGroup } from '@/components/settings/settings-list';
import { FrostedScreen, withTopInset } from '@/components/ui/frosted-screen';
import { HanetButton } from '@/components/ui/hanet-button';
import { HanetSegmented } from '@/components/ui/hanet-auth-fields';
import { HanetDialog, dialogStyles } from '@/components/ui/hanet-dialog';
import { MessageCard } from '@/components/ui/message-card';
import { PageHeader } from '@/components/ui/page-header';
import { StripedPill } from '@/components/ui/stripes';
import { DEMO_INSTITUTION, DEMO_WARDS, demoOverview } from '@/constants/family-demo';
import { AppColors, AppRadii, AppRowPressed, AppSpacing, AppType } from '@/constants/design-tokens';
import { t } from '@/i18n';
import { describeAuthError, getGreetingProfile, useSession } from '@/services/auth-service';
import { cached, dropCached, useCached } from '@/services/cache';
import { DEADLINE_TYPES } from '@/services/ical-service';
import {
  firstName,
  getMyWards,
  getWardOverview,
  leaveWard,
  type Ward,
  type WardEvent,
  type WardOverview,
} from '@/services/family-service';
import { currentSemester, setGradeBookSchoolYear, subjectAverage, type Period } from '@/services/grade-book';
import { formatGrade } from '@/services/grades';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TabBarMinimizeProvider, useMinimizeOnScroll } from 'expo-glass-tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Inicio Familias (HaNet Familias, functions/family.js): what a guardian sees
// of each student they follow. Its own bottom bar (FamilyTabBar): Inicio,
// Calendar, Notas, Avisos and the student switcher.

type WardsState = { institutionName: string | null; wards: Ward[] };

function dayLabel(ms: number) {
  return new Date(ms).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
}

function clock(ms: number) {
  return new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function sameDay(a: number, b: number) {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function eventWhen(event: WardEvent) {
  if (!event.startDate) return '';
  if (DEADLINE_TYPES.includes(event.type)) return t('family.hastaLasTime', { time: clock(event.startDate) });
  return clock(event.startDate);
}

function initialOf(name: string) {
  return (name.trim()[0] ?? '·').toUpperCase();
}

// The bar drops its labels while the page scrolls down (expo-glass-tabs).
export default function FamilyScreen() {
  return (
    <TabBarMinimizeProvider>
      <FamilyHome />
    </TabBarMinimizeProvider>
  );
}

function FamilyHome() {
  const onScroll = useMinimizeOnScroll();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, initializing, signOut } = useSession();
  // Panel HNT → "Probar HaNet Familias": sample students, nothing from the backend.
  const demo = useLocalSearchParams<{ demo?: string }>().demo === '1';

  const keptWards = useCached<WardsState>(user ? 'family-wards' : null);
  const [wardsState, setWardsState] = useState<WardsState | null>(null);
  const [wardsError, setWardsError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<FamilyTab>('home');
  const [overviews, setOverviews] = useState<Record<string, WardOverview>>({});
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [greeting, setGreeting] = useState('');
  const [period, setPeriod] = useState<Period>(() => currentSemester());
  const [picking, setPicking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!initializing && !user) router.replace('/onboarding');
  }, [initializing, router, user]);

  useEffect(() => {
    if (!user) return;
    void getGreetingProfile(user).then(profile => setGreeting(profile.firstName)).catch(() => undefined);
  }, [user]);

  const loadWards = useCallback(() => {
    if (demo) {
      setWardsState({ institutionName: DEMO_INSTITUTION, wards: DEMO_WARDS });
      return Promise.resolve();
    }
    dropCached('family-wards');
    return cached('family-wards', getMyWards).then(
      value => { setWardsState(value); setWardsError(null); },
      cause => setWardsError(describeAuthError(cause, t('family.noPudimosCargarATus'))),
    );
  }, [demo]);

  // Back from "Agregar estudiante", or a student just confirmed.
  useFocusEffect(useCallback(() => { if (user) void loadWards(); }, [loadWards, user]));

  const state = wardsState ?? (demo ? null : keptWards) ?? null;
  const wards = useMemo(() => state?.wards ?? [], [state]);
  const ward = wards.find(item => item.uid === selected) ?? wards[0] ?? null;

  const loadOverview = useCallback((uid: string) => (demo ? Promise.resolve(demoOverview(uid, Date.now())) : getWardOverview(uid)).then(
    (value) => {
      setOverviews(current => ({ ...current, [uid]: value }));
      setNow(Date.now());
      setOverviewError(null);
    },
    cause => setOverviewError(describeAuthError(cause, t('family.noPudimosCargarSuInformacion'))),
  ), [demo]);

  useEffect(() => {
    if (ward?.status === 'active') void loadOverview(ward.uid);
  }, [loadOverview, ward?.status, ward?.uid]);

  const overview = ward ? overviews[ward.uid] : undefined;
  // Notas splits the semesters at the institution's own date.
  if (overview) setGradeBookSchoolYear(overview.grades.schoolYear);

  const nextStudent = () => {
    if (wards.length < 2 || !ward) return;
    const index = wards.findIndex(item => item.uid === ward.uid);
    setSelected(wards[(index + 1) % wards.length].uid);
  };

  const leave = async () => {
    if (!ward || busy) return;
    if (demo) { setLeaving(false); return; }
    setBusy(true);
    try {
      await leaveWard(ward.uid);
      setLeaving(false);
      setPicking(false);
      setSelected(null);
      await loadWards();
    } catch (cause) {
      setOverviewError(describeAuthError(cause, t('family.noPudimosQuitarElVinculo')));
      setLeaving(false);
    } finally {
      setBusy(false);
    }
  };

  const name = ward ? firstName(ward.name) : '';

  let content: React.ReactNode;
  if (!state && wardsError) {
    content = <MessageCard message={wardsError} onRetry={() => void loadWards()} />;
  } else if (!state) {
    content = <MessageCard message={t('common.cargando')} />;
  } else if (!ward) {
    content = (
      <View style={styles.stack}>
        <MessageCard message={t('family.noEstasVinculadoConNingun')} />
        <HanetButton label={t('family.agregarEstudiante')} variant="accent" onPress={() => router.push('/family-link')} />
      </View>
    );
  } else if (ward.status === 'pending') {
    content = (
      <View style={styles.waitCard}>
        <View style={styles.waitIcon}><Ionicons name="time-outline" size={26} color={AppColors.accent} /></View>
        <ThemedText style={styles.waitTitle}>{t('family.faltaQueNameConfirme', { name })}</ThemedText>
        <ThemedText style={styles.waitBody}>{t('family.leAvisamosCuandoConfirmeQue')}</ThemedText>
        <HanetButton label={t('family.revisar')} variant="surface" onPress={() => void loadWards()} />
      </View>
    );
  } else if (!overview) {
    content = overviewError
      ? <MessageCard message={overviewError} onRetry={() => void loadOverview(ward.uid)} />
      : <MessageCard message={t('common.cargando')} />;
  } else if (tab === 'home') {
    content = <HomeTab overview={overview} name={name} now={now} onOpen={setTab} />;
  } else if (tab === 'calendar') {
    content = <CalendarTab overview={overview} now={now} />;
  } else if (tab === 'grades') {
    content = <GradesTab overview={overview} name={name} period={period} onPeriod={setPeriod} />;
  } else {
    content = <MessageCard message={t('family.proximamenteLosAvisosDe')} />;
  }

  const title = tab === 'home' || !ward
    ? (greeting ? t('family.holaName', { name: greeting }) : t('family.hanetFamilias'))
    : tab === 'calendar'
      ? t('family.calendarDeName', { name })
      : tab === 'grades'
        ? t('family.notasDeName', { name })
        : t('family.avisos');

  return (
    <FrostedScreen style={styles.screen}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={withTopInset(styles.page, insets.top)} showsVerticalScrollIndicator={false}>
        <PageHeader
          eyebrow={ward ? [ward.name, ward.courseId].filter(Boolean).join(' · ') : t('family.hanetFamilias')}
          title={title}
          style={styles.header}
        />
        {demo && (
          <View style={styles.demoBanner}>
            <Ionicons name="flask-outline" size={18} color={AppColors.accent} />
            <ThemedText style={styles.demoText}>{t('family.vistaDePruebaConDatos')}</ThemedText>
          </View>
        )}
        {content}
        {tab === 'home' && (
          <Pressable
            accessibilityRole="button"
            onPress={() => (demo ? (router.canGoBack() ? router.back() : router.replace('/hnt-admin')) : void signOut())}
            style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
          >
            <ThemedText style={styles.signOutText}>{demo ? t('family.salirDeLaPrueba') : t('common.cerrarSesion')}</ThemedText>
          </Pressable>
        )}
      </Animated.ScrollView>

      {!!ward && (
        <FamilyTabBar
          tab={tab}
          onTab={setTab}
          studentInitial={initialOf(ward.name)}
          studentName={ward.name}
          canCycle={wards.length > 1}
          onOpenStudents={() => setPicking(true)}
          onNextStudent={nextStudent}
        />
      )}

      <HanetDialog visible={picking} onRequestClose={() => setPicking(false)} dismissOnBackdrop title={t('family.tusEstudiantes')}>
        <View style={styles.pickList}>
          {wards.map(item => (
            <Pressable
              key={item.uid}
              accessibilityRole="radio"
              accessibilityState={{ selected: item.uid === ward?.uid }}
              onPress={() => { setSelected(item.uid); setPicking(false); }}
              style={({ pressed }) => [styles.pickRow, pressed && AppRowPressed]}
            >
              <View style={[styles.pickAvatar, item.uid === ward?.uid && styles.pickAvatarOn]}>
                <ThemedText style={[styles.pickInitial, item.uid === ward?.uid && styles.pickInitialOn]}>{initialOf(item.name)}</ThemedText>
              </View>
              <View style={styles.flex}>
                <ThemedText numberOfLines={1} style={styles.pickName}>{item.name}</ThemedText>
                <ThemedText numberOfLines={1} style={styles.pickMeta}>
                  {item.status === 'pending' ? t('family.esperaSuConfirmacion') : item.courseId ?? ''}
                </ThemedText>
              </View>
              {item.uid === ward?.uid && <Ionicons name="checkmark" size={20} color={AppColors.accent} />}
            </Pressable>
          ))}
        </View>
        {wards.length > 1 && <ThemedText style={styles.pickHint}>{t('family.consejoTocaDosVecesEl')}</ThemedText>}
        <View style={styles.pickActions}>
          <HanetButton label={t('family.agregarEstudiante')} variant="accent" disabled={demo} onPress={() => { setPicking(false); router.push('/family-link'); }} style={dialogStyles.action} />
          {!!ward && (
            <HanetButton label={t('family.dejarDeVerAName', { name })} variant="surface" onPress={() => { setPicking(false); setLeaving(true); }} style={dialogStyles.action} />
          )}
        </View>
      </HanetDialog>

      <HanetDialog
        visible={leaving}
        onRequestClose={() => !busy && setLeaving(false)}
        dismissOnBackdrop={!busy}
        title={t('family.dejarDeVerAName2', { name })}
        body={t('family.yaNoVasAVer')}
      >
        <View style={styles.pickActions}>
          <HanetButton label={busy ? t('family.quitando') : t('family.quitarMiVinculo')} variant="accent" disabled={busy} onPress={() => void leave()} style={dialogStyles.action} />
          <HanetButton label={t('common.cancelar')} variant="surface" disabled={busy} onPress={() => setLeaving(false)} style={dialogStyles.action} />
        </View>
      </HanetDialog>
    </FrostedScreen>
  );
}

function HomeTab({ overview, name, now, onOpen }: { overview: WardOverview; name: string; now: number; onOpen: (tab: FamilyTab) => void }) {
  const next = overview.calendar.find(event => (event.startDate ?? 0) >= now - 3600000);
  const nowClock = clock(now);
  const current = overview.today.find(block => block.start <= nowClock && block.end > nowClock);
  const upcoming = overview.today.find(block => block.start > nowClock);
  const graded = overview.grades.subjects.filter(subject => subject.grades.length > 0).length;

  return (
    <View style={styles.stack}>
      <Pressable accessibilityRole="button" onPress={() => onOpen('calendar')} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
        <ThemedText style={styles.tileEyebrow}>{t('family.calendar')}</ThemedText>
        {next ? (
          <>
            <ThemedText style={styles.tileTitle}>{next.title}</ThemedText>
            <ThemedText style={styles.tileMeta}>
              {[next.startDate ? dayLabel(next.startDate) : '', eventWhen(next), next.type].filter(Boolean).join(' · ')}
            </ThemedText>
          </>
        ) : (
          <ThemedText style={styles.tileTitle}>{t('family.nadaEnLasProximasSemanas')}</ThemedText>
        )}
      </Pressable>

      <View style={styles.tiles}>
        <Pressable accessibilityRole="button" onPress={() => onOpen('grades')} style={({ pressed }) => [styles.tile, styles.half, pressed && styles.pressed]}>
          <ThemedText style={styles.tileEyebrow}>{t('family.notas')}</ThemedText>
          <ThemedText style={styles.tileTitle}>
            {overview.grades.on ? t('family.gradedAsignaturas', { count: graded }) : t('family.noActivo')}
          </ThemedText>
          {overview.grades.waiting > 0 && <StripedPill label={t('family.waitingEnCamino', { count: overview.grades.waiting })} />}
        </Pressable>
        <View style={[styles.tile, styles.half]}>
          <ThemedText style={styles.tileEyebrow}>{current ? t('family.ahora') : t('family.hoy')}</ThemedText>
          <ThemedText style={styles.tileTitle}>{(current ?? upcoming)?.subject ?? t('family.sinClases')}</ThemedText>
          {!!(current ?? upcoming) && (
            <ThemedText style={styles.tileMeta}>
              {current ? t('family.hastaLasTime', { time: current.end }) : t('family.aLasTime', { time: upcoming!.start })}
            </ThemedText>
          )}
        </View>
      </View>

      <MessageCard message={t('family.loQueVesEsLo', { name })} />
    </View>
  );
}

function CalendarTab({ overview, now }: { overview: WardOverview; now: number }) {
  const days = useMemo(() => {
    const groups: { day: number; events: WardEvent[] }[] = [];
    for (const event of overview.calendar) {
      if (!event.startDate) continue;
      const last = groups[groups.length - 1];
      if (last && sameDay(last.day, event.startDate)) last.events.push(event);
      else groups.push({ day: event.startDate, events: [event] });
    }
    return groups;
  }, [overview.calendar]);

  if (!days.length) return <MessageCard message={t('family.noHayNadaEnEl')} />;
  const today = now;
  return (
    <View style={styles.stack}>
      {days.map(group => (
        <SettingsGroup key={group.day} title={sameDay(group.day, today) ? t('family.hoyDate', { date: dayLabel(group.day) }) : dayLabel(group.day)}>
          {group.events.map(event => (
            <View key={event.id} style={styles.eventRow}>
              <ThemedText style={styles.eventTitle}>{event.title}</ThemedText>
              <ThemedText style={styles.eventMeta}>{[eventWhen(event), event.type, event.subject].filter(Boolean).join(' · ')}</ThemedText>
            </View>
          ))}
        </SettingsGroup>
      ))}
      <ThemedText style={styles.footnote}>{t('family.lasProximasTresSemanasDel')}</ThemedText>
    </View>
  );
}

function GradesTab({ overview, name, period, onPeriod }: { overview: WardOverview; name: string; period: Period; onPeriod: (period: Period) => void }) {
  if (!overview.grades.on) return <MessageCard message={t('family.notasNoEstaActivoEn')} />;
  const subjects = overview.grades.subjects;
  return (
    <View style={styles.stack}>
      <HanetSegmented<'1' | '2' | 'year'>
        accessibilityLabel={t('family.periodo')}
        value={String(period) as '1' | '2' | 'year'}
        onChange={value => onPeriod(value === 'year' ? 'year' : (Number(value) as 1 | 2))}
        options={[
          { value: '1', label: t('family.1erSemestre'), accessibilityLabel: t('family.1erSemestre') },
          { value: '2', label: t('family.2doSemestre'), accessibilityLabel: t('family.2doSemestre') },
          { value: 'year', label: t('family.anual'), accessibilityLabel: t('family.anual') },
        ]}
      />
      {overview.grades.waiting > 0 && (
        <View style={styles.waitingCard}>
          <ThemedText style={styles.waitingTitle}>{t('family.waitingNotasEnCamino', { count: overview.grades.waiting })}</ThemedText>
          <ThemedText style={styles.waitingBody}>
            {overview.grades.nextAt
              ? t('family.aparecenCuandoNameLasDestape', { name, date: `${dayLabel(overview.grades.nextAt)}, ${clock(overview.grades.nextAt)}` })
              : t('family.aparecenCuandoNameLasDestape2', { name })}
          </ThemedText>
        </View>
      )}
      {subjects.length ? (
        <SettingsGroup>
          {subjects.map((subject) => {
            const average = subjectAverage(subject.grades, period);
            return (
              <View key={subject.hallId} style={styles.subjectRow}>
                <View style={styles.flex}>
                  <ThemedText numberOfLines={1} style={styles.eventTitle}>{subject.subject}</ThemedText>
                  <ThemedText numberOfLines={1} style={styles.eventMeta}>{t('family.countNotas', { count: subject.grades.length })}</ThemedText>
                </View>
                <ThemedText style={styles.average}>{average === null ? '–' : formatGrade(average)}</ThemedText>
              </View>
            );
          })}
        </SettingsGroup>
      ) : (
        <MessageCard message={t('family.todaviaNoHayNotasPublicadas')} />
      )}
      <ThemedText style={styles.footnote}>{t('family.promedioAproximadoElOficialEs')}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AppColors.canvas },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: AppSpacing.lg, paddingBottom: 140, gap: AppSpacing.lg },
  header: { paddingBottom: AppSpacing.sm },
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: AppSpacing.md },
  tiles: { flexDirection: 'row', gap: AppSpacing.md },
  tile: { gap: AppSpacing.xs, padding: AppSpacing.lg, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.tile },
  half: { flex: 1 },
  tileEyebrow: { ...AppType.caption, color: AppColors.textOnLight, opacity: 0.7 },
  tileTitle: { ...AppType.title3, color: AppColors.textOnLight },
  tileMeta: { ...AppType.footnote, color: AppColors.textOnLight, opacity: 0.8 },
  waitCard: { alignItems: 'center', gap: AppSpacing.md, padding: AppSpacing.xl, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.surface },
  waitIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.accentTint },
  waitTitle: { ...AppType.title3, color: AppColors.textPrimary, textAlign: 'center' },
  waitBody: { ...AppType.callout, color: AppColors.textSecondary, textAlign: 'center' },
  eventRow: { gap: 2, paddingHorizontal: AppSpacing.lg, paddingVertical: AppSpacing.md },
  eventTitle: { ...AppType.body, fontFamily: 'DMSans_600SemiBold', color: AppColors.textPrimary },
  eventMeta: { ...AppType.footnote, color: AppColors.textSecondary },
  subjectRow: { flexDirection: 'row', alignItems: 'center', gap: AppSpacing.md, paddingHorizontal: AppSpacing.lg, paddingVertical: AppSpacing.md },
  average: { ...AppType.title3, color: AppColors.textPrimary, fontVariant: ['tabular-nums'] },
  waitingCard: { gap: 2, padding: AppSpacing.lg, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.surface },
  waitingTitle: { ...AppType.headline, color: AppColors.textPrimary },
  waitingBody: { ...AppType.footnote, color: AppColors.textSecondary },
  footnote: { ...AppType.footnote, color: AppColors.textSecondary, textAlign: 'center' },
  demoBanner: { flexDirection: 'row', alignItems: 'center', gap: AppSpacing.sm, padding: AppSpacing.md, marginBottom: AppSpacing.lg, borderRadius: AppRadii.lg, borderCurve: 'continuous', backgroundColor: AppColors.accentTint },
  demoText: { ...AppType.footnote, flex: 1, color: AppColors.textPrimary },
  signOut: { alignSelf: 'center', paddingVertical: AppSpacing.md, paddingHorizontal: AppSpacing.lg, marginTop: AppSpacing.lg },
  signOutText: { ...AppType.footnote, color: AppColors.textSecondary, textDecorationLine: 'underline' },
  pressed: { opacity: 0.7 },
  pickList: { borderRadius: AppRadii.md, overflow: 'hidden', backgroundColor: AppColors.surfaceMuted },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: AppSpacing.md, paddingHorizontal: AppSpacing.md, paddingVertical: AppSpacing.md },
  pickAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: AppColors.surface },
  pickAvatarOn: { backgroundColor: AppColors.controlActive },
  pickInitial: { ...AppType.headline, color: AppColors.textPrimary },
  pickInitialOn: { color: AppColors.controlOnActive },
  pickName: { ...AppType.body, fontFamily: 'DMSans_600SemiBold', color: AppColors.textPrimary },
  pickMeta: { ...AppType.footnote, color: AppColors.textSecondary },
  pickHint: { ...AppType.caption, color: AppColors.textSecondary, textAlign: 'center' },
  pickActions: { gap: AppSpacing.sm },
});

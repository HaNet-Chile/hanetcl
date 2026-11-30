import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { AGENDA_CHANNEL, ensureChannel, notifications } from './push-service';
import { isDeadline } from './ical-service';
import type { CalendarEvent } from './ical-service';
import { examActivities, syncWidgetExam } from './widget-service';
import { capitalize, t, weekdaysShort } from '@/i18n';

// The course's evaluations, 24 and 4 hours before: everywhere a local
// notification at both moments, scheduled on the phone from the Calendar it
// already loaded, and on an iPhone with Live Activities a countdown on the
// Lock Screen and in the Dynamic Island (started when the app opens within
// LIVE_WINDOW_MS of the test, since iOS only lets an app start one while it
// is open).
// Turned off in Configuraciones (only on this phone).

const ENABLED_KEY = 'hanet.examReminders';
const PREFIX = 'exam-';
const AHEAD = [
  { hours: 24, tag: '24h' },
  { hours: 4, tag: '4h' },
];
// Only the next weeks: iOS keeps at most 64 scheduled notifications.
const HORIZON_MS = 21 * 86_400_000;
// iOS ends a Live Activity 8 hours after it starts, whatever its content: one
// started the night before would be gone by the morning of the test. Within 7
// hours it lasts until the test starts (the 24 h notification covers the eve).
const LIVE_WINDOW_MS = 7 * 3_600_000;
// The countdown goes stale when the test starts: iOS redraws it as "Empezó"
// without the app (widgets/exam-activity.tsx), and the next sync ends it.

// Deadlines of the course (Tarea, Entrega) get two local notifications too:
// the day before at 19:00, and 3 hours before when that is after 9:00 (an
// earlier one is covered by the 7:00 summary). A Hall's tasks are left out:
// the server reminds whoever has not handed them in (remindTasksDueTomorrow).
// Turned off apart from the tests, also only on this phone.
const DUE_ENABLED_KEY = 'hanet.dueReminders';
const DUE_PREFIX = 'due-';
const DUE_HORIZON_MS = 14 * 86_400_000;
// So deadlines never crowd out the tests within iOS's 64.
const MAX_DUE = 20;

export function isEvaluation(event: CalendarEvent) {
  return event.eventType?.toLocaleLowerCase('es').startsWith(t('common.evaluacion')) ?? false;
}

export async function examRemindersEnabled() {
  try {
    return (await AsyncStorage.getItem(ENABLED_KEY)) !== '0';
  } catch {
    return true;
  }
}

export async function setExamRemindersEnabled(on: boolean, events?: CalendarEvent[]) {
  await AsyncStorage.setItem(ENABLED_KEY, on ? '1' : '0').catch(() => undefined);
  // The sync reads the switch: the tests' reminders go away, the deadlines' stay.
  await syncExamReminders(events ?? lastEvents);
}

export async function dueRemindersEnabled() {
  try {
    return (await AsyncStorage.getItem(DUE_ENABLED_KEY)) !== '0';
  } catch {
    return true;
  }
}

export async function setDueRemindersEnabled(on: boolean, events?: CalendarEvent[]) {
  await AsyncStorage.setItem(DUE_ENABLED_KEY, on ? '1' : '0').catch(() => undefined);
  await syncExamReminders(events ?? lastEvents);
}

function clock(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function subjectOf(event: CalendarEvent) {
  return event.subject || event.title;
}

/**
 * "Mar 10:15 · Sala 12": the Live Activity keeps its text until the app opens
 * again, so it names the day instead of "Mañana", which would be wrong after
 * midnight.
 */
function activityWhen(startsAt: Date, location?: string | null) {
  return `${capitalize(weekdaysShort()[startsAt.getDay()])} ${clock(startsAt)}${location ? ` · ${location}` : ''}`;
}

let lastEvents: CalendarEvent[] = [];
let running: Promise<void> = Promise.resolve();

/** Reschedules everything from the course's events; safe to call on every load. */
export function syncExamReminders(events: CalendarEvent[]) {
  lastEvents = events;
  // One sync at a time, so two loads in a row do not duplicate notifications.
  running = running.then(() => sync(events)).catch(error => console.warn('syncExamReminders', error instanceof Error ? error.message : error));
  return running;
}

async function sync(events: CalendarEvent[]) {
  const now = new Date();
  const [enabled, dueEnabled] = await Promise.all([examRemindersEnabled(), dueRemindersEnabled()]);
  const deadlines = dueEnabled
    ? events
      .filter(event => isDeadline(event) && !event.taskId && !event.cancelled && event.startDate.getTime() > now.getTime() && event.startDate.getTime() < now.getTime() + DUE_HORIZON_MS)
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    : [];
  const upcoming = enabled
    ? events
      .filter(event => isEvaluation(event) && !event.cancelled && event.startDate.getTime() > now.getTime() && event.startDate.getTime() < now.getTime() + HORIZON_MS)
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    : [];

  const next = events.find(event => isEvaluation(event) && !event.cancelled && event.startDate.getTime() > now.getTime());
  syncWidgetExam(next && enabled ? { subject: subjectOf(next), startsAt: next.startDate.getTime() } : null);

  // The notifications first and apart: a Live Activity that iOS refuses or
  // that never answers (a re-signed build) must not leave the test without them.
  const results = await Promise.allSettled([scheduleNotifications(upcoming, now), scheduleDeadlines(deadlines, now), syncLiveActivity(upcoming, now)]);
  for (const result of results) {
    if (result.status === 'rejected') console.warn('syncExamReminders', result.reason instanceof Error ? result.reason.message : result.reason);
  }
}

async function scheduleNotifications(upcoming: CalendarEvent[], now: Date) {
  const module = notifications();
  if (!module) return;
  if ((await module.getPermissionsAsync()).status !== 'granted') return;
  await ensureChannel(module);

  const scheduled = await module.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter(request => request.identifier.startsWith(PREFIX))
    .map(request => module.cancelScheduledNotificationAsync(request.identifier)));

  for (const event of upcoming) {
    for (const { hours, tag } of AHEAD) {
      const at = new Date(event.startDate.getTime() - hours * 3_600_000);
      if (at.getTime() <= now.getTime() + 60_000) continue;
      await module.scheduleNotificationAsync({
        identifier: `${PREFIX}${event.id}-${tag}`,
        content: {
          title: hours === 24 ? t('services.examReminders.mananaPruebaDeSubjectof', { subjectOf: subjectOf(event) }) : t('services.examReminders.en4HorasPruebaDe', { subjectOf: subjectOf(event) }),
          body: `${event.title} · ${clock(event.startDate)}${event.location ? ` · ${event.location}` : ''}`,
          data: { url: `/event-info?id=${encodeURIComponent(event.id)}&canEdit=0` },
          sound: 'default',
          ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}),
        },
        trigger: { type: module.SchedulableTriggerInputTypes.DATE, date: at, ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}) },
      });
    }
  }
}

/** When a deadline's two reminders go: the day before at 19:00, and 3 hours before from 9:00 on. */
export function deadlineReminderTimes(due: Date) {
  const dayBefore = new Date(due);
  dayBefore.setDate(dayBefore.getDate() - 1);
  dayBefore.setHours(19, 0, 0, 0);
  const soon = new Date(due.getTime() - 3 * 3_600_000);
  const sameDay = soon.getHours() >= 9 && soon.toDateString() === due.toDateString() ? soon : null;
  return [
    { at: dayBefore, tag: 'day' as const },
    ...(sameDay ? [{ at: sameDay, tag: '3h' as const }] : []),
  ];
}

async function scheduleDeadlines(deadlines: CalendarEvent[], now: Date) {
  const module = notifications();
  if (!module) return;
  if ((await module.getPermissionsAsync()).status !== 'granted') return;
  await ensureChannel(module);

  const scheduled = await module.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter(request => request.identifier.startsWith(DUE_PREFIX))
    .map(request => module.cancelScheduledNotificationAsync(request.identifier)));

  let count = 0;
  for (const event of deadlines) {
    for (const { at, tag } of deadlineReminderTimes(event.startDate)) {
      if (at.getTime() <= now.getTime() + 60_000 || count >= MAX_DUE) continue;
      count += 1;
      await module.scheduleNotificationAsync({
        identifier: `${DUE_PREFIX}${event.id}-${tag}`,
        content: {
          title: tag === 'day' ? t('services.examReminders.mananaSeEntregaTitle', { title: event.title }) : t('services.examReminders.en3HorasSeEntrega', { title: event.title }),
          body: [event.subject, t('services.icalService.hastaLasTime', { time: clock(event.startDate) })].filter(Boolean).join(' · '),
          data: { url: `/event-info?id=${encodeURIComponent(event.id)}&canEdit=0` },
          sound: 'default',
          ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}),
        },
        trigger: { type: module.SchedulableTriggerInputTypes.DATE, date: at, ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}) },
      });
    }
  }
}

async function syncLiveActivity(upcoming: CalendarEvent[], now: Date) {
  const factory = examActivities();
  if (!factory) return;
  try {
    const soon = upcoming.find(event => event.startDate.getTime() - now.getTime() <= LIVE_WINDOW_MS) ?? null;
    const known = await activityTests();
    const kept: Record<string, string> = {};
    let shown = false;
    for (const instance of factory.getInstances()) {
      // Each one is checked by the test it counts down to.
      const id = instance.getId();
      if (soon && known[id] === soon.id && !shown) {
        shown = true;
        kept[id] = soon.id;
        await instance.update(activityProps(soon), soon.startDate);
      } else {
        await instance.end('immediate');
      }
    }
    if (soon && !shown) {
      const instance = factory.start(activityProps(soon), `hanetcl://event-info?id=${encodeURIComponent(soon.id)}&canEdit=0`, soon.startDate);
      kept[instance.getId()] = soon.id;
    }
    await AsyncStorage.setItem(ACTIVITIES_KEY, JSON.stringify(kept)).catch(() => undefined);
  } catch (error) {
    // Live Activities turned off, or a phone without them: the notifications are enough.
    console.warn('syncLiveActivity', error instanceof Error ? error.message : error);
  }
}

// Which test each running Live Activity counts down to (activity id → event id).
const ACTIVITIES_KEY = 'hanet.examActivities';

async function activityTests(): Promise<Record<string, string>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(ACTIVITIES_KEY)) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function activityProps(event: CalendarEvent) {
  return { id: event.id, subject: subjectOf(event), title: event.title, startsAt: event.startDate.getTime(), when: activityWhen(event.startDate, event.location) };
}

// Sistema HaNet UI (Panel HNT): the same notification and Live Activity with
// an example test, to check how they look without waiting for a real one.

const PREVIEW_ID = 'preview-exam';

/** The 24 h or 4 h reminder, a few seconds from now. False without permission. */
export async function previewExamReminder(hours: 24 | 4) {
  const module = notifications();
  if (!module) return false;
  let { status } = await module.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await module.requestPermissionsAsync());
  if (status !== 'granted') return false;
  await ensureChannel(module);
  const startsAt = new Date(Date.now() + hours * 3_600_000);
  await module.scheduleNotificationAsync({
    identifier: `${PREVIEW_ID}-${hours}h`,
    content: {
      title: hours === 24 ? t('services.examReminders.mananaPruebaDeMatematica') : t('services.examReminders.en4HorasPruebaDe2'),
      body: t('services.examReminders.ejemploFuncionesCuadraticasClockSala', { clock: clock(startsAt) }),
      sound: 'default',
      ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}),
    },
    trigger: { type: module.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}) },
  });
  return true;
}

/** A Live Activity for an example test in some minutes (4 hours by default); null where they do not exist. */
export function previewExamActivity(minutes = 240) {
  const factory = examActivities();
  if (!factory) return null;
  const startsAt = Date.now() + minutes * 60_000;
  const instance = factory.start(
    { id: PREVIEW_ID, subject: 'Matemática', title: t('services.examReminders.ejemploFuncionesCuadraticas'), startsAt, when: activityWhen(new Date(startsAt), t('services.examReminders.sala12')) },
    undefined,
    new Date(startsAt),
  );
  return () => void instance.end('immediate');
}

/** The 7:00 summary as it arrives, a few seconds from now (the real one comes from the server). */
export async function previewMorningSummary() {
  const module = notifications();
  if (!module) return false;
  let { status } = await module.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await module.requestPermissionsAsync());
  if (status !== 'granted') return false;
  await ensureChannel(module);
  await module.scheduleNotificationAsync({
    identifier: 'preview-morning',
    content: {
      title: t('services.examReminders.hoyTienesUnaPruebaLunes'),
      body: t('services.examReminders.pruebaMatematicaALas10'),
      sound: 'default',
      ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}),
    },
    trigger: { type: module.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, ...(Platform.OS === 'android' ? { channelId: AGENDA_CHANNEL } : {}) },
  });
  return true;
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { ACHIEVEMENTS, FIRST_VISIT_ROUTES } from '@/constants/achievements';
import type { Achievement } from '@/constants/achievements';
import { t } from '@/i18n';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from './firebase';
import { restoreCourseSchedule } from './schedule-service';

// Logros: what each account has done, worked out against the catalog in
// constants/achievements.ts. The phone keeps its own copy per account (so it
// works without internet) and syncs it with the account's record on the
// server (syncMyAchievements, functions/achievements.js), which merges both
// without losing anything: reinstalling or changing phone keeps the logros.

const PREFIX = 'hn-achievements:';
/** Days kept for the streak: enough for the longest one in the catalog. */
const KEEP_DAYS = 400;

export type AchievementState = {
  /** Local days ("AAAA-MM-DD") with HaNet opened, oldest first. */
  days: string[];
  bestStreak: number;
  /** Counters (`reactions`, `pollVotes`…) and first times (`first:calendar` = 1). */
  counters: Record<string, number>;
  /** When each logro was earned (ISO). */
  earned: Record<string, string>;
  /** Earned logros already looked at; the rest show as new. */
  seen: string[];
  /** What each counter already counted (a post, an event), so undoing and redoing counts once. */
  counted?: Record<string, string[]>;
  /** Earned logros the in-app notice already told about. */
  announced?: string[];
  /** Days without classes for this account's course (suspensions), "AAAA-MM-DD". */
  restDays?: string[];
  /** The institution's school year, when it set one: the days outside it don't cut a streak. */
  schoolYear?: { start: string; end: string } | null;
};

const EMPTY: AchievementState = { days: [], bestStreak: 0, counters: {}, earned: {}, seen: [] };

const memory = new Map<string, AchievementState>();
const listeners = new Set<() => void>();
let queue: Promise<unknown> = Promise.resolve();
/** Accounts already synced with the server since the app opened. */
const synced = new Set<string>();
let syncTimer: ReturnType<typeof setTimeout> | null = null;
/** A change waits this long before going to the server, so a burst is one call. */
const SYNC_DELAY_MS = 5000;

function dayKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function previousDay(date: Date) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() - 1);
  return copy;
}

/**
 * Days that never cut a streak (nor add to it unless HaNet was opened):
 * Saturdays and Sundays, days without classes for the course, and the
 * vacation outside the school year.
 */
function bridgeFor(state: AchievementState) {
  const rest = new Set(state.restDays ?? []);
  const year = state.schoolYear;
  return (date: Date) => {
    if (date.getDay() === 0 || date.getDay() === 6) return true;
    const key = dayKey(date);
    return rest.has(key) || (!!year && (key < year.start || key > year.end));
  };
}

function streakEndingOn(state: AchievementState, end: Date) {
  const days = new Set(state.days);
  const bridges = bridgeFor(state);
  let count = 0;
  let cursor = end;
  for (let guard = 0; guard < KEEP_DAYS + 10; guard += 1) {
    if (days.has(dayKey(cursor))) count += 1;
    else if (!bridges(cursor)) break;
    cursor = previousDay(cursor);
  }
  return count;
}

/**
 * The streak still running: today counts if HaNet was opened, and until the
 * day ends yesterday's streak stays alive.
 */
export function currentStreak(state: AchievementState, now = new Date()) {
  if (state.days.includes(dayKey(now)) || bridgeFor(state)(now)) return streakEndingOn(state, now);
  return streakEndingOn(state, previousDay(now));
}

export function metricValue(state: AchievementState, metric: string) {
  if (metric === 'streak') return Math.max(state.bestStreak, currentStreak(state));
  if (metric === 'days') return state.days.length;
  if (metric === 'firsts') {
    return ACHIEVEMENTS.filter(item => item.metric.startsWith('first:') && state.earned[item.id]).length;
  }
  return state.counters[metric] ?? 0;
}

export function progressOf(state: AchievementState, achievement: Achievement) {
  const value = Math.min(metricValue(state, achievement.metric), achievement.goal);
  return { value, goal: achievement.goal, ratio: achievement.goal ? value / achievement.goal : 0 };
}

/** Earns whatever the state now reaches. "Conoces HaNet" goes last, after the first times. */
function settle(state: AchievementState) {
  const earned = { ...state.earned };
  const at = new Date().toISOString();
  const ordered = [...ACHIEVEMENTS].sort((a, b) => Number(a.metric === 'firsts') - Number(b.metric === 'firsts'));
  let added = false;
  for (const achievement of ordered) {
    if (earned[achievement.id]) continue;
    if (metricValue({ ...state, earned }, achievement.metric) >= achievement.goal) {
      earned[achievement.id] = at;
      added = true;
    }
  }
  return added ? { ...state, earned } : state;
}

function storageKey(uid: string) {
  return `${PREFIX}${uid}`;
}

async function load(uid: string): Promise<AchievementState> {
  const kept = memory.get(uid);
  if (kept) return kept;
  let state = EMPTY;
  try {
    const raw = await AsyncStorage.getItem(storageKey(uid));
    if (raw) state = { ...EMPTY, ...(JSON.parse(raw) as Partial<AchievementState>) };
  } catch {
    // A broken record starts over rather than breaking the profile.
  }
  if (!memory.has(uid)) memory.set(uid, state);
  if (!synced.has(uid)) {
    synced.add(uid);
    setTimeout(() => void syncAchievements(uid), 0);
  }
  return memory.get(uid)!;
}

function union(a: string[] = [], b: string[] = []) {
  return [...new Set([...a, ...b])];
}

/** Two records as one, the same way the server merges them. */
function mergeStates(a: AchievementState, b: AchievementState): AchievementState {
  const counted: Record<string, string[]> = { ...a.counted };
  for (const [metric, list] of Object.entries(b.counted ?? {})) counted[metric] = union(counted[metric], list).slice(-500);
  const counters: Record<string, number> = { ...a.counters };
  for (const [key, value] of Object.entries(b.counters)) counters[key] = Math.max(counters[key] ?? 0, value);
  for (const [metric, list] of Object.entries(counted)) counters[metric] = Math.max(counters[metric] ?? 0, list.length);
  const earned: Record<string, string> = { ...a.earned };
  for (const [id, at] of Object.entries(b.earned)) if (!earned[id] || at < earned[id]) earned[id] = at;
  return {
    days: union(a.days, b.days).sort().slice(-KEEP_DAYS),
    bestStreak: Math.max(a.bestStreak, b.bestStreak),
    counters,
    earned,
    seen: union(a.seen, b.seen),
    announced: union(a.announced, b.announced),
    counted,
    restDays: union(a.restDays, b.restDays).sort().slice(-KEEP_DAYS),
    schoolYear: a.schoolYear !== undefined ? a.schoolYear : b.schoolYear,
  };
}

/**
 * Sends this phone's record and takes back the merged one. Without internet
 * (or signed out) it just waits for the next change or the next opening.
 */
async function syncAchievements(uid: string) {
  if (auth.currentUser?.uid !== uid) return;
  const local = await load(uid);
  let server: AchievementState;
  try {
    const result = await httpsCallable<{ state: AchievementState }, { state: AchievementState }>(functions, 'syncMyAchievements')({ state: local });
    server = { ...EMPTY, ...result.data.state };
  } catch {
    synced.delete(uid);
    return;
  }
  if (auth.currentUser?.uid !== uid) return;
  await update(state => mergeStates(state, server), { sync: false });
  // Something only this phone had (or a logro earned just now): send it back.
  if (JSON.stringify(memory.get(uid)) !== JSON.stringify(mergeStates(server, server))) scheduleSync();
}

function scheduleSync() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    const uid = auth.currentUser?.uid;
    if (uid) void syncAchievements(uid);
  }, SYNC_DELAY_MS);
}

/** Changes the signed-in account's record, one change at a time. */
function update(change: (state: AchievementState) => AchievementState, { sync = true } = {}) {
  const uid = auth.currentUser?.uid;
  if (!uid) return Promise.resolve();
  const run = queue.then(async () => {
    const before = await load(uid);
    const next = settle(change(before));
    if (next === before) return;
    memory.set(uid, next);
    if (sync) scheduleSync();
    listeners.forEach(listener => listener());
    await AsyncStorage.setItem(storageKey(uid), JSON.stringify(next)).catch(() => undefined);
  });
  queue = run.catch(() => undefined);
  return run.catch(() => undefined);
}

/** HaNet was opened (or came back to the front) today. */
export function noteAppOpened() {
  return update(state => {
    const today = dayKey(new Date());
    if (state.days.includes(today)) return state;
    const days = [...state.days, today].slice(-KEEP_DAYS);
    const next = { ...state, days };
    return { ...next, bestStreak: Math.max(state.bestStreak, currentStreak(next)) };
  });
}

/**
 * Keeps the course's suspensions (the timetable the phone last saw only has
 * the ones that haven't ended, so they're kept here as they come) and the
 * school year, so neither cuts a streak.
 */
export async function noteSchoolDays() {
  const schedule = await restoreCourseSchedule().catch(() => undefined);
  const suspended: string[] = [];
  for (const change of schedule?.changes ?? []) {
    if (change.kind !== 'suspended') continue;
    const cursor = new Date(`${change.from}T12:00:00`);
    for (let guard = 0; guard < 120 && dayKey(cursor) <= change.to; guard += 1) {
      suspended.push(dayKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  if (!suspended.length) return;
  return update(state => {
    const rest = new Set(state.restDays ?? []);
    const before = rest.size;
    suspended.forEach(day => rest.add(day));
    return rest.size === before ? state : { ...state, restDays: [...rest].sort().slice(-KEEP_DAYS) };
  });
}

/** The institution's school year (getMyGradeBook brings it). */
export function noteSchoolYear(year: { start: string; end: string } | null | undefined) {
  return update(state => {
    const next = year ? { start: year.start, end: year.end } : null;
    if (JSON.stringify(next) === JSON.stringify(state.schoolYear ?? null)) return state;
    return { ...state, schoolYear: next };
  });
}

/**
 * One more of something that counts (a reaction, a vote, a sign-up…). With
 * the post's, event's or task's id, the same one counts once.
 */
export function noteAction(metric: 'reactions' | 'pollVotes' | 'eventSignups' | 'taskSubmissions', id?: string) {
  return update(state => {
    const counted = state.counted?.[metric] ?? [];
    if (id && counted.includes(id)) return state;
    return {
      ...state,
      counters: { ...state.counters, [metric]: (state.counters[metric] ?? 0) + 1 },
      counted: id ? { ...state.counted, [metric]: [...counted, id].slice(-500) } : state.counted,
    };
  });
}

/** The first time with a part of HaNet. */
export function noteFirst(key: string) {
  const metric = `first:${key}`;
  return update(state => (state.counters[metric] ? state : { ...state, counters: { ...state.counters, [metric]: 1 } }));
}

/** A screen was opened: its first visit may earn a logro. */
export function noteRoute(pathname: string) {
  const match = FIRST_VISIT_ROUTES.find(route => pathname.startsWith(route.prefix));
  if (match) void noteFirst(match.key);
}

export function markAchievementsSeen(ids: string[]) {
  return update(state => {
    const seen = new Set(state.seen);
    ids.forEach(id => { if (state.earned[id]) seen.add(id); });
    return seen.size === state.seen.length ? state : { ...state, seen: [...seen] };
  });
}

/** Earned logros the in-app notice hasn't told about yet, oldest first. */
export function unannouncedAchievements(state: AchievementState) {
  const told = new Set([...(state.announced ?? []), ...state.seen]);
  return Object.entries(state.earned).filter(([id]) => !told.has(id)).sort((a, b) => a[1].localeCompare(b[1])).map(([id]) => id);
}

export function markAchievementsAnnounced(ids: string[]) {
  return update(state => ({ ...state, announced: [...new Set([...(state.announced ?? []), ...ids])] }));
}

export function unseenAchievements(state: AchievementState) {
  return Object.keys(state.earned).filter(id => !state.seen.includes(id));
}

/** The signed-in account's record, kept up to date while the screen is open. */
export function useAchievements(): AchievementState | null {
  const uid = auth.currentUser?.uid ?? null;
  const [state, setState] = useState<{ uid: string; value: AchievementState } | null>(() => {
    const kept = uid ? memory.get(uid) : undefined;
    return uid && kept ? { uid, value: kept } : null;
  });

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const refresh = () => {
      const kept = memory.get(uid);
      if (active && kept) setState({ uid, value: kept });
    };
    void load(uid).then(refresh);
    listeners.add(refresh);
    return () => {
      active = false;
      listeners.delete(refresh);
    };
  }, [uid]);

  return uid && state?.uid === uid ? state.value : null;
}

/** "3 de diciembre de 2026". */
export function earnedDate(iso: string) {
  return new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "3 de 7 días", "12 de 25". */
export function progressLabel(state: AchievementState, achievement: Achievement) {
  const { value, goal } = progressOf(state, achievement);
  return achievement.unit === 'days' ? t('achievements.valueDeGoalDias', { value, goal }) : t('achievements.valueDeGoal', { value, goal });
}

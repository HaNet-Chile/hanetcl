import type { Ionicons } from '@expo/vector-icons';
import { t } from '@/i18n';

// Logros: the catalog. Every badge is data here, never code of its own: a
// metric that services/achievements.ts keeps (a streak, a counter or a first
// time), the goal that earns it, and how it is drawn. A new logro is a new
// line. Categories group them on the page; `special` waits for the ones of an
// institution or of the Aniversario.

export type AchievementCategory = 'streak' | 'participation' | 'first' | 'special';

/**
 * What a logro measures:
 * - `streak`: the best run of days opening HaNet (weekends don't cut it).
 * - `days`: days with HaNet opened, in total.
 * - `firsts`: how many of the "first time" logros are earned.
 * - anything else: a counter (`reactions`, `pollVotes`…) or a first time
 *   (`first:calendar`), which counts 1 once it happens.
 */
export type AchievementMetric = 'streak' | 'days' | 'firsts' | string;

export type Achievement = {
  id: string;
  category: AchievementCategory;
  metric: AchievementMetric;
  goal: number;
  title: string;
  /** Once earned, how it was earned ("Ganaste este logro al…"). */
  earned: string;
  /** Before, what it takes. */
  howTo: string;
  /** The big number on the badge, or an icon. */
  mark: { number: string } | { icon: keyof typeof Ionicons.glyphMap };
  /** The unit under the progress ("3 de 7 días"). */
  unit?: 'days' | 'times';
};

const streak = (goal: number, title: string): Achievement => ({
  id: `streak-${goal}`,
  category: 'streak',
  metric: 'streak',
  goal,
  title,
  earned: goal === 1 ? t('achievements.catalog.streakEarnedFirst') : t('achievements.catalog.streakEarned', { goal }),
  howTo: goal === 1 ? t('achievements.catalog.streakHowToFirst') : t('achievements.catalog.streakHowTo', { goal }),
  mark: { number: String(goal) },
  unit: 'days',
});

const first = (key: string, title: string, earned: string, howTo: string, icon: keyof typeof Ionicons.glyphMap): Achievement => ({
  id: `first-${key}`,
  category: 'first',
  metric: `first:${key}`,
  goal: 1,
  title,
  earned,
  howTo,
  mark: { icon },
});

export const ACHIEVEMENTS: Achievement[] = [
  // Racha
  streak(1, t('achievements.catalog.streak1')),
  streak(7, t('achievements.catalog.streak7')),
  streak(15, t('achievements.catalog.streak15')),
  streak(30, t('achievements.catalog.streak30')),
  streak(60, t('achievements.catalog.streak60')),
  streak(90, t('achievements.catalog.streak90')),
  streak(180, t('achievements.catalog.streak180')),

  // Participación: lo que se hace en HaNet, no solo abrirla.
  { id: 'reactions-1', category: 'participation', metric: 'reactions', goal: 1, title: t('achievements.catalog.reactions1Title'), earned: t('achievements.catalog.reactions1Earned'), howTo: t('achievements.catalog.reactions1HowTo'), mark: { icon: 'heart' }, unit: 'times' },
  { id: 'reactions-25', category: 'participation', metric: 'reactions', goal: 25, title: t('achievements.catalog.reactions25Title'), earned: t('achievements.catalog.reactions25Earned'), howTo: t('achievements.catalog.reactions25HowTo'), mark: { number: '25' }, unit: 'times' },
  { id: 'polls-1', category: 'participation', metric: 'pollVotes', goal: 1, title: t('achievements.catalog.polls1Title'), earned: t('achievements.catalog.polls1Earned'), howTo: t('achievements.catalog.polls1HowTo'), mark: { icon: 'stats-chart' }, unit: 'times' },
  { id: 'polls-10', category: 'participation', metric: 'pollVotes', goal: 10, title: t('achievements.catalog.polls10Title'), earned: t('achievements.catalog.polls10Earned'), howTo: t('achievements.catalog.polls10HowTo'), mark: { number: '10' }, unit: 'times' },
  { id: 'signups-1', category: 'participation', metric: 'eventSignups', goal: 1, title: t('achievements.catalog.signups1Title'), earned: t('achievements.catalog.signups1Earned'), howTo: t('achievements.catalog.signups1HowTo'), mark: { icon: 'ticket' }, unit: 'times' },
  { id: 'signups-5', category: 'participation', metric: 'eventSignups', goal: 5, title: t('achievements.catalog.signups5Title'), earned: t('achievements.catalog.signups5Earned'), howTo: t('achievements.catalog.signups5HowTo'), mark: { number: '5' }, unit: 'times' },
  { id: 'tasks-1', category: 'participation', metric: 'taskSubmissions', goal: 1, title: t('achievements.catalog.tasks1Title'), earned: t('achievements.catalog.tasks1Earned'), howTo: t('achievements.catalog.tasks1HowTo'), mark: { icon: 'checkmark-done' }, unit: 'times' },
  { id: 'tasks-10', category: 'participation', metric: 'taskSubmissions', goal: 10, title: t('achievements.catalog.tasks10Title'), earned: t('achievements.catalog.tasks10Earned'), howTo: t('achievements.catalog.tasks10HowTo'), mark: { number: '10' }, unit: 'times' },

  // Primera vez: conocer HaNet de a poco.
  first('calendar', t('achievements.catalog.firstCalendarTitle'), t('achievements.catalog.firstCalendarEarned'), t('achievements.catalog.firstCalendarHowTo'), 'calendar'),
  first('schedule', t('achievements.catalog.firstScheduleTitle'), t('achievements.catalog.firstScheduleEarned'), t('achievements.catalog.firstScheduleHowTo'), 'time'),
  first('hall', t('achievements.catalog.firstHallTitle'), t('achievements.catalog.firstHallEarned'), t('achievements.catalog.firstHallHowTo'), 'school'),
  first('events', t('achievements.catalog.firstEventsTitle'), t('achievements.catalog.firstEventsEarned'), t('achievements.catalog.firstEventsHowTo'), 'sparkles'),
  first('feed', t('achievements.catalog.firstFeedTitle'), t('achievements.catalog.firstFeedEarned'), t('achievements.catalog.firstFeedHowTo'), 'newspaper'),
  first('search', t('achievements.catalog.firstSearchTitle'), t('achievements.catalog.firstSearchEarned'), t('achievements.catalog.firstSearchHowTo'), 'search'),
  first('hnqr', t('achievements.catalog.firstHnqrTitle'), t('achievements.catalog.firstHnqrEarned'), t('achievements.catalog.firstHnqrHowTo'), 'qr-code'),
  first('grade', t('achievements.catalog.firstGradeTitle'), t('achievements.catalog.firstGradeEarned'), t('achievements.catalog.firstGradeHowTo'), 'eye'),
  first('tools', t('achievements.catalog.firstToolsTitle'), t('achievements.catalog.firstToolsEarned'), t('achievements.catalog.firstToolsHowTo'), 'construct'),
  { id: 'firsts-all', category: 'first', metric: 'firsts', goal: 9, title: t('achievements.catalog.firstsAllTitle'), earned: t('achievements.catalog.firstsAllEarned'), howTo: t('achievements.catalog.firstsAllHowTo'), mark: { icon: 'compass' }, unit: 'times' },
];

export const ACHIEVEMENT_CATEGORIES: { id: AchievementCategory; title: string; intro: string }[] = [
  { id: 'streak', title: t('achievements.catalog.catStreakTitle'), intro: t('achievements.catalog.catStreakIntro') },
  { id: 'participation', title: t('achievements.catalog.catParticipationTitle'), intro: t('achievements.catalog.catParticipationIntro') },
  { id: 'first', title: t('achievements.catalog.catFirstTitle'), intro: t('achievements.catalog.catFirstIntro') },
];

/**
 * The first visit to these routes earns its "first time" logro. The tracker
 * reads the route, so no screen needs code of its own for it.
 */
export const FIRST_VISIT_ROUTES: { prefix: string; key: string }[] = [
  { prefix: '/calendar', key: 'calendar' },
  { prefix: '/schedule', key: 'schedule' },
  { prefix: '/classhall/hall', key: 'hall' },
  { prefix: '/events', key: 'events' },
  { prefix: '/feed', key: 'feed' },
  { prefix: '/search', key: 'search' },
  { prefix: '/grades/reveal', key: 'grade' },
  { prefix: '/tools/', key: 'tools' },
];

export function achievementById(id: string) {
  return ACHIEVEMENTS.find(achievement => achievement.id === id) ?? null;
}

// "Conoces HaNet" asks for every other first time, however many there are.
const allFirsts = ACHIEVEMENTS.find(achievement => achievement.id === 'firsts-all');
if (allFirsts) allFirsts.goal = ACHIEVEMENTS.filter(achievement => achievement.category === 'first' && achievement.metric.startsWith('first:')).length;

import { HStack, Image, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { activityBackgroundTint, font, foregroundStyle, frame, labelsHidden, lineLimit, monospacedDigit, multilineTextAlignment, padding, progressViewStyle, tint } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity } from 'expo-widgets';
import type { LiveActivityEnvironment } from 'expo-widgets';

// The Live Activity of an evaluation that is close (iPhone, iOS 16.2+): on
// the Lock Screen and in the Dynamic Island, a countdown to the test, and on
// an Apple Watch or in CarPlay a smaller banner (bannerSmall). The app starts
// it when the test is 7 hours away or less (services/exam-reminders.ts: iOS
// ends a Live Activity after 8 hours); without Live Activities the same
// moments arrive as notifications.
//
// Its background is always HaNet's dark canvas: on a light Lock Screen the
// system's default would be light, under light text.
//
// It runs in the widget's own runtime: only @expo/ui/swift-ui, no hooks and
// nothing from outside the function.
//
// The countdown is a closed interval that ends when the test starts, so it
// stops at 0:00 (a timer pointed at a date keeps counting up once it passes).
// The bar under it fills over the same 7 hours, also without the app (its own
// time label is hidden: the countdown above already says it).
// The activity goes stale right at the start (staleDate, exam-reminders.ts):
// iOS redraws it on its own, without the app, and it says that it started.

export type ExamActivityProps = {
  /** The Calendar event, to know which test it is. */
  id: string;
  subject: string;
  title: string;
  /** When it starts, in milliseconds. */
  startsAt: number;
  /** "Mar 10:15 · Sala 12": the day by name, since it stays until the app opens again. */
  when: string;
};

const ExamActivity = (props: ExamActivityProps, environment: LiveActivityEnvironment) => {
  'widget';
  const accent = environment.isLuminanceReduced ? '#FFFFFF' : '#EF2274';
  const canvas = '#282829';
  const primary = '#F9F9FA';
  const secondary = '#DDDDE2';
  const start = new Date(props.startsAt);
  // The window the app starts it in (LIVE_WINDOW_MS, 7 h); before the lower
  // end the timer would stand still and the bar would sit empty.
  const countdown = { lower: new Date(props.startsAt - 7 * 3_600_000), upper: start };
  const started = environment.isStale === true;
  // The countdown in the compact Dynamic Island: a timer reserves the width
  // of its longest text, so it gets a cap to leave room for the camera.
  const compactTimer = [font({ size: 14, weight: 'semibold' }), monospacedDigit(), multilineTextAlignment('trailing'), frame({ maxWidth: 52 })];

  return {
    banner: (
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 }), activityBackgroundTint(canvas)]}>
        <HStack spacing={12}>
          <VStack alignment="leading" spacing={2}>
            <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(accent)]}>Prueba</Text>
            <Text modifiers={[font({ size: 20, weight: 'bold' }), foregroundStyle(primary), lineLimit(1)]}>{props.subject}</Text>
            <Text modifiers={[font({ size: 13 }), foregroundStyle(secondary), lineLimit(1)]}>{props.when}</Text>
          </VStack>
          <Spacer />
          <VStack alignment="trailing" spacing={2}>
            <Text modifiers={[font({ size: 12 }), foregroundStyle(secondary)]}>{started ? 'Empezó a las' : 'Empieza en'}</Text>
            {started
              ? <Text date={start} dateStyle="time" modifiers={[font({ size: 24, weight: 'bold' }), monospacedDigit(), foregroundStyle(primary)]} />
              : <Text timerInterval={countdown} countsDown modifiers={[font({ size: 24, weight: 'bold' }), monospacedDigit(), foregroundStyle(primary)]} />}
          </VStack>
        </HStack>
        {started
          ? <ProgressView value={1} modifiers={[progressViewStyle('linear'), labelsHidden(), tint(accent)]} />
          : <ProgressView timerInterval={countdown} countsDown={false} modifiers={[progressViewStyle('linear'), labelsHidden(), tint(accent)]} />}
      </VStack>
    ),
    bannerSmall: (
      <VStack alignment="leading" spacing={2} modifiers={[padding({ all: 10 }), activityBackgroundTint(canvas)]}>
        <HStack spacing={4}>
          <Image systemName="pencil.and.list.clipboard" color={accent} />
          <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(primary), lineLimit(1)]}>{props.subject}</Text>
        </HStack>
        {started
          ? <Text modifiers={[font({ size: 20, weight: 'bold' }), foregroundStyle(accent)]}>Ahora</Text>
          : <Text timerInterval={countdown} countsDown modifiers={[font({ size: 20, weight: 'bold' }), monospacedDigit(), foregroundStyle(primary)]} />}
      </VStack>
    ),
    compactLeading: <Image systemName="pencil.and.list.clipboard" color={accent} />,
    compactTrailing: started
      ? <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle(accent)]}>Ahora</Text>
      : <Text timerInterval={countdown} countsDown modifiers={compactTimer} />,
    minimal: <Image systemName="pencil.and.list.clipboard" color={accent} />,
    expandedLeading: (
      <VStack alignment="leading" spacing={2} modifiers={[padding({ leading: 8 })]}>
        <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(accent)]}>Prueba</Text>
        <Text modifiers={[font({ size: 16, weight: 'bold' }), lineLimit(1)]}>{props.subject}</Text>
      </VStack>
    ),
    expandedTrailing: started
      ? <Text modifiers={[font({ size: 20, weight: 'bold' }), foregroundStyle(accent), padding({ trailing: 8 })]}>Ahora</Text>
      : <Text timerInterval={countdown} countsDown modifiers={[font({ size: 20, weight: 'bold' }), monospacedDigit(), padding({ trailing: 8 })]} />,
    expandedBottom: (
      <VStack alignment="leading" spacing={2} modifiers={[padding({ horizontal: 8, bottom: 4 })]}>
        <Text modifiers={[font({ size: 14 }), lineLimit(1)]}>{props.title}</Text>
        <Text modifiers={[font({ size: 13 }), foregroundStyle(secondary), lineLimit(1)]}>{props.when}</Text>
      </VStack>
    ),
  };
};

export default createLiveActivity('HaNetPrueba', ExamActivity);

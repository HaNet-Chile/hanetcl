import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { httpsCallable } from 'firebase/functions';
import { Linking, Platform } from 'react-native';
import { functions } from './firebase';
import { getDeviceId } from './security-service';
import { enableWebPush, listenToWebNotificationTaps, registerBrowser, unregisterBrowser, webPermission, webPushSupport } from './web-push';
import { t } from '@/i18n';

// ClassHall's push notifications (Expo's push service). The device's token is
// registered with the backend (registerPushToken) after the person allows
// notifications and again on each start; signing out takes it off.
//
// Expo Go on Android has no remote push since SDK 53: there `pushSupport()`
// says so and nothing here touches the notifications module, which only loads
// where it works. The web app uses web push instead (services/web-push.ts),
// behind the same functions; on iPhone it needs HaNet on the home screen
// ('web-install') and some browsers don't have it at all ('web').

type NotificationsModule = typeof import('expo-notifications');

export type PushSupport = 'supported' | 'expo-go-android' | 'web' | 'web-install';
export type PushPermission = 'granted' | 'denied' | 'undetermined';

const ANDROID_CHANNEL = 'classhall';
// The day's summary and the reminders of evaluations (services/exam-reminders.ts).
export const AGENDA_CHANNEL = 'agenda';
// Security alerts: new sign-ins and changes to the account (functions/security.js).
const ACCOUNT_CHANNEL = 'account';
const PROMPT_DISMISSED_KEY = 'hanet.pushPromptDismissed';

export function pushSupport(): PushSupport {
  if (Platform.OS === 'web') {
    const web = webPushSupport();
    return web === 'supported' ? 'supported' : web === 'install' ? 'web-install' : 'web';
  }
  if (Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return 'expo-go-android';
  return 'supported';
}

let notificationsModule: NotificationsModule | null = null;

/** The notifications module where it works; null in Expo Go on Android and on the web. */
export function notifications(): NotificationsModule | null {
  if (Platform.OS === 'web' || pushSupport() !== 'supported') return null;
  if (!notificationsModule) {
    // Loaded here and not at the top, so platforms without push never load it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- a lazy load on purpose
    notificationsModule = require('expo-notifications') as NotificationsModule;
    // A notification that arrives while the app is open still shows.
    notificationsModule.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
  }
  return notificationsModule;
}

// Android needs a channel before it asks for permission (Android 13) or hands out a token.
export async function ensureChannel(module: NotificationsModule) {
  if (Platform.OS !== 'android') return;
  await module.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: 'ClassHall',
    description: t('services.pushService.anunciosTareasMaterialNuevoY'),
    importance: module.AndroidImportance.HIGH,
    lightColor: '#EF2274',
  });
  await module.setNotificationChannelAsync(ACCOUNT_CHANNEL, {
    name: t('services.pushService.tuCuenta'),
    description: t('services.pushService.iniciosDeSesionYCambios'),
    importance: module.AndroidImportance.HIGH,
    lightColor: '#EF2274',
  });
  await module.setNotificationChannelAsync(AGENDA_CHANNEL, {
    name: t('settings.tuDiaYTusPruebas'),
    description: t('services.pushService.elResumenDeLas7'),
    importance: module.AndroidImportance.HIGH,
    lightColor: '#EF2274',
  });
}

export async function pushPermission(): Promise<PushPermission> {
  if (Platform.OS === 'web') return webPermission();
  const module = notifications();
  if (!module) return 'denied';
  const { status } = await module.getPermissionsAsync();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

let registeredToken: string | null = null;

/** Gets the device's token and gives it to the backend; quietly does nothing without permission. */
export async function registerDevice() {
  if (Platform.OS === 'web') return registerBrowser();
  const module = notifications();
  if (!module) return false;
  try {
    await ensureChannel(module);
    if ((await module.getPermissionsAsync()).status !== 'granted') return false;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data: token } = await module.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await httpsCallable(functions, 'registerPushToken')({ token, platform: Platform.OS, deviceId: await getDeviceId() });
    registeredToken = token;
    return true;
  } catch (error) {
    // A simulator or a device without Google Play services has no token.
    console.warn('registerDevice', error instanceof Error ? error.message : error);
    return false;
  }
}

/** Asks for permission (the system dialog) and registers the device. */
export async function enablePush(): Promise<PushPermission> {
  if (Platform.OS === 'web') return enableWebPush();
  const module = notifications();
  if (!module) return 'denied';
  await ensureChannel(module);
  const { status } = await module.requestPermissionsAsync();
  if (status === 'granted') await registerDevice();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

/** Before signing out: the device stops getting this account's notifications. */
export async function unregisterDevice() {
  if (Platform.OS === 'web') return unregisterBrowser();
  if (!registeredToken) return;
  try {
    await httpsCallable(functions, 'unregisterPushToken')({ token: registeredToken });
  } catch {
    // Signing out goes ahead; the token moves to whoever signs in next.
  }
  registeredToken = null;
}

/** Calls `open` with the screen a tapped notification points to, now and for the cold start. */
export function listenToNotificationTaps(open: (url: string) => void) {
  const openScreen = (url: unknown) => {
    const route = notificationRoute(url);
    if (route) open(route);
  };
  if (Platform.OS === 'web') return listenToWebNotificationTaps(openScreen);
  const module = notifications();
  if (!module) return () => {};
  const handle = (data: unknown) => openScreen((data as { url?: unknown } | undefined)?.url);
  void module.getLastNotificationResponseAsync().then(response => {
    if (response) handle(response.notification.request.content.data);
  });
  const subscription = module.addNotificationResponseReceivedListener(response => handle(response.notification.request.content.data));
  return () => subscription.remove();
}

/**
 * The screen a notification points to, as a path. A push normally carries
 * "/security", but a full link (hanetcl://security, an Expo Go link with
 * "/--/security" or the web address) leads to the same screen instead of a
 * route that doesn't exist.
 */
export function notificationRoute(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  let path = url.trim();
  const expoGo = path.match(/\/--(\/.*)$/);
  if (expoGo) path = expoGo[1];
  else if (/^https?:\/\//i.test(path)) path = path.replace(/^https?:\/\/[^/?#]*/i, '');
  else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) path = path.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '/');
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/+(?=\?|$)/, '') || '/';
  return isNotificationRoute(path) ? path : null;
}

// Only HaNet's own screens: ClassHall, the timetable, the account's security, the Calendar
// and its events, the Feed, the anniversary and its notices, an event's page.
function isNotificationRoute(url: unknown): url is string {
  return typeof url === 'string' && /^\/(classhall\/(hall|task)\?[A-Za-z0-9_=&-]+|schedule|security|calendar|feed|anniversary(\/notices)?|event-(info|detail)\?[A-Za-z0-9_=&%-]+)$/.test(url);
}

/** Whether the system's settings can be opened to unblock notifications: the browser's can't. */
export const canOpenNotificationSettings = Platform.OS !== 'web';

export function openNotificationSettings() {
  void Linking.openSettings();
}

/** Whether the ClassHall card asking to turn notifications on was closed with "Ahora no". */
export async function wasPushPromptDismissed() {
  try {
    return (await AsyncStorage.getItem(PROMPT_DISMISSED_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function dismissPushPrompt() {
  try {
    await AsyncStorage.setItem(PROMPT_DISMISSED_KEY, '1');
  } catch {
    // Only a convenience: the card shows again next time.
  }
}

/** The day's summary's switch, saved with the account. */
export async function saveMorningNotifications(on: boolean) {
  await httpsCallable(functions, 'updateMyProfile')({ morningNotifications: on });
}

// When the day's summary can arrive: every 15 minutes from 5:00 to 13:45, so
// the afternoon jornada fits too. Keep in step with functions/schedule.js.
export const MORNING_DEFAULT = '07:00';
export const MORNING_STEP = 15;
export const MORNING_HOURS: [number, number] = [5, 13];

/** "07:15" as minutes since midnight. */
export function morningMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Minutes since midnight as "07:15". */
export function morningClock(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The summary's style: "onda" (phrases, the default) or "plain". */
export async function saveMorningStyle(style: 'onda' | 'plain') {
  await httpsCallable(functions, 'updateMyProfile')({ morningStyle: style });
}

/** The time of the day's summary ("07:15"), saved with the account. */
export async function saveMorningTime(time: string) {
  await httpsCallable(functions, 'updateMyProfile')({ morningAt: time });
}

/** The anniversary's switch (flash tests and deadlines), saved with the account. */
export async function saveAnniversaryNotifications(on: boolean) {
  await httpsCallable(functions, 'updateMyProfile')({ anniversaryNotifications: on });
}

/** The Feed's switch (posts sent as a notification), saved with the account. */
export async function saveFeedNotifications(on: boolean) {
  await httpsCallable(functions, 'updateMyProfile')({ feedNotifications: on });
}

/** The switch for the notices the liceo sends from Organizar, saved with the account. */
export async function saveNoticeNotifications(on: boolean) {
  await httpsCallable(functions, 'updateMyProfile')({ noticeNotifications: on });
}

/** The ClassHall notifications switch, saved with the account. */
export async function saveClasshallNotifications(on: boolean) {
  await httpsCallable(functions, 'updateMyProfile')({ classhallNotifications: on });
}

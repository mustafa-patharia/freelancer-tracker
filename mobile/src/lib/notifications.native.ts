import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { planReminders, readReminders, REMINDERS_KEY } from '../../../src/reminders';
import type { AppData } from './app-data';
import { today } from './form';
import { useDataVersion } from './live';
import { MODULES, MODULES_KEY, readModulesOff, type ModuleKey } from './module-preferences';

export const canRemind = true;
const CHANNEL = 'reminders';
/** Long enough for a run of changes to end, so they are planned once. */
const SETTLE_MS = 1500;

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

const allows = (status: Notifications.NotificationPermissionsStatus) => status.granted || status.ios?.status === IosAuthorizationStatus.PROVISIONAL;
export const remindersAllowed = async () => allows(await Notifications.getPermissionsAsync());
/** Android asks only once a channel exists. */
export async function askToRemind() {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: AndroidImportance.DEFAULT });
  return allows(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } }));
}

let planned = '', queue: Promise<unknown> = Promise.resolve();
/** Replaces what the phone is waiting to show with what the records say now. */
function plan({ repos }: AppData) {
  const clock = new Date(), now = `${today()}T${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}`;
  const off = readModulesOff(repos.settings.get(MODULES_KEY)), modules = Object.fromEntries(MODULES.map(({ key }) => [key, !off.includes(key)])) as Record<ModuleKey, boolean>;
  const reminders = planReminders({ repos, now, modules, settings: readReminders(repos.settings.get(REMINDERS_KEY)) }), next = JSON.stringify(reminders);
  if (next === planned) return;
  queue = queue.then(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (reminders.length && await remindersAllowed()) for (const { at, title, body, url } of reminders) {
      const [year, month, day, hour, minute] = at.split(/[-T:]/).map(Number) as [number, number, number, number, number];
      await Notifications.scheduleNotificationAsync({ content: { title, body, data: { url } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(year, month - 1, day, hour, minute), channelId: CHANNEL } });
    }
    planned = next;
  }).catch(() => { planned = ''; /* Tried again at the next change or the next time the app opens. */ });
}

export function useReminders(data: AppData | undefined) {
  const version = useDataVersion();
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(() => plan(data), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [data, version]);
  useEffect(() => {
    if (!data) return;
    // Permission may have changed in the phone's settings meanwhile, so nothing is assumed planned.
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') { planned = ''; plan(data); } });
    return () => subscription.remove();
  }, [data]);
}

/** Opens what a tapped reminder is about. It stands beside the screens, so an app lock is passed first. */
export function NotificationTaps() {
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url !== 'string' || !url.startsWith('/')) return;
    Notifications.clearLastNotificationResponse();
    // A tab list switches only when told again which one, hence `at`.
    router.navigate((/^\/(?:money|work)\?/.test(url) ? `${url}&at=${Date.now()}` : url) as Href);
  }, [response]);
  return null;
}

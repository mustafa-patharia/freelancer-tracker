import type { AppData } from './app-data';

// The web preview has no notifications. Phones use notifications.native.ts.
export const canRemind = false;
export async function askToRemind() { return false; }
export async function remindersAllowed() { return false; }
export function useReminders(_data: AppData | undefined) {}
export const NotificationTaps = () => null;

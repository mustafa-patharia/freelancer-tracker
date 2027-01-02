import type { ReminderSpec, Timing } from '../../../src/reminders';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const showTime = (time: string) => { const hour = Number(time.slice(0, 2)); return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? 'AM' : 'PM'}`; };
export const ordinal = (day: number) => day + (day % 100 > 10 && day % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');
export const daysBefore = (days: number) => days ? `${days} ${days === 1 ? 'Day' : 'Days'} Before` : 'On the Day';

/** When a reminder comes, in one line. */
export function whenLine(spec: ReminderSpec, timing: Timing): string {
  const when = timing.after ? timing.after.map(days => `${days}`).join(', ') + ' days after' : timing.before !== undefined ? daysBefore(timing.before)
    : timing.weekday !== undefined ? WEEKDAYS[timing.weekday] : timing.day !== undefined ? `${ordinal(timing.day)} of the month`
    : spec.key === 'log-hours' ? 'Weekdays' : spec.key === 'daily-expense' ? 'Every day' : 'Last day of the month';
  return `${when}, ${showTime(timing.time)}`;
}

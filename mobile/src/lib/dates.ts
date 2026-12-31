import { showDate } from '../../../src/domain/dates';
export { showDate };
/** Without the year when it is this one: 25 Dec. */
export const showDay = (value: string) => Number(value.slice(0, 4)) === new Date().getFullYear() ? showDate(value).replace(/ \d{4}$/, '') : showDate(value);
/** A saved month (2026-12) as people read it: December 2026. */
export const showMonth = (value: string) => new Date(value + '-01T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

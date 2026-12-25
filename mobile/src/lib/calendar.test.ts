// @ts-ignore Bun provides bun:test for repository tests.
import { expect, test } from 'bun:test';
import { monthDays, monthKey } from './calendar';

test('a month fills weeks that start on Monday', () => {
  const december = monthDays('2026-12'); // The 1st is a Tuesday.
  expect(december.slice(0, 3)).toEqual([null, '2026-12-01', '2026-12-02']);
  expect(december.at(-1)).toBe('2026-12-31');
  expect(monthDays('2026-06')[0]).toBe('2026-06-01'); // A Monday.
  expect(monthDays('2026-02').at(-1)).toBe('2026-02-28');
  expect(monthDays('2028-02').at(-1)).toBe('2028-02-29');
  // A Sunday start and 31 days is the longest: six weeks.
  expect(monthDays('2026-03')).toHaveLength(37);
});

test('stepping past the end of a year changes the year', () => {
  expect(monthKey(2026, 12)).toBe('2027-01');
  expect(monthKey(2026, -1)).toBe('2025-12');
  expect(monthKey(2026, 8)).toBe('2026-09');
});

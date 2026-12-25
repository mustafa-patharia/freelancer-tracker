const pad = (value: number) => String(value).padStart(2, '0');
/** '2026-12' from a year and a month counted from 0. Months outside the year roll over. */
export function monthKey(year: number, month: number) {
  const first = new Date(year, month, 1, 12);
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}`;
}

/** The days of a month such as '2026-12', in weeks that start on Monday. Null is an empty place before the 1st. */
export function monthDays(key: string): (string | null)[] {
  const [year, month] = key.split('-').map(Number) as [number, number];
  const before = (new Date(year, month - 1, 1, 12).getDay() + 6) % 7, days = new Date(year, month, 0, 12).getDate();
  return [...Array<null>(before).fill(null), ...Array.from({ length: days }, (_, index) => `${key}-${pad(index + 1)}`)];
}

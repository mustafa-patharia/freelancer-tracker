export type FilterGroup<T> = {
  key: string;
  label: string;
  options: readonly { value: string; label: string }[];
  /** Whether a row belongs to an option. */
  test: (row: T, value: string) => boolean;
};
/** What the filter panel needs to know about a group: everything but its test. */
export type FilterChoices = Omit<FilterGroup<never>, 'test'>;
/** The chosen options of each group. A group that is missing or empty lets everything through. */
export type FilterValues = Record<string, string[]>;

/** Options in one group widen the list, groups narrow it: (Northwind or Apex) and Unpaid. */
export function applyFilters<T>(rows: readonly T[], groups: readonly FilterGroup<T>[], values: FilterValues): T[] {
  const active = groups.filter(group => values[group.key]?.length);
  return rows.filter(row => active.every(group => values[group.key]!.some(value => group.test(row, value))));
}

export const toggleFilter = (values: FilterValues, key: string, value: string): FilterValues => {
  const chosen = values[key] ?? [];
  return { ...values, [key]: chosen.includes(value) ? chosen.filter(item => item !== value) : [...chosen, value] };
};

export const countFilters = (values: FilterValues) => Object.values(values).reduce((sum, chosen) => sum + chosen.length, 0);

/** Only the values in use: nobody needs eight currencies to choose from when all the work is in two. */
export const optionsIn = (values: readonly (string | null | undefined)[], label: (value: string) => string = value => value) =>
  [...new Set(values.filter((value): value is string => !!value))].map(value => ({ value, label: label(value) }))
    .sort((a, b) => a.label.localeCompare(b.label));

const pad = (value: number) => String(value).padStart(2, '0');
export const PERIODS = [{ value: 'this-month', label: 'Current Month' }, { value: 'last-month', label: 'Previous Month' }, { value: 'this-year', label: 'Current Year' }, { value: 'last-year', label: 'Previous Year' }] as const;
export function inPeriod(date: string | null | undefined, period: string, today = new Date()): boolean {
  if (!date) return false;
  const year = today.getFullYear(), month = today.getMonth();
  const last = new Date(year, month - 1, 1);
  if (period === 'this-month') return date.startsWith(`${year}-${pad(month + 1)}`);
  if (period === 'last-month') return date.startsWith(`${last.getFullYear()}-${pad(last.getMonth() + 1)}`);
  return date.startsWith(String(period === 'this-year' ? year : year - 1));
}

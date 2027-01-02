import { Stack, useLocalSearchParams } from 'expo-router';
import { Chips } from '../components/Chips';
import { Dropdown } from '../components/Dropdown';
import { ListScreen } from '../components/ListScreen';
import { Rows, SwitchRow } from '../components/Rows';
import { Section } from '../components/Section';
import { Text } from '../components/Text';
import { readReminders, reminderChoice, REMINDERS, REMINDERS_KEY, type Timing } from '../../../src/reminders';
import { useAppData, useLiveData } from '../lib/app-data';
import { daysBefore, ordinal, showTime, WEEKDAYS } from '../lib/reminder-times';

const TIMES = Array.from({ length: 34 }, (_, index) => { const half = index + 12, time = `${String(Math.floor(half / 2)).padStart(2, '0')}:${half % 2 ? '30' : '00'}`; return { value: time, label: showTime(time) }; });
const DAYS = Array.from({ length: 28 }, (_, index) => ({ value: String(index + 1), label: ordinal(index + 1) }));
const BEFORE = [0, 1, 2, 3, 5, 7, 14].map(days => ({ value: String(days), label: daysBefore(days) }));
const AFTER = [1, 3, 7, 15, 30, 45, 60];

/** When one reminder comes. Every change is saved at once. */
export default function NotificationScreen() {
  const { name } = useLocalSearchParams<{ name: string }>(), { repos } = useAppData();
  useLiveData();
  const spec = REMINDERS.find(item => item.key === name);
  if (!spec) return <Text className="p-4 font-normal text-muted">Reminder not found.</Text>;
  const settings = readReminders(repos.settings.get(REMINDERS_KEY)), choice = reminderChoice(spec, settings);
  const save = (patch: Partial<Timing> & { on?: boolean }) => repos.settings.set(REMINDERS_KEY, JSON.stringify({ ...settings, items: { ...settings.items, [spec.key]: { ...settings.items[spec.key], ...patch } } }));
  const number = (label: string, key: 'day' | 'weekday' | 'before' | 'gstDay' | 'advanceDay', options: { value: string; label: string }[]) => choice[key] !== undefined
    && <Dropdown look="row" label={label} options={options} value={String(choice[key])} onChange={value => save({ [key]: Number(value) })}/>;
  return <ListScreen>
    <Stack.Screen options={{ title: spec.title }}/>
    <Rows>
      <SwitchRow label="Remind Me" on={choice.on} onChange={on => save({ on })}/>
      <Dropdown look="row" label="Time" options={TIMES} value={choice.time} onChange={time => save({ time })}/>
      {number('Weekday', 'weekday', WEEKDAYS.map((label, index) => ({ value: String(index), label })))}
      {number('Day of Month', 'day', DAYS)}
      {number('Notice', 'before', BEFORE)}
      {number('GST Due Day', 'gstDay', DAYS)}
      {number('Advance Tax Due Day', 'advanceDay', DAYS)}
    </Rows>
    {choice.after && <Section title="Days After"><Chips chips={AFTER.map(days => ({ label: String(days), on: choice.after!.includes(days), pick: () => {
      const next = choice.after!.includes(days) ? choice.after!.filter(item => item !== days) : [...choice.after!, days].sort((a, b) => a - b);
      // One day always stays. The switch above turns the reminder off.
      if (next.length) save({ after: next });
    } }))}/></Section>}
    <Text className="font-normal text-sm text-muted">{spec.key === 'tax-dates' ? 'GST is reminded every month. Advance tax is reminded in June, September, December and March. Ask your CA for your exact days.' : `${spec.detail}.`}</Text>
  </ListScreen>;
}

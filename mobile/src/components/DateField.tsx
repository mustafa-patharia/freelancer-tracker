import { useState } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { Button, Dialog, Label, LinkButton, PressableFeedback, useThemeColor } from 'heroui-native';
import { SvgXml } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';
import { monthDays, monthKey } from '../lib/calendar';
import { today } from '../lib/form';
import { icons } from '../lib/icons';
import { withoutKeyboard } from '../lib/keyboard';
import { ON_INK, ROW_CLASS } from './Dropdown';
import { Panel } from './Panel';
import { RowIcon } from './RowEnd';
import { PillFeedback } from './SelectionPills';

type Props = {
  label: string;
  /** '2026-12-24', or '2026-12' with `monthOnly`. */
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  disabled?: boolean;
  monthOnly?: boolean;
  /** Nothing after today can be chosen. */
  past?: boolean;
  look?: 'field' | 'row' | 'compact';
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const inWords = (value: string, options: Intl.DateTimeFormatOptions) => {
  const [year, month, day = 1] = value.split('-').map(Number) as [number, number, number?];
  return new Date(year, month - 1, day, 12).toLocaleDateString('en-GB', options);
};

export default function DateField({ label, value, onChange, optional, disabled, monthOnly = false, past, look = 'field' }: Props) {
  const onInk = String(useCSSVariable('--color-snow-500')), [open, setOpen] = useState(false);
  const display = value ? inWords(value, monthOnly ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' }) : monthOnly ? 'Select Month' : 'Select Date';
  const panel = <Panel open={open} onOpenChange={setOpen}>
    <Calendar label={label} value={value} monthOnly={monthOnly} last={past ? today() : undefined} onPick={next => { setOpen(false); onChange(next); }}/>
  </Panel>;
  if (look !== 'field') {
    const trigger = <PressableFeedback accessibilityRole="button" accessibilityLabel={`${label}, ${display}`} isDisabled={disabled} onPress={() => withoutKeyboard(() => setOpen(true))} className={look === 'row' ? ROW_CLASS : ON_INK}>
      {look === 'row' && <Text className="font-normal text-base text-muted">{label}</Text>}
      <Text className={'font-medium text-base ' + (look === 'row' ? 'flex-1 text-right text-foreground' : 'text-snow-500')}>{look === 'compact' && value.slice(0, 4) === today().slice(0, 4) ? inWords(value, { month: 'long' }) : display}</Text>
      {look === 'row' ? <RowIcon name="calendar"/> : <SvgXml xml={icons['chevron-down'].replace(/black/g, onInk)} width={16} height={16}/>}
    </PressableFeedback>;
    return <View>
      {look === 'compact' ? <PillFeedback value={value}>{trigger}</PillFeedback> : trigger}
      {panel}
    </View>;
  }
  return <View className="gap-2 self-stretch">
    <View className="flex-row items-center justify-between">
      <Label>{label}</Label>
      {optional && !!value && !disabled && <LinkButton size="sm" className="-my-3 min-w-11 justify-end" hitSlop={8} onPress={() => onChange('')}><LinkButton.Label className="text-muted">Clear</LinkButton.Label></LinkButton>}
    </View>
    {/* The closed panel is an empty view, which would add a gap of its own. */}
    <View><Button isDisabled={disabled} variant="outline" accessibilityLabel={`${label}, ${display}`} onPress={() => withoutKeyboard(() => setOpen(true))} className="w-full h-12 justify-between rounded-field bg-field border-field-border">
      <Button.Label className={value ? 'text-foreground font-normal' : 'text-muted font-normal'}>{display}</Button.Label>
      <RowIcon name="calendar"/>
    </Button>{panel}</View>
  </View>;
}

/** One tap on a day chooses it and closes. Tapping the month's name shows all twelve, to go further back. */
function Calendar({ label, value, monthOnly, last, onPick }: { label: string; value: string; monthOnly: boolean; last?: string; onPick: (value: string) => void }) {
  const now = today(), [shown, setShown] = useState((value || now).slice(0, 7)), [months, setMonths] = useState(monthOnly);
  const [year, month] = shown.split('-').map(Number) as [number, number];
  const step = (by: number) => setShown(months ? monthKey(year + by, month - 1) : monthKey(year, month - 1 + by));
  const next = months ? `${year + 1}-01` : monthKey(year, month);
  const arrow = (name: string, by: number, off = false) => <PressableFeedback accessibilityRole="button" accessibilityLabel={`${name} ${months ? 'Year' : 'Month'}`} isDisabled={off} onPress={() => step(by)}
    className={'size-11 items-center justify-center rounded-full bg-tint-neutral' + (off ? ' opacity-40' : '')}>
    <Chevron turn={by > 0 ? '180deg' : '0deg'}/>
  </PressableFeedback>;
  return <>
    <View className="flex-row items-center justify-between min-h-11">
      <Dialog.Title className="font-display text-xl">{label}</Dialog.Title>
      <Button size="sm" variant="ghost" onPress={() => onPick(monthOnly ? now.slice(0, 7) : now)}>{monthOnly ? 'This Month' : 'Today'}</Button>
    </View>
    <View className="flex-row items-center justify-between">
      {arrow('Previous', -1)}
      {months ? <Text className="font-semibold text-lg text-foreground" accessibilityLiveRegion="polite">{year}</Text>
        : <PressableFeedback accessibilityRole="button" accessibilityLabel={`${inWords(shown, { month: 'long', year: 'numeric' })}, Choose Another Month`} onPress={() => setMonths(true)} className="h-11 flex-row items-center gap-1 rounded-full px-4">
          <Text className="font-semibold text-lg text-foreground">{inWords(shown, { month: 'long', year: 'numeric' })}</Text><Chevron turn="-90deg" size={16}/>
        </PressableFeedback>}
      {arrow('Next', 1, !!last && next > last.slice(0, 7))}
    </View>
    {months ? <View className="flex-row flex-wrap" style={{ rowGap: 8 }}>
      {MONTHS.map((name, index) => {
        const key = monthKey(year, index);
        return <Choice key={key} width="25%" shape="h-12 w-full mx-1" label={inWords(key, { month: 'long', year: 'numeric' })} on={key === value.slice(0, 7)} current={key === now.slice(0, 7)} off={!!last && key > last.slice(0, 7)}
          onPress={() => { if (monthOnly) onPick(key); else { setShown(key); setMonths(false); } }}>{name}</Choice>;
      })}
    </View> : <View>
      <View className="flex-row pb-1">{WEEKDAYS.map(name => <Text key={name} className="flex-1 text-center font-medium text-xs text-muted">{name}</Text>)}</View>
      {/* Always six weeks tall, so the panel does not jump from month to month. */}
      <View className="flex-row flex-wrap content-start" style={{ height: 6 * 48 }}>
        {monthDays(shown).map((day, index) => day
          ? <Choice key={day} width={`${100 / 7}%`} shape="size-11" label={inWords(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} on={day === value} current={day === now} off={!!last && day > last} onPress={() => onPick(day)}>{String(Number(day.slice(8)))}</Choice>
          : <View key={`empty ${index}`} style={{ width: `${100 / 7}%` }}/>)}
      </View>
    </View>}
  </>;
}

/** The chosen one is gunmetal, and today is lime. */
function Choice({ children, width, shape, label, on, current, off, onPress }: { children: string; width: `${number}%`; shape: string; label: string; on: boolean; current: boolean; off: boolean; onPress: () => void }) {
  return <View style={{ width }} className="items-center h-12 justify-center">
    <PressableFeedback accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on, disabled: off }} isDisabled={off} onPress={onPress}
      className={`${shape} items-center justify-center rounded-full ${on ? 'bg-accent' : current ? 'bg-tint-lime' : ''}`}>
      <Text className={`text-base ${on ? 'font-semibold text-accent-foreground' : current ? 'font-semibold text-on-lime' : off ? 'font-normal text-muted opacity-50' : 'font-normal text-foreground'}`}>{children}</Text>
    </PressableFeedback>
  </View>;
}

function Chevron({ turn, size = 20 }: { turn: string; size?: number }) {
  const ink = String(useThemeColor('foreground'));
  return <View style={{ transform: [{ rotate: turn }] }}><SvgXml xml={icons['chevron-left'].replace(/black/g, ink)} width={size} height={size}/></View>;
}

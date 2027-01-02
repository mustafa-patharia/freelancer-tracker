import { Children, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { Checkbox, PressableFeedback, Separator, Switch } from 'heroui-native';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { CURRENCY_INFO, formatAmount, type Currency } from '../../../src/domain';
import { amountSoFar } from '../lib/form';
import type { icons } from '../lib/icons';
import { ROW_CLASS } from './Dropdown';
import { PlainInput } from './inputs';
import { RowIcon } from './RowEnd';
import { ListGroup } from './surfaces';

/** A record as lines: its name on the left, its value on the right. Dropdown and DateField join in with `look="row"`. */
export function Rows({ children }: { children: ReactNode }) {
  return <ListGroup>{Children.toArray(children).map((child, index) => <View key={index}>{index > 0 && <Separator className="mx-4"/>}{child}</View>)}</ListGroup>;
}

/** Touching anywhere on the line starts typing. */
export function InputRow({ label, ...props }: { label: string } & ComponentProps<typeof PlainInput>) {
  const input = useRef<ComponentRef<typeof PlainInput>>(null);
  return <Pressable accessible={false} onPress={() => input.current?.focus()} className={ROW_CLASS}><Text className="font-normal text-base text-muted">{label}</Text>
    <PlainInput ref={input} accessibilityLabel={label} {...props} className="flex-1 min-h-14 text-right font-medium text-base text-foreground"/></Pressable>;
}

export function SwitchRow({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return <View className={ROW_CLASS}><Text className="flex-1 font-normal text-base text-muted">{label}</Text>
    <Switch hitSlop={10} accessibilityLabel={label} isSelected={on} onSelectedChange={onChange} isDisabled={disabled}/></View>;
}

/** One of several records to include, with its amount. Touching anywhere on the line ticks it. */
export function CheckRow({ label, detail, value, on, onChange }: { label: string; detail?: string; value: string; on: boolean; onChange: (on: boolean) => void }) {
  return <PressableFeedback accessibilityRole="checkbox" accessibilityLabel={[label, detail, value].filter(Boolean).join(', ')} accessibilityState={{ checked: on }} onPress={() => onChange(!on)} className={ROW_CLASS}>
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Checkbox variant="secondary" isSelected={on}/></View>
    <View className="flex-1 py-3"><Text className="font-normal text-base text-foreground" numberOfLines={2}>{label}</Text>{!!detail && <Text className="font-normal text-sm text-muted">{detail}</Text>}</View>
    <Text className={`font-medium text-base tabular-nums ${on ? 'text-foreground' : 'text-muted'}`}>{value}</Text>
  </PressableFeedback>;
}

/** What saving leads to, worked out while the form is filled in. */
export function Outcome({ lines }: { lines: readonly (readonly [string, string])[] }) {
  return <View className="gap-2 px-4" accessibilityLiveRegion="polite">{lines.map(([label, value]) => <View key={label} className="flex-row justify-between gap-3">
    <Text className="font-normal text-muted">{label}</Text><Text className="font-medium text-foreground">{value}</Text></View>)}</View>;
}

/** Something to read, or to open when it has `onPress`. */
export function ValueRow({ label, value, onPress, expanded, icon = 'chevron-left' }: { label: string; value: string; onPress?: () => void; expanded?: boolean; icon?: keyof typeof icons }) {
  const line = <><Text className="font-normal text-base text-muted">{label}</Text><Text className="flex-1 text-right font-medium text-base text-foreground" numberOfLines={1}>{value}</Text>
    {onPress && <RowIcon name={icon} muted/>}</>;
  return onPress ? <PressableFeedback accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress} className={ROW_CLASS}>{line}</PressableFeedback> : <View className={ROW_CLASS}>{line}</View>;
}

/** The amount leads its screen, so it is as large as a heading. Thousands are grouped until it is being typed. */
export function AmountInput({ label = 'Amount', currency, value, onChange, disabled, boxRadius }: { label?: string; currency?: Currency | null; value: string; onChange: (value: string) => void; disabled?: boolean; boxRadius?: number }) {
  const [typing, setTyping] = useState(false), amount = amountSoFar(value);
  const input = useRef<ComponentRef<typeof PlainInput>>(null);
  const caption = <Text className="font-normal text-base text-muted">{label}{currency ? ` (${currency})` : ''}</Text>;
  const field = <View className="flex-row items-center">
    {!!currency && <Text className="font-display text-title text-foreground">{CURRENCY_INFO[currency].symbol}</Text>}
    <PlainInput ref={input} accessibilityLabel={label} value={!typing && currency && amount ? formatAmount(amount, currency) : value} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChangeText={onChange} placeholder="0" keyboardType="decimal-pad" editable={!disabled} className={`h-14 w-0 min-w-0 flex-1 py-0 font-display text-foreground ${boxRadius === undefined ? 'text-[34px]' : 'text-title'}`}/>
  </View>;
  if (boxRadius === undefined) return <View>{caption}{field}</View>;

  return <Pressable accessible={false} disabled={disabled} onPress={() => input.current?.focus()} style={{ borderRadius: boxRadius }}
    className={`border bg-field-background px-4 py-2 ${typing ? 'border-focus' : 'border-field-border'}`}>{caption}{field}</Pressable>;
}

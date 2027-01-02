import { Button, Label, PressableFeedback, Tabs, TextField, useThemeColor } from 'heroui-native';
import { PillTrack } from './SelectionPills';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { Text } from './Text';
import { SvgXml } from 'react-native-svg';
import { uuidV7 } from '../../../src/data';
import { CURRENCY_INFO, formatMoney, invoiceItemAmount, validLineDiscount, type Currency, type InvoiceItem } from '../../../src/domain';
import { amountSoFar } from '../lib/form';
import { icons } from '../lib/icons';
import { ROW_CLASS } from './Dropdown';
import { Input, PlainInput } from './inputs';
import { Rows } from './Rows';
import { Card } from './surfaces';
import { ValuePop } from './ValuePop';
import { FormMotion } from './FormMotion';

/** What is typed for one item. Quantity and rate stay text until it is saved. */
export type ItemDraft = { id: string; description: string; quantity: string; unit: string; rate: string; discount?: string };
export const newItem = (description = '', rate = ''): ItemDraft => ({ id: uuidV7(), description, quantity: '1', unit: '', rate });
export const draftDiscount = (percent?: string) => {
  if (!percent?.trim()) return undefined;
  const value = Number(percent);
  if (!validLineDiscount(value)) throw new Error('Enter an item discount between 0% and 100%, with up to two decimal places.');
  return value || undefined;
};
export const draftAmount = (item: ItemDraft) => {
  const amount = invoiceItemAmount({ quantity: Number(item.quantity), rate: amountSoFar(item.rate), discount_pct: Number(item.discount ?? 0) });
  return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
};

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const muted = String(useThemeColor('muted'));
  return <PressableFeedback accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={{ marginRight: -11 }} className="size-8 items-center justify-center rounded-full"><SvgXml xml={icons.close.replace(/black/g, muted)} width={18} height={18}/></PressableFeedback>;
}

const PRICING_OPTIONS = [{ value: 'fixed', label: 'Fixed Rate' }, { value: 'hourly', label: 'Hourly Rate' }] as const;

export function ItemCard({ item, number, currency, onChange, onRemove, pricing, fixedUnit }: { item: ItemDraft; number: number; currency: Currency; onChange: (item: ItemDraft) => void; onRemove?: () => void; pricing?: { value: InvoiceItem['pricing']; onChange: (value: InvoiceItem['pricing']) => void }; fixedUnit?: string }) {
  const set = (key: keyof ItemDraft) => (value: string) => onChange({ ...item, [key]: value });
  const hourly = pricing?.value === 'hourly';
  const reduceMotion = useReducedMotion();
  const amount = draftAmount(item);
  const subtotal = <Text className="font-semibold text-base text-foreground">{formatMoney(amount, currency)}</Text>;
  return <Card><Card.Body className="gap-4">
    <View className="flex-row items-center justify-between gap-4 min-h-8">
      <Text className="font-medium text-base text-foreground">Item {number}</Text>
      <View className="flex-row items-center gap-2"><ValuePop value={amount}>{subtotal}</ValuePop>{onRemove && <RemoveButton label={`Remove Item ${number}`} onPress={onRemove}/>}</View>
    </View>
    <TextField><Label>Description</Label><Input value={item.description} onChangeText={set('description')} multiline/></TextField>
    {pricing && <Tabs value={pricing.value} onValueChange={value => pricing.onChange(value === 'hourly' ? 'hourly' : 'fixed')} animation={reduceMotion ? 'disable-all' : undefined}>
      <PillTrack accessibilityLabel={`Pricing for item ${number}`} lime>
        {PRICING_OPTIONS.map(({ value, label }) => <Tabs.Trigger key={value} value={value} className="flex-1 h-11">
          <Tabs.Label className={pricing.value === value ? 'text-ink-500' : 'text-muted'}>{label}</Tabs.Label>
        </Tabs.Trigger>)}
      </PillTrack>
    </Tabs>}
    <View className="flex-row gap-3">
      <TextField className="flex-1"><Label>{hourly ? 'Hours' : 'Quantity'}</Label><Input value={item.quantity} onChangeText={set('quantity')} keyboardType="decimal-pad"/></TextField>
      {!hourly && <TextField className="flex-1"><Label>Unit</Label><Input value={fixedUnit ?? item.unit} editable={fixedUnit == null} onChangeText={set('unit')} placeholder={pricing ? 'Optional' : 'hours'} autoCapitalize="none"/></TextField>}
      <TextField className="flex-[1.6]"><Label>{`${hourly ? 'Hourly Rate' : 'Rate'} (${CURRENCY_INFO[currency].symbol})`}</Label><Input value={item.rate} onChangeText={set('rate')} keyboardType="decimal-pad" placeholder="0"/></TextField>
    </View>
    {item.discount === undefined ? <Button variant="ghost" size="sm" className="self-start" accessibilityLabel={`Add discount to item ${number}`}
      onPress={() => set('discount')('')}>Add Discount</Button> : <FormMotion><View className="flex-row items-end gap-4">
      <TextField className="flex-1"><Label>Discount (%)</Label><Input accessibilityLabel={`Discount for item ${number}`}
        value={item.discount} onChangeText={set('discount')} keyboardType="decimal-pad" placeholder="0"/></TextField>
      <Button variant="ghost" size="sm" accessibilityLabel={`Remove discount from item ${number}`} onPress={() => onChange({ ...item, discount: undefined })}>Remove</Button>
    </View></FormMotion>}
  </Card.Body></Card>;
}

/** A name and a number on each line: payment stages in percent, delivery steps in days. */
export type LineDraft = { id: string; label: string; value: string };
export const newLine = (label = '', value = ''): LineDraft => ({ id: uuidV7(), label, value });
export function LineRows({ lines, onChange, name, unit, detail }: { lines: LineDraft[]; onChange: (lines: LineDraft[]) => void; name: string; unit: string; detail?: (index: number) => string }) {
  const set = (id: string, patch: Partial<LineDraft>) => onChange(lines.map(line => line.id === id ? { ...line, ...patch } : line));
  return <Rows>{lines.map((line, index) => <View key={line.id} className={ROW_CLASS + ' gap-2'}>
    <View className="flex-1"><PlainInput accessibilityLabel={`${name} ${index + 1}`} value={line.label} onChangeText={label => set(line.id, { label })} placeholder={`${name} ${index + 1}`} className="min-h-14 font-normal text-base text-foreground"/></View>
    {!!detail && <Text className="font-normal text-sm text-muted">{detail(index)}</Text>}
    <PlainInput accessibilityLabel={`${line.label || `${name} ${index + 1}`}, ${unit}`} value={line.value} onChangeText={value => set(line.id, { value })} keyboardType="decimal-pad" placeholder="0" className="w-12 min-h-14 text-right font-medium text-base text-foreground"/>
    <Text className="font-normal text-base text-muted">{unit}</Text>
    <RemoveButton label={`Remove ${line.label || `${name} ${index + 1}`}`} onPress={() => onChange(lines.filter(item => item.id !== line.id))}/>
  </View>)}</Rows>;
}

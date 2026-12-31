import { Label, PressableFeedback, TextField, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { Text } from './Text';
import { SvgXml } from 'react-native-svg';
import { uuidV7 } from '../../../src/data';
import { CURRENCY_INFO, formatMoney, type Currency } from '../../../src/domain';
import { amountSoFar } from '../lib/form';
import { icons } from '../lib/icons';
import { ROW_CLASS } from './Dropdown';
import { Input, PlainInput } from './inputs';
import { Rows } from './Rows';
import { Card } from './surfaces';

/** What is typed for one item. Quantity and rate stay text until it is saved. */
export type ItemDraft = { id: string; description: string; quantity: string; unit: string; rate: string };
export const newItem = (description = '', rate = ''): ItemDraft => ({ id: uuidV7(), description, quantity: '1', unit: '', rate });
export const draftAmount = (item: ItemDraft) => Math.round((Number(item.quantity) || 0) * amountSoFar(item.rate));

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const muted = String(useThemeColor('muted'));
  return <PressableFeedback accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={{ marginRight: -11 }} className="size-8 items-center justify-center rounded-full"><SvgXml xml={icons.close.replace(/black/g, muted)} width={18} height={18}/></PressableFeedback>;
}

export function ItemCard({ item, number, currency, onChange, onRemove }: { item: ItemDraft; number: number; currency: Currency; onChange: (item: ItemDraft) => void; onRemove?: () => void }) {
  const set = (key: keyof ItemDraft) => (value: string) => onChange({ ...item, [key]: value });
  return <Card><Card.Body className="gap-4">
    <View className="flex-row items-center justify-between gap-4 min-h-8">
      <Text className="font-medium text-base text-foreground">Item {number}</Text>
      <View className="flex-row items-center gap-2"><Text className="font-semibold text-base text-foreground">{formatMoney(draftAmount(item), currency)}</Text>{onRemove && <RemoveButton label={`Remove Item ${number}`} onPress={onRemove}/>}</View>
    </View>
    <TextField><Label>Description</Label><Input value={item.description} onChangeText={set('description')} multiline/></TextField>
    <View className="flex-row gap-3">
      <TextField className="flex-1"><Label>Quantity</Label><Input value={item.quantity} onChangeText={set('quantity')} keyboardType="decimal-pad"/></TextField>
      <TextField className="flex-1"><Label>Unit</Label><Input value={item.unit} onChangeText={set('unit')} placeholder="hours" autoCapitalize="none"/></TextField>
      <TextField className="flex-[1.6]"><Label>{`Rate (${CURRENCY_INFO[currency].symbol})`}</Label><Input value={item.rate} onChangeText={set('rate')} keyboardType="decimal-pad" placeholder="0"/></TextField>
    </View>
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

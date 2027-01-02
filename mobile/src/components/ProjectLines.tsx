import { Fragment } from 'react';
import { Label, PressableFeedback, Separator, TextField, useThemeColor } from 'heroui-native';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { CURRENCY_INFO, formatMoney, partAmount, partPct, PROJECT_FEE, stagesFor, type Currency, type InvoiceItem, type ProjectPart } from '../../../src/domain';
import { amountSoFar } from '../lib/form';
import { icons } from '../lib/icons';
import { Dropdown } from './Dropdown';
import { FormMotion } from './FormMotion';
import { Input } from './inputs';
import { draftAmount, newItem, type ItemDraft } from './QuotationFields';
import { CheckRow, ValueRow } from './Rows';
import { ListGroup } from './surfaces';
import { Text } from './Text';

/** A line being typed. `off` is a part of the project left out of this invoice; `share` is its percentage as typed. */
export type InvoiceDraft = ItemDraft & Pick<InvoiceItem, 'pricing' | 'project_id' | 'service_id' | 'stage_keys' | 'part_id'> & { off?: boolean; share?: string };
type Stage = { key: string; label: string; amount: number };
type Expense = { id: string; name: string; amount: number };

const textOf = (value: number | null) => value == null ? '' : String(value);
const priced = (amount: number | null, price: number | null) => ({ rate: amount == null ? '' : String(amount / 100), share: amount == null ? '' : textOf(partPct(amount, price)) });

/** One line for each part of a project. Without `billed` every part still open is ticked at what is left of it. */
export function partDrafts(project: string, parts: readonly ProjectPart[], billed?: ReadonlyMap<string, { amount: number; stage_keys?: readonly string[] }>): InvoiceDraft[] {
  return parts.map(part => {
    const saved = billed?.get(part.id), on = billed ? !!saved : part.left !== 0;
    return { ...newItem(part.name), pricing: 'fixed', project_id: project, part_id: part.id, off: !on, stage_keys: saved?.stage_keys,
      ...priced(saved ? saved.amount : part.left, part.price) };
  });
}

/** A project on an invoice: its fee, each additional work and each billable expense, ticked and priced on their own. */
export function ProjectLines({ name, currency, lines, parts, stages, expenses, picked, onEdit, onPickExpense, onRemove }: {
  name: string; currency: Currency; lines: readonly InvoiceDraft[]; parts: readonly ProjectPart[]; stages: (part: ProjectPart) => readonly Stage[];
  expenses: readonly Expense[]; picked: readonly string[];
  onEdit: (id: string, patch: Partial<InvoiceDraft>) => void; onPickExpense: (id: string, on: boolean) => void; onRemove: () => void;
}) {
  const muted = String(useThemeColor('muted')), money = (value: number) => formatMoney(value, currency);
  // A part that earlier invoices already cover is not offered again.
  const open = lines.flatMap(line => { const part = parts.find(item => item.id === line.part_id); return part && (!line.off || part.left !== 0) ? [{ line, part }] : []; });
  return <ListGroup>
    <View className="min-h-14 flex-row items-center justify-between gap-2 px-4">
      <Text className="flex-1 py-3 font-semibold text-base text-foreground">{name}</Text>
      <PressableFeedback accessibilityRole="button" accessibilityLabel={`Remove ${name}`} style={{ marginRight: -13 }} className="size-11 items-center justify-center rounded-full" onPress={onRemove}>
        <SvgXml xml={icons.close.replace(/black/g, muted)} width={18} height={18}/>
      </PressableFeedback>
    </View>
    {open.map(({ line, part }) => {
      const amount = draftAmount(line), label = part.id === PROJECT_FEE ? 'Project Fee' : part.name;
      const after = part.left == null ? 0 : part.left - amount;
      const choices = stages(part), chosen = line.stage_keys?.length ? choices.filter(stage => line.stage_keys!.includes(stage.key)) : stagesFor(amount, choices);
      const single = chosen.length === 1 ? chosen[0]!.key : 'custom';
      const choose = (key: string) => { const stage = choices.find(item => item.key === key);
        onEdit(line.id, { stage_keys: stage && [stage.key], ...priced(stage ? stage.amount : part.left, part.price) }); };
      const notes = [chosen.length > 1 && amount !== part.price ? `For ${chosen.map(stage => stage.label).join(' and ')}` : '',
        after > 0 ? `${money(after)} left for later` : after < 0 ? `${money(-after)} above what is left` : ''].filter(Boolean).join(', ');
      return <Fragment key={line.id}><Separator className="mx-4"/>
        <CheckRow label={label} detail={[part.id === PROJECT_FEE ? '' : 'Additional Work', part.price == null ? 'No Agreed Fee' : `${money(part.price)} Agreed`].filter(Boolean).join(', ')}
          value={line.off && part.left != null ? money(part.left) : ''} on={!line.off} onChange={on => onEdit(line.id, { off: !on })}/>
        {!line.off && <FormMotion>
          {choices.length === 1 && <ValueRow label="Payment Stage" value={chosen[0]?.label ?? 'Custom'}/>}
          {choices.length > 1 && <Dropdown look="row" label="Payment Stage" placeholder="Custom" value={amount === part.left ? 'all' : single} onChange={choose}
            options={[...choices.map(stage => ({ value: stage.key, label: stage.label })), { value: 'all', label: 'All Remaining' }]}/>}
          <View className="gap-3 px-4 pb-4">
          <View className="flex-row gap-3">
            {part.price != null && <TextField className="flex-1"><Label>Share (%)</Label><Input accessibilityLabel={`Share of ${label}, percent`} value={line.share ?? ''} keyboardType="decimal-pad" placeholder="0" selectTextOnFocus
              onChangeText={share => onEdit(line.id, { share, stage_keys: undefined, rate: Number(share) > 0 ? String(partAmount(Number(share), part.price!) / 100) : '' })}/></TextField>}
            <TextField className="flex-[1.6]"><Label>{`Amount (${CURRENCY_INFO[currency].symbol})`}</Label><Input accessibilityLabel={`Amount for ${label}`} value={line.rate} keyboardType="decimal-pad" placeholder="0" selectTextOnFocus
              onChangeText={rate => onEdit(line.id, { rate, stage_keys: undefined, share: textOf(partPct(amountSoFar(rate), part.price)) })}/></TextField>
          </View>
          {!!notes && <Text accessibilityLiveRegion="polite" className="font-normal text-sm text-muted">{notes}</Text>}
        </View></FormMotion>}
      </Fragment>;
    })}
    {expenses.map(item => <Fragment key={item.id}><Separator className="mx-4"/>
      <CheckRow label={item.name} detail="Expense" value={money(item.amount)} on={picked.includes(item.id)} onChange={on => onPickExpense(item.id, on)}/></Fragment>)}
    {!open.length && !expenses.length && <><Separator className="mx-4"/><Text className="p-4 font-normal text-muted">Everything here is already invoiced.</Text></>}
  </ListGroup>;
}

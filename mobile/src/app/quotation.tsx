import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Label, TextField } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { calculateProject, calculateQuotation, formatMoney, quotationStages, type Currency } from '../../../src/domain';
import { uuidV7, type ProjectRow, type QuotationRow } from '../../../src/data';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { Chips } from '../components/Chips';
import { CatalogPicker, catalogDraft } from '../components/CatalogPicker';
import DateField from '../components/DateField';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { TextArea } from '../components/inputs';
import { LimeButton } from '../components/LimeButton';
import { draftAmount, draftDiscount, ItemCard, LineRows, newItem, newLine, type ItemDraft, type LineDraft } from '../components/QuotationFields';
import { InputRow, Outcome, Rows, ValueRow } from '../components/Rows';
import { Section } from '../components/Section';
import { Alert, Card } from '../components/surfaces';
import { currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';
import { useModules } from '../lib/modules';
import { AdditionalDetails } from '../components/AdditionalDetails';

const PLANS: [string, [string, string][]][] = [['Full Payment', []], ['50 / 50', [['Advance', '50'], ['Delivery', '50']]], ['30 / 40 / 30', [['Advance', '30'], ['Midway', '40'], ['Delivery', '30']]]];
const later = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** What a project is offered at, or additional work on it. The project fills it in, and a new price starts from the last offer (`from`). */
export default function QuotationScreen() {
  const { id, projectId, from, kind } = useLocalSearchParams<{ id?: string; projectId?: string; from?: string; kind?: string }>(), { repos } = useAppData();
  const row = id ? repos.quotations.getById(id) : null, base = row ?? (from ? repos.quotations.getById(from) : null), project = repos.projects.getById(base?.project_id ?? projectId ?? '');
  return project ? <QuotationForm row={row} base={base} project={project} additional={(base?.kind ?? kind) === 'additional'}/> : <Text className="font-normal text-muted p-4">Project not found.</Text>;
}

function QuotationForm({ row, base, project, additional }: { row: QuotationRow | null; base: QuotationRow | null; project: ProjectRow; additional: boolean }) {
  const { repos, db } = useAppData(), modules = useModules(), accounts = repos.bankAccounts.list();
  // Terms and validity rarely change, so the last quotation fills them in. Tax depends on the customer, so it comes only from their own.
  const sent = repos.quotations.list().filter(item => item.sent_on), last = base ?? sent[0] ?? null;
  const taxed = base ?? sent.find(item => repos.projects.getById(item.project_id)?.customer_id === project.customer_id);
  const form = useForm({
    currency: (base?.currency ?? project.contract_currency ?? startCurrency(accounts, getHomeCurrency(db))) as string,
    date: row?.quote_date ?? today(), valid: row ? row.valid_until ?? '' : later(today(), last?.valid_until ? Math.max(0, daysBetween(last.quote_date, last.valid_until)) : 15),
    discount: base?.discount ? String(base.discount / 100) : '', taxLabel: taxed?.tax_label ?? '', taxPct: taxed?.tax_pct ? String(taxed.tax_pct) : '',
    days: base?.delivery_days == null || base.timeline.length ? '' : String(base.delivery_days), scope: base?.scope ?? '', exclusions: base?.exclusions ?? '', terms: last?.terms ?? '',
  });
  const { values, change, busy, submit } = form, currency = values.currency as Currency, agreed = calculateProject(project, [], []).expected;
  // A new offer is a record of its own, so its lines are too.
  const own = <T extends { id: string }>(line: T): T => row ? line : { ...line, id: uuidV7() };
  const [items, setItems] = useState<ItemDraft[]>(() => base ? base.items.map(item => own({ ...item, quantity: String(item.quantity), rate: String(item.rate / 100), discount: item.discount_pct ? String(item.discount_pct) : undefined }))
    : [additional ? newItem() : newItem(project.name, agreed ? String(agreed / 100) : '')]);
  const [stages, setStages] = useState<LineDraft[]>(() => (base?.stages ?? []).map(stage => own({ id: stage.id, label: stage.label, value: String(stage.pct) })));
  const [steps, setSteps] = useState<LineDraft[]>(() => (base?.timeline ?? []).map(step => own({ id: step.id, label: step.label, value: String(step.days) })));

  const draft = { items: items.map(item => ({ id: item.id, description: item.description, unit: item.unit, quantity: 1, rate: draftAmount(item) })), discount: amountSoFar(values.discount), tax_pct: Number(values.taxPct) || null, stages: stages.map(stage => ({ id: stage.id, label: stage.label, pct: Number(stage.value) || 0 })) };
  const { subtotal, tax, total } = calculateQuotation(draft), amounts = quotationStages(draft);
  const planned = stages.map(stage => stage.value).join(' / ');
  const pickPlan = (plan: [string, string][]) => () => setStages(plan.map(([label, value]) => newLine(label, value)));
  const currencies = currencyOptions(accounts, currency);
  const direct = additional && !base;

  const save = (straightIn: boolean) => void submit(async () => {
    const wholeDays = (text: string) => { const days = Number(text || '0'); if (!Number.isSafeInteger(days) || days < 0) throw new Error('Enter the delivery time in whole days.'); return days; };
    const input = {
      kind: additional ? 'additional' as const : 'original' as const, quote_date: values.date, valid_until: values.valid || null, currency,
      items: items.map(item => ({ id: item.id, description: item.description, unit: item.unit, quantity: Number(item.quantity),
        rate: item.rate.trim() ? amountMinor(item.rate, true) : 0, discount_pct: draftDiscount(item.discount) })),
      discount: values.discount.trim() ? amountMinor(values.discount, true) : 0, tax_label: values.taxLabel, tax_pct: values.taxPct.trim() ? Number(values.taxPct) : null,
      scope: values.scope, exclusions: values.exclusions, terms: values.terms, delivery_days: values.days.trim() ? wholeDays(values.days) : null,
      timeline: steps.map(step => ({ id: step.id, label: step.label, days: wholeDays(step.value) })), stages: stages.map(stage => ({ id: stage.id, label: stage.label, pct: Number(stage.value) })),
    };
    if (straightIn) { await repos.quotations.add({ ...input, project_id: project.id, valid_until: null }, values.date); router.back(); return; }
    const saved = row ? await repos.quotations.update(row.id, input) : await repos.quotations.create({ ...input, project_id: project.id, replaces: base?.id });
    router.replace({ pathname: '/quotation-preview', params: { id: saved.id } });
  });

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: additional ? 'Additional Work' : 'Quotation' }}/>
    <Rows>
      <ValueRow label="Project" value={project.name}/>
      <ValueRow label="Customer" value={repos.customers.getById(project.customer_id)?.client_name ?? ''}/>
      {!project.contract_currency && currencies.length > 1 && <Dropdown look="row" label="Currency" options={currencies} value={currency} onChange={value => change('currency', value)}/>}
      <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)}/>
      {modules.quotations && <DateField look="row" label="Valid Until" value={values.valid} onChange={value => change('valid', value)}/>}
    </Rows>
    <Section title="Items" add={{ label: 'Add Item', onPress: () => setItems([...items, newItem()]) }}><View className="gap-4">
      {items.map((item, index) => <ItemCard key={item.id} item={item} number={index + 1} currency={currency} onChange={next => setItems(items.map(old => old.id === next.id ? next : old))} onRemove={items.length > 1 ? () => setItems(items.filter(old => old.id !== item.id)) : undefined}/>)}
      <CatalogPicker items={repos.catalog.list()} currency={currency} onPick={item => setItems(current => [...current, catalogDraft(item, currency)])}/>
    </View></Section>
    <Section title="Payment Schedule" add={{ label: 'Add Payment Stage', onPress: () => setStages([...stages, newLine()]) }}><View className="gap-4">
      <Chips chips={PLANS.map(([label, plan]) => ({ label, on: planned === plan.map(([, value]) => value).join(' / '), pick: pickPlan(plan) }))}/>
      {stages.length > 0 && <LineRows lines={stages} onChange={setStages} name="Stage" unit="%" detail={index => total > 0 && amounts[index] ? formatMoney(amounts[index]!.amount, currency) : ''}/>}
    </View></Section>
    <Section title={additional ? 'Extra Time' : 'Delivery Timeline'} add={{ label: 'Add Delivery Step', onPress: () => setSteps([...steps, newLine('', steps.length ? '' : values.days)]) }}>
      {steps.length > 0 ? <LineRows lines={steps} onChange={setSteps} name="Step" unit="days"/>
        : <Rows><InputRow label={additional ? 'Added Days' : 'Days From Approval'} value={values.days} onChangeText={value => change('days', value)} placeholder="Optional" keyboardType="number-pad"/></Rows>}
    </Section>
    <AdditionalDetails summary={[values.taxPct && `${values.taxLabel || 'Tax'} ${values.taxPct}%`, values.terms && 'Terms'].filter(Boolean).join(', ')}
      initiallyOpen={!!(base && (base.discount || base.tax_pct || base.scope || base.exclusions || base.terms))}><View className="gap-4">
      <Rows>
        <InputRow label={`Discount (${currency})`} value={values.discount} onChangeText={value => change('discount', value)} placeholder="Optional" keyboardType="decimal-pad"/>
        <InputRow label="Tax Name" value={values.taxLabel} onChangeText={value => change('taxLabel', value)} placeholder="GST, VAT"/>
        <InputRow label="Tax (%)" value={values.taxPct} onChangeText={value => change('taxPct', value)} placeholder="Optional" keyboardType="decimal-pad"/>
      </Rows>
      <Card><Card.Body className="gap-4">{([['scope', 'Scope'], ['exclusions', 'Exclusions'], ['terms', 'Terms']] as const).map(([key, label]) => <TextField key={key}><Label>{label}</Label>
        <TextArea className="min-h-20" value={values[key]} onChangeText={value => change(key, value)} textAlignVertical="top"/></TextField>)}</Card.Body></Card>
    </View></AdditionalDetails>
    <Outcome lines={[...(draft.discount || tax ? [['Subtotal', formatMoney(subtotal, currency)]] as [string, string][] : []), ...(draft.discount ? [['Discount', formatMoney(-draft.discount, currency)]] as [string, string][] : []),
      ...(tax ? [[`${values.taxLabel || 'Tax'} ${values.taxPct}%`, formatMoney(tax, currency)]] as [string, string][] : []), ['Total', formatMoney(total, currency)],
      ...(additional && agreed ? [['Project Total', formatMoney(agreed + total, currency)]] as [string, string][] : [])]}/>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={busy} onPress={() => save(direct)}>{direct ? 'Add to Project' : 'Preview Quotation'}</LimeButton>
    {direct && modules.quotations && <Button variant="outline" isDisabled={busy} onPress={() => save(false)}>Preview Quotation</Button>}
  </FormScroll>;
}

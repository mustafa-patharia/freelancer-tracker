import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button } from 'heroui-native';
import { View } from 'react-native';
import { billingStages, invoiceStages, calculateInvoice, calculateProject, uninvoicedFee, type Currency, formatMoney } from '../../../src/domain';
import { billableAmount } from '../../../src/domain/projectCosts';
import { defaultAccountKey, getHomeCurrency } from '../../../src/data/repositories/settings';
import DateField from '../components/DateField';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { Section } from '../components/Section';
import { Chips } from '../components/Chips';
import { LimeButton } from '../components/LimeButton';
import { AmountInput, CheckRow, InputRow, Outcome, Rows, ValueRow } from '../components/Rows';
import { Alert } from '../components/surfaces';
import { accountName, accountsFor, currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';

const SHARES = [25, 50, 75];

/** The fee leads and is worked out from the project's quote and the ticked services, until one is typed. */
export default function InvoiceScreen() {
  const { id, projectId } = useLocalSearchParams<{ id?: string; projectId?: string }>(), { repos, db } = useAppData();
  const row = id ? repos.invoices.getById(id) : null, start = projectId ? repos.projects.getById(projectId) : null;
  const accounts = repos.bankAccounts.list(), customers = repos.customers.list(), expenses = repos.expenseItems.list(), allInvoices = repos.invoices.list();
  /** The newest invoice of a customer, which says how that customer is usually billed. */
  const latest = (customer: string) => row ? undefined : allInvoices.find(invoice => invoice.customer_id === customer);
  const usualCurrency = (customer: string) => latest(customer)?.currency ?? startCurrency(accounts, getHomeCurrency(db));
  const firstCustomer = row?.customer_id ?? start?.customer_id ?? (customers.length === 1 ? customers[0]!.id : '');
  const form = useForm({
    date: row?.invoice_date ?? today(), customer: firstCustomer, project: row?.project_id ?? start?.id ?? '', currency: (row?.currency ?? start?.contract_currency ?? usualCurrency(firstCustomer)) as string,
    bank: row?.pay_to_bank_id ?? '', fee: row ? String((row.billed_amount - (row.reimbursement_amount ?? 0)) / 100) : '', pct: row?.invoice_pct == null ? '' : String(Number((row.invoice_pct * 100).toFixed(4))),
    bonus: row?.bonus_received == null ? '' : String(row.bonus_received / 100), alt: (row?.alt_currency ?? '') as string, altAmount: row?.alt_amount == null ? '' : String(row.alt_amount / 100),
  });
  const { values, change, busy, submit } = form, currency = values.currency as Currency;
  const [serviceIds, setServiceIds] = useState<string[]>([...(row?.service_ids ?? [])]), [expenseIds, setExpenseIds] = useState<string[]>(expenses.filter(item => item.invoice_id === row?.id).map(item => item.id));
  /** The project's agreed payment stages and additional work. A price with no stages is simply the project's uninvoiced fee. */
  const stagesOf = (project: string) => project ? billingStages(repos.quotations.listByProject(project), allInvoices.filter(invoice => invoice.id !== row?.id)).filter(item => !item.invoice_id && (item.quotation.stages.length > 0 || item.quotation.kind === 'additional')) : [];
  /** The next stage of the agreed schedule is the likely one. */
  const nextStage = (project: string) => stagesOf(project).sort((a, b) => a.quotation.kind.localeCompare(b.quotation.kind) * -1).slice(0, 1).map(item => item.key);
  const [stageKeys, setStageKeys] = useState<string[]>(row ? invoiceStages(row) : nextStage(start?.id ?? ''));
  // A typed fee stays as typed. Before that it follows the project and the services.
  const [typed, setTyped] = useState(!!row), [more, setMore] = useState(!!row && (row.invoice_pct != null || row.bonus_received != null || !!row.alt_currency));
  const toggle = (id: string) => (on: boolean) => (old: string[]) => on ? [...old, id] : old.filter(item => item !== id);

  const projects = repos.projects.list().filter(item => item.customer_id === values.customer), project = projects.find(item => item.id === values.project);
  const services = repos.services.list().filter(item => item.customer_id === values.customer && item.currency === currency && !allInvoices.some(invoice => invoice.id !== row?.id && invoice.service_ids.includes(item.id)))
    .map(item => ({ ...item, amount: repos.services.calculate(item.id).amount }));
  const serviceTotal = services.reduce((sum, item) => sum + (serviceIds.includes(item.id) ? item.amount ?? 0 : 0), 0);
  // Unchanged services keep the fee they were billed at, even if hours were logged since.
  const sameServices = !!row && values.project === (row.project_id ?? '') && serviceIds.length === row.service_ids.length && serviceIds.every(item => row.service_ids.includes(item));
  const billedServices = sameServices && row.project_id ? row.billed_service_amount ?? serviceTotal : serviceTotal;

  const quoted = project && project.contract_currency === currency ? calculateProject(project, [], []).expected : null;
  const uninvoiced = quoted == null || !project ? null : uninvoicedFee(project, quoted, allInvoices.filter(invoice => invoice.project_id === project.id && invoice.id !== row?.id)
    .map(invoice => ({ invoice, calculation: calculateInvoice(invoice, [], repos.services.list().map(item => ({ id: item.id, currency: item.currency, amount: repos.services.calculate(item.id).amount }))) })));
  // A stage larger than what is left was already billed as part of a typed fee.
  const stages = stagesOf(values.project).filter(item => item.quotation.currency === currency && (uninvoiced == null || item.amount <= uninvoiced)), staged = stages.reduce((sum, item) => sum + (stageKeys.includes(item.key) ? item.amount : 0), 0);
  const pct = Number(values.pct), share = quoted != null && values.pct.trim() && pct > 0 && pct <= 100 ? Math.round(quoted * pct / 100) : null;
  const suggested = (staged || (share ?? uninvoiced ?? 0)) + serviceTotal, fee = typed ? values.fee : suggested ? String(suggested / 100) : '';
  const suggest = (part: string) => { change('pct', part); setTyped(false); };
  const chips = stages.length ? [] : uninvoiced ? [{ label: `Uninvoiced ${formatMoney(uninvoiced, currency)}`, on: !typed && share == null, pick: () => suggest('') },
    ...SHARES.filter(value => quoted! * value / 100 <= uninvoiced).map(value => ({ label: `${value}%`, on: !typed && pct === value, pick: () => suggest(String(value)) }))]
    : typed && serviceTotal > 0 && amountSoFar(fee) !== serviceTotal ? [{ label: `Services ${formatMoney(serviceTotal, currency)}`, on: false, pick: () => setTyped(false) }] : [];

  const refunds = new Map<string, number>(); for (const item of repos.moneyIn.list()) if (item.expense_id) refunds.set(item.expense_id, (refunds.get(item.expense_id) ?? 0) + item.amount);
  // An expense already on this invoice keeps the amount it was billed at, even if a refund came later.
  const billable = (item: (typeof expenses)[number]) => row && item.invoice_id === row.id ? item.billed_amount ?? item.project_amount ?? 0 : billableAmount(item, refunds.get(item.id) ?? 0);
  const extra = expenses.filter(item => item.project_id === values.project && item.cost_treatment === 'excluded' && item.project_currency === currency && (!item.invoice_id || item.invoice_id === row?.id) && billable(item) > 0);
  const reimbursement = extra.reduce((sum, item) => sum + (expenseIds.includes(item.id) ? billable(item) : 0), 0);

  const banks = accountsFor(accounts, 'receive_payments', row?.pay_to_bank_id).filter(item => item.currency === currency || item.currency === values.alt), usable = (bank?: string | null) => banks.find(item => item.id === bank)?.id;
  const bank = usable(values.bank) ?? usable(latest(values.customer)?.pay_to_bank_id) ?? usable(repos.settings.get(defaultAccountKey(currency))) ?? (banks.length === 1 ? banks[0]!.id : '');
  const currencies = currencyOptions(accounts, row?.currency, row?.alt_currency, currency, values.alt), alternatives = currencies.filter(item => item.value !== currency);

  const setCurrency = (value: string) => { change('currency', value); change('alt', ''); change('bank', ''); setServiceIds([]); setExpenseIds([]); };
  const setProject = (value: string) => { const next = repos.projects.getById(value)?.contract_currency; change('project', value); change('pct', ''); setExpenseIds([]); setStageKeys(nextStage(value)); if (next && next !== currency) setCurrency(next); };
  const setCustomer = (value: string) => { change('customer', value); change('project', ''); setStageKeys([]); change('pct', ''); setCurrency(usualCurrency(value)); };
  const total = amountSoFar(fee) + reimbursement;

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: row ? 'Edit Invoice' : 'New Invoice' }}/>
    <View className="gap-2">
      <AmountInput label="Fee" currency={currency} value={fee} onChange={value => { change('fee', value); setTyped(true); if (!typed && SHARES.includes(pct)) change('pct', ''); }}/>
      <Chips chips={chips}/>
    </View>
    <Rows>
      <Dropdown look="row" label="Customer" placeholder="Select" options={customers.map(item => ({ value: item.id, label: item.client_name }))} value={values.customer} onChange={setCustomer}/>
      {(projects.length > 0 || !!values.project) && <Dropdown look="row" label="Project" options={[{ value: '', label: 'None' }, ...projects.map(item => ({ value: item.id, label: item.name }))]} value={values.project} onChange={setProject}/>}
      {currencies.length > 1 && !project?.contract_currency && <Dropdown look="row" label="Currency" options={currencies} value={currency} onChange={setCurrency}/>}
      <Dropdown look="row" label="Account" placeholder="Select" options={banks.map(item => ({ value: item.id, label: `${accountName(item)}, ${item.currency}` }))} value={bank} onChange={value => change('bank', value)}/>
      <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)}/>
    </Rows>
    {stages.length > 0 && <Section title="Payment Stages">
      <Rows>{stages.map(item => <CheckRow key={item.key} label={item.id !== 'full' ? item.label : item.quotation.items.map(line => line.description).join(', ')} value={formatMoney(item.amount, currency)} on={stageKeys.includes(item.key)} onChange={on => { setStageKeys(toggle(item.key)(on)); if (!row) setTyped(false); }}/>)}</Rows></Section>}
    {services.length > 0 && <Section title="Services">
      <Rows>{services.map(item => <CheckRow key={item.id} label={item.description} value={item.amount == null ? 'No Rate' : formatMoney(item.amount, currency)} on={serviceIds.includes(item.id)} onChange={on => setServiceIds(toggle(item.id)(on))}/>)}</Rows></Section>}
    {extra.length > 0 && <Section title="Billable Expenses">
      <Rows>{extra.map(item => <CheckRow key={item.id} label={item.description} value={formatMoney(billable(item), currency)} on={expenseIds.includes(item.id)} onChange={on => setExpenseIds(toggle(item.id)(on))}/>)}</Rows></Section>}
    {more ? <Rows>
      <InputRow label="Milestone (%)" value={values.pct} onChangeText={value => change('pct', value)} placeholder="Optional" keyboardType="decimal-pad"/>
      <InputRow label={`Bonus (${currency})`} value={values.bonus} onChangeText={value => change('bonus', value)} placeholder="Optional" keyboardType="decimal-pad"/>
      {alternatives.length > 0 && <Dropdown look="row" label="Second Currency" options={[{ value: '', label: 'None' }, ...alternatives]} value={values.alt} onChange={value => { change('alt', value); change('bank', ''); }}/>}
      {!!values.alt && <InputRow label={`Total (${values.alt})`} value={values.altAmount} onChangeText={value => change('altAmount', value)} placeholder="Required" keyboardType="decimal-pad"/>}
    </Rows> : <Rows><ValueRow label="Additional Details" value="" onPress={() => setMore(true)}/></Rows>}
    <Outcome lines={[...(reimbursement > 0 ? [['Fee', formatMoney(amountSoFar(fee), currency)], ['Expenses', formatMoney(reimbursement, currency)]] as [string, string][] : []), ['Invoice Total', formatMoney(total, currency)],
      ...(uninvoiced != null ? [['Uninvoiced', formatMoney(Math.max(0, uninvoiced - Math.max(0, amountSoFar(fee) - billedServices)), currency)] as [string, string]] : [])]}/>
    {!customers.length && <Button variant="outline" onPress={() => router.push('/customer')}>New Customer</Button>}
    {!banks.length && <Button variant="outline" onPress={() => router.push(accounts.length ? '/banks' : '/bank')}>{accounts.length ? 'Payment Methods' : 'New Account'}</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={busy || !bank || !values.customer || (!row && !total)} onPress={() => void submit(async () => {
      if (id && !row) throw new Error('Invoice not found.');
      const part = values.pct.trim() ? pct / 100 : null; if (part !== null && (!Number.isFinite(part) || part < 0 || part > 1)) throw new Error('Enter a milestone between 0 and 100%.');
      const billed = amountMinor(fee || '0', true) + reimbursement;
      if (!sameServices && services.some(item => serviceIds.includes(item.id) && item.amount == null)) throw new Error('Complete pricing on the selected services first.');
      if (!(sameServices && !row.project_id) && billed - reimbursement < billedServices) throw new Error('The fee must cover the selected services.');
      if (billed - reimbursement < staged + (values.project ? billedServices : 0)) throw new Error('The fee must cover the selected payment stages.');
      const input = { quote_stages: stages.filter(item => stageKeys.includes(item.key)).map(item => item.key), invoice_date: values.date, customer_id: values.customer, project_id: values.project || null, currency, pay_to_bank_id: bank, billed_amount: billed, invoice_pct: part, bonus_received: values.bonus ? amountMinor(values.bonus, true) : null,
        alt_currency: values.alt ? values.alt as Currency : null, alt_amount: values.alt ? amountMinor(values.altAmount) : null, service_ids: serviceIds, expense_ids: expenseIds };
      const saved = row ? await repos.invoices.update(row.id, input) : await repos.invoices.create(input);
      router.replace({ pathname: '/invoice-detail', params: { id: saved.id } });
    })}>Save Invoice</LimeButton>
  </FormScroll>;
}

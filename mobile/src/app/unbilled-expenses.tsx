import { formatMoney, invoiceProjectIds } from '../../../src/domain';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Checkbox, PressableFeedback, Separator } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { Dropdown, ROW_CLASS } from '../components/Dropdown';
import { EmptyState } from '../components/EmptyState';
import { FormScroll } from '../components/FormScroll';
import { LimeButton } from '../components/LimeButton';
import { InputRow, Rows } from '../components/Rows';
import { Alert, ListGroup } from '../components/surfaces';
import { billableAmount } from '../../../src/domain/projectCosts';
import { defaultAccountKey } from '../../../src/data/repositories/settings';
import { accountName, accountsFor } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { showDay } from '../lib/dates';
import { today, useForm } from '../lib/form';

const NEW = 'new';

/** Billable expenses of one project, ready to go on an invoice. Everything is chosen already, so one tap is enough. */
export default function UnbilledExpensesScreen() {
  const given = useLocalSearchParams<{ projectId?: string; expenseId?: string }>(), { repos } = useAppData();
  useLiveData();
  const form = useForm({ project: given.projectId ?? '', invoice: NEW, bank: '', markup: '' }), { values, change } = form;
  const [left, setLeft] = useState<string[]>([]);
  const refunds = new Map<string, number>();
  for (const row of repos.moneyIn.list()) if (row.expense_id) refunds.set(row.expense_id, (refunds.get(row.expense_id) ?? 0) + row.amount);
  const open = repos.expenseItems.list().filter(row => row.cost_treatment === 'excluded' && !row.invoice_id && billableAmount(row, refunds.get(row.id) ?? 0) > 0);
  const projects = repos.projects.list().filter(item => open.some(row => row.project_id === item.id)), project = projects.find(item => item.id === values.project) ?? projects[0];
  if (!project) return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4"><EmptyState illustration="expense" title="No Unbilled Expenses" description="Billable project expenses wait here until they are invoiced." actionLabel="New Expense" onAction={() => router.replace('/expense')}/></FormScroll>;
  const rows = open.filter(row => row.project_id === project.id && row.project_currency === open.find(first => first.project_id === project.id)!.project_currency), currency = rows[0]!.project_currency!;
  const chosen = rows.filter(row => !left.includes(row.id)), percent = Number(values.markup.replace(',', '.') || 0), markup = Number.isFinite(percent) && percent >= 0 ? percent / 100 : 0;
  const total = chosen.reduce((sum, row) => sum + billableAmount(row, refunds.get(row.id) ?? 0, markup), 0);
  // An invoice with a payment on it is closed to changes.
  const invoices = repos.invoices.list().filter(row => invoiceProjectIds(row).includes(project.id) && row.currency === currency && !repos.payments.listByInvoice(row.id).some(payment => !payment.voided_at && !payment.reverses_payment_id));
  const invoice = invoices.find(row => row.id === values.invoice), usual = repos.settings.get(defaultAccountKey(currency));
  const banks = accountsFor(repos.bankAccounts.list(), 'receive_payments').filter(row => row.currency === currency), bank = banks.find(row => row.id === values.bank) ?? banks.find(row => row.id === usual) ?? banks[0];
  const save = () => void form.submit(async () => {
    if (!Number.isFinite(percent) || percent < 0 || percent > 1000) throw new Error('Enter a markup between 0 and 1000%.');
    const added = chosen.map(row => row.id);
    const saved = invoice
      ? await repos.invoices.update(invoice.id, { billed_amount: invoice.billed_amount + total, expense_ids: [...repos.expenseItems.list().filter(row => row.invoice_id === invoice.id).map(row => row.id), ...added], expense_markup: markup })
      : await repos.invoices.create({ invoice_date: today(), customer_id: project.customer_id, project_id: project.id, currency, pay_to_bank_id: bank!.id, billed_amount: total, expense_ids: added, expense_markup: markup });
    router.replace({ pathname: '/invoice-detail', params: { id: saved.id } });
  });
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <View><Text className="font-normal text-base text-muted">{repos.customers.getById(project.customer_id)?.client_name}</Text>
      <Text className="font-display text-foreground text-title" adjustsFontSizeToFit numberOfLines={1} accessibilityLiveRegion="polite">{formatMoney(total, currency)}</Text></View>
    <ListGroup>{rows.map((row, index) => { const on = !left.includes(row.id), toggle = () => setLeft(on ? [...left, row.id] : left.filter(id => id !== row.id));
      return <View key={row.id}>{index > 0 && <Separator className="ml-14 mr-4"/>}<PressableFeedback accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${row.description}, ${formatMoney(row.project_amount!, currency)}`} onPress={toggle} className={ROW_CLASS + ' py-4'}>
        <View pointerEvents="none"><Checkbox variant="secondary" isSelected={on}/></View>
        <View className="flex-1"><Text className="font-medium text-base text-foreground" numberOfLines={1}>{row.description}</Text><Text className="font-normal text-sm text-muted">{showDay(row.expense_date)}</Text></View>
        <Text className="font-semibold text-base text-foreground">{formatMoney(billableAmount(row, refunds.get(row.id) ?? 0, markup), currency)}</Text>
      </PressableFeedback></View>; })}</ListGroup>
    <Rows>
      <Dropdown look="row" label="Project" options={projects.map(item => ({ value: item.id, label: item.name }))} value={project.id} onChange={value => { change('project', value); change('invoice', NEW); change('bank', ''); setLeft([]); }}/>
      <Dropdown look="row" label="Invoice" options={[{ value: NEW, label: 'New Invoice' }, ...invoices.map(row => ({ value: row.id, label: `${row.code}, ${formatMoney(row.billed_amount, row.currency)}` }))]} value={invoice?.id ?? NEW} onChange={value => change('invoice', value)}/>
      {!invoice && <Dropdown look="row" label="Account" placeholder="Select" options={banks.map(row => ({ value: row.id, label: accountName(row) }))} value={bank?.id ?? ''} onChange={value => change('bank', value)}/>}
      <InputRow label="Markup (%)" value={values.markup} onChangeText={value => change('markup', value)} placeholder="0" keyboardType="decimal-pad"/>
    </Rows>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={form.busy || !chosen.length || (!invoice && !bank)} onPress={save}>{invoice ? 'Update Invoice' : 'Create Invoice'}</LimeButton>
  </FormScroll>;
}

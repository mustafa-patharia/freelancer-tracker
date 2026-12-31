import { formatMoney } from '../../../src/domain';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, PressableFeedback, useThemeColor } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { RowIcon } from '../components/RowEnd';
import { Text } from '../components/Text';
import { SvgXml } from 'react-native-svg';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { Rows, ValueRow } from '../components/Rows';
import { Alert } from '../components/surfaces';
import { expenseStandings } from '../../../src/data/expenseOverview';
import { accountName } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { showDay } from '../lib/dates';
import { collectInvoice, settlePerson, STATUS_TEXT, typeOf } from '../lib/expenses';
import { useForm } from '../lib/form';
import { icons } from '../lib/icons';
import { showPopUp } from '../lib/pop-up';
import { openReceipt, pickReceipt } from '../lib/receipt';

type Step = { name: string; detail: string; done: boolean; amount?: string; tone?: string; onPress?: () => void };

/** One expense from payment to recovery: what has happened, what is next, and the record behind each step. */
export default function ExpenseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { repos } = useAppData(), form = useForm({});
  useLiveData();
  const expense = repos.expenseItems.getById(id), standing = expense && expenseStandings(repos).get(id);
  if (!expense || !standing) return <Text className="font-normal text-muted p-4">Expense not found.</Text>;
  const { status, refunded, due, dueCurrency } = standing, type = typeOf(expense), billable = expense.cost_treatment === 'excluded';
  const project = expense.project_id ? repos.projects.getById(expense.project_id) : null, customer = project && repos.customers.getById(project.customer_id);
  const invoice = expense.invoice_id ? repos.invoices.getById(expense.invoice_id) : null, bank = expense.bank_account_id ? repos.bankAccounts.getById(expense.bank_account_id) : null;
  const personId = expense.for_person_id ?? expense.paid_by_person_id, person = personId ? repos.people.getById(personId) : null;
  const refunds = repos.moneyIn.list().filter(row => row.expense_id === id).reverse(), receipt = repos.expenseReceipts.getByExpense(id);
  const received = invoice ? repos.payments.listByInvoice(invoice.id).filter(row => row.status === 'Received' && !row.voided_at && !row.reverses_payment_id).map(row => row.date_received ?? '').sort().at(-1) : undefined;
  const openInvoice = invoice ? () => router.push({ pathname: '/invoice-detail', params: { id: invoice.id } }) : undefined;
  const openPerson = person ? () => router.push({ pathname: '/person-detail', params: { id: person.id } }) : undefined;

  const steps: Step[] = [
    { name: 'Paid', detail: `${person && expense.paid_by_person_id ? person.name : bank ? accountName(bank) : ''}, ${showDay(expense.expense_date)}`, done: true, amount: formatMoney(expense.amount, expense.currency),
      onPress: bank ? () => router.push({ pathname: '/bank-detail', params: { id: bank.id } }) : openPerson },
    ...refunds.map(row => ({ name: 'Refunded', detail: showDay(row.received_date), done: true, amount: formatMoney(row.amount, row.currency), onPress: () => router.push({ pathname: '/money-in', params: { id: row.id } }) })),
    ...(billable && status !== 'Refunded' ? [
      { name: 'Invoiced', detail: invoice ? `${invoice.code}, ${showDay(invoice.invoice_date)}` : `${formatMoney(due, dueCurrency)} unbilled`, done: !!invoice, tone: STATUS_TEXT.Unbilled, onPress: openInvoice,
        amount: invoice && expense.billed_amount && expense.billed_amount !== expense.amount ? formatMoney(expense.billed_amount, invoice.currency) : undefined },
      { name: 'Reimbursed', detail: status === 'Reimbursed' ? received ? showDay(received) : 'Paid' : invoice ? `${formatMoney(due, dueCurrency)} due` : 'Pending', done: status === 'Reimbursed', tone: invoice ? STATUS_TEXT.Unbilled : undefined, onPress: openInvoice },
    ] : []),
    ...(person && (status === 'Settled' || status === 'Recoverable' || status === 'Payable') ? [{ name: 'Settled', detail: status === 'Settled' ? person.name : `${formatMoney(due, dueCurrency)} due`, done: status === 'Settled', tone: STATUS_TEXT[status], onPress: openPerson }] : []),
  ];

  // The one step that moves this expense forward. A finished one has none.
  const next = status === 'Unbilled' ? { label: 'Create Invoice', go: () => router.push({ pathname: '/unbilled-expenses', params: { projectId: expense.project_id!, expenseId: id } }) }
    : status === 'Invoiced' && invoice ? { label: 'Record Payment', go: () => collectInvoice(repos, invoice.id) }
      : status === 'Recoverable' ? { label: 'Record Repayment', go: () => settlePerson(repos, personId!, { amount: due, currency: dueCurrency }) }
        : status === 'Payable' ? { label: 'Record Settlement', go: () => settlePerson(repos, personId!, { amount: -due, currency: dueCurrency }) } : null;
  const canRefund = !expense.for_person_id && refunded < expense.amount;
  const attach = () => void form.submit(async () => { const file = await pickReceipt(); if (file) await repos.expenseReceipts.save(id, file); });
  const receiptMenu = () => showPopUp('Receipt', receipt!.file_name, [
    { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => repos.expenseReceipts.save(id, null)) }, { text: 'Replace', onPress: attach },
    { text: 'Open', onPress: () => void form.submit(async () => { const data = repos.expenseReceipts.data(receipt!.id); if (!data) throw new Error('Receipt not found.'); await openReceipt(receipt!, data); }) }]);
  const remove = () => showPopUp('Delete Expense', 'The account and project totals will be adjusted.', [{ text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void form.submit(() => { repos.expenseItems.softDelete(id); router.back(); }) }]);

  return <ScrollView className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-6 pb-8">
    <HeaderActions title={expense.description} actions={invoice ? [] : [
      { icon: 'edit', label: 'Edit Expense', onPress: () => router.push({ pathname: '/expense', params: { id } }) }, { icon: 'trash', label: 'Delete Expense', danger: true, onPress: remove }]}/>
    <View><Text className="font-normal text-base text-muted">{type} Expense</Text>
      <Text className="font-display text-foreground text-title" adjustsFontSizeToFit numberOfLines={1}>{formatMoney(expense.amount, expense.currency)}</Text></View>
    <View>{steps.map((step, index) => <TimelineStep key={index} step={step} last={index === steps.length - 1} line={!!steps[index + 1]?.done}/>)}</View>
    <Rows>
      {project && <ValueRow label="Project" value={project.name} onPress={() => router.push({ pathname: '/project-detail', params: { id: project.id } })}/>}
      {customer && <ValueRow label="Customer" value={customer.client_name} onPress={() => router.push({ pathname: '/customer', params: { id: customer.id } })}/>}
      {project && <ValueRow label="Billable" value={billable ? 'Yes' : 'No'}/>}
      {person && <ValueRow label={expense.for_person_id ? 'Beneficiary' : 'Payer'} value={person.name} onPress={openPerson}/>}
      {refunded > 0 && <ValueRow label="Net Cost" value={formatMoney(expense.amount - refunded, expense.currency)}/>}
      {!expense.for_person_id && <ValueRow label="Category" value={repos.expenseCategories.list().find(item => item.id === expense.category_id)?.name ?? 'None'}/>}
      <ValueRow label="Receipt" value={receipt?.file_name ?? 'None'} icon={receipt ? 'chevron-left' : 'attach'} onPress={receipt ? receiptMenu : attach}/>
    </Rows>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <View className="gap-3">
      {next && <LimeButton onPress={next.go}>{next.label}</LimeButton>}
      <View className="flex-row gap-3">
        {canRefund && <Button variant="outline" className="flex-1" onPress={() => router.push({ pathname: '/money-in', params: { kind: 'refund', expense: id } })}>Refund</Button>}
        <Button variant="outline" className="flex-1" onPress={() => router.push({ pathname: '/expense', params: { copy: id } })}>Duplicate</Button>
      </View>
    </View>
  </ScrollView>;
}

function TimelineStep({ step: { name, detail, done, amount, tone, onPress }, last, line }: { step: Step; last: boolean; line: boolean }) {
  const surface = String(useThemeColor('accent-foreground'));
  return <PressableFeedback accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={`${name}, ${detail}, ${done ? 'Done' : 'Open'}`} isDisabled={!onPress} onPress={onPress} className="flex-row gap-3 opacity-100">
    <View className="items-center">
      <View className={'size-6 rounded-full items-center justify-center ' + (done ? 'bg-accent' : 'border-2 border-muted')}>{done && <SvgXml xml={icons.check.replace(/black/g, surface)} width={14} height={14}/>}</View>
      {!last && <View className={'w-0.5 flex-1 my-1 ' + (line ? 'bg-accent' : 'bg-tint-neutral-strong')}/>}
    </View>
    <View className={'flex-1 flex-row items-start gap-2 min-h-11 ' + (last ? '' : 'pb-4')}>
      <View className="flex-1"><Text className="font-medium text-base text-foreground">{name}</Text><Text className={'font-normal text-sm ' + (done ? 'text-muted' : tone ?? 'text-muted')}>{detail}</Text></View>
      {!!amount && <Text className="font-medium text-base text-foreground">{amount}</Text>}
      {!!onPress && <View className="h-6 justify-center"><RowIcon name="chevron-left" muted/></View>}
    </View>
  </PressableFeedback>;
}

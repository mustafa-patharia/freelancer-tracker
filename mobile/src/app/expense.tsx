import { useMemo, useState } from 'react';
import { PillButton, PillTrack } from '../components/SelectionPills';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Tabs } from 'heroui-native';
import { ScrollView, View } from 'react-native';
import { CoverGap, useCover } from '../components/CoverGap';
import DateField from '../components/DateField';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { LimeButton } from '../components/LimeButton';
import { AmountInput, InputRow, Outcome, Rows, SwitchRow, ValueRow } from '../components/Rows';
import { Alert } from '../components/surfaces';
import { accountName, accountsFor, currencyOptions, startCurrency } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { EXPENSE_TYPES, typeOf, type ExpenseType } from '../lib/expenses';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';
import { NEW_PERSON, personOptions, savedPerson } from '../lib/people';
import { showPopUp } from '../lib/pop-up';
import { pickReceipt } from '../lib/receipt';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import type { CreateExpenseItemInput, ExpenseItemRow, PaymentReceiptInput } from '../../../src/data/types';
import { formatMoney, type Currency } from '../../../src/domain';
import { useModules } from '../lib/modules';

/** Payment Source also lists people, so their choices carry this in front of the person's id. */
const PAID_BY = 'person:';

/** Amount first, then the type. Only the lines that type needs are shown, and everything already known is filled in.
 * `id` edits an expense, `copy` starts a new one like it. */
export default function ExpenseScreen() {
  const given = useLocalSearchParams<{ id?: string; copy?: string; projectId?: string; person?: string; bank?: string; date?: string; amount?: string; description?: string }>(), { id, projectId } = given;
  const { db, repos } = useAppData();
  const modules = useModules();
  const existing = id ? repos.expenseItems.getById(id) : null, from = existing ?? (given.copy ? repos.expenseItems.getById(given.copy) : null);
  const peopleEnabled = modules.people || !!from?.for_person_id || !!from?.paid_by_person_id || !!given.person;
  const accounts = repos.bankAccounts.list(), people = repos.people.list(), home = startCurrency(accounts, getHomeCurrency(db));
  const projects = repos.projects.list().filter(project => modules.projects || project.id === (from?.project_id ?? projectId));
  // The default accounts come first, and a new expense starts on the one for your own currency.
  const isUsual = (bank: (typeof accounts)[number]) => repos.settings.get('default_account_' + bank.currency) === bank.id;
  const banks = accountsFor(accounts, 'use_for_expenses', from?.bank_account_id ?? given.bank).sort((a, b) => Number(isUsual(b)) - Number(isUsual(a)));
  const usual = banks.find(bank => bank.currency === home && isUsual(bank)) ?? (banks.length === 1 ? banks[0] : undefined);
  const sourceOf = (expense: ExpenseItemRow) => expense.paid_by_person_id ? PAID_BY + expense.paid_by_person_id : expense.bank_account_id ?? '';
  const form = useForm({
    type: (from ? typeOf(from) : projectId ? 'Project' : given.person ? 'Recoverable' : 'Business') as string,
    amount: from ? String(from.amount / 100) : given.amount ?? '', description: from?.description ?? given.description ?? '', date: existing?.expense_date ?? given.date ?? today(),
    bank: from ? sourceOf(from) : given.bank ?? usual?.id ?? '', currency: from?.currency ?? home, category: from?.category_id ?? '',
    project: from?.project_id ?? projectId ?? (projects.length === 1 ? projects[0]!.id : ''), billable: from?.cost_treatment === 'included' ? '' : 'yes', projectAmount: from?.project_amount == null ? '' : String(from.project_amount / 100),
    forPerson: from?.for_person_id ?? given.person ?? '', forName: '', byName: '', gst: existing?.gst_amount == null ? '' : String(existing.gst_amount / 100), gstin: from?.vendor_gstin ?? '',
  });
  const { values, change, busy, submit } = form, type = values.type as ExpenseType;
  // undefined: unchanged. null: removed when the expense is saved.
  const [receipt, setReceipt] = useState<PaymentReceiptInput | null>(), saved = existing ? repos.expenseReceipts.getByExpense(existing.id) : null, file = receipt === undefined ? saved : receipt;

  // The last expense of each name, so a repeated one needs only its amount.
  const past = useMemo(() => { const names = new Map<string, ExpenseItemRow>(); for (const row of repos.expenseItems.list()) if (!names.has(row.description.toLowerCase())) names.set(row.description.toLowerCase(), row); return [...names.values()]; }, [repos]);
  const typed = values.description.trim().toLowerCase();
  const suggestions = from || given.description ? [] : past.filter(row => row.description.toLowerCase() !== typed && row.description.toLowerCase().includes(typed) && (!projectId || row.project_id === projectId)
    && (peopleEnabled || (!row.for_person_id && !row.paid_by_person_id))
    && (!row.project_id || projects.some(project => project.id === row.project_id)) && (row.paid_by_person_id || banks.some(bank => bank.id === row.bank_account_id))).slice(0, 5);
  const repeat = (row: ExpenseItemRow) => {
    change('description', row.description); change('type', typeOf(row)); change('bank', sourceOf(row)); change('currency', row.currency); change('category', row.category_id ?? '');
    change('forPerson', row.for_person_id ?? ''); if (row.project_id) { change('project', row.project_id); change('billable', row.cost_treatment === 'excluded' ? 'yes' : ''); }
  };

  const isProject = type === 'Project', forOther = type === 'Recoverable';
  const paidBy = !forOther && values.bank.startsWith(PAID_BY) ? values.bank.slice(PAID_BY.length) : '';
  const bank = banks.find(item => item.id === values.bank), currency = paidBy ? values.currency as Currency : bank?.currency;
  const takesGst = currency === 'INR' && (type === 'Business' || type === 'Project');
  const project = projects.find(item => item.id === values.project);
  const cross = isProject && !!currency && !!project?.contract_currency && currency !== project.contract_currency;
  const amount = amountSoFar(values.amount), projectAmount = cross ? amountSoFar(values.projectAmount) : amount;
  // What this expense already takes from the same account is in its balance, so only the rest is new.
  const cover = useCover({ bank, out: amount - (existing && existing.bank_account_id === bank?.id ? existing.amount : 0), date: values.date, notes: `Covers an expense: ${values.description.trim()}` });
  const shown = currency ?? home, billable = isProject && !!values.billable;
  const result: [string, string][] = [
    ['Status', billable ? 'Unbilled' : forOther ? 'Recoverable' : paidBy ? 'Payable' : 'Paid'],
    ...(billable ? [['Receivable', formatMoney(projectAmount, project?.contract_currency ?? shown)] as [string, string]] : forOther ? [['Receivable', formatMoney(amount, shown)] as [string, string]] : paidBy ? [['Payable', formatMoney(amount, shown)] as [string, string]] : []),
    ['Net Spending', formatMoney(billable || forOther ? 0 : amount, shown)],
  ];
  const attach = () => void submit(async () => { const next = await pickReceipt(); if (next) setReceipt(next); });

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: existing ? 'Edit Expense' : 'New Expense' }}/>
    <AmountInput currency={shown} value={values.amount} onChange={value => change('amount', value)}/>
    <Tabs value={type} onValueChange={value => change('type', value)}><PillTrack>
      {EXPENSE_TYPES.filter(name => name === 'Project' ? modules.projects || type === 'Project' : name !== 'Recoverable' || peopleEnabled).map(name => <Tabs.Trigger key={name} value={name} className="grow h-11 px-1"><Tabs.Label className="text-sm">{name}</Tabs.Label></Tabs.Trigger>)}</PillTrack></Tabs>
    <View className="gap-3">
      <Rows>
        <InputRow label="Description" value={values.description} onChangeText={value => change('description', value)} placeholder="Required" autoCapitalize="words"/>
        {isProject && <Dropdown look="row" label="Project" placeholder="Select" options={projects.map(item => ({ value: item.id, label: item.name }))} value={values.project} onChange={value => change('project', value)}/>}
        {isProject && <SwitchRow label="Billable" on={!!values.billable} onChange={on => change('billable', on ? 'yes' : '')} disabled={busy}/>}
        {forOther && <Dropdown look="row" label="Beneficiary" placeholder="Select" options={[...personOptions(people), { value: NEW_PERSON, label: 'New Person' }]} value={values.forPerson} onChange={value => change('forPerson', value)}/>}
        {forOther && values.forPerson === NEW_PERSON && <InputRow label="Name" value={values.forName} onChangeText={value => change('forName', value)} placeholder="Required" autoCapitalize="words"/>}
        {!forOther && <Dropdown look="row" label="Category" placeholder="None" options={[{ value: '', label: 'None' }, ...repos.expenseCategories.list().map(item => ({ value: item.id, label: item.name }))]} value={values.category} onChange={value => change('category', value)}/>}
        <Dropdown look="row" label="Payment Source" placeholder="Select" options={[...banks.map(item => ({ value: item.id, label: `${accountName(item)}, ${item.currency}` })), ...(!peopleEnabled || forOther ? [] : [...personOptions(people, name => `${name}, Payable`).map(option => ({ ...option, value: PAID_BY + option.value })), { value: PAID_BY + NEW_PERSON, label: 'New Person, Payable' }])]} value={values.bank} onChange={value => change('bank', value)}/>
        {paidBy === NEW_PERSON && <InputRow label="Name" value={values.byName} onChangeText={value => change('byName', value)} placeholder="Required" autoCapitalize="words"/>}
        {!!paidBy && <Dropdown look="row" label="Currency" options={currencyOptions(accounts, from?.currency)} value={values.currency} onChange={value => change('currency', value as Currency)}/>}
        {cross && <InputRow label={`Project Amount (${project!.contract_currency})`} value={values.projectAmount} onChangeText={value => change('projectAmount', value)} placeholder="0" keyboardType="decimal-pad"/>}
        <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)} past/>
        {takesGst && <InputRow label="GST Included" value={values.gst} onChangeText={value => change('gst', value)} placeholder="Optional" keyboardType="decimal-pad"/>}
        {takesGst && !!values.gst && <InputRow label="Vendor GSTIN" value={values.gstin} onChangeText={value => change('gstin', value)} placeholder="Optional" autoCapitalize="characters" autoCorrect={false}/>}
        <ValueRow label="Receipt" value={file?.file_name ?? 'None'} icon="attach" onPress={() => file ? showPopUp('Receipt', file.file_name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => setReceipt(null) }, { text: 'Replace', onPress: attach }]) : attach()}/>
      </Rows>
      {suggestions.length > 0 && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerClassName="gap-2 px-4">
        {suggestions.map(row => <PillButton key={row.id} label={row.description} accessibilityLabel={`Repeat ${row.description}`} onPress={() => repeat(row)}/>)}
      </ScrollView>}
    </View>
    <Outcome lines={result}/>
    <CoverGap cover={cover} form={form}/>
    {banks.length === 0 && <Button variant="outline" onPress={() => router.push(accounts.length ? '/banks' : '/bank')}>{accounts.length ? 'Payment Methods' : 'New Account'}</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={busy || (!bank && !paidBy) || !amount || !values.description.trim() || (isProject && !project) || (cross && !projectAmount) || (forOther && (!values.forPerson || (values.forPerson === NEW_PERSON && !values.forName.trim()))) || (paidBy === NEW_PERSON && !values.byName.trim())}
      onPress={() => void submit(async () => {
        if (id && !existing) throw new Error('Expense not found.');
        const input: CreateExpenseItemInput = { expense_date: values.date, description: values.description, bank_account_id: bank?.id ?? null, currency, amount: amountMinor(values.amount),
          kind: isProject ? 'project' : type === 'Business' ? 'freelance' : 'personal', project_id: isProject ? values.project : null, cost_treatment: isProject ? billable ? 'excluded' : 'included' : null,
          project_amount: cross ? amountMinor(values.projectAmount) : null, category_id: forOther ? null : values.category || null,
          gst_amount: takesGst && values.gst ? amountMinor(values.gst, true) : null, vendor_gstin: takesGst && values.gst ? values.gstin : null };
        await cover.save(async inside => {
          const record = { ...input, for_person_id: forOther ? savedPerson(inside, values.forPerson, values.forName) : null, paid_by_person_id: paidBy ? savedPerson(inside, paidBy, values.byName) : null };
          const { id: expense } = existing ? inside.expenseItems.update(existing.id, record) : inside.expenseItems.create(record);
          if (receipt !== undefined) await inside.expenseReceipts.save(expense, receipt);
        }, () => router.back());
      })}>Save Expense</LimeButton>
  </FormScroll>;
}

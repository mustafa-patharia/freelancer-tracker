import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Input, Label, Select, TextField } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text, View } from 'react-native';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';
import type { CreateExpenseItemInput } from '../../../src/data/types';

const kinds = [{value:'freelance', label:'Freelance operating expense'}, {value:'project', label:'Project expense'}, {value:'personal', label:'Personal expense'}];
const treatments = [{ value: 'included', label: 'Included in quoted fee' }, { value: 'excluded', label: 'Extra — bill to client' }];
export default function ExpenseScreen() {
  const { id, projectId } = useLocalSearchParams<{ id?: string; projectId?: string }>();
  const { repos } = useAppData();
  const existing = id ? repos.expenseItems.getById(id) : null;
  const banks = repos.bankAccounts.list(), projects = repos.projects.list();
  const locked = !!existing?.invoice_id;
  const form = useForm({
    description: existing?.description ?? '', date: existing?.expense_date ?? today(),
    bank: existing?.bank_account_id ?? '', amount: existing ? String(existing.amount/100) : '',
    kind: existing?.kind ?? (projectId ? 'project' : 'freelance'), project: existing?.project_id ?? projectId ?? '',
    treatment: existing?.cost_treatment ?? 'included', projectAmount: existing?.project_amount == null ? '' : String(existing.project_amount/100),
  });
  const { values, change, busy, submit } = form;
  const bank = banks.find(item => item.id === values.bank);
  const project = projects.find(item => item.id === values.project);
  const isProject = values.kind === 'project';
  const cross = isProject && !!bank && !!project?.contract_currency && bank.currency !== project.contract_currency;
  const selectors = [
    { key:'kind', label:'Expense type', options:kinds },
    { key:'bank', label:'Paid from bank', options:banks.map(bank => ({value:bank.id,label:`${bank.nickname || bank.bank_name} · ${bank.currency}`})) },
    ...(isProject ? [{key:'project',label:'Project',options:projects.map(project => ({value:project.id,label:project.name}))},{key:'treatment',label:'Cost coverage',options:treatments}] : []),
  ] as const;
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    <Stack.Screen options={{title: existing ? 'Expense details' : 'New expense'}} />
    {locked && <Alert status="warning"><Alert.Indicator /><Alert.Content><Alert.Description>This expense is linked to an invoice and cannot be edited.</Alert.Description></Alert.Content></Alert>}
    <Card><Card.Body className="gap-4">
      <TextField isRequired><Label>Description</Label><Input value={values.description} onChangeText={value => change('description',value)} editable={!locked}/></TextField>
      <DateField label="Expense date" value={values.date} onChange={v=>change('date',v)} disabled={locked} maximumDate={new Date()}/>
      {selectors.map(({key,label,options}) => <View className="gap-2" key={key}>
        <Label>{label}</Label><Select isDisabled={locked || busy} value={selectedOption(options,values[key as keyof typeof values])} onValueChange={option => {
          if (!Array.isArray(option) && option) change(key as keyof typeof values,option.value as never);
        }} presentation="dialog">
          <Select.Trigger><Select.Value placeholder={label}/><Select.TriggerIndicator /></Select.Trigger>
          <Select.Portal><Select.Overlay /><Select.Content presentation="dialog"><Select.ListLabel>{label}</Select.ListLabel><ScrollView style={{maxHeight:320}}>{options.map(option => <Select.Item key={option.value} {...option}/>)}</ScrollView></Select.Content></Select.Portal>
        </Select>
      </View>)}
      <MoneyField label="Amount" currency={bank?.currency} value={values.amount} onChange={v=>change('amount',v)} required disabled={locked}/>
      {cross && <MoneyField label="Equivalent project amount" currency={project?.contract_currency} value={values.projectAmount} onChange={v=>change('projectAmount',v)} disabled={locked} required/>}
      {isProject && <Text className="font-normal text-muted">{values.treatment === 'included' ? 'Reduces project profit, not the quoted amount.' : 'Eligible to add to a client invoice as reimbursement.'}</Text>}
    </Card.Body></Card>
    {banks.length === 0 && <Button variant="outline" onPress={() => router.push('/bank')}>Add a bank account</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {!locked && <Button isDisabled={busy || !bank || !values.description || (isProject && !project)} onPress={() => void submit(() => {
      if (id && !existing) throw new Error('Expense not found.');
      const input: CreateExpenseItemInput = { expense_date: values.date, description: values.description, bank_account_id: values.bank, amount: amountMinor(values.amount), kind: values.kind as CreateExpenseItemInput['kind'], project_id: isProject ? values.project : null, cost_treatment: isProject ? values.treatment as 'included' | 'excluded' : null, project_amount: cross ? amountMinor(values.projectAmount) : null };
      if (existing) repos.expenseItems.update(existing.id,input); else repos.expenseItems.create(input);
      router.back();
    })}>Save expense</Button>}
    {existing && !locked && <Button variant="danger-soft" isDisabled={busy} onPress={() => NativeAlert.alert('Remove expense?', 'This will adjust the bank and project totals.', [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:() => void submit(() => {repos.expenseItems.softDelete(existing.id);router.back();})}])}>Remove expense</Button>}
  </ScrollView>;
}

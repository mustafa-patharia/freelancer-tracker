import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import { LimeButton } from '../components/LimeButton';
import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Checkbox, ControlField, Label, Popover, Select, TextField, useThemeColor } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { Alert as NativeAlert, Pressable, ScrollView, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { accountName, accountsFor } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { icons } from '../lib/icons';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';
import type { CreateExpenseItemInput } from '../../../src/data/types';

const kinds = [{value:'freelance', label:'Freelance Operating Expense'}, {value:'project', label:'Project Expense'}, {value:'personal', label:'Personal Expense'}];
export default function ExpenseScreen() {
  const { id, projectId } = useLocalSearchParams<{ id?: string; projectId?: string }>();
  const { repos } = useAppData();
  const muted = useThemeColor('muted');
  const existing = id ? repos.expenseItems.getById(id) : null;
  const accounts = repos.bankAccounts.list(), banks = accountsFor(accounts, 'use_for_expenses', existing?.bank_account_id), projects = repos.projects.list();
  const locked = !!existing?.invoice_id;
  const form = useForm({
    description: existing?.description ?? '', date: existing?.expense_date ?? today(),
    bank: existing?.bank_account_id ?? '', amount: existing ? String(existing.amount/100) : '',
    kind: existing?.kind ?? (projectId ? 'project' : 'freelance'), category: existing?.category_id ?? '', project: existing?.project_id ?? projectId ?? '',
    treatment: existing?.cost_treatment ?? 'included', projectAmount: existing?.project_amount == null ? '' : String(existing.project_amount/100),
  });
  const { values, change, busy, submit } = form;
  const bank = banks.find(item => item.id === values.bank);
  const project = projects.find(item => item.id === values.project);
  const isProject = values.kind === 'project';
  const cross = isProject && !!bank && !!project?.contract_currency && bank.currency !== project.contract_currency;
  const selectors = [
    { key:'kind', label:'Expense Type', options:kinds },
    { key:'category', label:'Category (optional)', options:[{value:'',label:'No Category'},...repos.expenseCategories.list().map(item => ({value:item.id,label:item.name}))] },
    { key:'bank', label:'Paid From', options:banks.map(bank => ({value:bank.id,label:`${accountName(bank)}, ${bank.currency}`})) },
    ...(isProject ? [{key:'project',label:'Project',options:projects.map(project => ({value:project.id,label:project.name}))}] : []),
  ] as const;
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Stack.Screen options={{title: existing ? 'Expense Details' : 'New Expense'}} />
    {locked && <Alert status="warning"><Alert.Indicator /><Alert.Content><Alert.Description>This expense is linked to an invoice and cannot be edited.</Alert.Description></Alert.Content></Alert>}
    <Card><Card.Body className="gap-4">
      <TextField isRequired><Label>Description</Label><Input value={values.description} onChangeText={value => change('description',value)} editable={!locked}/></TextField>
      <DateField label="Expense Date" value={values.date} onChange={v=>change('date',v)} disabled={locked} maximumDate={new Date()}/>
      {selectors.map(({key,label,options}) => <View className="gap-2" key={key}>
        <Label>{label}</Label><Select isDisabled={locked || busy} value={selectedOption(options,values[key as keyof typeof values])} onValueChange={option => {
          if (!Array.isArray(option) && option) change(key as keyof typeof values,option.value as never);
        }} presentation="dialog">
          <Select.Trigger><Select.Value placeholder={label}/><Select.TriggerIndicator /></Select.Trigger>
          <Select.Portal><Select.Overlay /><Select.Content presentation="dialog"><Select.ListLabel>{label}</Select.ListLabel><ScrollView style={{maxHeight:320}}>{options.map(option => <Select.Item key={option.value} {...option}/>)}</ScrollView></Select.Content></Select.Portal>
        </Select>
      </View>)}
      {isProject && <View className="flex-row items-center">
        <ControlField className="flex-1 min-h-11 flex-row items-center gap-3" isDisabled={locked || busy} isSelected={values.treatment === 'included'} onSelectedChange={on => change('treatment', on ? 'included' : 'excluded')}>
          <ControlField.Indicator><Checkbox variant="secondary"/></ControlField.Indicator>
          <Label className="flex-1">Include in Quoted Fee</Label>
        </ControlField>
        <Popover>
          <Popover.Trigger asChild><Pressable accessibilityRole="button" accessibilityLabel="About Include in Quoted Fee" className="size-11 items-center justify-center"><SvgXml xml={icons.info.replace(/black/g, String(muted))} width={20} height={20}/></Pressable></Popover.Trigger>
          <Popover.Portal><Popover.Overlay/><Popover.Content presentation="popover" width={280} className="gap-2">
            <Popover.Title>Include in Quoted Fee</Popover.Title>
            <Popover.Description>Checked: you cover this cost from the fee you quoted, so it reduces your project profit.</Popover.Description>
            <Popover.Description>Not checked: it is an extra cost you can add to a client invoice.</Popover.Description>
          </Popover.Content></Popover.Portal>
        </Popover>
      </View>}
      <MoneyField label="Amount" currency={bank?.currency} value={values.amount} onChange={v=>change('amount',v)} required disabled={locked}/>
      {cross && <MoneyField label="Equivalent Project Amount" currency={project?.contract_currency} value={values.projectAmount} onChange={v=>change('projectAmount',v)} disabled={locked} required/>}
    </Card.Body></Card>
    {banks.length === 0 && <Button variant="outline" onPress={() => router.push(accounts.length ? '/banks' : '/bank')}>{accounts.length ? 'Turn On an Account for Expenses' : 'Add an Account'}</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {!locked && <LimeButton isDisabled={busy || !bank || !values.description || (isProject && !project)} onPress={() => void submit(() => {
      if (id && !existing) throw new Error('Expense not found.');
      const input: CreateExpenseItemInput = { expense_date: values.date, description: values.description, bank_account_id: values.bank, amount: amountMinor(values.amount), kind: values.kind as CreateExpenseItemInput['kind'], project_id: isProject ? values.project : null, cost_treatment: isProject ? values.treatment as 'included' | 'excluded' : null, project_amount: cross ? amountMinor(values.projectAmount) : null, category_id: values.category || null };
      if (existing) repos.expenseItems.update(existing.id,input); else repos.expenseItems.create(input);
      router.back();
    })}>Save Expense</LimeButton>}
    {existing && !locked && <Button variant="danger-soft" isDisabled={busy} onPress={() => NativeAlert.alert('Remove Expense?', 'This will adjust the account and project totals.', [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:() => void submit(() => {repos.expenseItems.softDelete(existing.id);router.back();})}])}>Remove Expense</Button>}
  </FormScroll>;
}

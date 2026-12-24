import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Label, Select, Switch, Tabs, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { View, Text } from 'react-native';
import { CURRENCY_INFO, CURRENCIES, type Currency } from '../../../src/domain';
import { getHomeCurrency, getLegacyOpeningBalance } from '../../../src/data/repositories/settings';
import type { AccountKind } from '../../../src/data/types';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, useForm } from '../lib/form';

const bankFields = [['bank_name', 'Bank Name'], ['nickname', 'Nickname (optional)'], ['holder', 'Account Holder']] as const;
const detailFields = [['account_number', 'Account Number'], ['ifsc_swift', 'IFSC / SWIFT'], ['iban', 'IBAN'], ['upi_id', 'UPI ID']] as const;
const uses = [
  ['use_for_expenses', 'Use for Expenses', 'Choose it when you add an expense or pay a bill.'],
  ['receive_payments', 'Receive Invoice Payments', 'Choose it on invoices and client payments.'],
  ['show_on_dashboard', 'Show on Dashboard', 'Its balance gets a card on Home.'],
] as const;

export default function AccountFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { repos, db } = useAppData();
  const account = id ? repos.bankAccounts.getById(id) : null;
  const form = useForm({
    holder: account?.holder ?? '', bank_name: account?.bank_name ?? '', nickname: account?.nickname ?? '',
    account_number: account?.account_number ?? '', ifsc_swift: account?.ifsc_swift ?? '', iban: account?.iban ?? '', upi_id: account?.upi_id ?? '',
    opening_balance: String((account?.opening_balance ?? 0) / 100), currency: account?.currency ?? getHomeCurrency(db),
  });
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'bank');
  const [on, setOn] = useState({ use_for_expenses: account?.use_for_expenses !== 0, receive_payments: account?.receive_payments !== 0, show_on_dashboard: account?.show_on_dashboard !== 0 });
  const { values, change, busy, error, submit } = form;
  const cash = kind === 'cash';
  const currencies = CURRENCIES.map(currency => ({ label: CURRENCY_INFO[currency].symbol+' '+currency, value: currency }));
  function save() {
    return submit(() => {
      if (id && !account) throw new Error('Account not found.');
      const flag = (value: boolean) => (value ? 1 : 0) as 1 | 0;
      const input = {
        ...values, currency: values.currency as Currency, opening_balance: amountMinor(values.opening_balance, true, true),
        use_for_expenses: flag(on.use_for_expenses), receive_payments: flag(on.receive_payments), show_on_dashboard: flag(on.show_on_dashboard),
      };
      if (account) repos.bankAccounts.update(account.id, input);
      else repos.bankAccounts.create({ ...input, kind });
      router.back();
    });
  }
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-5 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: account ? cash ? 'Edit Cash' : 'Edit Bank Account' : 'New Account' }} />
    {!account && <Tabs value={kind} onValueChange={value => setKind(value as AccountKind)}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>
      {([['bank', 'Bank Account'], ['cash', 'Cash']] as const).map(([value, label]) => <Tabs.Trigger key={value} value={value} className="flex-1 h-11"><Tabs.Label>{label}</Tabs.Label></Tabs.Trigger>)}
    </Tabs.List></Tabs>}
    <Card><Card.Body className="gap-4">
      {cash ? <TextField isRequired><Label>Name</Label><Input value={values.bank_name} onChangeText={value => change('bank_name', value)} placeholder="Wallet, Office Cash" editable={!busy} /></TextField>
        : bankFields.map(([key, label]) => <TextField key={key} isRequired={key !== 'nickname'}><Label>{label}</Label>
          <Input value={values[key]} onChangeText={value => change(key, value)} editable={!busy} />
        </TextField>)}
      <View className="gap-2">
        <Label>Currency</Label>
        <Select value={selectedOption(currencies, values.currency)} onValueChange={option => { if (!Array.isArray(option) && option) change('currency', option.value as Currency); }} presentation="dialog">
          <Select.Trigger><Select.Value placeholder="Select Currency" /><Select.TriggerIndicator /></Select.Trigger>
          <Select.Portal><Select.Overlay /><Select.Content presentation="dialog"><Select.ListLabel>Currency</Select.ListLabel>
            {currencies.map(option => <Select.Item key={option.value} {...option} />)}
          </Select.Content></Select.Portal>
        </Select>
      </View>
      <MoneyField label={cash && !account ? 'Cash in Hand Now' : 'Opening Balance'} currency={values.currency as Currency} value={values.opening_balance} onChange={v=>change('opening_balance',v)} signed/>
      {getLegacyOpeningBalance(db, values.currency as Currency) !== 0 && <Text className="font-normal text-muted text-sm">Historical savings can be assigned from the account details after saving. Do not include the same money twice.</Text>}
    </Card.Body></Card>
    <Card><Card.Body className="gap-4">
      {uses.map(([key, label, hint]) => <View key={key} className="flex-row items-center justify-between gap-4">
        <View className="flex-1"><Label>{label}</Label><Text className="font-normal text-muted text-sm">{hint}</Text></View>
        <Switch accessibilityLabel={label} isSelected={on[key]} onSelectedChange={value => setOn(old => ({ ...old, [key]: value }))} />
      </View>)}
    </Card.Body></Card>
    {!cash && <Card><Card.Body className="gap-4">
      <Card.Title>Payment Details</Card.Title>
      {detailFields.map(([key, label]) => <TextField key={key}><Label>{label}</Label><Input value={values[key]} onChangeText={value => change(key, value)} autoCapitalize="none" /></TextField>)}
    </Card.Body></Card>}
    {!!error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy || !values.bank_name.trim() || (!cash && !values.holder.trim())} onPress={() => void save()}>{cash ? 'Save Cash' : 'Save Bank Account'}</Button>
  </FormScroll>;
}

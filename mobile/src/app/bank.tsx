import { Dropdown } from '../components/Dropdown';
import { AccountUses, type AccountUse } from '../components/AccountUses';
import { FormScroll } from '../components/FormScroll';
import { Input } from '../components/inputs';
import MoneyField from '../components/MoneyField';
import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Label, Tabs, TextField } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { Text } from '../components/Text';
import { CURRENCY_INFO, CURRENCIES, type Currency } from '../../../src/domain';
import { getHomeCurrency, getLegacyOpeningBalance } from '../../../src/data/repositories/settings';
import type { AccountKind } from '../../../src/data/types';
import { useAppData } from '../lib/app-data';
import { amountMinor, useForm } from '../lib/form';

const bankFields = [['bank_name', 'Bank Name'], ['nickname', 'Nickname (optional)'], ['holder', 'Account Holder']] as const;
const detailFields = [['account_number', 'Account Number'], ['ifsc_swift', 'IFSC / SWIFT'], ['iban', 'IBAN'], ['upi_id', 'UPI ID']] as const;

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
  const [on, setOn] = useState({ use_for_expenses: 1, receive_payments: 1, show_on_dashboard: 1 } as Record<AccountUse, 0 | 1>);
  const { values, change, busy, error, submit } = form;
  const cash = kind === 'cash';
  const currencies = CURRENCIES.map(currency => ({ label: CURRENCY_INFO[currency].symbol+' '+currency, value: currency }));
  function save() {
    return submit(() => {
      if (id && !account) throw new Error('Account not found.');
      const input = { ...values, currency: values.currency as Currency, opening_balance: amountMinor(values.opening_balance, true, true) };
      if (account) repos.bankAccounts.update(account.id, input);
      else repos.bankAccounts.create({ ...input, ...on, kind });
      router.back();
    });
  }
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: account ? cash ? 'Edit Cash' : 'Edit Bank Account' : 'New Account' }} />
    {!account && <Tabs value={kind} onValueChange={value => setKind(value as AccountKind)}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>
      {([['bank', 'Bank Account'], ['cash', 'Cash']] as const).map(([value, label]) => <Tabs.Trigger key={value} value={value} className="flex-1 h-11"><Tabs.Label>{label}</Tabs.Label></Tabs.Trigger>)}
    </Tabs.List></Tabs>}
    <Card><Card.Body className="gap-4">
      {cash ? <TextField isRequired><Label>Name</Label><Input value={values.bank_name} onChangeText={value => change('bank_name', value)} placeholder="Wallet, Office Cash" editable={!busy} /></TextField>
        : bankFields.map(([key, label]) => <TextField key={key} isRequired={key !== 'nickname'}><Label>{label}</Label>
          <Input value={values[key]} onChangeText={value => change(key, value)} editable={!busy} />
        </TextField>)}
      <Dropdown label="Currency" options={currencies} value={values.currency} onChange={value => change('currency', value as Currency)}/>
      <MoneyField label={cash && !account ? 'Cash in Hand Now' : 'Opening Balance'} currency={values.currency as Currency} value={values.opening_balance} onChange={v=>change('opening_balance',v)} signed/>
      {getLegacyOpeningBalance(db, values.currency as Currency) !== 0 && <Text className="font-normal text-muted text-sm">Historical savings can be assigned from the account details after saving. Do not include the same money twice.</Text>}
    </Card.Body></Card>
    {/* A saved account has these on its details, where each one saves as it is tapped. */}
    {!account && <Card><Card.Body className="gap-4">
      <AccountUses values={on} onChange={(use, value) => setOn(old => ({ ...old, [use]: value }))}/>
    </Card.Body></Card>}
    {!cash && <Card><Card.Body className="gap-4">
      <Card.Title>Payment Details</Card.Title>
      {detailFields.map(([key, label]) => <TextField key={key}><Label>{label}</Label><Input value={values[key]} onChangeText={value => change(key, value)} autoCapitalize="none" /></TextField>)}
    </Card.Body></Card>}
    {!!error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy || !values.bank_name.trim() || (!cash && !values.holder.trim())} onPress={() => void save()}>{cash ? 'Save Cash' : 'Save Bank Account'}</Button>
  </FormScroll>;
}

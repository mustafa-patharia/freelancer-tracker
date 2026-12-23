import MoneyField from '../components/MoneyField';
import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Input, Label, Select, Switch, TextField } from 'heroui-native';
import { ScrollView, View, Text } from 'react-native';
import { CURRENCY_INFO, CURRENCIES, type Currency } from '../../../src/domain';
import { getHomeCurrency, getLegacyOpeningBalance } from '../../../src/data/repositories/settings';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, useForm } from '../lib/form';

export default function BankFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { repos, db } = useAppData();
  const bank = id ? repos.bankAccounts.getById(id) : null;
  const form = useForm({
    holder: bank?.holder ?? '', bank_name: bank?.bank_name ?? '', nickname: bank?.nickname ?? '',
    account_number: bank?.account_number ?? '', ifsc_swift: bank?.ifsc_swift ?? '', iban: bank?.iban ?? '', upi_id: bank?.upi_id ?? '',
    opening_balance: String((bank?.opening_balance ?? 0) / 100), currency: bank?.currency ?? getHomeCurrency(db),
  });
  const [visible, setVisible] = useState(bank?.show_on_dashboard !== 0);
  const { values, change, busy, error, submit } = form;
  const currencies = CURRENCIES.map(currency => ({ label: CURRENCY_INFO[currency].symbol+' '+currency, value: currency }));
  const fields = [
    ['bank_name', 'Bank name'], ['nickname', 'Nickname (optional)'], ['holder', 'Account holder'],
    ['account_number', 'Account number'], ['ifsc_swift', 'IFSC / SWIFT'], ['iban', 'IBAN'], ['upi_id', 'UPI ID'],
  ] as const;
  function save() {
    return submit(() => {
      if (id && !bank) throw new Error('Bank not found.');
      const opening = amountMinor(values.opening_balance, true, true);
      const input = { ...values, currency: values.currency as Currency, opening_balance: opening, show_on_dashboard: (visible ? 1 : 0) as 1 | 0 };
      if (bank) repos.bankAccounts.update(bank.id, input);
      else repos.bankAccounts.create(input);
      router.back();
    });
  }
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    <Stack.Screen options={{ title: bank ? 'Edit bank account' : 'New bank account' }} />
    <Card><Card.Body className="gap-4">
      {fields.slice(0, 3).map(([key, label]) => <TextField key={key} isRequired={key !== 'nickname'}><Label>{label}</Label>
        <Input value={values[key]} onChangeText={value => change(key, value)} editable={!busy} />
      </TextField>)}
      <View className="gap-2">
        <Label>Currency</Label>
        <Select value={selectedOption(currencies, values.currency)} onValueChange={option => { if (!Array.isArray(option) && option) change('currency', option.value as Currency); }} presentation="dialog">
          <Select.Trigger><Select.Value placeholder="Select currency" /><Select.TriggerIndicator /></Select.Trigger>
          <Select.Portal><Select.Overlay /><Select.Content presentation="dialog"><Select.ListLabel>Currency</Select.ListLabel>
            {currencies.map(option => <Select.Item key={option.value} {...option} />)}
          </Select.Content></Select.Portal>
        </Select>
      </View>
      <MoneyField label="Opening balance" currency={values.currency as Currency} value={values.opening_balance} onChange={v=>change('opening_balance',v)} signed/>
      {getLegacyOpeningBalance(db, values.currency as Currency) !== 0 && <Text className="font-normal text-muted text-sm">Historical savings can be assigned from bank details after saving. Do not include the same money twice.</Text>}
      <View className="flex-row items-center justify-between"><Label>Show on dashboard</Label><Switch accessibilityLabel="Show on dashboard" isSelected={visible} onSelectedChange={setVisible} /></View>
    </Card.Body></Card>
    <Card><Card.Body className="gap-4">
      <Card.Title>Payment details</Card.Title>
      {fields.slice(3).map(([key, label]) => <TextField key={key}><Label>{label}</Label><Input value={values[key]} onChangeText={value => change(key, value)} autoCapitalize="none" /></TextField>)}
    </Card.Body></Card>
    {!!error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy || !values.holder.trim() || !values.bank_name.trim()} onPress={() => void save()}>Save bank account</Button>
  </ScrollView>;
}

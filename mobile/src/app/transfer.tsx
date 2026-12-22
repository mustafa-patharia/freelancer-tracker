import MoneyField from '../components/MoneyField';
import DateField from '../components/DateField';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Card, Input, Label, Select, TextField } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { crossRate, formatMoney, transferReceipt } from '../../../src/domain';
import { getDailyRates } from '../../../src/data/fx/fxService';
import { useAppData } from '../lib/app-data';
import { amountMinor, selectedOption, today, useForm } from '../lib/form';

export default function TransferScreen() {
  const { from: initialFrom } = useLocalSearchParams<{ from?: string }>();
  const { db, repos } = useAppData();
  const banks = repos.bankAccounts.list();
  const form = useForm({ from: initialFrom ?? '', to: '', amount: '', date: today(), rate: '', notes: '', mode: 'manual' });
  const [quote, setQuote] = useState<{ pair: string; rate: number; date: string } | null>(null);
  const { values, change, busy, submit } = form;
  const from = banks.find(bank => bank.id === values.from), to = banks.find(bank => bank.id === values.to);
  const same = !!from && !!to && from.currency === to.currency;
  const pair = `${from?.currency}:${to?.currency}`;
  const rate = same ? 1 : values.mode === 'api' ? (quote?.pair === pair ? quote.rate : NaN) : Number(values.rate);
  let expected: number | undefined;
  try { if (from && to && from.id !== to.id) expected = transferReceipt(amountMinor(values.amount), rate); } catch {}
  const bankOptions = banks.map(bank => ({ value: bank.id, label: `${bank.nickname || bank.bank_name} · ${bank.currency}` }));
  const modes = [{ value: 'manual', label: 'Custom exchange rate' }, { value: 'api', label: 'API exchange rate' }];
  return <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerClassName="p-5 gap-4 pb-8">
    {banks.length < 2 && <Alert status="warning"><Alert.Indicator /><Alert.Content><Alert.Title>Two accounts required</Alert.Title><Alert.Description>Add at least two bank accounts.</Alert.Description></Alert.Content></Alert>}
    {banks.length < 2 && <Button onPress={() => router.push('/bank')}>Add bank account</Button>}
    <Card><Card.Body className="gap-4">
      {(['from','to'] as const).map(key => {
        const options = bankOptions.filter(option => option.value !== (key === 'from' ? values.to : values.from));
        return <View key={key} className="gap-2"><Label>{key === 'from' ? 'From bank' : 'To bank'}</Label>
          <Select isDisabled={busy} value={selectedOption(bankOptions, values[key])} onValueChange={option => {
            if (option && !Array.isArray(option)) { change(key, option.value); setQuote(null); }
          }} presentation="dialog">
            <Select.Trigger><Select.Value placeholder="Choose account" /><Select.TriggerIndicator /></Select.Trigger>
            <Select.Portal><Select.Overlay /><Select.Content presentation="dialog"><Select.ListLabel>Bank accounts</Select.ListLabel>
              <ScrollView style={{ maxHeight: 320 }}>{options.map(option => <Select.Item key={option.value} {...option} />)}</ScrollView>
            </Select.Content></Select.Portal>
          </Select>
        </View>;
      })}
      <MoneyField label="Amount sent" currency={from?.currency} value={values.amount} onChange={v=>change('amount',v)} required/>
      <DateField label="Transfer date" value={values.date} onChange={v=>change('date',v)} maximumDate={new Date()}/>
      {from && to && !same && <>
        <View className="gap-2"><Label>Exchange rate source</Label>
          <Select value={selectedOption(modes, values.mode)} isDisabled={busy} onValueChange={option => { if (!Array.isArray(option) && option) change('mode', option.value); }} presentation="dialog">
            <Select.Trigger><Select.Value placeholder="Choose rate source" /><Select.TriggerIndicator /></Select.Trigger>
            <Select.Portal><Select.Overlay /><Select.Content presentation="dialog">{modes.map(option => <Select.Item key={option.value} {...option} />)}</Select.Content></Select.Portal>
          </Select>
        </View>
        {values.mode === 'manual' ? <TextField isRequired><Label>{`1 ${from.currency} = ? ${to.currency}`}</Label><Input keyboardType="decimal-pad" value={values.rate} onChangeText={value => change('rate', value)} /></TextField> :
          <>
            <Button variant="outline" isDisabled={busy} onPress={() => void submit(async () => {
              const apiKey = repos.settings.get('exchange_api_key')?.trim();
              if (!apiKey) throw new Error('Set your ExchangeRate API key in Settings, or choose a custom rate.');
              const result = await getDailyRates(db, today(), { apiKey });
              const receivedRate = crossRate(result.rates, from.currency, to.currency);
              if (!receivedRate) throw new Error('No valid rate for these currencies.');
              setQuote({ pair, rate: receivedRate, date: result.date });
            })}>Fetch latest rate</Button>
            {quote?.pair === pair && <Text className="font-normal text-foreground">{`1 ${from.currency} = ${Number(quote.rate.toPrecision(10))} ${to.currency} · ${quote.date}`}</Text>}
            {values.date !== today() && <Text className="font-normal text-muted">API supplies today&apos;s rate. Use your actual custom exchange rate for a historical transfer.</Text>}
          </>}
      </>}
      <TextField><Label>Notes (optional)</Label><Input value={values.notes} onChangeText={value => change('notes', value)} /></TextField>
    </Card.Body></Card>
    {expected !== undefined && to && <Card><Card.Body><Card.Description>Amount received</Card.Description><Text className="text-2xl font-semibold text-foreground">{formatMoney(expected, to.currency)}</Text></Card.Body></Card>}
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <Button isDisabled={busy || expected === undefined} onPress={() => void submit(() => {
      if (!from || !to) throw new Error('Choose both accounts.');
      if (values.date > today()) throw new Error('Transfer date cannot be in the future.');
      repos.bankTransfers.create({ from_bank_id: from.id, to_bank_id: to.id, transfer_date: values.date, sent_amount: amountMinor(values.amount), exchange_rate: rate, rate_source: same ? 'same_currency' : values.mode === 'api' ? 'api' : 'manual', rate_date: !same && values.mode === 'api' ? quote?.date : null, notes: values.notes });
      router.back();
    })}>Record transfer</Button>
    <Text className="font-normal text-muted text-sm">Records a transfer in your tracker. It does not send money through your bank.</Text>
  </ScrollView>;
}

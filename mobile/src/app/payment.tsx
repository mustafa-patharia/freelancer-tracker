import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Tabs } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { calculateInvoice, payableCurrencies, remainingIn, type Currency, formatMoney } from '../../../src/domain';
import type { PaymentReceiptInput } from '../../../src/data/types';
import DateField from '../components/DateField';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { AmountInput, InputRow, Outcome, Rows, ValueRow } from '../components/Rows';
import { Alert } from '../components/surfaces';
import { accountName, accountsFor } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';
import { showPopUp } from '../lib/pop-up';
import { pickReceipt } from '../lib/receipt';

/** Starts with everything the invoice already says: the balance, the account and the payer. */
export default function PaymentScreen() {
  const { invoiceId, id } = useLocalSearchParams<{ invoiceId: string; id?: string }>(), { repos } = useAppData();
  const invoice = repos.invoices.getById(invoiceId), payment = id ? repos.payments.getById(id) : null, customer = invoice && repos.customers.getById(invoice.customer_id);
  // Only money already received counts, so this is what the client still has to pay.
  const others = repos.payments.listByInvoice(invoiceId), left = (currency: Currency) => invoice ? remainingIn(invoice, others, currency) : null;
  const banks = invoice ? accountsFor(repos.bankAccounts.list(), 'receive_payments', payment?.bank_account_id).filter(item => payableCurrencies(invoice).includes(item.currency)) : [];
  const first = banks.find(item => item.id === (payment?.bank_account_id ?? invoice?.pay_to_bank_id)) ?? (banks.length === 1 ? banks[0] : undefined);
  const due = invoice ? left(first?.currency ?? invoice.currency) : null;
  const form = useForm({ bank: first?.id ?? '', date: payment?.date_received ?? today(), payer: payment?.payer ?? customer?.default_payer ?? '', amount: payment ? String(payment.amount / 100) : due == null ? '' : String(due / 100), status: (payment?.status ?? 'Received') as string });
  const { values, change, busy, submit } = form;
  // undefined: unchanged. null: removed when the payment is saved.
  const [receipt, setReceipt] = useState<PaymentReceiptInput | null>(), file = receipt === undefined ? payment && repos.paymentReceipts.getByPayment(payment.id) : receipt;
  if (!invoice) return <Text className="font-normal text-foreground p-4">Invoice not found.</Text>;
  const bank = banks.find(item => item.id === values.bank), currency = bank?.currency ?? invoice.currency, balance = left(currency) ?? 0, received = values.status === 'Received';
  const amount = amountSoFar(values.amount), after = Math.max(0, balance - (received ? amount : 0)), partly = calculateInvoice(invoice, others).applied > 0 || (received && amount > 0);
  const attach = () => void submit(async () => { const next = await pickReceipt(); if (next) setReceipt(next); });

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title={payment ? 'Edit Payment' : 'New Payment'} actions={payment?.status === 'Pending' ? [{ icon: 'trash', label: 'Delete Payment', danger: true, onPress: () => showPopUp('Delete Payment', 'No cash was recorded.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void submit(() => { repos.payments.softDelete(payment.id); router.back(); }) }]) }] : []}/>
    <View className="gap-2">
      <AmountInput currency={currency} value={values.amount} onChange={value => change('amount', value)}/>
      {balance > 0 && amount !== balance && <View className="flex-row"><Button size="sm" variant="outline" onPress={() => change('amount', String(balance / 100))}><Button.Label className="text-foreground">{`Balance ${formatMoney(balance, currency)}`}</Button.Label></Button></View>}
    </View>
    <Tabs value={values.status} onValueChange={value => change('status', value)}><Tabs.List className="self-stretch rounded-full overflow-hidden"><Tabs.Indicator className="rounded-full"/>
      {['Received', 'Pending'].map(name => <Tabs.Trigger key={name} value={name} className="flex-1 h-11"><Tabs.Label className="text-sm">{name}</Tabs.Label></Tabs.Trigger>)}</Tabs.List></Tabs>
    <Rows>
      <ValueRow label="Invoice" value={[invoice.code, customer?.client_name].filter(Boolean).join(', ')}/>
      <Dropdown look="row" label="Account" placeholder="Select" options={banks.map(item => ({ value: item.id, label: `${accountName(item)}, ${item.currency}` }))} value={values.bank}
        onChange={value => { const next = banks.find(item => item.id === value), full = next && next.currency !== currency ? left(next.currency) : null; change('bank', value); if (full != null) change('amount', String(full / 100)); }}/>
      {received && <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)} past/>}
      <InputRow label="Payer" value={values.payer} onChangeText={value => change('payer', value)} placeholder={customer?.client_name ?? 'Optional'} autoCapitalize="words"/>
      <ValueRow label="Receipt" value={file?.file_name ?? 'None'} icon="attach" onPress={() => file ? showPopUp('Receipt', file.file_name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => setReceipt(null) }, { text: 'Replace', onPress: attach }]) : attach()}/>
    </Rows>
    <Outcome lines={[['Invoice Status', after === 0 ? 'Paid' : partly ? 'Partially Paid' : 'Unpaid'], ['Balance Due', formatMoney(after, currency)]]}/>
    {banks.length === 0 && <Button variant="outline" onPress={() => router.push('/banks')}>Payment Methods</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={busy || !bank || !amount || payment?.status === 'Received'} onPress={() => void submit(async () => {
      if (id && !payment) throw new Error('Payment not found.');
      const input = { bank_account_id: values.bank, date_received: received ? values.date : null, amount: amountMinor(values.amount), payer: values.payer.trim() || null, status: values.status as 'Received' | 'Pending', receipt };
      if (payment) await repos.payments.update(payment.id, input); else await repos.payments.create({ ...input, invoice_id: invoice.id });
      router.back();
    })}>Save Payment</LimeButton>
  </FormScroll>;
}

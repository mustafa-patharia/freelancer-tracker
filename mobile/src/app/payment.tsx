import { useState } from 'react';
import { PillTrack } from '../components/SelectionPills';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Separator, Tabs } from 'heroui-native';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { canTakePayment, payableCurrencies, receiptBalanceIn, type Currency, formatMoney } from '../../../src/domain';
import type { PaymentReceiptInput } from '../../../src/data/types';
import DateField from '../components/DateField';
import { Dropdown } from '../components/Dropdown';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { IconCircle } from '../components/IconCircle';
import { LimeButton } from '../components/LimeButton';
import { AmountInput, InputRow, Rows, ValueRow } from '../components/Rows';
import { Alert, Card } from '../components/surfaces';
import { accountName, accountsFor } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { amountMinor, amountSoFar, today, useForm } from '../lib/form';
import { showPopUp } from '../lib/pop-up';
import { pickReceipt } from '../lib/receipt';

const CARD_RADIUS = 48;
const CARD_INSET = 16;
const PANEL_RADIUS = CARD_RADIUS - CARD_INSET;

/** Starts with everything the invoice already says: the balance, the account and the payer. */
export default function PaymentScreen() {
  const { invoiceId, id } = useLocalSearchParams<{ invoiceId: string; id?: string }>(), { repos } = useAppData();
  const invoice = repos.invoices.getById(invoiceId), payment = id ? repos.payments.getById(id) : null, customer = invoice && repos.customers.getById(invoice.customer_id);
  // Only money already received counts, so this is what the client still has to pay.
  const others = repos.payments.listByInvoice(invoiceId);
  const paid = !!invoice && !canTakePayment(invoice, others);
  const left = (currency: Currency) => invoice ? receiptBalanceIn(invoice, others, currency) : null;
  const banks = invoice ? accountsFor(repos.bankAccounts.list(), 'receive_payments', payment?.bank_account_id).filter(item => payableCurrencies(invoice).includes(item.currency)) : [];
  const first = banks.find(item => item.id === (payment?.bank_account_id ?? invoice?.pay_to_bank_id)) ?? (banks.length === 1 ? banks[0] : undefined);
  const due = invoice ? left(first?.currency ?? invoice.currency) : null;
  const form = useForm({ bank: first?.id ?? '', date: payment?.date_received ?? today(), payer: payment?.payer ?? customer?.default_payer ?? '', amount: payment ? String(payment.amount / 100) : !due ? '' : String(due / 100), status: paid ? 'Received' : payment?.status ?? 'Received', note: '', tds: '' });
  const { values, change, busy, submit } = form;
  // undefined: unchanged. null: removed when the payment is saved.
  const [receipt, setReceipt] = useState<PaymentReceiptInput | null>(), file = receipt === undefined ? payment && repos.paymentReceipts.getByPayment(payment.id) : receipt;
  if (!invoice) return <Text className="font-normal text-foreground p-4">Invoice not found.</Text>;
  const bank = banks.find(item => item.id === values.bank), currency = bank?.currency ?? invoice.currency, balance = left(currency) ?? 0, received = values.status === 'Received';
  const takesTds = received && !paid && currency === 'INR', tds = takesTds ? amountSoFar(values.tds) : 0;
  // What the customer paid as tax in your name settles the invoice too.
  const amount = amountSoFar(values.amount), credit = amount + tds;
  const excess = received ? Math.max(0, credit - balance) : 0;
  const settled = paid || (received && amount > 0 && credit >= balance);
  const result = paymentResult();
  const attach = () => void submit(async () => { const next = await pickReceipt(); if (next) setReceipt(next); });

  function paymentResult(): { label: string; value?: string } | null {
    if (!received) return { label: 'Pending payments leave the balance unchanged' };
    if (excess) return { label: 'Extra Payment', value: formatMoney(excess, currency) };
    if (paid) return { label: 'Invoice Paid' };
    if (!amount) return null;
    if (settled) return { label: 'Paid in Full' };
    return { label: 'Remaining Balance', value: formatMoney(balance - credit, currency) };
  }

  const resultSurface = settled ? 'bg-success-soft' : 'bg-surface-secondary';
  const resultColor = settled ? 'text-success-soft-foreground' : 'text-foreground';

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title={payment ? 'Edit Payment' : paid ? 'Record Extra Payment' : 'New Payment'} actions={payment?.status === 'Pending' ? [{ icon: 'trash', label: 'Delete Payment', danger: true, onPress: () => showPopUp('Delete Payment', 'No cash was recorded.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void submit(() => { repos.payments.softDelete(payment.id); router.back(); }) }]) }] : []}/>
    <Card className="gap-4" style={{ padding: CARD_INSET }} cornerRadius={CARD_RADIUS} testID="payment-amount-card">
      <AmountInput boxRadius={PANEL_RADIUS} currency={currency} value={values.amount} onChange={value => change('amount', value)}/>
      {!paid && <View className="min-h-12 flex-row flex-wrap items-center justify-between gap-2">
        <View>
          <Text className="font-normal text-sm text-muted">Invoice Balance</Text>
          <Text className="font-semibold text-lg text-foreground">{formatMoney(balance, currency)}</Text>
        </View>
        {balance > 0 && credit !== balance && <Button size="md" variant="ghost" className="-mr-4" onPress={() => change('amount', String(Math.max(0, balance - tds) / 100))}>Use Balance</Button>}
      </View>}
      {result && <View className={`min-h-16 justify-center ${resultSurface}`} style={{ borderRadius: PANEL_RADIUS }}>
        <View className="min-h-14 flex-row flex-wrap items-center content-center justify-between gap-x-2 px-4 py-2" accessibilityLiveRegion="polite">
          <View className="min-w-0 shrink flex-row items-center gap-2">
            {settled && <IconCircle icon="check" tone="lime" size="size-6"/>}
            {!received && <IconCircle icon="clock" tone="neutral" size="size-6"/>}
            <Text className={`shrink font-medium text-sm ${resultColor}`}>{result.label}</Text>
          </View>
          {result.value && <Text className={`font-semibold text-base ${resultColor}`}>{result.value}</Text>}
        </View>
        {excess > 0 && <>
          <Separator className="mx-4"/>
          <InputRow label="Description" value={values.note} onChangeText={value => change('note', value)} placeholder="Optional" autoCapitalize="sentences"/>
        </>}
      </View>}
    </Card>
    {!paid && <Tabs value={values.status} onValueChange={value => change('status', value === 'Pending' ? 'Pending' : 'Received')}><PillTrack accessibilityLabel="Payment status">
      {['Received', 'Pending'].map(name => <Tabs.Trigger key={name} value={name} className="flex-1 h-12"><Tabs.Label className="text-sm">{name}</Tabs.Label></Tabs.Trigger>)}</PillTrack></Tabs>}
    <Rows>
      <ValueRow label="Invoice" value={[invoice.code, customer?.client_name].filter(Boolean).join(', ')}/>
      <Dropdown look="row" label="Account" placeholder="Select" options={banks.map(item => ({ value: item.id, label: `${accountName(item)}, ${item.currency}` }))} value={values.bank}
        onChange={value => { const next = banks.find(item => item.id === value), full = next && next.currency !== currency ? left(next.currency) : null; change('bank', value); if (full != null) change('amount', String(full / 100)); }}/>
      {received && <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)} past/>}
      {takesTds && <InputRow label="TDS Deducted" value={values.tds} keyboardType="decimal-pad" placeholder="None" onChangeText={value => {
        // A full payment stays full: what was kept back as tax did not reach the account.
        const next = Math.min(amountSoFar(value), balance), full = credit === balance;
        change('tds', value); if (full) change('amount', String((balance - next) / 100));
      }}/>}
      <InputRow label="Payer" value={values.payer} onChangeText={value => change('payer', value)} placeholder={customer?.client_name ?? 'Optional'} autoCapitalize="words"/>
      <ValueRow label="Receipt" value={file?.file_name ?? 'None'} icon="attach" onPress={() => file ? showPopUp('Receipt', file.file_name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => setReceipt(null) }, { text: 'Replace', onPress: attach }]) : attach()}/>
    </Rows>
    {banks.length === 0 && <Button variant="outline" onPress={() => router.push('/banks')}>Payment Methods</Button>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={busy || !bank || !amount || payment?.status === 'Received'} onPress={() => void submit(async () => {
      if (id && !payment) throw new Error('Payment not found.');
      const input = { bank_account_id: values.bank, date_received: received ? values.date : null, amount: amountMinor(values.amount), payer: values.payer.trim() || null, status: values.status as 'Received' | 'Pending', receipt, extra_payment_note: values.note, tds_amount: tds || null };
      if (payment) await repos.payments.update(payment.id, input); else await repos.payments.create({ ...input, invoice_id: invoice.id });
      router.back();
    })}>Save Payment</LimeButton>
  </FormScroll>;
}

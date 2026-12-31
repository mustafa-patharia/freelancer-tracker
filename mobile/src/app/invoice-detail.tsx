import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Chip, Label, TextField } from 'heroui-native';
import { Alert, Card, ListGroup } from '../components/surfaces';
import { SummaryCard } from '../components/SummaryCard';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { Input } from '../components/inputs';
import { MoreMenu } from '../components/MoreMenu';
import PaymentReceipt from '../components/PaymentReceipt';
import { calculateInvoice, canTakePayment, shortPayPrompt, formatMoney } from '../../../src/domain';
import { accountName } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { statusLabel, useForm } from '../lib/form';
import { readInvoice, shareInvoice } from '../lib/invoice-share';
import { showPopUp } from '../lib/pop-up';
import { showDate } from '../lib/dates';

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos } = useAppData();
  const refresh = useLiveData();
  const form = useForm({ reason: '' });
  const [reversing, setReversing] = useState<string>();
  const invoice = repos.invoices.getById(id);
  if (!invoice) return <Text className="font-normal text-foreground p-4">Invoice not found.</Text>;
  const payments = repos.payments.listByInvoice(id);
  const live = payments.filter(payment => !payment.voided_at && !payment.reverses_payment_id);
  const received = live.some(payment => payment.status === 'Received');
  const accounts = new Map(repos.bankAccounts.list().map(account => [account.id, accountName(account)]));
  const project = invoice.project_id ? repos.projects.getById(invoice.project_id) : null;
  const customer = repos.customers.getById(invoice.customer_id), calc = calculateInvoice(invoice, payments), prompt = shortPayPrompt(invoice, payments);
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions actions={live.length ? [] : [{ icon: 'edit', label: 'Edit Invoice', onPress: () => router.push({ pathname: '/invoice', params: { id } }) }]} more={[
      { label: 'Share PDF', onPress: () => { if (!form.busy) void form.submit(() => shareInvoice(readInvoice(repos, id))); } },
      ...(live.length ? [] : [{ label: 'Delete Invoice', danger: true, onPress: () => showPopUp('Delete Invoice', 'Any attached expenses will become unbilled again.', [{text:'Cancel',style:'cancel'}, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(async () => { await repos.invoices.softDelete(id); router.back(); }) }]) }]),
    ]}/>
    <SummaryCard title={customer?.client_name ?? 'Customer'} detail={`${invoice.code}, ${showDate(invoice.invoice_date)}`} badge={<Chip variant="soft" color={calc.status === 'PAID' ? 'success' : 'warning'}>{statusLabel(calc.status)}</Chip>}
      label="Invoice Total" amount={formatMoney(invoice.billed_amount, invoice.currency)}
      rows={[...(invoice.reimbursement_amount ? [['Reimbursements Included', formatMoney(invoice.reimbursement_amount, invoice.currency)] as const] : []),
        ['Balance Due', formatMoney(calc.status === 'PAID' ? 0 : calc.receivable, calc.paid_currency)]]}/>
    {project && <ListGroup><ListGroup.Item accessibilityHint="Opens the project" onPress={() => router.push({ pathname: '/project-detail', params: { id: project.id } })}><ListGroup.ItemContent>
      <ListGroup.ItemTitle>{project.name}</ListGroup.ItemTitle><ListGroup.ItemDescription>Project</ListGroup.ItemDescription>
    </ListGroup.ItemContent></ListGroup.Item></ListGroup>}
    <LimeButton onPress={() => router.push({ pathname: '/invoice-preview', params: { id } })}>Preview {calc.pdf_title}</LimeButton>
    {canTakePayment(invoice, payments) && <Button variant="outline" onPress={() => router.push({ pathname: '/payment', params: { invoiceId: id } })}>{live.length ? 'Record Another Payment' : 'Record Payment'}</Button>}
    {received && prompt && calc.status !== 'PAID' && <Button variant="outline" isDisabled={form.busy} onPress={() => void form.submit(async () => { await repos.invoices.approveShortPay(id); refresh(); })}>Accept {formatMoney(prompt.shortfall, prompt.currency)} shortfall</Button>}
    {payments.map(payment => {
      const isLive = live.includes(payment);
      return <Card key={payment.id}><Card.Body className="gap-2">
        <View className="flex-row items-center justify-between min-h-11">
          <Card.Title>{payment.code}, {payment.voided_at ? 'Voided' : payment.reverses_payment_id ? 'Reversal' : payment.status}</Card.Title>
          <View className="-mr-4"><MoreMenu label={`More Actions for ${payment.code}`} items={isLive && payment.status === 'Received' ? [{ label: 'Reverse Receipt', danger: true, onPress: () => { form.change('reason', ''); setReversing(payment.id); } }] : []}/></View>
        </View>
        <View className="flex-row justify-between gap-4"><Text className="flex-1 font-normal text-muted">{accounts.get(payment.bank_account_id)}, {payment.date_received ? showDate(payment.date_received) : 'Pending'}</Text>
          <Text className="font-semibold text-foreground">{formatMoney(payment.amount, payment.currency)}</Text></View>
        {!payment.reverses_payment_id && <PaymentReceipt payment={payment} onChanged={refresh}/>}
        {isLive && payment.status === 'Pending' && <Button variant="outline" onPress={() => router.push({ pathname: '/payment', params: { invoiceId: id, id: payment.id } })}>Edit / Receive Payment</Button>}
        {isLive && payment.status === 'Received' && reversing === payment.id && <>
            <TextField><Label>Reason for Reversing Receipt</Label><Input autoFocus value={form.values.reason} onChangeText={v => form.change('reason', v)}/></TextField>
            <Button variant="danger-soft" isDisabled={!form.values.reason.trim() || form.busy} onPress={() => showPopUp('Reverse Receipt', 'A matching reversal will be posted to the ledger.', [{text:'Cancel',style:'cancel'}, { text: 'Reverse', style: 'destructive', onPress: () => void form.submit(async () => { await repos.payments.void(payment.id, form.values.reason); setReversing(undefined); refresh(); }) }])}>Confirm Reversal</Button>
            <Button variant="ghost" onPress={() => setReversing(undefined)}>Keep Receipt</Button>
          </>}
      </Card.Body></Card>;
    })}
    {!!form.error && <Alert status="danger"><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </FormScroll>;
}

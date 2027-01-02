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
import { calculateInvoice, canTakePayment, gstState, invoiceProjectIds, shortPayPrompt, formatMoney } from '../../../src/domain';
import { accountName } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { statusLabel, useForm } from '../lib/form';
import { readInvoice, shareInvoice } from '../lib/invoice-share';
import { showPopUp } from '../lib/pop-up';
import { showDate } from '../lib/dates';
import { Rows, ValueRow } from '../components/Rows';
import { Section } from '../components/Section';
import { AmountRow, itemRow } from '../components/DocumentParts';
import { invoiceDocument } from '../../../src/pdf/invoice';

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
  const projects = invoiceProjectIds(invoice).flatMap(id => { const project = repos.projects.getById(id); return project ? [project] : []; });
  const services = repos.services.list().filter(service => invoice.service_ids.includes(service.id));
  const order = invoice.sales_order_id ? repos.orders.getById(invoice.sales_order_id) : null;
  const customer = repos.customers.getById(invoice.customer_id), calc = calculateInvoice(invoice, payments), prompt = shortPayPrompt(invoice, payments);
  const content = readInvoice(repos, id);
  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions actions={live.length ? [] : [{ icon: 'edit', label: 'Edit Invoice', onPress: () => router.push({ pathname: '/invoice', params: { id } }) }]} more={[
      { label: 'Share PDF', onPress: () => { if (!form.busy) void form.submit(() => shareInvoice(readInvoice(repos, id))); } },
      ...(live.length ? [] : [{ label: 'Delete Invoice', danger: true, onPress: () => showPopUp('Delete Invoice', 'Any attached expenses will become unbilled again.', [{text:'Cancel',style:'cancel'}, { text: 'Delete', style: 'destructive', onPress: () => void form.submit(async () => { await repos.invoices.softDelete(id); router.back(); }) }]) }]),
    ]}/>
    <SummaryCard title={customer?.client_name ?? 'Customer'} detail={`${invoice.code}, ${showDate(invoice.invoice_date)}`} badge={<Chip variant="soft" color={calc.status === 'PAID' ? 'success' : 'warning'}>{statusLabel(calc.status)}</Chip>}
      label="Invoice Total" amount={formatMoney(invoice.billed_amount, invoice.currency)}
      rows={[['Balance Due', formatMoney(calc.status === 'PAID' ? 0 : calc.receivable, calc.paid_currency)]]}/>
    {content && <Section title="Invoice Items"><Card><Card.Body className="gap-4">{invoiceDocument(content).items.map((item, index) => <AmountRow key={index} {...itemRow(item)}/>)}</Card.Body></Card></Section>}
    {(projects.length > 0 || services.length > 0) && <ListGroup>{projects.map(project => <ListGroup.Item key={project.id} accessibilityHint="Opens the project" onPress={() => router.push({ pathname: '/project-detail', params: { id: project.id } })}><ListGroup.ItemContent>
      <ListGroup.ItemTitle>{project.name}</ListGroup.ItemTitle><ListGroup.ItemDescription>Project</ListGroup.ItemDescription>
    </ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item>)}
      {services.map(service => <ListGroup.Item key={service.id} accessibilityHint="Opens the service" onPress={() => router.push({ pathname: '/service-detail', params: { id: service.id } })}><ListGroup.ItemContent>
        <ListGroup.ItemTitle>{service.description}</ListGroup.ItemTitle><ListGroup.ItemDescription>Service</ListGroup.ItemDescription>
      </ListGroup.ItemContent><ListGroup.ItemSuffix/></ListGroup.Item>)}</ListGroup>}
    {order && <ListGroup><ListGroup.Item onPress={() => router.push({ pathname: '/order', params: { id: order.id } })}><ListGroup.ItemContent>
      <ListGroup.ItemTitle>{order.code}</ListGroup.ItemTitle><ListGroup.ItemDescription>Sales Order</ListGroup.ItemDescription>
    </ListGroup.ItemContent></ListGroup.Item></ListGroup>}
    <Rows>
      <ValueRow label="Due Date" value={invoice.due_date ? showDate(invoice.due_date) : 'None'} onPress={() => router.push({ pathname: '/tax-details', params: { invoiceId: id } })}/>
      {(invoice.currency === 'INR' || invoice.gst_rate != null) && <ValueRow label="GST" value={invoice.gst_rate == null ? 'Not Entered' : [`${invoice.gst_rate}%`, gstState(invoice.place_of_supply)].filter(Boolean).join(', ')} onPress={() => router.push({ pathname: '/tax-details', params: { invoiceId: id } })}/>}
    </Rows>
    <LimeButton onPress={() => router.push({ pathname: '/invoice-preview', params: { id } })}>Preview {calc.pdf_title}</LimeButton>
    {canTakePayment(invoice, payments) && <Button variant="outline" onPress={() => router.push({ pathname: '/payment', params: { invoiceId: id } })}>{live.length ? 'Record Another Payment' : 'Record Payment'}</Button>}
    {calc.status === 'PAID' && <Button variant="outline" onPress={() => router.push({ pathname: '/payment', params: { invoiceId: id } })}>Record Extra Payment</Button>}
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
        {!!payment.tds_amount && <Text className="text-muted">TDS Deducted {formatMoney(payment.tds_amount, payment.currency)}</Text>}
        {!!payment.bonus_amount && <Text className="text-muted">Extra Payment {formatMoney(payment.bonus_amount, payment.currency)}{payment.extra_payment_note ? `, ${payment.extra_payment_note}` : ''}</Text>}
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

import { useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, Chip } from 'heroui-native';
import { getHomeCurrency, type TradeOrderInput, type TradeOrderRow } from '../../../src/data';
import { formatMoney, invoiceItemAmount, invoiceItemsTotal, lineDiscountLabel, type Currency, type InvoiceItem } from '../../../src/domain';
import { orderPdf } from '../../../src/pdf/order';
import { CatalogPicker, catalogDraft } from '../components/CatalogPicker';
import DateField from '../components/DateField';
import { AmountRow } from '../components/DocumentParts';
import { Dropdown } from '../components/Dropdown';
import { FormMotion } from '../components/FormMotion';
import { FormScroll } from '../components/FormScroll';
import { HeaderActions } from '../components/HeaderActions';
import { LimeButton } from '../components/LimeButton';
import { ItemCard, draftAmount, draftDiscount, newItem, type ItemDraft } from '../components/QuotationFields';
import { InputRow, Outcome, Rows, ValueRow } from '../components/Rows';
import { Section } from '../components/Section';
import { Alert, Card } from '../components/surfaces';
import { SummaryCard } from '../components/SummaryCard';
import { Text } from '../components/Text';
import { currencyOptions } from '../lib/accounts';
import { useAppData, useLiveData } from '../lib/app-data';
import { showDay } from '../lib/dates';
import { amountMinor, today, useForm } from '../lib/form';
import { sharePdf } from '../lib/invoice-share';
import { showPopUp } from '../lib/pop-up';
import { useModules } from '../lib/modules';

type OrderDraftItem = ItemDraft & Pick<InvoiceItem, 'pricing'> & { catalog_id?: string | null; track_stock?: boolean };
const orderName = (kind: TradeOrderInput['kind']) => kind === 'purchase' ? 'Purchase Order' : 'Sales Order';

export default function OrderScreen() {
  const params = useLocalSearchParams<{ id?: string; kind?: string; edit?: string }>();
  const { repos } = useAppData();
  useLiveData();
  const order = params.id ? repos.orders.getById(params.id) : null;
  if (params.id && !order) return <Text className="p-4 font-normal text-muted">Order not found.</Text>;
  if (order && (params.edit !== '1' || order.status !== 'Draft')) return <OrderDetails order={order}/>;
  return <OrderForm key={order?.id ?? params.kind} order={order} kind={order?.kind ?? (params.kind === 'purchase' ? 'purchase' : 'sale')}/>;
}

function OrderForm({ order, kind }: { order: TradeOrderRow | null; kind: TradeOrderInput['kind'] }) {
  const { repos, db } = useAppData(), purchase = kind === 'purchase', title = orderName(kind);
  const modules = useModules();
  const form = useForm({
    supplier: order?.supplier ?? '', customer: order?.customer_id ?? '',
    date: order?.order_date ?? today(), currency: order?.currency ?? getHomeCurrency(db), notes: order?.notes ?? '',
  });
  const { values, change } = form;
  const [items, setItems] = useState<OrderDraftItem[]>(() => order?.items.map(item => ({
    ...newItem(item.description, String(item.rate / 100)), quantity: String(item.quantity),
    unit: item.unit, pricing: item.pricing, catalog_id: item.catalog_id, track_stock: item.stock_milli !== null,
    discount: item.discount_pct ? String(item.discount_pct) : undefined,
  })) ?? []);
  const catalog = repos.catalog.list(), customers = repos.customers.list();
  const total = items.reduce((sum, item) => sum + draftAmount(item), 0);
  const editItem = (id: string, patch: Partial<OrderDraftItem>) => setItems(current => current.map(item => item.id === id ? { ...item, ...patch } : item));

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <Stack.Screen options={{ title: order ? `Edit ${title}` : `New ${title}` }}/>
    <Rows>
      {purchase ? <InputRow label="Supplier" value={values.supplier} onChangeText={value => change('supplier', value)}/>
        : <Dropdown look="row" label="Customer" disabled={!!order?.project_id} value={values.customer} options={customers.map(row => ({ value: row.id, label: row.client_name }))}
          onChange={value => change('customer', value)}/>}
      <Dropdown look="row" label="Currency" value={values.currency} options={currencyOptions([])}
        disabled={!purchase && !!order?.project_id}
        onChange={value => change('currency', value as Currency)}/>
      <DateField look="row" label="Date" value={values.date} onChange={value => change('date', value)}/>
    </Rows>
    {!purchase && customers.length === 0 && <Button variant="outline" onPress={() => router.push('/customer')}>Add Customer</Button>}
    <Section title="Order Items">
      {items.map((item, index) => {
        const product = catalog.find(row => row.id === item.catalog_id), goods = product?.kind === 'goods';
        return <FormMotion key={item.id}><ItemCard item={item} number={index + 1} currency={values.currency} fixedUnit={goods ? product.unit : undefined}
          pricing={!goods && item.pricing === 'hourly' ? { value: item.pricing, onChange: pricing => editItem(item.id, { pricing }) } : undefined}
          onChange={draft => editItem(item.id, draft)} onRemove={() => setItems(current => current.filter(line => line.id !== item.id))}/></FormMotion>;
      })}
      <CatalogPicker items={catalog.filter(item => item.kind === 'goods')} currency={values.currency} showRates={!purchase}
        onPick={item => setItems(current => [...current, { ...catalogDraft(item, values.currency, !purchase), track_stock: modules.inventory }])}/>
      <Button variant="outline" onPress={() => setItems(current => [...current, { ...newItem(), pricing: 'fixed' }])}>Add One-Off Item</Button>
    </Section>
    <Rows><InputRow label="Notes" placeholder="Optional" value={values.notes} onChangeText={value => change('notes', value)}/></Rows>
    <Outcome lines={[[ 'Order Total', formatMoney(total, values.currency) ]]}/>
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    <LimeButton isDisabled={form.busy} onPress={() => void form.submit(async () => {
      const saved = await repos.orders.save({
        kind, order_date: values.date, customer_id: values.customer, supplier: values.supplier, project_id: order?.project_id,
        currency: values.currency, notes: values.notes, items: items.map(item => ({
          catalog_id: item.catalog_id, description: item.description, pricing: item.pricing,
          unit: item.unit, quantity: Number(item.quantity), rate: amountMinor(item.rate, true),
          discount_pct: draftDiscount(item.discount), track_stock: item.track_stock,
        })),
      }, order?.id);
      router.replace({ pathname: '/order', params: { id: saved.id } });
    })}>Save Draft</LimeButton>
  </FormScroll>;
}

function OrderDetails({ order }: { order: TradeOrderRow }) {
  const { repos } = useAppData(), form = useForm({ date: today() });
  const modules = useModules();
  const purchase = order.kind === 'purchase', title = orderName(order.kind);
  const customer = order.customer_id ? repos.customers.getById(order.customer_id) : null;
  const party = order.supplier ?? customer?.client_name ?? 'Customer';
  const project = order.project_id ? repos.projects.getById(order.project_id) : null;
  const invoice = purchase ? null : repos.orders.getInvoice(order.id);
  const bills = purchase ? repos.payables.listByOrder(order.id) : [];
  const open = order.status === 'Draft' || order.status === 'Confirmed';
  const stock = order.items.some(item => item.stock_milli != null);
  const complete = purchase ? 'Receive Order' : stock ? 'Dispatch Order' : 'Complete Order';
  const next = (status: 'Confirmed' | 'Completed' | 'Cancelled') => () =>
    void form.submit(async () => { await repos.orders.changeStatus(order.id, status, form.values.date); });

  return <FormScroll className="flex-1 bg-background" contentContainerClassName="px-4 pt-4 gap-4 pb-8">
    <HeaderActions title={title} actions={order.status === 'Draft' ? [{ icon: 'edit', label: 'Edit Order',
      onPress: () => router.push({ pathname: '/order', params: { id: order.id, edit: '1' } }) }] : []}
      more={[{ label: 'Share PDF', onPress: () => void form.submit(() => sharePdf(orderPdf(order,
        order.supplier ? [party] : [customer?.billing_name || party, customer?.billing_address, customer?.billing_email].filter((row): row is string => !!row),
        repos.settings.getAll()))) },
      ...(open && !invoice && !bills.length ? [{ label: 'Cancel Order', danger: true, onPress: () => showPopUp('Cancel Order', 'The order will stay in your records as cancelled.',
        [{ text: 'Keep Order', style: 'cancel' }, { text: 'Cancel Order', style: 'destructive', onPress: next('Cancelled') }]) }] : [])]}/>
    <SummaryCard title={party} detail={`${order.code}, ${showDay(order.order_date)}`} badge={<Chip variant="soft">{order.status}</Chip>}
      label="Order Total" amount={formatMoney(invoiceItemsTotal(order.items), order.currency)}/>
    <Card><Card.Body className="gap-3">{order.items.map((item, index) => <AmountRow key={index} label={item.description}
      detail={[`${[item.quantity, item.unit].filter(Boolean).join(' ')} × ${formatMoney(item.rate, order.currency)}`, lineDiscountLabel(item.discount_pct)].filter(Boolean).join(', ')}
      amount={{ value: invoiceItemAmount(item), currency: order.currency }}/>)}</Card.Body></Card>
    {!!order.notes && <Text className="font-normal text-muted">{order.notes}</Text>}
    {(project || invoice || order.completed_on) && <Rows>
      {project && <ValueRow label="Project" value={project.name} onPress={() => router.push({ pathname: '/project-detail', params: { id: project.id } })}/>}
      {invoice && <ValueRow label="Invoice" value={invoice.code} onPress={() => router.push({ pathname: '/invoice-detail', params: { id: invoice.id } })}/>}
      {!!order.completed_on && <ValueRow label={purchase ? 'Received' : stock ? 'Dispatched' : 'Completed'} value={showDay(order.completed_on)}/>}
    </Rows>}
    {modules.bills && bills.length > 0 && <Section title="Vendor Bills"><Rows>
      {bills.map(bill => <ValueRow key={bill.id} label={bill.description} value={formatMoney(bill.amount, bill.currency)}
        onPress={() => router.push({ pathname: '/bill-detail', params: { id: bill.id } })}/>)}
    </Rows></Section>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {order.status === 'Draft' && <LimeButton isDisabled={form.busy} onPress={next('Confirmed')}>Confirm Order</LimeButton>}
    {order.status === 'Confirmed' && <>
      <Rows><DateField label="Completion Date" look="row" value={form.values.date} onChange={value => form.change('date', value)}/></Rows>
      <LimeButton isDisabled={form.busy} onPress={next('Completed')}>{complete}</LimeButton>
    </>}
    {!purchase && !invoice && (order.status === 'Confirmed' || order.status === 'Completed') && invoiceItemsTotal(order.items) > 0 && <Button variant="outline"
      onPress={() => router.push({ pathname: '/invoice', params: { orderId: order.id } })}>Create Invoice</Button>}
    {purchase && modules.bills && (order.status === 'Confirmed' || order.status === 'Completed') && <Button variant="outline"
      onPress={() => router.push({ pathname: '/bill', params: { orderId: order.id } })}>Record Vendor Bill</Button>}
  </FormScroll>;
}

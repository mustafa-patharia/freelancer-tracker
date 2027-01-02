import { useMemo } from 'react';
import { router } from 'expo-router';
import type { TradeOrderRow } from '../../../src/data';
import { calculateInvoice, formatMoney, invoiceItemsTotal } from '../../../src/domain';
import { useAppData } from '../lib/app-data';
import { applyFilters, inPeriod, optionsIn, PERIODS, type FilterGroup } from '../lib/filters';
import { counted } from '../lib/form';
import { showDay } from '../lib/dates';
import { QUICK, type useListSearch } from './ListSearch';
import { EmptyState } from './EmptyState';
import { Section } from './Section';
import { WorkRecordCard, WorkRecordSummary } from './WorkRecordCard';

const statuses = ['Confirmed', 'Draft', 'Completed', 'Cancelled'] as const;

export function useOrderWorkList(kind: TradeOrderRow['kind'] | undefined, version: number, search: ReturnType<typeof useListSearch>, billsEnabled: boolean) {
  const { repos } = useAppData();
  const purchase = kind === 'purchase', name = purchase ? 'Purchase Order' : 'Sales Order';
  const rows = useMemo(() => {
    void version;
    if (!kind) return [];
    const customers = new Map(repos.customers.list().map(row => [row.id, row]));
    const invoices = purchase ? [] : repos.invoices.list().filter(invoice => !!invoice.sales_order_id);
    const byOrder = new Map(invoices.map(invoice => [invoice.sales_order_id, invoice]));
    const payments = !purchase && invoices.length ? repos.payments.list() : [];
    const billsByOrder = new Map<string, { count: number; due: number }>();
    if (purchase && billsEnabled) {
      const paid = new Map<string, number>();
      for (const payment of repos.payables.listPayments()) paid.set(payment.bill_id, (paid.get(payment.bill_id) ?? 0) + payment.amount);
      for (const bill of repos.payables.list()) {
        if (!bill.purchase_order_id) continue;
        const group = billsByOrder.get(bill.purchase_order_id) ?? { count: 0, due: 0 };
        billsByOrder.set(bill.purchase_order_id, { count: group.count + 1, due: group.due + Math.max(0, bill.amount - (paid.get(bill.id) ?? 0)) });
      }
    }
    return repos.orders.list().filter(order => order.kind === kind).map(order => {
      const customer = customers.get(order.customer_id ?? ''), invoice = byOrder.get(order.id);
      return { order, party: order.supplier ?? customer?.client_name ?? 'Customer', invoice,
        collection: invoice ? calculateInvoice(invoice, payments) : undefined,
        vendorBills: billsByOrder.get(order.id), total: invoiceItemsTotal(order.items) };
    });
  }, [repos, kind, purchase, version, billsEnabled]);
  const recorded = (row: typeof rows[number]) => row.order.status === 'Confirmed' || row.order.status === 'Completed';
  const linked = (row: typeof rows[number]) => purchase ? (row.vendorBills?.count ?? 0) > 0 : !!row.invoice;
  const quick = purchase ? [
    { value: 'unbilled', label: 'Awaiting Bill' }, { value: 'balance', label: 'Bills to Pay' },
  ] : [
    { value: 'unbilled', label: 'To Invoice' }, { value: 'balance', label: 'To Collect' },
  ];
  const stateLabel = (value: TradeOrderRow['status']) => value === 'Confirmed' ? purchase ? 'To Receive' : 'To Fulfill'
    : value === 'Completed' ? purchase ? 'Received' : 'Fulfilled' : value;
  const groups: FilterGroup<typeof rows[number]>[] = [
    { key: QUICK, label: purchase && !billsEnabled ? 'Order Date' : 'Billing',
      options: purchase && !billsEnabled ? PERIODS.slice(0, 2) : quick,
      test: (row, value) => value === 'unbilled' ? recorded(row) && !linked(row)
        : value === 'balance' ? purchase ? !!row.vendorBills?.due : !!row.collection && row.collection.status !== 'PAID'
        : inPeriod(row.order.order_date, value) },
    { key: 'orderStatus', label: 'Status', options: statuses.map(value => ({ value, label: stateLabel(value) })), test: (row, value) => row.order.status === value },
    { key: 'currency', label: 'Currency', options: optionsIn(rows.map(row => row.order.currency)), test: (row, value) => row.order.currency === value },
    { key: 'party', label: purchase ? 'Supplier' : 'Customer', options: optionsIn(rows.map(row => row.party)), test: (row, value) => row.party === value },
  ];
  const matching = applyFilters(rows.filter(({ order, party, invoice }) =>
    [order.code, party, invoice?.code, ...order.items.map(item => item.description)].join(' ').toLowerCase().includes(search.text)), groups, search.values);
  const add = () => router.push({ pathname: '/order', params: { kind } });
  const newOrder = `New ${name}`;
  const firstStatus = statuses.find(status => matching.some(row => row.order.status === status));
  const content = !matching.length ? <EmptyState
    illustration={rows.length ? 'search' : 'invoice'}
    title={rows.length ? `No Matching ${name}s` : `No ${name}s`}
    description={rows.length ? 'Try a different search or filter.'
      : purchase ? 'Record what you order from suppliers and when it arrives.' : 'Track what customers order, what ships, and what has been invoiced.'}
    actionLabel={rows.length ? 'Clear Filters' : newOrder} onAction={rows.length ? search.clear : add}/>
    : statuses.map(status => {
      const records = matching.filter(row => row.order.status === status);
      return records.length > 0 && <Section key={status} title={stateLabel(status)}
        add={firstStatus === status && { label: newOrder, onPress: add }}>
        {records.map(row => {
          const { order, party, total, invoice, collection, vendorBills } = row;
          const amount = formatMoney(total, order.currency);
          const stage = stateLabel(order.status), subtitle = `${order.code}, ${counted(order.items.length, 'Line Item')}`;
          const timing = order.completed_on ? `${stage} ${showDay(order.completed_on)}` : `Order date ${showDay(order.order_date)}`;
          const tone = order.status === 'Confirmed' || order.status === 'Completed' ? purchase ? 'orange' : 'lime' : 'neutral';
          const metrics: (readonly [string, string])[] = [];
          if (invoice && collection) {
            metrics.push(['Invoice', invoice.code], ['Balance Due', formatMoney(collection.status === 'PAID' ? 0 : collection.receivable, collection.paid_currency)]);
          } else if (purchase && billsEnabled && recorded(row)) {
            metrics.push(['Vendor Bills', String(vendorBills?.count ?? 0)]);
            if (vendorBills?.count) metrics.push(['Balance Due', formatMoney(vendorBills.due, order.currency)]);
          } else if (!purchase && recorded(row)) metrics.push(['Invoicing', 'Ready to invoice']);
          return <WorkRecordCard key={order.id} name={party} party={party} subtitle={subtitle} tone={tone} timing={timing}
            accessibilityLabel={[party, subtitle, stage, amount, ...metrics.map(metric => metric.join(' '))].join(', ')}
            onPress={() => router.push({ pathname: '/order', params: { id: order.id } })}>
            <WorkRecordSummary label="Order total" value={amount} tone={tone} metrics={metrics}/>
          </WorkRecordCard>;
        })}
      </Section>;
    });
  return { hasRecords: rows.length > 0, content, groups, result: counted(matching.length, name),
    count: (value?: string) => value ? applyFilters(rows, groups, { [QUICK]: [value] }).length : rows.length };
}

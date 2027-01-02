import { useMemo } from 'react';
import { router } from 'expo-router';
import { formatMoney } from '../../../src/domain';
import { useAppData } from '../lib/app-data';
import { showDay } from '../lib/dates';
import { applyFilters, optionsIn, type FilterGroup } from '../lib/filters';
import { counted, today } from '../lib/form';
import { EmptyState } from './EmptyState';
import { QUICK, type useListSearch } from './ListSearch';
import { RowAmount } from './RowEnd';
import { Rows } from './Rows';
import { Section } from './Section';
import { ListGroup } from './surfaces';

export function useVendorBillList(active: boolean, version: number, search: ReturnType<typeof useListSearch>) {
  const { repos } = useAppData();
  const rows = useMemo(() => {
    void version;
    if (!active) return [];
    const paid = new Map<string, number>();
    for (const payment of repos.payables.listPayments()) paid.set(payment.bill_id, (paid.get(payment.bill_id) ?? 0) + payment.amount);
    const orders = new Map(repos.orders.list().map(order => [order.id, order.code]));
    return repos.payables.list().map(bill => ({
      bill, due: Math.max(0, bill.amount - (paid.get(bill.id) ?? 0)), order: orders.get(bill.purchase_order_id ?? ''),
    }));
  }, [repos, active, version]);
  const date = today(), month = date.slice(0, 7);
  const groups: FilterGroup<typeof rows[number]>[] = [
    { key: QUICK, label: 'Due Date', options: [{ value: 'overdue', label: 'Overdue' }, { value: 'month', label: 'Due This Month' }],
      test: ({ bill, due }, value) => due > 0 && !!bill.due_date && (value === 'overdue' ? bill.due_date < date : bill.due_date.startsWith(month)) },
    { key: 'vendor', label: 'Vendor', options: optionsIn(rows.map(({ bill }) => bill.vendor)), test: ({ bill }, value) => bill.vendor === value },
    { key: 'currency', label: 'Currency', options: optionsIn(rows.map(({ bill }) => bill.currency)), test: ({ bill }, value) => bill.currency === value },
  ];
  const visible = applyFilters(rows.filter(({ bill, order }) =>
    [bill.vendor, bill.description, order].join(' ').toLowerCase().includes(search.text)), groups, search.values);
  const add = () => router.push('/bill');
  const groupsOfBills = [{ status: 'To Pay', rows: visible.filter(row => row.due > 0) }, { status: 'Paid', rows: visible.filter(row => row.due === 0) }];
  const first = groupsOfBills.find(group => group.rows.length > 0)?.status;
  const content = visible.length ? groupsOfBills.map(group => group.rows.length > 0 &&
    <Section key={group.status} title={group.status} add={group.status === first && { label: 'Add Vendor Bill', onPress: add }}>
      <Rows>{group.rows.map(({ bill, due, order }) =>
        <ListGroup.Item key={bill.id} onPress={() => router.push({ pathname: '/bill-detail', params: { id: bill.id } })}>
          <ListGroup.ItemContent><ListGroup.ItemTitle numberOfLines={1}>{bill.vendor}</ListGroup.ItemTitle>
            <ListGroup.ItemDescription numberOfLines={2}>{[bill.description, order, due && bill.due_date ? `Due ${showDay(bill.due_date)}` : null].filter(Boolean).join(', ')}</ListGroup.ItemDescription>
          </ListGroup.ItemContent>
          <RowAmount amount={formatMoney(due || bill.amount, bill.currency)} note={due ? 'Balance due' : undefined}/>
        </ListGroup.Item>)}</Rows>
    </Section>) : <EmptyState illustration={rows.length ? 'search' : 'bill'} title={rows.length ? 'No Matching Vendor Bills' : 'No Vendor Bills'}
      description={rows.length ? 'Try a different search or filter.' : 'Track what you owe vendors and record their payments here.'}
      actionLabel={rows.length ? 'Clear Filters' : 'Add Vendor Bill'} onAction={rows.length ? search.clear : add}/>;
  return { hasRecords: rows.length > 0, groups, content, result: counted(visible.length, 'Vendor Bill'),
    count: (value?: string) => value ? applyFilters(rows, groups, { [QUICK]: [value] }).length : rows.length };
}

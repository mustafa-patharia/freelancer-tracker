import { useMemo, useState } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Button, PressableFeedback, Separator, Tabs } from 'heroui-native';
import { View } from 'react-native';
import DateField from '../components/DateField';
import { Dropdown, ROW_CLASS } from '../components/Dropdown';
import { ListScreen } from '../components/ListScreen';
import { Rows } from '../components/Rows';
import { RowIcon } from '../components/RowEnd';
import { Section } from '../components/Section';
import { PillTabs, PillTrack } from '../components/SelectionPills';
import { SummaryCard } from '../components/SummaryCard';
import { Alert, ListGroup } from '../components/surfaces';
import { Text } from '../components/Text';
import { getHomeCurrency } from '../../../src/data/repositories/settings';
import { CURRENCIES, type Currency } from '../../../src/domain';
import { buildReport, cellText, periodDates, periodOf, REPORTS, reportCurrencies, reportPdf, reportWorkbook, shiftPeriod, type PeriodKind, type Row, type Table } from '../../../src/reports';
import { accountName } from '../lib/accounts';
import { useAppData } from '../lib/app-data';
import { today, useForm } from '../lib/form';
import { sharePdf } from '../lib/invoice-share';
import { useDataVersion } from '../lib/live';
import { shareFile } from '../lib/share-file';

const KINDS: [PeriodKind, string][] = [['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Financial Year']];
const EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Rows drawn at first, and added each time more are asked for. */
const PAGE = 40;

export default function ReportScreen() {
  const { name, last } = useLocalSearchParams<{ name: string; last?: string }>(), spec = REPORTS.find(item => item.key === name);
  return spec ? <ReportView key={spec.key} spec={spec} last={!!last}/> : <Text className="p-4 font-normal text-muted">Report not found.</Text>;
}

/** `last` opens on the period that just ended. */
function ReportView({ spec, last }: { spec: typeof REPORTS[number]; last: boolean }) {
  const { repos, db } = useAppData(), version = useDataVersion(), form = useForm({});
  const [kind, setKind] = useState<PeriodKind>(spec.range === 'year' ? 'year' : 'month'), [period, setPeriod] = useState(() => { const now = periodOf(kind, today()); return last ? shiftPeriod(now, -1) : now; });
  const [day, setDay] = useState(today()), [picked, setPicked] = useState('');
  const { accounts, customers, currencies } = useMemo(() => { void version; return { accounts: repos.bankAccounts.list(), customers: repos.customers.list(), currencies: reportCurrencies(repos) }; }, [repos, version]);

  const ranged = spec.range === 'period' || spec.range === 'year', home = getHomeCurrency(db);
  const options = spec.pick === 'account' ? [
    ...CURRENCIES.filter(currency => accounts.filter(account => account.currency === currency).length > 1).map(currency => ({ value: currency as string, label: `All ${currency} Accounts` })),
    ...accounts.map(account => ({ value: account.id, label: `${accountName(account)}, ${account.currency}` })),
  ] : spec.pick === 'customer' ? customers.map(customer => ({ value: customer.id, label: customer.client_name }))
    : spec.pick === 'currency' ? currencies.map(currency => ({ value: currency as string, label: currency })) : [];
  const first = options.find(option => option.value === home) ?? options[0], choice = options.find(option => option.value === picked) ?? first;
  // A customer is billed in one currency as a rule, so the newest invoice says which.
  const latest = spec.pick === 'customer' ? repos.invoices.list().find(invoice => invoice.customer_id === choice?.value)?.currency : undefined;
  const [customerCurrency, setCustomerCurrency] = useState<Currency>();
  const chosen = accounts.filter(account => account.id === choice?.value || account.currency === choice?.value);
  const currency: Currency = spec.currency ?? (spec.pick === 'account' ? chosen[0]?.currency : spec.pick === 'customer' ? customerCurrency ?? latest : choice?.value as Currency | undefined) ?? home;
  const report = useMemo(() => {
    void version;
    return buildReport(spec, { repos, db, period, day: spec.range === 'all' ? today() : day, currency, customerId: choice?.value ?? '',
      accounts: accounts.filter(account => account.id === choice?.value || account.currency === choice?.value),
      scope: spec.pick === 'customer' ? [choice?.label, currency].filter(Boolean).join(', ') : choice?.label ?? '' });
  }, [spec, repos, db, version, period, day, currency, choice?.value, choice?.label, accounts]);

  const change = (next: PeriodKind) => { setKind(next); const now = today(); setPeriod(periodOf(next, now >= period.from && now <= period.to ? now : period.from)); };
  const main = report.summary.find(item => item.strong) ?? report.summary[0]!, shown = report.tables.filter(table => table.rows.length);
  const share = (run: () => Promise<void>) => void form.submit(run);
  const step = (label: string, by: -1 | 1) => <PressableFeedback accessibilityRole="button" accessibilityLabel={label} onPress={() => setPeriod(shiftPeriod(period, by))} className="size-11 items-center justify-center rounded-full bg-tint-neutral"><View className="w-4 items-center" style={{ transform: [{ rotate: by < 0 ? '180deg' : '0deg' }] }}><RowIcon name="chevron-left"/></View></PressableFeedback>;

  return <ListScreen top={<View className="gap-4">
    {spec.range === 'period' && <PillTabs value={kind} onChange={change}><PillTrack accessibilityLabel="Period">
      {KINDS.map(([value, label]) => <Tabs.Trigger key={value} value={value} className="grow h-12 px-2"><Tabs.Label className="text-sm">{label}</Tabs.Label></Tabs.Trigger>)}</PillTrack></PillTabs>}
    {ranged && <View className="flex-row items-center justify-between gap-2">{step('Previous Period', -1)}
      <View className="flex-1 items-center" accessibilityLiveRegion="polite"><Text className="font-semibold text-lg text-foreground">{period.label}</Text><Text className="font-normal text-sm text-muted">{periodDates(period)}</Text></View>{step('Next Period', 1)}</View>}
    {(options.length > 1 || spec.range === 'day' || spec.pick === 'customer') && <Rows>
      {options.length > 1 && <Dropdown look="row" label={spec.pick === 'account' ? 'Account' : spec.pick === 'customer' ? 'Customer' : 'Currency'} options={options} value={choice?.value ?? ''} onChange={value => { setPicked(value); setCustomerCurrency(undefined); }}/>}
      {spec.pick === 'customer' && currencies.length > 1 && <Dropdown look="row" label="Currency" options={currencies.map(value => ({ value, label: value }))} value={currency} onChange={value => setCustomerCurrency(value as Currency)}/>}
      {spec.range === 'day' && <DateField look="row" label="As Of" value={day} onChange={setDay} past/>}
    </Rows>}
  </View>}>
    <Stack.Screen options={{ title: spec.title }}/>
    <SummaryCard tone="ink" title={choice?.label ?? spec.currency ?? 'All Records'} label={main.label} amount={cellText(main.value, main.kind, report.currency)}
      rows={report.summary.filter(item => item !== main).map(item => [item.label, cellText(item.value, item.kind, report.currency)] as const)}/>
    {shown.length > 0 && <View className="flex-row gap-2">
      <Button className="flex-1" isDisabled={form.busy} onPress={() => share(() => sharePdf(reportPdf(report, repos.settings.getAll())))}>Share PDF</Button>
      <Button className="flex-1" variant="outline" isDisabled={form.busy} onPress={() => share(async () => { const book = reportWorkbook(report); await shareFile(book.fileName, EXCEL, file => { file.create(); file.write(book.base64, { encoding: 'base64' }); }); })}>Share Excel</Button>
    </View>}
    {!!form.error && <Alert status="danger"><Alert.Indicator/><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
    {!shown.length && <Text className="font-normal text-muted">{ranged ? 'Nothing recorded in this period.' : 'Nothing to report.'}</Text>}
    {shown.map(table => <TableList key={table.title + report.period + report.scope} table={table} currency={report.currency}/>)}
    {report.notes?.map(note => <Text key={note} className="font-normal text-sm text-muted">{note}</Text>)}
  </ListScreen>;
}

/** A table on a phone: what the line is on the left, its last figure on the right, and the other figures named below. */
function TableList({ table, currency }: { table: Table; currency: Currency }) {
  const [count, setCount] = useState(PAGE), { columns } = table, last = columns.length - 1;
  const lead = Math.max(0, columns.findIndex(column => column.kind === 'text'));
  const line = (cells: Row['cells'], total?: boolean) => {
    const detail = columns.flatMap((column, index) => index === lead || index === last || (column.kind !== 'text' && column.kind !== 'date') || !cells[index] ? [] : [cellText(cells[index]!, column.kind, currency)]).join(', ');
    // A statement line leads with what moved, and its balance goes below with its name.
    const [into, out] = !total && table.moved || [], main = into !== undefined && cells[into] != null ? into : out !== undefined && cells[out] != null ? out : last;
    const figures = columns.flatMap((column, index) => index === lead || index === main || column.kind === 'text' || column.kind === 'date' || cells[index] == null || cells[index] === '' || cells[index] === 0 ? [] : [[column.label, cellText(cells[index]!, column.kind, currency)] as const]);
    const title = total ? 'Total' : cellText(cells[lead]!, columns[lead]!.kind, currency) || columns[lead]!.label;
    return <View className="flex-1 gap-1">
      <View className="flex-row items-start justify-between gap-4"><Text className={`flex-1 text-base text-foreground ${total ? 'font-semibold' : 'font-medium'}`}>{title}</Text>
        <Text className="font-semibold text-base text-foreground">{main === out ? '-' : ''}{cellText(cells[main] ?? null, columns[main]!.kind, currency)}</Text></View>
      {!!detail && !total && <Text className="font-normal text-sm text-muted">{detail}</Text>}
      {figures.length > 0 && <View className="flex-row flex-wrap gap-x-4">{figures.map(([label, value]) => <Text key={label} className="font-normal text-sm text-muted">{label} <Text className="font-medium text-sm text-foreground">{value}</Text></Text>)}</View>}
    </View>;
  };
  return <Section title={table.title}>
    <ListGroup>
      {table.rows.slice(0, count).map((row, index) => <View key={index}>{index > 0 && <Separator className="mx-4"/>}
        {row.link ? <PressableFeedback accessibilityRole="button" className={ROW_CLASS + ' py-3'} onPress={() => router.push({ pathname: row.link!.path, params: { id: row.link!.id } })}>{line(row.cells)}</PressableFeedback>
          : <View className={ROW_CLASS + ' py-3'}>{line(row.cells)}</View>}</View>)}
      {!!table.total && <><Separator className="mx-4"/><View className={ROW_CLASS + ' py-3'}>{line(table.total, true)}</View></>}
    </ListGroup>
    {table.rows.length > count && <Button variant="outline" onPress={() => setCount(count + PAGE)}>Show More</Button>}
  </Section>;
}

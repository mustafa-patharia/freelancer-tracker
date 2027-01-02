import { Button } from 'heroui-native';
import { router } from 'expo-router';
import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { Section } from '../components/Section';
import { SettingsLinks } from '../components/SettingsLinks';
import { Alert } from '../components/surfaces';
import { listCashExpenses } from '../../../src/data/repositories/cashExpenses';
import { CURRENCIES, formatMoney } from '../../../src/domain';
import { REPORT_GROUPS, REPORTS } from '../../../src/reports';
import { useAppData, useLiveData } from '../lib/app-data';
import { useModules } from '../lib/modules';
import { openList } from '../lib/open-list';

/** Every report the enabled modules can make, by what it is about. */
export default function ReportsScreen() {
  const { repos, db } = useAppData(), modules = useModules();
  useLiveData();
  if (!repos.bankAccounts.list().length) return <ListScreen>
    <EmptyState illustration="bank" title="No Accounts" description="Reports show the money in your bank accounts and cash. Add the first one to begin." actionLabel="Add Account" onAction={() => router.push('/bank')}/>
  </ListScreen>;
  // In every currency, because one without an account has no report of its own to show it in.
  const loose = listCashExpenses(db).filter(row => !row.bank_account_id && !row.paid_by_person_id);
  const unassigned = CURRENCIES.map(code => ({ code, amount: loose.filter(row => row.currency === code).reduce((sum, row) => sum + row.business + row.personal, 0) })).filter(row => row.amount);
  return <ListScreen>
    {unassigned.length > 0 && <Alert status="warning"><Alert.Indicator/><Alert.Content><Alert.Title>Spending Without an Account</Alert.Title><Alert.Description>{unassigned.map(row => formatMoney(row.amount, row.code)).join(', ')} of older spending is not in any account report until it has an account.</Alert.Description><Button size="sm" variant="ghost" className="mt-3" onPress={() => openList('Expenses')}>Open Expenses</Button></Alert.Content></Alert>}
    {REPORT_GROUPS.map(group => {
      const shown = REPORTS.filter(report => report.group === group && (!report.module || modules[report.module]));
      return shown.length > 0 && <Section key={group} title={group}><SettingsLinks entries={[
        ...shown.map(report => ({ path: { pathname: '/report' as const, params: { name: report.key } }, label: report.title, detail: report.detail })),
        ...(group === 'Money' ? [{ path: '/ledger' as const, label: 'Money Flow Ledger', detail: 'Debits and credits behind every report' }] : []),
      ]}/></Section>;
    })}
  </ListScreen>;
}

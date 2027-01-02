import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { Card } from '../components/surfaces';
import { View } from 'react-native';
import { Text } from '../components/Text';
import { journalBalances, formatMoney } from '../../../src/domain';
import { readMoneyJournal } from '../../../src/data/repositories/moneyJournal';
import { useAppData, useLiveData } from '../lib/app-data';
import { showDate } from '../lib/dates';
export default function LedgerScreen(){
  const {db,repos}=useAppData();useLiveData();
  const journal=readMoneyJournal(db);
  const balances=journalBalances(journal);
  const names=new Map(repos.bankAccounts.list().map(bank=>['bank:'+bank.id,bank.nickname||bank.bank_name] as const).concat(repos.people.list().map(person=>['person:'+person.id,person.name] as const)));
  names.set('bonus-revenue', 'Extra Payment Income');
  names.set('tds-receivable', 'TDS Deducted by Customers');
  return <ListScreen top={<Text className="font-normal text-muted">Operational money-flow journal in native currencies.</Text>}>
    {!journal.length&&<EmptyState illustration="ledger" title="No Transactions" description="Your invoices, receipts, expenses, bills and transfers will appear here."/>}
    {balances.map(line=><Card key={line.account+line.currency}><Card.Body className="gap-2"><Card.Title>{names.get(line.account)??line.account.replaceAll('-',' ')}</Card.Title><Card.Description>{line.currency}</Card.Description><View className="flex-row justify-between"><Text className="font-normal text-foreground">Debit {formatMoney(line.debit,line.currency)}</Text><Text className="font-normal text-foreground">Credit {formatMoney(line.credit,line.currency)}</Text></View></Card.Body></Card>)}
    {journal.length>0&&<Text className="text-lg font-semibold text-foreground">Journal Entries</Text>}
    {[...journal].sort((a,b)=>b.date.localeCompare(a.date)).map(entry=><Card key={entry.source}><Card.Body className="gap-2"><Card.Title>{entry.source.split(':')[0].replaceAll('-',' ')}</Card.Title><Card.Description>{showDate(entry.date)}</Card.Description>{entry.lines.map((line,index)=><View key={index} className="flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{names.get(line.account)??line.account.replaceAll('-',' ')}</Text><Text className="font-normal text-foreground">{line.debit?'Dr '+formatMoney(line.debit,line.currency):'Cr '+formatMoney(line.credit,line.currency)}</Text></View>)}</Card.Body></Card>)}
  </ListScreen>;
}

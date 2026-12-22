import { EmptyState } from '../components/EmptyState';
import { Card } from 'heroui-native';
import { ScrollView, Text, View } from 'react-native';
import { formatMoney, journalBalances } from '../../../src/domain';
import { readMoneyJournal } from '../../../src/data/repositories/moneyJournal';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
export default function LedgerScreen(){
  const {db,repos}=useAppData();useRefreshOnFocus();
  const journal=readMoneyJournal(db);
  const balances=journalBalances(journal);
  const names=new Map(repos.bankAccounts.list().map(bank=>['bank:'+bank.id,bank.nickname||bank.bank_name]));
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    <Text className="font-normal text-muted">Operational money-flow journal in native currencies.</Text>
    {!journal.length&&<EmptyState title="No transactions yet" description="Your invoices, receipts, expenses, bills and transfers will appear here." icon="invoice" tone="silver"/>}
    {balances.map(line=><Card key={line.account+line.currency}><Card.Body className="gap-2"><Card.Title>{names.get(line.account)??line.account.replaceAll('-',' ')}</Card.Title><Card.Description>{line.currency}</Card.Description><View className="flex-row justify-between"><Text className="font-normal text-foreground">Debit {formatMoney(line.debit,line.currency)}</Text><Text className="font-normal text-foreground">Credit {formatMoney(line.credit,line.currency)}</Text></View></Card.Body></Card>)}
    {journal.length>0&&<Text className="text-lg font-semibold text-foreground">Journal entries</Text>}
    {[...journal].sort((a,b)=>b.date.localeCompare(a.date)).map(entry=><Card key={entry.source}><Card.Body className="gap-2"><Card.Title>{entry.source.split(':')[0].replaceAll('-',' ')}</Card.Title><Card.Description>{entry.date}</Card.Description>{entry.lines.map((line,index)=><View key={index} className="flex-row justify-between gap-2"><Text className="font-normal text-muted flex-1">{names.get(line.account)??line.account.replaceAll('-',' ')}</Text><Text className="font-normal text-foreground">{line.debit?'Dr '+formatMoney(line.debit,line.currency):'Cr '+formatMoney(line.credit,line.currency)}</Text></View>)}</Card.Body></Card>)}
  </ScrollView>;
}

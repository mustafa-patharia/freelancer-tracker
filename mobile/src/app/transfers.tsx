import { EmptyState } from '../components/EmptyState';
import { router } from 'expo-router';
import { Alert, Button, Card } from 'heroui-native';
import { Alert as NativeAlert, ScrollView, Text } from 'react-native';
import { formatMoney } from '../../../src/domain';
import { useAppData, useRefreshOnFocus } from '../lib/app-data';
import { useForm } from '../lib/form';

export default function TransfersScreen() {
  const { repos } = useAppData();
  const refresh = useRefreshOnFocus();
  const form = useForm({});
  const names = new Map(repos.bankAccounts.list().map(bank => [bank.id, bank.nickname || bank.bank_name]));
  const transfers = repos.bankTransfers.list();
  return <ScrollView className="flex-1 bg-background" contentContainerClassName="p-5 gap-4 pb-8">
    {(transfers.length>0)&&<Button onPress={() => router.push('/transfer')}>Transfer funds</Button>}
    {transfers.length === 0 && <EmptyState title="No transfers yet" description="Move money between your accounts, including different currencies." icon="money" tone="silver" actionLabel="Transfer funds" onAction={()=>router.push('/transfer')} />}
    {transfers.map(transfer => <Card key={transfer.id}><Card.Body className="gap-2">
      <Card.Title>{names.get(transfer.from_bank_id)} → {names.get(transfer.to_bank_id)}</Card.Title>
      <Card.Description>{transfer.transfer_date} · {transfer.rate_source.replace('_',' ')}</Card.Description>
      <Text className="text-lg text-foreground font-medium">{formatMoney(transfer.sent_amount, transfer.from_currency)} → {formatMoney(transfer.received_amount, transfer.to_currency)}</Text>
      {transfer.from_currency !== transfer.to_currency && <Text className="font-normal text-muted">{`Rate: ${Number(transfer.exchange_rate.toPrecision(10))}`}</Text>}
      {!!transfer.notes && <Text className="font-normal text-muted">{transfer.notes}</Text>}
    </Card.Body><Card.Footer><Button variant="danger-soft" size="sm" isDisabled={form.busy} onPress={() => NativeAlert.alert('Remove transfer?', 'Both bank balances will be adjusted.', [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:() => void form.submit(() => { repos.bankTransfers.softDelete(transfer.id); refresh(); })}])}>Remove</Button></Card.Footer></Card>)}
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ScrollView>;
}

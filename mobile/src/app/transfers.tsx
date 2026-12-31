import { formatMoney } from '../../../src/domain';
import { EmptyState } from '../components/EmptyState';
import { ListScreen } from '../components/ListScreen';
import { router } from 'expo-router';
import { Button } from 'heroui-native';
import { Alert, Card } from '../components/surfaces';
import { Text } from '../components/Text';

import { accountBalances } from '../../../src/data/cover';
import { useAppData, useLiveData } from '../lib/app-data';
import { useForm } from '../lib/form';
import { showPopUp } from '../lib/pop-up';
import { showDate } from '../lib/dates';

export default function TransfersScreen() {
  const { db, repos } = useAppData();
  const refresh = useLiveData();
  const form = useForm({});
  const names = new Map(repos.bankAccounts.list().map(bank => [bank.id, bank.nickname || bank.bank_name]));
  const transfers = repos.bankTransfers.list();
  // Taking a transfer back can leave the receiving account below zero, so say it first.
  const afterRemoving = (transfer: (typeof transfers)[number]) => {
    const left = (accountBalances(db, repos).get(transfer.to_bank_id) ?? 0) - transfer.received_amount;
    return left < 0 ? ` ${names.get(transfer.to_bank_id)} has already used this money and would go to ${formatMoney(left, transfer.to_currency)}.` : '';
  };
  return <ListScreen add={transfers.length>0&&{label:'Transfer Funds',onPress:() => router.push('/transfer')}}>
    {transfers.length === 0 && <EmptyState title="No Transfers" description="Move money between banks and cash, including different currencies." illustration="transfer" actionLabel="Transfer Funds" onAction={()=>router.push('/transfer')} />}
    {transfers.map(transfer => <Card key={transfer.id}><Card.Body className="gap-2">
      <Card.Title>{names.get(transfer.from_bank_id)} → {names.get(transfer.to_bank_id)}</Card.Title>
      <Card.Description>{showDate(transfer.transfer_date)}, {transfer.rate_source.replace('_',' ')}</Card.Description>
      <Text className="text-lg text-foreground font-medium">{formatMoney(transfer.sent_amount, transfer.from_currency)} → {formatMoney(transfer.received_amount, transfer.to_currency)}</Text>
      {transfer.from_currency !== transfer.to_currency && <Text className="font-normal text-muted">{`Rate: ${Number(transfer.exchange_rate.toPrecision(10))}`}</Text>}
      {!!transfer.notes && <Text className="font-normal text-muted">{transfer.notes}</Text>}
    </Card.Body><Card.Footer className="pt-3"><Button variant="danger-soft" size="sm" isDisabled={form.busy} onPress={() => showPopUp('Delete Transfer', `Both account balances will be adjusted.${afterRemoving(transfer)}`, [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:() => void form.submit(() => { repos.bankTransfers.softDelete(transfer.id); refresh(); })}])}>Remove</Button></Card.Footer></Card>)}
    {!!form.error && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{form.error}</Alert.Description></Alert.Content></Alert>}
  </ListScreen>;
}
